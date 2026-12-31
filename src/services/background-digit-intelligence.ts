/**
 * Background digit intelligence pipeline. All inputs are quotes fetched from Deriv.
 * Scores are descriptive quality filters, never predictions or win probabilities.
 */
export type IntelligenceContract = 'DIGITOVER' | 'DIGITUNDER' | 'DIGITEVEN' | 'DIGITODD' | 'DIGITMATCH' | 'CALL' | 'PUT';
export type IntelligenceReport = {
    accepted: boolean;
    reason: string;
    latestDigit: number;
    sampleSize: number;
    targetShare: number;
    recentTargetShare: number;
    uniqueRecentDigits: number;
    repetitionRun: number;
    marketDirection: 'up' | 'down' | 'sideways';
    rankScore: number;
    signalKey: string;
    selectedDigits?: number[];
    illustrativeSequence?: number[];
    repetitionPatterns?: { run: number; repeatedPairs: number; unique: number; alternating: boolean; cycleLength: number; longestRun: number };
    digitCandidates?: number[];
    backtest?: { observations: number; hits: number; hitRate: number };
    forwardTest?: { observations: number; matched: number; matchRate: number };
    randomBaseline?: { baselineRate: number; observedRate: number; lift: number };
    candidateRanking?: { digit: number; count: number; recentCount: number; recency: number; score: number }[];
    digitDistribution?: { digit: number; count: number }[];
    selectionConfidence?: { score: number; label: 'INSUFFICIENT' | 'LOW' | 'MODERATE' | 'STRONG'; isProbability: false };
    patternComparison?: { alternating: boolean; cycleLength: number; repeatedPairs: number; unique: number; changedFromPreviousWindow: number };
};

export const digitFetchingEngine = (quotes: number[], maxTicks = 80) =>
    quotes.filter(value => Number.isFinite(Number(value))).slice(-maxTicks).map(Number);

export const digitProcessingEngine = (quotes: number[], pipSize: number) => {
    const decimals = Math.max(0, Math.min(8, Number.isInteger(pipSize) ? pipSize : Number.isFinite(pipSize) && pipSize > 0 ? Math.round(-Math.log10(pipSize)) : 2));
    return digitFetchingEngine(quotes).map(quote => Number(quote.toFixed(decimals).replace('.', '').slice(-1)))
        .filter(digit => Number.isInteger(digit) && digit >= 0 && digit <= 9);
};

export const digitRecognitionEngine = (digits: number[]) => digits.filter(digit => Number.isInteger(digit) && digit >= 0 && digit <= 9);

export const repetitionPatternEngine = (digits: number[]) => {
    const clean = digitRecognitionEngine(digits);
    let run = 0;
    const last = clean[clean.length - 1];
    for (let index = clean.length - 1; index >= 0 && clean[index] === last; index -= 1) run += 1;
    let repeatedPairs = 0;
    let longestRun = 0;
    let currentRun = 0;
    for (let index = 0; index < clean.length; index += 1) {
        if (index > 0 && clean[index] === clean[index - 1]) repeatedPairs += 1;
        currentRun = index > 0 && clean[index] === clean[index - 1] ? currentRun + 1 : 1;
        longestRun = Math.max(longestRun, currentRun);
    }
    const recent = clean.slice(-12);
    const alternating = recent.length >= 6 && recent.every((digit, index) => index < 2 || digit === recent[index % 2]);
    let cycleLength = 0;
    for (let period = 2; period <= 5 && period * 2 <= recent.length; period += 1) {
        const tail = recent.slice(-period * 2);
        if (tail.every((digit, index) => digit === tail[index % period])) { cycleLength = period; break; }
    }
    return { run, repeatedPairs, unique: new Set(recent).size, alternating, cycleLength, longestRun };
};

/**
 * Ranks observed digits from a rolling sample. Frequency, recency and repetition
 * are descriptive statistics only; this is not a forecast or win-probability model.
 */
