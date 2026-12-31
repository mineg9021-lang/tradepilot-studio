import { analyzeDirectionalCandleEntry } from './raise-fall-candlestick-engine';

describe('analyzeDirectionalCandleEntry', () => {
    it('waits for an upward two-tick pullback after a bearish candle pattern before Fall', () => {
        const result = analyzeDirectionalCandleEntry([
            { open: 10, high: 11, low: 9, close: 9.5 },
            { open: 9.5, high: 10, low: 8, close: 9 },
        ], [100, 101, 102]);
        expect(result.direction).toBe('down');
        expect(result.ready).toBe(true);
        expect(result.pullbackTicks).toBe(2);
    });

    it('waits for a downward two-tick pullback after a bullish candle pattern before Rise', () => {
        const result = analyzeDirectionalCandleEntry([
            { open: 9, high: 10, low: 8, close: 9.5 },
            { open: 9.5, high: 11, low: 9, close: 10.5 },
        ], [102, 101, 100]);
        expect(result.direction).toBe('up');
        expect(result.ready).toBe(true);
        expect(result.pullbackTicks).toBe(2);
    });

    it('rejects a candle setup without the required counter-trend pullback', () => {
        const result = analyzeDirectionalCandleEntry([
            { open: 9, high: 10, low: 8, close: 9.5 },
            { open: 9.5, high: 11, low: 9, close: 10.5 },
        ], [100, 101, 102]);
        expect(result.ready).toBe(false);
    });

    it('does not trade when candle or tick history is incomplete', () => {
        expect(analyzeDirectionalCandleEntry([], [1, 2, 3]).ready).toBe(false);
    });
});
