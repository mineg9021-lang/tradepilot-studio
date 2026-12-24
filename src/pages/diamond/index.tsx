import React from 'react';
import '../dashboard/dashboard.scss';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { buildDiamondOver2BotXml } from '../premium-bots/premium-bot-xml';

type TMobileIconGuide = { handleTabChange: (active_number: number) => void };

const DiamondComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const { load_modal, dashboard, client } = useStore();
    const [symbol, setSymbol] = React.useState('R_100');
    const [stake, setStake] = React.useState('0.35');
    const [stopLoss, setStopLoss] = React.useState('5');
    const [targetProfit, setTargetProfit] = React.useState('5');
    const [martingale, setMartingale] = React.useState(false);
    const [maximumStake, setMaximumStake] = React.useState('2');
    const [maximumLosses, setMaximumLosses] = React.useState('3');
    const [busy, setBusy] = React.useState(false);
    const [status, setStatus] = React.useState('Configure your Over 2 XML bot, then load it into Deriv Bot Builder.');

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

    const loadXml = async () => {
        if (busy) return;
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
        if (!/^[A-Z0-9_]+$/.test(symbol)) {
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
            }, symbol);
            await load_modal.loadPremiumBotStrategy(xml, `Diamond Over 2 · ${symbol}`);
            window.localStorage.setItem('tradepilot.sessionProfitTarget', String(targetValue));
            window.localStorage.setItem('tradepilot.sessionStopLoss', String(stopValue));
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({
                id: 'diamond-over-2',
                name: `Diamond Over 2 · ${symbol}`,
                settings: { stake: stakeValue, stopLoss: stopValue, targetProfit: targetValue, martingale, maximumStake: maxStakeValue, maximumConsecutiveLosses: lossesValue },
            }));
            dashboard.setBotBuilderSymbol(symbol);
            setStatus('Over 2 XML loaded into Bot Builder. Review the strategy and press Run there when ready.');
            handleTabChange(1);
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
                <p className='tp-ai-status'>Configure a native Deriv Bot Builder strategy. This bot purchases DIGITOVER with barrier 2 only: winning digits are 3–9. It never switches to Under after a loss.</p>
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
                        <button type='button' onClick={() => void loadXml()} disabled={busy}>{busy ? 'BUILDING XML…' : 'CREATE & LOAD XML BOT'}</button>
                    </div>
                    <p className='tp-ai-risk-note'>This creates a one-contract Over 2 XML strategy and loads it into Bot Builder; it does not start trading automatically. Stop-loss and target values are saved as session settings, but automatic enforcement must be verified. The current one-shot XML does not automatically apply Martingale or repeat after settlement. Test on a demo account first.</p>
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
