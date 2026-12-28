import React, { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton';
import { generateOAuthURL } from '@/components/shared';
import ChartWrapper from '../chart/chart-wrapper';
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
    const { client, chart_store } = useStore();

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
    }, [client, client?.is_logged_in, client?.loginid]);
    const [screen, setScreen] = useState<Screen>('bots');
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
    const [selectedBotId, setSelectedBotId] = useState(BOTS[0].id);
    const [selectedMarket, setSelectedMarket] = useState('R_75');
    const [stake, setStake] = useState('0.35');
    const [durationTicks, setDurationTicks] = useState('5');
    const [lossMultiplier, setLossMultiplier] = useState('1.5');
    const [takeProfit, setTakeProfit] = useState('10');
    const [maxConsecutiveLosses, setMaxConsecutiveLosses] = useState('3');
    const [sessionStopLoss, setSessionStopLoss] = useState('5');
    const [settingsMessage, setSettingsMessage] = useState('');
    const [derivAuthMessage, setDerivAuthMessage] = useState('');
    const [runMessage, setRunMessage] = useState('');
    const [isSubmittingTrade, setIsSubmittingTrade] = useState(false);
    const [category, setCategory] = useState('Recommended');
    const [search, setSearch] = useState('');
    const bot = BOTS.find(item => item.id === selectedBotId) || BOTS[0];
    useEffect(() => { chart_store.onSymbolChange(selectedMarket); }, [chart_store, selectedMarket]);
    useEffect(() => {
        try {
            const saved = JSON.parse(window.localStorage.getItem(`tradepilot.botSettings:${bot.id}`) || '{}');
            setStake(String(saved.stake ?? 0.35));
            setDurationTicks(String(saved.durationTicks ?? 5));
            setLossMultiplier(String(saved.lossMultiplier ?? 1.5));
            setTakeProfit(String(saved.takeProfit ?? 10));
            setMaxConsecutiveLosses(String(saved.maxConsecutiveLosses ?? 3));
            setSessionStopLoss(String(saved.sessionStopLoss ?? 5));
            setSettingsMessage('');
        } catch {
            setSettingsMessage('Saved settings could not be read. Defaults are shown.');
        }
    }, [bot.id]);
    const runBotOnce = async () => {
        setRunMessage('');
        if (!client?.is_logged_in) {
            setRunMessage('Connect your Deriv account using the Log in button before placing a trade.');
            return;
        }
        const api = (api_base as any)?.api;
        if (!api?.send) {
            setRunMessage('Deriv connection is not ready. Reconnect and try again.');
            return;
        }
        const amount = Number(stake);
        const duration = Number(durationTicks);
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1000 || !Number.isInteger(duration) || duration < 1 || duration > 10) {
            setRunMessage('Check the stake and duration settings before running this strategy.');
            return;
        }
        const isVirtual = (client as any).is_virtual === true;
        if (!isVirtual && !window.confirm(`You are connected to a real Deriv account. Place one ${bot.name} contract on ${selectedMarket} for ${client.currency || 'USD'} ${amount.toFixed(2)}?`)) return;
        setIsSubmittingTrade(true);
        try {
            const proposalRequest: Record<string, any> = {
                proposal: 1,
                amount,
                basis: 'stake',
                contract_type: bot.contract,
                currency: client.currency || 'USD',
                duration,
                duration_unit: 't',
                symbol: selectedMarket,
            };
            if (bot.barrier !== undefined) proposalRequest.barrier = String(bot.barrier);
            const proposalResponse = await api.send(proposalRequest);
            if (proposalResponse?.error) throw new Error(proposalResponse.error.message || 'Deriv could not price this contract.');
            const proposal = proposalResponse?.proposal;
            if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) throw new Error('Deriv did not return a valid contract proposal.');
            const buyResponse = await api.send({ buy: proposal.id, price: Number(proposal.ask_price) });
            if (buyResponse?.error) throw new Error(buyResponse.error.message || 'Deriv rejected the purchase request.');
            const contractId = buyResponse?.buy?.contract_id;
            if (!contractId) throw new Error('Deriv did not confirm a contract ID. Check your Deriv statement before retrying.');
            setRunMessage(`Trade placed successfully. Contract #${contractId} · ${bot.name} · ${selectedMarket}.`);
        } catch (error) {
            setRunMessage(error instanceof Error ? error.message : 'Unable to place the Deriv contract.');
        } finally {
            setIsSubmittingTrade(false);
        }
    };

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
        setSettingsMessage('Settings saved for this strategy on this device. Trade execution is not enabled in this build yet.');
    };
    const filteredBots = BOTS.filter(item => {
        const matchesSearch = `${item.name} ${item.category} ${item.market}`.toLowerCase().includes(search.toLowerCase());
        const matchesCategory = category === 'All' || (category === 'Recommended' && ['over-two', 'over-three', 'even-only', 'rise-only'].includes(item.id)) || (category === 'Digits' && item.category === 'Digits') || (category === 'Higher/Lower' && ['DIGITOVER', 'DIGITUNDER'].includes(item.contract)) || (category === 'Rise/Fall' && item.category === 'Rise/Fall');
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
    const openMarketView = (item: Bot) => {
        setSelectedBotId(item.id);
        setSelectedMarket(item.symbol);
        setScreen('detail');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const balance = Number(client?.balance);
    const balanceText = Number.isFinite(balance)
        ? new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(balance)
        : '—';
    const availableAccounts = (client?.active_accounts || []).filter((account: any) => account?.loginid);
    const switchDerivAccount = async (account: any) => {
        if (!account?.loginid || account.loginid === client?.loginid || isSwitchingAccount) return;
        setIsSwitchingAccount(true);
        setDerivAuthMessage('Switching Deriv account and refreshing its balance…');
        try {
            localStorage.setItem('active_loginid', account.loginid);
            localStorage.setItem('account_type', account.is_virtual ? 'demo' : 'real');
            await api_base.init(true);
            setAccountMenuOpen(false);
            setDerivAuthMessage('Deriv account switched. Waiting for the selected account balance…');
        } catch (error) {
            setDerivAuthMessage(error instanceof Error ? error.message : 'Could not switch Deriv account.');
        } finally {
            setIsSwitchingAccount(false);
        }
    };

    return (
        <main className='tp-app'>
            <header className='tp-app__header'>
                <div className='tp-app__brand' aria-hidden='true'><span className='tp-app__brand-mark'>TP</span><span><b>TradePilot</b><small>POWERED BY DERIV</small></span></div>
                <div className='tp-app__account'>
                    <div className='tp-account-menu-wrap'>
                        <button type='button' className='tp-account-balance tp-account-balance--button' aria-expanded={accountMenuOpen} aria-haspopup='true' onClick={() => client?.is_logged_in ? setAccountMenuOpen(open => !open) : void connectDeriv()}>
                            <small>{client?.is_logged_in ? `${(client as any).is_virtual ? 'DEMO' : 'REAL'} ACCOUNT · ${client.loginid}` : 'DERIV ACCOUNT'}</small>
                            <b>{client?.is_logged_in ? `${client.currency || ''} ${balanceText}` : 'Connect Deriv'}</b>
                            <span>{client?.is_logged_in ? 'Choose account ▾' : 'Log in or create account'}</span>
                        </button>
                        {accountMenuOpen && client?.is_logged_in && <div className='tp-account-menu' role='menu'>
                            <strong>Choose trading account</strong>
                            {availableAccounts.map((account: any) => <button type='button' role='menuitem' key={account.loginid} disabled={isSwitchingAccount} className={account.loginid === client.loginid ? 'is-selected' : ''} onClick={() => void switchDerivAccount(account)}>
                                <span><b>{account.is_virtual ? 'Demo account' : 'Real account'}</b><small>{account.loginid}</small></span>
                                <strong>{account.currency || client.currency} {Number(account.balance || 0).toFixed(2)}</strong>
                                {account.loginid === client.loginid && <em>Selected</em>}
                            </button>)}
                            {!availableAccounts.length && <p>Deriv has not returned an account list yet. Reconnect to Deriv to load available accounts.</p>}
                            <button type='button' className='tp-account-menu__close' onClick={() => setAccountMenuOpen(false)}>Close</button>
                        </div>}
                    </div>
                </div>
            </header>
            {derivAuthMessage && <p className='tp-auth-notice' role='alert'>{derivAuthMessage}</p>}
            {screen === 'bots' && <section className='tp-catalog'>
                <div className='tp-catalog__intro'><h1>Deriv Trading Bots</h1><p>Choose a strategy, open its live market chart, review the latest digits and configure your bot.</p></div>
                <div className='tp-catalog__search-row'><label className='tp-catalog__search'><span>⌕</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder='Search markets or strategies' /></label><button className='tp-catalog__help' onClick={() => setCategory('All')}>⌕ <span>Browse all</span></button></div>
                <div className='tp-catalog__filters'>
                    {['Recommended','All','Digits','Rise/Fall','Higher/Lower','Touch'].map((item, index) => <button key={item} className={category === item ? 'is-active' : ''} onClick={() => setCategory(item)}><b>{['☆','▦','#','↕','↟','⌁'][index]}</b>{item}</button>)}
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
                <div className='tp-live-market tp-live-market--smartchart'>
                    <ChartWrapper show_digits_stats={true} />
                </div>
                <section className='tp-settings tp-market-selector'>
                    <h2>Bot settings</h2>
                    <label className='tp-settings__market'><span>Deriv market</span><select value={selectedMarket} onChange={event => setSelectedMarket(event.target.value)}>{MARKETS.map(market => <option key={market.symbol} value={market.symbol}>{market.name}</option>)}</select></label>
                    <div className='tp-settings__grid'>
                        <label>Stake amount<input type='number' min='0.01' max='1000' step='0.01' value={stake} onChange={event => setStake(event.target.value)} /></label>
                        <label>Duration (ticks)<input type='number' min='1' max='10' step='1' value={durationTicks} onChange={event => setDurationTicks(event.target.value)} /></label>
                        <label>After a loss ×<input type='number' min='1' max='10' step='0.1' value={lossMultiplier} onChange={event => setLossMultiplier(event.target.value)} /></label>
                        <label>Take profit<input type='number' min='0.01' max='100000' step='0.01' value={takeProfit} onChange={event => setTakeProfit(event.target.value)} /></label>
                        <label>Max consecutive losses<input type='number' min='1' max='20' step='1' value={maxConsecutiveLosses} onChange={event => setMaxConsecutiveLosses(event.target.value)} /></label>
                        <label>Session stop-loss<input type='number' min='0.01' max='100000' step='0.01' value={sessionStopLoss} onChange={event => setSessionStopLoss(event.target.value)} /></label>
                    </div>
                    <button type='button' className='tp-settings__save' onClick={saveBotSettings}>Save bot settings</button>
                    <button type='button' className='tp-run-button' onClick={() => void runBotOnce()} disabled={isSubmittingTrade || !client?.is_logged_in}>{isSubmittingTrade ? 'Sending to Deriv…' : (client as any)?.is_virtual ? 'Run one contract on demo' : 'Run one contract'}</button>
                    {runMessage && <p className='tp-settings__notice' role='status'>{runMessage}</p>}
                    {settingsMessage && <p className='tp-settings__notice' role='status'>{settingsMessage}</p>}
                    <p className='tp-settings__note'>Run places one real Deriv contract using the selected strategy, market, stake and tick duration. It does not yet repeat automatically, apply the loss multiplier, or enforce session profit/loss limits. Use a demo account first; real-account purchases require confirmation.</p>
                </section>
                <section className='tp-how'><h2>Live market information</h2><p>{bot.description}</p><p>Switch between the 13 Volatility Indices above to view their own live price history and tick updates. Your Deriv account balance is displayed in the header when connected.</p></section>
            </section>}


        </main>
    );
});

export default DashboardComponent;
