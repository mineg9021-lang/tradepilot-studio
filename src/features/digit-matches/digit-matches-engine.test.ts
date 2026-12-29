import { analyzeDigits } from "./digit-matches-engine";

describe("analyzeDigits", () => {
  it("ranks all ten digits from a bounded valid sample", () => {
    const sample = Array.from({ length: 100 }, (_, index) => index % 10);
    const result = analyzeDigits(sample);

    expect(result.status).toBe("completed");
    expect(result.candidates).toHaveLength(10);
    expect(result.candidates[0].historicalFrequencyPct).toBe(10);
    expect(result.selectedDigit).toBe(0);
    expect(result.tradeEligible).toBe(false);
  });

  it("rejects samples shorter than the configured minimum", () => {
    const result = analyzeDigits([1, 2, 3], { minTicks: 10 });

    expect(result.status).toBe("invalid-data");
    expect(result.selectedDigit).toBeNull();
    expect(result.candidates).toHaveLength(0);
  });

  it("rejects invalid last digits", () => {
    const result = analyzeDigits([...Array(99).fill(1), 10]);

    expect(result.status).toBe("invalid-data");
    expect(result.reason).toMatch(/invalid last digit/i);
  });

  it("keeps descriptive percentages distinct from the ranking score", () => {
    // Keep the historical share at 60%, while the most recent 30 ticks are all 7s.
    const sample = [...Array(40).fill(2), ...Array(60).fill(7)];
    const result = analyzeDigits(sample, { minTicks: 100, recentWindow: 30 });

    expect(result.candidates.find((item) => item.digit === 7)?.historicalFrequencyPct).toBe(60);
    expect(result.candidates.find((item) => item.digit === 7)?.recentFrequencyPct).toBe(100);
    expect(result.candidates.find((item) => item.digit === 7)?.rankingScore).toBeGreaterThan(0);
    expect(result.tradeEligible).toBe(false);
  });
});
