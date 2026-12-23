import React from 'react';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { useStore } from '@/hooks/useStore';

const SYMBOL = 'R_100';
const SAMPLE_SIZE = 1000;

const toDigit = (quote: number, pipSize: number) => {
    const formatted = Number(quote).toFixed(pipSize);
    const digit = Number(formatted.charAt(formatted.length - 1));
    return Number.isInteger(digit) && digit >= 0 && digit <= 9 ? digit : null;
};

const LiveDigitMonitor = () => {
    const { common } = useStore();
    const [digits, setDigits] = React.useState<number[]>([]);
    const [latestQuote, setLatestQuote] = React.useState<string>('');
    const [status, setStatus] = React.useState('Waiting for Deriv connection');
    const [error, setError] = React.useState('');
    const [updatedAt, setUpdatedAt] = React.useState(0);

    React.useEffect(() => {
        if (!common?.is_socket_opened || !api_base.api) {
            setStatus('Connect your Deriv account to start live digits');
            return undefined;
        }

        let active = true;
        let subscriptionId: string | undefined;
        const api = api_base.api;
        const pipSize = Number.isInteger(api_base.pip_sizes?.[SYMBOL]) ? api_base.pip_sizes[SYMBOL] : 2;

        const appendQuote = (quote: number) => {
            if (!active || !Number.isFinite(Number(quote))) return;
            const digit = toDigit(Number(quote), pipSize);
            if (digit === null) return;
            setDigits(previous => [...previous, digit].slice(-SAMPLE_SIZE));
            setLatestQuote(Number(quote).toFixed(pipSize));
            setUpdatedAt(Date.now());
            setStatus('Live');
            setError('');
        };

        const messageSubscription = api.onMessage().subscribe(({ data }: any) => {
            if (data?.msg_type === 'tick' && data.tick?.symbol === SYMBOL) {
                if (data.tick.subscription?.id) subscriptionId = data.tick.subscription.id;
                appendQuote(data.tick.quote);
            }
        });

        const start = async () => {
            try {
                const response = await api.send({
                    ticks_history: SYMBOL,
                    count: SAMPLE_SIZE,
                    end: 'latest',
                    style: 'ticks',
                    subscribe: 1,
                });
                if (!active) {
                    const id = response?.subscription?.id;
                    if (id) api.send({ forget: id });
                    return;
                }
                if (response?.error) throw new Error(response.error.message || 'Unable to load tick history');
                subscriptionId = response?.subscription?.id;
                const prices = response?.history?.prices || [];
                const initialDigits = prices
                    .map((price: number) => toDigit(Number(price), pipSize))
                    .filter((digit: number | null) => digit !== null)
                    .slice(-SAMPLE_SIZE);
                setDigits(initialDigits);
                if (prices.length) setLatestQuote(Number(prices[prices.length - 1]).toFixed(pipSize));
                setUpdatedAt(Date.now());
                setStatus('Live');
            } catch (e: any) {
                if (active) {
                    setStatus('Stream unavailable');
                    setError(e?.message || 'Could not subscribe to live ticks');
                }
            }
        };

        start();
        return () => {
            active = false;
            messageSubscription.unsubscribe();
            if (subscriptionId) api.send({ forget: subscriptionId });
        };
    }, [common?.is_socket_opened]);

    const counts = Array.from({ length: 10 }, (_, digit) => digits.filter(value => value === digit).length);
    const total = digits.length;
    const percentage = (count: number) => (total ? (count / total) * 100 : 0);
    const overTwo = counts.slice(3).reduce((sum, count) => sum + count, 0);
    const underSeven = counts.slice(0, 7).reduce((sum, count) => sum + count, 0);

    return (
        <section className='journal-live-digits' aria-label='Live digit analysis'>
            <div className='journal-live-digits__header'>
                <div>
                    <div className='journal-live-digits__eyebrow'>LIVE MARKET DIGITS · {SYMBOL}</div>
                    <div className='journal-live-digits__title'>Running digit percentages</div>
                </div>
                <div className={`journal-live-digits__status ${status === 'Live' ? 'is-live' : ''}`}>
                    <span />
                    {status}
                </div>
            </div>
            <div className='journal-live-digits__summary'>
                <div>
                    <span>Latest quote</span>
                    <strong>{latestQuote || '—'}</strong>
                </div>
                <div>
                    <span>Last digit</span>
                    <strong className='journal-live-digits__last'>{total ? digits[total - 1] : '—'}</strong>
                </div>
                <div>
                    <span>Sample</span>
                    <strong>{total.toLocaleString()} / {SAMPLE_SIZE.toLocaleString()}</strong>
                </div>
            </div>
            <div className='journal-live-digits__bars'>
                {counts.map((count, digit) => {
                    const value = percentage(count);
                    return (
                        <div className='journal-live-digits__digit' key={digit}>
                            <div className='journal-live-digits__digit-top'>
                                <b>{digit}</b><span>{value.toFixed(1)}%</span>
                            </div>
                            <div className='journal-live-digits__track'>
                                <div style={{ width: `${value}%` }} />
                            </div>
                            <small>{count} ticks</small>
                        </div>
                    );
                })}
            </div>
            <div className='journal-live-digits__ranges'>
                <div><span>Over 2 (3–9)</span><strong>{percentage(overTwo).toFixed(1)}%</strong></div>
                <div><span>Under 7 (0–6)</span><strong>{percentage(underSeven).toFixed(1)}%</strong></div>
                <div><span>Updated</span><strong>{updatedAt ? new Date(updatedAt).toLocaleTimeString() : '—'}</strong></div>
            </div>
            {error && <div className='journal-live-digits__error'>{error}</div>}
            <p className='journal-live-digits__note'>
                Percentages are calculated from the actual received R_100 tick digits in the current rolling sample
                (up to 1,000 ticks). They describe recent history, not future outcomes.
            </p>
        </section>
    );
};

export default LiveDigitMonitor;
