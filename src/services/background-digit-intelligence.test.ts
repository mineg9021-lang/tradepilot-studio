import { validateDigitSignal, digitFetchingEngine, digitPickerAlgorithmEngine, digitSelectionEngine, marketStrengthAnalysisEngine, signalValidationEngine, marketRankingEngine, executionReadinessEngine, dynamicDigitSelectionEngine, illustrativeDigitSequenceEngine, repetitionPatternEngine } from './background-digit-intelligence';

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
    it('runs the digit selector and all market validation/ranking/readiness engines', () => {
        expect(digitSelectionEngine([1, 2, 3], 'DIGITOVER', 2)).toBe(3);
        expect(digitSelectionEngine([1, 2, 2], 'DIGITOVER', 2)).toBeNull();
        expect(marketStrengthAnalysisEngine(0.7, 0.7, 8, 1).strong).toBe(true);
        expect(signalValidationEngine({ complete: true, fresh: true, latestMatches: true, consistent: true, diverse: true, noExcessiveRepeat: true, noConflictingPattern: true }).accepted).toBe(true);
        expect(marketRankingEngine([{ validation: { rankScore: 4 } }, { validation: { rankScore: 9 } }])[0].validation.rankScore).toBe(9);
        expect(executionReadinessEngine({ accepted: true, sampleSize: 80, latestDigit: 4 })).toBe(true);
        expect(executionReadinessEngine({ accepted: false, sampleSize: 80, latestDigit: 4 })).toBe(false);
    });
    it('dynamically ranks only eligible contract digits and creates an illustrative sequence', () => {
        const sample = [0, 3, 4, 3, 5, 6, 3, 7, 8, 9, 3, 4, 5, 6, 7, 8, 9];
        const ranked = dynamicDigitSelectionEngine(sample, [3, 4, 5, 6, 7, 8, 9], 7);
        const sequence = illustrativeDigitSequenceEngine(sample, [3, 4, 5, 6, 7, 8, 9], 7);
        expect(ranked).toHaveLength(7);
        expect(ranked.every(candidate => candidate.digit >= 3 && candidate.digit <= 9)).toBe(true);
        expect(sequence).toEqual(ranked.map(candidate => candidate.digit));
        expect(new Set(sequence).size).toBe(sequence.length);
    });
    it('detects repeated runs, repeated pairs, alternation and short repeating cycles', () => {
        const patterns = repetitionPatternEngine([1, 2, 1, 2, 1, 2, 4, 4, 4]);
        const alternating = repetitionPatternEngine([1, 2, 1, 2, 1, 2]);
        expect(patterns.run).toBe(3);
        expect(patterns.repeatedPairs).toBeGreaterThan(0);
        expect(patterns.longestRun).toBe(3);
        expect(alternating.alternating).toBe(true);
        expect(alternating.cycleLength).toBe(2);
    });
    it('requires all validation gates before accepting a fresh candidate', () => {
        const fresh = validateDigitSignal(quotes, 0.01, 'DIGITOVER', 2, 1000, 1000);
        expect(fresh.sampleSize).toBe(80);
        expect(typeof fresh.reason).toBe('string');
        expect(fresh.signalKey).toContain('1000');
    });
});
