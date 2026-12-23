import React, { useEffect, useState } from 'react';
import { sniperDigitFetchingEngine, type SniperBotSignal } from '@/services/sniper-digit-fetching-engine';
import { observer } from 'mobx-react-lite';
import Text from '@/components/shared_ui/text';
import { useStore } from '@/hooks/useStore';
import { PREMIUM_BOT_XML } from './premium-bot-xml';
import './premium-bots.scss';

type BotProfile = {
    id: string;
    name: string;
    symbol: string;
    category: string;
    contract: string;
    duration: string;
    entry: string;
    purchase: string;
    sell: string;
    restart: string;
    detail: string;
};

const BOTS: BotProfile[] = [
    {
        id: 'over-two', name: 'Digit Over 2', symbol: 'R_100', category: 'Digits', contract: 'Digit Over', duration: '1 tick',
        entry: 'Digit Over with prediction 2; this bot is separate from Digit Over 3.',
        purchase: 'Submit Digit Over 2 with prediction 2. The live 1,000-tick monitor remains informational until a verified Blockly purchase gate is connected.',
        sell: 'Keep the one-tick contract open until expiry unless Deriv confirms early sale is available; use the official settlement result.',
        restart: 'After settlement, record the win/loss, reset stake after a win, and apply the existing capped progression after a loss.',
        detail: 'Digit Over 2 wins when the expiry digit is 3–9. Historical frequencies do not guarantee the next digit.',
    },
    {
        id: 'over-three', name: 'Digit Over 3', symbol: 'R_100', category: 'Digits', contract: 'Digit Over', duration: '1 tick',
        entry: 'Digit Over with prediction 3; sniper analysis waits for 1,000 ticks and latest-20 confirmation.',
        purchase: 'Target: compare digits 4–9 with digits 0–3 across the latest 1,000 ticks and require latest-20 confirmation. Live analysis is displayed below; the XML purchase gate still needs Blockly runtime integration.',
        sell: 'Keep the contract open until its one-tick expiry. The check-sell condition checks whether early sale is available; it does not force a sale or guarantee a profit.',
        restart: 'Wait for the contract result. Record win/loss, reset stake after a win, and apply the configured capped progression after a loss before the next eligible entry.',
        detail: 'Digit Over 3 wins only when the expiry digit is 4–9. Historical frequency is not a next-tick guarantee.',
    },
    {
        id: 'loss-under-seven', name: 'Loss Switch: Under 7', symbol: 'R_100', category: 'Digits', contract: 'Digit Under', duration: '1 tick',
        entry: 'Digit Under with prediction 7; entry is currently gated by last digit 9.',
        purchase: 'The current XML checks whether the latest digit is 9 and then submits Digit Under 7. Important: the additional “only after the previous contract lost” memory gate is not yet implemented, so this is not yet the exact requested loss-triggered sequence.',
        sell: 'Monitor the one-tick contract through Deriv check-sell and wait for the official settlement result. Do not assume an early sale is available.',
        restart: 'After settlement, update the loss counter and capped stake progression. The next Under 7 entry still needs a verified previous-loss flag before it can match the requested rule.',
        detail: 'The last-digit-9 filter is present, but this profile must not be treated as a fully validated loss-only switch until the previous-result gate is added and tested.',
    },
    {
        id: 'parity-ai', name: 'Even / Odd Sniper', symbol: 'R_100', category: 'Digits', contract: 'Even / Odd', duration: '1 tick',
        entry: 'Compare even and odd occurrence counts across the latest 1,000 ticks, with latest-20 confirmation before a signal is considered ready.',
        purchase: 'Target rule: compare even and odd counts across the latest 1,000 ticks and require the latest 20 ticks to confirm the same side. The live monitor calculates this signal; the Blockly purchase gate is still awaiting runtime integration.',
        sell: 'Monitor the one-tick parity contract with the Deriv check-sell availability condition and use the returned contract settlement as the source of truth.',
        restart: 'Read the win/loss result, update the capped stake and loss counter, then switch the parity direction according to the existing deterministic rule.',
        detail: 'The live frequency engine reports historical parity imbalance; it does not predict or guarantee the next tick.',
    },
    {
        id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '2 ticks',
        entry: 'The current template alternates Call and Put direction for a two-tick contract.',
        purchase: 'Choose the configured Call or Put direction and submit one two-tick contract. Simultaneous Call + Put execution is not supported by the current single-active-contract engine.',
        sell: 'Track the open two-tick contract and ask Deriv whether early sale is available. Otherwise wait for expiry and settlement.',
        restart: 'After the contract closes, update the result and stake state, then prepare the next direction. A second concurrent contract must not be submitted.',
        detail: 'The current version is a single-contract direction switcher. It does not place both sides simultaneously.',
    },
    {
        id: 'rise-fall', name: 'Rise / Fall Auto', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '1 tick',
        entry: 'The current template alternates Call and Put direction after settlement.',
        purchase: 'Evaluate the selected direction and submit a one-tick Rise/Fall contract. A strongest-market scanner and measured 75% confidence filter are not yet implemented.',
        sell: 'Use Deriv check-sell availability while the contract is open; otherwise let the one-tick contract expire and use the official settlement.',
        restart: 'Record settlement, reset stake after a win, apply capped loss progression after a loss, and continue only while the bot remains running and risk limits permit.',
        detail: 'Market ranking and statistical signal confidence remain future engine work; the current template does not claim predictive accuracy.',
    },
];

