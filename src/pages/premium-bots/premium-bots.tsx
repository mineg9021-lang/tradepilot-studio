import React, { useState } from 'react';
import { observer } from 'mobx-react-lite';
import Button from '@/components/shared_ui/button';
import Text from '@/components/shared_ui/text';
import { useStore } from '@/hooks/useStore';
import './premium-bots.scss';

const BOTS = [
    { id: 'over-two', name: 'Digit Over 2', symbol: 'R_100', category: 'Digits', contract: 'Digit Over', duration: '1 tick', entry: 'Last digit prediction: 2', detail: 'Buys Digit Over when the configured signal filter permits an entry.' },
    { id: 'loss-under-seven', name: 'Loss Switch: Under 7', symbol: 'R_100', category: 'Digits', contract: 'Digit Under', duration: '1 tick', entry: 'After a loss, wait for last digit 9 before switching to Under 7.', detail: 'Loss-state switching needs verified settlement and last-digit sequencing before it can be safely automated.' },
    { id: 'parity-ai', name: 'Parity AI Switcher', symbol: 'R_100', category: 'Digits', contract: 'Even / Odd', duration: '1 tick', entry: 'Select the higher estimated signal; require at least 75%.', detail: 'A signal score is a filter, not a prediction guarantee. No trade should be placed below the threshold.' },
    { id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', symbol: 'R_100', category: 'Rise/Fall', contract: 'Two simultaneous contracts', duration: '2 ticks', entry: 'Evaluate both directions and track each contract independently.', detail: 'The current bot engine needs separate concurrent-contract lifecycle tracking before this can run safely.' },
    { id: 'rise-fall', name: 'Rise / Fall Auto', symbol: 'R_100', category: 'Rise/Fall', contract: 'Rise / Fall', duration: '1 tick', entry: 'Choose direction only when estimated signal confidence is at least 75%.', detail: 'Market ranking and signal confidence require a verified multi-market feed and scoring implementation.' },
];

const PremiumBots = observer(() => {
    const { dashboard } = useStore();
    const [selected, setSelected] = useState(BOTS[0].id);
    const bot = BOTS.find(item => item.id === selected) || BOTS[0];

    return (
        <section className='premium-bots'>
            <header className='premium-bots__header'>
                <div>
                    <Text as='h2' color='prominent' weight='bold' size='xl'>Premium Bots</Text>
                    <Text color='less-prominent' size='xs'>Five strategy profiles for TradePilot Studio</Text>
                </div>
                <span className='premium-bots__status'>DEMO TESTING REQUIRED</span>
            </header>
            <div className='premium-bots__grid'>
                {BOTS.map((item, index) => (
                    <button
                        type='button'
                        key={item.id}
                        className={`premium-bots__card ${selected === item.id ? 'premium-bots__card--selected' : ''}`}
                        onClick={() => setSelected(item.id)}
                    >
                        <span className={`premium-bots__robot premium-bots__robot--${index + 1}`} aria-hidden='true'>🤖</span>
                        <span className='premium-bots__card-title'>{item.name}</span>
                        <span className='premium-bots__card-meta'>{item.category} · {item.duration}</span>
                        <span className='premium-bots__card-open'>{selected === item.id ? 'Selected' : 'Configure →'}</span>
                    </button>
                ))}
            </div>
            <article className='premium-bots__config'>
                <div className='premium-bots__config-heading'>
                    <div>
                        <Text as='h3' color='prominent' weight='bold' size='lg'>{bot.name}</Text>
                        <Text color='less-prominent' size='xs'>{bot.symbol} · {bot.contract}</Text>
                    </div>
                    <span className='premium-bots__pending'>Execution validation pending</span>
                </div>
                <dl>
                    <div><dt>Trade parameters</dt><dd>{bot.duration} · {bot.symbol}</dd></div>
                    <div><dt>Purchase conditions</dt><dd>{bot.entry}</dd></div>
                    <div><dt>Sell conditions</dt><dd>Use the existing contract sell/check-sell flow; no unverified early-exit rule is enabled.</dd></div>
                    <div><dt>Restart trading conditions</dt><dd>Restart only after settlement and state checks; stop on errors or configured session target.</dd></div>
                    <div><dt>Run once at start</dt><dd>Initialize strategy state and reset its session counters.</dd></div>
                </dl>
                <p className='premium-bots__note'>{bot.detail}</p>
                <div className='premium-bots__actions'>
                    <Button text='Open Bot Builder' primary onClick={() => dashboard.setActiveTab(1)} />
                    <span>Run controls remain in the existing Bot Builder until each profile passes demo validation.</span>
                </div>
            </article>
            <p className='premium-bots__disclaimer'>These profiles are not yet authorized to place trades from this screen. No 75% win rate or profit is guaranteed. Validate each strategy on a Deriv demo account before using real funds.</p>
        </section>
    );
});

export default PremiumBots;
