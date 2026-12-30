export type MarketDigitTick = { quote: number; epoch: number; digit: number };
export type MarketStrategy = 'DIGITEVEN' | 'DIGITODD' | 'CALL' | 'PUT' | 'DIGITOVER' | 'DIGITUNDER' | 'DIGITRANGE' | 'DIGITOUTSIDE';

export type DigitMetric = { digit: number; count: number; percentage: number; change: number };
export type MarketIntelligenceResult = {
  sampleSize: number;
  digits: DigitMetric[];
  candidateDigit: number | null;
  strategy: MarketStrategy;
  strategyHitRate: number | null;
  strategyObservations: number;
  repeatedPairs: number;
  longestRun: number;
  uniqueDigits: number;
  meanAbsoluteMove: number;
  volatility: number;
  momentum: 'UP' | 'DOWN' | 'MIXED' | 'INSUFFICIENT';
  transitionCount: number;
  transitionMatrix: number[][];
};

export function digitFromQuote(quote: number, pipSize: number): number | null {
  if (!Number.isFinite(quote)) return null;
  const decimals = Number.isFinite(pipSize) && pipSize > 0
    ? (pipSize < 1 ? Math.max(0, Math.min(10, Math.round(-Math.log10(pipSize)))) : Math.max(0, Math.min(10, Math.round(pipSize))))
    : 2;
  const digit = Number(quote.toFixed(decimals).replace('.', '').slice(-1));
  return Number.isInteger(digit) && digit >= 0 && digit <= 9 ? digit : null;
}

export function analyzeMarketTicks(
  ticks: readonly MarketDigitTick[],
  strategy: MarketStrategy,
  barrier = 4,
  targetDigit = 5,
  rangeEnd = 7,
): MarketIntelligenceResult {
  const valid = ticks.filter(t => Number.isFinite(t.quote) && Number.isInteger(t.digit) && t.digit >= 0 && t.digit <= 9);
  const recent = valid.slice(-100);
  const previous = valid.slice(-200, -100);
  const counts = Array.from({length: 10}, (_, digit) => recent.filter(t => t.digit === digit).length);
  const previousCounts = Array.from({length: 10}, (_, digit) => previous.filter(t => t.digit === digit).length);
  const digits = counts.map((count, digit) => ({
    digit, count, percentage: recent.length ? count / recent.length * 100 : 0,
    change: previous.length === 100 ? (recent.length ? count / recent.length * 100 : 0) - (previousCounts[digit] / previous.length * 100) : 0,
  }));
  let repeatedPairs = 0, longestRun = valid.length ? 1 : 0, run = valid.length ? 1 : 0;
  for (let i=1;i<valid.length;i++) {
    if (valid[i].digit === valid[i-1].digit) { repeatedPairs++; run++; longestRun=Math.max(longestRun,run); }
    else run=1;
  }
  const moves = valid.slice(1).map((t,i)=>t.quote-valid[i].quote).filter(Number.isFinite);
  const ups = moves.filter(x=>x>0).length, downs=moves.filter(x=>x<0).length;
  const abs = moves.map(Math.abs);
  const meanAbsoluteMove = abs.length ? abs.reduce((a,b)=>a+b,0)/abs.length : 0;
  const mean = moves.length ? moves.reduce((a,b)=>a+b,0)/moves.length : 0;
  const volatility = moves.length ? Math.sqrt(moves.reduce((sum,x)=>sum+(x-mean)**2,0)/moves.length) : 0;
  const transitionMatrix=Array.from({length:10},()=>Array<number>(10).fill(0));
  for(let i=1;i<valid.length;i++)transitionMatrix[valid[i-1].digit][valid[i].digit]+=1;
  const outcomes = valid.slice(1).map((tick,i)=>{
    const prior=valid[i];
    switch(strategy) {
      case 'DIGITEVEN': return tick.digit % 2 === 0;
      case 'DIGITODD': return tick.digit % 2 === 1;
      case 'CALL': return tick.quote > prior.quote;
      case 'PUT': return tick.quote < prior.quote;
      case 'DIGITOVER': return tick.digit > barrier;
      case 'DIGITUNDER': return tick.digit < barrier;
      case 'DIGITRANGE': return tick.digit >= barrier && tick.digit <= rangeEnd;
      case 'DIGITOUTSIDE': return tick.digit < barrier || tick.digit > rangeEnd;
    }
  });
  const candidate = digits.slice().sort((a,b)=>b.count-a.count || a.digit-b.digit)[0];
  return {
    sampleSize: valid.length, digits, candidateDigit: recent.length ? candidate.digit : null,
    strategy, strategyHitRate: outcomes.length ? outcomes.filter(Boolean).length/outcomes.length*100 : null,
    strategyObservations: outcomes.length, repeatedPairs, longestRun,
    uniqueDigits: new Set(valid.map(t=>t.digit)).size, meanAbsoluteMove, volatility,
    momentum: moves.length < 2 ? 'INSUFFICIENT' : ups > downs*1.15 ? 'UP' : downs > ups*1.15 ? 'DOWN' : 'MIXED',
    transitionCount: Math.max(0,valid.length-1), transitionMatrix,
  };
}


export type DigitRecommendation = {
  digit: number | null;
  observedDigit: number | null;
  historicalRate: number;
  support: number;
  winningTransitions: number;
  qualified: boolean;
};

export function recommendDigitFromTransitions(
  ticks: readonly MarketDigitTick[],
  minimumRate = 80,
  minimumSupport = 30,
): DigitRecommendation {
  const valid = ticks.filter(t => Number.isFinite(t.quote) && Number.isInteger(t.digit) && t.digit >= 0 && t.digit <= 9);
  const latestDigit = valid.length ? valid[valid.length - 1].digit : null;
  if (valid.length < 1000) {
    return { digit: null, observedDigit: latestDigit, historicalRate: 0, support: 0, winningTransitions: 0, qualified: false };
  }

  // Evaluate every observed digit as a possible prior state, not just the latest tick.
  const transitions = Array.from({ length: 10 }, () => Array<number>(10).fill(0));
  const supports = Array<number>(10).fill(0);
  for (let i = 1; i < valid.length; i++) {
    const prior = valid[i - 1].digit;
    const next = valid[i].digit;
    transitions[prior][next] += 1;
    supports[prior] += 1;
  }

  const patterns = supports
    .map((support, observedDigit) => {
      const counts = transitions[observedDigit];
      const winningTransitions = Math.max(...counts);
      const digit = counts.indexOf(winningTransitions);
      return {
        digit,
        observedDigit,
        historicalRate: support ? winningTransitions / support * 100 : 0,
        support,
        winningTransitions,
      };
    })
    .filter(pattern => pattern.support >= minimumSupport)
    .sort((a, b) =>
      b.historicalRate - a.historicalRate ||
      b.support - a.support ||
      a.observedDigit - b.observedDigit ||
      a.digit - b.digit
    );

  const best = patterns[0];
  if (!best) {
    return { digit: null, observedDigit: latestDigit, historicalRate: 0, support: 0, winningTransitions: 0, qualified: false };
  }
  const qualified = best.historicalRate >= minimumRate;
  // Never expose an unqualified candidate as a recommendation.
  return { ...best, digit: qualified ? best.digit : null, qualified };
}
