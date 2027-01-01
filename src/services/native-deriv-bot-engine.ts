import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { duplicateTradePreventionEngine, executionConfirmationEngine, independentResultVerificationEngine, lossProtectionEngine, tradeValidationEngine, payoutExpectedValueCalculator } from '@/services/background-digit-intelligence';
import { analyzeMarketSnapshot, isDigitOverWinningDigit } from '@/services/market-analysis-engines';
import { analyzeDirectionalCandlePattern, confirmDirectionalPullback } from '@/services/raise-fall-candlestick-engine';
import { validateDigitSignal, executionReadinessEngine, marketRankingEngine, sniperTimingAnalysisEngine, sniperTargetAnalysisEngine, type IntelligenceReport } from '@/services/background-digit-intelligence';

export type NativeBotConfig = {
    botId: string;
    symbol: string;
    contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'DIGITMATCH' | 'CALL' | 'PUT';
    barrier?: number;
    stake: number;
    durationTicks: number;
    lossMultiplier: number;
    takeProfit: number;
    stopLoss: number;
    maxConsecutiveLosses: number;
    currency: string;
    scanSymbols?: string[];
    scanMaxTicks?: number;
    scanTimeoutMs?: number;
    scanCooldownMs?: number;
    maxScanCycles?: number;
    maxStake?: number;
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
    entryDigit: number;
    settlementDigit: number;
    predictionDigit?: number;
    entrySpot: number;
    exitSpot: number;
};

export type NativeBotUpdate = {
    status: 'connecting' | 'analyzing' | 'countdown' | 'proposing' | 'buying' | 'open' | 'settled' | 'stopped' | 'error';
    message: string;
    profit: number;
    trades: number;
    wins: number;
    consecutiveLosses: number;
    nextStake: number;
    lastTrade?: NativeTradeResult;
    latestDigit?: number;
    targetDigit?: number;
    marketDirection?: 'up' | 'down' | 'sideways';
    analysisAttempts: number;
    selectedMarket?: string | null;
    selectedDigits?: number[];
    illustrativeSequence?: number[];
    repetitionPatterns?: IntelligenceReport['repetitionPatterns'];
    backtest?: IntelligenceReport['backtest'];
    forwardTest?: IntelligenceReport['forwardTest'];
    randomBaseline?: IntelligenceReport['randomBaseline'];
    payoutEvaluation?: { breakEvenProbability: number; expectedValue: number; estimatedWinRate: number; isPositive: boolean };
    intelligence?: { sampleSize: number; targetShare: number; recentTargetShare: number; rankScore: number; confidenceScore: number; confidenceLabel: string; candidateRanking: { digit: number; score: number; count: number; recentCount: number }[]; digitDistribution: { digit: number; count: number }[]; patternComparison?: IntelligenceReport['patternComparison'] };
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

const getMarketAnalysis = async (api: Api, config: NativeBotConfig, symbol: string) => {
    const maxTicks = Math.max(30, Math.min(250, Math.floor(config.scanMaxTicks ?? 80)));
    const response = await api.send({ ticks_history: symbol, count: maxTicks, end: 'latest', style: 'ticks' });
    if (response?.error) throw new Error(response.error.message || 'Unable to read the bounded market snapshot.');
    const prices = (response?.history?.prices || []).map(Number).filter(Number.isFinite).slice(-maxTicks);
    const pipSize = Number((api_base as any)?.pip_sizes?.[symbol] ?? 2);
    const analysis = analyzeMarketSnapshot(prices, pipSize, config.contractType, config.barrier);
    const times = response?.history?.times;
    const latestEpochValue = Array.isArray(times) ? Number(times[times.length - 1]) : NaN;
    const latestEpoch = Number.isFinite(latestEpochValue) ? latestEpochValue : null;
    const entryDigits = config.botId === 'over-two' ? [1, 2] : undefined;
    const validation: IntelligenceReport = validateDigitSignal(prices, pipSize, config.contractType, config.barrier, latestEpoch, Math.floor(Date.now() / 1000), maxTicks, entryDigits);
    let directionalEntry;
    if (config.botId === 'rise-fall-auto') {
        const candleResponse = await api.send({ ticks_history: symbol, count: 3, end: 'latest', style: 'candles', granularity: 60 });
        if (candleResponse?.error) throw new Error(candleResponse.error.message || 'Unable to read completed candlesticks.');
        const candles = Array.isArray(candleResponse?.candles) ? candleResponse.candles.slice(0, -1).map((c: any) => ({ open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close), epoch: Number(c.epoch) })) : [];
        directionalEntry = analyzeDirectionalCandlePattern(candles);
    }
    return { analysis, validation, latestEpoch, latestPrice: prices[prices.length - 1], directionalEntry };
};

