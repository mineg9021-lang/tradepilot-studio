import React, { useState } from 'react';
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
        entry: 'Digit Over 2 · one-tick entry only after the live 1,000-tick filter reaches the 80% historical threshold.',
        purchase: 'Submit Digit Over 2 only when a full 1,000-tick R_100 window shows at least 80% of observed digits above 2 and at least 16 of the latest 20 digits are above 2. Otherwise WAIT. It never switches to Even, Odd or another digit contract.',
        sell: 'Hold the one-tick contract to expiry. Deriv automatically settles it; no early sale is attempted.',
        restart: 'After Deriv settles the one-tick contract, update the result and apply the configured capped stake controls before checking the next eligible signal.',
        detail: 'Digit Over 2 wins when the expiry digit is 3–9. The 80% rule is a historical-frequency eligibility filter, not an 80% probability or a promise of profit.',
    },
    {
        id: 'over-three', name: 'Digit Over 3', symbol: 'R_100', category: 'Digits', contract: 'Digit Over', duration: '1 tick',
        entry: 'Digit Over with prediction 3; sniper analysis waits for 1,000 ticks and latest-20 confirmation.',
        purchase: 'XML purchase stack submits Digit Over 3 with prediction 3. This strategy uses its own fixed Digit Over 3 purchase rule; Digit Over 2 has a separate 80% historical entry gate.',
        sell: 'Hold the one-tick contract to expiry. Deriv automatically settles it; no early sale is attempted.',
        restart: 'Wait for the contract result. Record win/loss, reset stake after a win, and apply the configured capped progression after a loss before the next eligible entry.',
        detail: 'Digit Over 3 wins only when the expiry digit is 4–9. Historical frequency is not a next-tick guarantee.',
    },
    {
        id: 'loss-under-seven', name: 'Loss Switch: Under 7', symbol: 'R_100', category: 'Digits', contract: 'Digit Under', duration: '1 tick',
        entry: 'Digit Under with prediction 7; entry is currently gated by last digit 9.',
        purchase: 'XML purchase stack checks whether the latest digit is 9, then submits Digit Under 7. It does not yet require the previous contract to have lost.',
        sell: 'Hold the one-tick contract to expiry and use Deriv’s official settlement result. No early sale is attempted.',
        restart: 'After settlement, update the loss counter and capped stake progression. The next Under 7 entry still needs a verified previous-loss flag before it can match the requested rule.',
        detail: 'The last-digit-9 filter is present, but this profile must not be treated as a fully validated loss-only switch until the previous-result gate is added and tested.',
    },
    {
        id: 'parity-ai', name: 'Even / Odd Sniper', symbol: 'R_100', category: 'Digits', contract: 'Even / Odd', duration: '1 tick',
        entry: 'Compare even and odd occurrence counts across the latest 1,000 ticks, with latest-20 confirmation before a signal is considered ready.',
        purchase: 'XML purchase stack selects DIGITEVEN or DIGITODD using the configured Contract Direction. The live 1,000-tick monitor is informational only and does not gate this XML purchase.',
        sell: 'Hold the one-tick parity contract to expiry and use Deriv’s official settlement result. No early sale is attempted.',
        restart: 'Read the win/loss result, update the capped stake and loss counter, then switch the parity direction according to the existing deterministic rule.',
        detail: 'The live frequency engine reports historical parity imbalance; it does not predict or guarantee the next tick.',
    },
    {
        id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '2 ticks',
        entry: 'The current template alternates Call and Put direction for a two-tick contract.',
        purchase: 'XML purchase stack selects CALL or PUT using Contract Direction and submits one two-tick contract.',
        sell: 'Hold the two-tick contract to expiry and use Deriv’s official settlement result. No early sale is attempted.',
        restart: 'After the contract closes, update the result and stake state, then prepare the next direction. A second concurrent contract must not be submitted.',
        detail: 'The current version is a single-contract direction switcher. It does not place both sides simultaneously.',
    },
    {
        id: 'rise-fall', name: 'Rise / Fall Auto', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '1 tick',
        entry: 'The current template alternates Call and Put direction after settlement.',
        purchase: 'XML purchase stack selects CALL or PUT using Contract Direction and submits one one-tick contract.',
        sell: 'Hold the one-tick contract to expiry and use Deriv’s official settlement result. No early sale is attempted.',
        restart: 'Record settlement, reset stake after a win, apply capped loss progression after a loss, and continue only while the bot remains running and risk limits permit.',
        detail: 'Market ranking and statistical signal confidence remain future engine work; the current template does not claim predictive accuracy.',
    },
];

