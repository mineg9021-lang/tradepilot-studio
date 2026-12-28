import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton';
import { generateOAuthURL } from '@/components/shared';
import './dashboard.scss';

type Props = { handleTabChange: (active_number: number) => void };
type Screen = 'bots' | 'detail' | 'history';
type Bot = { id: string; name: string; category: string; market: string; symbol: string; subtitle: string; contract: string; description: string; accent: string; barrier?: number };
type Point = { quote: number; epoch: number };

const MARKETS = [
    { symbol: 'R_10', name: 'Volatility 10 Index' },
    { symbol: 'R_25', name: 'Volatility 25 Index' },
    { symbol: 'R_50', name: 'Volatility 50 Index' },
    { symbol: 'R_75', name: 'Volatility 75 Index' },
    { symbol: 'R_100', name: 'Volatility 100 Index' },
    { symbol: '1HZ10V', name: 'Volatility 10 (1s) Index' },
    { symbol: '1HZ15V', name: 'Volatility 15 (1s) Index' },
    { symbol: '1HZ25V', name: 'Volatility 25 (1s) Index' },
    { symbol: '1HZ30V', name: 'Volatility 30 (1s) Index' },
    { symbol: '1HZ50V', name: 'Volatility 50 (1s) Index' },
    { symbol: '1HZ75V', name: 'Volatility 75 (1s) Index' },
    { symbol: '1HZ90V', name: 'Volatility 90 (1s) Index' },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s) Index' },
];

const BOTS: Bot[] = [
    { id: 'over-two', name: 'Digit Over 2', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 2, description: 'Digit Over 2 contract. A winning last digit is 3–9. This bot does not switch to Under.', accent: 'over' },
    { id: 'over-three', name: 'Digit Over 3', category: 'Digits', market: 'Volatility 100', symbol: 'R_100', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 3, description: 'Digit Over 3 contract. A winning last digit is 4–9.', accent: 'over' },
    { id: 'under-seven', name: 'Digit Under 7', category: 'Digits', market: 'Volatility 50', symbol: 'R_50', subtitle: 'Digit Under', contract: 'DIGITUNDER', barrier: 7, description: 'Digit Under 7 contract. A winning last digit is 0–6.', accent: 'over' },
    { id: 'even-only', name: 'Even Digit', category: 'Digits', market: 'Volatility 25', symbol: 'R_25', subtitle: 'Parity', contract: 'DIGITEVEN', description: 'Digit Even contract. Wins on an even last digit.', accent: 'parity' },
    { id: 'odd-only', name: 'Odd Digit', category: 'Digits', market: 'Volatility 10', symbol: 'R_10', subtitle: 'Parity', contract: 'DIGITODD', description: 'Digit Odd contract. Wins on an odd last digit.', accent: 'parity' },
    { id: 'rise-only', name: 'Rise Only', category: 'Rise/Fall', market: 'Volatility 25', symbol: 'R_25', subtitle: 'Direction', contract: 'CALL', description: 'Rise contract only. The bot never changes this selection to Fall.', accent: 'rise' },
    { id: 'fall-only', name: 'Fall Only', category: 'Rise/Fall', market: 'Volatility 50', symbol: 'R_50', subtitle: 'Direction', contract: 'PUT', description: 'Fall contract only. The bot never changes this selection to Rise.', accent: 'direction' },
];

const RANGE_OPTIONS = [
    { label: 'Ticks', value: 'ticks', count: 80 },
    { label: '1 min', value: '60', count: 60 },
    { label: '5 min', value: '300', count: 60 },
    { label: '15 min', value: '900', count: 60 },
    { label: '1 hour', value: '3600', count: 60 },
];

const getLastDigit = (quote: number, symbol: string) => {
    const pip = Number((api_base as any)?.pip_sizes?.[symbol] ?? 2);
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pip)));
    return Number(fixed.replace('.', '').slice(-1));
};

