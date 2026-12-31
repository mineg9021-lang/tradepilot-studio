export type MarketAnalysis = {
    sampleSize: number;
    latestDigit: number;
    selectedDigit: number;
    repetitionRun: number;
    dominantDigit: number;
    dominantShare: number;
    targetCount: number;
    targetShare: number;
    timingScore: number;
    marketDirection: 'up' | 'down' | 'sideways';
    decision: 'ready' | 'skip';
    reason: string;
};

const digitOf = (quote: number, pipSize: number) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    return Number(fixed.replace('.', '').slice(-1));
};

/** Deriv Digit Over wins only when the settled last digit is strictly greater than its barrier. */
export const isDigitOverWinningDigit = (digit: number, barrier: number) => Number.isInteger(digit) && digit >= 0 && digit <= 9 && Number.isInteger(barrier) && digit > barrier;

/** Over 2 entry candidates are exactly the digits 3 through 9. */
export const isOverTwoEntryDigit = (digit: number) => isDigitOverWinningDigit(digit, 2);
export const analyzeMarketSnapshot = (
    quotes: number[],
    pipSize: number,
    contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'DIGITMATCH' | 'CALL' | 'PUT' = 'DIGITOVER',
    barrier = 2
): MarketAnalysis => {
    const sample = quotes.filter(Number.isFinite).slice(-80);
    const digits = sample.map(quote => digitOf(quote, pipSize)).filter(digit => digit >= 0 && digit <= 9);
    const counts = Array.from({ length: 10 }, (_, digit) => digits.filter(value => value === digit).length);
    const latestDigit = digits[digits.length - 1] ?? -1;
    let repetitionRun = 0;
    for (let index = digits.length - 1; index >= 0 && digits[index] === latestDigit; index -= 1) repetitionRun += 1;
    const dominantDigit = counts.indexOf(Math.max(0, ...counts));
    const dominantShare = digits.length ? counts[dominantDigit] / digits.length : 0;
    const selectedDigit = counts.indexOf(Math.max(...counts));
    const targetCount = contractType === 'DIGITOVER'
        ? digits.filter(digit => isDigitOverWinningDigit(digit, barrier)).length
        : contractType === 'DIGITUNDER'
            ? digits.filter(digit => digit < barrier).length
            : digits.length;
    const targetShare = digits.length ? targetCount / digits.length : 0;
    const recent = digits.slice(-12);
    const timingScore = recent.length ? Math.round((new Set(recent).size / 10) * 100) : 0;
    const recentQuotes = sample.slice(-12);
    const trendDelta = recentQuotes.length > 1 ? recentQuotes[recentQuotes.length - 1] - recentQuotes[0] : 0;
    const averageStep = recentQuotes.length > 1
        ? recentQuotes.slice(1).reduce((sum, quote, index) => sum + Math.abs(quote - recentQuotes[index]), 0) / (recentQuotes.length - 1)
        : 0;
    const trendThreshold = averageStep * 0.35;
    const marketDirection: MarketAnalysis['marketDirection'] = trendDelta > trendThreshold
        ? 'up'
        : trendDelta < -trendThreshold
            ? 'down'
            : 'sideways';
    const sampleComplete = digits.length === 80 && latestDigit >= 0;
    const qualityFloor = contractType === 'DIGITOVER' ? 0.65 : 0.42;
    const signalQualityReady = targetShare >= qualityFloor && repetitionRun <= 3 && timingScore >= 40;
    const decision = sampleComplete && signalQualityReady ? 'ready' : 'skip';
    const reason = !sampleComplete
        ? `Insufficient valid ticks: ${digits.length} of 80 received. No trade should be requested.`
        : !signalQualityReady
            ? `Weak signal rejected: target distribution ${Math.round(targetShare * 100)}%, repetition run ${repetitionRun}, timing diversity ${timingScore}/100. Waiting for a stronger fresh sample.`
            : 'The fresh 80-tick sample passed the entry-quality, repetition and timing checks.';
    return { sampleSize: digits.length, latestDigit, selectedDigit, repetitionRun, dominantDigit, dominantShare, targetCount, targetShare, timingScore, marketDirection, decision, reason };
};
