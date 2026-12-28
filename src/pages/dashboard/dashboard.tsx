import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton';
import { generateOAuthURL } from '@/components/shared';
import TradeAnimation from '@/components/trade-animation';
import { PREMIUM_BOT_XML, buildPremiumBotXmlForContract, buildEvenOddReversalBotXml } from '@/pages/premium-bots/premium-bot-xml';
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
    { id: 'over-two', name: 'Digit Over 2', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 2, description: 'Digit Over 2 contract. A winning last digit is 3–9. This bot does not switch to Under.', accent: 'over' },
    { id: 'over-three', name: 'Digit Over 3', category: 'Digits', market: 'Volatility 100', symbol: 'R_100', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 3, description: 'Digit Over 3 contract. A winning last digit is 4–9.', accent: 'over' },
    { id: 'even-only', name: 'Even Digit', category: 'Digits', market: 'Volatility 25', symbol: 'R_25', subtitle: 'Parity', contract: 'DIGITEVEN', description: 'Digit Even contract. Wins on an even last digit.', accent: 'parity' },
    { id: 'odd-only', name: 'Odd Digit', category: 'Digits', market: 'Volatility 10', symbol: 'R_10', subtitle: 'Parity', contract: 'DIGITODD', description: 'Digit Odd contract. Wins on an odd last digit.', accent: 'parity' },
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
    const { client, load_modal, run_panel } = useStore();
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
    const [xmlReady, setXmlReady] = useState(false);
    const [runMessage, setRunMessage] = useState('');
    const [settingsMessage, setSettingsMessage] = useState('');
    const [derivAuthMessage, setDerivAuthMessage] = useState('');
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [showIntroAnimation, setShowIntroAnimation] = useState(true);
    const [category, setCategory] = useState('Recommended');
    const [search, setSearch] = useState('');
    const bot = BOTS.find(item => item.id === selectedBotId) || BOTS[0];
    const availableAccounts = (client?.account_list || []).filter((account: any) => account?.loginid);
    const selectTradingAccount = (loginid: string) => {
        if (run_panel?.is_running || (api_base as any)?.is_running) return;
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
        setSettingsMessage('Settings saved for this strategy on this device.');
    };
    const filteredBots = BOTS.filter(item => {
        const matchesSearch = `${item.name} ${item.category} ${item.market}`.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = category === 'All' || (category === 'Recommended' && ['over-two', 'over-three', 'even-only', 'even-odd-reversal', 'rise-only'].includes(item.id)) || (category === 'Digits' && item.category === 'Digits') || (category === 'Higher/Lower' && ['DIGITOVER', 'DIGITUNDER'].includes(item.contract)) || (category === 'Rise/Fall' && item.category === 'Rise/Fall');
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
        if (!client.is_virtual && !window.confirm(`You selected REAL Deriv account ${client.loginid}. This strategy will submit real-money contracts through Deriv. Continue?`)) return;
        if (bot.id === 'over-three') {
            setRunMessage('This strategy does not yet have a validated XML template. It cannot be started from this screen.');
            return;
        }
        try {
            setRunMessage('Preparing the selected strategy in the TradePilot execution engine…');
            const active = bot.id === 'even-odd-reversal'
                ? { template: 'even-odd-reversal', contract: 'DIGITEVEN' as const }
                : bot.id === 'over-two'
                ? { template: 'over-two-recovery', contract: 'DIGITOVER' as const }
                : bot.id === 'even-only'
                    ? { template: 'parity-ai', contract: 'DIGITEVEN' as const }
                    : bot.id === 'odd-only'
                        ? { template: 'parity-ai', contract: 'DIGITODD' as const }
                        : bot.id === 'rise-only'
                            ? { template: 'rise-fall', contract: 'CALL' as const }
                            : { template: 'rise-fall', contract: 'PUT' as const };
            let xml = active.template === 'over-two-recovery'
                ? PREMIUM_BOT_XML[active.template]
                : active.template === 'even-odd-reversal'
                    ? buildEvenOddReversalBotXml()
                    : buildPremiumBotXmlForContract(active.template, active.contract, bot.barrier ?? 2, 7);
            xml = xml.replace(/(<field name="SYMBOL_LIST">)[^<]+/, `$1${selectedMarket}`);
            const baseStake = Number(stake);
            const lossFactor = Number(lossMultiplier);
            const maxLosses = Number(maxConsecutiveLosses);
            const maximumStake = Math.min(1000, baseStake * Math.pow(lossFactor, maxLosses));
            const durationValue = Number(durationTicks);
            const targetValue = Number(takeProfit);
            const stopLossValue = Number(sessionStopLoss);
            if (!Number.isFinite(baseStake) || baseStake <= 0 || baseStake > 1000) throw new Error('Enter a valid stake between 0.01 and 1,000.');
            if (!Number.isFinite(lossFactor) || lossFactor < 1 || lossFactor > 10) throw new Error('Loss multiplier must be between 1 and 10.');
            if (!Number.isInteger(maxLosses) || maxLosses < 1 || maxLosses > 20) throw new Error('Maximum consecutive losses must be 1–20.');
            if (!Number.isFinite(maximumStake) || maximumStake < baseStake) throw new Error('The configured progression exceeds the supported stake cap.');
            if (!Number.isInteger(durationValue) || durationValue < 1 || durationValue > 10) throw new Error('Duration must be 1–10 ticks.');
            if (!Number.isFinite(targetValue) || targetValue <= 0 || targetValue > 100000) throw new Error('Take profit must be greater than zero.');
            if (!Number.isFinite(stopLossValue) || stopLossValue <= 0 || stopLossValue > 100000) throw new Error('Stop loss must be greater than zero.');
            xml = xml.replace(/(<block type="variables_set" id="[^"]*-base">[\s\S]*?<value name="VALUE"><block type="math_number"><field name="NUM">)1(<\/field><\/block><\/value>)/, `$1${baseStake}$2`);
            xml = xml.replace(/(<field name="NUM">)1\.5(<\/field>)/g, `$1${lossFactor}$2`);
            xml = xml.replace(/(<value name="DURATION"><shadow type="math_number"><field name="NUM">)\d+(<\/field><\/shadow><\/value>)/, `$1${durationValue}$2`);
            xml = xml.replace(/(<block type="variables_set" id="[^"]*-max-stake">[\s\S]*?<field name="NUM">)8(<\/field>)/, `$1${maximumStake}$2`);
            xml = xml.replace(/(<block type="variables_set" id="[^"]*-max-losses">[\s\S]*?<field name="NUM">)3(<\/field>)/, `$1${maxLosses}$2`);
            await load_modal.loadPremiumBotStrategy(xml, bot.name);
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({ id: active.template, name: bot.name, contract: active.contract, symbol: selectedMarket, stake: baseStake, lossMultiplier: lossFactor, maxConsecutiveLosses: maxLosses }));
            window.localStorage.setItem('tradepilot.sessionProfitTarget', String(targetValue));
            window.localStorage.setItem('tradepilot.sessionStopLoss', String(stopLossValue));
            window.localStorage.setItem('tradepilot.aiAutoRun', 'true');
            setXmlReady(true);
            setRunMessage('Strategy loaded. Starting through TradePilot’s native execution engine…');
            await run_panel.onRunButtonClick();
            setRunMessage('The TradePilot run command was sent. Check the execution status before leaving this screen.');
        } catch (error) {
            window.localStorage.removeItem('tradepilot.aiAutoRun');
            setRunMessage(error instanceof Error ? error.message : 'Unable to prepare this bot.');
        }
    };
    const openMarketView = (item: Bot) => {
        setXmlReady(false);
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
                <small>CONNECTING YOUR TRADING WORKSPACE</small>
            </div>}
            <header className='tp-app__header'>
                <div className='tp-app__brand'><span className='tp-app__brand-mark'>TP</span><span><b>TradePilot</b><small>POWERED BY DERIV</small></span></div>
                {client?.is_logged_in ? <div className='tp-account-picker'><button type='button' className='tp-app__balance' aria-expanded={accountMenuOpen} aria-haspopup='listbox' onClick={() => setAccountMenuOpen(open => !open)}><small>{client.is_virtual ? 'DEMO ACCOUNT' : 'REAL ACCOUNT'} · {client.loginid}</small><b>{client.currency || 'USD'} {Number(client.balance || 0).toFixed(2)} <span aria-hidden='true'>⌄</span></b></button>{accountMenuOpen && <div className='tp-account-picker__menu' role='listbox' aria-label='Choose Deriv trading account'>{availableAccounts.map((account: any) => <button type='button' role='option' aria-selected={account.loginid === client.loginid} key={account.loginid} onClick={() => selectTradingAccount(account.loginid)}><span><b>{account.is_virtual ? 'Demo account' : 'Real account'}</b><small>{account.loginid}</small></span><strong>{account.currency || client.currency} {Number(account.balance || 0).toFixed(2)}</strong></button>)}</div>}</div> : <div className='tp-app__auth'><button type='button' className='tp-app__signup' onClick={() => void connectDeriv('registration')}>Sign up</button><button type='button' className='tp-app__login' onClick={() => void connectDeriv()}>Log in</button></div>}
            </header>
            {derivAuthMessage && <p className='tp-auth-notice' role='alert'>{derivAuthMessage}</p>}
            {screen === 'bots' && <section className='tp-catalog'>
                <div className='tp-catalog__intro'><span className='tp-catalog__eyebrow'>YOUR TRADING WORKSPACE</span><h1>TradePilot</h1><p>Choose a strategy below to open its own live chart, market controls and bot settings.</p></div>
                <div className='tp-catalog__search-row'><label className='tp-catalog__search'><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder='Search markets or strategies' /></label><button className='tp-catalog__help' onClick={() => setCategory('All')}>⌕ <span>Browse all</span></button></div>
                <div className='tp-catalog__filters'>
                    {['Recommended','All','Digits','Rise/Fall'].map((item, index) => <button key={item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}><b>{['☆','▦','#','↕'][index]}</b>{item}</button>)}
                </div>
                <div className='tp-catalog__section-head'><div><h2>{category === 'Recommended' ? 'Recommended bots' : category === 'All' ? 'All bots' : category}</h2><p>Tap any strategy to open its dedicated live trading workspace.</p></div><span>{filteredBots.length} bots</span></div>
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
                <div className='tp-chart-ranges'>{RANGE_OPTIONS.map(option => <button type='button' key={option.value} className={chartRange === option.value ? 'is-active' : ''} onClick={() => setChartRange(option.value)}>{option.label}</button>)}</div>
                <LiveMarket symbol={selectedMarket} range={chartRange} />
                <TradeAnimation className='tp-detail__execution-status' should_show_overlay />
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
                    <button type='button' className='tp-settings__run' disabled={!client?.is_logged_in || (!run_panel?.is_stop_button_visible && runMessage.startsWith('Preparing'))} onClick={() => run_panel?.is_stop_button_visible ? run_panel.onStopBotClick() : void prepareAndRunBot()}>
                        {run_panel?.is_stop_button_visible ? 'Stop this bot' : 'Run this bot'}
                    </button>
                    {runMessage && <p className='tp-settings__notice' role='status'>{runMessage}</p>}
                    {settingsMessage && <p className='tp-settings__notice' role='status'>{settingsMessage}</p>}
                    {!client?.is_logged_in && <button type='button' className='tp-settings__save tp-settings__connect' onClick={() => void connectDeriv()}>Connect Deriv account</button>}
                    <p className='tp-settings__note'>Live prices, account balances, proposals and contract purchases use the authenticated Deriv API. The selected stake, duration and loss progression are applied to the loaded Blockly strategy. Session take-profit and stop-loss limits are monitored by TradePilot between settled contracts; they do not forcibly close an already-open contract. Real-account runs require an additional confirmation.</p>
                </section>
                <section className='tp-how'><h2>Live market information</h2><p>{bot.description}</p><p>Switch between the 13 Volatility Indices to view their own live price history and tick updates. The chart is rendered in the TradePilot workspace.</p></section>
            </section>}


        </main>
    );
});

export default DashboardComponent;
