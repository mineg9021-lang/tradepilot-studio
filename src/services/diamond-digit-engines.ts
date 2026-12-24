/**
 * Diamond Over 2 analysis pipeline.
 * All scores describe historical samples; they are not forecasts or calibrated probabilities.
 */
export type DigitEngineResult = {
    sampleSize: number;
    counts: number[];
    favorableCount: number;
    historicalShare: number;
    pickedDigit: number | null;
    pickedDigitCount: number;
    eligible: boolean;
    repeatedPairs: number;
    longestRun: number;
    recognizedLastDigit: number | null;
    dataQuality: number;
};

export type DigitPatternReport = {
    repeatedPairs: number;
    longestRun: number;
    transitions: number;
    uniqueDigits: number;
};

export function processDigitData(input: unknown[]): number[] {
    return input.map(value => Number(value))
        .filter(value => Number.isInteger(value) && value >= 0 && value <= 9)
        .slice(-30);
}

export function recognizeDigits(input: unknown[]): number[] {
    return processDigitData(input);
}

export function analyzeRepetitionPatterns(digitsInput: unknown[]): DigitPatternReport {
    const digits = processDigitData(digitsInput);
    let repeatedPairs = 0;
    let longestRun = digits.length ? 1 : 0;
    let currentRun = digits.length ? 1 : 0;
    for (let i = 1; i < digits.length; i += 1) {
        if (digits[i] === digits[i - 1]) {
            repeatedPairs += 1;
            currentRun += 1;
            longestRun = Math.max(longestRun, currentRun);
        } else {
            currentRun = 1;
        }
    }
    return {
        repeatedPairs,
        longestRun,
        transitions: Math.max(0, digits.length - 1),
        uniqueDigits: new Set(digits).size,
    };
}

/** Data analysis and digit processor: ranks only eligible digits 3..9. */
export function runDigitProbabilityEngine(digitsInput: number[], minimumShare = 75): DigitEngineResult {
    const sample = processDigitData(digitsInput);
    const counts = Array.from({ length: 10 }, (_, digit) => sample.filter(value => value === digit).length);
    const favorableCount = counts.slice(3).reduce((sum, count) => sum + count, 0);
    const rankedDigits = counts.slice(3).map((count, index) => ({ digit: index + 3, count }))
        .sort((a, b) => b.count - a.count || a.digit - b.digit);
    const picked = rankedDigits[0];
    const historicalShare = sample.length ? favorableCount / sample.length * 100 : 0;
    const patterns = analyzeRepetitionPatterns(sample);
    return {
        sampleSize: sample.length,
        counts,
        favorableCount,
        historicalShare,
        pickedDigit: picked && picked.count > 0 ? picked.digit : null,
        pickedDigitCount: picked?.count ?? 0,
        eligible: sample.length === 30 && historicalShare >= minimumShare,
        repeatedPairs: patterns.repeatedPairs,
        longestRun: patterns.longestRun,
        recognizedLastDigit: sample.length ? sample[sample.length - 1] : null,
        dataQuality: sample.length / 30 * 100,
    };
}

/** Selection engine ranks eligible markets; digit-picker can only return 3..9. */
export function selectOver2Market<T extends { symbol: string; market: string; digits: number[] }>(
    markets: T[],
    minimumShare = 75
): Array<T & { engine: DigitEngineResult }> {
    return markets.map(market => ({ ...market, engine: runDigitProbabilityEngine(market.digits, minimumShare) }))
        .filter(item => item.engine.eligible && item.engine.pickedDigit !== null)
        .sort((a, b) =>
            b.engine.historicalShare - a.engine.historicalShare ||
            b.engine.pickedDigitCount - a.engine.pickedDigitCount ||
            a.market.localeCompare(b.market)
        );
}

export function pickOver2Digit(digits: number[]): number | null {
    return runDigitProbabilityEngine(digits).pickedDigit;
}
