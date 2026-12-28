import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton';
import { DBOT_TABS } from '@/constants/bot-contents';
import { generateOAuthURL } from '@/components/shared';
import { PREMIUM_BOT_XML, buildPremiumBotXmlForContract } from '@/pages/premium-bots/premium-bot-xml';
import './dashboard.scss';

type Props = { handleTabChange: (active_number: number) => void };
type Screen = 'bots' | 'detail' | 'history';
type Bot = { id: string; name: string; category: string; market: string; symbol: string; subtitle: string; contract: string; description: string; accent: string };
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
    { id: 'over-two-recovery', name: 'Digit Over 2', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit strategy', contract: 'DIGITOVER', description: 'Buys Digit Over 2 contracts only. The winning last digits are 3–9. It never switches to an Under contract.', accent: 'over' },
    { id: 'parity-ai', name: 'Even / Odd Sniper', category: 'Digits', market: 'Volatility 100', symbol: 'R_100', subtitle: 'Parity strategy', contract: 'DIGITODD', description: 'Uses the configured parity trigger and submits only the selected Even or Odd contract.', accent: 'parity' },
    { id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', category: 'Rise/Fall', market: 'Volatility 50', symbol: 'R_50', subtitle: 'Direction strategy', contract: 'CALL', description: 'A fixed-direction Rise or Fall template. It does not alternate between both directions.', accent: 'direction' },
    { id: 'rise-fall', name: 'Rise / Fall Auto', category: 'Rise/Fall', market: 'Volatility 25', symbol: 'R_25', subtitle: 'Direction strategy', contract: 'CALL', description: 'A one-tick Rise or Fall template with bounded stake progression and a consecutive-loss limit.', accent: 'rise' },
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

const DashboardComponent = observer(({ handleTabChange }: Props) => {
    const { dashboard, load_modal, client, journal } = useStore();
    const [screen, setScreen] = useState<Screen>('bots');
    const [selectedBotId, setSelectedBotId] = useState(BOTS[0].id);
    const [selectedMarket, setSelectedMarket] = useState('R_75');
    const [range, setRange] = useState('ticks');
    const [category, setCategory] = useState('Recommended');
    const [search, setSearch] = useState('');
    const [stake, setStake] = useState('0.35');
    const [loading, setLoading] = useState(false);
    const [notice, setNotice] = useState('');
    const bot = BOTS.find(item => item.id === selectedBotId) || BOTS[0];
    const filteredBots = BOTS.filter(item => {
        const matchesSearch = `${item.name} ${item.category} ${item.market}`.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = category === 'All' || category === 'Recommended' || (category === 'Digits' && item.category === 'Digits') || (category === 'Higher/Lower' && item.id === 'over-two-recovery') || (category === 'Rise/Fall' && item.category === 'Rise/Fall');
        return matchesSearch && matchesCategory;
    });

    const login = async () => {
        try {
            const url = await generateOAuthURL();
            if (url) window.location.assign(url);
        } catch (e) {
            setNotice(e instanceof Error ? e.message : 'Unable to open Deriv login.');
        }
    };

    const openBot = (item: Bot) => {
        setSelectedBotId(item.id);
        setSelectedMarket(item.symbol);
        setRange('ticks');
        setNotice('');
        setScreen('detail');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const loadBot = async () => {
        const amount = Number(stake);
        if (!Number.isFinite(amount) || amount <= 0) {
            setNotice('Enter a valid stake greater than zero.');
            return;
        }
        setLoading(true);
        setNotice('');
        try {
            let xml = bot.id === 'over-two-recovery'
                ? PREMIUM_BOT_XML[bot.id]
                : buildPremiumBotXmlForContract(bot.id, bot.contract as any);
            xml = xml.replace('<field name="SYMBOL_LIST">R_100</field>', `<field name="SYMBOL_LIST">${selectedMarket}</field>`);
            xml = xml.replace('<field name="CURRENCY_LIST">USD</field>', `<field name="CURRENCY_LIST">${client?.currency || 'USD'}</field>`);
            const setVariable = (name: string, value: number) => {
                const escaped = name;
                const pattern = new RegExp('(<field name="VAR"[^>]*>' + escaped + '</field><value name="VALUE"><block type="math_number"><field name="NUM">)[^<]+');
                xml = xml.replace(pattern, '$1' + String(value));
            };
            setVariable('Premium Base Stake', amount);
            setVariable('Premium Current Stake', amount);
            setVariable('Premium Maximum Stake', bot.id === 'over-two-recovery' ? amount : amount * 8);
            await load_modal.loadPremiumBotStrategy(xml, bot.name);
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({ id: bot.id, name: bot.name, contract: bot.contract, symbol: selectedMarket, stake: amount }));
            dashboard.setActiveTab(DBOT_TABS.BOT_BUILDER);
            setNotice('Strategy loaded into Bot Builder. Review the XML and account settings, then press Run there. Opening a bot never places a trade.');
        } catch (e) {
            setNotice(e instanceof Error ? e.message : 'Unable to load this bot strategy.');
        } finally {
            setLoading(false);
        }
    };

    const messages = (journal?.filtered_messages || []).slice(-30).reverse();

    return (
        <main className='tp-app'>
            <header className='tp-app__header'>
                <div className='tp-app__brand'><span className='tp-app__logo'>TP</span><span><b>TradePilot</b><small>POWERED BY <em>DERIV</em></small></span></div>
                <div className='tp-app__account'>
                    {client?.is_logged_in ? <span className='tp-app__account-id'>{client.loginid}</span> : <><button className='tp-app__signup' onClick={login}>Sign up</button><button className='tp-app__login' onClick={login}>Log in</button></>}
                </div>
            </header>

            {screen === 'bots' && <section className='tp-catalog'>
                <div className='tp-catalog__intro'><h1>Deriv Trading Bots</h1><p>Explore automated strategies and run them on your own Deriv account. Start with a demo account.</p></div>
                <div className='tp-catalog__search-row'><label className='tp-catalog__search'><span>⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder='Search bots' /></label><button className='tp-catalog__help' onClick={() => setNotice('Choose a bot, review its live market data and settings, then load its XML into Bot Builder. You must press Run to start it.')}>ⓘ <span>How to use</span></button></div>
                <div className='tp-catalog__filters'>
                    {['Recommended','All','Digits','Rise/Fall','Higher/Lower','Touch'].map((item, index) => <button key={item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}><b>{['☆','▦','#','↕','↟','⌁'][index]}</b>{item}</button>)}
                </div>
                <div className='tp-catalog__section-head'><div><h2>{category === 'Recommended' ? 'Recommended bots' : category === 'All' ? 'All bots' : category}</h2><p>Strategy templates for your Deriv account. Any bot can lose money.</p></div><span>{filteredBots.length} strategies</span></div>
                <div className='tp-catalog__list'>
                    {filteredBots.map(item => <button className='tp-bot-row' key={item.id} onClick={() => openBot(item)}>
                        <span className={`tp-bot-row__icon tp-bot-row__icon--${item.accent}`}>{item.id === 'over-two-recovery' ? '>2' : item.id === 'parity-ai' ? '∿' : item.id === 'only-up-down' ? '↕' : '↗'}</span>
                        <span className='tp-bot-row__copy'><b>{item.name}</b><small>{item.market}</small></span>
                        <span className='tp-bot-row__spark' aria-hidden='true'><i/><i/><i/><i/><i/><i/><i/><i/></span>
                        <span className='tp-bot-row__meta'><b>{item.contract === 'DIGITOVER' ? 'Over 2' : item.category}</b><small>Open ↗</small></span>
                    </button>)}
                    {!filteredBots.length && <div className='tp-catalog__empty'>No bot templates in this category yet. Choose Digits or Rise/Fall to see available strategies.</div>}
                </div>
            </section>}

            {screen === 'detail' && <section className='tp-detail'>
                <div className='tp-detail__topline'><button onClick={() => setScreen('bots')}>‹</button><div className={`tp-bot-row__icon tp-bot-row__icon--${bot.accent}`}>{bot.id === 'over-two-recovery' ? '>2' : bot.id === 'parity-ai' ? '∿' : '↗'}</div><div className='tp-detail__name'><h1>{bot.name}</h1><p>{MARKETS.find(m => m.symbol === selectedMarket)?.name}</p></div><div className='tp-detail__quote'><b>Live market</b><small>{selectedMarket}</small></div></div>
                <div className='tp-detail__ranges'>{RANGE_OPTIONS.map(option => <button key={option.value} className={range === option.value ? 'is-active' : ''} onClick={() => setRange(option.value)}>{option.label}</button>)}</div>
                <LiveMarket symbol={selectedMarket} range={range} />
                <section className='tp-settings'>
                    <h2>Settings</h2>
                    <label className='tp-settings__market'>Market<select value={selectedMarket} onChange={e => setSelectedMarket(e.target.value)}>{MARKETS.map(m => <option key={m.symbol} value={m.symbol}>{m.name}</option>)}</select></label>
                    <div className='tp-settings__grid'><label>First stake<input type='number' min='0.01' step='0.01' value={stake} onChange={e => setStake(e.target.value)} /></label><div className='tp-settings__readout'><span>Contract</span><b>{bot.contract === 'DIGITOVER' ? 'Digit Over 2' : bot.contract === 'DIGITODD' ? 'Digit Odd' : 'Rise / Fall'}</b></div></div>
                    <div className='tp-settings__risk'><b>Risk controls in XML</b><span>{bot.id === 'over-two-recovery' ? 'Fixed stake · no Martingale · 3-loss stop' : '1.5× capped progression · 3 consecutive-loss limit'}</span></div>
                    <p className='tp-settings__note'>{bot.description} Historical digit frequencies describe past ticks only; they do not predict the next tick or guarantee a win.</p>
                    <button className='tp-settings__run' onClick={() => void loadBot()} disabled={loading}>{loading ? 'Preparing strategy…' : 'Load bot in Run workspace'}</button>
                    {notice && <p className='tp-settings__notice' role='status'>{notice}</p>}
                </section>
                <section className='tp-how'><h2>How it trades</h2><p>{bot.description}</p><p>Live prices and digits come from Deriv's tick feed. The chart and digit strip are market data, not a signal or a promise of profitability.</p></section>
            </section>}

            {screen === 'history' && <section className='tp-history'><h1>History & Journal</h1><p>Recent bot events and account messages from your TradePilot journal.</p>{messages.length ? messages.map((message: any, index: number) => <article key={message.unique_id || index}><span>{message.time || message.date || 'Journal'}</span><b>{String(message.message || '')}</b></article>) : <div className='tp-history__empty'>No journal activity yet. Load a strategy and run it from the Bot Builder to see account events here.</div>}</section>}

            <nav className='tp-bottom-nav' aria-label='Main navigation'>
                <button className={screen === 'bots' ? 'is-active' : ''} onClick={() => setScreen('bots')}><b>▣</b><span>Bots</span></button>
                <button className={screen === 'detail' ? 'is-active' : ''} onClick={() => screen === 'detail' ? void loadBot() : handleTabChange(DBOT_TABS.BOT_BUILDER)}><b>▷</b><span>Run</span></button>
                <button className={screen === 'history' ? 'is-active' : ''} onClick={() => setScreen('history')}><b>◴</b><span>History</span></button>
            </nav>
        </main>
    );
});

export default DashboardComponent;
