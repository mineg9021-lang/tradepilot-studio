import { analyzeDigits, extractLastDigit, DigitObservation } from './digit-analysis-engines';

describe('digit analysis engines', () => {
    it('extracts the final displayed decimal digit using quote precision', () => {
        expect(extractLastDigit('123.456', 3)).toBe(6);
        expect(extractLastDigit('123.450', 3)).toBe(0);
        expect(extractLastDigit('invalid', 2)).toBeNull();
    });

    it('reports frequencies and repeated/alternating patterns from observations', () => {
        const observations: DigitObservation[] = [1, 2, 1, 2, 1, 2, 1, 2].map((digit, index) => ({
            digit, quote: `100.${index}`, epoch: index,
        }));
        const result = analyzeDigits(observations);
        expect(result.frequencies.find(item => item.digit === 1)?.count).toBe(4);
        expect(result.patterns.some(pattern => pattern.kind === 'alternating')).toBe(true);
        expect(result.decision).toBe('insufficient-data');
        expect(result.selectedDigit).toBeNull();
    });

    it('does not manufacture a selection when historical scores are close', () => {
        const observations: DigitObservation[] = Array.from({ length: 40 }, (_, index) => ({
            digit: index % 10, quote: `100.${index}`, epoch: index,
        }));
        const result = analyzeDigits(observations);
        expect(result.decision).toBe('no-clear-selection');
        expect(result.selectedDigit).toBeNull();
    });
});
