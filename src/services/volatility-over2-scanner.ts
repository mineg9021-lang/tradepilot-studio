import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { digitProcessingEngine } from '@/services/background-digit-intelligence';

export const OVER2_WINDOW_SIZE = 1000;
export const OVER2_MINIMUM_SHARE = 75;
export const OVER2_STAKE = 0.35;

export type VolatilityMarket = {
    symbol: string;
    name: string;
    pipSize: number;
};

export type Over2MarketSnapshot = {
    symbol: string;
    name: string;
    sampleSize: number;
    over2Count: number;
    historicalShare: number;
    eligible: boolean;
    latestDigit: number | null;
};

export type Over2ScannerUpdate = {
    markets: Over2MarketSnapshot[];
    selected: Over2MarketSnapshot | null;
    scanning: boolean;
    message: string;
};

type TickApi = {
    send: (payload: Record<string, unknown>) => Promise<any>;
    onMessage: () => { subscribe: (callback: (message: any) => void) => { unsubscribe: () => void } };
};


export function calculateOver2Snapshot(
    market: Pick<VolatilityMarket, 'symbol' | 'name'>,
    digits: number[]
): Over2MarketSnapshot {
    const sample = digits.slice(-OVER2_WINDOW_SIZE);
    const over2Count = sample.filter(digit => digit >= 3).length;
    const historicalShare = sample.length ? (over2Count / sample.length) * 100 : 0;
    return {
        symbol: market.symbol,
        name: market.name,
        sampleSize: sample.length,
        over2Count,
        historicalShare,
        eligible: sample.length === OVER2_WINDOW_SIZE && historicalShare >= OVER2_MINIMUM_SHARE,
        latestDigit: sample.length ? sample[sample.length - 1] : null,
    };
}

export function selectStrongestOver2Market(markets: Over2MarketSnapshot[]): Over2MarketSnapshot | null {
    return markets.filter(market => market.eligible)
        .sort((a, b) => b.historicalShare - a.historicalShare || a.name.localeCompare(b.name))[0] ?? null;
}

type MarketState = {
    market: VolatilityMarket;
    digits: number[];
    subscriptionId: string | null;
};

/**
 * Multi-market historical digit scanner. It only identifies qualifying markets;
 * trade execution remains the responsibility of the bot's validated purchase flow.
 * Historical frequency is descriptive, not a prediction of the next tick.
 */
export class VolatilityOver2Scanner {
    private states = new Map<string, MarketState>();
    private messageSubscription: { unsubscribe: () => void } | null = null;
    private api: TickApi | null = null;
    private listener: ((update: Over2ScannerUpdate) => void) | null = null;
    private generation = 0;
    private isRunning = false;

    async start(listener: (update: Over2ScannerUpdate) => void): Promise<void> {
        await this.stop();
        const generation = ++this.generation;
        const api = api_base.api as unknown as TickApi | null;
        if (!api) throw new Error('Deriv connection is not ready. Connect an account first.');
        this.api = api;
        this.listener = listener;

        const markets = this.getVolatilityMarkets();
        if (markets.length !== 13) {
            throw new Error(`Expected 13 active Volatility Indices, but found ${markets.length}. Scanner was not started.`);
        }

        this.states = new Map(markets.map(market => [market.symbol, { market, digits: [], subscriptionId: null }]));
        this.isRunning = true;
        this.messageSubscription = api.onMessage().subscribe(message => this.handleMessage(message, generation));

        try {
            await Promise.all(markets.map(market => this.loadHistoryAndSubscribe(market, generation)));
        } catch (error) {
            await this.stop();
            throw error;
        }
        if (this.isRunning && generation === this.generation) this.publish();
    }

    async stop(): Promise<void> {
        this.generation += 1;
        this.isRunning = false;
        this.messageSubscription?.unsubscribe();
        this.messageSubscription = null;
        const api = this.api;
        const ids = Array.from(this.states.values()).map(state => state.subscriptionId).filter(Boolean) as string[];
        this.states.clear();
        this.api = null;
        this.listener = null;
        if (api) await Promise.all(ids.map(async id => {
            try { await api.send({ forget: id }); } catch { /* socket may already be closed */ }
        }));
    }

