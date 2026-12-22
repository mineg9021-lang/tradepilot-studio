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
    detail: string;
};

const BOTS: BotProfile[] = [
    { id: 'over-two', name: 'Digit Over 2', symbol: 'R_100', category: 'Digits', contract: 'Digit Over', duration: '1 tick', entry: 'Digit Over with prediction 2.', detail: 'Loads a Digit Over 2 XML template. The existing Deriv trade engine handles purchase, contract settlement and restart.' },
    { id: 'loss-under-seven', name: 'Loss Switch: Under 7', symbol: 'R_100', category: 'Digits', contract: 'Digit Under', duration: '1 tick', entry: 'Digit Under with prediction 7.', detail: 'Loads an Under 7 template. The additional rule “after a loss, wait for last digit 9” is not yet encoded or validated.' },
    { id: 'parity-ai', name: 'Parity AI Switcher', symbol: 'R_100', category: 'Digits', contract: 'Even / Odd', duration: '1 tick', entry: 'Alternates Even and Odd contracts after settlement.', detail: 'Loads the existing Blockly parity strategy. The requested 75% signal scoring and higher-percentage selection are not yet implemented.' },
    { id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '2 ticks', entry: 'Alternates Rise/Fall direction after a loss.', detail: 'Loads a two-tick Rise/Fall template. It does not place both contracts simultaneously; that requires separate concurrent-contract tracking in the engine.' },
    { id: 'rise-fall', name: 'Rise / Fall Auto', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '1 tick', entry: 'Alternates Rise/Fall direction after a loss.', detail: 'Loads a one-tick Rise/Fall template. Strongest-market scanning and the 75% confidence filter still need implementation.' },
];

const PremiumBots = observer(() => {
    const { dashboard, load_modal } = useStore();
    const [selected, setSelected] = useState(BOTS[0].id);
    const [loadingId, setLoadingId] = useState('');
    const [message, setMessage] = useState('');
    const bot = BOTS.find(item => item.id === selected) || BOTS[0];

    const handleSelect = async (item: BotProfile) => {
        setSelected(item.id);
        setLoadingId(item.id);
        setMessage(`Preparing ${item.name} XML…`);
        dashboard.setActiveTab(1);

        try {
            // The Bot Builder workspace is mounted by the main app. Wait briefly
            // for Blockly to be ready before using the same loader as saved strategies.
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
            setMessage(`${item.name} XML loaded into Bot Builder. Review the blocks and set your stake before running.`);
        } catch (error) {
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
                    <div><dt>1. Trade parameters</dt><dd>{bot.duration} · {bot.symbol} · 1-tick stake; base stake 1 USD; martingale ceiling 8 USD; max 3 consecutive losses</dd></div>
                    <div><dt>2. Purchase conditions</dt><dd>{bot.entry}</dd></div>
                    <div><dt>3. Sell conditions</dt><dd>Deriv check-sell block monitors the open contract and uses the platform's contract settlement.</dd></div>
                    <div><dt>4. Restart trading conditions</dt><dd>After settlement, restart automatically; martingale doubles after a loss, resets after a win, and resets after 3 consecutive losses.</dd></div>
                    <div><dt>Run once at start</dt><dd>Initializes base stake, current stake, loss counter and starting direction before trading.</dd></div>
                </dl>
                <p className='premium-bots__note'>{bot.detail}</p>
                {message && <p className='premium-bots__note' role='status'>{message}</p>}
            </article>
            <p className='premium-bots__disclaimer'>
                Loading XML is not proof that a strategy is fully validated. The 75% signal-confidence filter, strongest-market scanner,
                loss-triggered last-digit-9 rule, and simultaneous dual-contract execution are not yet implemented in these templates.
                Do not run them on a real-money account until each strategy is tested on Deriv demo.
            </p>
        </section>
    );
});

export default PremiumBots;
