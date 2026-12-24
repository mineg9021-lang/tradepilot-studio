import React from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { buildDigitBarrierBotXml } from '../premium-bots/premium-bot-xml';
import { aiDigitBarrierScanner, AiMarketScanUpdate, DigitBarrierSignal } from '@/services/ai-digit-barrier-scanner';
import { isDemoAccount } from '@/utils/account-helpers';

type TMobileIconGuide = { handleTabChange: (active_number: number) => void };

const DashboardComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const { load_modal, dashboard, client, run_panel } = useStore();
    const [panelOpen, setPanelOpen] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [scan, setScan] = React.useState<AiMarketScanUpdate>({
        marketsScanned: 0, marketsReady: 0, signals: [], scanning: false, monitoring: false, marketErrors: [],
        message: 'Tap Analyze Markets to scan all 13 Volatility Indices.',
    });
    const [selected, setSelected] = React.useState<DigitBarrierSignal | null>(null);
    const [settingsOpen, setSettingsOpen] = React.useState(false);
    const [stake, setStake] = React.useState('0.35');
    const [stopLoss, setStopLoss] = React.useState('5');
    const [targetProfit, setTargetProfit] = React.useState('5');
    const [martingale, setMartingale] = React.useState(false);
    const [maximumStake, setMaximumStake] = React.useState('2');
    const [maximumLosses, setMaximumLosses] = React.useState('3');
    const [status, setStatus] = React.useState('AI is ready to analyze the Volatility Indices.');

    React.useEffect(() => () => { void aiDigitBarrierScanner.stop(); }, []);

    const startAnalysis = async () => {
        if (scan.scanning || busy) return;
        setSelected(null);
        setSettingsOpen(false);
        setStatus('Connecting to live market data…');
        try {
            await aiDigitBarrierScanner.start(update => {
                setScan(update);
                setStatus(update.message);
            });
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Market analysis could not start.');
        }
    };

    const stopAnalysis = async () => {
        await aiDigitBarrierScanner.stop();
        setScan(current => ({ ...current, scanning: false, monitoring: false, message: 'Market analysis stopped.' }));
        setStatus('Market analysis stopped.');
    };

    const confirmSignal = (signal: DigitBarrierSignal) => {
        setSelected(signal);
        setSettingsOpen(true);
        setStatus(`Signal selected: ${signal.market} · ${signal.contract}. Configure your bot settings before loading XML.`);
    };

    const loadSelectedXml = async () => {
        if (!selected || busy) return;
        if (!client.loginid || !isDemoAccount(client.loginid)) {
            setStatus('For safety, AI auto-execution is available on Deriv demo accounts only. Switch to a demo account first.');
            return;
        }
        const stakeValue = Number(stake);
        const maxStakeValue = martingale ? Number(maximumStake) : stakeValue;
        const stopValue = Number(stopLoss);
        const targetValue = Number(targetProfit);
        const lossCount = Number(maximumLosses);
        if (!Number.isFinite(stakeValue) || stakeValue <= 0 || !Number.isFinite(stopValue) || stopValue <= 0 ||
            !Number.isFinite(targetValue) || targetValue <= 0 || !Number.isFinite(maxStakeValue) ||
            maxStakeValue < stakeValue || !Number.isInteger(lossCount) || lossCount < 1) {
            setStatus('Check your settings: all amounts must be positive, maximum stake must be at least the base stake, and maximum losses must be a whole number.');
            return;
        }
        setBusy(true);
        setStatus('Building your selected digit-barrier XML…');
        try {
            await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
            let attempts = 0;
            while (!window.Blockly?.derivWorkspace && attempts < 50) {
                await new Promise(resolve => window.setTimeout(resolve, 100));
                attempts += 1;
            }
            if (!window.Blockly?.derivWorkspace) throw new Error('Deriv Bot Builder is not ready. Please try again.');
            const xml = buildDigitBarrierBotXml(selected.direction, selected.barrier, {
                stake: stakeValue,
                martingale,
                martingaleMultiplier: 2,
                maximumStake: maxStakeValue,
                maximumConsecutiveLosses: lossCount,
            }, selected.symbol);
            await load_modal.loadPremiumBotStrategy(xml, `TradePilot ${selected.contract} · ${selected.market}`);
            window.localStorage.setItem('tradepilot.sessionProfitTarget', String(targetValue));
            window.localStorage.setItem('tradepilot.sessionStopLoss', String(stopValue));
            window.localStorage.setItem('tradepilot.aiAutoRun', 'true');
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({
                id: `digit-${selected.direction.toLowerCase()}-${selected.barrier}`,
                name: `TradePilot ${selected.contract} · ${selected.market}`,
                settings: { stake: stakeValue, stopLoss: stopValue, targetProfit: targetValue, martingale, maximumStake: maxStakeValue, maximumConsecutiveLosses: lossCount },
            }));
            dashboard.setBotBuilderSymbol(selected.symbol);
            dashboard.setActiveTab(1);
            await aiDigitBarrierScanner.stop();
            setStatus('Matching XML loaded. Starting the bot on your connected demo account…');
            await run_panel.onRunButtonClick();
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Could not load the selected XML bot.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className='tp-ai-home'>
            <header className='tp-ai-topbar'>
                <div className='tp-ai-brand'><span className='tp-ai-brand__mark'>◆</span><span>TRADEPILOT <b>STUDIO</b></span></div>
                <div className='tp-ai-account'><i /> {client.is_logged_in ? 'DERIV ACCOUNT CONNECTED' : 'CONNECT DERIV ACCOUNT'}</div>
            </header>
            <section className='tp-ai-stage'>
                <div className='tp-ai-copy'>
                    <span className='tp-ai-kicker'>INTELLIGENT TRADING WORKSPACE</span>
                    <h1>Trade smarter<br/><em>with AI.</em></h1>
                    <p>Analyze all 13 Volatility Indices and find digit-barrier signals from live market data.</p>
                    <button className='tp-ai-open' onClick={() => setPanelOpen(value => !value)} type='button'>
                        {panelOpen ? 'CLOSE AI DASHBOARD' : 'OPEN AI DASHBOARD'} <span>↗</span>
                    </button>
                    <small className='tp-ai-caption'>Live Deriv data · 30-tick sample · 75% historical threshold</small>
                </div>
                <div className='tp-ai-orb-wrap'>
                    <button className={`tp-ai-orb ${panelOpen ? 'tp-ai-orb--active' : ''} ${scan.scanning ? 'tp-ai-orb--scanning' : ''}`} onClick={() => { setPanelOpen(true); if (!scan.scanning) void startAnalysis(); }} type='button' aria-label='Start AI market analysis'>
                        <span className='tp-ai-orb__orbit tp-ai-orb__orbit--one'/><span className='tp-ai-orb__orbit tp-ai-orb__orbit--two'/>
                        <span className='tp-ai-orb__core'><b>AI</b><small>{scan.scanning ? 'ANALYZING' : scan.monitoring ? 'MONITORING' : 'TRADEPILOT'}</small></span>
                    </button>
                    <span className='tp-ai-orb-label'>{scan.scanning ? 'SCANNING VOLATILITY INDICES' : scan.monitoring ? 'MONITORING LIVE MARKETS' : 'TAP TO ANALYZE MARKET'}</span>
                </div>
            </section>
            {panelOpen && (
                <section className='tp-ai-contract-panel' aria-label='AI market scanner'>
                    <div className='tp-ai-panel-heading'><div><span>AI MARKET SCANNER</span><h2>Volatility Indices analysis</h2></div><span className='tp-ai-live-dot'>{scan.scanning ? 'ANALYZING' : scan.monitoring ? 'MONITORING' : 'READY'}</span></div>
                    <div className='tp-ai-scan-actions'>
                        <button type='button' onClick={() => void startAnalysis()} disabled={scan.scanning || busy}>ANALYZE MARKETS</button>
                        {(scan.scanning || scan.monitoring) && <button type='button' className='tp-ai-scan-stop' onClick={() => void stopAnalysis()}>STOP SCAN</button>}
                        <span>{scan.marketsReady}/{scan.marketsScanned || 13} markets ready · 30 ticks each</span>
                    </div>
                    <p className='tp-ai-status' role='status' aria-live='polite'>{status}</p>
                    {scan.marketErrors.length > 0 && <small className='tp-ai-risk-note'>Market data warnings: {scan.marketErrors.join(' · ')}</small>}
                    {scan.signals.length > 0 && !settingsOpen && (
                        <div className='tp-ai-signal-list'>
                            <h3>Qualifying digit-barrier signals</h3>
                            {scan.signals.slice(0, 12).map((signal, index) => (
                                <article className='tp-ai-signal' key={`${signal.symbol}-${signal.direction}-${signal.barrier}`}>
                                    <div><strong>{signal.market}</strong><span>{signal.contract}</span></div>
                                    <small>{signal.favorableCount}/30 historical digits · {signal.historicalShare.toFixed(1)}%</small>
                                    <button type='button' onClick={() => confirmSignal(signal)}>OK</button>
                                </article>
                            ))}
                            <small className='tp-ai-risk-note'>Historical frequency is not a prediction or guarantee of the next digit.</small>
                        </div>
                    )}
                    {settingsOpen && selected && (
                        <div className='tp-ai-settings'>
                            <h3>Confirm signal: {selected.market} · {selected.contract}</h3>
                            <p>{selected.favorableCount}/30 historical digits ({selected.historicalShare.toFixed(1)}%).</p>
                            <label>Stake amount<input type='number' min='0.01' step='0.01' value={stake} onChange={event => setStake(event.target.value)} /></label>
                            <label>Stop loss (account currency)<input type='number' min='0.01' step='0.01' value={stopLoss} onChange={event => setStopLoss(event.target.value)} /></label>
                            <label>Target profit (account currency)<input type='number' min='0.01' step='0.01' value={targetProfit} onChange={event => setTargetProfit(event.target.value)} /></label>
                            <label className='tp-ai-check'><input type='checkbox' checked={martingale} onChange={event => setMartingale(event.target.checked)} /> Enable Martingale (higher risk)</label>
                            {martingale && <>
                                <label>Maximum stake<input type='number' min={stake} step='0.01' value={maximumStake} onChange={event => setMaximumStake(event.target.value)} /></label>
                                <label>Maximum consecutive losses<input type='number' min='1' step='1' value={maximumLosses} onChange={event => setMaximumLosses(event.target.value)} /></label>
                            </>}
                            <div className='tp-ai-settings-actions'>
                                <button type='button' onClick={() => void loadSelectedXml()} disabled={busy}>{busy ? 'LOADING XML…' : 'OK · LOAD & EXECUTE'}</button>
                                <button type='button' className='tp-ai-scan-stop' onClick={() => { setSettingsOpen(false); setSelected(null); }}>BACK TO SIGNALS</button>
                            </div>
                            <small className='tp-ai-risk-note'>Stake and Martingale settings are written into the XML. Target profit is passed to the platform session guard. Stop loss is saved but is not yet enforced automatically. AI execution is demo-account only. Historical frequency is not a prediction.</small>
                        </div>
                    )}
                    {!scan.scanning && !scan.monitoring && scan.marketsReady === 13 && scan.signals.length === 0 && <p className='tp-ai-status'>No signal has met the threshold yet. Start analysis again to continue monitoring.</p>}
                </section>
            )}
            <section className='tp-ai-footer-grid'>
                <article><span>01</span><b>ANALYZE MARKETS</b><small>Scan all 13 Volatility Indices using live ticks.</small></article>
                <article><span>02</span><b>CONFIRM SIGNAL</b><small>Choose an Over or Under barrier with at least 75% historical frequency.</small></article>
                <article><span>03</span><b>CONFIGURE & LOAD</b><small>Set your risk preferences and load the matching XML into Bot Builder.</small></article>
            </section>
            <footer className='tp-ai-disclaimer'>Trading involves risk. Signals are based on historical frequency and do not predict future outcomes. <button type='button' onClick={() => handleTabChange(1)}>OPEN BOT BUILDER</button></footer>
        </main>
    );
});

export default DashboardComponent;