    private getVolatilityMarkets(): VolatilityMarket[] {
        const active = Array.isArray(api_base.active_symbols) ? api_base.active_symbols : [];
        const seen = new Set<string>();
        return active.flatMap((item: any) => {
            const name = String(item.display_name || item.symbol_display_name || item.name || '');
            const symbol = String(item.underlying_symbol || item.symbol || '');
            if (!symbol || !/^Volatility\s+\d+(?:\s+\(\d+s\))?\s+Index$/i.test(name) || seen.has(symbol)) return [];
            if (item.is_trading_suspended === true || item.exchange_is_open === false) return [];
            seen.add(symbol);
            const pipSize = Number(api_base.pip_sizes?.[symbol] ?? item.pip_size ?? item.pip ?? 0.01);
            return [{ symbol, name, pipSize }];
        }).slice(0, 13);
    }

    private async loadHistoryAndSubscribe(market: VolatilityMarket, generation: number): Promise<void> {
        const api = this.api;
        if (!api) throw new Error('Deriv connection closed.');
        const response = await api.send({
            ticks_history: market.symbol,
            count: OVER2_WINDOW_SIZE,
            end: 'latest',
            style: 'ticks',
            subscribe: 1,
        });
        if (response?.error) throw new Error(response.error.message || `Unable to load history for ${market.name}.`);
        if (generation !== this.generation || !this.isRunning) {
            const id = response?.subscription?.id;
            if (id) await api.send({ forget: id });
            return;
        }

        const state = this.states.get(market.symbol);
        if (!state) return;
        state.subscriptionId = response?.subscription?.id ?? null;
        const prices = response?.history?.prices;
        if (Array.isArray(prices)) {
            state.digits = prices.slice(-OVER2_WINDOW_SIZE).map((quote: unknown) => this.lastDigit(quote, market.pipSize))
                .filter((digit: number | null): digit is number => digit !== null);
        }
    }

    private handleMessage(message: any, generation: number): void {
        if (!this.isRunning || generation !== this.generation) return;
        let payload = message?.data ?? message;
        if (typeof payload === 'string') {
            try { payload = JSON.parse(payload); } catch { return; }
        }
        if (payload?.msg_type !== 'tick' && !payload?.tick) return;
        const tick = payload.tick;
        if (!tick?.symbol || tick.quote === undefined || tick.quote === null) return;
        const state = this.states.get(String(tick.symbol));
        if (!state) return;
        const digit = this.lastDigit(tick.quote, state.market.pipSize);
        if (digit === null) return;
        state.digits.push(digit);
        if (state.digits.length > OVER2_WINDOW_SIZE) state.digits.shift();
        this.publish();
    }

    private lastDigit(quote: unknown, pipSize: number): number | null {
        const numeric = Number(quote);
        if (!Number.isFinite(numeric)) return null;
        // api_base.pip_sizes is already normalized to decimal places; raw
        // symbol pip_size values may instead be tick sizes. Use the shared
        // processor so both formats produce the same final quote digit.
        const digit = digitProcessingEngine([numeric], pipSize)[0];
        return Number.isInteger(digit) && digit >= 0 && digit <= 9 ? digit : null;
    }

    private publish(): void {
        if (!this.listener || !this.isRunning) return;
        const markets = Array.from(this.states.values()).map(({ market, digits }) =>
            calculateOver2Snapshot(market, digits)
        );
        const selected = selectStrongestOver2Market(markets);
        this.listener({
            markets,
            selected,
            scanning: !selected,
            message: selected
                ? `${selected.name} has the strongest qualifying 1,000-tick Over 2 historical frequency.`
                : 'Scanning all 13 Volatility Indices; waiting for a full 1,000-tick sample at or above 75%.',
        });
    }
}

export const volatilityOver2Scanner = new VolatilityOver2Scanner();
