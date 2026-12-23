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
        entry: 'Digit Over with prediction 2.',
        purchase: 'On each eligible tick, submit Digit Over when the selected market is R_100 and the contract prediction is 2. The Deriv purchase block validates the contract type before sending the order.',
        sell: 'Keep the contract open until its one-tick expiry. The check-sell condition checks whether early sale is available; it does not force a sale or guarantee a profit.',
        restart: 'Wait for the contract result. Record win/loss, reset stake after a win, and apply the configured capped progression after a loss before the next eligible entry.',
        detail: 'Digit Over 2 is a directional digit threshold contract. It can lose the full stake when the last digit is 0, 1 or 2.',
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
        id: 'parity-ai', name: 'Parity AI Switcher', symbol: 'R_100', category: 'Digits', contract: 'Even / Odd', duration: '1 tick',
        entry: 'Use the rolling 1,000-tick analysis to compare even-digit occurrences (0,2,4,6,8) with odd-digit occurrences (1,3,5,7,9).',
        purchase: 'Intended rule: choose Even only when the even group leads the latest 1,000 ticks; choose Odd only when the odd group leads. If tied, sample incomplete, or sniper filters reject timing, WAIT. The current XML still needs a registered runtime condition block to enforce this live gate.',
        sell: 'Monitor the one-tick parity contract with the Deriv check-sell availability condition and use the returned contract settlement as the source of truth.',
        restart: 'Read the win/loss result, update the capped stake and loss counter, then re-evaluate the rolling 1,000-tick even/odd counts before the next entry.',
        detail: 'This is a deterministic parity switcher, not a trained AI model and not a verified 75% win-rate system.',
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
                <p>Live tick subscription, Blockly decision hooks and trade gating are still required before these analysis rules can control actual orders. The journal status reports runtime activity; it is not a claim that those unfinished analytics are running.</p>
            </aside>
            <p className='premium-bots__disclaimer'>
                Do not run these templates on a real-money account until their XML blocks and trade behavior have been validated on Deriv demo. Automated trading can lose the full stake.
            </p>
        </section>
    );
});

export default PremiumBots;
