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
    decision: 'ready' | 'skip';
    reason: string;
};

const digitOf = (quote: number, pipSize: number) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    return Number(fixed.replace('.', '').slice(-1));
};

/**
 * One finite pass over the latest 80 valid ticks. The target share is a
 * historical frequency filter, not a prediction or a guarantee of the next tick.
 */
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
    const decision = digits.length === 80 && latestDigit >= 0 && targetShare >= 0.75 ? 'ready' : 'skip';
    const reason = digits.length !== 80
        ? `Only ${digits.length} valid ticks were available; 80 are required. No trade should be requested.`
        : targetShare < 0.75
            ? `Target digits appeared in only ${(targetShare * 100).toFixed(1)}% of the 80-tick sample; at least 75% is required. No trade should be requested.`
            : 'The 80-tick sample passed the 75% historical-frequency filter.';
    return { sampleSize: digits.length, latestDigit, selectedDigit, repetitionRun, dominantDigit, dominantShare, targetCount, targetShare, timingScore, decision, reason };
};