const PremiumBots = observer(() => {
    const { dashboard, load_modal } = useStore();
    const [selected, setSelected] = useState('over-three');
    const [loadingId, setLoadingId] = useState('');
    const [message, setMessage] = useState('');
    const [sniperSignal, setSniperSignal] = useState<SniperBotSignal | null>(null);
    const [sniperStatus, setSniperStatus] = useState('Connecting to live market feed…');
    useEffect(() => {
        let mounted = true;
        void sniperDigitFetchingEngine.start('R_100', signal => { if (mounted) { setSniperSignal(signal); setSniperStatus('Receiving live Deriv ticks'); } })
            .catch(error => { if (mounted) setSniperStatus(error instanceof Error ? error.message : 'Live tick feed unavailable'); });
        return () => { mounted = false; void sniperDigitFetchingEngine.stop(); };
    }, []);
    const bot = BOTS.find(item => item.id === selected) || BOTS[0];

    const handleSelect = async (item: BotProfile) => {
        setSelected(item.id);
        setLoadingId(item.id);
        setMessage(`Preparing ${item.name} XML…`);
        dashboard.setActiveTab(1);

        try {
            await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
            let attempts = 0;
            while (!window.Blockly?.derivWorkspace && attempts < 50) {
                await new Promise(resolve => window.setTimeout(resolve, 100));
                attempts += 1;
            }
            if (!window.Blockly?.derivWorkspace) {
                throw new Error('Bot Builder did not finish loading. Please click the bot again.');
            }
            await load_modal.loadPremiumBotStrategy(PREMIUM_BOT_XML[item.id], item.name);
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({ id: item.id, name: item.name }));
            setMessage(`${item.name} XML loaded into Bot Builder. Set your stake, review the conditions, connect a demo account and click Run.`);
        } catch (error) {
            window.localStorage.removeItem('tradepilot.activePremiumBot');
            setMessage(error instanceof Error ? error.message : 'Could not load this bot XML.');
        } finally {
            setLoadingId('');
        }
    };

    return (
        <section className='premium-bots'>
            <header className='premium-bots__header'>
                <div>
                    <Text as='h2' color='prominent' weight='bold' size='xl'>Premium Bots</Text>
                    <Text color='less-prominent' size='xs'>Choose a strategy to load its XML into the real Deriv Bot Builder</Text>
                </div>
                <span className='premium-bots__status'>DEMO TESTING REQUIRED</span>
            </header>
            <div className='premium-bots__grid'>
                {BOTS.map((item, index) => (
                    <button
                        type='button'
                        key={item.id}
                        className={`premium-bots__card ${selected === item.id ? 'premium-bots__card--selected' : ''}`}
                        onClick={() => void handleSelect(item)}
                        disabled={loadingId !== ''}
                    >
                        <span className={`premium-bots__robot premium-bots__robot--${index + 1}`} aria-hidden='true'>🤖</span>
                        <span className='premium-bots__card-title'>{item.name}</span>
                        <span className='premium-bots__card-meta'>{item.category} · {item.duration}</span>
                        <span className='premium-bots__card-open'>{loadingId === item.id ? 'Loading XML…' : 'Load into Bot Builder →'}</span>
                    </button>
                ))}
            </div>
            <article className='premium-bots__config'>
                <div className='premium-bots__config-heading'><div>
                    <Text as='h3' color='prominent' weight='bold' size='lg'>Sniper 1,000-Tick Digit Monitor</Text>
                    <Text color='less-prominent' size='xs'>R_100 · digits 0–9 · rolling live window</Text>
                </div><span className='premium-bots__pending'>{sniperStatus}</span></div>
                <p>Ticks collected: {sniperSignal?.analysis.sampleSize ?? 0}/1,000 · Latest 20: {sniperSignal?.lastDigits.join(' ') || 'Waiting for ticks'}</p>
                <div className='premium-bots__frequency' role='list' aria-label='Last digit frequency counts'>
                    {(sniperSignal?.analysis.frequencies ?? Array.from({ length: 10 }, (_, digit) => ({ digit, count: 0, percentage: 0, lastSeenTicksAgo: null }))).map(item => {
                        const maxCount = Math.max(0, ...(sniperSignal?.analysis.frequencies.map(value => value.count) ?? [0]));
                        return <div className='premium-bots__frequency-row' key={item.digit} role='listitem'><strong>{item.digit}</strong>
                            <div className='premium-bots__frequency-track'><span className={item.count > 0 && item.count === maxCount ? 'premium-bots__frequency-bar premium-bots__frequency-bar--top' : 'premium-bots__frequency-bar'} style={{ width: item.percentage + '%' }} /></div>
                            <span>{item.count}</span></div>;
                    })}
                </div>
                <p><strong>Most appeared digit:</strong> {sniperSignal?.analysis.frequencies.length ? [...sniperSignal.analysis.frequencies].sort((a, b) => b.count - a.count || a.digit - b.digit)[0].digit : 'Waiting for data'}</p>
                <p><strong>Over 3:</strong> {sniperSignal ? '4–9: ' + sniperSignal.over3.over + ' · 0–3: ' + sniperSignal.over3.underOrEqual + ' · ' + sniperSignal.over3.selected : 'Waiting for data'}</p>
                <p><strong>Even/Odd:</strong> {sniperSignal ? 'Even: ' + sniperSignal.parity.even + ' · Odd: ' + sniperSignal.parity.odd + ' · ' + sniperSignal.parity.selected : 'Waiting for data'}</p>
                <p><strong>Sniper timing:</strong> {sniperSignal?.timing.reason ?? 'Waiting for Deriv connection.'}</p>
                <p className='premium-bots__note'>Green highlights the most frequent digit; red bars show the other frequencies. Counts are historical observations, not predictions. Blockly purchase gating is not yet connected.</p>
            </article>
            <article className='premium-bots__config'>
                <div className='premium-bots__config-heading'>
                    <div>
                        <Text as='h3' color='prominent' weight='bold' size='lg'>{bot.name}</Text>
                        <Text color='less-prominent' size='xs'>{bot.symbol} · {bot.contract}</Text>
                    </div>
                    <span className='premium-bots__pending'>Template · demo validation needed</span>
                </div>
                <dl>
                    <div><dt>1. Trade parameters</dt><dd>{bot.duration} · {bot.symbol} · stake comes from the Blockly trade parameters. The existing template initializes a 1 USD base stake, caps progression at 8 USD and resets after a win or 3 consecutive losses. Confirm the account currency and stake limits before running.</dd></div>
                    <div><dt>2. Purchase conditions</dt><dd>{bot.purchase}</dd></div>
                    <div><dt>3. Sell conditions</dt><dd>{bot.sell}</dd></div>
                    <div><dt>4. Restart trading conditions</dt><dd>{bot.restart}</dd></div>
                    <div><dt>5. Run once at start</dt><dd>Initialize base stake, current stake, consecutive-loss counter and starting contract direction before the first purchase. No order should be sent by initialization itself.</dd></div>
                </dl>
                <p className='premium-bots__note'>{bot.detail}</p>
                {message && <p className='premium-bots__note' role='status'>{message}</p>}
            </article>
            <aside className='premium-bots__analysis'>
                <div className='premium-bots__analysis-title'><span className='premium-bots__pulse' /> Analysis & execution status</div>
                <p>When the bot is running, its activity is written to the Deriv Journal as “Analyzing market”. Purchase and settlement events are logged from the bot runtime.</p>
                <p>Live strongest-market ranking, a validated 75% confidence model, and concurrent dual-contract execution are not active yet. The journal status reports runtime activity; it is not a claim that those unfinished analytics are running.</p>
            </aside>
            <p className='premium-bots__disclaimer'>
                Do not run these templates on a real-money account until their XML blocks and trade behavior have been validated on Deriv demo. Automated trading can lose the full stake.
            </p>
        </section>
    );
});

export default PremiumBots;
