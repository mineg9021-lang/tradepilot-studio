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
    trendDirection: 'up' | 'down' | 'sideways';
    trendStrength: number;
    decision: 'ready' | 'skip';
    reason: string;
};

const digitOf = (quote: number, pipSize: number) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    return Number(fixed.replace('.', '').slice(-1));
};

/** One finite pass over the latest 80 valid ticks; no percentage threshold is used. */
export const analyzeMarketSnapshot = (
    quotes: number[],
    pipSize: number,
    contractType: 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'CALL' | 'PUT' = 'DIGITOVER',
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
        ? digits.filter(digit => digit > barrier).length
        : contractType === 'DIGITUNDER'
            ? digits.filter(digit => digit < barrier).length
            : digits.length;
    const targetShare = digits.length ? targetCount / digits.length : 0;
    const recent = digits.slice(-12);
    const timingScore = recent.length ? Math.round((new Set(recent).size / 10) * 100) : 0;
    const directionSample = sample.slice(-20);
    const directionDelta = directionSample.length > 1 ? directionSample[directionSample.length - 1] - directionSample[0] : 0;
    const directionThreshold = Math.pow(10, -Math.max(0, Math.min(8, pipSize))) * 0.5;
    const trendDirection: MarketAnalysis['trendDirection'] = directionDelta > directionThreshold ? 'up' : directionDelta < -directionThreshold ? 'down' : 'sideways';
    const totalMovement = directionSample.slice(1).reduce((sum, quote, index) => sum + Math.abs(quote - directionSample[index]), 0);
    const trendStrength = totalMovement > 0 ? Math.round(Math.min(1, Math.abs(directionDelta) / totalMovement) * 100) : 0;
    const decision = digits.length === 80 && latestDigit >= 0 ? 'ready' : 'skip';
    const reason = decision === 'ready'
        ? 'The finite 80-tick sample is complete; no percentage filter is applied.'
        : `Insufficient valid ticks: ${digits.length} of 80 received. No trade should be requested.`;
    return { sampleSize: digits.length, latestDigit, selectedDigit, repetitionRun, dominantDigit, dominantShare, targetCount, targetShare, timingScore, trendDirection, trendStrength, decision, reason };
};
