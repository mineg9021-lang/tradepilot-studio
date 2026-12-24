import { api_base } from '@/external/bot-skeleton/services/api/api-base';

export const AI_SCAN_WINDOW = 1000;
export const AI_SIGNAL_THRESHOLD = 75;

export type DigitBarrierSignal = {
    symbol: string;
    market: string;
    direction: 'OVER' | 'UNDER';
    barrier: number;
    contract: string;
    favorableCount: number;
    sampleSize: number;
    historicalShare: number;
};

export type AiMarketScanUpdate = {
    marketsScanned: number;
    marketsReady: number;
    signals: DigitBarrierSignal[];
    scanning: boolean;
    message: string;
};

type MarketState = { symbol: string; name: string; pipSize: number; digits: number[]; subscriptionId?: string };
type Api = {
    send: (payload: Record<string, unknown>) => Promise<any>;
    onMessage: () => { subscribe: (callback: (message: any) => void) => { unsubscribe: () => void } };
};

export function calculateDigitBarrierSignals(market: Pick<MarketState, 'symbol' | 'name'>, digits: number[]): DigitBarrierSignal[] {
    const sample = digits.slice(-AI_SCAN_WINDOW);
    if (sample.length !== AI_SCAN_WINDOW) return [];
    const signals: DigitBarrierSignal[] = [];
    for (let barrier = 0; barrier <= 9; barrier += 1) {
        for (const direction of ['OVER', 'UNDER'] as const) {
            const favorableCount = sample.filter(digit => direction === 'OVER' ? digit > barrier : digit < barrier).length;
            const historicalShare = favorableCount / sample.length * 100;
            if (historicalShare >= AI_SIGNAL_THRESHOLD) {
                signals.push({
                    symbol: market.symbol,
                    market: market.name,
                    direction,
                    barrier,
                    contract: direction === 'OVER' ? `Over ${barrier}` : `Under ${barrier}`,
                    favorableCount,
                    sampleSize: sample.length,
                    historicalShare,
                });
            }
        }
    }
    return signals.sort((a, b) => b.historicalShare - a.historicalShare || a.market.localeCompare(b.market));
}

/** Reads live Deriv ticks and ranks historical digit-barrier frequencies. No trade is placed by this scanner. */
export class AiDigitBarrierScanner {
    private api: Api | null = null;
    private states = new Map<string, MarketState>();
    private messageSubscription: { unsubscribe: () => void } | null = null;
    private listener: ((update: AiMarketScanUpdate) => void) | null = null;
    private generation = 0;
    private running = false;

    async start(listener: (update: AiMarketScanUpdate) => void): Promise<void> {
        await this.stop();
        const generation = ++this.generation;
        const api = api_base.api as unknown as Api | null;
        if (!api || !api_base.is_authorized) throw new Error('Connect and authorize your Deriv demo account before analyzing markets.');
        this.api = api;
        this.listener = listener;

        const active = Array.isArray(api_base.active_symbols) ? api_base.active_symbols : [];
        const seen = new Set<string>();
        const markets: MarketState[] = active.flatMap((item: any) => {
            const name = String(item.display_name || item.symbol_display_name || item.name || '');
            const symbol = String(item.underlying_symbol || item.symbol || '');
            if (!symbol || !/^Volatility\\s+\\d+(?:\\s+\\(\\d+s\\))?\\s+Index$/i.test(name) || seen.has(symbol)) return [];
            if (item.is_trading_suspended === true || item.exchange_is_open === false) return [];
            seen.add(symbol);
            const pipSize = Number(api_base.pip_sizes?.[symbol] ?? item.pip_size ?? item.pip ?? 0.01);
            return [{ symbol, name, pipSize, digits: [] }];
        }).slice(0, 13);
        if (markets.length !== 13) throw new Error(`Expected 13 Volatility Indices, but Deriv supplied ${markets.length}. No scan was started.`);

        this.states = new Map(markets.map(market => [market.symbol, market]));
        this.running = true;
        this.messageSubscription = api.onMessage().subscribe(message => this.handleMessage(message, generation));
        this.publish();

        try {
            await Promise.all(markets.map(async market => {
                const response = await api.send({
                    ticks_history: market.symbol,
                    count: AI_SCAN_WINDOW,
                    end: 'latest',
                    style: 'ticks',
                    subscribe: 1,
                });
                if (response?.error) throw new Error(response.error.message || `Could not read ticks for ${market.name}.`);
                if (!this.running || generation !== this.generation) {
                    if (response?.subscription?.id) await api.send({ forget: response.subscription.id });
                    return;
                }
                const state = this.states.get(market.symbol);
                if (!state) return;
                state.subscriptionId = response?.subscription?.id;
                const prices = response?.history?.prices;
                if (Array.isArray(prices)) {
                    state.digits = prices.slice(-AI_SCAN_WINDOW)
                        .map((quote: unknown) => this.lastDigit(quote, market.pipSize))
                        .filter((digit: number | null): digit is number => digit !== null);
                }
            }));
        } catch (error) {
            await this.stop();
            throw error;
        }
        if (this.running && generation === this.generation) this.publish();
    }

    async stop(): Promise<void> {
        this.generation += 1;
        this.running = false;
        this.messageSubscription?.unsubscribe();
        this.messageSubscription = null;
        const api = this.api;
        const ids = [...this.states.values()].map(state => state.subscriptionId).filter(Boolean) as string[];
        this.states.clear();
        this.api = null;
        this.listener = null;
        if (api) await Promise.all(ids.map(async id => {
            try { await api.send({ forget: id }); } catch { /* socket may have closed */ }
        }));
    }

    private handleMessage(message: any, generation: number) {
        if (!this.running || generation !== this.generation) return;
        let payload = message?.data ?? message;
        if (typeof payload === 'string') {
            try { payload = JSON.parse(payload); } catch { return; }
        }
        if (payload?.msg_type !== 'tick' && !payload?.tick) return;
        const tick = payload.tick;
        const state = this.states.get(String(tick?.symbol || ''));
        if (!state || tick.quote === undefined) return;
        const digit = this.lastDigit(tick.quote, state.pipSize);
        if (digit === null) return;
        state.digits.push(digit);
        if (state.digits.length > AI_SCAN_WINDOW) state.digits.shift();
        this.publish();
    }

    private lastDigit(quote: unknown, pipSize: number): number | null {
        const value = Number(quote);
        if (!Number.isFinite(value)) return null;
        const decimals = Number.isFinite(pipSize) && pipSize > 0 ? Math.max(0, Math.min(10, Math.round(-Math.log10(pipSize)))) : 2;
        const digit = Number(value.toFixed(decimals).replace('.', '').slice(-1));
        return Number.isInteger(digit) && digit >= 0 && digit <= 9 ? digit : null;
    }

    private publish() {
        if (!this.listener || !this.running) return;
        const markets = [...this.states.values()];
        const ready = markets.filter(market => market.digits.length >= AI_SCAN_WINDOW);
        const signals = ready.flatMap(market => calculateDigitBarrierSignals(market, market.digits));
        this.listener({
            marketsScanned: markets.length,
            marketsReady: ready.length,
            signals,
            scanning: ready.length < markets.length,
            message: ready.length < markets.length
                ? `Analyzing market… ${ready.length}/${markets.length} indices have a complete 1,000-tick sample.`
                : signals.length
                    ? `Analysis complete. Found ${signals.length} historical digit-barrier signals at or above 75%.`
                    : 'Analysis complete. No digit barrier reached the 75% historical threshold; continuing to monitor live ticks.',
        });
    }
}

export const aiDigitBarrierScanner = new AiDigitBarrierScanner();
