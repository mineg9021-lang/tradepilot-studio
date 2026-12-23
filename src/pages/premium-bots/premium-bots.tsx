import React, { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { PREMIUM_BOT_XML } from './premium-bot-xml';
import './premium-bots.scss';

type BotProfile = { id: string; name: string; symbol: string; category: string; contract: string; duration: string; description: string; signal: string };

const BOTS: BotProfile[] = [
    { id: 'over-two', name: 'Digit Over 2', symbol: 'R_100', category: 'DIGIT STRATEGY', contract: 'Digit Over', duration: '1 tick', description: 'A selective Over 2 entry. It waits for a strong historical sample and recent confirmation before allowing a purchase.', signal: '80% historical gate' },
    { id: 'over-three', name: 'Digit Over 3', symbol: 'R_100', category: 'DIGIT STRATEGY', contract: 'Digit Over', duration: '1 tick', description: 'A focused Over 3 template for expiry digits 4–9. Review the purchase rule in Bot Builder before running.', signal: 'Expiry digit 4–9' },
    { id: 'loss-under-seven', name: 'Loss Switch: Under 7', symbol: 'R_100', category: 'DIGIT STRATEGY', contract: 'Digit Under', duration: '1 tick', description: 'A conditional Under 7 template. Review its current entry gate carefully before running.', signal: 'Conditional entry' },
    { id: 'parity-ai', name: 'Even / Odd Sniper', symbol: 'R_100', category: 'PARITY STRATEGY', contract: 'Even / Odd', duration: '1 tick', description: 'A parity strategy template with a clear Even or Odd direction selector.', signal: 'Parity direction' },
    { id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', symbol: 'R_100', category: 'DIRECTION STRATEGY', contract: 'Call / Put', duration: '2 ticks', description: 'A single-contract directional template that alternates its configured Call or Put direction.', signal: 'Call / Put' },
    { id: 'rise-fall', name: 'Rise / Fall Auto', symbol: 'R_100', category: 'DIRECTION STRATEGY', contract: 'Call / Put', duration: '1 tick', description: 'A one-tick Rise or Fall template with an alternating direction setting.', signal: 'Rise / Fall' },
];

const RobotMark = ({ bot, index }: { bot: BotProfile; index: number }) => (
    <span className={`premium-bots__robot-mark premium-bots__robot-mark--${bot.id}`} aria-hidden='true'>
        <svg viewBox='0 0 96 104' role='presentation'>
            <path className='premium-bots__robot-antenna' d={index === 5 ? 'M48 15 L48 7 M42 7 L54 7' : 'M48 16 L48 7'} />
            <circle className='premium-bots__robot-antenna-tip' cx='48' cy='6' r={index === 2 ? '4' : '3'} />
            <rect className='premium-bots__robot-head' x={index === 2 ? '13' : '10'} y='17' width={index === 2 ? '70' : '76'} height='55' rx={index === 3 ? '27' : index === 4 ? '9' : '17'} />
            <rect className='premium-bots__robot-face' x='20' y='27' width='56' height='34' rx={index === 3 ? '17' : '10'} />
            {index === 2 ? <path className='premium-bots__robot-eye' d='M34 40 L40 46 M40 40 L34 46 M56 40 L62 46 M62 40 L56 46' /> :
                index === 3 ? <><circle className='premium-bots__robot-eye' cx='37' cy='44' r='5'/><path className='premium-bots__robot-eye' d='M53 44h9'/></> :
                <><circle className='premium-bots__robot-eye' cx='37' cy='43' r={index === 4 ? '3' : '4'}/><circle className='premium-bots__robot-eye' cx='59' cy='43' r={index === 4 ? '3' : '4'}/></>}
            <path className='premium-bots__robot-mouth' d={index === 1 ? 'M39 53h18' : index === 5 ? 'M39 52 Q48 59 57 52' : 'M40 53 Q48 58 56 53'} />
            <path className='premium-bots__robot-neck' d='M48 72v6' />
            <rect className='premium-bots__robot-body' x='27' y='78' width='42' height='19' rx='8' />
            <path className='premium-bots__robot-badge' d={index === 4 ? 'M42 83 L48 91 L54 83' : index === 5 ? 'M48 82 L54 90 L48 94 L42 90 Z' : 'M40 87h16'} />
        </svg>
        <span className='premium-bots__robot-index'>{String(index + 1).padStart(2, '0')}</span>
    </span>
);

const PremiumBots = observer(() => {
    const { dashboard, load_modal } = useStore();
    const [selected, setSelected] = useState('over-two');
    const [loadingId, setLoadingId] = useState('');
    const [message, setMessage] = useState('');

    const handleSelect = async (item: BotProfile) => {
        setSelected(item.id);
        setLoadingId(item.id);
        setMessage('');
        try {
            await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
            let attempts = 0;
            while (!window.Blockly?.derivWorkspace && attempts < 50) {
                await new Promise(resolve => window.setTimeout(resolve, 100));
                attempts += 1;
            }
            if (!window.Blockly?.derivWorkspace) throw new Error('Bot Builder did not finish loading. Please select the bot again.');
            await load_modal.loadPremiumBotStrategy(PREMIUM_BOT_XML[item.id], item.name);
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({ id: item.id, name: item.name }));
            dashboard.setActiveTab(1);
            setMessage(`${item.name} XML loaded. Review the blocks, connect a demo account, set your stake and press Run in Bot Builder.`);
        } catch (error) {
            window.localStorage.removeItem('tradepilot.activePremiumBot');
            setMessage(error instanceof Error ? error.message : 'Could not load this bot XML.');
        } finally {
            setLoadingId('');
        }
    };

    return (
        <section className='premium-bots'>
            <header className='premium-bots__hero'>
                <div className='premium-bots__hero-copy'>
                    <span className='premium-bots__eyebrow'>TRADEPILOT STUDIO · STRATEGY LAB</span>
                    <h1>Choose your <em>edge.</em></h1>
                    <p>Six distinct bot identities. Select a card to load its actual XML into Deriv Bot Builder.</p>
                    <div className='premium-bots__hero-meta'><span><i /> XML strategy library</span><span>R_100 templates</span><span>Demo-first workflow</span></div>
                </div>
                <div className='premium-bots__hero-brand' aria-hidden='true'>
                    <span className='premium-bots__hero-orbit premium-bots__hero-orbit--one' />
                    <span className='premium-bots__hero-orbit premium-bots__hero-orbit--two' />
                    <span className='premium-bots__hero-logo'>🛖<small>TRADEPILOT</small></span>
                    <svg viewBox='0 0 240 120'><path d='M5 98 C34 88 42 70 68 77 S105 90 128 51 S169 62 190 24 S219 35 235 8' /><path d='M5 108 H235' /></svg>
                    <span className='premium-bots__hero-bars'><i/><i/><i/><i/><i/><i/><i/></span>
                </div>
            </header>
            <div className='premium-bots__section-heading'>
                <div><span className='premium-bots__eyebrow'>THE COLLECTION</span><h2>Premium bots</h2><p>Each strategy has its own robot mark and colour signature.</p></div>
                <span className='premium-bots__count'>06 <small>STRATEGIES</small></span>
            </div>
            <div className='premium-bots__grid'>
                {BOTS.map((item, index) => (
                    <button type='button' key={item.id}
                        className={`premium-bots__card premium-bots__card--${item.id} ${selected === item.id ? 'premium-bots__card--selected' : ''}`}
                        onClick={() => void handleSelect(item)} disabled={loadingId !== ''}
                        aria-label={`Load ${item.name} into Deriv Bot Builder`}>
                        <span className='premium-bots__card-top'><span>{item.category}</span><b>{item.symbol}</b></span>
                        <RobotMark bot={item} index={index}/>
                        <span className='premium-bots__card-title'>{item.name}</span>
                        <span className='premium-bots__card-description'>{item.description}</span>
                        <span className='premium-bots__card-bottom'><span>{item.signal}</span><b>{loadingId === item.id ? 'Loading XML…' : 'Open bot'} <i>↗</i></b></span>
                    </button>
                ))}
            </div>
            {loadingId && <div className='premium-bots__loading-layer' role='status' aria-live='polite'>
                <div className='premium-bots__loading-card'>
                    <div className='premium-bots__loading-logo'>🛖</div>
                    <h3>Preparing {BOTS.find(item => item.id === loadingId)?.name}</h3>
                    <p>Loading the selected XML into the live Bot Builder workspace.</p>
                    <div className='premium-bots__loading-track'><i /></div>
                    <small>Selecting a card never places a trade.</small>
                </div>
            </div>}
            {message && <p className='premium-bots__message' role='status'>{message}</p>}
            <footer className='premium-bots__footer'>Bot selection loads XML only. Test on a Deriv demo account and review the strategy before pressing Run.</footer>
        </section>
    );
});

export default PremiumBots;
