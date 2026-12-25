import React from 'react';
import '../dashboard/dashboard.scss';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { buildDiamondOver2BotXml } from '../premium-bots/premium-bot-xml';
import { AiDigitBarrierScanner, type AiMarketScanUpdate, type DigitBarrierSignal } from '@/services/ai-digit-barrier-scanner';
import { runDigitProbabilityEngine } from '@/services/diamond-digit-engines';
import { MessageTypes } from '@/external/bot-skeleton';

type TMobileIconGuide = { handleTabChange: (active_number: number) => void };

const DiamondComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const { load_modal, dashboard, client, journal } = useStore();
    const [symbol, setSymbol] = React.useState('R_100');
    const [stake, setStake] = React.useState('0.35');
    const [stopLoss, setStopLoss] = React.useState('5');
    const [targetProfit, setTargetProfit] = React.useState('5');
    const [martingale, setMartingale] = React.useState(false);
    const [maximumStake, setMaximumStake] = React.useState('2');
    const [maximumLosses, setMaximumLosses] = React.useState('3');
    const [busy, setBusy] = React.useState(false);
    const [status, setStatus] = React.useState('Run one bounded scan across the 13 Volatility Indices. The scan ends after 30 ticks per market or a timeout.');
    const [scan, setScan] = React.useState<AiMarketScanUpdate | null>(null);
    const [selectedSignal, setSelectedSignal] = React.useState<DigitBarrierSignal | null>(null);
    const [scanning, setScanning] = React.useState(false);
    const [liveDigits, setLiveDigits] = React.useState<Array<{ time: string; digit: number; quote: string; score: number; eligible: boolean }>>([]);
    const scanner = React.useMemo(() => new AiDigitBarrierScanner(), []);

    React.useEffect(() => () => { void scanner.stop(); }, [scanner]);

    // Keep one real Deriv tick subscription for the selected market and journal every
    // observed last digit together with its rolling 30-tick historical Over 2 share.
    React.useEffect(() => {
        const api = api_base.api as any;
        if (!client.is_logged_in || !api_base.is_authorized || !api || !symbol) return undefined;
        const digits: number[] = [];
        let subscriptionId: string | null = null;
        let disposed = false;
        const messageSubscription = api.onMessage().subscribe((message: any) => {
            let payload = message?.data ?? message;
            if (typeof payload === 'string') {
                try { payload = JSON.parse(payload); } catch { return; }
            }
            const tick = payload?.tick;
            if (payload?.msg_type !== 'tick' && !tick) return;
            if (String(tick?.symbol || '') !== symbol || tick.quote === undefined || tick.quote === null) return;
            const pipSize = Number(api_base.pip_sizes?.[symbol] ?? 0.01);
            const decimals = Number.isFinite(pipSize) && pipSize > 0
                ? Math.max(0, Math.min(10, Math.round(-Math.log10(pipSize)))) : 2;
            const quote = Number(tick.quote);
            if (!Number.isFinite(quote)) return;
            const digit = Number(quote.toFixed(decimals).replace('.', '').slice(-1));
            if (!Number.isInteger(digit) || digit < 0 || digit > 9) return;
            digits.push(digit);
            if (digits.length > 30) digits.shift();
            const analysis = runDigitProbabilityEngine(digits, 80);
            const time = tick.epoch ? new Date(Number(tick.epoch) * 1000).toISOString() : new Date().toISOString();
            const entry = { time, digit, quote: String(tick.quote), score: analysis.historicalShare, eligible: analysis.eligible };
            setLiveDigits(previous => [...previous.slice(-19), entry]);
            journal.pushMessage(
                `DIAMOND LIVE TICK · ${symbol} · digit ${digit} · quote ${tick.quote} · rolling Over 2 share ${analysis.historicalShare.toFixed(1)}% (${analysis.sampleSize}/30) · 80% gate: ${analysis.eligible ? 'MET' : 'NOT MET'} · ${time}`,
                MessageTypes.NOTIFY,
                'journal__item--content'
            );
        });
        api.send({ ticks: symbol, subscribe: 1 }).then((response: any) => {
            if (response?.error) {
                journal.pushMessage(`Diamond live digit feed error: ${response.error.message || 'Deriv subscription failed.'}`, MessageTypes.ERROR);
                return;
            }
            subscriptionId = response?.subscription?.id ?? null;
            if (disposed && subscriptionId) void api.send({ forget: subscriptionId });
        }).catch((error: any) => {
            if (!disposed) journal.pushMessage(`Diamond live digit feed error: ${error?.message || 'Unable to subscribe to Deriv ticks.'}`, MessageTypes.ERROR);
        });
        return () => {
            disposed = true;
            messageSubscription.unsubscribe();
            if (subscriptionId) void api.send({ forget: subscriptionId });
        };
    }, [client.is_logged_in, journal, symbol]);

    const markets = React.useMemo(() => {
        const active = Array.isArray(api_base.active_symbols) ? api_base.active_symbols : [];
        const seen = new Set<string>();
        return active.flatMap((item: any) => {
            const name = String(item.display_name || item.symbol_display_name || item.name || '');
            const code = String(item.underlying_symbol || item.symbol || '');
            if (!code || !/^Volatility\\s+\\d+(?:\\s+\\(\\d+s\\))?\\s+Index$/i.test(name) || seen.has(code)) return [];
            if (item.is_trading_suspended === true || item.exchange_is_open === false) return [];
            seen.add(code);
            return [{ symbol: code, name }];
        }).slice(0, 13);
    }, []);

    React.useEffect(() => {
        if (markets.length && !markets.some(market => market.symbol === symbol)) setSymbol(markets[0].symbol);
    }, [markets, symbol]);

    const analyzeMarkets = async () => {
        if (scanning || busy) return;
        if (!client.is_virtual) {
            setStatus('For safety, Diamond analysis and automated strategy preparation are available only on a Deriv demo account. Switch to demo and reconnect.');
            return;
        }
        setScanning(true);
        setScan(null);
        setSelectedSignal(null);
        setStatus('Starting one bounded scan: 13 markets, 30 historical ticks each, 80% historical-share threshold. No continuous monitoring.');
        try {
            await scanner.start(update => {
                setScan(update);
                setStatus(update.message);
                if (!update.scanning && update.signals.length) {
                    setSelectedSignal(update.signals[0]);
                    setSymbol(update.signals[0].symbol);
                }
            });
            setStatus(current => current || 'Scan complete.');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Market scan failed.');
        } finally {
            setScanning(false);
        }
    };

    const loadXml = async () => {
        if (busy) return;
        if (!client.is_virtual) {
            setStatus('Diamond XML preparation is available only on a Deriv demo account.');
            return;
        }
        if (!scan || scan.scanning || !selectedSignal || !scan.signals.includes(selectedSignal)) {
            setStatus('Run a fresh manual scan and wait for a qualifying Over 2 signal before loading XML.');
            return;
        }
        const stakeValue = Number(stake);
        const stopValue = Number(stopLoss);
        const targetValue = Number(targetProfit);
        const maxStakeValue = martingale ? Number(maximumStake) : stakeValue;
        const lossesValue = Number(maximumLosses);
        if (!Number.isFinite(stakeValue) || stakeValue <= 0 ||
            !Number.isFinite(stopValue) || stopValue <= 0 ||
            !Number.isFinite(targetValue) || targetValue <= 0 ||
            !Number.isFinite(maxStakeValue) || maxStakeValue < stakeValue ||
            !Number.isInteger(lossesValue) || lossesValue < 1) {
            setStatus('Please check your settings. Amounts must be positive and maximum stake cannot be below the base stake.');
            return;
        }
        const chosenSymbol = selectedSignal.symbol;
        if (!/^[A-Z0-9_]+$/.test(chosenSymbol)) {
            setStatus('Choose a valid Volatility Index first.');
            return;
        }
        setBusy(true);
        setStatus('Preparing your Over 2 XML strategy…');
        try {
            let attempts = 0;
            while (!window.Blockly?.derivWorkspace && attempts < 50) {
                await new Promise(resolve => window.setTimeout(resolve, 100));
                attempts += 1;
            }
            if (!window.Blockly?.derivWorkspace) throw new Error('Deriv Bot Builder is not ready. Open Bot Builder and try again.');
            const xml = buildDiamondOver2BotXml({
                stake: stakeValue,
                martingale,
                martingaleMultiplier: 2,
                maximumStake: maxStakeValue,
                maximumConsecutiveLosses: lossesValue,
            }, chosenSymbol);
            await load_modal.loadPremiumBotStrategy(xml, `Diamond Over 2 · ${chosenSymbol}`);
            setScan(null);
            setSelectedSignal(null);
            window.localStorage.setItem('tradepilot.sessionProfitTarget', String(targetValue));
            window.localStorage.setItem('tradepilot.sessionStopLoss', String(stopValue));
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({
                id: 'diamond-over-2',
                name: `Diamond Over 2 · ${chosenSymbol}`,
                settings: { stake: stakeValue, stopLoss: stopValue, targetProfit: targetValue, martingale, maximumStake: maxStakeValue, maximumConsecutiveLosses: lossesValue },
            }));
            dashboard.setBotBuilderSymbol(chosenSymbol);
            setStatus('Over 2 XML loaded into Bot Builder. It is a one-contract XML template; review it and press Run manually. Automatic multi-trade scanning and risk enforcement are not enabled yet.');
            handleTabChange(2);
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Could not load the XML bot.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className='tp-ai-home'>
            <header className='tp-ai-topbar'>
                <div className='tp-ai-brand'><span className='tp-ai-brand__mark'>💎</span><span>TRADEPILOT <b>STUDIO</b></span></div>
                <div className='tp-ai-account'><i /> {client.is_logged_in ? 'DERIV ACCOUNT CONNECTED' : 'CONNECT DERIV ACCOUNT'}</div>
            </header>
            <section className='tp-ai-contract-panel' aria-label='Diamond XML bot configuration'>
                <div className='tp-ai-panel-heading'>
                    <div><span>DIAMOND · XML EDGE BOT</span><h1>Over 2 XML Bot</h1></div>
                    <span className='tp-ai-live-dot'>XML STRATEGY</span>
                </div>
                <p className='tp-ai-status'>Diamond scans a fixed sample across the 13 Volatility Indices and considers Over 2 only. A qualifying historical sample is not a prediction or guarantee. The scan stops; it never monitors indefinitely.</p>
                <div className='tp-ai-settings-actions'><button type='button' onClick={() => void analyzeMarkets()} disabled={scanning || busy}>{scanning ? 'SCANNING 13 MARKETS…' : 'ANALYZE MARKETS · ONE PASS'}</button></div>
                {scan && <div className='tp-ai-status' role='status' aria-live='polite'>Markets ready: {scan.marketsReady}/13 · Qualifying Over 2 signals: {scan.signals.length} · {scan.marketErrors.length ? `Skipped: ${scan.marketErrors.length}` : 'No market errors reported.'}</div>}
                {selectedSignal && <div className='tp-ai-status'>Selection engine: {selectedSignal.market} · Contract locked to DIGITOVER barrier 2 · eligible digits 3–9 only. Digit-picker selected {selectedSignal.pickedDigit} ({selectedSignal.pickedDigitCount}/{selectedSignal.sampleSize} occurrences). Historical Over 2 share: {selectedSignal.favorableCount}/{selectedSignal.sampleSize} ({selectedSignal.historicalShare.toFixed(1)}%).</div>}
                <div className='tp-ai-status' aria-label='Live Deriv digit journal'>
                    <b>LIVE DERIV DIGITS · {symbol}</b> · Incoming ticks are read from the selected market's Deriv subscription. The rolling score is descriptive history, not a calibrated win probability.
                    <div className='tp-ai-live-digits'>
                        {liveDigits.slice(-12).map((tick, index) => (
                            <span key={`${tick.time}-${index}`} title={`${tick.time} · quote ${tick.quote} · Over 2 historical share ${tick.score.toFixed(1)}%`}>
                                <b>{tick.digit}</b><small>{tick.score.toFixed(0)}%</small>
                            </span>
                        ))}
                        {!liveDigits.length && <small>Waiting for live Deriv ticks…</small>}
                    </div>
                </div>
                <div className='tp-ai-status' aria-label='Diamond processing engines'>
                    <b>ANALYSIS & EXECUTION TOOLS</b> · Probability/data analysis: 30-tick historical frequency · Data processor and digit recognition: validates digits 0–9 · Repetition-pattern engine: measures repeated pairs and longest runs · Digit processor and picker: ranks digits 3–9 only · Market selection engine: ranks qualifying indices · XML execution contract: DIGITOVER / barrier 2 only · Sell-condition checker: native Deriv check_sell block. Historical patterns are descriptive, not predictive.
                </div>
                {scan && scan.signals.length === 0 && !scanning && <div className='tp-ai-status'>No market met the 80% historical-share threshold. No trade will be prepared. You can choose to run another separate scan.</div>}
                <div className='tp-ai-settings'>
                    <label>Volatility Index
                        <select value={symbol} onChange={event => setSymbol(event.target.value)}>
                            {markets.map(market => <option key={market.symbol} value={market.symbol}>{market.name}</option>)}
                            {!markets.some(market => market.symbol === symbol) && <option value={symbol}>{symbol}</option>}
                        </select>
                    </label>
                    <label>Stake amount<input type='number' min='0.01' step='0.01' value={stake} onChange={event => setStake(event.target.value)} /></label>
                    <label>Stop loss (account currency)<input type='number' min='0.01' step='0.01' value={stopLoss} onChange={event => setStopLoss(event.target.value)} /></label>
                    <label>Target profit (account currency)<input type='number' min='0.01' step='0.01' value={targetProfit} onChange={event => setTargetProfit(event.target.value)} /></label>
                    <label className='tp-ai-check'><input type='checkbox' checked={martingale} onChange={event => setMartingale(event.target.checked)} /> Enable Martingale stake limit</label>
                    {martingale && <>
                        <label>Maximum stake<input type='number' min={stake} step='0.01' value={maximumStake} onChange={event => setMaximumStake(event.target.value)} /></label>
                        <label>Maximum consecutive losses<input type='number' min='1' step='1' value={maximumLosses} onChange={event => setMaximumLosses(event.target.value)} /></label>
                    </>}
                    <div className='tp-ai-settings-actions'>
                        <button type='button' onClick={() => void loadXml()} disabled={busy || scanning || !scan || scan.scanning || !selectedSignal || !scan.signals.includes(selectedSignal)}>{busy ? 'BUILDING XML…' : selectedSignal ? 'LOAD QUALIFIED OVER 2 XML' : 'CREATE & LOAD OVER 2 XML'}</button>
                    </div>
                    <p className='tp-ai-risk-note'>The XML currently submits one Over 2 contract only. It does not automatically repeat after settlement, implement Martingale, or enforce session stop-loss/target. Do not treat those settings as active protection. This page deliberately does not auto-purchase. Demo testing is required before any live use.</p>
                </div>
                <p className='tp-ai-status' role='status' aria-live='polite'>{status}</p>
            </section>
            <section className='tp-ai-footer-grid'>
                <article><span>01</span><b>SELECT MARKET</b><small>Choose the Volatility Index for this XML bot.</small></article>
                <article><span>02</span><b>CONFIGURE STAKE</b><small>Set your stake and session risk limits.</small></article>
                <article><span>03</span><b>LOAD XML</b><small>Open the generated native strategy in Deriv Bot Builder.</small></article>
            </section>
            <footer className='tp-ai-disclaimer'>Trading involves risk. No signal or XML strategy guarantees profit. <button type='button' onClick={() => handleTabChange(1)}>OPEN BOT BUILDER</button></footer>
        </main>
    );
});

export default DiamondComponent;
