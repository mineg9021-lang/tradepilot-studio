import { analyzeMarketSnapshot, isOverTwoEntryDigit } from './market-analysis-engines';

describe('bounded background market analysis engines', () => {
    it('processes no more than the latest 80 ticks', () => {
        const quotes = Array.from({ length: 100 }, (_, index) => 100.01 + (index % 10) / 100);
        const result = analyzeMarketSnapshot(quotes, 2);
        expect(result.sampleSize).toBe(80);
        expect(result.decision).toBe('ready');
    });

    it('recognizes the latest digit and its repetition run', () => {
        const quotes = [101.11, 101.22, 101.33, 101.33, 101.33].concat(Array(20).fill(101.33));
        const result = analyzeMarketSnapshot(quotes, 2);
        expect(result.latestDigit).toBe(3);
        expect(result.repetitionRun).toBe(23);
        expect(result.selectedDigit).toBe(3);
    });

    it('accepts only digits 3 through 9 as Over 2 entry signals', () => {
        expect([0, 1, 2].some(isOverTwoEntryDigit)).toBe(false);
        expect([3, 4, 5, 6, 7, 8, 9].every(isOverTwoEntryDigit)).toBe(true);
    });

    it('reports a directional bias from the recent quote sample', () => {
        const rising = Array.from({ length: 80 }, (_, index) => 100 + index * 0.01);
        expect(analyzeMarketSnapshot(rising, 2).marketDirection).toBe('up');
        const falling = Array.from({ length: 80 }, (_, index) => 101 - index * 0.01);
        expect(analyzeMarketSnapshot(falling, 2).marketDirection).toBe('down');
    });

    it('skips a sample that is too small to make a decision', () => {
        const result = analyzeMarketSnapshot([100.11, 100.22, 100.33], 2);
        expect(result.decision).toBe('skip');
        expect(result.reason).toMatch(/Insufficient valid ticks/);
    });
});
