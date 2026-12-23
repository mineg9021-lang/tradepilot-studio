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
        id: 'over-two-recovery', name: 'Over 2 · Immediate Recovery', symbol: 'R_100', category: 'Digits', contract: 'Digit Over 2 / Under 7', duration: '1 tick',
        entry: 'Submit Over 2 immediately when the bot starts. After an Over 2 loss, switch to Under 7 for recovery; after a win, return to Over 2.',
        purchase: 'Do not wait for a 1,000-tick sample or a percentage threshold. Submit Digit Over 2 on the first purchase cycle. After a loss, submit Digit Under 7 on the next purchase cycle; after a win, reset and return to Digit Over 2. Each purchase is a real Deriv contract, not a simulation.',
        sell: 'Hold each one-tick digit contract to expiry and use Deriv’s official settlement result. No unsupported early-sell rule is added.',
        restart: 'After any loss, remain in Under 7 recovery mode and apply capped stake progression. After a recovery win, reset stake and return to Over 2 mode. A win in normal mode also resets the stake. Progression is capped at the configured loss limit.',
        detail: 'The strategy submits Digit Over 2 on its first purchase cycle and switches to Digit Under 7 after a loss. It uses no percentage threshold or historical tick sample. Immediate entry does not imply a profitable outcome; test on demo first.',
    },
    {
        id: 'parity-ai', name: 'Even / Odd · 47% Signal', symbol: 'R_100', category: 'Digits', contract: 'Digit Even / Digit Odd', duration: '1 tick',
        entry: 'Analyze the latest 1,000 tick digits. Compare the historical EVEN and ODD percentages and select the side with the higher share, provided it is strictly above 47%.',
        purchase: 'Use the rolling last-1,000-tick sample. If EVEN has the higher percentage and is above 47%, buy DIGITEVEN. If ODD has the higher percentage and is above 47%, buy DIGITODD. If the sample is incomplete or the percentages are tied, wait without purchasing.',
        sell: 'Hold each one-tick Even/Odd contract to expiry and use Deriv’s official settlement result. No unsupported early-sell rule is added.',
        restart: 'After each settlement, update the capped stake and loss counter, then recalculate both percentages from the latest 1,000 ticks before the next purchase. Never submit both sides for one signal.',
        detail: 'The 47% threshold is a historical frequency filter, not a prediction or guarantee. On a complete two-outcome sample, one side will normally exceed 50%; this does not establish an edge or profitability.',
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
    const [selected, setSelected] = useState('over-two-recovery');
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
                        <span className='premium-bots__cover-pill'>4 strategy templates</span>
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
                <span className='premium-bots__library-count'>04 <small>STRATEGIES</small></span>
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
                        <span className='premium-bots__art' aria-hidden='true'><span className='premium-bots__robot'>🤖</span><b className='premium-bots__strategy-mark'>{['↓','◐','⇅','↗'][index]}</b><i /></span>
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
                    <div><dt>1. Trade parameters</dt><dd>{bot.duration} · {bot.symbol} · stake comes from the Blockly trade parameters. The XML initializes a 1 USD base stake, caps progression at 8 USD and resets the stake after a win or 3 consecutive losses. Confirm the account currency and stake limits before running.</dd></div>
                    <div><dt>2. Purchase conditions</dt><dd>{bot.purchase}</dd></div>
                    <div><dt>3. Sell conditions</dt><dd>{bot.sell} The current one-tick Digit contracts settle automatically at expiry; the template does not issue an early-sell request.</dd></div>
                    <div><dt>4. Restart trading conditions</dt><dd>{bot.restart} The XML uses Deriv's settlement result and only reaches the next trade through its configured trade-again block.</dd></div>
                    <div><dt>5. Run once at start</dt><dd>Initialize the strategy variables once when the bot starts. This setup does not place an immediate purchase; the bot waits for its configured purchase condition.</dd></div>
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
