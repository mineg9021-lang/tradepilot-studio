import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { analyzeMarketSnapshot, isOverTwoEntryDigit } from '@/services/market-analysis-engines';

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
    latestDigit?: number;
    marketDirection?: 'up' | 'down' | 'sideways';
    analysisAttempts: number;
    activeContractType?: 'DIGITOVER' | 'DIGITUNDER';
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
    const times = response?.history?.times;
    const latestEpochValue = Array.isArray(times) ? Number(times[times.length - 1]) : NaN;
    return {
        analysis,
        latestEpoch: Number.isFinite(latestEpochValue) ? latestEpochValue : null,
        latestPrice: prices[prices.length - 1],
    };
};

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

    stop() {
        this.stopped = true;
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
        // Over 2 is the default leg; after a settled loss, alternate to Under 7.
        let activeContractType: 'DIGITOVER' | 'DIGITUNDER' = 'DIGITOVER';
        let analysisAttempts = 0;
        let latestDigit = -1;
        let marketDirection: NativeBotUpdate['marketDirection'] = 'sideways';
        let lastProcessedSignalKey = '';
        const sessionStartedAt = Date.now();
        const maximumAnalysisAttempts = 100;
        const maximumSessionMs = 15 * 60 * 1000;
        const maximumStake = Math.min(1000, config.stake * Math.pow(config.lossMultiplier, config.maxConsecutiveLosses));

        const publish = (status: NativeBotUpdate['status'], message: string, lastTrade?: NativeTradeResult) => {
            onUpdate({ status, message, profit: sessionProfit, trades, consecutiveLosses, nextStake: stake, lastTrade, latestDigit, marketDirection, analysisAttempts, activeContractType: config.botId === 'over-two' ? activeContractType : undefined });
        };

        // Each Start is a bounded session: no more than 20 settled trades, 100 finite scans, or 15 minutes.

        try {
            publish('connecting', 'Connected to Deriv. Preparing the first trade.');
            while (!this.stopped) {
                if (trades >= 20) {
                    publish('stopped', 'Session limit of 20 settled trades reached. Start a new session when ready.');
                    break;
                }
                if (analysisAttempts >= maximumAnalysisAttempts || Date.now() - sessionStartedAt >= maximumSessionMs) {
                    publish('stopped', 'The bounded analysis session reached its scan or time limit. No more purchases will be made.');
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

                let contractType = config.botId === 'over-two' ? activeContractType : config.contractType;
                let barrier = config.botId === 'over-two' ? (activeContractType === 'DIGITOVER' ? 2 : 7) : config.barrier;
                analysisAttempts += 1;
                publish('analyzing', `ANALYZING · Reading a fresh 80-tick sample (${analysisAttempts}/${maximumAnalysisAttempts}).`);
                const snapshot = await getMarketAnalysis(api, config);
                const analysis = snapshot.analysis;
                latestDigit = analysis.latestDigit;
                marketDirection = analysis.marketDirection;
                if (analysis.decision !== 'ready') {
                    publish('stopped', analysis.reason);
                    break;
                }

                // Entry filters use the newest observed digit; the 80-tick sample also
                // computes a short-term price direction for directional strategies.
                let entryReady = true;
                let entryReason = '';
                if (config.botId === 'over-two') {
                    entryReady = activeContractType === 'DIGITOVER'
                        ? isOverTwoEntryDigit(latestDigit)
                        : latestDigit >= 0 && latestDigit <= 6;
                    entryReason = activeContractType === 'DIGITOVER'
                        ? `Over 2 active: latest digit ${latestDigit}; entry digits are 3–9.`
                        : `Under 7 recovery active: latest digit ${latestDigit}; entry digits are 0–6.`;
                } else if (config.botId === 'over-three') {
                    entryReady = latestDigit >= 4 && latestDigit <= 9;
                    entryReason = `Latest digit is ${latestDigit}; waiting for a fresh 4–9 Over 3 entry signal.`;
                } else if (config.botId === 'under-seven') {
                    entryReady = latestDigit >= 0 && latestDigit <= 6;
                    entryReason = `Latest digit is ${latestDigit}; waiting for a fresh 0–6 Under 7 entry signal.`;
                } else if (config.botId === 'rise-only') {
                    entryReady = marketDirection === 'up';
                    entryReason = `Market direction is ${marketDirection}; waiting for upward momentum.`;
                } else if (config.botId === 'fall-only') {
                    entryReady = marketDirection === 'down';
                    entryReason = `Market direction is ${marketDirection}; waiting for downward momentum.`;
                }
                if (config.botId === 'even-odd-reversal') {
                    contractType = latestDigit % 2 === 0 ? 'DIGITODD' : 'DIGITEVEN';
                }
                if (!entryReady) {
                    publish('analyzing', `ANALYZING · ${entryReason} Market direction: ${marketDirection.toUpperCase()}.`);
                    await new Promise(resolve => window.setTimeout(resolve, 1500));
                    continue;
                }
                const signalKey = `${snapshot.latestEpoch ?? 'no-time'}:${snapshot.latestPrice}`;
                if (signalKey === lastProcessedSignalKey) {
                    publish('analyzing', `ANALYZING · Waiting for a new market tick before acting on digit ${latestDigit}.`);
                    await new Promise(resolve => window.setTimeout(resolve, 1500));
                    continue;
                }
                lastProcessedSignalKey = signalKey;
                if (this.stopped) break;
                // The digit picker, repetition analysis, recognition, processing,
                // timing and decision checks complete before each proposal request.

                publish('proposing', `PURCHASING · Entry confirmed at digit ${latestDigit}; requesting a live Deriv proposal. Direction: ${marketDirection.toUpperCase()}.`);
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

                publish('buying', 'PURCHASING · Proposal received; sending the purchase request to Deriv.');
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
                let nextContractMessage = '';
                if (profit < 0) {
                    consecutiveLosses += 1;
                    stake = Math.min(maximumStake, Number((stake * config.lossMultiplier).toFixed(2)));
                    if (config.botId === 'over-two') {
                        activeContractType = contractType === 'DIGITOVER' ? 'DIGITUNDER' : 'DIGITOVER';
                        nextContractMessage = activeContractType === 'DIGITUNDER'
                            ? ' Next trade switches to Digit Under 7 (entry digits 0–6).'
                            : ' Next trade switches back to Digit Over 2 (entry digits 3–9).';
                    }
                } else {
                    consecutiveLosses = 0;
                    stake = config.stake;
                    if (config.botId === 'over-two') {
                        activeContractType = 'DIGITOVER';
                        nextContractMessage = ' Win settled; next trade resets to Digit Over 2.';
                    }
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
                publish('settled', `RESULT · ${contractType === 'DIGITOVER' ? 'Digit Over 2' : contractType === 'DIGITUNDER' ? 'Digit Under 7' : contractType} contract #${contractId} settled. Realized P/L: ${profit.toFixed(2)} ${config.currency}.${nextContractMessage}`, settled);
                await new Promise(resolve => window.setTimeout(resolve, 900));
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
