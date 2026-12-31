jest.mock('@/external/bot-skeleton/services/api/api-base', () => ({
    api_base: { api: null, is_authorized: true, active_symbols: [], pip_sizes: {} },
}));

import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { NativeDerivBotEngine, waitForDirectionalPullback, type NativeBotConfig, type NativeBotUpdate } from './native-deriv-bot-engine';

jest.setTimeout(20000);

const symbols = ['R_10', 'R_25', 'R_50', 'R_75', 'R_100', '1HZ10V', '1HZ15V', '1HZ25V', '1HZ30V', '1HZ50V', '1HZ75V', '1HZ90V', '1HZ100V'];

const config = (overrides: Partial<NativeBotConfig> = {}): NativeBotConfig => ({
    botId: 'over-two',
    symbol: 'R_75',
    contractType: 'DIGITOVER',
    barrier: 2,
    stake: 0.35,
    durationTicks: 1,
    lossMultiplier: 1.5,
    takeProfit: 5,
    stopLoss: 5,
    maxConsecutiveLosses: 3,
    currency: 'USD',
    scanSymbols: symbols,
    scanMaxTicks: 80,
    scanTimeoutMs: 25000,
    scanCooldownMs: 0,
    maxStake: 1000,
    maxScanCycles: 1,
    ...overrides,
});

const flushMicrotasks = async () => {
    for (let index = 0; index < 100; index += 1) await Promise.resolve();
};

// Wait for the async 13-market scan to reach a known state before advancing fake time.
// Advancing timers before the five-second countdown is scheduled makes these tests flaky.
const flushUntil = async (predicate: () => boolean) => {
    // Promise-only spinning starves the event loop and can leave async scan continuations
    // pending indefinitely. Yield one real event-loop turn between state checks.
    for (let index = 0; index < 200 && !predicate(); index += 1) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (!predicate()) throw new Error('Timed out waiting for the bot to reach the expected test state.');
};

const installDerivMock = (options: { sameFreshTick?: boolean; buyError?: boolean; settlementProfit?: number; pauseFreshRecheck?: boolean } = {}) => {
    let releaseFreshRecheck: (() => void) | undefined;
    const freshRecheckGate = new Promise<void>(resolve => { releaseFreshRecheck = resolve; });
    let listener: ((message: any) => void) | null = null;
    let proposalBarrier = 9;
    const historyCalls = new Map<string, number>();
    const historyData = new Map<string, { prices: number[]; times: number[] }>();
    const send = jest.fn(async (request: Record<string, any>) => {
        if (request.ticks_history) {
            const symbol = String(request.ticks_history);
            const count = (historyCalls.get(symbol) || 0) + 1;
            historyCalls.set(symbol, count);
            // Hold the post-countdown recheck so assertions can observe the exact
            // pre-proposal state without racing the engine's async continuation.
            if (count > 1 && options.pauseFreshRecheck) await freshRecheckGate;
            const previous = historyData.get(symbol);
            if (count > 1 && options.sameFreshTick && previous) return { history: previous };
            // A complete, varied sample: 70% of digits satisfy Over 2, with no long
            // repeated run or alternating pattern. The final recheck gets a new tick.
            const prices = Array.from({ length: 80 }, (_, index) => 100 + (index % 10) / 100);
            // The Over 2 bot's current entry trigger is digit 1 or 2; keep the
            // historical sample target-rich, then advance the fresh recheck tick.
            prices[prices.length - 1] = count > 1 ? 100.02 : 100.01;
            const now = Math.floor(Date.now() / 1000);
            const times = Array.from({ length: 80 }, (_, index) => now - 79 + index);
            if (count > 1) times[times.length - 1] = now + 1;
            const history = { prices, times };
            if (count === 1) historyData.set(symbol, history);
            return { history };
        }
        if (request.proposal) {
            if (request.contract_type === 'DIGITMATCH') proposalBarrier = Number(request.barrier);
            return { proposal: { id: 'proposal-1', ask_price: request.amount, payout: Number(request.amount) * 2 } };
        }
        if (request.buy) return options.buyError
            ? { error: { code: 'InsufficientBalance', message: 'Insufficient balance' } }
            : { buy: { contract_id: 12345 } };
        if (request.proposal_open_contract) {
            const profit = options.settlementProfit ?? 0.2;
            const response = {
                msg_type: 'proposal_open_contract',
                proposal_open_contract: {
                    contract_id: 12345, is_sold: true, status: profit > 0 ? 'won' : 'lost', profit,
                    buy_price: 0.35, sell_price: profit > 0 ? 0.55 : 0, entry_tick: 100.08, exit_tick: profit > 0 ? Number((100 + proposalBarrier / 100).toFixed(2)) : 100.01,
                },
            };
            listener?.({ data: response });
            return response;
        }
        return {};
    });
    (api_base as any).api = {
        connection: { readyState: 1 },
        send,
        onMessage: () => ({ subscribe: (callback: (message: any) => void) => {
            listener = callback;
            return { unsubscribe: jest.fn() };
        } }),
    };
    (api_base as any).is_authorized = true;
    (api_base as any).active_symbols = symbols.map(symbol => ({ symbol }));
    (api_base as any).pip_sizes = Object.fromEntries(symbols.map(symbol => [symbol, 2]));
    return { send, historyCalls, releaseFreshRecheck: () => releaseFreshRecheck?.() };
};

