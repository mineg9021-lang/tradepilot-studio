import React from 'react';
import { observer } from 'mobx-react-lite';
import { useStore } from '@/hooks/useStore';
import { api_base } from '@/external/bot-skeleton/services/api/api-base';
import { analyzeMarketTicks, digitFromQuote, type MarketDigitTick, type MarketStrategy } from '@/features/digit-intelligence/market-intelligence';
import './digit-intelligence-dashboard.scss';

type Props = { onBack: () => void };
const MARKETS = [
  ['R_10','Volatility 10 Index'],['R_25','Volatility 25 Index'],['R_50','Volatility 50 Index'],
  ['R_75','Volatility 75 Index'],['R_100','Volatility 100 Index'],['1HZ10V','Volatility 10 (1s) Index'],
  ['1HZ15V','Volatility 15 (1s) Index'],['1HZ25V','Volatility 25 (1s) Index'],['1HZ30V','Volatility 30 (1s) Index'],
  ['1HZ50V','Volatility 50 (1s) Index'],['1HZ75V','Volatility 75 (1s) Index'],['1HZ90V','Volatility 90 (1s) Index'],
  ['1HZ100V','Volatility 100 (1s) Index'],
] as const;
const STRATEGIES: { value: MarketStrategy; label: string; group: string }[] = [
  {value:'DIGITEVEN',label:'Even',group:'Parity'},{value:'DIGITODD',label:'Odd',group:'Parity'},
  {value:'CALL',label:'Rise',group:'Direction'},{value:'PUT',label:'Fall',group:'Direction'},
  {value:'CALL',label:'Only Up',group:'Direction'},{value:'PUT',label:'Only Down',group:'Direction'},
  {value:'DIGITOVER',label:'Over',group:'Digit barrier'},{value:'DIGITUNDER',label:'Under',group:'Digit barrier'},
  {value:'DIGITMATCH',label:'Matches',group:'Exact digit'},{value:'DIGITDIFF',label:'Differs',group:'Exact digit'},
];
type Candle = {epoch:number;open:number;high:number;low:number;close:number};
const Brain = () => <div className='tp-intel-brain' aria-hidden='true'><span className='tp-intel-brain__ring'/><span className='tp-intel-brain__ring tp-intel-brain__ring--two'/><b>🧠</b></div>;

