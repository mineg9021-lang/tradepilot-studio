import React from 'react';
import { observer } from 'mobx-react-lite';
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
  {value:'DIGITEVEN',label:'Even',group:'Even / Odd'},
  {value:'DIGITODD',label:'Odd',group:'Even / Odd'},
  {value:'DIGITOVER',label:'Over',group:'Over / Under'},
  {value:'DIGITUNDER',label:'Under',group:'Over / Under'},
];
type Candle = {epoch:number;open:number;high:number;low:number;close:number};
function detectCandlePattern(candles:Candle[]):string {
  if(candles.length<2)return 'Collecting candle history';
  const current=candles[candles.length-1],previous=candles[candles.length-2];
  const range=Math.max(current.high-current.low,1e-12),body=Math.abs(current.close-current.open);
  const upper=current.high-Math.max(current.open,current.close),lower=Math.min(current.open,current.close)-current.low;
  const previousBear=previous.close<previous.open,previousBull=previous.close>previous.open;
  const bull=current.close>current.open,bear=current.close<current.open;
  if(previousBear&&bull&&current.open<=previous.close&&current.close>=previous.open)return 'Bullish engulfing';
  if(previousBull&&bear&&current.open>=previous.close&&current.close<=previous.open)return 'Bearish engulfing';
  if(body/range<=.1)return 'Doji · indecision';
  if(lower>=body*2&&upper<=Math.max(body,range*.08)&&body/range<=.35)return 'Hammer · bullish watch';
  if(upper>=body*2&&lower<=Math.max(body,range*.08)&&body/range<=.35)return 'Shooting star · bearish watch';
  return bull?'Bullish candle':bear?'Bearish candle':'Flat candle';
}
const Brain = () => <div className='tp-intel-brain' aria-hidden='true'><span className='tp-intel-brain__ring'/><span className='tp-intel-brain__ring tp-intel-brain__ring--two'/><b>🧠</b></div>;

