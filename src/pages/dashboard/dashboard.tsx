import React, { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton';
import { generateOAuthURL } from '@/components/shared';
import { NativeDerivBotEngine, type NativeBotUpdate } from '@/services/native-deriv-bot-engine';
import { DBOT_TABS } from '@/constants/bot-contents';
import './dashboard.scss';

type Props = { handleTabChange: (active_number: number) => void };
type Screen = 'home' | 'bots' | 'detail';
type Bot = { id: string; name: string; category: string; market: string; symbol: string; subtitle: string; contract: string; description: string; accent: string; image: string; barrier?: number };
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
    { id: 'over-two', name: 'Digit Over 2', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit Over', contract: 'DIGITOVER', barrier: 2, description: 'Trades Digit Over 2 when the latest digit is 3–9. Uses bounded analysis, session limits and the configured risk controls.', accent: 'over', image: 'https://images.pexels.com/photos/7173026/pexels-photo-7173026.jpeg' },
    { id: 'under-seven', name: 'Digit Under 7', category: 'Digits', market: 'Volatility 75', symbol: 'R_75', subtitle: 'Digit Under', contract: 'DIGITUNDER', barrier: 7, description: 'Trades Digit Under 7 when the latest digit is 0–6. Uses bounded analysis, session limits and the configured risk controls.', accent: 'under', image: 'https://images.pexels.com/photos/6694899/pexels-photo-6694899.jpeg' },
    { id: 'rise-fall-auto', name: 'Rise / Fall AI', category: 'Market Direction', market: 'All 13 Volatility Indices', symbol: 'R_100', subtitle: 'Automatic direction selection', contract: 'CALL', description: 'Compares live market direction across 13 Volatility Indices, validates a fresh signal, then selects Rise (CALL) or Fall (PUT) for execution. Includes session limits and duplicate-signal protection.', accent: 'direction', image: 'https://images.pexels.com/photos/7567529/pexels-photo-7567529.jpeg' },
];

const DASHBOARD_THEMES = [
    { name: 'Soft ivory', bg: '#e8e9e5', panel: '#f0f1ed', panel2: '#e4e6e1', border: '#d2d6d0', text: '#303a37', muted: '#68736e', accent: '#6874c8' },
    { name: 'Mist blue', bg: '#e4ebef', panel: '#edf2f4', panel2: '#dce6eb', border: '#cbd8df', text: '#2f3e48', muted: '#647580', accent: '#4d8eae' },
    { name: 'Sage', bg: '#e5ebe4', panel: '#eff3ed', panel2: '#dce6dc', border: '#cad7c9', text: '#334238', muted: '#68796c', accent: '#4d936d' },
    { name: 'Lavender', bg: '#ebe7f0', panel: '#f3eff6', panel2: '#e3dceb', border: '#d5cbdc', text: '#40384a', muted: '#756a80', accent: '#8563b6' },
    { name: 'Warm sand', bg: '#eee9df', panel: '#f6f2e9', panel2: '#e7dfd1', border: '#d9d0c0', text: '#463f34', muted: '#817767', accent: '#a47c45' },
];

const RANGE_OPTIONS = [
    { label: 'Ticks', value: 'ticks', count: 80 },
    { label: '1 min', value: '60', count: 60 },
    { label: '5 min', value: '300', count: 60 },
    { label: '15 min', value: '900', count: 60 },
    { label: '1 hour', value: '3600', count: 60 },
];

const LiveMarket = observer(({ symbol, range, onDigit }: { symbol: string; range: string; onDigit?: (digit: number) => void }) => {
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
            const pipSize = Number((api_base as any)?.pip_sizes?.[symbol] ?? 2);
            const liveDigit = Number(Number(quote).toFixed(Math.max(0, Math.min(8, pipSize))).replace('.', '').slice(-1));
            if (Number.isInteger(liveDigit) && liveDigit >= 0 && liveDigit <= 9) onDigit?.(liveDigit);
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
                    if (quotes.length) {
                        const pipSize = Number((api_base as any)?.pip_sizes?.[symbol] ?? 2);
                        setPrice(Number(quotes[quotes.length - 1]));
                    }
                }
                // Seed the digit-frequency board from actual Deriv ticks, independent of the chart range.
                const digitHistoryResponse = await api.send({ ticks_history: symbol, end: 'latest', count: 1000, style: 'ticks' });
                if (disposed) return;
                if (digitHistoryResponse?.error) throw new Error(digitHistoryResponse.error.message || 'Deriv digit history request failed.');
                const historicalPrices = digitHistoryResponse?.history?.prices;
                if (Array.isArray(historicalPrices)) {
                    const pipSize = Number((api_base as any)?.pip_sizes?.[symbol] ?? 2);
                    historicalPrices.forEach((value: any) => {
                        const digit = Number(Number(value).toFixed(Math.max(0, Math.min(8, pipSize))).replace('.', '').slice(-1));
                        if (Number.isInteger(digit) && digit >= 0 && digit <= 9) onDigit?.(digit);
                    });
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



const DashboardComponent = observer((props: Props) => {
    void props;
    const { client } = useStore();
    useEffect(() => {
        document.body.classList.add('tp-dashboard-active');
        return () => document.body.classList.remove('tp-dashboard-active');
    }, []);

    const [screen, setScreen] = useState<Screen>('home');
    const [platformBoot, setPlatformBoot] = useState(() => {
        try { return window.sessionStorage.getItem('tradepilot.platformBoot.v1') !== 'complete'; }
        catch { return true; }
    });
    const [platformBootProgress, setPlatformBootProgress] = useState(0);
    const startupCelebration = !platformBoot && platformBootProgress >= 100;
    const [galaxySoundEnabled] = useState(false);
    const [botBoot, setBotBoot] = useState<Bot | null>(null);
    const [botBootProgress, setBotBootProgress] = useState(0);
    const [botBootStartedAt, setBotBootStartedAt] = useState<number | null>(null);
    useEffect(() => {
        if (!platformBoot) return;
        let startedAt = Date.now();
        try {
            const savedStart = Number(window.sessionStorage.getItem('tradepilot.platformBoot.startedAt'));
            if (Number.isFinite(savedStart) && savedStart > 0) startedAt = savedStart;
            else window.sessionStorage.setItem('tradepilot.platformBoot.startedAt', String(startedAt));
        } catch { /* The boot sequence still runs if session storage is unavailable. */ }
        const timer = window.setInterval(() => {
            const progress = Math.min(100, ((Date.now() - startedAt) / 60000) * 100);
            setPlatformBootProgress(progress);
            if (progress >= 100) {
                window.clearInterval(timer);
                try {
                    window.sessionStorage.setItem('tradepilot.platformBoot.v1', 'complete');
                    window.sessionStorage.removeItem('tradepilot.platformBoot.startedAt');
                } catch { /* Session persistence is optional. */ }
                setPlatformBoot(false);
            }
        }, 100);
        return () => window.clearInterval(timer);
    }, [platformBoot]);
    useEffect(() => {
        if (!startupCelebration || !galaxySoundEnabled) return;
        try {
            const Ctx = window.AudioContext || (window as any).webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            void ctx.resume();
            [392, 523.25, 659.25, 783.99].forEach((frequency, index) => {
                const oscillator = ctx.createOscillator();
                const gain = ctx.createGain();
                const start = ctx.currentTime + index * 0.16;
                oscillator.type = 'sine';
                oscillator.frequency.setValueAtTime(frequency, start);
                oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.5, start + 0.42);
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(0.055, start + 0.08);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
                oscillator.connect(gain); gain.connect(ctx.destination);
                oscillator.start(start); oscillator.stop(start + 0.9);
            });
            window.setTimeout(() => void ctx.close(), 1800);
        } catch { /* Sound remains optional when browser audio is unavailable. */ }
    }, [startupCelebration, galaxySoundEnabled]);
    useEffect(() => {
        if (!botBoot || botBootStartedAt === null) return;
        const timer = window.setInterval(() => {
            const progress = Math.min(100, ((Date.now() - botBootStartedAt) / 7200) * 100);
            setBotBootProgress(progress);
            if (progress >= 100) {
                window.clearInterval(timer);
                setNativeUpdate(null);
                setTradeHistory([]);
                setFloatingResult(null);
                setShowTargetProfitModal(false);
                setRunMessage('');
                setSelectedBotId(botBoot.id);
                setSelectedMarket(botBoot.symbol);
                setScreen('detail');
                setChartRange('ticks');
                setBotBoot(null);
                setBotBootStartedAt(null);
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        }, 100);
        return () => window.clearInterval(timer);
    }, [botBoot, botBootStartedAt]);
    // New Year is anchored to midnight in Kenya (UTC+3): 2027-01-01 00:00.
    const [newYearNow, setNewYearNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNewYearNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    const newYearStart = Date.UTC(2026, 11, 31, 21, 0, 0);
    const newYearEnd = newYearStart + 28 * 24 * 60 * 60 * 1000;
    const newYearRemaining = Math.max(0, newYearStart - newYearNow);
    const newYearDays = Math.floor(newYearRemaining / 86400000);
    const newYearHours = Math.floor((newYearRemaining % 86400000) / 3600000);
    const newYearMinutes = Math.floor((newYearRemaining % 3600000) / 60000);
    const newYearSeconds = Math.floor((newYearRemaining % 60000) / 1000);
    const [themeIndex, setThemeIndex] = useState(0);
    const dashboardTheme = DASHBOARD_THEMES[themeIndex];
    const [selectedBotId, setSelectedBotId] = useState(BOTS[0].id);
    const [selectedMarket, setSelectedMarket] = useState('R_75');
    const [stake, setStake] = useState('0.35');
    const [maxStake, setMaxStake] = useState('1000');
    const [durationTicks, setDurationTicks] = useState('5');
    const [lossMultiplier, setLossMultiplier] = useState('3.5');
    const [takeProfit, setTakeProfit] = useState('10');
    const [maxConsecutiveLosses, setMaxConsecutiveLosses] = useState('3');
    const [sessionStopLoss, setSessionStopLoss] = useState('25');
    const [chartRange, setChartRange] = useState('ticks');
    const [isBotRunning, setIsBotRunning] = useState(false);
    const [nativeUpdate, setNativeUpdate] = useState<NativeBotUpdate | null>(null);
    const engineRef = useRef<NativeDerivBotEngine | null>(null);
    const winAudioRef = useRef<HTMLAudioElement | null>(null);
    const lossAudioContextRef = useRef<AudioContext | null>(null);
    const lastWinSoundContractRef = useRef<number | null>(null);
    const lastLossSoundContractRef = useRef<number | null>(null);
    const [tradeHistory, setTradeHistory] = useState<NativeBotUpdate['lastTrade'][]>([]);
    const [floatingResult, setFloatingResult] = useState<NativeBotUpdate['lastTrade'] | null>(null);
    const [runMessage, setRunMessage] = useState('');
    const [settingsMessage, setSettingsMessage] = useState('');
    const [derivAuthMessage, setDerivAuthMessage] = useState('');
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [showTargetProfitModal, setShowTargetProfitModal] = useState(false);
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
            setMaxStake(String(saved.maxStake ?? 1000));
            setDurationTicks(String(saved.durationTicks ?? 5));
            setLossMultiplier(String(saved.lossMultiplier ?? 3.5));
            setTakeProfit(String(saved.takeProfit ?? 10));
            setMaxConsecutiveLosses(String(saved.maxConsecutiveLosses ?? 3));
            setSessionStopLoss(String(saved.sessionStopLoss ?? 25));
            setSettingsMessage('');
        } catch {
            setSettingsMessage('Saved settings could not be read. Defaults are shown.');
        }
    }, [bot.id]);
    const saveBotSettings = () => {
        const stakeValue = Number(stake);
        const maxStakeValue = Number(maxStake);
        const durationValue = Number(durationTicks);
        const lossesValue = Number(maxConsecutiveLosses);
        const stopLossValue = Number(sessionStopLoss);
        if (!Number.isFinite(stakeValue) || stakeValue <= 0 || stakeValue > 1000) return setSettingsMessage('Stake must be greater than 0 and no more than 1,000.');
        if (!Number.isFinite(maxStakeValue) || maxStakeValue < stakeValue || maxStakeValue > 1000) return setSettingsMessage('Maximum permitted stake must be at least the base stake and no more than 1,000.');
        if (!Number.isInteger(durationValue) || durationValue < 1 || durationValue > 10) return setSettingsMessage('Duration must be 1–10 ticks.');
        const multiplierValue = Number(lossMultiplier);
        const takeProfitValue = Number(takeProfit);
        if (!Number.isFinite(multiplierValue) || multiplierValue < 1 || multiplierValue > 10) return setSettingsMessage('Loss multiplier must be between 1 and 10.');
        if (!Number.isFinite(takeProfitValue) || takeProfitValue <= 0 || takeProfitValue > 100000) return setSettingsMessage('Take profit must be greater than 0.');
        if (!Number.isInteger(lossesValue) || lossesValue < 1 || lossesValue > 20) return setSettingsMessage('Maximum consecutive losses must be 1–20.');
        if (!Number.isFinite(stopLossValue) || stopLossValue <= 0 || stopLossValue > 100000) return setSettingsMessage('Session stop-loss must be greater than 0.');
        window.localStorage.setItem(`tradepilot.botSettings:${bot.id}`, JSON.stringify({ botId: bot.id, market: selectedMarket, stake: stakeValue, maxStake: maxStakeValue, durationTicks: durationValue, lossMultiplier: multiplierValue, takeProfit: takeProfitValue, maxConsecutiveLosses: lossesValue, sessionStopLoss: stopLossValue, updatedAt: new Date().toISOString() }));
        setSettingsMessage('');
    };
    const filteredBots = BOTS;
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
    useEffect(() => {
        if (!floatingResult) return;
        const timer = window.setTimeout(() => setFloatingResult(null), 1900);
        return () => window.clearTimeout(timer);
    }, [floatingResult]);
    const playLossSound = () => {
        try {
            const AudioContextConstructor = window.AudioContext || (window as any).webkitAudioContext;
            if (!AudioContextConstructor) return;
            const context = lossAudioContextRef.current || new AudioContextConstructor();
            lossAudioContextRef.current = context;
            if (context.state === 'suspended') void context.resume();
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            const now = context.currentTime;
            oscillator.type = 'triangle';
            oscillator.frequency.setValueAtTime(290, now);
            oscillator.frequency.exponentialRampToValueAtTime(115, now + 0.42);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.16, now + 0.025);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(now);
            oscillator.stop(now + 0.5);
        } catch (error) {
            console.warn('[TradePilot] Loss sound could not play:', error);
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
        const maxStakeValue = Number(maxStake);
        const lossFactor = Number(lossMultiplier);
        const maxLosses = Number(maxConsecutiveLosses);
        const durationValue = Number(durationTicks);
        const targetValue = Number(takeProfit);
        const stopLossValue = Number(sessionStopLoss);
        const validationError =
            !Number.isFinite(baseStake) || baseStake <= 0 || baseStake > 1000 ? 'Enter a valid stake between 0.01 and 1,000.' :
            !Number.isFinite(maxStakeValue) || maxStakeValue < baseStake || maxStakeValue > 1000 ? 'Maximum permitted stake must be at least the base stake and no more than 1,000.' :
            !Number.isFinite(lossFactor) || lossFactor < 1 || lossFactor > 10 ? 'Loss multiplier must be between 1 and 10.' :
            !Number.isInteger(maxLosses) || maxLosses < 1 || maxLosses > 20 ? 'Maximum consecutive losses must be 1–20.' :
            !Number.isInteger(durationValue) || durationValue < 1 || durationValue > 10 ? 'Duration must be 1–10 ticks.' :
            !Number.isFinite(targetValue) || targetValue <= 0 || targetValue > 100000 ? 'Take profit must be greater than zero.' :
            !Number.isFinite(stopLossValue) || stopLossValue <= 0 || stopLossValue > 100000 ? 'Stop loss must be greater than zero.' :
            !['DIGITOVER', 'DIGITUNDER', 'DIGITEVEN', 'DIGITODD', 'DIGITMATCH', 'CALL', 'PUT'].includes(bot.contract) ? 'This strategy contract is not supported by the native execution engine.' : '';
        if (validationError) {
            setRunMessage(validationError);
            return;
        }
        const engine = new NativeDerivBotEngine();
        engineRef.current = engine;
        setNativeUpdate(null);
        setTradeHistory([]);
        setFloatingResult(null);
        setIsBotRunning(true);
        setRunMessage('Starting the background signal scanner. No contract is purchased until a fresh entry signal passes validation.');
        try {
            await engine.run({
                botId: bot.id,
                symbol: selectedMarket,
                contractType: bot.contract as 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'DIGITMATCH' | 'CALL' | 'PUT',
                barrier: bot.barrier,
                stake: baseStake,
                durationTicks: durationValue,
                lossMultiplier: lossFactor,
                takeProfit: targetValue,
                stopLoss: stopLossValue,
                maxConsecutiveLosses: maxLosses,
                currency: client.currency || 'USD',
                scanSymbols: MARKETS.map(market => market.symbol),
                scanMaxTicks: 80,
                scanTimeoutMs: 25000,
                scanCooldownMs: 3000,
                maxStake: maxStakeValue,
            }, update => {
                setNativeUpdate(update);
                if (update.status === 'settled' && update.lastTrade) {
                    setTradeHistory(current => [update.lastTrade!, ...current.filter(trade => trade?.contractId !== update.lastTrade!.contractId)].slice(0, 8));
                    setFloatingResult(update.lastTrade);
                    if (update.lastTrade.profit < 0 && lastLossSoundContractRef.current !== update.lastTrade.contractId) {
                        lastLossSoundContractRef.current = update.lastTrade.contractId;
                        playLossSound();
                    }
                }
                if (update.status === 'settled' && update.lastTrade && update.lastTrade.profit > 0 && lastWinSoundContractRef.current !== update.lastTrade.contractId) {
                    lastWinSoundContractRef.current = update.lastTrade.contractId;
                    const winAudio = winAudioRef.current;
                    if (winAudio) {
                        winAudio.currentTime = 0;
                        winAudio.volume = 0.72;
                        void winAudio.play().catch(() => setRunMessage('A win was confirmed, but this browser blocked the win sound. Tap Start Bot again after checking your sound settings.'));
                    }
                }
                setRunMessage(update.message);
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
    const unlockWinSound = () => {
        const audio = winAudioRef.current;
        if (!audio) return;
        audio.muted = true;
        const playback = audio.play();
        if (playback && typeof playback.then === 'function') {
            void playback.then(() => { audio.pause(); audio.currentTime = 0; audio.muted = false; }).catch(() => { audio.muted = false; });
        } else {
            audio.pause(); audio.currentTime = 0; audio.muted = false;
        }
    };
    const handleStartOrStop = () => {
        if (isBotRunning) { stopNativeBot(); return; }
        unlockWinSound();
        const AudioContextConstructor = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextConstructor) {
            try {
                lossAudioContextRef.current = lossAudioContextRef.current || new AudioContextConstructor();
                if (lossAudioContextRef.current.state === 'suspended') void lossAudioContextRef.current.resume();
            } catch { /* Sound remains optional if the browser does not support Web Audio. */ }
        }
        void prepareAndRunBot();
    };
    const stopNativeBot = () => {
        engineRef.current?.stop();
        setRunMessage('Stop requested. The current Deriv contract will settle before another purchase is allowed.');
    };
    const openMarketView = (item: Bot) => {
        if (botBoot) return;
        setBotBootProgress(0);
        setBotBootStartedAt(Date.now());
        setBotBoot(item);
    };
    return (
        <main className='tp-app' style={{ '--tp-bg': dashboardTheme.bg, '--tp-panel': dashboardTheme.panel, '--tp-panel-2': dashboardTheme.panel2, '--tp-border': dashboardTheme.border, '--tp-text': dashboardTheme.text, '--tp-muted': dashboardTheme.muted, '--tp-violet': dashboardTheme.accent } as React.CSSProperties}>
            {platformBoot && <section className='tp-platform-boot' role='status' aria-live='polite' aria-label='TradePilot platform startup'>
                <div className='tp-platform-boot__brand'><span>TP</span><div><b>TRADEPILOT</b><small>.STUDIO · INTELLIGENCE WORKSPACE</small></div></div>
                <div className='tp-platform-boot__visual' aria-hidden='true'>
                    <div className='tp-platform-boot__earth'>🌎</div>
                    <div className='tp-platform-boot__transfer'><span>LIVE DATA STREAM</span><b>DERIV → TRADEPILOT</b></div>
                    <div className='tp-platform-boot__computer'>💻</div>
                </div>
                <span className='tp-platform-boot__eyebrow'>SECURE PLATFORM INITIALISATION</span>
                <h1>Connecting market intelligence</h1>
                <p className='tp-platform-boot__lead'>Preparing the TradePilot workspace and its Deriv data connection.</p>
                <div className='tp-platform-boot__route'><span>🌎 DERIV</span><i>→</i><span>💻 TRADEPILOT</span></div>
                <div className='tp-platform-boot__progress'><span style={{ width: `${platformBootProgress}%` }} /></div>
                <div className='tp-platform-boot__meter'><b>{Math.floor(platformBootProgress)}%</b><span>{Math.max(0, 60 - Math.floor(platformBootProgress * 0.6))}s · platform startup</span></div>
                <div className='tp-platform-boot__steps'>
                    <span className={platformBootProgress >= 8 ? 'is-ready' : 'is-active'}><i /> Initialising platform modules</span>
                    <span className={platformBootProgress >= 32 ? 'is-ready' : platformBootProgress >= 8 ? 'is-active' : ''}><i /> Checking Deriv session</span>
                    <span className={platformBootProgress >= 58 ? 'is-ready' : platformBootProgress >= 32 ? 'is-active' : ''}><i /> Preparing market-data channel</span>
                    <span className={platformBootProgress >= 82 ? 'is-ready' : platformBootProgress >= 58 ? 'is-active' : ''}><i /> Loading bot workspaces</span>
                    <span className={platformBootProgress >= 100 ? 'is-ready' : platformBootProgress >= 82 ? 'is-active' : ''}><i /> Opening TradePilot Studio</span>
                </div>
                <small className='tp-platform-boot__disclaimer'>{client?.is_logged_in ? 'Deriv account session detected. Live quotes are requested by each workspace.' : 'Deriv live market data becomes available after you connect your account.'}</small>
            </section>}
            {botBoot && <section className='tp-bot-boot' role='status' aria-live='polite' aria-label={`Preparing ${botBoot.name} workspace`}>
                <div className='tp-bot-boot__mark' aria-hidden='true'>💻</div>
                <span className='tp-bot-boot__eyebrow'>WORKSPACE INITIALISATION</span>
                <h2>{botBoot.name}</h2>
                <p>Preparing strategy modules, selected market and Deriv data channel.</p>
                <div className='tp-bot-boot__route'><span>🌎 DERIV</span><i>↔</i><span>💻 {botBoot.name.toUpperCase()}</span></div>
                <div className='tp-platform-boot__progress'><span style={{ width: `${botBootProgress}%` }} /></div>
                <b className='tp-bot-boot__percent'>{Math.floor(botBootProgress)}%</b>
                <small>Verifying workspace readiness before opening dashboard…</small>
            </section>}
            
            <header className='tp-app__header'>
                <button type='button' className='tp-theme-cycle' onClick={() => setThemeIndex(index => (index + 1) % DASHBOARD_THEMES.length)} aria-label={`Change dashboard colour theme. Current theme: ${dashboardTheme.name}`} title={`Theme: ${dashboardTheme.name} · click to change`}><span aria-hidden='true'>◉</span><small>{dashboardTheme.name}</small></button>
                <div className='tp-app__brand'><span className='tp-app__brand-mark'>TP</span><span><b>TradePilot</b><small>.STUDIO</small></span></div>
                {client?.is_logged_in ? <div className='tp-account-picker'><button type='button' className='tp-app__balance' aria-expanded={accountMenuOpen} aria-haspopup='listbox' onClick={() => setAccountMenuOpen(open => !open)}><small>{client.is_virtual ? 'DEMO ACCOUNT' : 'REAL ACCOUNT'} · {client.loginid}</small><b>SELECT ACCOUNT <span aria-hidden='true'>⌄</span></b></button>{accountMenuOpen && <div className='tp-account-picker__menu' role='listbox' aria-label='Choose Deriv trading account'>{availableAccounts.map((account: any) => <button type='button' role='option' aria-selected={account.loginid === client.loginid} key={account.loginid} onClick={() => selectTradingAccount(account.loginid)}><span><b>{account.is_virtual ? 'Demo account' : 'Real account'}</b><small>{account.loginid}</small></span></button>)}</div>}</div> : <div className='tp-app__auth'><button type='button' className='tp-app__signup' onClick={() => void connectDeriv('registration')}>Sign up</button><button type='button' className='tp-app__login' onClick={() => void connectDeriv()}>Log in</button></div>}
            </header>
            {screen === 'home' && newYearNow < newYearEnd && <section className={newYearNow >= newYearStart ? 'tp-new-year is-celebrating' : 'tp-new-year'} aria-live='off' aria-label='New Year countdown'>
                {newYearNow < newYearStart ? <>
                    <span className='tp-new-year__eyebrow'>A NEW CHAPTER IS ALMOST HERE</span>
                    <div className='tp-new-year__heading'><span className='tp-new-year__sparkle'>✦</span><h2>COUNTING DOWN TO <em>2027</em></h2><span className='tp-new-year__sparkle'>✧</span></div>
                    <p>TradePilot Studio wishes you a bright, bold and successful year ahead.</p>
                    <div className='tp-new-year__clock' role='timer' aria-label={`${newYearDays} days, ${newYearHours} hours, ${newYearMinutes} minutes and ${newYearSeconds} seconds until 2027`}>
                        <div><strong>{String(newYearDays).padStart(2, '0')}</strong><small>DAYS</small></div><i>:</i>
                        <div><strong>{String(newYearHours).padStart(2, '0')}</strong><small>HOURS</small></div><i>:</i>
                        <div><strong>{String(newYearMinutes).padStart(2, '0')}</strong><small>MINUTES</small></div><i>:</i>
                        <div><strong>{String(newYearSeconds).padStart(2, '0')}</strong><small>SECONDS</small></div>
                    </div>
                    <span className='tp-new-year__timezone'>MIDNIGHT · 1 JANUARY 2027 · EAST AFRICA TIME</span>
                </> : <>
                    <div className='tp-new-year__fireworks' aria-hidden='true'><i /><i /><i /><i /><i /><i /></div>
                    <div className='tp-new-year__logo' aria-hidden='true'><span>TP</span><b>✦</b></div>
                    <span className='tp-new-year__eyebrow'>A FRESH CHAPTER BEGINS</span>
                    <h2>HAPPY NEW YEAR <em>2027!</em> 🎉</h2>
                    <p>May your year be filled with bold ideas, bright opportunities and beautiful wins.</p>
                    <span className='tp-new-year__signature'>WITH BEST WISHES · TRADEPILOT STUDIO</span>
                </>}
            </section>}
            {isBotRunning && screen === 'detail' && <section className={`tp-ai-visualizer ${nativeUpdate?.status === 'countdown' ? 'is-validating' : ''}`} role='status' aria-live='polite'>
                <div className='tp-ai-visualizer__transfer' aria-hidden='true'><span>🌎</span><i>━━━━━━ DATA ━━━━━━→</i><b>💻</b></div>
                <div className='tp-ai-visualizer__copy'><strong>{nativeUpdate?.status === 'countdown' ? 'SIGNAL VALIDATED' : nativeUpdate?.status === 'proposing' ? 'TRADE VALIDATION' : nativeUpdate?.status === 'buying' ? 'PURCHASING…' : nativeUpdate?.status === 'open' ? 'TRACKING CONTRACT' : 'DIGIT INTELLIGENCE'}</strong><small>{nativeUpdate?.message || 'Live Deriv data is being processed by layered background engines.'}</small></div>
            </section>}
            <nav className='tp-design4-sidebar' aria-label='TradePilot navigation'>
                <div className='tp-design4-sidebar__label'>WORKSPACE</div>
                <button type='button' className={screen === 'home' ? 'is-active' : ''} onClick={() => { setScreen('home'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><span>⌂</span> Home</button>
                <button type='button' className={screen === 'bots' ? 'is-active' : ''} onClick={() => { setScreen('bots'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><span>◆</span> Bots</button>
                <div className='tp-design4-sidebar__divider' />
                <div className='tp-design4-sidebar__label'>ACCOUNT</div>
                <div className='tp-design4-sidebar__connection'><i className={client?.is_logged_in ? 'is-connected' : ''} /><span>{client?.is_logged_in ? 'DERIV CONNECTED' : 'DERIV NOT CONNECTED'}</span></div>
                <small>Live market data and execution are supplied by Deriv.</small>
            </nav>
            {derivAuthMessage && <p className='tp-auth-notice' role='alert'>{derivAuthMessage}</p>}
            {screen === 'home' && <section className='tp-home' aria-label='TradePilot Trading Studio home'>
                <div className='tp-home__hero'>
                    <div className='tp-home__hero-copy'>
                        <span className='tp-home__eyebrow'><i /> TRADEPILOT TRADING STUDIO</span>
                        <h1>Trade with discipline.<br /><em>Let your strategy lead.</em></h1>
                        <p>Make informed decisions, respect your trading limits and give every position room to settle. Trade selectively, protect your capital and never chase losses.</p>
                        <div className='tp-home__actions'>
                            <button type='button' className='tp-home__primary' onClick={() => { setScreen('bots'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Explore trading bots <b>→</b></button>
                            {!client?.is_logged_in && <button type='button' className='tp-home__secondary' onClick={() => void connectDeriv()}>Connect account <b>↗</b></button>}
                        </div>
                        <div className='tp-home__trust'><span>◆</span> Independent trading platform <i /> Demo and real account connectivity</div>
                    </div>
                    <div className='tp-home__hero-art'>
                        <div className='tp-home__hero-image-frame'>
                            <img src='https://images.pexels.com/photos/8145334/pexels-photo-8145334.jpeg' alt='Professional trader reviewing market information at her laptop' fetchPriority='high' />
                        </div>
                        <div className='tp-home__hero-chip tp-home__hero-chip--top'><b>13</b><span>SUPPORTED<br />MARKETS</span></div>
                        <div className='tp-home__hero-chip tp-home__hero-chip--bottom'><span className='tp-home__pulse' /> STRATEGY WORKSPACES <b>READY</b></div>
                    </div>
                </div>
                <div className='tp-home__ribbon'><span>EXPLORE STRATEGIES</span><b>◆</b><span>SET YOUR RISK LIMITS</span><b>◆</b><span>MANAGE YOUR WORKSPACE</span><b>◆</b><span>REVIEW YOUR ACTIVITY</span></div>
                <div className='tp-home__section-head'>
                    <div><span>YOUR STRATEGY WORKSPACE</span><h2>Choose a strategy that fits your approach.</h2><p>Explore the available bots, review each strategy’s controls and open its dedicated dashboard to manage settings and review activity.</p></div>
                    <button type='button' onClick={() => setScreen('bots')}>Explore bot library <b>→</b></button>
                </div>
                <div className='tp-home__market-list'>
                    {BOTS.map((item, index) => <article className={`tp-home__market-card tp-home__market-card--${item.accent}`} key={item.id}>
                        <div className='tp-home__market-photo'><img src={item.image} alt={`${item.name} strategy portrait`} loading='lazy' decoding='async' /><span>{index === 0 ? 'POPULAR STRATEGY' : 'DIGIT STRATEGY'}</span></div>
                        <div className='tp-home__market-copy'>
                            <small>{item.category} · {item.contract}</small>
                            <h3>{item.name}</h3>
                            <p>{item.description}</p>
                            <div className='tp-home__market-meta'><span>{MARKETS.find(market => market.symbol === item.symbol)?.name || item.market}</span><span>Dedicated dashboard</span></div>
                        </div>
                        <div className='tp-home__market-action'><button type='button' onClick={() => openMarketView(item)}>Open workspace <b>→</b></button><small>Trading controls and journal included</small></div>
                    </article>)}
                </div>
                <section className='tp-home__discipline' aria-label='Responsible trading principles'>
                    <span className='tp-home__discipline-kicker'>A DISCIPLINED APPROACH</span>
                    <h2>Protect your capital. Trade with purpose.</h2>
                    <p>Wait for a clear setup. Set your stake and session limits before you begin. Avoid overtrading, never chase losses and stop when your limits are reached. No strategy can guarantee a profit.</p>
                    <div><span>✓ Trade selectively</span><span>✓ Respect your stop-loss</span><span>✓ Take breaks between sessions</span><span>✓ Review outcomes objectively</span></div>
                </section>
                <p className='tp-home__disclaimer'>TradePilot Studio is an independent platform. Deriv is a third-party provider for account connection, market data and trade execution. Trading involves risk; no tool or strategy guarantees profit. Photography: Pexels.</p>
            </section>}
            {screen === 'bots' && <section id='tp-bot-catalogue' className='tp-catalog tp-catalog--three-bots'>
                <div className='tp-catalog__section-head tp-catalog__section-head--premium'><div><span className='tp-catalog__eyebrow'>TRADEPILOT STRATEGIES</span><h2>CHOOSE YOUR WORKSPACE</h2><p>Two focused automated trading bots with dedicated controls and execution monitoring.</p></div><span>02 WORKSPACES</span></div>
                <div className='tp-bot-grid'>
                    {filteredBots.map(item => <button type='button' className={`tp-template-card tp-template-card--${item.accent}`} key={item.id} onClick={() => openMarketView(item)} aria-label={`Open ${item.name} trading workspace`}>
                        <span className='tp-template-card__top'><span className='tp-template-card__type'>{item.category} strategy</span><span className='tp-template-card__arrow'>↗</span></span>
                        <img className='tp-template-card__portrait' src={item.image} alt={`${item.name} strategy portrait`} loading='lazy' decoding='async' />
                        <span className='tp-template-card__name'>{item.name}</span>
                        <span className='tp-template-card__market'>{MARKETS.find(market => market.symbol === item.symbol)?.name || item.market}</span>
                        <span className='tp-template-card__description'>{item.description}</span>
                        <span className='tp-template-card__footer'><span><b>{item.contract}</b><small>Contract type</small></span><span className='tp-template-card__open'>Open live workspace <b>→</b></span></span>
                    </button>)}
                    {!filteredBots.length && <div className='tp-catalog__empty'>No matching bot templates. Try another category or search term.</div>}
                </div>
            </section>}

            {screen === 'detail' && <section className='tp-detail'>
                <audio ref={winAudioRef} src='/assets/media/tradepilot-win.mp3' preload='auto' aria-hidden='true' />
                <div className='tp-detail__topline'><button aria-label='Back to markets' onClick={() => setScreen('bots')}>‹</button><div className={`tp-bot-row__icon tp-bot-row__icon--${bot.accent}`}>{bot.contract === 'DIGITOVER' ? '>' + bot.barrier : bot.contract === 'DIGITUNDER' ? '<' + bot.barrier : bot.contract === 'DIGITEVEN' ? 'E' : bot.contract === 'DIGITODD' ? 'O' : bot.contract === 'DIGITMATCH' ? 'M' : bot.contract === 'CALL' ? '↗' : '↘'}</div><div className='tp-detail__name'><h1>{bot.name}</h1><p>{MARKETS.find(market => market.symbol === selectedMarket)?.name}</p></div><div className='tp-detail__quote'><b>LIVE MARKET</b><small>{MARKETS.find(market => market.symbol === selectedMarket)?.name || 'Selected market'}</small></div></div>
                <section className='tp-flash-dashboard' aria-label='Flash bot dashboard'>
                    <div className='tp-flash-dashboard__balance'><small>AVAILABLE BALANCE · {client?.currency || 'USD'}</small><strong>{Number((client as any)?.balance ?? 0).toFixed(2)}</strong><span>{client?.is_virtual ? 'DEMO ACCOUNT' : 'REAL ACCOUNT'}</span></div>
                    <div className='tp-flash-dashboard__stats'>
                        <article><i>⚡</i><div><small>TRADES REMAINING</small><b>{Math.max(0, 20 - (nativeUpdate?.trades || 0))} / 20</b></div></article>
                        <article><i>◷</i><div><small>COOLDOWN</small><b>{isBotRunning ? 'ACTIVE' : 'READY'}</b></div></article>
                        <article><i>◎</i><div><small>AI MARKET SCANNER</small><b>13 INDICES</b></div></article>
                        <article><i>◎</i><div><small>SELECTION QUALITY</small><b>{nativeUpdate?.intelligence?.confidenceLabel ?? 'AWAITING DATA'}</b></div></article>
                        <article><i>🏆</i><div><small>WINS</small><b>{nativeUpdate?.wins ?? 0}</b></div></article>
                    </div>
                </section>
                <section className='tp-flash-settings' aria-label='Trading bot configuration'>
                    <h2><span>✿</span> TRADING BOT</h2>
                    <p className='tp-flash-settings__intro'>Configure your stake and risk limits before starting the 13-market scanner.</p>
                    <div className='tp-flash-settings__grid'>
                        <label><span className='tp-flash-settings__label'>STAKE AMOUNT ({client?.currency || 'USD'})</span><input aria-label={`Stake Amount in ${client?.currency || 'USD'}`} type='number' min='0.01' max='1000' step='0.01' value={stake} onChange={event => setStake(event.target.value)} /><small className='tp-flash-settings__hint'>Amount used for each trade</small></label>
                        <label><span className='tp-flash-settings__label'>MAXIMUM PERMITTED STAKE ({client?.currency || 'USD'})</span><input aria-label='Maximum Permitted Stake' type='number' min={stake} max='1000' step='0.01' value={maxStake} onChange={event => setMaxStake(event.target.value)} /><small className='tp-flash-settings__hint'>Hard cap for every stake, including Martingale increases.</small></label>
                        <label><span className='tp-flash-settings__label'>MARTINGALE LEVEL</span><input aria-label='Martingale Level' type='number' min='1' max='10' step='0.1' value={lossMultiplier} onChange={event => setLossMultiplier(event.target.value)} /><small className='tp-flash-settings__hint'>Multiplier after a settled loss; capped by the configured loss limit.</small></label>
                        <label><span className='tp-flash-settings__label'>TAKE PROFIT (OPTIONAL)</span><input aria-label='Take Profit' type='number' min='0.01' max='100000' step='0.01' value={takeProfit} onChange={event => setTakeProfit(event.target.value)} /><small className='tp-flash-settings__hint'>Stop trading when session profit reaches this amount</small></label>
                        <label><span className='tp-flash-settings__label'>STOP LOSS (OPTIONAL)</span><input aria-label='Stop Loss' type='number' min='0.01' max='100000' step='0.01' value={sessionStopLoss} onChange={event => setSessionStopLoss(event.target.value)} /><small className='tp-flash-settings__hint'>Stop trading when session loss reaches this amount</small></label>
                        <label><span className='tp-flash-settings__label'>CONTRACT DURATION (TICKS)</span><input aria-label='Contract Duration in Ticks' type='number' min='1' max='10' step='1' value={durationTicks} onChange={event => setDurationTicks(event.target.value)} /><small className='tp-flash-settings__hint'>Number of ticks per contract</small></label>
                        <label><span className='tp-flash-settings__label'>MAXIMUM CONSECUTIVE LOSSES</span><input aria-label='Maximum Consecutive Losses' type='number' min='1' max='20' step='1' value={maxConsecutiveLosses} onChange={event => setMaxConsecutiveLosses(event.target.value)} /><small className='tp-flash-settings__hint'>Pause after this many losses in a row</small></label>
                    </div>
                    {settingsMessage && <p className='tp-flash-settings__message' role='alert'>{settingsMessage}</p>}
                    <div className='tp-flash-settings__scan-note' aria-live='polite'>{nativeUpdate?.selectedMarket ? <><b>SNIPER SELECTED MARKET</b><span>{nativeUpdate.selectedMarket}</span></> : <><b>SNIPER ENGINE</b><span>Market selection appears only after timing and target validation.</span></>}</div>
                </section>
                <section className='tp-trade-board' aria-label='Bot trade results'>
                    <div className='tp-trade-board__head'>
                        <div><span>LIVE EXECUTION</span><h2>TRADE RESULTS</h2></div>
                        <div className={'tp-trade-board__status ' + (['buying','proposing','open'].includes(nativeUpdate?.status || '') ? 'is-active' : nativeUpdate?.status === 'settled' ? (nativeUpdate.lastTrade?.profit > 0 ? 'is-win' : 'is-loss') : '')}>
                            <i />
                            <b>{nativeUpdate?.status === 'analyzing' ? 'ANALYZING MARKET…' : ['proposing','buying'].includes(nativeUpdate?.status || '') ? 'PURCHASING…' : nativeUpdate?.status === 'open' ? 'CONTRACT OPEN · WAITING FOR RESULT' : nativeUpdate?.status === 'settled' ? (nativeUpdate.lastTrade?.profit > 0 ? 'WIN 🏆' : nativeUpdate.lastTrade?.profit < 0 ? 'LOSS' : 'SETTLED') : nativeUpdate?.status === 'error' ? 'EXECUTION ERROR' : nativeUpdate?.status === 'stopped' ? 'BOT STOPPED' : isBotRunning ? 'SCANNING FOR SIGNAL' : 'WAITING TO START'}</b>
                        </div>
                    </div>
                    {nativeUpdate?.status === 'analyzing' && <div className='tp-trade-board__scanning'><span className='tp-execution-orb' /> SNIPER ENGINE · FINITE MARKET ANALYSIS</div>}
                    {runMessage && <p className='tp-trade-board__message'>{runMessage}</p>}
                    {(tradeHistory.length > 0 || ['buying','open'].includes(nativeUpdate?.status || '')) && <div className='tp-trade-board__table-wrap'>
                        <table className='tp-trade-board__table'>
                            <thead><tr><th>CONTRACT</th><th>ENTRY / EXIT</th><th>PURCHASE / RESULT</th></tr></thead>
                            <tbody>
                                {['buying','open'].includes(nativeUpdate?.status || '') && <tr className='is-pending'><td><span className='tp-trade-board__type'><b>◉</b><span>{nativeUpdate?.selectedMarket || selectedMarket}</span><strong>{bot.contract.replace('DIGIT','')}</strong></span></td><td><span className='tp-trade-board__spot'>Awaiting settlement</span></td><td><span className='tp-trade-board__money'>{nativeUpdate?.status === 'buying' ? 'PURCHASING…' : 'CONTRACT OPEN'}</span><span className='tp-trade-board__pnl'>RESULT PENDING</span></td></tr>}
                                {tradeHistory.map(trade => trade && <tr key={trade.contractId} className={trade.profit > 0 ? 'is-win' : trade.profit < 0 ? 'is-loss' : ''}>
                                    <td><span className='tp-trade-board__type'><b>◉</b><span>{trade.symbol}</span><strong>{trade.contractType.replace('DIGIT','')}</strong></span></td>
                                    <td><span className='tp-trade-board__spot'><i className='is-entry' />{Number.isFinite(Number(trade.entrySpot)) ? Number(trade.entrySpot).toFixed(2) : '—'}</span><span className='tp-trade-board__spot'><i />{Number.isFinite(Number(trade.exitSpot)) ? Number(trade.exitSpot).toFixed(2) : '—'}</span></td>
                                    <td><span className='tp-trade-board__money'>{trade.buyPrice.toFixed(2)} {client?.currency || 'USD'}</span><span className={'tp-trade-board__pnl ' + (trade.profit > 0 ? 'is-win' : trade.profit < 0 ? 'is-loss' : '')}>{trade.profit > 0 ? 'WIN' : trade.profit < 0 ? 'LOSS' : 'BREAKEVEN'}</span></td>
                                </tr>)}
                            </tbody>
                        </table>
                    </div>}
                    {tradeHistory.length > 0 && <div className='tp-trade-board__footer'><span>{tradeHistory.length} SETTLED {tradeHistory.length === 1 ? 'TRADE' : 'TRADES'} · MOST RECENT FIRST</span><span>RESULTS VERIFIED FROM DERIV</span></div>}
                </section>
                <section className='tp-intelligence-lab' aria-label='Intelligent Selection Laboratory'>
                    <header><span>BACKGROUND ENGINE LAYERS</span><h2>INTELLIGENT SELECTION LABORATORY</h2><p>Live Deriv ticks are processed through independent analysis layers. Candidate ranks are historical descriptions, not next-tick predictions.</p></header>
                    <div className='tp-intelligence-lab__layers'>
                        <article><small>01 · DATA LAYER</small><b>Digit Intelligence</b><span>Extract and analyse digits 0–9</span><strong>{nativeUpdate?.intelligence?.sampleSize ?? 0} / 80 ticks</strong><div className='tp-intelligence-lab__distribution'>{Array.from({length:10},(_,digit)=>{const item=nativeUpdate?.intelligence?.digitDistribution?.find(entry=>entry.digit===digit);return <i key={digit}><b>{digit}</b><small>{item?.count ?? 0}</small></i>;})}</div></article>
                        <article><small>02 · PATTERN LAYER</small><b>Repetition Patterns Engine</b><span>Repeated pairs, runs, cycles and alternation</span><strong>{nativeUpdate?.repetitionPatterns?.repeatedPairs ?? 0} repeated pairs</strong></article>
                        <article><small>03 · RECOGNITION LAYER</small><b>Digit Recognition Engine</b><span>Normalize quotes and recognize final digits</span><strong>{nativeUpdate?.latestDigit === undefined ? 'Awaiting tick' : `Latest digit ${nativeUpdate.latestDigit}`}</strong></article>
                        <article><small>04 · RANKING LAYER</small><b>SNIPER TARGET ANALYSIS</b><span>Calculate statistics and rank candidate digits</span><strong>{Math.round((nativeUpdate?.intelligence?.targetShare ?? 0) * 100)}% historical target share</strong></article>
                        <article><small>05 · SELECTION LAYER</small><b>Dynamic Digit Picker</b><span>Digit-picker algorithms and digit rotation controller</span><strong>{nativeUpdate?.selectedDigits?.join(' · ') || '3 · 4 · 5 · 6 · 7 · 8 · 9'}</strong></article>
                        <article><small>06 · VALIDATION LAYER</small><b>Trade Validation</b><span>Validate evidence, live quote, payout and risk</span><strong>{nativeUpdate?.status === 'buying' || nativeUpdate?.status === 'open' ? 'Passed for current contract' : 'Required before every purchase'}</strong></article>
                    </div>
                    <div className='tp-intelligence-lab__ranking'><div><span>DYNAMIC DIGIT PICKER</span><b>Illustrative sequence of selected digits</b><small>Illustrative only · ranking is not a forecast</small></div><div className='tp-intelligence-lab__digits'>{(nativeUpdate?.illustrativeSequence?.length ? nativeUpdate.illustrativeSequence : [3,4,5,6,7,8,9]).map((digit,index)=><i key={`${digit}-${index}`}>{digit}</i>)}</div></div>
                    {nativeUpdate?.intelligence?.candidateRanking?.length ? <div className='tp-intelligence-lab__rank-list' aria-label='Ranked candidate digit statistics'>{nativeUpdate.intelligence.candidateRanking.map((candidate,index)=><span key={candidate.digit}><b>#{index+1} · {candidate.digit}</b><small>{candidate.count} total · {candidate.recentCount} recent · score {candidate.score.toFixed(1)}</small></span>)}</div> : null}
                    <div className='tp-intelligence-lab__engines'><span>Candidate Digit Ranking Engine</span><span>Dynamic Digit Picker</span><span>Digit Rotation Controller</span><span>Pattern Comparison Engine</span><span>Signal Quality Filter</span><span>Selection Confidence Evaluator</span></div>
                    <footer>SELECTION QUALITY INDEX · {nativeUpdate?.intelligence?.confidenceScore ?? 0}/100 · {nativeUpdate?.intelligence?.confidenceLabel ?? 'AWAITING DATA'} · NOT A WIN PROBABILITY</footer>
                </section>
                {floatingResult && <div key={floatingResult.contractId} className={'tp-result-float ' + (floatingResult.profit > 0 ? 'is-win' : floatingResult.profit < 0 ? 'is-loss' : '')} role='status'>
                    <strong>{floatingResult.profit > 0 ? '🏆 WIN' : floatingResult.profit < 0 ? 'LOSS' : 'SETTLED'}</strong>
                </div>}
                <div className='tp-sticky-actions' role='group' aria-label='Bot settings and execution controls'>
                    <button type='button' className='tp-sticky-actions__save' onClick={saveBotSettings}>SAVE SETTINGS</button>
                    <button type='button' className='tp-sticky-actions__start' disabled={!client?.is_logged_in || (!isBotRunning && !api_base.api)} onClick={handleStartOrStop}>{isBotRunning ? 'STOP BOT' : 'START BOT'}</button>
                </div>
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