const LiveMarket = observer(({ symbol, range }: { symbol: string; range: string }) => {
    const [points, setPoints] = useState<Point[]>([]);
    const [digits, setDigits] = useState<number[]>([]);
    const [price, setPrice] = useState<number | null>(null);
    const [live, setLive] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let disposed = false;
        let subscriptionId: string | null = null;
        let messageSubscription: any = null;
        let candleSeconds = range === 'ticks' ? 0 : Number(range);
        const api = (api_base as any)?.api;
        setPoints([]);
        setDigits([]);
        setPrice(null);
        setLive(false);
        setError('');

        if (!api) {
            setError('Connect to Deriv to view live market data.');
            return undefined;
        }

        const seenTicks = new Set<string>();
        const handleTick = (data: any) => {
            if (typeof data === 'string') {
                try { data = JSON.parse(data); } catch { return; }
            }
            if (data?.msg_type !== 'tick' || data?.tick?.symbol !== symbol) return;
            const tick = data.tick;
            const quote = Number(tick.quote);
            if (!Number.isFinite(quote)) return;
            const epoch = Number(tick.epoch) || Math.floor(Date.now() / 1000);
            const tickKey = `${symbol}:${epoch}:${quote}`;
            if (seenTicks.has(tickKey)) return;
            seenTicks.add(tickKey);
            if (seenTicks.size > 300) seenTicks.clear();
            setPrice(quote);
            setDigits(current => [...current, getLastDigit(quote, symbol)].slice(-12));
            setPoints(current => {
                const next = [...current];
                if (candleSeconds === 0) {
                    next.push({ quote, epoch });
                } else {
                    const bucket = Math.floor(epoch / candleSeconds) * candleSeconds;
                    const last = next[next.length - 1];
                    if (last && Math.floor(last.epoch / candleSeconds) * candleSeconds === bucket) {
                        next[next.length - 1] = { quote, epoch };
                    } else {
                        next.push({ quote, epoch: bucket });
                    }
                }
                return next.slice(-120);
            });
        };

        messageSubscription = api.onMessage?.()?.subscribe?.((message: any) => handleTick(message?.data ?? message));
        const load = async () => {
            try {
                const historyRequest: any = {
                    ticks_history: symbol,
                    end: 'latest',
                    count: RANGE_OPTIONS.find(option => option.value === range)?.count ?? 80,
                    style: candleSeconds === 0 ? 'ticks' : 'candles',
                };
                if (candleSeconds > 0) historyRequest.granularity = candleSeconds;
                const history = await api.send(historyRequest);
                if (disposed) return;
                if (history?.error) throw new Error(history.error.message || 'Deriv history request failed.');
                const source = candleSeconds === 0 ? history?.history : history?.candles;
                const quotes = candleSeconds === 0 ? source?.prices : source?.map((c: any) => c.close);
                const times = candleSeconds === 0 ? source?.times : source?.map((c: any) => c.epoch);
                if (Array.isArray(quotes)) {
                    setPoints(quotes.map((quote: any, index: number) => ({ quote: Number(quote), epoch: Number(times?.[index]) || index })).filter((p: Point) => Number.isFinite(p.quote)));
                    if (quotes.length) setPrice(Number(quotes[quotes.length - 1]));
                    if (candleSeconds === 0) setDigits(quotes.slice(-12).map((q: any) => getLastDigit(Number(q), symbol)));
                }
                const tickResponse = await api.send({ ticks: symbol, subscribe: 1 });
                if (disposed) {
                    const lateId = tickResponse?.subscription?.id;
                    if (lateId) await api.send({ forget: lateId }).catch(() => undefined);
                    return;
                }
                if (tickResponse?.error) throw new Error(tickResponse.error.message || 'Deriv tick subscription failed.');
                subscriptionId = tickResponse?.subscription?.id ?? null;
                handleTick(tickResponse);
                setLive(true);
            } catch (e) {
                if (!disposed) setError(e instanceof Error ? e.message : 'Unable to load live Deriv prices.');
            }
        };
        void load();

        return () => {
            disposed = true;
            messageSubscription?.unsubscribe?.();
            if (subscriptionId) void api.send({ forget: subscriptionId }).catch(() => undefined);
        };
    }, [symbol, range]);

    const path = useMemo(() => {
        if (points.length < 2) return '';
        const values = points.map(point => point.quote);
        const min = Math.min(...values), max = Math.max(...values);
        const spread = max - min || 1;
        return values.map((value, index) => {
            const x = (index / (values.length - 1)) * 1000;
            const y = 260 - ((value - min) / spread) * 220 - 20;
            return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(' ');
    }, [points]);

    return (
        <div className='tp-live-market'>
            <div className='tp-live-market__chart-head'>
                <span>Price <b>{price === null ? '—' : price.toFixed(Number((api_base as any)?.pip_sizes?.[symbol] ?? 2))}</b></span>
                <span className={live ? 'tp-live-market__status is-live' : 'tp-live-market__status'}><i />{live ? 'LIVE DERIV FEED' : 'CONNECTING'}</span>
            </div>
            <div className='tp-live-market__chart'>
                {path ? <svg viewBox='0 0 1000 280' preserveAspectRatio='none' role='img' aria-label={`Live ${symbol} price chart`}>
                    <defs><linearGradient id='tpChartFill' x1='0' x2='0' y1='0' y2='1'><stop offset='0%' stopColor='#9b72ff' stopOpacity='.34'/><stop offset='100%' stopColor='#9b72ff' stopOpacity='0'/></linearGradient></defs>
                    <path d={`${path} L 1000 280 L 0 280 Z`} fill='url(#tpChartFill)' />
                    <path d={path} fill='none' stroke='#9b72ff' strokeWidth='5' strokeLinecap='round' strokeLinejoin='round' vectorEffect='non-scaling-stroke'/>
                </svg> : <div className='tp-live-market__empty'>{error || 'Waiting for live Deriv prices…'}</div>}
                <span className='tp-live-market__price-tag'>{price === null ? '—' : price.toFixed(Number((api_base as any)?.pip_sizes?.[symbol] ?? 2))}</span>
            </div>
            <div className='tp-live-market__digits-label'>Latest last digits</div>
            <div className='tp-live-market__digits' aria-live='polite'>
                {digits.map((digit, index) => <span key={`${index}-${digit}`} className={digit >= 5 ? 'is-highlight' : ''}>{digit}</span>)}
                {!digits.length && <small>Waiting for ticks</small>}
            </div>
            {error && <p className='tp-live-market__error'>{error}</p>}
        </div>
    );
});

