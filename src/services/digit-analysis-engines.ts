/**
 * TradePilot live digit-analysis engines.
 *
 * These engines describe observed tick history. Scores are heuristic rankings,
 * not probabilities of the next digit and not estimates of guaranteed win rate.
 */
export type DigitObservation = {
    digit: number;
    quote: string;
    epoch: number;
};

export type DigitFrequency = {
    digit: number;
    count: number;
    percentage: number;
    lastSeenTicksAgo: number | null;
};

export type DigitPattern = {
    kind: 'repeat' | 'alternating' | 'streak' | 'cluster';
    description: string;
    strength: number;
};

export type DigitAnalysis = {
    latest: DigitObservation | null;
    sampleSize: number;
    frequencies: DigitFrequency[];
    patterns: DigitPattern[];
    rankedDigits: Array<{ digit: number; score: number; reasons: string[] }>;
    selectedDigit: number | null;
    decision: 'observe' | 'insufficient-data' | 'no-clear-selection';
    explanation: string;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const extractLastDigit = (quote: string, pipSize: number): number | null => {
    if (!Number.isFinite(pipSize) || pipSize < 0 || !/^\d+(\.\d+)?$/.test(quote)) return null;
    const decimals = quote.includes('.') ? quote.split('.')[1].length : 0;
    const precision = Math.max(decimals, pipSize);
    const normalized = Number(quote).toFixed(precision);
    const digit = Number(normalized.replace('.', '').slice(-1));
    return Number.isInteger(digit) && digit >= 0 && digit <= 9 ? digit : null;
};

const findPatterns = (digits: number[]): DigitPattern[] => {
    const patterns: DigitPattern[] = [];
    if (digits.length < 3) return patterns;
    const last = digits[digits.length - 1];
    let streak = 1;
    for (let i = digits.length - 2; i >= 0 && digits[i] === last; i--) streak++;
    if (streak >= 2) patterns.push({ kind: 'streak', description: `Digit ${last} repeated ${streak} consecutive ticks`, strength: clamp(streak / 5, 0, 1) });

    const tail = digits.slice(-4);
    if (tail.length === 4 && tail[0] === tail[2] && tail[1] === tail[3] && tail[0] !== tail[1]) {
        patterns.push({ kind: 'alternating', description: `Alternating ${tail[0]} / ${tail[1]} sequence observed`, strength: 0.65 });
    }

    const previous = digits.slice(0, -1);
    const priorCount = previous.filter(digit => digit === last).length;
    if (priorCount >= 2) patterns.push({ kind: 'repeat', description: `Digit ${last} appeared ${priorCount} times earlier in this sample`, strength: clamp(priorCount / Math.max(5, digits.length), 0, 1) });

    const recent = digits.slice(-10);
    const uniqueRecent = new Set(recent).size;
    if (recent.length >= 6 && uniqueRecent <= 4) patterns.push({ kind: 'cluster', description: `Recent ticks clustered around ${uniqueRecent} distinct digits`, strength: clamp((10 - uniqueRecent) / 10, 0, 1) });
    return patterns;
};

export const analyzeDigits = (observations: DigitObservation[], windowSize = 100): DigitAnalysis => {
    const sample = observations.slice(-clamp(Math.floor(windowSize), 10, 1000));
    const digits = sample.map(item => item.digit).filter(digit => Number.isInteger(digit) && digit >= 0 && digit <= 9);
    if (!digits.length) {
        return { latest: null, sampleSize: 0, frequencies: [], patterns: [], rankedDigits: [], selectedDigit: null, decision: 'insufficient-data', explanation: 'Waiting for valid live tick observations.' };
    }

    const frequencies = Array.from({ length: 10 }, (_, digit) => {
        const count = digits.filter(value => value === digit).length;
        const lastIndex = digits.lastIndexOf(digit);
        return { digit, count, percentage: (count / digits.length) * 100, lastSeenTicksAgo: lastIndex < 0 ? null : digits.length - 1 - lastIndex };
    });

    const patterns = findPatterns(digits);
    const rankedDigits = frequencies.map(item => {
        const reasons: string[] = [];
        const frequencyScore = item.percentage;
        const recencyScore = item.lastSeenTicksAgo === null ? 0 : Math.max(0, 1 - item.lastSeenTicksAgo / digits.length) * 10;
        const repeatPenalty = item.digit === digits[digits.length - 1] ? 2 : 0;
        if (item.count) reasons.push(`Observed ${item.count}/${digits.length} ticks (${item.percentage.toFixed(1)}%)`);
        if (item.lastSeenTicksAgo !== null) reasons.push(`Last seen ${item.lastSeenTicksAgo} tick(s) ago`);
        return { digit: item.digit, score: Number((frequencyScore + recencyScore - repeatPenalty).toFixed(2)), reasons };
    }).sort((a, b) => b.score - a.score || a.digit - b.digit);

    const enoughData = digits.length >= 30;
    const top = rankedDigits[0];
    const second = rankedDigits[1];
    const clearLead = top && second && top.score - second.score >= 3;
    const selectedDigit = enoughData && clearLead ? top.digit : null;
    return {
        latest: sample[sample.length - 1],
        sampleSize: digits.length,
        frequencies,
        patterns,
        rankedDigits,
        selectedDigit,
        decision: !enoughData ? 'insufficient-data' : selectedDigit === null ? 'no-clear-selection' : 'observe',
        explanation: !enoughData ? `Collecting observations: ${digits.length}/30 minimum ticks.` : selectedDigit === null ? 'No digit has a sufficiently clear heuristic ranking; continue observing.' : `Digit ${selectedDigit} ranks highest by historical frequency and recency. This is not a next-tick prediction.`,
    };
};
