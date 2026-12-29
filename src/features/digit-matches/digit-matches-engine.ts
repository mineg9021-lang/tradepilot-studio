export type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface DigitCandidate {
  digit: Digit;
  historicalFrequencyPct: number;
  recentFrequencyPct: number;
  lastSeenTicksAgo: number | null;
  repeatCount: number;
  rankingScore: number;
}

export interface DigitAnalysis {
  status: "completed" | "invalid-data";
  reason: string;
  sampleSize: number;
  candidates: DigitCandidate[];
  selectedDigit: Digit | null;
  /** Always false until a separate, out-of-sample validator proves an edge. */
  tradeEligible: false;
}

export interface AnalysisOptions {
  minTicks?: number;
  recentWindow?: number;
}

/**
 * Bounded, deterministic analysis of Deriv tick last-digits.
 *
 * This ranks descriptive patterns only. Historical frequency, recency and
 * repetition are NOT estimates of the next tick's probability. A candidate
 * must never be sent directly to buy() from this module.
 */
export function analyzeDigits(
  digits: readonly number[],
  options: AnalysisOptions = {},
): DigitAnalysis {
  const minTicks = options.minTicks ?? 100;
  const recentWindow = options.recentWindow ?? 30;

  if (
    digits.length < minTicks ||
    digits.some((digit) => !Number.isInteger(digit) || digit < 0 || digit > 9)
  ) {
    return {
      status: "invalid-data",
      reason: digits.length < minTicks
        ? `Need at least ${minTicks} valid ticks; received ${digits.length}.`
        : "Tick data contains an invalid last digit.",
      sampleSize: digits.length,
      candidates: [],
      selectedDigit: null,
      tradeEligible: false,
    };
  }

  const counts = Array<number>(10).fill(0);
  const recent = Array<number>(10).fill(0);
  const lastSeen = Array<number>(10).fill(-1);
  const repeats = Array<number>(10).fill(0);
  const recentStart = Math.max(0, digits.length - recentWindow);

  digits.forEach((digit, index) => {
    counts[digit] += 1;
    lastSeen[digit] = index;
    if (index >= recentStart) recent[digit] += 1;
    if (index > 0 && digits[index - 1] === digit) repeats[digit] += 1;
  });

  const recentSize = digits.length - recentStart;
  const candidates = (Array.from({ length: 10 }, (_, digit) => {
    const historicalFrequencyPct = (counts[digit] / digits.length) * 100;
    const recentFrequencyPct = (recent[digit] / recentSize) * 100;
    const lastSeenTicksAgo = lastSeen[digit] < 0
      ? null
      : digits.length - 1 - lastSeen[digit];

    // A transparent descriptive ranking, not a probability or prediction.
    const deviation = Math.abs(historicalFrequencyPct - 10);
    const recentDeviation = Math.abs(recentFrequencyPct - 10);
    const rankingScore = Number(
      (deviation * 0.65 + recentDeviation * 0.35).toFixed(3),
    );

    return {
      digit: digit as Digit,
      historicalFrequencyPct: Number(historicalFrequencyPct.toFixed(2)),
      recentFrequencyPct: Number(recentFrequencyPct.toFixed(2)),
      lastSeenTicksAgo,
      repeatCount: repeats[digit],
      rankingScore,
    };
  })).sort((a, b) =>
    b.rankingScore - a.rankingScore || a.digit - b.digit,
  );

  return {
    status: "completed",
    reason: "Analysis completed. Candidate ranking is descriptive, not a trade signal.",
    sampleSize: digits.length,
    candidates,
    selectedDigit: candidates[0]?.digit ?? null,
    tradeEligible: false,
  };
}