const DigitIntelligenceDashboard = observer(({onBack}:Props) => {
  const [symbol,setSymbol]=React.useState<string>('R_100');
  const [strategyLabel,setStrategyLabel]=React.useState('Over');
  const strategy:MarketStrategy=STRATEGIES.find(item=>item.label===strategyLabel)?.value||'DIGITOVER';
  const [barrier]=React.useState(4);
  const [rangeEnd]=React.useState(7);
  const [targetDigit,setTargetDigit]=React.useState(5);
  const [marketPrices,setMarketPrices]=React.useState<Record<string,number>>({});
  const [scanSeconds,setScanSeconds]=React.useState(20);
  const [candleGranularity,setCandleGranularity]=React.useState(60);
  const [candleLimit,setCandleLimit]=React.useState(60);
  const [running,setRunning]=React.useState(false);
  const [scanning,setScanning]=React.useState(false);
  const [status,setStatus]=React.useState('Waiting for you to press Start Analysis. No market scan runs automatically.');
  const [ticks,setTicks]=React.useState<MarketDigitTick[]>([]);
  const [candles,setCandles]=React.useState<Candle[]>([]);
  const [error,setError]=React.useState('');
  const [logs,setLogs]=React.useState<string[]>([]);
  const subscriptionRef=React.useRef<string|null>(null);
  const subscriptionIdsRef=React.useRef<string[]>([]);
  const messageRef=React.useRef<any>(null);
  const apiRef=React.useRef<any>(null);
  const runIdRef=React.useRef(0);
  const addLog=React.useCallback((line:string)=>setLogs(p=>[line,...p].slice(0,7)),[]);
  const stop=React.useCallback(()=>{
    runIdRef.current+=1;
    setRunning(false);setScanning(false);
    const api=apiRef.current;
    const ids=[...subscriptionIdsRef.current,...(subscriptionRef.current?[subscriptionRef.current]:[])];
    if(api?.send)ids.forEach(id=>void api.send({forget:id}).catch(()=>undefined));
    subscriptionIdsRef.current=[];subscriptionRef.current=null;
    messageRef.current?.unsubscribe?.();messageRef.current=null;
    setStatus('Analysis stopped. Last received market sample is retained for review.');
    addLog('[STOP] Live market subscription closed.');
  },[addLog]);
  React.useEffect(()=>()=>{runIdRef.current+=1;const api=apiRef.current;subscriptionIdsRef.current.forEach(id=>void api.send({forget:id}).catch(()=>undefined));messageRef.current?.unsubscribe?.();},[]);
  const start=async()=>{
    if(running)return;
    const api:any=(api_base as any)?.api;
    if(!api||api.connection?.readyState!==1){setError('Public Deriv market-data connection is not ready. Please retry in a moment.');setStatus('Waiting for the Deriv market-data socket…');return;}
    const runId=++runIdRef.current;
    setError('');setLogs([]);setTicks([]);setCandles([]);setScanning(true);setScanSeconds(20);setRunning(true);
    setStatus('Fetching a fixed 1,000-tick sample and Deriv OHLC candles from public market data…');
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
      setTicks(initial);setMarketPrices(prev=>({...prev,[symbol]:initial[initial.length-1].quote}));
      addLog('[SUCCESS] Historical tick sample validated.');
      setStatus('Loading Deriv OHLC candles and starting live tick updates…');
      const candleResponse=await api.send({ticks_history:symbol,end:'latest',count:candleLimit,style:'candles',granularity:candleGranularity});
      if(runId!==runIdRef.current)return;
      if(candleResponse?.error)throw new Error(candleResponse.error.message||'Deriv candle history request failed.');
      setCandles((candleResponse?.candles||[]).map((c:any)=>({epoch:Number(c.epoch),open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)})).slice(-candleLimit));
      addLog('[SUCCESS] Real Deriv OHLC candles loaded.');
      const onMessage=(message:any)=>{
        let data=message?.data??message;
        if(typeof data==='string'){try{data=JSON.parse(data);}catch{return;}}
        const tick=data?.tick;
        if(data?.msg_type!=='tick'||!MARKETS.some(m=>m[0]===tick?.symbol))return;
        const quote=Number(tick.quote),tickSymbol=String(tick.symbol),tickPip=Number(api_base.pip_sizes?.[tickSymbol]??2),digit=digitFromQuote(quote,tickPip);
        if(Number.isFinite(quote))setMarketPrices(prev=>({...prev,[tickSymbol]:quote}));
        if(tickSymbol!==symbol)return;
        if(!Number.isFinite(quote)||digit===null)return;
        const epoch=Number(tick.epoch)||Math.floor(Date.now()/1000);
        setTicks(prev=>[...prev.slice(-999),{quote,epoch,digit}]);
        setCandles(prev=>{
          const next=prev.slice(),bucket=Math.floor(epoch/candleGranularity)*candleGranularity,last=next[next.length-1];
          if(last&&last.epoch===bucket)next[next.length-1]={...last,high:Math.max(last.high,quote),low:Math.min(last.low,quote),close:quote};
          else next.push({epoch:bucket,open:quote,high:quote,low:quote,close:quote});
          return next.slice(-candleLimit);
        });
      };
      messageRef.current=api.onMessage?.()?.subscribe?.(onMessage);
      const subscriptionResults=await Promise.allSettled(MARKETS.map(async([market])=>({market,response:await api.send({ticks:market,subscribe:1})})));
      if(runId!==runIdRef.current){subscriptionResults.forEach((item:any)=>{const id=item.status==='fulfilled'?item.value.response?.subscription?.id:null;if(id)void api.send({forget:id}).catch(()=>undefined);});return;}
      const successful=subscriptionResults.filter((item:any)=>item.status==='fulfilled'&&!item.value.response?.error);
      const failed=subscriptionResults.filter((item:any)=>item.status==='rejected'||item.value?.response?.error);
      subscriptionIdsRef.current=successful.map((item:any)=>item.value.response?.subscription?.id).filter(Boolean);
      successful.forEach((item:any)=>{const tick=item.value.response?.tick;const quote=Number(tick?.quote);const market=String(tick?.symbol||item.value.market);if(Number.isFinite(quote))setMarketPrices(prev=>({...prev,[market]:quote}));});
      if(!successful.length)throw new Error(failed.map((item:any)=>item.status==='rejected'?String(item.reason?.message||item.reason):String(item.value?.response?.error?.message||'Subscription rejected')).join('; ')||'Deriv live subscriptions failed.');
      setStatus(`Live public Deriv market data connected: ${successful.length} of ${MARKETS.length} indices. ${failed.length?`${failed.length} stream(s) unavailable.`:''}`);
      addLog(`[SUCCESS] Live tick streams established for ${successful.length}/${MARKETS.length} indices.`);
      if(failed.length)addLog(`[WARN] ${failed.length} market stream(s) could not subscribe; available streams remain active.`);
      addLog('[INFO] Digit, repetition, momentum and contract-condition engines active.');
    }catch(e:any){
      if(runId!==runIdRef.current)return;
      setError(e?.message||'Market analysis failed.');setStatus('Analysis could not complete. No prediction has been generated.');
      setScanning(false);setRunning(false);addLog('[ERROR] '+(e?.message||'Market data request failed.'));
      messageRef.current?.unsubscribe?.();messageRef.current=null;
      subscriptionIdsRef.current.forEach(id=>void api.send({forget:id}).catch(()=>undefined));subscriptionIdsRef.current=[];subscriptionRef.current=null;
    }
  };
  const result=React.useMemo(()=>analyzeMarketTicks(ticks,strategy,barrier,targetDigit,rangeEnd),[ticks,strategy,barrier,targetDigit,rangeEnd]);
  const prediction=React.useMemo(()=>{if(ticks.length<200)return null;const last=ticks[ticks.length-1].digit,previous=ticks[ticks.length-2].digit;const patternCounts=Array<number>(10).fill(0);for(let i=2;i<ticks.length;i++){if(ticks[i-2].digit===previous&&ticks[i-1].digit===last)patternCounts[ticks[i].digit]++;}let counts=patternCounts,support=counts.reduce((sum,n)=>sum+n,0),method='two-digit sequence';if(support<3){counts=result.transitionMatrix[last]||Array<number>(10).fill(0);support=counts.reduce((sum,n)=>sum+n,0);method='last-digit transition';}if(support<5)return null;const ranked=Array.from({length:10},(_,digit)=>({digit,transitions:counts[digit]||0,recent:result.digits[digit]?.percentage||0})).map(item=>({...item,transitionShare:item.transitions/support,score:.8*(item.transitions/support)+.2*(item.recent/100)})).sort((a,b)=>b.score-a.score||a.digit-b.digit);const best=ranked[0];return {digit:best.digit,support,transitionShare:best.transitionShare*100,score:best.score*100,fromDigit:last,method};},[ticks,result.transitionMatrix,result.digits]);
  const validatedCandidate=prediction!==null;
  const rankedDigits=React.useMemo(()=>{const ordered=[...result.digits].sort((a,b)=>b.count-a.count||a.digit-b.digit);return {most:ordered[0]?.digit??null,least:ordered[ordered.length-1]?.digit??null};},[result.digits]);
  const candlePattern=React.useMemo(()=>detectCandlePattern(candles),[candles]);
  const latest=ticks.slice(-16).reverse();
  const maxPrice=candles.length?Math.max(...candles.map(c=>c.high)):1;
  const minPrice=candles.length?Math.min(...candles.map(c=>c.low)):0;
  const spread=Math.max(maxPrice-minPrice,0.000001);
  const chart=candles.slice(-candleLimit);
  const strategyName=strategyLabel;
  const currentMarket=MARKETS.find(m=>m[0]===symbol)?.[1]||symbol;
  React.useEffect(()=>{if(!scanning)return;const timer=window.setInterval(()=>setScanSeconds(value=>Math.max(0,value-1)),1000);return()=>window.clearInterval(timer);},[scanning]);
  React.useEffect(()=>{if(!running)return;const api=apiRef.current;if(!api?.send)return;let cancelled=false;void api.send({ticks_history:symbol,end:'latest',count:candleLimit,style:'candles',granularity:candleGranularity}).then((response:any)=>{if(cancelled||response?.error)return;setCandles((response?.candles||[]).map((c:any)=>({epoch:Number(c.epoch),open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)})).slice(-candleLimit));}).catch(()=>undefined);return()=>{cancelled=true;};},[running,symbol,candleGranularity,candleLimit]);
  React.useEffect(()=>{if(!scanning)return;if(validatedCandidate){setScanning(false);setStatus('A transition-based digit outlook is ready. Review the historical pattern evidence; it is not a guaranteed next tick.');addLog('[SUCCESS] Transition-based digit outlook generated from live observations.');}else if(scanSeconds===0){setScanning(false);setStatus('20-second scan complete. Live observations are retained; more ticks will improve the ranking.');addLog('[INFO] Bounded scan complete; no endless scanning.');}},[scanning,validatedCandidate,scanSeconds,addLog]);
  return <main className='tp-intel'>
    <header className='tp-intel__header'><button onClick={onBack} className='tp-intel__back'>← Back to strategies</button><div className='tp-intel__brand'><span>💎</span><div><b>DIGIT INTELLIGENCE</b><small>DERIV MARKET BRAINPOWER</small></div></div><span className={'tp-intel__connection '+(running?'is-live':'')}>{running?'● PUBLIC MARKET FEED LIVE':'○ MARKET FEED WAITING'}</span></header>
    <section className='tp-intel__markets'><div className='tp-intel__eyebrow'>13 DERIV VOLATILITY INDICES</div><div className='tp-intel__market-grid'>{MARKETS.map(([code,name])=><button key={code} className={symbol===code?'is-selected':''} onClick={()=>{if(code!==symbol){stop();setSymbol(code);}}} title={name}><b>{code}</b><small>{marketPrices[code]===undefined?'—':marketPrices[code].toFixed(Number(api_base.pip_sizes?.[code]??2)<1?Math.max(0,Math.round(-Math.log10(Number(api_base.pip_sizes?.[code]??.01)))):2)}</small></button>)}</div></section>
    <section className='tp-intel__hero'>
      <div className='tp-intel__controls'><span className='tp-intel__eyebrow'>MARKET SCANNER</span><h1>AI Market Intelligence</h1><p>Public Deriv market ticks, live prices, digit distribution and descriptive market behaviour. No account authorization or trade execution.</p><div className='tp-intel__actions'><button className='is-start' onClick={()=>void start()} disabled={running}>▶ START ANALYSIS</button><button className='is-stop' onClick={stop} disabled={!running}>■ STOP</button></div><small className='tp-intel__status'>{status}</small>{error&&<p className='tp-intel__error' role='alert'>{error}</p>}</div>
      <div className='tp-intel__brain-area'><Brain/><div className='tp-intel__brain-copy'><b>{scanning?'AI BRAIN PROCESSING':'INTELLIGENCE CORE'}</b><span>{scanning?`Validating market · ${scanSeconds}s remaining`:running?'Live Deriv feed connected · bounded scan complete':'Press Start to connect to public Deriv market data'}</span></div><div className='tp-intel__terminal'>{(logs.length?logs:['[SYSTEM] Awaiting Deriv market request…']).map((line,i)=><span key={i}>{line}</span>)}</div></div>
      <div className='tp-intel__candidate'><span className='tp-intel__eyebrow'>AI FORECAST · NEXT DIGIT</span><strong>{prediction?prediction.digit:'—'}</strong><b>{prediction?'PREDICTED NEXT DIGIT':'BUILDING FORECAST'}</b><small>{prediction?`Forecast after observed digit ${prediction.fromDigit} · ${prediction.method} · ${prediction.transitionShare.toFixed(1)}% historical share · ${prediction.support} matching transitions`:'No forecast yet. Collect at least 200 live ticks and sufficient repeat-pattern evidence. The latest live digit is never used as a fallback prediction.'}</small><em>{prediction?'MODEL OUTPUT · NOT THE LIVE TICK · NOT GUARANTEED':'WAITING FOR PATTERN EVIDENCE'}</em></div>
    </section>
    {scanning&&<div className='tp-intel__scan-modal'><div><Brain/><h2>SCANNING DERIV MARKET</h2><p>Live data · digit recognition · pattern validation · {scanSeconds}s maximum</p><span>● ● ●</span><div>{logs.slice(0,5).map(line=><small key={line}>{line}</small>)}</div></div></div>}
    <section className='tp-intel__digit-panel'><div className='tp-intel__section-title'><div><span className='tp-intel__eyebrow'>LIVE DIGIT INTELLIGENCE</span><h2>Latest digits · 0–9</h2><p>Rolling 100-tick frequency · ▲/▼ shows change versus the previous 100 ticks</p></div><small>{currentMarket} · {result.sampleSize.toLocaleString()} ticks</small></div><div className='tp-intel__digit-balls'>{result.digits.map(metric=><button type='button' title={`Select digit ${metric.digit} for the analysis target`} onClick={()=>setTargetDigit(metric.digit)} className='tp-intel__digit-item' key={metric.digit}><span className={'tp-intel__ball '+(metric.digit===rankedDigits.most&&result.sampleSize?'is-most':'')+(metric.digit===rankedDigits.least&&result.sampleSize?' is-least':'')+(prediction&&metric.digit===prediction.digit?' is-predicted':'')}>{metric.digit}</span><b>{result.sampleSize?metric.percentage.toFixed(1)+'%':'—'}</b><small className={metric.change>=0?'is-up':'is-down'}>{result.sampleSize>=200?(metric.change>=0?'▲ +':'▼ ')+Math.abs(metric.change).toFixed(1)+'pp':'—'}</small></button>)}</div><div className='tp-intel__latest'><b>LATEST TICK DIGITS</b><small className='tp-intel__cursor-readout'>⌖ CURSOR TARGET: {targetDigit}</small>{latest.length?latest.map((t,i)=><button type='button' title={`Use latest digit ${t.digit} as target`} onClick={()=>setTargetDigit(t.digit)} key={t.epoch+'-'+i} className={targetDigit===t.digit?'is-target':''}>{t.digit}</button>):<small>Waiting for START ANALYSIS…</small>}</div></section>
    <section className='tp-intel__strategy-panel'><div className='tp-intel__section-title'><div><span className='tp-intel__eyebrow'>CONTRACT SELECTION ENGINE</span><h2>Select a contract family</h2></div><small>One live Deriv feed · paired conditions</small></div><div className='tp-intel__strategy-groups'>{(['Even / Odd','Over / Under'] as const).map(group=><div className='tp-intel__strategy-group' key={group}><b>{group}</b><div className='tp-intel__strategies'>{STRATEGIES.filter(item=>item.group===group).map(item=><button key={item.label} className={strategyLabel===item.label?'is-active':''} onClick={()=>setStrategyLabel(item.label)}>{item.label}</button>)}</div></div>)}</div><div className='tp-intel__strategy-result'><div><small>SELECTED CONTRACT CONDITION</small><b>{strategyName}</b></div><div><small>HISTORICAL HIT SHARE</small><b>{result.strategyHitRate===null?'—':result.strategyHitRate.toFixed(1)+'%'}</b></div><div><small>OBSERVATIONS</small><b>{result.strategyObservations.toLocaleString()}</b></div><div><small>TRADE RECOMMENDATION</small><b className='is-caution'>NOT VALIDATED</b></div></div></section>
    <section className='tp-intel__lower'><article className='tp-intel__chart'><div className='tp-intel__section-title'><div><span className='tp-intel__eyebrow'>REAL DERIV OHLC</span><h2>Live candlestick market chart</h2><p>Live candles update from Deriv ticks and roll into a new candle at each interval.</p><p className='tp-intel__pattern'>Detected pattern: <b>{candlePattern}</b></p></div><div className='tp-intel__chart-settings'><label>TIMEFRAME<select value={candleGranularity} onChange={event=>setCandleGranularity(Number(event.target.value))}><option value={60}>1 minute</option><option value={300}>5 minutes</option><option value={900}>15 minutes</option><option value={3600}>1 hour</option></select></label><label>CANDLES<select value={candleLimit} onChange={event=>setCandleLimit(Number(event.target.value))}><option value={30}>30</option><option value={60}>60</option><option value={100}>100</option></select></label><span className={running?'is-live':''}>{running?'● LIVE':'○ WAITING'}</span></div></div><div className='tp-intel__candles'><svg viewBox='0 0 900 240' role='img' aria-label={`${symbol} Deriv ${candleGranularity}-second candlestick chart`}>{[45,95,145,195].map(y=><line key={y} x1='0' x2='900' y1={y} y2={y} className='grid'/>)}{chart.map((c,i)=>{const x=10+i*880/Math.max(chart.length,1),y=(v:number)=>220-(v-minPrice)/spread*190,up=c.close>=c.open;return <g key={c.epoch}><line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} className={up?'up':'down'}/><rect x={x-4} y={Math.min(y(c.open),y(c.close))} width='8' height={Math.max(2,Math.abs(y(c.open)-y(c.close)))} className={up?'up':'down'}/></g>})}</svg>{!chart.length&&<span>Waiting for public Deriv market data.</span>}</div></article></section>

  </main>;
});
export default DigitIntelligenceDashboard;
