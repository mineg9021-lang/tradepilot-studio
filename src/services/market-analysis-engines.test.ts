import { analyzeMarketSnapshot } from './market-analysis-engines';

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

    it('skips a sample that is too small to make a decision', () => {
        const result = analyzeMarketSnapshot([100.11, 100.22, 100.33], 2);
        expect(result.decision).toBe('skip');
        expect(result.reason).toMatch(/Insufficient valid ticks/);
    });
});