describe('live Rise/Fall pullback subscription', () => {
    const makeTickApi = (historical: number[], liveQuotes: number[]) => {
        let listener: ((message: any) => void) | undefined;
        const send = jest.fn(async (request: Record<string, any>) => {
            if (request.subscribe === 1) {
                liveQuotes.forEach((quote, index) => {
                    window.setTimeout(() => listener?.({ data: { msg_type: 'tick', tick: { symbol: 'R_75', quote } } }), index * 3);
                });
                return { history: { prices: historical }, subscription: { id: 'live-subscription' } };
            }
            return {};
        });
        return {
            api: {
                send,
                onMessage: () => ({ subscribe: (callback: (message: any) => void) => {
                    listener = callback;
                    return { unsubscribe: jest.fn() };
                } }),
            } as any,
            send,
        };
    };

    it('waits for two new upward Deriv ticks after the baseline before confirming Fall', async () => {
        const { api, send } = makeTickApi([100, 101, 102], [103, 104]);
        const result = await waitForDirectionalPullback(api, 'R_75', 'down', 100);
        expect(result).toEqual([102, 103, 104]);
        expect(send).toHaveBeenCalledWith(expect.objectContaining({ subscribe: 1, style: 'ticks' }));
        expect(send).toHaveBeenCalledWith({ forget: 'live-subscription' });
    });

    it('waits for two new downward Deriv ticks after the baseline before confirming Rise', async () => {
        const { api } = makeTickApi([102, 101, 100], [99, 98]);
        const result = await waitForDirectionalPullback(api, 'R_75', 'up', 100);
        expect(result).toEqual([100, 99, 98]);
    });

    it('does not accept historical pullback ticks when no fresh ticks arrive', async () => {
        const { api } = makeTickApi([100, 101, 102], []);
        const result = await waitForDirectionalPullback(api, 'R_75', 'down', 15);
        expect(result).toBeNull();
    });
});

