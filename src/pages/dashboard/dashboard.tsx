import React from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { PREMIUM_BOT_XML } from '../premium-bots/premium-bot-xml';

type TMobileIconGuide = { handleTabChange: (active_number: number) => void };

const CONTRACTS = [
    { id: 'even-odd', title: 'EVEN / ODD', detail: 'Last-digit parity', xml: 'parity-ai' },
    { id: 'over-under', title: 'OVER / UNDER', detail: 'Digit barrier contracts', xml: 'over-two-recovery' },
    { id: 'rise-fall', title: 'RISE / FALL', detail: 'Price direction contracts', xml: 'rise-fall' },
] as const;

const DashboardComponent = observer(({ handleTabChange }: TMobileIconGuide) => {
    const { load_modal, dashboard, client } = useStore();
    const [panelOpen, setPanelOpen] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [status, setStatus] = React.useState('Choose a contract to prepare its strategy in Deriv Bot Builder.');

    const chooseContract = async (contract: typeof CONTRACTS[number]) => {
        if (busy) return;
        setBusy(true);
        setStatus(`Preparing ${contract.title} strategy…`);
        try {
            await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
            let attempts = 0;
            while (!window.Blockly?.derivWorkspace && attempts < 50) {
                await new Promise(resolve => window.setTimeout(resolve, 100));
                attempts += 1;
            }
            if (!window.Blockly?.derivWorkspace) throw new Error('Deriv Bot Builder is not ready. Please try again.');
            await load_modal.loadPremiumBotStrategy(PREMIUM_BOT_XML[contract.xml], `TradePilot ${contract.title} Strategy`);
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({ id: contract.xml, name: `TradePilot ${contract.title} Strategy` }));
            dashboard.setActiveTab(1);
            setStatus(`${contract.title} strategy loaded in Bot Builder. Review the strategy and account settings before running it.`);
        } catch (error) {
            setStatus(error instanceof Error ? error.message : 'Could not load this strategy.');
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
                    <p>Choose a contract and prepare its strategy in your Deriv trading workspace.</p>
                    <button className='tp-ai-open' onClick={() => setPanelOpen(value => !value)} type='button'>
                        {panelOpen ? 'CLOSE AI CONTRACTS' : 'OPEN AI CONTRACTS'} <span>↗</span>
                    </button>
                    <small className='tp-ai-caption'>Deriv-connected workspace · Strategy review before execution</small>
                </div>
                <div className='tp-ai-orb-wrap'>
                    <button className={`tp-ai-orb ${panelOpen ? 'tp-ai-orb--active' : ''}`} onClick={() => setPanelOpen(value => !value)} type='button' aria-label='Open AI contract dashboard'>
                        <span className='tp-ai-orb__orbit tp-ai-orb__orbit--one'/><span className='tp-ai-orb__orbit tp-ai-orb__orbit--two'/>
                        <span className='tp-ai-orb__core'><b>AI</b><small>TRADEPILOT</small></span>
                    </button>
                    <span className='tp-ai-orb-label'>TAP TO SELECT CONTRACT</span>
                </div>
            </section>
            {panelOpen && (
                <section className='tp-ai-contract-panel' aria-label='AI contract dashboard'>
                    <div className='tp-ai-panel-heading'><div><span>AI CONTRACT DASHBOARD</span><h2>Select your market contract</h2></div><span className='tp-ai-live-dot'>READY</span></div>
                    <div className='tp-ai-contract-grid'>
                        {CONTRACTS.map(contract => (
                            <button type='button' className='tp-ai-contract' key={contract.id} onClick={() => void chooseContract(contract)} disabled={busy}>
                                <span className='tp-ai-contract__symbol'>{contract.id === 'even-odd' ? '½' : contract.id === 'over-under' ? '⇧' : '↗'}</span>
                                <strong>{contract.title}</strong><small>{contract.detail}</small><b>{busy ? 'PREPARING…' : 'SELECT CONTRACT ↗'}</b>
                            </button>
                        ))}
                    </div>
                    <p className='tp-ai-status' role='status' aria-live='polite'>{status}</p>
                </section>
            )}
            <section className='tp-ai-footer-grid'>
                <article><span>01</span><b>SELECT CONTRACT</b><small>Choose Even/Odd, Over/Under or Rise/Fall.</small></article>
                <article><span>02</span><b>PREPARE STRATEGY</b><small>The matching XML strategy opens in Deriv Bot Builder.</small></article>
                <article><span>03</span><b>REVIEW & RUN</b><small>Review the loaded bot and use a demo account for testing.</small></article>
            </section>
            <footer className='tp-ai-disclaimer'>Trading involves risk. A loaded XML strategy is not a verified signal and does not guarantee a profitable trade. <button type='button' onClick={() => handleTabChange(1)}>OPEN BOT BUILDER</button></footer>
        </main>
    );
});

export default DashboardComponent;