export const dynamicDigitSelectionEngine = (
    digitsInput: number[],
    eligibleDigits: number[] = Array.from({ length: 10 }, (_, digit) => digit),
    sequenceLength = 10
) => {
    const digits = digitRecognitionEngine(digitsInput).slice(-80);
    const allowed = Array.from(new Set(eligibleDigits.filter(digit => Number.isInteger(digit) && digit >= 0 && digit <= 9)));
    const patterns = repetitionPatternEngine(digits);
    const recent = digits.slice(-20);
    const candidates = allowed.map(digit => {
        const count = digits.filter(value => value === digit).length;
        const recentCount = recent.filter(value => value === digit).length;
        const lastSeen = digits.lastIndexOf(digit);
        const recency = lastSeen < 0 ? 0 : (lastSeen + 1) / Math.max(1, digits.length);
        const repeatPenalty = digit === digits[digits.length - 1] ? Math.max(0, patterns.run - 1) * 4 : 0;
        const score = (digits.length ? count / digits.length : 0) * 55 +
            (recent.length ? recentCount / recent.length : 0) * 30 + recency * 15 - repeatPenalty;
        return { digit, count, recentCount, recency: Number(recency.toFixed(3)), score: Number(score.toFixed(3)) };
    }).sort((a, b) => b.score - a.score || b.recentCount - a.recentCount || a.digit - b.digit);
    return candidates.slice(0, Math.max(1, Math.min(10, Math.floor(sequenceLength))));
};

/** Explicit candidate-ranking layer; scores are descriptive, not future-digit probabilities. */
export const candidateDigitRankingEngine = (digits: number[], eligibleDigits: number[]) =>
    dynamicDigitSelectionEngine(digits, eligibleDigits, eligibleDigits.length);

/** Stable rotation of a ranked candidate list for UI/workflow fairness; never overrides contract eligibility. */
export const digitRotationController = (ranked: { digit: number; score: number }[], previousDigit?: number) => {
    const ordered = [...ranked];
    if (ordered.length < 2 || previousDigit === undefined) return ordered;
    const nextIndex = ordered.findIndex(item => item.digit !== previousDigit);
    return nextIndex > 0 ? [...ordered.slice(nextIndex), ...ordered.slice(0, nextIndex)] : ordered;
};

/** Compare the latest pattern window with the preceding window without forecasting the next tick. */
export const patternComparisonEngine = (digitsInput: number[]) => {
    const digits = digitRecognitionEngine(digitsInput).slice(-24);
    const recent = digits.slice(-12);
    const previous = digits.slice(-24, -12);
    const currentPattern = repetitionPatternEngine(recent);
    const previousPattern = repetitionPatternEngine(previous);
    const changedFromPreviousWindow = previous.length
        ? Math.abs(currentPattern.repeatedPairs - previousPattern.repeatedPairs) +
          Math.abs(currentPattern.unique - previousPattern.unique) +
          Math.abs(currentPattern.longestRun - previousPattern.longestRun)
        : 0;
    return { alternating: currentPattern.alternating, cycleLength: currentPattern.cycleLength,
        repeatedPairs: currentPattern.repeatedPairs, unique: currentPattern.unique, changedFromPreviousWindow };
};

/** A transparent descriptive quality index. It is explicitly not a probability or forecast. */
export const selectionConfidenceEvaluator = (input: {
    sampleSize: number; targetShare: number; recentTargetShare: number; uniqueRecentDigits: number;
    repetitionRun: number; accepted: boolean; rankScore: number;
}) => {
    const coverage = Math.min(1, Math.max(0, input.sampleSize) / 80);
    const agreement = Math.min(1, Math.max(0, (input.targetShare + input.recentTargetShare) / 2));
    const diversity = Math.min(1, Math.max(0, input.uniqueRecentDigits) / 10);
    const repetitionPenalty = Math.min(1, Math.max(0, input.repetitionRun - 1) / 5);
    const score = Math.round(Math.max(0, Math.min(100, (coverage * 30 + agreement * 35 + diversity * 20 +
        Math.min(1, Math.max(0, input.rankScore) / 100) * 15) * (1 - repetitionPenalty))));
    const label = !input.accepted || input.sampleSize < 30 ? 'INSUFFICIENT' as const
        : score >= 75 ? 'STRONG' as const : score >= 55 ? 'MODERATE' as const : 'LOW' as const;
    return { score, label, isProbability: false as const };
};

/** Final execution filter: only accepted evidence can reach proposal/purchase validation. */
export const signalQualityFilter = (input: {
    accepted: boolean; sampleSize: number; latestDigit: number; selectionConfidence: number;
    repetitionRun: number; patternConflict: boolean;
}) => ({
    accepted: input.accepted && input.sampleSize >= 30 && input.latestDigit >= 0 &&
        input.selectionConfidence >= 55 && input.repetitionRun <= 2 && !input.patternConflict,
    reason: !input.accepted ? 'Base evidence validation failed.'
        : input.sampleSize < 30 ? 'Insufficient sample coverage.'
        : input.latestDigit < 0 ? 'No recognised final digit.'
        : input.selectionConfidence < 55 ? 'Selection quality is below the execution threshold.'
        : input.repetitionRun > 2 ? 'Excessive repeated-digit run.'
        : input.patternConflict ? 'Conflicting repetition pattern.'
        : 'Signal quality passed.',
});