describe('native Deriv bot bounded execution', () => {
    afterEach(() => {
        jest.useRealTimers();
        (api_base as any).api = null;
        (api_base as any).active_symbols = [];
    });

    it('waits for the five-second revalidation, then purchases once and records Deriv settlement', async () => {
        const { send, releaseFreshRecheck } = installDerivMock({ pauseFreshRecheck: true });
        const updates: NativeBotUpdate[] = [];
        const engine = new NativeDerivBotEngine();
        const run = engine.run(config(), update => updates.push(update));
        await flushUntil(() => updates.some(update => update.status === 'countdown'));
        expect(send.mock.calls.some(([request]) => request.proposal)).toBe(false);
        releaseFreshRecheck();
        await run;
        expect(send.mock.calls.filter(([request]) => request.ticks_history).length).toBeGreaterThanOrEqual(14);
        expect(send.mock.calls.filter(([request]) => request.proposal).length).toBe(1);
        const overTwoProposal = send.mock.calls.find(([request]) => request.proposal)?.[0];
        expect(overTwoProposal?.contract_type).toBe('DIGITOVER');
        expect(overTwoProposal?.barrier).toBe('2');
        expect(overTwoProposal?.duration_unit).toBe('t');
        expect(send.mock.calls.filter(([request]) => request.buy).length).toBe(1);
        expect(updates.some(update => update.status === 'countdown')).toBe(true);
        expect(updates.some(update => update.status === 'settled' && update.lastTrade?.profit === 0.2)).toBe(true);
        expect(updates.find(update => update.status === 'settled')?.lastTrade?.settlementDigit).toBe(9);
        expect(updates.some(update => Array.isArray(update.selectedDigits) && update.selectedDigits.length > 0)).toBe(true);
        expect(updates.some(update => Array.isArray(update.illustrativeSequence) && update.illustrativeSequence.length > 0)).toBe(true);
        expect(updates.some(update => update.backtest && update.forwardTest && update.randomBaseline)).toBe(true);
        expect(updates.some(update => update.payoutEvaluation !== undefined)).toBe(true);
    });

    it('rejects an unchanged signal and retries only up to the configured bounded scan-cycle limit', async () => {
        
        const { send } = installDerivMock({ sameFreshTick: true });
        const updates: NativeBotUpdate[] = [];
        const engine = new NativeDerivBotEngine();
        const run = engine.run(config({ maxScanCycles: 2 }), update => updates.push(update));
        await flushUntil(() => updates.some(update => update.status === 'countdown'));
        await run;
        expect(send.mock.calls.some(([request]) => request.proposal)).toBe(false);
        expect(updates.some(update => update.message.includes('SNIPER RECHECK'))).toBe(true);
        expect(updates.some(update => update.status === 'stopped' && update.message.includes('2 bounded passes'))).toBe(true);
    });

    it('enforces the configured maximum stake before requesting a proposal', async () => {
        const { send } = installDerivMock();
        const updates: NativeBotUpdate[] = [];
        const engine = new NativeDerivBotEngine();
        await engine.run(config({ maxStake: 0.1 }), update => updates.push(update));
        expect(send.mock.calls.some(([request]) => request.proposal)).toBe(false);
        expect(updates.some(update => update.message.includes('RISK LIMIT REACHED'))).toBe(true);
    });

    it('stops after a settled loss reaches the configured session stop-loss and consecutive-loss limit', async () => {
        
        const { send, releaseFreshRecheck } = installDerivMock({ settlementProfit: -0.35, pauseFreshRecheck: true });
        const updates: NativeBotUpdate[] = [];
        const engine = new NativeDerivBotEngine();
        const run = engine.run(config({ stopLoss: 0.35, maxConsecutiveLosses: 1, maxScanCycles: 1 }), update => updates.push(update));
        await flushUntil(() => updates.some(update => update.status === 'countdown'));
        expect(send.mock.calls.some(([request]) => request.proposal)).toBe(false);
        releaseFreshRecheck();
        await run;
        expect(send.mock.calls.filter(([request]) => request.buy).length).toBe(1);
        expect(send.mock.calls.filter(([request]) => request.ticks_history).length).toBe(14);
        expect(updates.some(update => update.status === 'settled' && update.lastTrade?.profit === -0.35)).toBe(true);
        expect(updates.some(update => update.status === 'stopped' && /stop-loss reached|consecutive losses reached/i.test(update.message))).toBe(true);
    });

    it('selects a changing target digit, requests a Digit Matches proposal and verifies its settlement on demo', async () => {
        const { send } = installDerivMock();
        const updates: NativeBotUpdate[] = [];
        const engine = new NativeDerivBotEngine();
        await engine.run(config({ botId: 'digit-matches', contractType: 'DIGITMATCH', barrier: undefined, maxScanCycles: 1 }), update => updates.push(update));
        const proposalCall = send.mock.calls.find(([request]) => request.proposal);
        expect(proposalCall).toBeDefined();
        expect(proposalCall?.[0].contract_type).toBe('DIGITMATCH');
        expect(String(proposalCall?.[0].barrier)).toMatch(/^[0-9]$/);
        expect(send.mock.calls.filter(([request]) => request.buy)).toHaveLength(1);
        expect(updates.some(update => update.status === 'proposing' && update.message.includes('selected target'))).toBe(true);
        expect(updates.some(update => update.status === 'settled' && update.lastTrade?.predictionDigit === Number(proposalCall?.[0].barrier))).toBe(true);
        expect(updates.some(update => update.status === 'settled')).toBe(true);
    });

    it('reports a real Deriv purchase rejection instead of claiming success', async () => {
        const { send, releaseFreshRecheck } = installDerivMock({ buyError: true, pauseFreshRecheck: true });
        const updates: NativeBotUpdate[] = [];
        const engine = new NativeDerivBotEngine();
        const run = engine.run(config(), update => updates.push(update));
        await flushUntil(() => updates.some(update => update.status === 'countdown'));
        const rejectedRun = expect(run).rejects.toThrow(/Insufficient balance/);
        releaseFreshRecheck();
        await rejectedRun;
        expect(send.mock.calls.some(([request]) => request.buy)).toBe(true);
        expect(updates.some(update => update.status === 'error')).toBe(true);
        expect(updates.some(update => update.status === 'settled')).toBe(false);
    });
});
