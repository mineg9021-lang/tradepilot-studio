import React, { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DBOT_TABS } from '@/constants/bot-contents';
import Text from '@/components/shared_ui/text';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { MessageTypes } from '@/external/bot-skeleton';
import { buildPremiumBotXmlForContract, PREMIUM_BOT_XML, type PremiumContractCode } from './premium-bot-xml';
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
        id: 'over-two-recovery', name: 'Over 2 · Fixed Strategy', symbol: 'R_100', category: 'Digits', contract: 'Digit Over 2 only', duration: '1 tick',
        entry: 'Submit the configured one-tick Digit Over 2 contract. A win is based on the final digit being 3–9; no predictive filter is claimed.',
        purchase: 'Submit Digit Over 2 only (winning digits 3–9). Under 7 is not part of this strategy and must never be purchased as a recovery trade.',
        sell: 'Use Deriv’s check-sell condition; sell only if Deriv reports an early sale is available, otherwise hold to expiry and use the official settlement result.',
        restart: 'Record each loss and reset the loss counter after a win. Restart Over 2 only while fewer than 3 consecutive losses have occurred; stop after 3. Never switch to Under.',
        detail: 'A historical digit-frequency filter is descriptive only; it does not predict or guarantee the next tick result.',
    },
    {
        id: 'parity-ai', name: 'Even / Odd Sniper', symbol: 'R_100', category: 'Digits', contract: 'Even / Odd', duration: '1 tick',
        entry: 'Analyze the latest tick digit. An EVEN digit (0, 2, 4, 6 or 8) is the entry trigger; an ODD digit means wait.',
        purchase: 'ODD ONLY: when the latest observed digit is EVEN, submit a DIGITODD one-tick contract. Never submit DIGITEVEN. If the latest digit is ODD, do not purchase; continue waiting for an EVEN entry signal.',
        sell: 'Use Deriv’s check-sell condition; sell only if Deriv reports an early sale is available, otherwise hold to expiry and use the official settlement result.',
        restart: 'After settlement, update the capped stake and loss counter, then resume monitoring. Every new purchase still requires an EVEN entry digit and is always DIGITODD.',
        detail: 'Even digits are entry signals only, not contracts to buy. The strategy trades ODD exclusively and does not guarantee the next tick result.',
    },
    {
        id: 'only-up-down', name: 'OnlyUp / OnlyDown Duo', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '2 ticks',
        entry: 'The current template alternates Call and Put direction for a two-tick contract.',
        purchase: 'XML purchase stack selects CALL or PUT using Contract Direction and submits one two-tick contract.',
        sell: 'Use Deriv’s check-sell condition; sell only if Deriv reports an early sale is available, otherwise hold to expiry and use the official settlement result.',
        restart: 'After the contract closes, update the result and stake state, then prepare the next direction. A second concurrent contract must not be submitted.',
        detail: 'The current version is a single-contract direction switcher. It does not place both sides simultaneously.',
    },
    {
        id: 'rise-fall', name: 'Rise / Fall Auto', symbol: 'R_100', category: 'Rise/Fall', contract: 'Call / Put', duration: '1 tick',
        entry: 'The current template alternates Call and Put direction after settlement.',
        purchase: 'XML purchase stack selects CALL or PUT using Contract Direction and submits one one-tick contract.',
        sell: 'Use Deriv’s check-sell condition; sell only if Deriv reports an early sale is available, otherwise hold to expiry and use the official settlement result.',
        restart: 'Record settlement, reset stake after a win, apply capped loss progression after a loss, and continue only while the bot remains running and risk limits permit.',
        detail: 'Market ranking and statistical signal confidence remain future engine work; the current template does not claim predictive accuracy.',
    },
];