/** Human-readable ordered illustration of the current rolling digit ranking. */
export const illustrativeDigitSequenceEngine = (
    digits: number[],
    eligibleDigits: number[] = Array.from({ length: 10 }, (_, digit) => digit),
    sequenceLength = 7
) => dynamicDigitSelectionEngine(digits, eligibleDigits, sequenceLength).map(candidate => candidate.digit);

export const digitPickerAlgorithmEngine = (digits: number[]) => {
    const counts = Array.from({ length: 10 }, (_, digit) => digits.filter(value => value === digit).length);
    return counts.map((count, digit) => ({ digit, count })).sort((a, b) => b.count - a.count || a.digit - b.digit);
};

export const detectionPatternEngine = (digits: number[]) => {
    const recent = digits.slice(-12);
    const alternating = recent.length >= 6 && recent.every((digit, index) => index < 2 || digit === recent[index % 2]);
    return { alternating, transitions: recent.slice(1).filter((digit, index) => digit !== recent[index]).length };
};

export const dataProcessingEngine = (quotes: number[]) => {
    const clean = digitFetchingEngine(quotes);
    const unique = clean.length > 1 ? new Set(clean.slice(-12)).size : clean.length;
    const steps = clean.slice(-12).slice(1).map((value, index) => value - clean.slice(-12)[index]);
    const delta = steps.length ? steps.reduce((sum, value) => sum + value, 0) : 0;
    const direction: IntelligenceReport['marketDirection'] = delta > 0 ? 'up' : delta < 0 ? 'down' : 'sideways';
    return { clean, unique, direction };
};

export const digitSelectionEngine = (digits: number[], contract: IntelligenceContract, barrier: number) => {
    const latest = digits[digits.length - 1] ?? -1;
    return latest >= 0 && ((contract === 'DIGITOVER' && latest > barrier) || (contract === 'DIGITUNDER' && latest < barrier) || (contract === 'DIGITEVEN' && latest % 2 === 0) || (contract === 'DIGITODD' && latest % 2 === 1) || !['DIGITOVER', 'DIGITUNDER', 'DIGITEVEN', 'DIGITODD'].includes(contract)) ? latest : null;
};

export const marketStrengthAnalysisEngine = (targetShare: number, recentTargetShare: number, uniqueRecentDigits: number, repetitionRun: number) => ({
    targetShare, recentTargetShare, uniqueRecentDigits, repetitionRun,
    score: recentTargetShare * 40 + uniqueRecentDigits * 3 - repetitionRun * 5,
    strong: recentTargetShare >= 0.5 && uniqueRecentDigits >= 5 && repetitionRun <= 2,
});

export const signalValidationEngine = (checks: { complete: boolean; fresh: boolean; latestMatches: boolean; consistent: boolean; diverse: boolean; noExcessiveRepeat: boolean; noConflictingPattern: boolean }) => ({
    accepted: Object.values(checks).every(Boolean), checks,
});

export const marketRankingEngine = <T extends { validation: { rankScore: number } }>(markets: T[]) => [...markets].sort((a, b) => b.validation.rankScore - a.validation.rankScore);

export const executionReadinessEngine = (report: Pick<IntelligenceReport, 'accepted' | 'sampleSize' | 'latestDigit'>) => report.accepted && report.sampleSize >= 30 && report.latestDigit >= 0;

const targetMatches = (digit: number, contract: IntelligenceContract, barrier: number) => {
    if (contract === 'DIGITOVER') return digit > barrier;
    if (contract === 'DIGITUNDER') return digit < barrier;
    if (contract === 'DIGITEVEN') return digit % 2 === 0;
    if (contract === 'DIGITODD') return digit % 2 === 1;
    return true;
};

