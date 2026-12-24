/**
 * Diamond Over 2 digit engines.
 * Scores are empirical frequencies from the supplied historical sample only;
 * they are not forecasts or calibrated probabilities of the next tick.
 */
export type DigitEngineResult = {
    sampleSize: number;
    counts: number[];
    favorableCount: number;
    historicalShare: number;
    pickedDigit: number | null;
    pickedDigitCount: number;
    eligible: boolean;
};

export function runDigitProbabilityEngine(digits: number[], minimumShare = 75): DigitEngineResult {
    const sample = digits.slice(-30).filter(digit => Number.isInteger(digit) && digit >= 0 && digit <= 9);
    const counts = Array.from({ length: 10 }, (_, digit) => sample.filter(value => value === digit).length);
    const favorableCount = counts.slice(3).reduce((sum, count) => sum + count, 0);
    const rankedDigits = counts.slice(3).map((count, index) => ({ digit: index + 3, count }))
        .sort((a, b) => b.count - a.count || a.digit - b.digit);
    const picked = rankedDigits[0];
    const historicalShare = sample.length ? favorableCount / sample.length * 100 : 0;
    return {
        sampleSize: sample.length,
        counts,
        favorableCount,
        historicalShare,
        pickedDigit: picked && picked.count > 0 ? picked.digit : null,
        pickedDigitCount: picked?.count ?? 0,
        eligible: sample.length === 30 && historicalShare >= minimumShare,
    };
}

/** Selection engine ranks eligible markets; digit picker can only return 3..9. */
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
