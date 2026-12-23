import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { useApiBase } from '@/hooks/useApiBase';
import { isDemoAccount } from '@/utils/account-helpers';
import { extractLastDigit } from '@/services/digit-analysis-engines';
import './speed-lab.scss';

type TickApi = {
    send: (payload: Record<string, unknown>) => Promise<any>;
    onMessage: () => { subscribe: (callback: (message: any) => void) => { unsubscribe: () => void } };
};

type TickRow = { digit: number; quote: string; epoch: number };
type TradeRow = { id: string; contractId: string; status: string; profit?: number; stake: number; digit: number };

const MARKETS = [
    { label: 'Volatility 100 Index', value: 'R_100' },
    { label: 'Volatility 75 Index', value: 'R_75' },
    { label: 'Volatility 50 Index', value: 'R_50' },
    { label: 'Volatility 25 Index', value: 'R_25' },
    { label: 'Volatility 10 Index', value: 'R_10' },
];

const SpeedLab = () => {
    const [market, setMarket] = useState('R_100');
    const [contractType, setContractType] = useState('DIGITEVEN');
    const [stake, setStake] = useState('0.5');
    const [duration, setDuration] = useState('1');
    const [tradeEveryTick, setTradeEveryTick] = useState(false);
    const [martingale, setMartingale] = useState(false);
    const [multiplier, setMultiplier] = useState('1.15');
    const [maxStake, setMaxStake] = useState('5');
    const [running, setRunning] = useState(false);
    const [feedStatus, setFeedStatus] = useState('Connecting to Deriv…');
    const [tradeStatus, setTradeStatus] = useState('Ready — not trading');
    const [ticks, setTicks] = useState<TickRow[]>([]);
    const [trades, setTrades] = useState<TradeRow[]>([]);
    const [currentStake, setCurrentStake] = useState(0.5);
    const [sessionProfit, setSessionProfit] = useState(0);
    const [errorMessage, setErrorMessage] = useState('');
    const tickApiRef = useRef<TickApi | null>(null);
    const runningRef = useRef(false);
    const pendingRef = useRef(false);
    const tradedOnceRef = useRef(false);
    const currentStakeRef = useRef(0.5);
    const activeContractsRef = useRef<Set<string>>(new Set());
    const tradesRef = useRef<TradeRow[]>([]);
    const ticksRef = useRef<TickRow[]>([]);
    const placeTradeRef = useRef<(digit: number) => Promise<void>>(async () => undefined);
    const tradeEveryTickRef = useRef(false);
    const martingaleRef = useRef(false);
    const multiplierRef = useRef('1.15');
    const maxStakeRef = useRef('5');
    const stakeRef = useRef('0.5');

    const { isAuthorized, authData, activeLoginid } = useApiBase();
    const account = authData as { loginid?: string; balance?: number; currency?: string } | null;
    const isDemo = isDemoAccount(activeLoginid || account?.loginid || '');
    tradeEveryTickRef.current = tradeEveryTick;
    martingaleRef.current = martingale;
    multiplierRef.current = multiplier;
    maxStakeRef.current = maxStake;
    stakeRef.current = stake;

    const placeTrade = useCallback(async (entryDigit: number) => {
        const api = tickApiRef.current;
        if (!api || pendingRef.current || !runningRef.current) return;
        if (!isAuthorized || !isDemo) {
            setErrorMessage('Trading is available only after connecting a Deriv demo account.');
            setRunning(false);
            runningRef.current = false;
            return;
        }
        const amount = currentStakeRef.current;
        const cap = Math.max(Number(maxStake) || 5, Number(stake) || 0.5);
        if (!Number.isFinite(amount) || amount <= 0 || amount > cap) {
            setErrorMessage('Stake is outside the configured maximum stake.');
            setRunning(false);
            runningRef.current = false;
            return;
        }
        pendingRef.current = true;
        setTradeStatus('Requesting contract proposal…');
        setErrorMessage('');
        try {
            const proposalResponse = await api.send({
                proposal: 1,
                amount,
                basis: 'stake',
                contract_type: contractType,
                currency: account?.currency || 'USD',
                duration: Math.max(1, Number(duration) || 1),
                duration_unit: 't',
                symbol: market,
            });
            if (proposalResponse?.error) throw new Error(proposalResponse.error.message || 'Proposal request failed');
            const proposalId = proposalResponse?.proposal?.id;
            if (!proposalId) throw new Error('Deriv did not return a valid proposal ID.');
            setTradeStatus('Buying contract…');
            const buyResponse = await api.send({ buy: proposalId, price: amount });
            if (buyResponse?.error) throw new Error(buyResponse.error.message || 'Purchase failed');
            const contractId = String(buyResponse?.buy?.contract_id || '');
            if (!contractId) throw new Error('Deriv did not confirm a contract ID.');
            activeContractsRef.current.add(contractId);
            const row: TradeRow = {
                id: contractId,
                contractId,
                status: 'Open',
                stake: amount,
                digit: entryDigit,
            };
            tradesRef.current = [row, ...tradesRef.current].slice(0, 30);
            setTrades(tradesRef.current);
            setTradeStatus(`Contract ${contractId} opened — waiting for settlement`);
            await api.send({ proposal_open_contract: 1, contract_id: Number(contractId), subscribe: 1 });
        } catch (error) {
            pendingRef.current = false;
            setTradeStatus('Purchase failed');
            setErrorMessage(error instanceof Error ? error.message : 'Unable to place trade.');
            if (!tradeEveryTick) {
                setRunning(false);
                runningRef.current = false;
            }
        }
    }, [account?.currency, contractType, duration, isAuthorized, isDemo, market, maxStake, stake, tradeEveryTick]);
    placeTradeRef.current = placeTrade;

    useEffect(() => {
        const api = api_base.api as unknown as TickApi | null;
        if (!api || !isAuthorized) {
            setFeedStatus('Connect your Deriv account to start live analysis.');
            return;
        }
        tickApiRef.current = api;
        let active = true;
        let tickSubscriptionId: string | null = null;
        const pipSize = Number((api_base.pip_sizes as Record<string, number>)?.[market] ?? 2);
        const messageSubscription = api.onMessage().subscribe(message => {
            if (!active) return;
            const tick = message?.tick;
            if (tick?.symbol === market && typeof tick.quote === 'number') {
                const quote = String(tick.quote);
                const digit = extractLastDigit(quote, pipSize);
                if (digit === null) return;
                const row = { digit, quote, epoch: Number(tick.epoch) || Math.floor(Date.now() / 1000) };
                const next = [...ticksRef.current, row].slice(-1000);
                ticksRef.current = next;
                setTicks(next);
                setFeedStatus(next.length === 1000 ? 'Live · 1,000 tick window ready' : `Collecting live ticks · ${next.length}/1,000`);
                if (runningRef.current && !pendingRef.current && (tradeEveryTickRef.current || !tradedOnceRef.current)) {
                    tradedOnceRef.current = true;
                    void placeTradeRef.current(digit);
                }
            }
            const contract = message?.proposal_open_contract;
            if (contract?.contract_id && activeContractsRef.current.has(String(contract.contract_id)) && contract.is_sold) {
                const id = String(contract.contract_id);
                activeContractsRef.current.delete(id);
                pendingRef.current = false;
                const profit = Number(contract.profit) || 0;
                setSessionProfit(value => value + profit);
                const updated = tradesRef.current.map(item => item.contractId === id
                    ? { ...item, status: profit >= 0 ? 'Won' : 'Lost', profit }
                    : item);
                tradesRef.current = updated;
                setTrades(updated);
                if (martingaleRef.current && profit < 0) {
                    const nextStake = Math.min(currentStakeRef.current * (Number(multiplierRef.current) || 1.15), Number(maxStakeRef.current) || 5);
                    currentStakeRef.current = nextStake;
                } else {
                    currentStakeRef.current = Number(stakeRef.current) || 0.5;
                }
                setCurrentStake(currentStakeRef.current);
                setTradeStatus(`Contract settled · ${profit >= 0 ? 'WIN' : 'LOSS'} · ${profit.toFixed(2)} ${account?.currency || 'USD'}`);
                if (!tradeEveryTickRef.current) {
                    runningRef.current = false;
                    setRunning(false);
                }
            }
        });
        setFeedStatus('Subscribing to live ticks…');
        void api.send({ ticks: market, subscribe: 1 }).then(response => {
            tickSubscriptionId = response?.subscription?.id || response?.id || null;
            if (response?.error) setFeedStatus(response.error.message || 'Live tick subscription failed');
        }).catch(error => setFeedStatus(error instanceof Error ? error.message : 'Live tick subscription failed'));
        return () => {
            active = false;
            messageSubscription.unsubscribe();
            if (tickSubscriptionId) void api.send({ forget: tickSubscriptionId }).catch(() => undefined);
            tickApiRef.current = null;
            ticksRef.current = [];
            setTicks([]);
        };
    }, [market, isAuthorized]);

    const stopTrading = () => {
        runningRef.current = false;
        setRunning(false);
        setTradeStatus('Stopped — any open contract will settle normally');
    };

    const startTrading = () => {
        if (!isAuthorized || !isDemo) {
            setErrorMessage('Please connect and select a Deriv demo account before starting.');
            return;
        }
        if (!tickApiRef.current) {
            setErrorMessage('Live Deriv feed is not ready yet.');
            return;
        }
        const base = Number(stake);
        const cap = Number(maxStake);
        if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(cap) || cap < base) {
            setErrorMessage('Enter a valid stake and a maximum stake that is at least the base stake.');
            return;
        }
        currentStakeRef.current = base;
        setCurrentStake(base);
        tradedOnceRef.current = false;
        runningRef.current = true;
        setRunning(true);
        setErrorMessage('');
        setTradeStatus('Armed — waiting for the next live tick');
    };

    const counts = Array.from({ length: 10 }, (_, digit) => ticks.filter(item => item.digit === digit).length);
    const percentages = counts.map(count => ticks.length ? (count / ticks.length) * 100 : 0);
    const latest = ticks[ticks.length - 1];
    const accountBalance = typeof account?.balance === 'number' ? account.balance.toFixed(2) : '—';

    return (
        <main className='speed-lab'>
            <header className='speed-lab__header'>
                <div><span className='speed-lab__eyebrow'>TRADEPILOT SYSTEM TOOL</span><h1>Speed Lab</h1><p>High-frequency trading workspace · live digit analysis and controlled execution</p></div>
                <div className='speed-lab__live'><i /> LIVE FEED</div>
            </header>
            <section className='speed-lab__stats'>
                <article><span>Account balance</span><strong>{accountBalance} <small>{account?.currency || 'USD'}</small></strong><em>{isDemo ? 'DEMO ACCOUNT' : 'DEMO REQUIRED TO TRADE'}</em></article>
                <article><span>Current price</span><strong>{latest?.quote || 'Waiting…'}</strong><em>{latest ? `Last digit: ${latest.digit}` : 'No tick received yet'}</em></article>
                <article><span>Market</span><strong>{MARKETS.find(item => item.value === market)?.label}</strong><em>{feedStatus}</em></article>
                <article><span>Session P/L</span><strong className={sessionProfit >= 0 ? 'is-positive' : 'is-negative'}>{sessionProfit.toFixed(2)} <small>{account?.currency || 'USD'}</small></strong><em>{trades.length} recorded contracts</em></article>
            </section>
            <div className='speed-lab__layout'>
                <section className='speed-lab__panel speed-lab__frequency'>
                    <div className='speed-lab__panel-title'><div><h2>Live Digits</h2><p>Rolling window · last 1,000 ticks</p></div><span>{ticks.length}/1,000</span></div>
                    <div className='speed-lab__digit-list'>
                        {counts.map((count, digit) => <div className='speed-lab__digit' key={digit}><b>{digit}</b><div className='speed-lab__bar'><i style={{ width: `${percentages[digit]}%` }} /></div><strong>{percentages[digit].toFixed(1)}%</strong><small>{count}</small></div>)}
                    </div>
                    <div className='speed-lab__last-digits'><span>Latest digits</span><div>{ticks.slice(-20).map((item, index) => <b key={`${item.epoch}-${index}`}>{item.digit}</b>)}</div></div>
                    <p className='speed-lab__footnote'>Frequency describes the observed sample; it does not predict the next tick or guarantee an edge.</p>
                </section>
                <section className='speed-lab__panel speed-lab__setup'>
                    <div className='speed-lab__panel-title'><div><h2>Trade Setup</h2><p>Configure a one-tick contract</p></div><span className='speed-lab__mode'>Single Fast</span></div>
                    <label>Market<select value={market} onChange={event => setMarket(event.target.value)}>{MARKETS.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
                    <label>Contract Type<select value={contractType} onChange={event => setContractType(event.target.value)}><option value='DIGITEVEN'>Digit Even</option><option value='DIGITODD'>Digit Odd</option></select></label>
                    <div className='speed-lab__field-grid'>
                        <label>Stake (USD)<input type='number' min='0.35' step='0.01' value={stake} onChange={event => setStake(event.target.value)} /></label>
                        <label>Duration<input type='number' min='1' max='10' step='1' value={duration} onChange={event => setDuration(event.target.value)} /></label>
                        <label>Maximum stake<input type='number' min='0.35' step='0.01' value={maxStake} onChange={event => setMaxStake(event.target.value)} /></label>
                        <label>Martingale multiplier<input type='number' min='1' max='2' step='0.01' value={multiplier} onChange={event => setMultiplier(event.target.value)} disabled={!martingale} /></label>
                    </div>
                    <label className='speed-lab__toggle'><input type='checkbox' checked={tradeEveryTick} onChange={event => setTradeEveryTick(event.target.checked)} /><span><b>Trade Every Tick</b><small>Queue the next trade after the previous contract settles.</small></span></label>
                    <label className='speed-lab__toggle'><input type='checkbox' checked={martingale} onChange={event => setMartingale(event.target.checked)} /><span><b>Enable Martingale on loss</b><small>Increase next stake by the multiplier, capped at maximum stake.</small></span></label>
                    <div className='speed-lab__current-stake'>Next stake <strong>{currentStake.toFixed(2)} {account?.currency || 'USD'}</strong></div>
                    {errorMessage && <p className='speed-lab__error' role='alert'>{errorMessage}</p>}
                    <div className='speed-lab__actions'>
                        <button type='button' onClick={startTrading} disabled={running || !tickApiRef.current}>Start Trading</button>
                        <button type='button' className='speed-lab__stop' onClick={stopTrading} disabled={!running}>Stop</button>
                    </div>
                    <p className='speed-lab__status' role='status'>{tradeStatus}</p>
                    {!isDemo && <p className='speed-lab__warning'>Connect a demo account to enable execution. Real-account trading is disabled in this initial Speed Lab release.</p>}
                </section>
            </div>
            <section className='speed-lab__panel speed-lab__history'>
                <div className='speed-lab__panel-title'><div><h2>Trade History</h2><p>Purchases and actual contract settlements</p></div><span>{trades.length} entries</span></div>
                {trades.length === 0 ? <p className='speed-lab__empty'>No contracts yet. Start in demo mode to record real Deriv purchases and settlements here.</p> :
                    <div className='speed-lab__table-wrap'><table><thead><tr><th>Contract ID</th><th>Entry digit</th><th>Stake</th><th>Status</th><th>Profit/Loss</th></tr></thead><tbody>{trades.map(item => <tr key={item.id}><td>{item.contractId}</td><td>{item.digit}</td><td>{item.stake.toFixed(2)}</td><td>{item.status}</td><td>{item.profit === undefined ? '—' : item.profit.toFixed(2)}</td></tr>)}</tbody></table></div>}
            </section>
        </main>
    );
};

export default SpeedLab;