export const validateDigitSignal = (
    quotesInput: number[],
    pipSize: number,
    contract: IntelligenceContract,
    barrier = contract === 'DIGITUNDER' ? 7 : 2,
    latestEpoch: number | null = null,
    nowEpoch = Math.floor(Date.now() / 1000),
    maxTicks = 80,
    entryDigits?: number[]
): IntelligenceReport => {
    const quotes = digitFetchingEngine(quotesInput, maxTicks);
    const digits = digitRecognitionEngine(digitProcessingEngine(quotes, pipSize));
    const latestDigit = digits[digits.length - 1] ?? -1;
    const patterns = repetitionPatternEngine(digits);
    const detected = detectionPatternEngine(digits);
    const processed = dataProcessingEngine(quotes);
    const picked = digitPickerAlgorithmEngine(digits);
    const eligibleDigits = contract === 'DIGITOVER' ? [3, 4, 5, 6, 7, 8, 9]
        : contract === 'DIGITUNDER' ? [0, 1, 2, 3, 4, 5, 6]
        : contract === 'DIGITEVEN' ? [0, 2, 4, 6, 8]
        : contract === 'DIGITODD' ? [1, 3, 5, 7, 9]
        : Array.from({ length: 10 }, (_, digit) => digit);
    const candidateRanking = candidateDigitRankingEngine(digits, eligibleDigits);
    const rotatedCandidates = digitRotationController(candidateRanking, latestDigit);
    const selectedDigits = rotatedCandidates.map(candidate => candidate.digit);
    const illustrativeSequence = illustrativeDigitSequenceEngine(digits, eligibleDigits, Math.min(7, eligibleDigits.length));
    const targetCount = digits.filter(digit => targetMatches(digit, contract, barrier)).length;
    const recent = digits.slice(-12);
    const recentTargetCount = recent.filter(digit => targetMatches(digit, contract, barrier)).length;
    const targetShare = digits.length ? targetCount / digits.length : 0;
    const recentTargetShare = recent.length ? recentTargetCount / recent.length : 0;
    const stale = latestEpoch === null || !Number.isFinite(latestEpoch) || nowEpoch - latestEpoch > 15 || latestEpoch > nowEpoch + 2;
    const complete = digits.length === maxTicks;
    // Entry eligibility is separate from contract settlement: Over 2 may trigger on 1 or 2,
    // while the purchased DIGITOVER contract still wins only when its expiry digit is > 2.
    const latestMatches = latestDigit >= 0 && (entryDigits ? entryDigits.includes(latestDigit) : targetMatches(latestDigit, contract, barrier));
    const consistent = recent.length === 12 && recentTargetShare >= 0.5;
    const diverse = patterns.unique >= 5;
    const noExcessiveRepeat = patterns.run <= 2;
    const noConflictingPattern = !detected.alternating;
    const marketStrength = marketStrengthAnalysisEngine(targetShare, recentTargetShare, patterns.unique, patterns.run);
    const validation = signalValidationEngine({ complete, fresh: !stale, latestMatches, consistent, diverse, noExcessiveRepeat, noConflictingPattern });
    // `latestMatches` above is the single entry-trigger gate. Re-checking the latest
    // digit with `digitSelectionEngine` here would silently re-apply the contract's
    // settlement condition and reject configured Over 2 entry digits 1 or 2.
    // Settlement remains independently verified from Deriv's expiry digit after purchase.
    const baseAccepted = validation.accepted && marketStrength.strong;
    const confidence = selectionConfidenceEvaluator({ sampleSize: digits.length, targetShare, recentTargetShare, uniqueRecentDigits: patterns.unique, repetitionRun: patterns.run, accepted: baseAccepted, rankScore: marketStrength.score });
    const patternComparison = patternComparisonEngine(digits);
    const quality = signalQualityFilter({ accepted: baseAccepted, sampleSize: digits.length, latestDigit, selectionConfidence: confidence.score, repetitionRun: patterns.run, patternConflict: patternComparison.alternating });
    const accepted = quality.accepted;
    const reason = !complete ? `Incomplete live sample: ${digits.length}/${maxTicks} ticks.`
        : stale ? 'Rejected stale or undated market data.'
        : !latestMatches ? `Latest digit ${latestDigit} does not satisfy the configured entry trigger.`
        : !consistent ? 'Recent ticks do not agree with the historical target distribution.'
        : !diverse ? 'Recent digit diversity is too low.'
        : !noExcessiveRepeat ? 'Repeated-digit run is too long.'
        : !noConflictingPattern ? 'Conflicting alternating pattern detected.'
        : !quality.accepted ? quality.reason
        : 'All configured data-quality and signal-agreement gates passed.';
    const dynamicRank = dynamicDigitSelectionEngine(digits, eligibleDigits, eligibleDigits.length)[0]?.score ?? 0;
    const rankScore = accepted ? marketStrength.score + (Math.min(processed.clean.length, maxTicks) / maxTicks * 10) + (picked[0]?.count ?? 0) * 0.05 + dynamicRank * 0.1 : 0;
    // Research diagnostics are computed from this bounded sample only; none of these
    // functions can request a proposal or place a contract.
    const backtest = backtestingEngine(digits, eligibleDigits);
    const forwardTest = forwardTestingEngine(digits, eligibleDigits);
    const randomBaseline = randomBaselineComparator(backtest.hitRate, eligibleDigits.length ? 1 / eligibleDigits.length : 0.1);
    return {
        accepted, reason, latestDigit, sampleSize: digits.length, targetShare, recentTargetShare,
        uniqueRecentDigits: patterns.unique, repetitionRun: patterns.run,
        marketDirection: processed.direction, rankScore, digitCandidates: selectedDigits,
        selectedDigits, illustrativeSequence, repetitionPatterns: patterns,
        backtest, forwardTest, randomBaseline, candidateRanking, digitDistribution: picked, selectionConfidence: confidence, patternComparison,
        signalKey: `${latestEpoch ?? 'undated'}:${quotes[quotes.length - 1] ?? 'no-quote'}:${latestDigit}`,
    };
};


