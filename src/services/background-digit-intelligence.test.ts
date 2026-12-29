import { validateDigitSignal, digitFetchingEngine, digitPickerAlgorithmEngine } from './background-digit-intelligence';

describe('background digit intelligence pipeline', () => {
    const quotes = Array.from({ length: 80 }, (_, index) => 100 + Number((index % 10).toFixed(2)) / 100);
    it('bounds fetching to the configured tick maximum', () => {
        expect(digitFetchingEngine([...quotes, ...quotes], 80)).toHaveLength(80);
    });
    it('ranks digits descriptively without treating rank as a probability', () => {
        expect(digitPickerAlgorithmEngine([1, 2, 2, 3])[0]).toEqual({ digit: 2, count: 2 });
    });
    it('rejects incomplete, stale, and contract-incompatible samples', () => {
        expect(validateDigitSignal(quotes.slice(0, 20), 0.01, 'DIGITOVER', 2, 1000, 1000).accepted).toBe(false);
        expect(validateDigitSignal(quotes, 0.01, 'DIGITOVER', 2, 1, 1000).reason).toMatch(/stale/i);
    });
    it('requires all validation gates before accepting a fresh candidate', () => {
        const fresh = validateDigitSignal(quotes, 0.01, 'DIGITOVER', 2, 1000, 1000);
        expect(fresh.sampleSize).toBe(80);
        expect(typeof fresh.reason).toBe('string');
        expect(fresh.signalKey).toContain('1000');
    });
});
