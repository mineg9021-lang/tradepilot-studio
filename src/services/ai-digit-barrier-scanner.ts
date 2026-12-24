import { api_base } from '@/external/bot-skeleton/services/api/api-base';

export const AI_SCAN_WINDOW = 30;
export const AI_SIGNAL_THRESHOLD = 75;
const REQUEST_TIMEOUT_MS = 12000;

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
    monitoring: boolean;
    message: string;
    marketErrors: string[];
};

type MarketState = {
    symbol: string;
    name: string;
    pipSize: number;
    digits: number[];
    pendingTicks: number[];
    historyLoaded?: boolean;
    subscriptionId?: string;
    error?: string;
};
type Api = {
    send: (payload: Record<string, unknown>) => Promise<any>;
    onMessage: () => { subscribe: (callback: (message: any) => void) => { unsubscribe: () => void } };
};

const withTimeout = <T,>(promise: Promise<T>, label: string): Promise<T> =>
    Promise.race([
        promise,
        new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error(label)), REQUEST_TIMEOUT_MS)),
    ]);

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

/** Live 13-market scanner. Individual history failures are surfaced instead of blocking the entire scan. */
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
            const name = String(item.display_name || item.symbol_display_name || item.name || item.submarket_display_name || '');
            const symbol = String(item.underlying_symbol || item.symbol || '');
            if (!symbol || !/^Volatility\s+\d+(?:\s+\(\d+s\))?\s+Index$/i.test(name) || seen.has(symbol)) return [];
            if (item.is_trading_suspended === true || item.exchange_is_open === false) return [];
            seen.add(symbol);
            const pipSize = Number(api_base.pip_sizes?.[symbol] ?? item.pip_size ?? item.pip ?? 0.01);
            return [{ symbol, name, pipSize, digits: [], pendingTicks: [] }];
        }).slice(0, 13);
        if (markets.length !== 13) throw new Error(`Expected 13 Volatility Indices, but Deriv supplied ${markets.length}. Check the Deriv active-symbol list and reconnect.`);

        this.states = new Map(markets.map(market => [market.symbol, market]));
        this.running = true;
        this.messageSubscription = api.onMessage().subscribe(message => this.handleMessage(message, generation));
        this.publish();

        // Resolve each market independently. One slow or unavailable index can no longer
        // keep the whole dashboard waiting forever.
        await Promise.all(markets.map(market => this.loadMarket(market, generation)));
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

    private async loadMarket(market: MarketState, generation: number): Promise<void> {
        const api = this.api;
        if (!api) return;
        try {
            const response = await withTimeout(api.send({
                ticks_history: market.symbol,
                count: AI_SCAN_WINDOW,
                end: 'latest',
                style: 'ticks',
                subscribe: 1,
            }), `Timed out loading 30 ticks for ${market.name}.`);
            if (response?.error) throw new Error(response.error.message || `Could not read ticks for ${market.name}.`);
            if (!this.running || generation !== this.generation) {
                if (response?.subscription?.id) await api.send({ forget: response.subscription.id });
                return;
            }
            const state = this.states.get(market.symbol);
            if (!state) return;
            state.subscriptionId = response?.subscription?.id;
            const prices = response?.history?.prices;
            if (!Array.isArray(prices) || prices.length === 0) throw new Error(`Deriv returned no tick history for ${market.name}.`);
            const historicalDigits = prices.slice(-AI_SCAN_WINDOW)
                .map((quote: unknown) => this.lastDigit(quote, market.pipSize))
                .filter((digit: number | null): digit is number => digit !== null);
            // Preserve ticks received while the history request was in flight.
            state.digits = [...historicalDigits, ...state.pendingTicks].slice(-AI_SCAN_WINDOW);
            state.pendingTicks = [];
            state.historyLoaded = true;
            state.error = undefined;
        } catch (error) {
            const state = this.states.get(market.symbol);
            if (state && this.running && generation === this.generation) {
                const historyError = error instanceof Error ? error.message : `Unable to load ${market.name}.`;
                try {
                    // If historical data is unavailable, subscribe to fresh ticks so this
                    // market can still become ready instead of leaving the scanner stuck.
                    const liveResponse = await withTimeout(api.send({ ticks: market.symbol, subscribe: 1 }), `Live tick connection timed out for ${market.name}.`);
                    if (liveResponse?.error) throw new Error(liveResponse.error.message || historyError);
                    state.subscriptionId = liveResponse?.subscription?.id;
                    state.historyLoaded = true;
                    state.error = `Historical sample unavailable; collecting 30 live ticks for ${market.name}.`;
                    state.digits = state.pendingTicks.slice(-AI_SCAN_WINDOW);
                    state.pendingTicks = [];
                } catch (liveError) {
                    state.error = liveError instanceof Error ? liveError.message : historyError;
                }
            }
        } finally {
            if (this.running && generation === this.generation) this.publish();
        }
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
        if (!state || tick.quote === undefined || tick.quote === null) return;
        const digit = this.lastDigit(tick.quote, state.pipSize);
        if (digit === null) return;
        if (!state.historyLoaded) {
            state.pendingTicks.push(digit);
            if (state.pendingTicks.length > AI_SCAN_WINDOW) state.pendingTicks.shift();
        } else {
            state.digits.push(digit);
            if (state.digits.length > AI_SCAN_WINDOW) state.digits.shift();
        }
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
        const unresolved = markets.filter(market => market.digits.length < AI_SCAN_WINDOW && (!market.error || market.error.startsWith('Historical sample unavailable')));
        const scanning = unresolved.length > 0;
        const monitoring = !scanning && this.running;
        markets.forEach(market => { if (market.digits.length >= AI_SCAN_WINDOW && market.error?.startsWith('Historical sample unavailable')) market.error = undefined; });
        const signals = ready.flatMap(market => calculateDigitBarrierSignals(market, market.digits))
            .sort((a, b) => b.historicalShare - a.historicalShare || a.market.localeCompare(b.market));
        const marketErrors = markets.filter(market => market.error).map(market => market.error as string);
        const best = signals[0];
        this.listener({
            marketsScanned: markets.length,
            marketsReady: ready.length,
            signals,
            scanning,
            monitoring,
            marketErrors,
            message: scanning
                ? `Analyzing markets… ${ready.length}/${markets.length} have a complete 30-tick sample.`
                : best
                    ? `Analysis complete. Strongest 30-tick frequency: ${best.market} · ${best.contract} · ${best.historicalShare.toFixed(1)}%. Monitoring live ticks.`
                    : `Analysis complete. ${ready.length} markets have 30 ticks; no Over/Under barrier reached 75%. Monitoring live ticks.`
        });
    }
}

export const aiDigitBarrierScanner = new AiDigitBarrierScanner();
