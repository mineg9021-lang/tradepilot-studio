import { validateDigitSignal, digitFetchingEngine, digitProcessingEngine, digitPickerAlgorithmEngine, digitSelectionEngine, marketStrengthAnalysisEngine, signalValidationEngine, marketRankingEngine, executionReadinessEngine, dynamicDigitSelectionEngine, illustrativeDigitSequenceEngine, repetitionPatternEngine, backtestingEngine, forwardTestingEngine, randomBaselineComparator, payoutExpectedValueCalculator, lossProtectionEngine, duplicateTradePreventionEngine, tradeValidationEngine, executionConfirmationEngine, independentResultVerificationEngine, candidateDigitRankingEngine, digitRotationController, patternComparisonEngine, selectionConfidenceEvaluator, signalQualityFilter } from './background-digit-intelligence';

describe('background digit intelligence pipeline', () => {
    const quotes = Array.from({ length: 80 }, (_, index) => 100 + Number((index % 10).toFixed(2)) / 100);
    it('bounds fetching to the configured tick maximum', () => {
        expect(digitFetchingEngine([...quotes, ...quotes], 80)).toHaveLength(80);
    });
    it('reads the actual final quote digit from normalized decimal counts and raw pip sizes', () => {
        expect(digitProcessingEngine([71.86], 2)).toEqual([6]);
        expect(digitProcessingEngine([71.86], 0.01)).toEqual([6]);
        expect(digitProcessingEngine([13841.08], 2)).toEqual([8]);
        expect(digitProcessingEngine([13841.08], 0.01)).toEqual([8]);
        expect(digitProcessingEngine([71.82], 2)).toEqual([2]);
    });
    it('ranks digits descriptively without treating rank as a probability', () => {
        expect(digitPickerAlgorithmEngine([1, 2, 2, 3])[0]).toEqual({ digit: 2, count: 2 });
    });
    it('rejects incomplete, stale, and contract-incompatible samples', () => {
        expect(validateDigitSignal(quotes.slice(0, 20), 0.01, 'DIGITOVER', 2, 1000, 1000).accepted).toBe(false);
        expect(validateDigitSignal(quotes, 0.01, 'DIGITOVER', 2, 1, 1000).reason).toMatch(/stale/i);
    });
    it('separates the Over 2 entry trigger from the contract winning condition', () => {
        const entrySample = [...quotes.slice(0, -1), 100.01];
        const defaultOverTwo = validateDigitSignal(entrySample, 0.01, 'DIGITOVER', 2, 1000, 1000);
        const configuredEntry = validateDigitSignal(entrySample, 0.01, 'DIGITOVER', 2, 1000, 1000, 80, [1, 2]);
        expect(defaultOverTwo.accepted).toBe(false);
        expect(configuredEntry.latestDigit).toBe(1);
        expect(configuredEntry.targetShare).toBeGreaterThanOrEqual(0.5);
        expect(configuredEntry.accepted).toBe(true);
    });
    it('runs the digit selector and all market validation/ranking/readiness engines', () => {
        expect(digitSelectionEngine([1, 2, 3], 'DIGITOVER', 2)).toBe(3);
        expect(digitSelectionEngine([1, 2, 3], 'DIGITMATCH', 4)).toBe(3);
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
    it('runs layered candidate ranking, rotation, pattern comparison, confidence and quality filtering', () => {
        const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9, 3, 4, 5, 6, 7, 8, 9, 3, 4, 5, 6, 7, 8, 9, 3];
        const ranked = candidateDigitRankingEngine(digits, [3, 4, 5, 6, 7, 8, 9]);
        expect(ranked).toHaveLength(7);
        expect(digitRotationController(ranked, ranked[0].digit).some(item => item.digit !== ranked[0].digit)).toBe(true);
        expect(patternComparisonEngine(digits).unique).toBeGreaterThan(0);
        const confidence = selectionConfidenceEvaluator({ sampleSize: 80, targetShare: 0.7, recentTargetShare: 0.7, uniqueRecentDigits: 7, repetitionRun: 1, accepted: true, rankScore: 80 });
        expect(confidence.isProbability).toBe(false);
        expect(signalQualityFilter({ accepted: true, sampleSize: 80, latestDigit: 7, selectionConfidence: 70, repetitionRun: 1, patternConflict: false }).accepted).toBe(true);
        expect(signalQualityFilter({ accepted: true, sampleSize: 20, latestDigit: 7, selectionConfidence: 90, repetitionRun: 1, patternConflict: false }).accepted).toBe(false);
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
    it('provides bounded research, payout, risk, duplicate, execution and settlement engines', () => {
        const history = Array.from({ length: 60 }, (_, index) => index % 10);
        expect(backtestingEngine(history, [3, 4, 5, 6, 7, 8, 9]).observations).toBeGreaterThan(0);
        expect(forwardTestingEngine(history, [3, 4, 5, 6, 7, 8, 9]).observations).toBe(1);
        expect(randomBaselineComparator(0.2, 0.1).lift).toBe(2);
        expect(payoutExpectedValueCalculator(1, 2, 0.6).breakEvenProbability).toBe(0.5);
        expect(lossProtectionEngine(-1, 5, 0, 3).allowed).toBe(true);
        expect(lossProtectionEngine(-5, 5, 0, 3).allowed).toBe(false);
        const seen = new Set<string>();
        expect(duplicateTradePreventionEngine(seen, 'signal-a').allowed).toBe(true);
        expect(duplicateTradePreventionEngine(seen, 'signal-a').duplicate).toBe(true);
        expect(tradeValidationEngine({ evidenceAccepted: true, quote: 100, payout: 2, stake: 1, maxStake: 2, remainingLossBudget: 5 }).accepted).toBe(true);
        expect(tradeValidationEngine({ evidenceAccepted: true, quote: 100, payout: 2, stake: 1, maxStake: 2, remainingLossBudget: 0.5 }).accepted).toBe(false);
        expect(executionConfirmationEngine({ buy: { contract_id: 123 } }).confirmed).toBe(true);
        expect(independentResultVerificationEngine(123, { contract_id: 123, is_sold: true, status: 'won', profit: 1, exit_tick: 100.09 }, 'DIGITOVER', 2, 2).verified).toBe(true);
        expect(independentResultVerificationEngine(123, { contract_id: 123, is_sold: true, status: 'lost', profit: -1, exit_tick: 100.09 }, 'DIGITOVER', 2, 2).verified).toBe(false);
        expect(independentResultVerificationEngine(123, { contract_id: 123, is_sold: true, status: 'won', profit: 1, exit_tick: 100.07 }, 'DIGITMATCH', 7, 2).verified).toBe(true);
        expect(independentResultVerificationEngine(123, { contract_id: 123, is_sold: true, status: 'won', profit: 1, exit_tick: 100.08 }, 'DIGITMATCH', 7, 2).verified).toBe(false);
    });
    it('requires all validation gates before accepting a fresh candidate', () => {
        const fresh = validateDigitSignal(quotes, 0.01, 'DIGITOVER', 2, 1000, 1000);
        expect(fresh.sampleSize).toBe(80);
        expect(typeof fresh.reason).toBe('string');
        expect(fresh.signalKey).toContain('1000');
        expect(fresh.backtest?.observations).toBe(60);
        expect(fresh.forwardTest?.observations).toBe(1);
        expect(fresh.randomBaseline?.baselineRate).toBeCloseTo(1 / 7);
    });
});
