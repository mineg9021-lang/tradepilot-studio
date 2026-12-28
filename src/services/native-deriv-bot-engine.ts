import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { analyzeMarketSnapshot } from '@/services/market-analysis-engines';

export type NativeBotConfig = {
    botId: string;
    symbol: string;
    contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'CALL' | 'PUT';
    barrier?: number;
    stake: number;
    durationTicks: number;
    lossMultiplier: number;
    takeProfit: number;
    stopLoss: number;
    maxConsecutiveLosses: number;
    currency: string;
};

export type NativeTradeResult = {
    contractId: number;
    contractType: string;
    symbol: string;
    stake: number;
    profit: number;
    status: string;
    buyPrice: number;
    sellPrice: number;
    settledAt: number;
};

export type NativeBotUpdate = {
    status: 'connecting' | 'analyzing' | 'proposing' | 'buying' | 'open' | 'settled' | 'stopped' | 'error';
    message: string;
    profit: number;
    trades: number;
    consecutiveLosses: number;
    nextStake: number;
    lastTrade?: NativeTradeResult;
};

type Api = {
    connection: { readyState: number };
    send: (request: Record<string, unknown>) => Promise<any>;
    onMessage: () => { subscribe: (callback: (message: any) => void) => { unsubscribe: () => void } };
};

const getNativeDerivErrorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === 'string' && error.trim()) return error;
    if (error && typeof error === 'object') {
        const value = error as any;
        const apiError = value.error && typeof value.error === 'object' ? value.error : value;
        const message = apiError.message || value.message;
        const code = apiError.code || value.code;
        if (message) return `Deriv API error${code ? ` (${code})` : ''}: ${message}`;
        try {
            const details = JSON.stringify(error);
            if (details && details !== '{}') return `Deriv returned an unexpected error: ${details}`;
        } catch {
            // Fall through to the safe generic message.
        }
    }
    return 'The native Deriv engine failed without a readable error response. Check the Deriv connection and try again.';
};

const getMarketAnalysis = async (api: Api, config: NativeBotConfig) => {
    // One finite snapshot per trade decision; never poll or scan indefinitely.
    const response = await api.send({ ticks_history: config.symbol, count: 80, end: 'latest', style: 'ticks' });
    if (response?.error) throw new Error(response.error.message || 'Unable to read the bounded market snapshot.');
    const prices = (response?.history?.prices || []).map(Number).filter(Number.isFinite).slice(-80);
    const pipSize = Number((api_base as any)?.pip_sizes?.[config.symbol] ?? 2);
    const analysis = analyzeMarketSnapshot(prices, pipSize, config.contractType, config.barrier);
    // Reuse the exact same 80-tick snapshot for the Over 2 fallback decision.
    const underSevenAnalysis = analyzeMarketSnapshot(prices, pipSize, 'DIGITUNDER', 7);
    return { analysis, underSevenAnalysis };
};

const waitForNextTick = (api: Api, symbol: string, registerCancel: (cancel: () => void) => void) => new Promise<void>(resolve => {
    let finished = false;
    const subscription = api.onMessage().subscribe(message => {
        const data = message?.data ?? message;
        if (data?.msg_type !== 'tick' || data?.tick?.symbol !== symbol) return;
        finish();
    });
    const timeout = window.setTimeout(finish, 30000);
    const finish = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeout);
        subscription.unsubscribe();
        resolve();
    };
    registerCancel(finish);
});

const waitForSettlement = async (api: Api, contractId: number, onOpen: () => void) => {
    let subscriptionId: string | undefined;
    let messageSubscription: { unsubscribe: () => void } | undefined;
    let settled = false;
    let settledContract: any = null;
    let resolveResult: (value: any) => void = () => {};
    let rejectResult: (reason: Error) => void = () => {};
    let timeoutId: number | undefined;
    const resultPromise = new Promise<any>((resolve, reject) => {
        resolveResult = resolve;
        rejectResult = reject;
    });

    const handle = (data: any) => {
        if (data?.msg_type !== 'proposal_open_contract') return;
        const contract = data.proposal_open_contract;
        if (Number(contract?.contract_id) !== contractId) return;
        if (contract?.subscription?.id) subscriptionId = contract.subscription.id;
        onOpen();
        if (contract?.is_sold || ['won', 'lost', 'sold'].includes(String(contract?.status))) {
            settled = true;
            settledContract = contract;
            resolveResult(contract);
        }
    };

    messageSubscription = api.onMessage().subscribe(message => handle(message?.data ?? message));
    timeoutId = window.setTimeout(() => rejectResult(new Error('Timed out waiting for Deriv to settle the open contract. No additional contract will be purchased.')), 120000);
    try {
        const response = await api.send({ proposal_open_contract: 1, contract_id: contractId, subscribe: 1 });
        if (response?.error) throw new Error(response.error.message || 'Unable to monitor the open contract.');
        if (response?.subscription?.id) subscriptionId = response.subscription.id;
        handle(response);
        if (!settled) return await resultPromise;
        return settledContract;
    } catch (error) {
        rejectResult(error instanceof Error ? error : new Error('Contract monitoring failed.'));
        throw error;
    } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        messageSubscription?.unsubscribe();
        if (subscriptionId) void api.send({ forget: subscriptionId }).catch(() => undefined);
    }
};