/** Sniper timing gate: require an accepted, fresh, complete snapshot before proposing. */
export const sniperTimingAnalysisEngine = (
    report: Pick<IntelligenceReport, 'accepted' | 'sampleSize' | 'latestDigit' | 'signalKey'>,
    nowEpoch = Math.floor(Date.now() / 1000)
) => {
    const epoch = Number(String(report.signalKey).split(':')[0]);
    const fresh = Number.isFinite(epoch) && epoch > 0 && nowEpoch - epoch <= 15 && epoch <= nowEpoch + 2;
    const ready = report.accepted && report.sampleSize >= 30 && report.latestDigit >= 0 && fresh;
    return { ready, fresh, reason: !report.accepted ? 'Signal quality gate rejected this snapshot.' : !fresh ? 'Tick snapshot is stale; wait for a fresh tick.' : !ready ? 'Insufficient complete data for sniper timing.' : 'Fresh tick timing passed.' };
};

/** Sniper target gate: score the target distribution and recent agreement independently. */
export const sniperTargetAnalysisEngine = (
    report: Pick<IntelligenceReport, 'accepted' | 'targetShare' | 'recentTargetShare' | 'uniqueRecentDigits' | 'repetitionRun' | 'rankScore'>
) => {
    const ready = report.accepted && report.targetShare >= 0.5 && report.recentTargetShare >= 0.5 &&
        report.uniqueRecentDigits >= 5 && report.repetitionRun <= 2 && report.rankScore > 0;
    return { ready, score: report.rankScore, reason: ready ? 'Target distribution and recent agreement passed.' : 'Target distribution or recent agreement is below the execution threshold.' };
};


/** Walk-forward historical replay. It evaluates a ranking rule against later observed ticks; it never sends orders. */
export const backtestingEngine = (digitsInput: number[], eligibleDigits: number[]) => {
    const digits = digitRecognitionEngine(digitsInput).slice(-250);
    let observations = 0;
    let hits = 0;
    for (let index = 20; index < digits.length; index += 1) {
        const ranked = dynamicDigitSelectionEngine(digits.slice(Math.max(0, index - 20), index), eligibleDigits, 1);
        if (!ranked.length) continue;
        observations += 1;
        if (digits[index] === ranked[0].digit) hits += 1;
    }
    return { observations, hits, hitRate: observations ? hits / observations : 0 };
};

/** Forward evaluation records new live tick outcomes only; this function has no trading/API capability. */
export const forwardTestingEngine = (digitsInput: number[], eligibleDigits: number[]) => {
    const digits = digitRecognitionEngine(digitsInput).slice(-80);
    const ranked = dynamicDigitSelectionEngine(digits.slice(0, -1), eligibleDigits, 1);
    const observations = digits.length > 1 && ranked.length ? 1 : 0;
    const matched = observations && digits[digits.length - 1] === ranked[0].digit ? 1 : 0;
    return { observations, matched, matchRate: observations ? matched / observations : 0 };
};

/** Compare a measured sample hit rate with a caller-supplied random baseline; not a significance test. */
export const randomBaselineComparator = (observedRate: number, baselineRate: number) => ({
    baselineRate,
    observedRate,
    lift: baselineRate > 0 ? observedRate / baselineRate : 0,
});

