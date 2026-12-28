export type MarketAnalysis = {
    sampleSize: number; latestDigit: number; selectedDigit: number; repetitionRun: number;
    dominantDigit: number; dominantShare: number; targetShare: number; timingScore: number;
    decision: 'ready' | 'skip'; reason: string;
};
const digitOf = (quote: number, pipSize: number) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    return Number(fixed.replace('.', '').slice(-1));
};
/** One bounded pass over a finite Deriv tick snapshot; descriptive, not predictive. */
export const analyzeMarketSnapshot = (quotes: number[], pipSize: number): MarketAnalysis => {
    const sample = quotes.filter(Number.isFinite).slice(-80);
    const digits = sample.map(quote => digitOf(quote, pipSize)).filter(digit => digit >= 0 && digit <= 9);
    const counts = Array.from({ length: 10 }, (_, digit) => digits.filter(value => value === digit).length);
    const latestDigit = digits[digits.length - 1] ?? -1;
    let repetitionRun = 0;
    for (let index = digits.length - 1; index >= 0 && digits[index] === latestDigit; index -= 1) repetitionRun += 1;
    const dominantDigit = counts.indexOf(Math.max(0, ...counts));
    const dominantShare = digits.length ? counts[dominantDigit] / digits.length : 0;
    const selectedDigit = counts.indexOf(Math.max(...counts));
    const targetShare = digits.length ? counts[selectedDigit] / digits.length : 0;
    const recent = digits.slice(-12);
    const timingScore = recent.length ? Math.round((new Set(recent).size / 10) * 100) : 0;
    const decision = digits.length >= 20 && latestDigit >= 0 ? 'ready' : 'skip';
    const reason = decision === 'ready' ? 'Finite tick sample processed; proposal may be requested.' : 'Insufficient valid ticks in the bounded sample; no trade should be requested.';
    return { sampleSize: digits.length, latestDigit, selectedDigit, repetitionRun, dominantDigit, dominantShare, targetShare, timingScore, decision, reason };
};
