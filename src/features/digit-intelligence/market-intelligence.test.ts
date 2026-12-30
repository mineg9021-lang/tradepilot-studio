import { analyzeMarketTicks, digitFromQuote, recommendDigitFromTransitions } from './market-intelligence';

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
  it('evaluates end-between and end-outside from observed final digits', () => {
    const sample = [2, 4, 7, 8, 9].map((digit, i) => ({ quote: 10 + i, epoch: i, digit }));
    expect(analyzeMarketTicks(sample, 'DIGITRANGE', 3, 5, 7).strategyHitRate).toBeCloseTo(50);
    expect(analyzeMarketTicks(sample, 'DIGITOUTSIDE', 3, 5, 7).strategyHitRate).toBeCloseTo(50);
  });
  it('does not invent a strategy rate without observations', () => {
    const result = analyzeMarketTicks([], 'DIGITRANGE');
    expect(result.strategyHitRate).toBeNull();
    expect(result.candidateDigit).toBeNull();
  });
});


describe('recommendDigitFromTransitions', () => {
  it('returns one recommended digit only when historical conditional rate clears the threshold', () => {
    const digits = Array.from({length: 1000}, (_, i) => i === 999 ? 6 : (i % 10 === 6 ? (i % 10) : (i % 10)));
    let seen = 0;
    for (let i = 0; i < digits.length - 1; i++) {
      if (digits[i] === 6) {
        digits[i + 1] = seen++ < 80 ? 7 : 2;
      }
    }
    digits[999] = 6;
    const ticks = digits.map((digit, i) => ({ quote: 100 + i / 100, epoch: i, digit }));
    const result = recommendDigitFromTransitions(ticks, 80, 30);
    expect(result.digit).not.toBeNull();
    expect(result.observedDigit).not.toBeNull();
    expect(result.qualified).toBe(true);
    expect(result.historicalRate).toBeGreaterThanOrEqual(80);
    expect(result.support).toBeGreaterThanOrEqual(30);
  });

  it('does not recommend when evidence is below the high-confidence threshold', () => {
    // Use a deterministic pseudo-random sequence so no prior digit has an artificially
    // perfect next-digit transition rate (the old arithmetic fixture did).
    let state = 0x12345678;
    const digits = Array.from({ length: 1000 }, () => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) % 10;
    });
    const ticks = digits.map((digit, i) => ({ quote: 100 + i / 100, epoch: i, digit }));
    const result = recommendDigitFromTransitions(ticks, 80, 30);
    expect(result.qualified).toBe(false);
    expect(result.digit).toBeNull();
  });

  it('waits for a full historical sample', () => {
    const ticks = Array.from({length: 999}, (_, i) => ({ quote: 100 + i / 100, epoch: i, digit: i % 10 }));
    expect(recommendDigitFromTransitions(ticks).digit).toBeNull();
  });
});
