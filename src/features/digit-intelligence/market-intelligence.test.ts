import { analyzeMarketTicks, digitFromQuote } from './market-intelligence';

describe('digitFromQuote', () => {
  it('extracts the final decimal digit using the market precision', () => {
    expect(digitFromQuote(123.45, 0.01)).toBe(5);
    expect(digitFromQuote(123.4, 1)).toBe(4);
  });
  it('rejects non-finite quotes', () => expect(digitFromQuote(Number.NaN, 2)).toBeNull());
});

describe('analyzeMarketTicks', () => {
  const ticks = Array.from({length: 120}, (_,i) => ({
    quote: 100 + i * 0.1, epoch: i, digit: i % 10,
  }));
  it('returns all ten rolling digit metrics and a descriptive candidate', () => {
    const result = analyzeMarketTicks(ticks, 'DIGITEVEN');
    expect(result.digits).toHaveLength(10);
    expect(result.sampleSize).toBe(120);
    expect(result.candidateDigit).not.toBeNull();
    expect(result.strategyHitRate).toBeCloseTo(49.58, 1);
    expect(result.transitionMatrix).toHaveLength(10);
    expect(result.transitionMatrix.flat().reduce((sum, value) => sum + value, 0)).toBe(119);
  });
  it('measures direction contracts from consecutive real quotes', () => {
    const result = analyzeMarketTicks(ticks, 'CALL');
    expect(result.strategyHitRate).toBe(100);
    expect(result.momentum).toBe('UP');
  });
  it('does not invent a strategy rate without observations', () => {
    const result = analyzeMarketTicks([], 'DIGITMATCH');
    expect(result.strategyHitRate).toBeNull();
    expect(result.candidateDigit).toBeNull();
  });
});