const DigitIntelligenceDashboard = observer(({onBack}:Props) => {
  const {client}=useStore();
  const [symbol,setSymbol]=React.useState<string>('R_100');
  const [strategyLabel,setStrategyLabel]=React.useState('Over');
  const strategy:MarketStrategy=STRATEGIES.find(item=>item.label===strategyLabel)?.value||'DIGITOVER';
  const [barrier,setBarrier]=React.useState(4);
  const [targetDigit,setTargetDigit]=React.useState(5);
  const [running,setRunning]=React.useState(false);
  const [scanning,setScanning]=React.useState(false);
  const [status,setStatus]=React.useState('Connect Deriv and start a bounded market-data scan.');
  const [ticks,setTicks]=React.useState<MarketDigitTick[]>([]);
  const [candles,setCandles]=React.useState<Candle[]>([]);
  const [error,setError]=React.useState('');
  const [logs,setLogs]=React.useState<string[]>([]);
  const subscriptionRef=React.useRef<string|null>(null);
  const messageRef=React.useRef<any>(null);
  const apiRef=React.useRef<any>(null);
  const runIdRef=React.useRef(0);
  const addLog=React.useCallback((line:string)=>setLogs(p=>[line,...p].slice(0,7)),[]);
  const stop=React.useCallback(()=>{
    runIdRef.current+=1;
    setRunning(false);setScanning(false);
    const api=apiRef.current;
    if(subscriptionRef.current&&api?.send) void api.send({forget:subscriptionRef.current}).catch(()=>undefined);
    subscriptionRef.current=null;
    messageRef.current?.unsubscribe?.();messageRef.current=null;
    setStatus('Analysis stopped. Last received market sample is retained for review.');
    addLog('[STOP] Live market subscription closed.');
  },[addLog]);
  React.useEffect(()=>()=>{runIdRef.current+=1;const api=apiRef.current;if(subscriptionRef.current&&api?.send)void api.send({forget:subscriptionRef.current}).catch(()=>undefined);messageRef.current?.unsubscribe?.();},[]);
  const start=async()=>{
    if(running)return;
    const api:any=(api_base as any)?.api;
    if(!client?.is_logged_in||!api||api.connection?.readyState!==1){setError('Connect and authorize your Deriv account before starting live analysis.');setStatus('Deriv connection unavailable.');return;}
    const runId=++runIdRef.current;
    setError('');setLogs([]);setTicks([]);setCandles([]);setScanning(true);setRunning(true);
    setStatus('Fetching a fixed 1,000-tick sample and recent OHLC candles…');
    addLog('[INFO] Connecting selected market stream…');
    apiRef.current=api;
    try{
      const history=await api.send({ticks_history:symbol,end:'latest',count:1000,style:'ticks'});
      if(runId!==runIdRef.current)return;
      if(history?.error)throw new Error(history.error.message||'Deriv tick history request failed.');
      const pip=Number(api_base.pip_sizes?.[symbol]??2);
      const prices:number[]=history?.history?.prices||[], times:number[]=history?.history?.times||[];
      const initial:MarketDigitTick[]=[]; prices.forEach((raw:number,i:number)=>{const quote=Number(raw),digit=digitFromQuote(quote,pip);if(Number.isFinite(quote)&&digit!==null)initial.push({quote,epoch:Number(times[i])||Math.floor(Date.now()/1000),digit});});
      if(initial.length<100)throw new Error(`Only ${initial.length} valid ticks received; at least 100 are required for a meaningful descriptive sample.`);
      setTicks(initial);
      addLog('[SUCCESS] Historical tick sample validated.');
      setStatus('Loading Deriv OHLC candles and starting live tick updates…');
      const candleResponse=await api.send({ticks_history:symbol,end:'latest',count:60,style:'candles',granularity:60});
      if(runId!==runIdRef.current)return;
      if(candleResponse?.error)throw new Error(candleResponse.error.message||'Deriv candle history request failed.');
      setCandles((candleResponse?.candles||[]).map((c:any)=>({epoch:Number(c.epoch),open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)})));
      addLog('[SUCCESS] Real Deriv OHLC candles loaded.');
      const subscription=await api.send({ticks:symbol,subscribe:1});
      if(runId!==runIdRef.current){if(subscription?.subscription?.id)void api.send({forget:subscription.subscription.id}).catch(()=>undefined);return;}
      if(subscription?.error)throw new Error(subscription.error.message||'Deriv live subscription failed.');
      subscriptionRef.current=subscription?.subscription?.id||null;
      const onMessage=(message:any)=>{
        let data=message?.data??message;
        if(typeof data==='string'){try{data=JSON.parse(data);}catch{return;}}
        const tick=data?.tick;
        if(data?.msg_type!=='tick'||tick?.symbol!==symbol)return;
        const quote=Number(tick.quote),digit=digitFromQuote(quote,pip);
        if(!Number.isFinite(quote)||digit===null)return;
        const epoch=Number(tick.epoch)||Math.floor(Date.now()/1000);
        setTicks(prev=>[...prev.slice(-999),{quote,epoch,digit}]);
        setCandles(prev=>{
          const next=prev.slice(),bucket=Math.floor(epoch/60)*60,last=next[next.length-1];
          if(last&&last.epoch===bucket)next[next.length-1]={...last,high:Math.max(last.high,quote),low:Math.min(last.low,quote),close:quote};
          else next.push({epoch:bucket,open:quote,high:quote,low:quote,close:quote});
          return next.slice(-60);
        });
      };
      messageRef.current=api.onMessage?.()?.subscribe?.(onMessage);
      setScanning(false);setStatus('Live Deriv data connected. Digit and strategy metrics update on every valid tick.');
      addLog('[SUCCESS] Live Deriv tick stream established.');
      addLog('[INFO] Digit, repetition, momentum and contract-condition engines active.');
    }catch(e:any){
      if(runId!==runIdRef.current)return;
      setError(e?.message||'Market analysis failed.');setStatus('Analysis could not complete. No prediction has been generated.');
      setScanning(false);setRunning(false);addLog('[ERROR] '+(e?.message||'Market data request failed.'));
      messageRef.current?.unsubscribe?.();messageRef.current=null;
      if(subscriptionRef.current)void api.send({forget:subscriptionRef.current}).catch(()=>undefined);
      subscriptionRef.current=null;
    }
  };
  const result=React.useMemo(()=>analyzeMarketTicks(ticks,strategy,barrier,targetDigit),[ticks,strategy,barrier,targetDigit]);
  const ranked=result.digits.slice().sort((a,b)=>b.count-a.count||a.digit-b.digit);
  const latest=ticks.slice(-16).reverse();
  const maxPrice=candles.length?Math.max(...candles.map(c=>c.high)):1;
  const minPrice=candles.length?Math.min(...candles.map(c=>c.low)):0;
  const spread=Math.max(maxPrice-minPrice,0.000001);
  const chart=candles.slice(-42);
  const strategyName=strategyLabel;
  const lastCandle=candles[candles.length-1];
  const candlePattern=lastCandle?(()=>{const range=Math.max(lastCandle.high-lastCandle.low,1e-12),body=Math.abs(lastCandle.close-lastCandle.open),upper=lastCandle.high-Math.max(lastCandle.open,lastCandle.close),lower=Math.min(lastCandle.open,lastCandle.close)-lastCandle.low;return body/range<.1?'DOJI':lastCandle.close>lastCandle.open&&lower>body*2?'BULLISH PIN BAR':lastCandle.close<lastCandle.open&&upper>body*2?'BEARISH PIN BAR':lastCandle.close>lastCandle.open?'BULLISH CANDLE':'BEARISH CANDLE';})():'WAITING FOR OHLC';
  const currentMarket=MARKETS.find(m=>m[0]===symbol)?.[1]||symbol;
  return <main className='tp-intel'>
    <header className='tp-intel__header'><button onClick={onBack} className='tp-intel__back'>← Back to strategies</button><div className='tp-intel__brand'><span>💎</span><div><b>DIGIT INTELLIGENCE</b><small>DERIV MARKET BRAINPOWER</small></div></div><span className={'tp-intel__connection '+(running?'is-live':'')}>{running?'● DERIV LIVE':'○ DERIV READY'}</span></header>
    <section className='tp-intel__markets'><div className='tp-intel__eyebrow'>13 DERIV VOLATILITY INDICES</div><div className='tp-intel__market-grid'>{MARKETS.map(([code,name])=><button key={code} disabled={running} className={symbol===code?'is-selected':''} onClick={()=>setSymbol(code)} title={name}>{code}</button>)}</div></section>
    <section className='tp-intel__hero'>
      <div className='tp-intel__controls'><span className='tp-intel__eyebrow'>MARKET SCANNER</span><h1>AI Market Intelligence</h1><p>Live Deriv ticks, digit distribution, contract-condition statistics and market behaviour.</p><div className='tp-intel__actions'><button className='is-start' onClick={()=>void start()} disabled={running}>▶ START ANALYSIS</button><button className='is-stop' onClick={stop} disabled={!running}>■ STOP</button></div><small className='tp-intel__status'>{status}</small>{error&&<p className='tp-intel__error' role='alert'>{error}</p>}</div>
      <div className='tp-intel__brain-area'><Brain/><div className='tp-intel__brain-copy'><b>{scanning?'AI BRAIN PROCESSING':'INTELLIGENCE CORE'}</b><span>{scanning?'Fetching · validating · calculating':running?'Live market analysis active':'Awaiting your analysis command'}</span></div><div className='tp-intel__terminal'>{(logs.length?logs:['[SYSTEM] Awaiting Deriv market request…']).map((line,i)=><span key={i}>{line}</span>)}</div></div>
      <div className='tp-intel__candidate'><span className='tp-intel__eyebrow'>TOP OBSERVED DIGIT</span><strong>{result.candidateDigit===null?'—':result.candidateDigit}</strong><b>{result.candidateDigit===null?'NO SAMPLE':`${(result.digits.find(d=>d.digit===result.candidateDigit)?.percentage||0).toFixed(1)}% OBSERVED SHARE`}</b><small>Not a calibrated next-tick probability</small><em>RECOMMENDATION: VALIDATION REQUIRED</em></div>
    </section>
    {scanning&&<div className='tp-intel__scan-modal'><div><Brain/><h2>SCANNING DERIV MARKET</h2><p>Loading actual ticks and candlestick data</p><span>● ● ●</span><div>{logs.slice(0,5).map(line=><small key={line}>{line}</small>)}</div></div></div>}
    <section className='tp-intel__digit-panel'><div className='tp-intel__section-title'><div><span className='tp-intel__eyebrow'>LIVE DIGIT INTELLIGENCE</span><h2>Latest digits · 0–9</h2><p>Rolling 100-tick observed share · movement compares two complete 100-tick windows</p></div><small>{currentMarket} · {result.sampleSize.toLocaleString()} ticks</small></div><div className='tp-intel__digit-balls'>{result.digits.map(metric=><div className='tp-intel__digit-item' key={metric.digit}><span className={'tp-intel__ball '+(metric.digit===result.candidateDigit&&result.sampleSize?'is-top':'')}>{metric.digit}</span><b>{result.sampleSize?metric.percentage.toFixed(1)+'%':'—'}</b><small className={metric.change>=0?'is-up':'is-down'}>{result.sampleSize>=200?(metric.change>=0?'▲ +':'▼ ')+Math.abs(metric.change).toFixed(1)+'pp':'—'}</small></div>)}</div><div className='tp-intel__latest'><b>LATEST TICK DIGITS</b>{latest.length?latest.map((t,i)=><span key={t.epoch+'-'+i}>{t.digit}</span>):<small>Waiting for real Deriv ticks…</small>}</div></section>
    <section className='tp-intel__strategy-panel'><div className='tp-intel__section-title'><div><span className='tp-intel__eyebrow'>UNIFIED CONTRACT ANALYSIS</span><h2>Choose a Deriv strategy</h2></div><small>One market feed · switch contract condition</small></div><div className='tp-intel__strategies'>{STRATEGIES.map((item,i)=><button key={item.label} className={strategyLabel===item.label?'is-active':''} onClick={()=>setStrategyLabel(item.label)}>{item.label}</button>)}</div>{(strategy==='DIGITOVER'||strategy==='DIGITUNDER')&&<label className='tp-intel__target'>Barrier digit <select value={barrier} onChange={e=>setBarrier(Number(e.target.value))}>{Array.from({length:9},(_,i)=><option key={i} value={i}>{i}</option>)}</select></label>}{(strategy==='DIGITMATCH'||strategy==='DIGITDIFF')&&<label className='tp-intel__target'>Target digit <select value={targetDigit} onChange={e=>setTargetDigit(Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i} value={i}>{i}</option>)}</select></label>}<div className='tp-intel__strategy-result'><div><small>SELECTED CONTRACT CONDITION</small><b>{strategyName}{strategy==='DIGITOVER'?' '+barrier:strategy==='DIGITUNDER'?' '+barrier:strategy==='DIGITMATCH'||strategy==='DIGITDIFF'?' '+targetDigit:''}</b></div><div><small>HISTORICAL HIT SHARE</small><b>{result.strategyHitRate===null?'—':result.strategyHitRate.toFixed(1)+'%'}</b></div><div><small>OBSERVATIONS</small><b>{result.strategyObservations.toLocaleString()}</b></div><div><small>TRADE RECOMMENDATION</small><b className='is-caution'>NOT VALIDATED</b></div></div></section>
    <section className='tp-intel__lower'><article className='tp-intel__chart'><div className='tp-intel__section-title'><div><span className='tp-intel__eyebrow'>REAL DERIV OHLC</span><h2>Live candlestick market chart</h2></div><span className={running?'is-live':''}>{running?'● LIVE':'○ WAITING'}</span></div><div className='tp-intel__candles'><svg viewBox='0 0 900 240' role='img' aria-label={`${symbol} Deriv one-minute candlestick chart`}>{[45,95,145,195].map(y=><line key={y} x1='0' x2='900' y1={y} y2={y} className='grid'/>)}{chart.map((c,i)=>{const x=10+i*880/Math.max(chart.length,1),y=(v:number)=>220-(v-minPrice)/spread*190,up=c.close>=c.open;return <g key={c.epoch}><line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} className={up?'up':'down'}/><rect x={x-4} y={Math.min(y(c.open),y(c.close))} width='8' height={Math.max(2,Math.abs(y(c.open)-y(c.close)))} className={up?'up':'down'}/></g>})}</svg>{!chart.length&&<span>Start analysis to load real Deriv candles.</span>}</div></article><article className='tp-intel__metrics'><span className='tp-intel__eyebrow'>MARKET MATHEMATICS</span><h2>Live condition metrics</h2><div><span>Momentum</span><b>{result.momentum}</b></div><div><span>Tick volatility (σ)</span><b>{result.volatility.toFixed(5)}</b></div><div><span>Mean absolute move</span><b>{result.meanAbsoluteMove.toFixed(5)}</b></div><div><span>Repeated adjacent digits</span><b>{result.repeatedPairs}</b></div><div><span>Longest digit run</span><b>{result.longestRun}</b></div><div><span>Unique digits observed</span><b>{result.uniqueDigits}/10</b></div><div><span>Latest candle pattern</span><b>{candlePattern}</b></div><div><span>Digit transitions processed</span><b>{result.transitionCount.toLocaleString()}</b></div></article></section>
    <section className='tp-intel__engines'><span className='tp-intel__eyebrow'>BACKGROUND PROCESSING LAYERS</span><div>{['Deriv tick acquisition','Data integrity & processor','Digit recognition 0–9','Rolling frequency & distribution','Repetition & sequence analysis','Transition mathematics','Volatility & momentum engine','Candlestick structure engine','Contract-condition evaluator','Candidate ranking & audit'].map((name,i)=><span key={name}><i>{result.sampleSize?'✓':'○'}</i>{name}</span>)}</div><p>All displayed metrics are calculated from the selected market’s received Deriv data. Historical hit share is descriptive and is not a forecast of the next contract outcome.</p></section>
  </main>;
});
export default DigitIntelligenceDashboard;