/** Deriv payout math. payout is gross return including returned stake. */
export const payoutExpectedValueCalculator = (stake: number, payout: number, estimatedWinRate: number) => {
    const valid = Number.isFinite(stake) && stake > 0 && Number.isFinite(payout) && payout > stake &&
        Number.isFinite(estimatedWinRate) && estimatedWinRate >= 0 && estimatedWinRate <= 1;
    const breakEvenProbability = valid ? stake / payout : 1;
    const expectedValue = valid ? estimatedWinRate * (payout - stake) - (1 - estimatedWinRate) * stake : NaN;
    return { valid, breakEvenProbability, expectedValue, estimatedWinRate, isPositive: valid && expectedValue > 0 };
};

export const lossProtectionEngine = (sessionProfit: number, stopLoss: number, consecutiveLosses: number, maxConsecutiveLosses: number) => ({
    allowed: Number.isFinite(sessionProfit) && Number.isFinite(stopLoss) && stopLoss > 0 &&
        sessionProfit > -stopLoss && consecutiveLosses < maxConsecutiveLosses,
    stopLossReached: sessionProfit <= -stopLoss,
    consecutiveLimitReached: consecutiveLosses >= maxConsecutiveLosses,
});

/** In-memory per-session duplicate guard. A key is reserved once and never silently reused. */
export const duplicateTradePreventionEngine = (seenKeys: Set<string>, signalKey: string) => {
    if (!signalKey || seenKeys.has(signalKey)) return { allowed: false, duplicate: true };
    seenKeys.add(signalKey);
    return { allowed: true, duplicate: false };
};

export const tradeValidationEngine = (input: {
    evidenceAccepted: boolean; quote: number; payout: number; stake: number; maxStake: number; remainingLossBudget: number;
}) => {
    const checks = {
        evidence: input.evidenceAccepted,
        quote: Number.isFinite(input.quote) && input.quote > 0,
        payout: Number.isFinite(input.payout) && input.payout > input.stake,
        stake: Number.isFinite(input.stake) && input.stake > 0 && input.stake <= input.maxStake,
        lossBudget: Number.isFinite(input.remainingLossBudget) && input.remainingLossBudget >= input.stake,
    };
    return { accepted: Object.values(checks).every(Boolean), checks };
};

export const executionConfirmationEngine = (response: any) => {
    const contractId = Number(response?.buy?.contract_id);
    return { confirmed: Number.isSafeInteger(contractId) && contractId > 0, contractId };
};

export const independentResultVerificationEngine = (
    expectedContractId: number,
    contract: any,
    contractType?: IntelligenceContract,
    barrier = 2,
    pipSize = 2
) => {
    const actualId = Number(contract?.contract_id);
    const profit = Number(contract?.profit);
    const exitQuote = Number(contract?.exit_tick ?? contract?.exit_tick_display ?? contract?.exit_spot);
    const hasExitQuote = Number.isFinite(exitQuote);
    const exitDigit = hasExitQuote ? digitProcessingEngine([exitQuote], pipSize)[0] : -1;
    const status = String(contract?.status ?? '').toLowerCase();
    const reportedWon = status === 'won' || (status !== 'lost' && profit > 0);
    let outcomeMatches = Number.isFinite(profit) && (profit === 0 || (reportedWon ? profit > 0 : profit < 0));
    if (exitDigit >= 0 && contractType === 'DIGITOVER') outcomeMatches = outcomeMatches && ((exitDigit > barrier) === (profit > 0));
    if (exitDigit >= 0 && contractType === 'DIGITUNDER') outcomeMatches = outcomeMatches && ((exitDigit < barrier) === (profit > 0));
    if (exitDigit >= 0 && contractType === 'DIGITEVEN') outcomeMatches = outcomeMatches && ((exitDigit % 2 === 0) === (profit > 0));
    if (exitDigit >= 0 && contractType === 'DIGITODD') outcomeMatches = outcomeMatches && ((exitDigit % 2 === 1) === (profit > 0));
    if (exitDigit >= 0 && contractType === 'DIGITMATCH') outcomeMatches = outcomeMatches && ((exitDigit === barrier) === (profit > 0));
    const verified = actualId === expectedContractId && Boolean(contract?.is_sold) &&
        Number.isFinite(profit) && hasExitQuote && outcomeMatches;
    return { verified, contractIdMatches: actualId === expectedContractId, settled: Boolean(contract?.is_sold), hasProfit: Number.isFinite(profit), hasExitQuote, exitDigit, outcomeMatches };
};
