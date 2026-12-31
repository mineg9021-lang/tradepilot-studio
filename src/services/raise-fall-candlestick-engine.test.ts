import {
    analyzeDirectionalCandleEntry,
    analyzeDirectionalCandlePattern,
    confirmDirectionalPullback,
} from './raise-fall-candlestick-engine';

const bearishCandles = [
    { open: 10, high: 11, low: 9, close: 9.5 },
    { open: 9.5, high: 10, low: 8, close: 9 },
];
const bullishCandles = [
    { open: 9, high: 10, low: 8, close: 9.5 },
    { open: 9.5, high: 11, low: 9, close: 10.5 },
];

describe('Raise/Fall candle and live pullback confirmation', () => {
    it('detects a completed bearish pattern but does not enter Fall using historical ticks', () => {
        const setup = analyzeDirectionalCandlePattern(bearishCandles);
        expect(setup.direction).toBe('down');
        expect(setup.pattern).toBe('two-bearish');
        expect(setup.ready).toBe(false);
        expect(setup.pullbackTicks).toBe(0);
    });

    it('confirms Fall only after two consecutive fresh upward tick movements', () => {
        const setup = analyzeDirectionalCandlePattern(bearishCandles);
        const result = confirmDirectionalPullback(setup, [100, 101, 102]);
        expect(result.direction).toBe('down');
        expect(result.ready).toBe(true);
        expect(result.pullbackTicks).toBe(2);
    });

    it('confirms Rise only after two consecutive fresh downward tick movements', () => {
        const setup = analyzeDirectionalCandlePattern(bullishCandles);
        const result = confirmDirectionalPullback(setup, [102, 101, 100]);
        expect(result.direction).toBe('up');
        expect(result.ready).toBe(true);
        expect(result.pullbackTicks).toBe(2);
    });

    it('rejects an interrupted counter-trend sequence instead of counting non-consecutive ticks', () => {
        const fall = confirmDirectionalPullback(analyzeDirectionalCandlePattern(bearishCandles), [100, 101, 100.5, 100.7]);
        const rise = confirmDirectionalPullback(analyzeDirectionalCandlePattern(bullishCandles), [100, 99, 99.5, 99.3]);
        expect(fall.ready).toBe(false);
        expect(rise.ready).toBe(false);
    });

    it('rejects a setup without a qualifying completed candle pattern', () => {
        const result = analyzeDirectionalCandlePattern([
            { open: 10, high: 11, low: 9, close: 10 },
            { open: 10, high: 11, low: 9, close: 10 },
        ]);
        expect(result.pattern).toBe('none');
        expect(confirmDirectionalPullback(result, [100, 101, 102]).ready).toBe(false);
    });

    it('keeps the combined analyzer compatible while requiring two pullback movements', () => {
        expect(analyzeDirectionalCandleEntry(bearishCandles, [100, 101, 102]).ready).toBe(true);
        expect(analyzeDirectionalCandleEntry(bullishCandles, [100, 101, 102]).ready).toBe(false);
        expect(analyzeDirectionalCandleEntry([], [1, 2, 3]).ready).toBe(false);
    });
});