const PremiumBots = observer(() => {
    const { dashboard, load_modal, client, journal } = useStore();

    // Stream real Deriv ticks into Journal as a rolling per-digit distribution.
    // Percentages are sample frequencies, not forecasts or win probabilities.
    useEffect(() => {
        const api = api_base.api as any;
        if (dashboard.active_tab !== DBOT_TABS.DASHBOARD || !client.is_logged_in || !api_base.is_authorized || !api) return undefined;
        const symbol = 'R_100';
        const digits: number[] = [];
        let subscriptionId: string | null = null;
        let disposed = false;
        const listener = api.onMessage().subscribe((message: any) => {
            let payload = message?.data ?? message;
            if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch { return; } }
            const tick = payload?.tick;
            if ((payload?.msg_type !== 'tick' && !tick) || String(tick?.symbol || '') !== symbol || tick.quote == null) return;
            const pip = Number(api_base.pip_sizes?.[symbol] ?? 0.01);
            const decimals = Number.isFinite(pip) && pip > 0 ? Math.max(0, Math.min(10, Math.round(-Math.log10(pip)))) : 2;
            const quote = Number(tick.quote);
            if (!Number.isFinite(quote)) return;
            const digit = Number(quote.toFixed(decimals).replace('.', '').slice(-1));
            if (!Number.isInteger(digit) || digit < 0 || digit > 9) return;
            digits.push(digit);
            if (digits.length > 30) digits.shift();
            const counts = Array.from({ length: 10 }, (_, value) => digits.filter(item => item === value).length);
            const distribution = counts.map((count, value) => `${value}:${digits.length ? (count / digits.length * 100).toFixed(0) : '0'}%`).join('  ');
            const overTwo = digits.filter(value => value >= 3).length;
            const overTwoShare = digits.length ? overTwo / digits.length * 100 : 0;
            const time = tick.epoch ? new Date(Number(tick.epoch) * 1000).toISOString() : new Date().toISOString();
            journal.pushMessage(
                `LIVE DERIV DIGITS · ${symbol} · latest ${digit} · rolling ${digits.length}/30 ticks · ${distribution} · Over 2 sample share ${overTwoShare.toFixed(1)}% · ${time}. Historical frequency only; not a prediction.`,
                MessageTypes.NOTIFY,
                'journal__item--content'
            );
        });
        api.send({ ticks: symbol, subscribe: 1 }).then((response: any) => {
            if (response?.error) { if (!disposed) journal.pushMessage(`Live digit feed error: ${response.error.message || 'Deriv subscription failed.'}`, MessageTypes.ERROR); return; }
            subscriptionId = response?.subscription?.id ?? null;
            if (disposed && subscriptionId) void api.send({ forget: subscriptionId });
        }).catch((error: any) => {
            if (!disposed) journal.pushMessage(`Live digit feed error: ${error?.message || 'Unable to subscribe to Deriv ticks.'}`, MessageTypes.ERROR);
        });
        return () => {
            disposed = true;
            listener.unsubscribe();
            if (subscriptionId) void api.send({ forget: subscriptionId });
        };
    }, [dashboard.active_tab, client.is_logged_in, journal]);
    const [selected, setSelected] = useState('over-two-recovery');
    const [loadingId, setLoadingId] = useState('');
    const [message, setMessage] = useState('');
    const [selectedContracts, setSelectedContracts] = useState<Record<string, PremiumContractCode>>({
        'parity-ai': 'DIGITODD',
        'only-up-down': 'CALL',
        'rise-fall': 'CALL',
    });
    const [barrier, setBarrier] = useState('2');
    const [targetDigit, setTargetDigit] = useState('7');
    const bot = BOTS.find(item => item.id === selected) || BOTS[0];
    const selectedContract = bot.id === 'over-two-recovery' ? 'DIGITOVER' : (selectedContracts[bot.id] || 'DIGITODD');
    const contractLabels: Record<PremiumContractCode, string> = {
        DIGITOVER: 'Digit Over', DIGITUNDER: 'Digit Under', DIGITEVEN: 'Digit Even', DIGITODD: 'Digit Odd',
        DIGITMATCH: 'Matches', DIGITDIFF: 'Differs', CALL: 'Rise', PUT: 'Fall',
    };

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
            const contractCode: PremiumContractCode = item.id === 'over-two-recovery'
                ? 'DIGITOVER'
                : (selectedContracts[item.id] || (item.category === 'Digits' ? 'DIGITODD' : 'CALL'));
            const xml = item.id === 'over-two-recovery'
                ? PREMIUM_BOT_XML[item.id]
                : buildPremiumBotXmlForContract(item.id, contractCode, Number(barrier), Number(targetDigit));
            const strategyName = item.id === 'over-two-recovery' ? item.name : `${item.name} · ${contractLabels[contractCode]}`;
            await load_modal.loadPremiumBotStrategy(xml, strategyName);
            window.localStorage.setItem('tradepilot.activePremiumBot', JSON.stringify({
                id: item.id, name: strategyName, contract: contractCode,
                barrier: contractCode === 'DIGITOVER' || contractCode === 'DIGITUNDER' ? Number(barrier) : undefined,
                predictionDigit: contractCode === 'DIGITMATCH' || contractCode === 'DIGITDIFF' ? Number(targetDigit) : undefined,
            }));
            dashboard.setActiveTab(DBOT_TABS.BOT_BUILDER);
            setMessage(`${strategyName} XML loaded into Bot Builder. The selected contract is configured in the XML; review its entry conditions, connect a demo account and click Run manually.`);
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
            <div className='premium-bots__section-intro'>
                <div><span className='premium-bots__eyebrow'>STRATEGY LIBRARY</span><h2>Choose your trading bot</h2><p>Each card represents its own strategy template. Select one to load its XML into Deriv Bot Builder.</p></div>
                <span className='premium-bots__library-count'>04 <small>STRATEGIES</small></span>
            </div>
            <div className='premium-bots__grid'>
                {BOTS.map((item, index) => (
                    <article
                        key={item.id}
                        className={`premium-bots__card premium-bots__card--${item.id} ${selected === item.id ? 'premium-bots__card--selected' : ''}`}
                    >
                        <span className='premium-bots__card-top'>
                            <span className='premium-bots__card-number'>0{index + 1}</span>
                            <span className='premium-bots__card-market'>{item.category.toUpperCase()} · {item.duration.toUpperCase()}</span>
                        </span>
                        <span className='premium-bots__art' aria-hidden='true'>
                            <span className='premium-bots__robot'>{['💎','◉','⇅','↗'][index]}</span>
                            <b className='premium-bots__strategy-mark'>{['OVER 2','EVEN / ODD','RISE / FALL','AUTO'][index]}</b><i />
                        </span>
                        <span className='premium-bots__card-copy'>
                            <span className='premium-bots__card-kicker'>LIVE DERIV · {item.contract.toUpperCase()}</span>
                            <strong className='premium-bots__card-title'>{item.name}</strong>
                            <span className='premium-bots__card-description'>{item.entry}</span>
                            <span className='premium-bots__feature-list'>
                                <span><b>✓</b>{item.purchase}</span>
                                <span><b>✓</b>{item.sell}</span>
                                <span><b>✓</b>{item.restart}</span>
                            </span>
                        </span>
                        <span className='premium-bots__card-actions'>
                            <button type='button' className='premium-bots__open-button' onClick={() => void handleSelect(item)} disabled={loadingId !== ''}>
                                {loadingId === item.id ? 'Preparing XML…' : 'Open'} <b>↗</b>
                            </button>
                            <button type='button' className='premium-bots__guide-button' onClick={() => { setSelected(item.id); document.getElementById('premium-bot-config')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                                Guide
                            </button>
                        </span>
                    </article>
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
            <article id='premium-bot-config' className='premium-bots__config'>
                <div className='premium-bots__config-heading'>
                    <div>
                        <Text as='h3' color='prominent' weight='bold' size='lg'>{bot.name}</Text>
                        <Text color='less-prominent' size='xs'>{bot.symbol} · {bot.id === 'over-two-recovery' ? 'Digit Over 2 (locked)' : contractLabels[selectedContract]}</Text>
                    </div>
                    <span className='premium-bots__pending'>Template · demo validation needed</span>
                </div>
                <div className='premium-bots__contract-selector'>
                    <div>
                        <label htmlFor='premium-contract-type'>Deriv contract type</label>
                        <select
                            id='premium-contract-type'
                            value={selectedContract}
                            disabled={bot.id === 'over-two-recovery' || loadingId !== ''}
                            onChange={event => setSelectedContracts(current => ({ ...current, [bot.id]: event.target.value as PremiumContractCode }))}
                        >
                            {bot.id === 'parity-ai' && <optgroup label='Digits · Even / Odd'>
                                <option value='DIGITEVEN'>Digit Even</option>
                                <option value='DIGITODD'>Digit Odd</option>
                            </optgroup>}
                            {(bot.id === 'only-up-down' || bot.id === 'rise-fall') && <optgroup label='Rise / Fall'>
                                <option value='CALL'>Rise (Call)</option>
                                <option value='PUT'>Fall (Put)</option>
                            </optgroup>}
                        </select>
                    </div>
                    {(selectedContract === 'DIGITOVER' || selectedContract === 'DIGITUNDER') && (
                        <div>
                            <label htmlFor='premium-contract-barrier'>Barrier digit</label>
                            <select id='premium-contract-barrier' value={barrier} onChange={event => setBarrier(event.target.value)}>
                                {Array.from({ length: 10 }, (_, digit) => <option key={digit} value={digit}>{digit}</option>)}
                            </select>
                        </div>
                    )}
                    {(selectedContract === 'DIGITMATCH' || selectedContract === 'DIGITDIFF') && (
                        <div>
                            <label htmlFor='premium-contract-prediction'>Prediction digit</label>
                            <select id='premium-contract-prediction' value={targetDigit} onChange={event => setTargetDigit(event.target.value)}>
                                {Array.from({ length: 10 }, (_, digit) => <option key={digit} value={digit}>{digit}</option>)}
                            </select>
                        </div>
                    )}
                    {bot.id === 'over-two-recovery' && <p>Fixed strategy: Digit Over 2 only. Diamond remains locked to Over 2.</p>}
                    <button type='button' onClick={() => void handleSelect(bot)} disabled={loadingId !== ''}>
                        {loadingId === bot.id ? 'Preparing XML…' : `Apply ${contractLabels[selectedContract]} & load XML`}
                    </button>
                </div>
                <dl>
                    <div><dt>1. Trade parameters</dt><dd>{bot.duration} · {bot.symbol} · stake comes from the Blockly trade parameters. {bot.id === 'over-two-recovery' ? 'The XML starts at 1 USD fixed stake and stops after 3 consecutive losses; it does not increase stake.' : 'The XML initializes a 1 USD base stake, applies a 1.5x progression capped at 8 USD, resets after a win, and stops after 3 consecutive losses.'} Confirm the account currency and stake limits before running.</dd></div>
                    <div><dt>2. Purchase conditions</dt><dd>{bot.purchase}</dd></div>
                    <div><dt>3. Sell conditions</dt><dd>{bot.sell} The XML checks Deriv’s check-sell result and sends sell_at_market only when an early sale is available; otherwise the contract settles at expiry.</dd></div>
                    <div><dt>4. Restart trading conditions</dt><dd>{bot.restart} The XML uses Deriv's settlement result and reaches the next trade only through its configured, loss-limited trade-again block.</dd></div>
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
