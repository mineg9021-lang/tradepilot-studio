import { analyzeDigits, extractLastDigit, type DigitAnalysis, type DigitObservation } from './digit-analysis-engines';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';

export type SniperBotSignal = {
    symbol: string;
    analysis: DigitAnalysis;
    over3: { over: number; underOrEqual: number; selected: 'DIGITOVER' | 'WAIT' };
    over2: { above: number; atOrBelow: number; historicalShare: number; recentAbove: number; eligible: boolean };
    parity: { even: number; odd: number; selected: 'DIGITEVEN' | 'DIGITODD' | 'WAIT' };
    timing: { ready: boolean; reason: string };
    target: { leadingGroup: 'over3' | 'under3' | 'even' | 'odd' | 'tie'; margin: number };
    lastDigits: number[];
    receivedAt: number;
};

type TickApi = {
    send: (payload: Record<string, unknown>) => Promise<any>;
    onMessage: () => { subscribe: (callback: (message: any) => void) => { unsubscribe: () => void } };
};
type Listener = (signal: SniperBotSignal) => void;

/** Fetches real Deriv ticks into a rolling 1,000-tick analysis window. */
class SniperDigitFetchingEngine {
    private observations: DigitObservation[] = [];
    private listener: Listener | null = null;
    private messageSubscription: { unsubscribe: () => void } | null = null;
    private derivSubscriptionId: string | null = null;
    private activeSymbol = '';
    private pipSize = 2;
    private generation = 0;

    async start(symbol: string, listener: Listener) {
        const generation = ++this.generation;
        await this.stopInternal();
        if (generation !== this.generation) return;
        const api = api_base.api as unknown as TickApi | null;
        if (!api) throw new Error('Deriv connection is not ready. Connect your account first.');
        this.activeSymbol = symbol;
        this.listener = listener;
        this.observations = [];
        this.pipSize = Number((api_base.pip_sizes as Record<string, number>)?.[symbol] ?? 2);

        // Deriv's onMessage() emits a MessageEvent-like wrapper: the API payload
        // is in message.data, not at the top level. Accept both forms for SDK compatibility.
        this.messageSubscription = api.onMessage().subscribe(message => {
            let payload = message?.data ?? message;
            if (typeof payload === 'string') {
                try {
                    payload = JSON.parse(payload);
                } catch {
                    return;
                }
            }
            if (payload?.msg_type !== 'tick' && !payload?.tick) return;
            const tick = payload?.tick;
            if (!tick || tick.symbol !== this.activeSymbol || tick.quote === undefined || tick.quote === null) return;
            const quote = String(tick.quote);
            if (!Number.isFinite(Number(quote))) return;
            const digit = extractLastDigit(quote, this.pipSize);
            if (digit === null) return;
            this.observations.push({ digit, quote, epoch: Number(tick.epoch) || Math.floor(Date.now() / 1000) });
            if (this.observations.length > 1000) this.observations.shift();
            this.publish();
        });

        const response = await api.send({ ticks: symbol, subscribe: 1 });
        if (response?.error) {
            throw new Error(response.error.message || 'Deriv rejected the R_100 tick subscription.');
        }
        const subscriptionId = response?.subscription?.id ?? response?.tick?.id ?? response?.id ?? null;
        if (generation !== this.generation) {
            if (subscriptionId) {
                try { await api.send({ forget: subscriptionId }); } catch { /* socket may be closed */ }
            }
            return;
        }
        this.derivSubscriptionId = subscriptionId;
    }

    async stop() {
        this.generation += 1;
        await this.stopInternal();
    }

    private async stopInternal() {
        this.messageSubscription?.unsubscribe();
        this.messageSubscription = null;
        const api = api_base.api as unknown as TickApi | null;
        if (this.derivSubscriptionId && api) {
            try { await api.send({ forget: this.derivSubscriptionId }); } catch { /* socket may be closed */ }
        }
        this.derivSubscriptionId = null;
        this.listener = null;
        this.activeSymbol = '';
        this.observations = [];
        if (typeof window !== 'undefined') delete (window as Window & { TradePilotSniperSignal?: SniperBotSignal }).TradePilotSniperSignal;
    }

    private publish() {
        if (!this.listener) return;
        const analysis = analyzeDigits(this.observations, 1000);
        const digits = this.observations.map(item => item.digit);
        const over = digits.filter(digit => digit >= 4).length;
        const underOrEqual = digits.length - over;
        const over2Above = digits.filter(digit => digit >= 3).length;
        const over2AtOrBelow = digits.length - over2Above;
        const even = digits.filter(digit => digit % 2 === 0).length;
        const odd = digits.length - even;
        const recent = digits.slice(-20);
        const journalWindow = digits.slice(-30);
        const recentOver = recent.filter(digit => digit >= 4).length;
        const recentOver2 = recent.filter(digit => digit >= 3).length;
        const recentEven = recent.filter(digit => digit % 2 === 0).length;
        const fullWindow = digits.length === 1000;
        const overSelected = fullWindow && over > underOrEqual && recent.length === 20 && recentOver > 10;
        const over2HistoricalShare = digits.length ? (over2Above / digits.length) * 100 : 0;
        const over2Eligible = fullWindow && over2HistoricalShare >= 80 && recent.length === 20 && recentOver2 >= 16;
        const evenSelected = fullWindow && even !== odd && recent.length === 20 &&
            ((even > odd && recentEven > 10) || (odd > even && recentEven < 10));
        const parityLead = even === odd ? 'tie' : even > odd ? 'even' : 'odd';

        const signal: SniperBotSignal = {
            symbol: this.activeSymbol,
            analysis,
            over3: { over, underOrEqual, selected: overSelected ? 'DIGITOVER' : 'WAIT' },
            over2: { above: over2Above, atOrBelow: over2AtOrBelow, historicalShare: over2HistoricalShare, recentAbove: recentOver2, eligible: over2Eligible },
            parity: { even, odd, selected: evenSelected ? (even > odd ? 'DIGITEVEN' : 'DIGITODD') : 'WAIT' },
            timing: {
                ready: overSelected || evenSelected,
                reason: !fullWindow ? `Collecting live ticks: ${digits.length}/1,000.`
                    : 'Waiting for full-window and latest-20-tick agreement; WAIT prevents forced entries.',
            },
            target: parityLead === 'tie'
                ? (over === underOrEqual ? { leadingGroup: 'tie', margin: 0 } : { leadingGroup: over > underOrEqual ? 'over3' : 'under3', margin: Math.abs(over - underOrEqual) })
                : { leadingGroup: parityLead, margin: Math.abs(even - odd) },
            lastDigits: journalWindow,
            receivedAt: Date.now(),
        };
        (window as Window & { TradePilotSniperSignal?: SniperBotSignal }).TradePilotSniperSignal = signal;
        this.listener(signal);
    }
}

export const sniperDigitFetchingEngine = new SniperDigitFetchingEngine();