const DashboardComponent = observer(({ handleTabChange: _handleTabChange }: Props) => {
    const { client, journal } = useStore();
    const [authMode, setAuthMode] = useState<null | 'register' | 'login'>(null);
    const [authEmail, setAuthEmail] = useState('');
    const [authPassword, setAuthPassword] = useState('');
    const [authBusy, setAuthBusy] = useState(false);
    const [authError, setAuthError] = useState('');
    const [authUser, setAuthUser] = useState<null | { id: string; email: string; emailVerified: boolean }>(null);
    const [authNotice, setAuthNotice] = useState('');
    useEffect(() => { let active = true; fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json()).then(data => { if (active) setAuthUser(data.user || null); }).catch(() => undefined); return () => { active = false; }; }, []);
    const submitAuth = async (event: React.FormEvent) => { event.preventDefault(); if (!authMode || authBusy) return; setAuthBusy(true); setAuthError(''); setAuthNotice(''); try { const response = await fetch('/api/auth/' + authMode, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: authEmail, password: authPassword }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Unable to authenticate.'); setAuthUser(data.user || null); setAuthPassword(''); setAuthMode(null); if (data.emailVerification === 'not_configured') setAuthNotice('Signed in. Email verification and password recovery require an email delivery provider.'); } catch (error) { setAuthError(error instanceof Error ? error.message : 'Unable to authenticate.'); } finally { setAuthBusy(false); } };
    const logoutTradePilot = async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined); setAuthUser(null); setAuthNotice('Signed out of TradePilot. Your Deriv connection is separate.'); };

    // Keep the displayed account balance synchronized with Deriv's live balance stream.
    useEffect(() => {
        if (!client?.is_logged_in) return undefined;
        const api = (api_base as any)?.api;
        if (!api?.send) return undefined;
        let disposed = false;
        let subscriptionId: string | null = null;
        const updateBalance = (message: any) => {
            let data = message?.data ?? message;
            if (typeof data === 'string') {
                try { data = JSON.parse(data); } catch { return; }
            }
            if (data?.msg_type !== 'balance' || typeof data?.balance?.balance !== 'number') return;
            client.setBalance(String(data.balance.balance));
            if (data.balance.currency) client.setCurrency(data.balance.currency);
        };
        const listener = api.onMessage?.()?.subscribe?.(updateBalance);
        const subscribe = async () => {
            try {
                const response = await api.send({ balance: 1, subscribe: 1 });
                if (disposed) {
                    const lateId = response?.subscription?.id;
                    if (lateId) await api.send({ forget: lateId }).catch(() => undefined);
                    return;
                }
                if (response?.error) throw new Error(response.error.message || 'Deriv balance subscription failed.');
                if (typeof response?.balance?.balance === 'number') {
                    client.setBalance(String(response.balance.balance));
                    if (response.balance.currency) client.setCurrency(response.balance.currency);
                }
                subscriptionId = response?.subscription?.id ?? null;
            } catch (error) {
                console.warn('[TradePilot] Live Deriv balance unavailable:', error);
            }
        };
        void subscribe();
        return () => {
            disposed = true;
            listener?.unsubscribe?.();
            if (subscriptionId) void api.send({ forget: subscriptionId }).catch(() => undefined);
        };
    }, [client, client?.is_logged_in]);
    const [screen, setScreen] = useState<Screen>('bots');
    const [selectedBotId, setSelectedBotId] = useState(BOTS[0].id);
    const [selectedMarket, setSelectedMarket] = useState('R_75');
    const [range, setRange] = useState('ticks');
    const [category, setCategory] = useState('Recommended');
    const [search, setSearch] = useState('');
    const bot = BOTS.find(item => item.id === selectedBotId) || BOTS[0];
    const filteredBots = BOTS.filter(item => {
        const matchesSearch = `${item.name} ${item.category} ${item.market}`.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = category === 'All' || category === 'Recommended' || (category === 'Digits' && item.category === 'Digits') || (category === 'Higher/Lower' && ['DIGITOVER', 'DIGITUNDER'].includes(item.contract)) || (category === 'Rise/Fall' && item.category === 'Rise/Fall');
        return matchesSearch && matchesCategory;
    });
    const connectDeriv = async () => {
        try {
            const url = await generateOAuthURL();
            if (url) window.location.assign(url);
        } catch (error) {
            console.error('[TradePilot] Unable to open Deriv login:', error);
        }
    };
    const openMarketView = (item: Bot) => {
        setSelectedBotId(item.id);
        setSelectedMarket(item.symbol);
        setRange('ticks');
        setScreen('detail');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const messages = (journal?.filtered_messages || []).slice(-30).reverse();
    const balance = Number(client?.balance);
    const balanceText = Number.isFinite(balance)
        ? new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(balance)
        : '—';

    return (
        <main className='tp-app'>
            <header className='tp-app__header'>
                <div className='tp-app__brand'><span className='tp-app__logo'>TP</span><span><b>TradePilot</b><small>POWERED BY <em>DERIV</em></small></span></div>
                <div className='tp-app__account'>
                    {authUser ? <div className='tp-tradepilot-account'><span><b>{authUser.email}</b><small>TRADEPILOT ACCOUNT</small></span><button onClick={logoutTradePilot}>Sign out</button></div> : <><button className='tp-app__signup' onClick={() => { setAuthMode('register'); setAuthError(''); }}>Sign up</button><button className='tp-app__login' onClick={() => { setAuthMode('login'); setAuthError(''); }}>Log in</button></>}
                    {client?.is_logged_in ? <div className='tp-account-balance' aria-live='polite'><small>DERIV ACCOUNT · {client.loginid}</small><b>{client.currency || ''} {balanceText}</b><span>Account balance</span></div> : authUser ? <button className='tp-app__connect' onClick={connectDeriv}>Connect Deriv</button> : null}
                </div>
            </header>

            {authNotice && <p className='tp-auth-notice' role='status'>{authNotice}</p>}
            {authMode && <div className='tp-auth-backdrop' role='presentation' onMouseDown={event => { if (event.target === event.currentTarget) setAuthMode(null); }}>
                <form className='tp-auth-modal' onSubmit={submitAuth}>
                    <button className='tp-auth-modal__close' type='button' aria-label='Close' onClick={() => setAuthMode(null)}>×</button>
                    <span className='tp-auth-modal__eyebrow'>TRADEPILOT ACCOUNT</span>
                    <h2>{authMode === 'register' ? 'Create your account' : 'Welcome back'}</h2>
                    <p>{authMode === 'register' ? 'Create a TradePilot account first. Connect Deriv separately after signing in.' : 'Sign in to your TradePilot account.'}</p>
                    <label>Email address<input type='email' autoComplete='email' value={authEmail} onChange={event => setAuthEmail(event.target.value)} required maxLength={254} /></label>
                    <label>Password<input type='password' autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} value={authPassword} onChange={event => setAuthPassword(event.target.value)} required minLength={12} maxLength={128} /></label>
                    <small className='tp-auth-modal__hint'>Use 12–128 characters. Email verification and password reset are not enabled until an email delivery provider is configured.</small>
                    {authError && <p className='tp-auth-modal__error' role='alert'>{authError}</p>}
                    <button className='tp-auth-modal__submit' type='submit' disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'register' ? 'Create account' : 'Log in'}</button>
                    <button className='tp-auth-modal__switch' type='button' onClick={() => { setAuthMode(authMode === 'register' ? 'login' : 'register'); setAuthError(''); }}>{authMode === 'register' ? 'Already have an account? Log in' : 'New to TradePilot? Create an account'}</button>
                </form>
            </div>}
            {screen === 'bots' && <section className='tp-catalog'>
                <div className='tp-catalog__intro'><h1>Recommended Bots</h1><p>Choose a trading strategy to open its own live Deriv chart, last digits, market selector and strategy details.</p></div>
                <div className='tp-catalog__search-row'><label className='tp-catalog__search'><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder='Search markets or strategies' /></label><button className='tp-catalog__help' onClick={() => setCategory('All')}>⌕ <span>Browse all</span></button></div>
                <div className='tp-catalog__filters'>
                    {['Recommended','All','Digits','Rise/Fall','Higher/Lower','Touch'].map((item, index) => <button key={item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}><b>{['☆','▦','#','↕','↟','⌁'][index]}</b>{item}</button>)}
                </div>
                <div className='tp-catalog__section-head'><div><h2>{category === 'Recommended' ? 'Recommended Bots' : category === 'All' ? 'All market views' : category}</h2><p>Choose a bot to open its live chart and dedicated strategy details.</p></div><span>{filteredBots.length} bots</span></div>
                <div className='tp-catalog__list'>
                    {filteredBots.map(item => <button className='tp-bot-row' key={item.id} onClick={() => openMarketView(item)}>
                        <span className={`tp-bot-row__icon tp-bot-row__icon--${item.accent}`}>{item.contract === 'DIGITOVER' ? '>' + item.barrier : item.contract === 'DIGITUNDER' ? '<' + item.barrier : item.contract === 'DIGITEVEN' ? 'E' : item.contract === 'DIGITODD' ? 'O' : item.contract === 'CALL' ? '↗' : '↘'}</span>
                        <span className='tp-bot-row__copy'><b>{item.name}</b><small>{MARKETS.find(market => market.symbol === item.symbol)?.name || item.market}</small></span>
                        <span className='tp-bot-row__meta'><b>{item.category}</b><small>View live ↗</small></span>
                    </button>)}
                    {!filteredBots.length && <div className='tp-catalog__empty'>No matching market views. Try another category or search term.</div>}
                </div>
            </section>}

            {screen === 'detail' && <section className='tp-detail'>
                <div className='tp-detail__topline'><button aria-label='Back to markets' onClick={() => setScreen('bots')}>‹</button><div className={`tp-bot-row__icon tp-bot-row__icon--${bot.accent}`}>{bot.contract === 'DIGITOVER' ? '>' + bot.barrier : bot.contract === 'DIGITUNDER' ? '<' + bot.barrier : bot.contract === 'DIGITEVEN' ? 'E' : bot.contract === 'DIGITODD' ? 'O' : bot.contract === 'CALL' ? '↗' : '↘'}</div><div className='tp-detail__name'><h1>{bot.name}</h1><p>{MARKETS.find(market => market.symbol === selectedMarket)?.name}</p></div><div className='tp-detail__quote'><b>DERIV MARKET</b><small>{selectedMarket}</small></div></div>
                <div className='tp-detail__ranges'>{RANGE_OPTIONS.map(option => <button key={option.value} className={range === option.value ? 'is-active' : ''} onClick={() => setRange(option.value)}>{option.label}</button>)}</div>
                <LiveMarket symbol={selectedMarket} range={range} />
                <section className='tp-settings tp-market-selector'>
                    <h2>Market</h2>
                    <label className='tp-settings__market'><span>Select a Volatility Index</span><select value={selectedMarket} onChange={event => setSelectedMarket(event.target.value)}>{MARKETS.map(market => <option key={market.symbol} value={market.symbol}>{market.name}</option>)}</select></label>
                    <p className='tp-settings__note'>The chart and digit strip use live Deriv market data. Historical digits are not predictions. Trading controls will remain disabled until bot execution and account safeguards are verified.</p>
                </section>
                <section className='tp-how'><h2>Live market information</h2><p>{bot.description}</p><p>Switch between the 13 Volatility Indices above to view their own live price history and tick updates. Your Deriv account balance is displayed in the header when connected.</p></section>
            </section>}

            {screen === 'history' && <section className='tp-history'><h1>History & Journal</h1><p>Recent account messages and market activity from your TradePilot journal.</p>{messages.length ? messages.map((message: any, index: number) => <article key={message.unique_id || index}><span>{message.time || message.date || 'Journal'}</span><b>{String(message.message || '')}</b></article>) : <div className='tp-history__empty'>No journal activity yet.</div>}</section>}

            <nav className='tp-bottom-nav' aria-label='Main navigation'>
                <button className={screen === 'bots' ? 'is-active' : ''} onClick={() => setScreen('bots')}><b>▣</b><span>Home</span></button>
                <button className={screen === 'history' ? 'is-active' : ''} onClick={() => setScreen('history')}><b>◴</b><span>Journal</span></button>
            </nav>
        </main>
    );
});

export default DashboardComponent;