/**
 * Wait for two consecutive live counter-trend ticks AFTER the completed-candle
 * pattern has been detected. Historical ticks are never accepted as pullback proof.
 */
export const waitForDirectionalPullback = async (
    api: Api,
    symbol: string,
    direction: 'up' | 'down',
    timeoutMs = 30000
): Promise<number[] | null> => {
    let subscriptionId: string | undefined;
    let baseline: number | null = null;
    let previous: number | null = null;
    let firstPullbackQuote: number | null = null;
    let firstPullbackStartQuote: number | null = null;
    let consecutivePullbackTicks = 0;
    let pendingQuotes: number[] = [];
    let timer: number | undefined;
    let messageSubscription: { unsubscribe: () => void } | undefined;
    let resolvePullback: (ticks: number[] | null) => void = () => {};
    const pullbackPromise = new Promise<number[] | null>(resolve => { resolvePullback = resolve; });
    const finish = (ticks: number[] | null) => resolvePullback(ticks);
    const processQuote = (quote: number) => {
        if (!Number.isFinite(quote)) return;
        if (previous === null) {
            previous = quote;
            return;
        }
        if (quote === previous) return;
        const counterTrend = direction === 'down' ? quote > previous : quote < previous;
        if (counterTrend) {
            if (consecutivePullbackTicks === 0) {
                firstPullbackStartQuote = previous;
                firstPullbackQuote = quote;
            }
            consecutivePullbackTicks += 1;
        } else {
            consecutivePullbackTicks = 0;
            firstPullbackQuote = null;
            firstPullbackStartQuote = null;
        }
        previous = quote;
        if (consecutivePullbackTicks >= 2 && firstPullbackQuote !== null && firstPullbackStartQuote !== null) {
            finish([firstPullbackStartQuote, firstPullbackQuote, quote]);
        }
    };
    messageSubscription = api.onMessage().subscribe(message => {
        const data = message?.data ?? message;
        if (data?.msg_type !== 'tick' || (data.tick?.symbol && data.tick.symbol !== symbol)) return;
        const quote = Number(data.tick?.quote);
        if (baseline === null) pendingQuotes.push(quote);
        else processQuote(quote);
    });
    timer = window.setTimeout(() => finish(null), timeoutMs);
    try {
        const response = await api.send({ ticks_history: symbol, count: 1, end: 'latest', style: 'ticks', subscribe: 1 });
        if (response?.error) throw new Error(response.error.message || 'Unable to subscribe to live ticks for the Rise/Fall pullback.');
        const prices = response?.history?.prices;
        baseline = Array.isArray(prices) && prices.length ? Number(prices[prices.length - 1]) : NaN;
        if (!Number.isFinite(baseline)) throw new Error('Deriv did not provide a valid baseline quote for the Rise/Fall pullback.');
        previous = baseline;
        subscriptionId = response?.subscription?.id;
        if (!subscriptionId) throw new Error('Deriv did not confirm the live tick subscription. No Rise/Fall entry will be attempted.');
        const queued = pendingQuotes;
        pendingQuotes = [];
        queued.forEach(processQuote);
        const ticks = await pullbackPromise;
        return ticks;
    } finally {
        if (timer !== undefined) window.clearTimeout(timer);
        messageSubscription?.unsubscribe();
        if (subscriptionId) void api.send({ forget: subscriptionId }).catch(() => undefined);
    }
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
    private static lastScanAt = 0;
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
            const requestedSymbols = config.scanSymbols?.length ? config.scanSymbols : [config.symbol];
            const availableSymbols = requestedSymbols.filter(symbol => apiBase.active_symbols.some((market: any) => market?.symbol === symbol));
            if (!availableSymbols.length) throw new Error('None of the selected Volatility Indices are available on this Deriv account.');
        }
        this.running = true;
        this.stopped = false;

        let sessionProfit = 0;
        let trades = 0;
        let wins = 0;
        let consecutiveLosses = 0;
        let stake = config.stake;
        // Over 2 remains a Digit Over 2 contract. The requested live entry trigger is digit 1 or 2; settlement above barrier 2 is still required to win.
        let analysisAttempts = 0;
        const maximumAnalysisAttempts = config.maxScanCycles !== undefined
            ? Math.max(1, Math.min(40, Math.floor(config.maxScanCycles)))
            : config.botId === 'over-two' ? Number.POSITIVE_INFINITY : 20;
        let latestDigit = -1;
        let targetDigit: number | undefined;
        let marketDirection: NativeBotUpdate['marketDirection'] = 'sideways';
        let lastProcessedSignalKey = '';
        const processedTradeKeys = new Set<string>();
        let activeSymbol = config.symbol;
        let selectedMarketActive = false;
        let activeIntelligenceReport: IntelligenceReport | undefined;
        let latestPayoutEvaluation: NativeBotUpdate['payoutEvaluation'];
        let selectedDigits: number[] = [];
        let illustrativeSequence: number[] = [];
        let repetitionPatterns: IntelligenceReport['repetitionPatterns'];
        const requestedScanSymbols = Array.from(new Set((config.scanSymbols?.length ? config.scanSymbols : [config.symbol]).filter(Boolean)));
        const scanSymbols = requestedScanSymbols.filter(symbol => !Array.isArray(apiBase.active_symbols) || apiBase.active_symbols.length === 0 || apiBase.active_symbols.some((market: any) => market?.symbol === symbol));
        const maximumStake = Math.min(1000, Number(config.maxStake ?? 1000), config.stake * Math.pow(config.lossMultiplier, config.maxConsecutiveLosses));
        const scanMaxTicks = Math.max(30, Math.min(250, Math.floor(config.scanMaxTicks ?? 80)));
        const scanTimeoutMs = Math.max(5000, Math.min(60000, Math.floor(config.scanTimeoutMs ?? 25000)));

        const publish = (status: NativeBotUpdate['status'], message: string, lastTrade?: NativeTradeResult) => {
            onUpdate({ status, message, profit: sessionProfit, trades, wins, consecutiveLosses, nextStake: stake, lastTrade, latestDigit, targetDigit, marketDirection, analysisAttempts, selectedMarket: selectedMarketActive ? activeSymbol : null, selectedDigits, illustrativeSequence, repetitionPatterns, backtest: activeIntelligenceReport?.backtest, forwardTest: activeIntelligenceReport?.forwardTest, randomBaseline: activeIntelligenceReport?.randomBaseline, payoutEvaluation: latestPayoutEvaluation, intelligence: activeIntelligenceReport ? { sampleSize: activeIntelligenceReport.sampleSize, targetShare: activeIntelligenceReport.targetShare, recentTargetShare: activeIntelligenceReport.recentTargetShare, rankScore: activeIntelligenceReport.rankScore, confidenceScore: activeIntelligenceReport.selectionConfidence?.score ?? 0, confidenceLabel: activeIntelligenceReport.selectionConfidence?.label ?? 'INSUFFICIENT', candidateRanking: activeIntelligenceReport.candidateRanking ?? [], digitDistribution: activeIntelligenceReport.digitDistribution ?? [], patternComparison: activeIntelligenceReport.patternComparison } : undefined });
        };

        // Each cycle is a finite 13-market pass. Failed candidates are discarded and retried
        // after cooldown; the session stops after maxScanCycles or a risk/session limit.

        try {
            publish('connecting', 'Connected to Deriv. Preparing the first trade.');
            while (!this.stopped) {
                // Enforce the configured stake ceiling before any market scan or signal wait.
                if (stake > maximumStake || stake > Number(config.maxStake ?? 1000)) {
                    publish('stopped', 'RISK LIMIT REACHED · Initial or next stake exceeds the configured maximum. No purchase request was sent.');
                    break;
                }
                if (trades >= (config.botId === 'digit-matches' ? 5 : 20)) {
                    publish('stopped', 'Session limit of 20 settled trades reached. Start a new session when ready.');
                    break;
                }
                if (sessionProfit >= config.takeProfit) {
                    publish('stopped', 'Session take-profit reached. No further contracts will be purchased.');
                    break;
                }
                if (lossProtectionEngine(sessionProfit, config.stopLoss, consecutiveLosses, config.maxConsecutiveLosses).stopLossReached) {
                    publish('stopped', 'Session stop-loss reached. No further contracts will be purchased.');
                    break;
                }
                if (lossProtectionEngine(sessionProfit, config.stopLoss, consecutiveLosses, config.maxConsecutiveLosses).consecutiveLimitReached) {
                    publish('stopped', 'Maximum consecutive losses reached. Trading has stopped.');
                    break;
                }

                let contractType = config.contractType;
                let barrier = config.barrier;
                const cooldownMs = config.botId === 'over-two' ? 0 : Math.max(0, Math.min(30000, Number(config.scanCooldownMs ?? 3000)));
                const cooldownRemaining = NativeDerivBotEngine.lastScanAt + cooldownMs - Date.now();
                if (cooldownRemaining > 0) {
                    publish('analyzing', `COOLDOWN · Next bounded scan can start in ${Math.ceil(cooldownRemaining / 1000)}s.`);
                    await new Promise(resolve => window.setTimeout(resolve, cooldownRemaining));
                }
                if (this.stopped) break;
                analysisAttempts += 1;
                if (analysisAttempts > maximumAnalysisAttempts) {
                    publish('stopped', `SCAN CYCLE LIMIT REACHED · ${maximumAnalysisAttempts} bounded passes completed. Start a new session when ready.`);
                    break;
                }
                if (scanSymbols.length !== 13) throw new Error(`A complete scan requires all 13 Volatility Indices; only ${scanSymbols.length} are available. No trade was attempted.`);
                publish('analyzing', config.botId === 'digit-matches'
                    ? `DIGIT MATCHES · One bounded ${scanMaxTicks}-tick selection pass across 13 markets; a fresh target is sent to Deriv for a one-tick proposal.`
                    : config.botId === 'over-two'
                        ? `DIGIT OVER 2 · Entry trigger is live digit 1 or 2 after all market checks; Deriv wins only when the settled digit is strictly above barrier 2. One bounded pass across 13 markets.`
                        : `AI ANALYSIS · One bounded pass across all 13 Volatility Indices · ${scanMaxTicks} ticks each · ${Math.round(scanTimeoutMs / 1000)}s maximum.`);
                let timeoutHandle: number | undefined;
                const scanPromise = Promise.all(scanSymbols.map(symbol => getMarketAnalysis(api, config, symbol).then(snapshot => ({ ...snapshot, symbol })).catch(() => null)));
                const snapshotResults = await Promise.race([scanPromise, new Promise<null>((_, reject) => { timeoutHandle = window.setTimeout(() => reject(new Error('Market scan timed out. No trade was attempted.')), scanTimeoutMs); })]).finally(() => { if (timeoutHandle !== undefined) window.clearTimeout(timeoutHandle); });
                if (!snapshotResults) throw new Error('Market scan timed out. No trade was attempted.');
                const snapshots = snapshotResults.filter((snapshot): snapshot is NonNullable<typeof snapshot> => snapshot !== null);
                if (snapshots.length !== 13) {
                    publish('analyzing', `SNIPER FILTER · ${snapshots.length}/13 markets returned complete fresh data. Discarding this pass and retrying after cooldown.`);
                    NativeDerivBotEngine.lastScanAt = Date.now();
                    continue;
                }
                const eligible = snapshots.filter(snapshot => {
                    const candidate = snapshot.analysis;
                    if (candidate.decision !== 'ready' || !snapshot.validation.accepted || !sniperTimingAnalysisEngine(snapshot.validation, Math.floor(Date.now() / 1000)).ready || !sniperTargetAnalysisEngine(snapshot.validation).ready) return false;
                    if (config.botId === 'over-two') return candidate.latestDigit === 1 || candidate.latestDigit === 2;
                    if (config.botId === 'over-three') return candidate.latestDigit >= 4 && candidate.latestDigit <= 9;
                    if (config.botId === 'under-seven') return candidate.latestDigit >= 0 && candidate.latestDigit <= 6;
                    if (config.botId === 'digit-matches') return Array.isArray(snapshot.validation.digitCandidates) && snapshot.validation.digitCandidates.length > 0;
                    if (config.botId === 'rise-only') return candidate.marketDirection === 'up';
                    if (config.botId === 'fall-only') return candidate.marketDirection === 'down';
                    if (config.botId === 'rise-fall-auto') return snapshot.directionalEntry?.pattern !== 'none';
                    return true;
                });
                if (!eligible.length) {
                    const readyCount = snapshots.filter(snapshot => snapshot.analysis.decision === 'ready').length;
                    const bestReason = snapshots.find(snapshot => !snapshot.validation.accepted)?.validation.reason || 'No market passed the complete validation pipeline.';
                    publish('analyzing', `SNIPER FILTER · ${readyCount}/13 candidates passed initial analysis; target/timing checks rejected the rest. ${bestReason} Retrying with a fresh bounded sample.`);
                    NativeDerivBotEngine.lastScanAt = Date.now();
                    continue;
                }
                // Rank only validated signals; prefer target distribution, then timing diversity.
                const selected = marketRankingEngine(eligible)[0];
                activeSymbol = selected.symbol;
                selectedMarketActive = true;
                const snapshot = selected;
                activeIntelligenceReport = snapshot.validation;
                selectedDigits = snapshot.validation.digitCandidates ?? snapshot.validation.selectedDigits ?? [];
                illustrativeSequence = snapshot.validation.illustrativeSequence ?? [];
                repetitionPatterns = snapshot.validation.repetitionPatterns;
                const analysis = snapshot.analysis;
                latestDigit = analysis.latestDigit;
                if (config.botId === 'digit-matches') {
                    targetDigit = snapshot.validation.digitCandidates?.[0];
                    if (!Number.isInteger(targetDigit) || targetDigit! < 0 || targetDigit! > 9) throw new Error('Digit Matches did not produce a valid target digit. No purchase was sent.');
                    barrier = targetDigit;
                } else {
                    targetDigit = undefined;
                }
                marketDirection = config.botId === 'rise-fall-auto' ? (snapshot.directionalEntry?.direction ?? 'sideways') : analysis.marketDirection;
                if (config.botId === 'rise-fall-auto') contractType = marketDirection === 'up' ? 'CALL' : 'PUT';
                if (config.botId === 'even-odd-reversal') {
                    contractType = latestDigit % 2 === 0 ? 'DIGITODD' : 'DIGITEVEN';
                }
                const signalKey = `${activeSymbol}:${snapshot.validation.signalKey}`;
                if (signalKey === lastProcessedSignalKey) {
                    selectedMarketActive = false;
                    publish('analyzing', 'SNIPER TIMING · Duplicate tick snapshot rejected. Waiting for a new market update before the next bounded pass.');
                    NativeDerivBotEngine.lastScanAt = Date.now();
                    continue;
                }
                lastProcessedSignalKey = signalKey;
                if (this.stopped) break;
                if (config.botId === 'rise-fall-auto') {
                    if (marketDirection !== 'up' && marketDirection !== 'down') {
                        selectedMarketActive = false;
                        publish('analyzing', 'CANDLE SETUP REJECTED · Direction was not a confirmed Rise or Fall pattern. No trade was sent.');
                        NativeDerivBotEngine.lastScanAt = Date.now();
                        continue;
                    }
                    const setup = snapshot.directionalEntry!;
                    publish('countdown', `CANDLE SETUP CONFIRMED · ${setup.pattern} · ${marketDirection === 'up' ? 'RISE waits for 2–3 fresh downward ticks' : 'FALL waits for 2–3 fresh upward ticks'} · listening on ${activeSymbol}.`);
                    if (this.stopped) break;
                    const livePullbackTicks = await waitForDirectionalPullback(api, activeSymbol, marketDirection, 30000);
                    if (this.stopped) break;
                    if (!livePullbackTicks) {
                        selectedMarketActive = false;
                        publish('analyzing', `PULLBACK TIMEOUT · ${activeSymbol} did not produce two consecutive fresh ${marketDirection === 'up' ? 'downward' : 'upward'} ticks within 30 seconds. No trade was sent; scanning again.`);
                        NativeDerivBotEngine.lastScanAt = Date.now();
                        continue;
                    }
                    const pullback = confirmDirectionalPullback(setup, livePullbackTicks);
                    if (!pullback.ready) {
                        selectedMarketActive = false;
                        publish('analyzing', `PULLBACK REJECTED · ${pullback.reason} No trade was sent.`);
                        NativeDerivBotEngine.lastScanAt = Date.now();
                        continue;
                    }
                    publish('countdown', `LIVE PULLBACK CONFIRMED · ${pullback.pullbackTicks} fresh counter-trend tick movements after ${setup.pattern} · now rechecking candles and market freshness.`);
                } else if (config.botId !== 'digit-matches') {
                    publish('countdown', `SIGNAL VALIDATED · immediate fresh-tick recheck · ${activeSymbol} · digit ${latestDigit}.`);
                }
                if (this.stopped) break;
                const fresh = await getMarketAnalysis(api, config, activeSymbol);
                activeIntelligenceReport = fresh.validation;
                const freshDigit = fresh.validation.latestDigit;
                const freshDirectionMatches = config.botId !== 'rise-fall-auto' || (fresh.directionalEntry?.pattern !== 'none' && fresh.directionalEntry?.direction === marketDirection);
                if (config.botId === 'rise-fall-auto' && freshDirectionMatches) contractType = fresh.directionalEntry!.direction === 'up' ? 'CALL' : 'PUT';
                const freshDigitMatches = config.botId === 'over-two' ? (freshDigit === 1 || freshDigit === 2)
                    : contractType === 'DIGITOVER' ? isDigitOverWinningDigit(freshDigit, Number(barrier ?? 2))
                    : contractType === 'DIGITUNDER' ? freshDigit >= 0 && freshDigit < Number(barrier ?? 7)
                    : contractType === 'DIGITEVEN' ? freshDigit >= 0 && freshDigit % 2 === 0
                    : contractType === 'DIGITODD' ? freshDigit >= 0 && freshDigit % 2 === 1
                    : true;
                const freshTiming = sniperTimingAnalysisEngine(fresh.validation, Math.floor(Date.now() / 1000));
                const freshTarget = sniperTargetAnalysisEngine(fresh.validation);
                const freshMatchDigit = config.botId === 'digit-matches' ? fresh.validation.digitCandidates?.[0] : undefined;
                if (!executionReadinessEngine(fresh.validation) || !freshTiming.ready || !freshTarget.ready || !freshDigitMatches || !freshDirectionMatches || (config.botId === 'digit-matches' && (!Number.isInteger(freshMatchDigit) || freshMatchDigit! < 0 || freshMatchDigit! > 9)) || fresh.validation.signalKey === snapshot.validation.signalKey) {
                    selectedMarketActive = false;
                    publish('analyzing', `SNIPER RECHECK · ${activeSymbol} no longer meets the entry timing/target gates. No purchase was sent; returning to the next bounded scan.`);
                    NativeDerivBotEngine.lastScanAt = Date.now();
                    continue;
                }
                const freshSignalKey = `${activeSymbol}:${fresh.validation.signalKey}`;
                const duplicateGuard = duplicateTradePreventionEngine(processedTradeKeys, freshSignalKey);
                if (!duplicateGuard.allowed) {
                    selectedMarketActive = false;
                    publish('analyzing', 'DUPLICATE TRADE PREVENTION · This signal was already processed; no purchase was sent.');
                    continue;
                }
                latestDigit = freshDigit;
                if (config.botId === 'digit-matches') targetDigit = barrier = freshMatchDigit;
                lastProcessedSignalKey = freshSignalKey;
                selectedMarketActive = true;
                if (stake > maximumStake || stake > Number(config.maxStake ?? 1000) || sessionProfit <= -config.stopLoss || consecutiveLosses >= config.maxConsecutiveLosses) {
                    publish('stopped', 'RISK LIMIT REACHED · Stake or session risk check failed. No purchase request was sent.');
                    break;
                }
                publish('proposing', config.botId === 'digit-matches'
                    ? `DIGIT MATCHES · selected target ${targetDigit} from the fresh ranked tick sample · requesting a live Deriv proposal.`
                    : config.botId === 'rise-fall-auto'
                        ? `CANDLE + PULLBACK CONFIRMED · ${marketDirection === 'up' ? 'RISE (CALL)' : 'FALL (PUT)'} · ${activeSymbol} · requesting a live Deriv proposal.`
                        : `SIGNAL VALIDATED · ${activeSymbol} · requesting a live Deriv proposal.`);
                const proposalRequest: Record<string, unknown> = {
                    proposal: 1,
                    amount: Number(stake.toFixed(2)),
                    basis: 'stake',
                    contract_type: contractType,
                    currency: config.currency,
                    duration: config.durationTicks,
                    duration_unit: 't',
                    // The current Deriv API renamed proposal.symbol to underlying_symbol.
                    underlying_symbol: activeSymbol,
                };
                if (contractType === 'DIGITOVER' || contractType === 'DIGITUNDER' || contractType === 'DIGITMATCH') proposalRequest.barrier = String(barrier ?? (contractType === 'DIGITOVER' ? 2 : contractType === 'DIGITUNDER' ? 7 : targetDigit));
                const proposalResponse = await api.send(proposalRequest);
                if (proposalResponse?.error) {
                    const apiError = proposalResponse.error;
                    throw new Error(`Deriv rejected the ${activeSymbol} ${contractType} proposal${apiError.code ? ` (${apiError.code})` : ''}: ${apiError.message || 'Unknown API error'}`);
                }
                const proposal = proposalResponse?.proposal;
                if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) {
                    throw new Error('Deriv returned an incomplete contract proposal. No purchase was made.');
                }
                const offeredPayout = Number(proposal.payout);
                const estimatedWinRate = contractType === 'DIGITMATCH' ? 0.1 : fresh.validation.targetShare;
                const payoutEvaluation = payoutExpectedValueCalculator(stake, offeredPayout, estimatedWinRate);
                latestPayoutEvaluation = { breakEvenProbability: payoutEvaluation.breakEvenProbability, expectedValue: payoutEvaluation.expectedValue, estimatedWinRate: payoutEvaluation.estimatedWinRate, isPositive: payoutEvaluation.isPositive };
                const tradeValidation = tradeValidationEngine({ evidenceAccepted: fresh.validation.accepted && freshTiming.ready && freshTarget.ready, quote: Number(fresh.latestPrice), payout: offeredPayout, stake, maxStake: Math.min(maximumStake, Number(config.maxStake ?? 1000)), remainingLossBudget: config.stopLoss + sessionProfit });
                if (!tradeValidation.accepted) {
                    publish('stopped', 'TRADE VALIDATION REJECTED · Evidence, quote, offered payout or risk budget failed validation. No purchase was sent.');
                    break;
                }
                publish('proposing', contractType === 'DIGITMATCH'
                    ? `PAYOUT CHECK · Break-even ${Math.round(payoutEvaluation.breakEvenProbability * 100)}% · neutral 10% Matches baseline EV ${Number.isFinite(payoutEvaluation.expectedValue) ? payoutEvaluation.expectedValue.toFixed(3) : 'unavailable'} ${config.currency}. Historical frequency is not treated as next-tick probability.`
                    : `PAYOUT & EXPECTED-VALUE CHECK · Break-even ${Math.round(payoutEvaluation.breakEvenProbability * 100)}% · historical target share ${Math.round(fresh.validation.targetShare * 100)}% · sample diagnostic EV ${Number.isFinite(payoutEvaluation.expectedValue) ? payoutEvaluation.expectedValue.toFixed(3) : 'unavailable'} ${config.currency} (descriptive only, not a forecast).`);
                if (this.stopped) break;
                if (stake > maximumStake || stake > Number(config.maxStake ?? 1000)) {
                    publish('stopped', 'RISK LIMIT REACHED · Proposed stake exceeds the configured maximum. No purchase was made.');
                    break;
                }

                publish('buying', 'PURCHASING · Deriv proposal received, payout and risk validated; sending the purchase request.');
                const buyResponse = await api.send({ buy: proposal.id, price: Number(proposal.ask_price) });
                if (buyResponse?.error) {
                    const apiError = buyResponse.error;
                    throw new Error(`Deriv rejected the contract purchase${apiError.code ? ` (${apiError.code})` : ''}: ${apiError.message || 'Unknown API error'}`);
                }
                const executionConfirmation = executionConfirmationEngine(buyResponse);
                if (!executionConfirmation.confirmed) throw new Error('Deriv did not confirm the purchase with a valid contract ID.');
                const contractId = executionConfirmation.contractId;

                publish('open', `Contract #${contractId} is open. Waiting for Deriv settlement.`);
                const contract = await waitForSettlement(api, contractId, () => {
                    publish('open', `Contract #${contractId} is open on Deriv.`);
                });
                const independentVerification = independentResultVerificationEngine(contractId, contract, contractType, Number(barrier ?? 2), Number((api_base as any)?.pip_sizes?.[activeSymbol] ?? 2));
                if (!independentVerification.verified) throw new Error('Independent result verification failed: Deriv settlement ID, sold status, profit, or exit quote did not match.');
                const profit = Number(contract?.profit);
                if (!Number.isFinite(profit)) throw new Error('Deriv settlement did not include a valid profit value.');
                sessionProfit += profit;
                trades += 1;
                if (profit > 0) wins += 1;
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
                    symbol: activeSymbol,
                    stake: Number(contract?.buy_price ?? proposal.ask_price),
                    profit,
                    status: String(contract?.status ?? (profit >= 0 ? 'won' : 'lost')),
                    buyPrice: Number(contract?.buy_price ?? proposal.ask_price),
                    sellPrice: Number(contract?.sell_price ?? 0),
                    settledAt: Number(contract?.sell_time ?? Math.floor(Date.now() / 1000)),
                    entryDigit: latestDigit,
                    settlementDigit: independentVerification.exitDigit,
                    predictionDigit: targetDigit,
                    entrySpot: Number(contract?.entry_tick ?? contract?.entry_tick_display ?? contract?.entry_spot ?? NaN),
                    exitSpot: Number(contract?.exit_tick ?? contract?.exit_tick_display ?? contract?.exit_spot ?? NaN),
                };
                selectedMarketActive = false;
                publish('settled', `RESULT · ${contractType === 'DIGITOVER' ? 'Digit Over 2' : contractType === 'DIGITUNDER' ? 'Digit Under 7' : contractType === 'DIGITMATCH' ? `Digit Matches ${targetDigit}` : contractType} contract #${contractId} settled and independently verified: ${profit > 0 ? 'WIN' : profit < 0 ? 'LOSS' : 'BREAKEVEN'}.`, settled);
                NativeDerivBotEngine.lastScanAt = Date.now();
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