const PremiumBots = observer(() => {
    const { dashboard, load_modal } = useStore();
    const [selected, setSelected] = useState('over-three');
    const [loadingId, setLoadingId] = useState('');
    const [message, setMessage] = useState('');
    const bot = BOTS.find(item => item.id === selected) || BOTS[0];

    const handleSelect = async (item: BotProfile) => {
        setSelected(item.id);
        setLoadingId(item.id);
        setMessage(`Preparing ${item.name} XML…`);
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
            window.dispatchEvent(new Event('tradepilot:premium-bot-selected'));
            dashboard.setActiveTab(1);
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
            <section className='premium-bots__cover' aria-label='TradePilot Studio platform introduction'>
                <div className='premium-bots__cover-copy'>
                    <span className='premium-bots__eyebrow'>INTELLIGENT TRADING WORKSPACE</span>
                    <h1>TradePilot <span>Studio</span></h1>
                    <p>One workspace for live market data, carefully configured strategies and real Deriv trade execution.</p>
                    <div className='premium-bots__cover-actions'>
                        <span className='premium-bots__cover-pill'><i /> Live market connection</span>
                        <span className='premium-bots__cover-pill'>6 strategy templates</span>
                        <span className='premium-bots__cover-pill'>Deriv Bot Builder</span>
                    </div>
                </div>
                <div className='premium-bots__brand-orbit' aria-hidden='true'>
                    <span className='premium-bots__orbit premium-bots__orbit--outer' />
                    <span className='premium-bots__orbit premium-bots__orbit--inner' />
                    <span className='premium-bots__brand-core'><b>🛖</b><small>TRADEPILOT</small></span>
                    <span className='premium-bots__orbit-dot premium-bots__orbit-dot--one' />
                    <span className='premium-bots__orbit-dot premium-bots__orbit-dot--two' />
                </div>
                <div className='premium-bots__cover-glow' />
            </section>
            <header className='premium-bots__header'>
                <div>
                    <Text as='h2' color='prominent' weight='bold' size='xl'>Premium Bots</Text>
                    <Text color='less-prominent' size='xs'>Choose a strategy to load its XML into the real Deriv Bot Builder</Text>
                </div>
                <span className='premium-bots__status'>DEMO TESTING REQUIRED</span>
            </header>
            <div className='premium-bots__section-intro'>
                <div><span className='premium-bots__eyebrow'>STRATEGY LIBRARY</span><h2>Choose your trading bot</h2><p>Each card represents its own strategy template. Select one to load its XML into Deriv Bot Builder.</p></div>
                <span className='premium-bots__library-count'>06 <small>STRATEGIES</small></span>
            </div>
            <div className='premium-bots__grid'>
                {BOTS.map((item, index) => (
                    <button
                        type='button'
                        key={item.id}
                        className={`premium-bots__card premium-bots__card--${item.id} ${selected === item.id ? 'premium-bots__card--selected' : ''}`}
                        onClick={() => void handleSelect(item)}
                        disabled={loadingId !== ''}
                        aria-label={`Load ${item.name} into Deriv Bot Builder`}
                    >
                        <span className='premium-bots__card-top'><span className='premium-bots__card-number'>0{index + 1}</span><span className='premium-bots__card-market'>{item.symbol}</span></span>
                        <span className='premium-bots__art' aria-hidden='true'><span className='premium-bots__robot'>🤖</span><b className='premium-bots__strategy-mark'>{['2','3','↓','◐','⇅','↗'][index]}</b><i /></span>
                        <span className='premium-bots__card-title'>{item.name}</span>
                        <span className='premium-bots__card-meta'>{item.category} <i /> {item.duration}</span>
                        <span className='premium-bots__card-description'>{item.entry}</span>
                        <span className='premium-bots__card-open'>{loadingId === item.id ? 'Preparing real XML…' : 'Open in Bot Builder'} <b>↗</b></span>
                    </button>
                ))}
            </div>
            {loadingId && <div className='premium-bots__loading-layer' role='status' aria-live='polite'>
                <div className='premium-bots__loading-card'>
                    <div className='premium-bots__loading-orbit'><span /><i /><b>TP</b></div>
                    <h3>Loading {BOTS.find(item => item.id === loadingId)?.name}</h3>
                    <p>Connecting to the Deriv Bot Builder and preparing the selected XML strategy…</p>
                    <div className='premium-bots__loading-track'><i /></div>
                    <small>Waiting for the real workspace to become ready. No trade is placed by selecting a card.</small>
                </div>
            </div>}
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
                </dl>
                <p className='premium-bots__note'>{bot.detail}</p>
                {message && <p className='premium-bots__note' role='status'>{message}</p>}
            </article>
            <p className='premium-bots__disclaimer'>
                Do not run these templates on a real-money account until their XML blocks and trade behavior have been validated on Deriv demo. Automated trading can lose the full stake.
            </p>
        </section>
    );
});

export default PremiumBots;
