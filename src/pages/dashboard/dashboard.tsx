import React, { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton';
import { generateOAuthURL } from '@/components/shared';
import { NativeDerivBotEngine, type NativeBotUpdate } from '@/services/native-deriv-bot-engine';
import { DBOT_TABS } from '@/constants/bot-contents';
import './dashboard.scss';

type Props = { handleTabChange: (active_number: number) => void };
type Screen = 'bots' | 'detail';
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
    { id: 'over-two', name: 'Digit Over 2', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 2, description: 'Starts with Digit Over 2 (3–9); after a settled loss, switches to Digit Under 7 (0–6). A win resets the next trade to Over 2. Bounded session with risk limits.', accent: 'over' },
    { id: 'under-seven', name: 'Digit Under 7', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit Under', contract: 'DIGITUNDER', barrier: 7, description: 'Enters Digit Under 7 when the latest digit is 0–6, with directional context and bounded session limits.', accent: 'under' },
    { id: 'over-three', name: 'Digit Over 3', category: 'Digits', market: 'Volatility 100', symbol: 'R_100', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 3, description: 'Digit Over 3 contract. A winning last digit is 4–9.', accent: 'over' },
    { id: 'even-odd-reversal', name: 'Even / Odd Reversal', category: 'Digits', market: 'Volatility 50', symbol: 'R_50', subtitle: 'Reversal parity', contract: 'DIGITEVEN', description: 'Reversal parity strategy: after an even observed last digit it selects Odd; after an odd observed digit it selects Even. It uses the live last digit as an entry condition.', accent: 'parity' },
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

const LiveMarket = observer(({ symbol, range }: { symbol: string; range: string }) => {
    const [points, setPoints] = useState<Point[]>([]);
    const [price, setPrice] = useState<number | null>(null);
    const [live, setLive] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let disposed = false;
        let subscriptionId: string | null = null;
        let messageSubscription: any = null;
        let candleSeconds = range === 'ticks' ? 0 : Number(range);
        let api: any = null;
        setPoints([]);
        setPrice(null);
        setLive(false);
        setError('');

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

        const load = async () => {
            try {
                // The dashboard can mount before APIBase finishes creating its WebSocket.
                // Wait for an open socket instead of failing once and leaving the chart disconnected.
                const connectionDeadline = Date.now() + 20000;
                while (!disposed) {
                    api = (api_base as any)?.api;
                    if (api?.connection?.readyState === 1 && typeof api.send === 'function') break;
                    if (Date.now() >= connectionDeadline) {
                        throw new Error('Deriv market connection is not ready. Reconnect your Deriv account and retry.');
                    }
                    await new Promise(resolve => window.setTimeout(resolve, 250));
                }
                if (disposed) return;
                messageSubscription = api.onMessage?.()?.subscribe?.((message: any) => handleTick(message?.data ?? message));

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
                if (!disposed) {
                    const apiError = (e as any)?.error ?? e;
                    const detail = apiError?.message || (typeof apiError === 'string' ? apiError : '');
                    setError(detail || (e instanceof Error ? e.message : 'Deriv did not return live market data. Check the connection and retry.'));
                }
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
            {error && <p className='tp-live-market__error'>{error}</p>}
        </div>
    );
});

const DashboardComponent = observer(({ handleTabChange: _handleTabChange }: Props) => {
    const { client } = useStore();
    useEffect(() => {
        document.body.classList.add('tp-dashboard-active');
        const introTimer = window.setTimeout(() => setShowIntroAnimation(false), 2400);
        return () => {
            window.clearTimeout(introTimer);
            document.body.classList.remove('tp-dashboard-active');
        };
    }, []);

    const [screen, setScreen] = useState<Screen>('bots');
    const [selectedBotId, setSelectedBotId] = useState(BOTS[0].id);
    const [selectedMarket, setSelectedMarket] = useState('R_75');
    const [stake, setStake] = useState('0.35');
    const [durationTicks, setDurationTicks] = useState('5');
    const [lossMultiplier, setLossMultiplier] = useState('3.5');
    const [takeProfit, setTakeProfit] = useState('10');
    const [maxConsecutiveLosses, setMaxConsecutiveLosses] = useState('3');
    const [sessionStopLoss, setSessionStopLoss] = useState('25');
    const [chartRange, setChartRange] = useState('ticks');
    const [isBotRunning, setIsBotRunning] = useState(false);
    const [nativeUpdate, setNativeUpdate] = useState<NativeBotUpdate | null>(null);
    const engineRef = useRef<NativeDerivBotEngine | null>(null);
    const [runMessage, setRunMessage] = useState('');
    const [settingsMessage, setSettingsMessage] = useState('');
    const [derivAuthMessage, setDerivAuthMessage] = useState('');
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [showIntroAnimation, setShowIntroAnimation] = useState(true);
    const [showTargetProfitModal, setShowTargetProfitModal] = useState(false);
    const [category, setCategory] = useState('Recommended');
    const [search, setSearch] = useState('');
    const bot = BOTS.find(item => item.id === selectedBotId) || BOTS[0];
    const availableAccounts = (client?.account_list || []).filter((account: any) => account?.loginid);
    const selectTradingAccount = (loginid: string) => {
        if (isBotRunning) return;
        window.localStorage.setItem('active_loginid', loginid);
        setAccountMenuOpen(false);
        client?.checkAndRegenerateWebSocket?.();
    };
    useEffect(() => {
        try {
            const saved = JSON.parse(window.localStorage.getItem(`tradepilot.botSettings:${bot.id}`) || '{}');
            setStake(String(saved.stake ?? 0.35));
            setDurationTicks(String(saved.durationTicks ?? 5));
            setLossMultiplier(String(saved.lossMultiplier ?? 3.5));
            setTakeProfit(String(saved.takeProfit ?? 10));
            setMaxConsecutiveLosses(String(saved.maxConsecutiveLosses ?? 3));
            setSessionStopLoss(String(saved.sessionStopLoss ?? 5));
            setSettingsMessage('');
        } catch {
            setSettingsMessage('Saved settings could not be read. Defaults are shown.');
        }
    }, [bot.id]);
    const saveBotSettings = () => {
        const stakeValue = Number(stake);
        const durationValue = Number(durationTicks);
        const lossesValue = Number(maxConsecutiveLosses);
        const stopLossValue = Number(sessionStopLoss);
        if (!Number.isFinite(stakeValue) || stakeValue <= 0 || stakeValue > 1000) return setSettingsMessage('Stake must be greater than 0 and no more than 1,000.');
        if (!Number.isInteger(durationValue) || durationValue < 1 || durationValue > 10) return setSettingsMessage('Duration must be 1–10 ticks.');
        const multiplierValue = Number(lossMultiplier);
        const takeProfitValue = Number(takeProfit);
        if (!Number.isFinite(multiplierValue) || multiplierValue < 1 || multiplierValue > 10) return setSettingsMessage('Loss multiplier must be between 1 and 10.');
        if (!Number.isFinite(takeProfitValue) || takeProfitValue <= 0 || takeProfitValue > 100000) return setSettingsMessage('Take profit must be greater than 0.');
        if (!Number.isInteger(lossesValue) || lossesValue < 1 || lossesValue > 20) return setSettingsMessage('Maximum consecutive losses must be 1–20.');
        if (!Number.isFinite(stopLossValue) || stopLossValue <= 0 || stopLossValue > 100000) return setSettingsMessage('Session stop-loss must be greater than 0.');
        window.localStorage.setItem(`tradepilot.botSettings:${bot.id}`, JSON.stringify({ botId: bot.id, market: selectedMarket, stake: stakeValue, durationTicks: durationValue, lossMultiplier: multiplierValue, takeProfit: takeProfitValue, maxConsecutiveLosses: lossesValue, sessionStopLoss: stopLossValue, updatedAt: new Date().toISOString() }));
        setSettingsMessage('');
    };
    const filteredBots = BOTS.filter(item => {
        const matchesSearch = `${item.name} ${item.category} ${item.market}`.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = category === 'All' || (category === 'Recommended' && ['over-two', 'under-seven', 'over-three', 'even-odd-reversal', 'rise-only'].includes(item.id)) || (category === 'Digits' && item.category === 'Digits') || (category === 'Higher/Lower' && ['DIGITOVER', 'DIGITUNDER'].includes(item.contract)) || (category === 'Rise/Fall' && item.category === 'Rise/Fall');
        return matchesSearch && matchesCategory;
    });
    const connectDeriv = async (prompt?: 'registration') => {
        setDerivAuthMessage('');
        try {
            const url = await generateOAuthURL(prompt);
            if (url) {
                window.location.assign(url);
                return;
            }
            setDerivAuthMessage('Deriv sign-in is not configured. Check the Deriv application ID and redirect URL settings.');
        } catch (error) {
            console.error('[TradePilot] Unable to open Deriv authorization:', error);
            setDerivAuthMessage('Unable to open Deriv right now. Please try again.');
        }
    };
    const prepareAndRunBot = async () => {
        if (!client?.is_logged_in) {
            setRunMessage('Connect your Deriv account before starting this bot.');
            void connectDeriv();
            return;
        }
        if (isBotRunning) return;
        if (!client.is_virtual && !window.confirm('You selected REAL Deriv account ' + client.loginid + '. This bot will purchase real-money contracts through Deriv. Continue?')) return;
        const baseStake = Number(stake);
        const lossFactor = Number(lossMultiplier);
        const maxLosses = Number(maxConsecutiveLosses);
        const durationValue = Number(durationTicks);
        const targetValue = Number(takeProfit);
        const stopLossValue = Number(sessionStopLoss);
        const validationError =
            !Number.isFinite(baseStake) || baseStake <= 0 || baseStake > 1000 ? 'Enter a valid stake between 0.01 and 1,000.' :
            !Number.isFinite(lossFactor) || lossFactor < 1 || lossFactor > 10 ? 'Loss multiplier must be between 1 and 10.' :
            !Number.isInteger(maxLosses) || maxLosses < 1 || maxLosses > 20 ? 'Maximum consecutive losses must be 1–20.' :
            !Number.isInteger(durationValue) || durationValue < 1 || durationValue > 10 ? 'Duration must be 1–10 ticks.' :
            !Number.isFinite(targetValue) || targetValue <= 0 || targetValue > 100000 ? 'Take profit must be greater than zero.' :
            !Number.isFinite(stopLossValue) || stopLossValue <= 0 || stopLossValue > 100000 ? 'Stop loss must be greater than zero.' :
            !['DIGITOVER', 'DIGITUNDER', 'DIGITEVEN', 'DIGITODD', 'CALL', 'PUT'].includes(bot.contract) ? 'This strategy contract is not supported by the native execution engine.' : '';
        if (validationError) {
            setRunMessage(validationError);
            return;
        }
        const engine = new NativeDerivBotEngine();
        engineRef.current = engine;
        setNativeUpdate(null);
        setIsBotRunning(true);
        setRunMessage('Connecting to the native Deriv execution engine…');
        try {
            await engine.run({
                botId: bot.id,
                symbol: selectedMarket,
                contractType: bot.contract as 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'CALL' | 'PUT',
                barrier: bot.barrier,
                stake: baseStake,
                durationTicks: durationValue,
                lossMultiplier: lossFactor,
                takeProfit: targetValue,
                stopLoss: stopLossValue,
                maxConsecutiveLosses: maxLosses,
                currency: client.currency || 'USD',
            }, update => {
                setNativeUpdate(update);
                setRunMessage(update.status === 'stopped' && !update.message.includes('No contract was purchased') ? '' : update.message);
                if (update.status === 'stopped' && update.profit >= targetValue) setShowTargetProfitModal(true);
                if (['stopped', 'error'].includes(update.status)) setIsBotRunning(false);
            });
        } catch (error) {
            setRunMessage(error instanceof Error ? error.message : 'Unable to start the native Deriv bot.');
            setIsBotRunning(false);
        } finally {
            if (engineRef.current === engine) engineRef.current = null;
        }
    };
    const stopNativeBot = () => {
        engineRef.current?.stop();
        setRunMessage('Stop requested. The current Deriv contract will settle before another purchase is allowed.');
    };
    const openMarketView = (item: Bot) => {
        setNativeUpdate(null);
        setShowTargetProfitModal(false);
        setRunMessage('');
        setSelectedBotId(item.id);
        setSelectedMarket(item.symbol);
        setScreen('detail');
        setChartRange('ticks');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    return (
        <main className='tp-app'>
            {showIntroAnimation && <div className='tp-intro' role='status' aria-label='Loading TradePilot Studio'>
                <div className='tp-intro__orbit tp-intro__orbit--clockwise'><i /><i /><i /></div>
                <div className='tp-intro__orbit tp-intro__orbit--counterclockwise'><i /><i /><i /></div>
                <div className='tp-intro__core'><b>TP</b></div>
                <strong>TradePilot<span>.STUDIO</span></strong>
                <small>Please hold on as we connect you to Deriv.</small>
            </div>}
            <header className='tp-app__header'>
                <div className='tp-app__brand'><span className='tp-app__brand-mark'>TP</span><span><b>TradePilot</b><small>.STUDIO</small></span></div>
                {client?.is_logged_in ? <div className='tp-account-picker'><button type='button' className='tp-app__balance' aria-expanded={accountMenuOpen} aria-haspopup='listbox' onClick={() => setAccountMenuOpen(open => !open)}><small>{client.is_virtual ? 'DEMO ACCOUNT' : 'REAL ACCOUNT'} · {client.loginid}</small><b>{client.currency || 'USD'} {Number(client.balance || 0).toFixed(2)} <span aria-hidden='true'>⌄</span></b></button>{accountMenuOpen && <div className='tp-account-picker__menu' role='listbox' aria-label='Choose Deriv trading account'>{availableAccounts.map((account: any) => <button type='button' role='option' aria-selected={account.loginid === client.loginid} key={account.loginid} onClick={() => selectTradingAccount(account.loginid)}><span><b>{account.is_virtual ? 'Demo account' : 'Real account'}</b><small>{account.loginid}</small></span><strong>{account.currency || client.currency} {Number(account.balance || 0).toFixed(2)}</strong></button>)}</div>}</div> : <div className='tp-app__auth'><button type='button' className='tp-app__signup' onClick={() => void connectDeriv('registration')}>Sign up</button><button type='button' className='tp-app__login' onClick={() => void connectDeriv()}>Log in</button></div>}
            </header>
            {derivAuthMessage && <p className='tp-auth-notice' role='alert'>{derivAuthMessage}</p>}
            {screen === 'bots' && <section className='tp-overview'>
                <div className='tp-overview__welcome'>
                    <div>
                        <span className='tp-overview__eyebrow'>TRADEPILOT · LIVE WORKSPACE</span>
                        <h1>Trade with a clearer view.</h1>
                        <p>Monitor Deriv markets, choose a strategy and manage each trading session from one workspace.</p>
                    </div>
                    <div className='tp-overview__connection'>
                        <span className={client?.is_logged_in ? 'is-connected' : ''}><i />{client?.is_logged_in ? 'DERIV CONNECTED' : 'ACCOUNT NOT CONNECTED'}</span>
                        <small>{client?.is_logged_in ? (client.is_virtual ? 'Demo environment' : 'Real-money environment') : 'Connect to load your account and enable trading'}</small>
                    </div>
                </div>
                <div className='tp-overview__metrics'>
                    <article className='tp-overview__metric tp-overview__metric--balance'>
                        <span>ACCOUNT BALANCE</span>
                        <strong>{client?.is_logged_in ? `${client.currency || 'USD'} ${Number(client.balance || 0).toFixed(2)}` : '—'}</strong>
                        <small>{client?.is_logged_in ? `${client.is_virtual ? 'DEMO' : 'REAL'} · ${client.loginid}` : 'Sign in with Deriv to view balance'}</small>
                    </article>
                    <article className='tp-overview__metric'>
                        <span>MARKETS AVAILABLE</span>
                        <strong>{MARKETS.length}</strong>
                        <small>Volatility indices in this workspace</small>
                    </article>
                    <article className='tp-overview__metric'>
                        <span>STRATEGIES</span>
                        <strong>{BOTS.length}</strong>
                        <small>Native Deriv execution workspaces</small>
                    </article>
                    <article className='tp-overview__metric'>
                        <span>SESSION STATUS</span>
                        <strong className={isBotRunning ? 'is-running' : ''}>{isBotRunning ? 'RUNNING' : 'READY'}</strong>
                        <small>{isBotRunning ? 'A trading session is active' : 'No active trading session'}</small>
                    </article>
                </div>
                <div className='tp-overview__market'>
                    <div className='tp-overview__market-head'>
                        <div><span className='tp-overview__eyebrow'>MARKET WATCH</span><h2>Live market overview</h2><p>Real-time quotes from your connected Deriv feed. Viewing prices does not place trades.</p></div>
                        <label><span>Market</span><select value={selectedMarket} onChange={event => setSelectedMarket(event.target.value)}>{MARKETS.map(market => <option key={market.symbol} value={market.symbol}>{market.name}</option>)}</select></label>
                    </div>
                    <div className='tp-overview__range'>{RANGE_OPTIONS.map(option => <button type='button' key={option.value} className={chartRange === option.value ? 'is-active' : ''} onClick={() => setChartRange(option.value)}>{option.label}</button>)}</div>
                    <LiveMarket symbol={selectedMarket} range={chartRange} />
                    <div className='tp-overview__market-foot'><span>Selected instrument: <b>{MARKETS.find(market => market.symbol === selectedMarket)?.name || selectedMarket}</b></span><button type='button' onClick={() => openMarketView(BOTS[0])}>Open trading workspace <b>→</b></button></div>
                </div>
                {!client?.is_logged_in && <div className='tp-overview__connect'><div><b>Connect your Deriv account</b><span>Link Demo or Real to load your balance, stream market data and access native trading.</span></div><button type='button' onClick={() => void connectDeriv()}>Connect Deriv</button></div>}
            </section>}
            {screen === 'bots' && <section className='tp-catalog'>
                <div className='tp-catalog__intro'><span className='tp-catalog__eyebrow'>YOUR TRADING WORKSPACE</span><h1>TradePilot</h1><p>Choose a strategy below to open its own live chart, market controls and bot settings.</p></div>
                <div className='tp-catalog__search-row'><label className='tp-catalog__search'><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder='Search markets or strategies' /></label><button className='tp-catalog__help' onClick={() => setCategory('All')}>⌕ <span>Browse all</span></button></div>
                <div className='tp-catalog__filters'>
                    {['Recommended','All','Digits','Rise/Fall'].map((item, index) => <button key={item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}><b>{['☆','▦','#','↕'][index]}</b>{item}</button>)}
                </div>
                <div className='tp-catalog__section-head'><div><h2>{category === 'Recommended' ? 'Recommended bots' : category === 'All' ? 'All bots' : category}</h2><p>Tap any strategy to open its dedicated live trading workspace.</p></div><span>{filteredBots.length} bots</span></div>
                <div className='tp-bot-grid'>
                    {filteredBots.map(item => <button type='button' className={`tp-template-card tp-template-card--${item.accent}`} key={item.id} onClick={() => openMarketView(item)} aria-label={`Open ${item.name} trading workspace`}>
                        <span className='tp-template-card__top'><span className={`tp-template-card__icon tp-bot-row__icon--${item.accent}`}>{item.contract === 'DIGITOVER' ? '>' + item.barrier : item.contract === 'DIGITUNDER' ? '<' + item.barrier : item.contract === 'DIGITEVEN' ? 'E' : item.contract === 'DIGITODD' ? 'O' : item.contract === 'CALL' ? '↗' : '↘'}</span><span className='tp-template-card__type'>{item.category} strategy</span><span className='tp-template-card__arrow'>↗</span></span>
                        <span className='tp-template-card__name'>{item.name}</span>
                        <span className='tp-template-card__market'>{MARKETS.find(market => market.symbol === item.symbol)?.name || item.market}</span>
                        <span className='tp-template-card__description'>{item.description}</span>
                        <span className='tp-template-card__footer'><span><b>{item.contract}</b><small>Contract type</small></span><span className='tp-template-card__open'>Open live workspace <b>→</b></span></span>
                    </button>)}
                    {!filteredBots.length && <div className='tp-catalog__empty'>No matching bot templates. Try another category or search term.</div>}
                </div>
            </section>}

            {screen === 'detail' && <section className='tp-detail'>
                <div className='tp-detail__topline'><button aria-label='Back to markets' onClick={() => setScreen('bots')}>‹</button><div className={`tp-bot-row__icon tp-bot-row__icon--${bot.accent}`}>{bot.contract === 'DIGITOVER' ? '>' + bot.barrier : bot.contract === 'DIGITUNDER' ? '<' + bot.barrier : bot.contract === 'DIGITEVEN' ? 'E' : bot.contract === 'DIGITODD' ? 'O' : bot.contract === 'CALL' ? '↗' : '↘'}</div><div className='tp-detail__name'><h1>{bot.name}</h1><p>{MARKETS.find(market => market.symbol === selectedMarket)?.name}</p></div><div className='tp-detail__quote'><b>LIVE MARKET</b><small>{MARKETS.find(market => market.symbol === selectedMarket)?.name || 'Selected market'}</small></div></div>
                <div className='tp-chart-ranges'>{RANGE_OPTIONS.map(option => <button type='button' key={option.value} className={chartRange === option.value ? 'is-active' : ''} onClick={() => setChartRange(option.value)}>{option.label}</button>)}</div>
                <LiveMarket symbol={selectedMarket} range={chartRange} />
                <section className='tp-native-status' aria-live='polite'>
                    <div><span className={isBotRunning ? 'tp-native-status__dot is-live' : 'tp-native-status__dot'} /> <b>{nativeUpdate?.status === 'analyzing' ? 'ANALYZING…' : ['proposing', 'buying'].includes(nativeUpdate?.status || '') ? 'PURCHASING…' : nativeUpdate?.status === 'settled' ? 'RESULT' : isBotRunning ? 'BOT RUNNING' : nativeUpdate?.status === 'stopped' ? 'SESSION STOPPED' : 'READY'}</b></div>
                    {runMessage && <p>{runMessage}</p>}
                    <div className='tp-native-status__stats'>
                        <span>Realized P/L <b className={(nativeUpdate?.profit ?? 0) > 0 ? 'tp-pnl is-profit' : (nativeUpdate?.profit ?? 0) < 0 ? 'tp-pnl is-loss' : 'tp-pnl'}>{(nativeUpdate?.profit ?? 0) > 0 ? '🏆 +' : ''}{(nativeUpdate?.profit ?? 0).toFixed(2)} {client?.currency || 'USD'}</b></span>
                        <span>Settled trades <b>{nativeUpdate?.trades ?? 0}</b></span>
                        <span>Market direction <b>{(nativeUpdate?.marketDirection || '—').toUpperCase()}</b></span>
                        {bot.id === 'over-two' && <span>Next contract <b>{nativeUpdate?.activeContractType === 'DIGITUNDER' ? 'UNDER 7' : 'OVER 2'}</b></span>}
                        <span>Latest digit <b>{nativeUpdate?.latestDigit ?? '—'}</b></span>
                        <span>Analysis passes <b>{nativeUpdate?.analysisAttempts ?? 0}/100</b></span>
                        <span>Next stake <b>{(nativeUpdate?.nextStake ?? Number(stake)).toFixed(2)} {client?.currency || 'USD'}</b></span>
                    </div>
                    {nativeUpdate?.lastTrade && <p className={`tp-native-status__last ${nativeUpdate.lastTrade.profit > 0 ? 'is-profit' : nativeUpdate.lastTrade.profit < 0 ? 'is-loss' : ''}`}> {nativeUpdate.lastTrade.profit > 0 ? '🏆 WIN' : nativeUpdate.lastTrade.profit < 0 ? 'LOSS' : 'SETTLED'} · Contract #{nativeUpdate.lastTrade.contractId} · P/L {nativeUpdate.lastTrade.profit > 0 ? '+' : ''}{nativeUpdate.lastTrade.profit.toFixed(2)} {client?.currency || 'USD'}</p>}
                </section>
                <section className='tp-settings tp-market-selector'>
                    <h2>Settings</h2>
                    <label className='tp-settings__market'><span>Deriv market</span><select value={selectedMarket} onChange={event => setSelectedMarket(event.target.value)}>{MARKETS.map(market => <option key={market.symbol} value={market.symbol}>{market.name}</option>)}</select></label>
                    <div className='tp-settings__grid'>
                        <label>First stake<input type='number' min='0.01' max='1000' step='0.01' value={stake} onChange={event => setStake(event.target.value)} /></label>
                        <label>Duration (ticks)<input type='number' min='1' max='10' step='1' value={durationTicks} onChange={event => setDurationTicks(event.target.value)} /></label>
                        <label>After a loss ×<input type='number' min='1' max='10' step='0.1' value={lossMultiplier} onChange={event => setLossMultiplier(event.target.value)} /></label>
                        <label>Take profit<input type='number' min='0.01' max='100000' step='0.01' value={takeProfit} onChange={event => setTakeProfit(event.target.value)} /></label>
                        <label>Max consecutive losses<input type='number' min='1' max='20' step='1' value={maxConsecutiveLosses} onChange={event => setMaxConsecutiveLosses(event.target.value)} /></label>
                        <label>Stop loss<input type='number' min='0.01' max='100000' step='0.01' value={sessionStopLoss} onChange={event => setSessionStopLoss(event.target.value)} /></label>
                    </div>
                    <button type='button' className='tp-settings__save' onClick={saveBotSettings}>Save settings</button>
                    <button type='button' className='tp-settings__run' disabled={!client?.is_logged_in || (!isBotRunning && !api_base.api)} onClick={() => isBotRunning ? stopNativeBot() : void prepareAndRunBot()}>{isBotRunning ? 'Stop bot' : 'Start bot'}</button>
                    {runMessage && <p className='tp-settings__notice' role='status'>{runMessage}</p>}
                    {settingsMessage && <p className='tp-settings__notice' role='status'>{settingsMessage}</p>}
                    {!client?.is_logged_in && <button type='button' className='tp-settings__save tp-settings__connect' onClick={() => void connectDeriv()}>Connect Deriv account</button>}
                </section>
            </section>}

            {showTargetProfitModal && <div className='tp-target-modal' role='presentation'>
                <section className='tp-target-modal__card' role='dialog' aria-modal='true' aria-labelledby='tp-target-modal-title' aria-describedby='tp-target-modal-message'>
                    <button type='button' className='tp-target-modal__dismiss' aria-label='Close target profit message' onClick={() => setShowTargetProfitModal(false)}>×</button>
                    <div className='tp-target-modal__ribbons' aria-hidden='true'><span>✦</span><span>✧</span><span>✦</span><span>✧</span><span>✦</span></div>
                    <div className='tp-target-modal__brand'>
                        <span className='tp-target-modal__brand-mark'>TP<i>↗</i></span>
                        <span><b>TradePilot</b><small>STUDIO</small></span>
                    </div>
                    <div className='tp-target-modal__hero'>
                        <div className='tp-target-modal__trophy' aria-hidden='true'>🏆<span>TP</span></div>
                        <div className='tp-target-modal__diamond' aria-hidden='true'>💎</div>
                        <div className='tp-target-modal__celebrate'>CONGRATULATIONS 🎊</div>
                        <h2 id='tp-target-modal-title'>TARGET PROFIT REACHED</h2>
                    </div>
                    <div className='tp-target-modal__profit'><span>↗</span> +{nativeUpdate?.profit.toFixed(2) ?? '0.00'} <small>{client?.currency || 'USD'}</small></div>
                    <p className='tp-target-modal__take-profit'>TAKE YOUR PROFIT.</p>
                    <p id='tp-target-modal-message' className='tp-target-modal__warning'>🛡 DON'T OVERTRADE.</p>
                    <div className='tp-target-modal__summary'>
                        <span><i>✓</i><small>Settled trades</small><b>{nativeUpdate?.trades ?? 0}</b></span>
                        <span><i>▥</i><small>Session profit</small><b>+{nativeUpdate?.profit.toFixed(2) ?? '0.00'} {client?.currency || 'USD'}</b></span>
                        <span><i>◷</i><small>Bot status</small><b>Stopped</b></span>
                    </div>
                    <button type='button' className='tp-target-modal__ok' autoFocus onClick={() => setShowTargetProfitModal(false)}><span>✓</span> OK · CLOSE</button>
                    <small className='tp-target-modal__foot'>Your bot has stopped. No more trades will be placed in this session.</small>
                </section>
            </div>}

        </main>
    );
});

export default DashboardComponent;