export class NativeDerivBotEngine {
    private stopped = false;
    private running = false;
    private cancelTickWait?: () => void;

    stop() {
        this.stopped = true;
        this.cancelTickWait?.();
        this.cancelTickWait = undefined;
    }

    async run(config: NativeBotConfig, onUpdate: (update: NativeBotUpdate) => void) {
        if (this.running) throw new Error('This bot is already running.');
        const apiBase = api_base as any;
        const api = apiBase?.api as Api | undefined;
        if (!api) throw new Error('Deriv connection is missing. Reconnect your Deriv account, then try again.');
        if (api.connection?.readyState !== 1) throw new Error('Deriv WebSocket is not open yet. Wait for the account connection to finish, then try again.');
        if (!apiBase.is_authorized) throw new Error('Your Deriv account is not authorized on this connection. Reconnect the account and try again.');
        if (config.botId === 'over-two' && (config.contractType !== 'DIGITOVER' || Number(config.barrier) !== 2)) throw new Error('Digit Over 2 is locked to the Over 2 contract. Under contracts are blocked.');
        if (config.botId === 'under-seven' && (config.contractType !== 'DIGITUNDER' || Number(config.barrier) !== 7)) throw new Error('Digit Under 7 is locked to the Under 7 contract.');
        if (config.contractType === 'DIGITUNDER' && Number(config.barrier) !== 7) throw new Error('Only the dedicated Digit Under 7 contract is enabled.');
        if (Array.isArray(apiBase.active_symbols) && apiBase.active_symbols.length > 0) {
            const marketAvailable = apiBase.active_symbols.some((market: any) => market?.symbol === config.symbol);
            if (!marketAvailable) throw new Error(`Deriv does not list ${config.symbol} as an active market for this account. Choose another available market.`);
        }
        this.running = true;
        this.stopped = false;

        let sessionProfit = 0;
        let trades = 0;
        let consecutiveLosses = 0;
        let stake = config.stake;
        const maximumStake = Math.min(1000, config.stake * Math.pow(config.lossMultiplier, config.maxConsecutiveLosses));

        const publish = (status: NativeBotUpdate['status'], message: string, lastTrade?: NativeTradeResult) => {
            onUpdate({ status, message, profit: sessionProfit, trades, consecutiveLosses, nextStake: stake, lastTrade });
        };

        // Each decision uses one finite 80-tick snapshot. A session can continue
        // through settled trades, but remains bounded by risk limits and 20 contracts.
        const maximumTradesPerSession = 20;

        try {
            publish('connecting', 'Connected to Deriv. Starting the continuous, risk-limited trading session.');
            while (!this.stopped) {
                if (trades >= maximumTradesPerSession) {
                    publish('stopped', `Session limit of ${maximumTradesPerSession} settled trades reached.`);
                    break;
                }
                if (sessionProfit >= config.takeProfit) {
                    publish('stopped', 'Session take-profit reached. No further contracts will be purchased.');
                    break;
                }
                if (sessionProfit <= -config.stopLoss) {
                    publish('stopped', 'Session stop-loss reached. No further contracts will be purchased.');
                    break;
                }
                if (consecutiveLosses >= config.maxConsecutiveLosses) {
                    publish('stopped', 'Maximum consecutive losses reached. Trading has stopped.');
                    break;
                }

                let contractType = config.contractType;
                let barrier = config.barrier;
                publish('analyzing', 'Analyzing one fresh 80-tick sample, including recent price direction and digit timing.');
                const snapshot = await getMarketAnalysis(api, config);
                let analysis = snapshot.analysis;
                if (analysis.decision !== 'ready') {
                    publish('error', analysis.reason);
                    throw new Error(analysis.reason);
                }
                // Digit Over 2 enters only when the newest observed digit is 3–9.
                // If it is 0–2, wait for the next real tick instead of rescanning.
                if (config.botId === 'over-two' && !(analysis.latestDigit >= 3 && analysis.latestDigit <= 9)) {
                    publish('analyzing', `Latest digit is ${analysis.latestDigit}. Waiting for the next market tick; Digit Over 2 enters only on digits 3–9.`);
                    await waitForNextTick(api, config.symbol, cancel => { this.cancelTickWait = cancel; });
                    this.cancelTickWait = undefined;
                    continue;
                }
                // Directional Rise/Fall strategies require the sampled price trend
                // to agree with the selected contract before requesting a proposal.
                if ((contractType === 'CALL' && analysis.trendDirection !== 'up') || (contractType === 'PUT' && analysis.trendDirection !== 'down')) {
                    publish('analyzing', `Market direction is ${analysis.trendDirection}. Waiting for a tick before checking the directional entry again.`);
                    await waitForNextTick(api, config.symbol, cancel => { this.cancelTickWait = cancel; });
                    this.cancelTickWait = undefined;
                    continue;
                }
                if (config.botId === 'even-odd-reversal') {
                    contractType = analysis.latestDigit % 2 === 0 ? 'DIGITODD' : 'DIGITEVEN';
                }
                // Digit picker, repetition-pattern analysis, digit recognition/processing,
                // data analysis/processing, sniper timing/target analysis and decision gate
                // all finish in this one finite pass. No endless scan is started.
                if (this.stopped) break;

                publish('proposing', 'Requesting a live contract proposal from Deriv.');
                const proposalRequest: Record<string, unknown> = {
                    proposal: 1,
                    amount: Number(stake.toFixed(2)),
                    basis: 'stake',
                    contract_type: contractType,
                    currency: config.currency,
                    duration: config.durationTicks,
                    duration_unit: 't',
                    // The current Deriv API renamed proposal.symbol to underlying_symbol.
                    underlying_symbol: config.symbol,
                };
                if (contractType === 'DIGITOVER' || contractType === 'DIGITUNDER') proposalRequest.barrier = String(barrier ?? (contractType === 'DIGITOVER' ? 2 : 7));
                const proposalResponse = await api.send(proposalRequest);
                if (proposalResponse?.error) {
                    const apiError = proposalResponse.error;
                    throw new Error(`Deriv rejected the ${config.symbol} ${contractType} proposal${apiError.code ? ` (${apiError.code})` : ''}: ${apiError.message || 'Unknown API error'}`);
                }
                const proposal = proposalResponse?.proposal;
                if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) {
                    throw new Error('Deriv returned an incomplete contract proposal. No purchase was made.');
                }
                if (this.stopped) break;

                publish('buying', 'Proposal received. Sending the contract purchase to Deriv.');
                const buyResponse = await api.send({ buy: proposal.id, price: Number(proposal.ask_price) });
                if (buyResponse?.error) {
                    const apiError = buyResponse.error;
                    throw new Error(`Deriv rejected the contract purchase${apiError.code ? ` (${apiError.code})` : ''}: ${apiError.message || 'Unknown API error'}`);
                }
                const contractId = Number(buyResponse?.buy?.contract_id);
                if (!Number.isFinite(contractId)) throw new Error('Deriv did not return a valid contract ID.');

                publish('open', `Contract #${contractId} is open. Waiting for Deriv settlement.`);
                const contract = await waitForSettlement(api, contractId, () => {
                    publish('open', `Contract #${contractId} is open on Deriv.`);
                });
                const profit = Number(contract?.profit);
                if (!Number.isFinite(profit)) throw new Error('Deriv settlement did not include a valid profit value.');
                sessionProfit += profit;
                trades += 1;
                if (profit < 0) {
                    consecutiveLosses += 1;
                    stake = Math.min(maximumStake, Number((stake * config.lossMultiplier).toFixed(2)));
                } else {
                    consecutiveLosses = 0;
                    stake = config.stake;
                }
                const settled: NativeTradeResult = {
                    contractId,
                    contractType,
                    symbol: config.symbol,
                    stake: Number(contract?.buy_price ?? proposal.ask_price),
                    profit,
                    status: String(contract?.status ?? (profit >= 0 ? 'won' : 'lost')),
                    buyPrice: Number(contract?.buy_price ?? proposal.ask_price),
                    sellPrice: Number(contract?.sell_price ?? 0),
                    settledAt: Number(contract?.sell_time ?? Math.floor(Date.now() / 1000)),
                };
                publish('settled', `Contract #${contractId} settled. Realized P/L: ${profit.toFixed(2)} ${config.currency}. Preparing the next bounded market decision.`, settled);
                if (trades >= maximumTradesPerSession) {
                    publish('stopped', `Session trade cap of ${maximumTradesPerSession} settled contracts reached.`, settled);
                    break;
                }
                if (sessionProfit >= config.takeProfit || sessionProfit <= -config.stopLoss || consecutiveLosses >= config.maxConsecutiveLosses) {
                    publish('stopped', 'A session risk limit was reached. No further contracts will be purchased.', settled);
                    break;
                }
                if (this.stopped) break;
                await waitForNextTick(api, config.symbol, cancel => { this.cancelTickWait = cancel; });
                this.cancelTickWait = undefined;
            }
            if (this.stopped) publish('stopped', 'Bot stopped. Any already-open contract was allowed to settle; no new contracts will be purchased.');
        } catch (error) {
            const message = getNativeDerivErrorMessage(error);
            publish('error', message);
            throw new Error(message);
        } finally {
            this.running = false;
        }
    }
}
