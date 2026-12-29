# SNIPER FLASH AI — Digit Matches integration contract

## Scope
Add a Digit Matches workspace immediately after the existing Under 7 workspace/card. Do not alter Over 2, Under 7, the shared Deriv OAuth connection, or existing risk settings.

## Analysis pipeline
1. Subscribe to Deriv ticks for the selected symbol.
2. Collect a finite window (initial default: 100 ticks) with a hard timeout.
3. Extract the last digit from each quote using the existing Deriv precision/formatting utilities; never use floating-point string guesses.
4. Run `analyzeDigits` to show historical frequency, recent frequency, last-seen distance, repetition count and a transparent ranking score for all digits 0–9.
5. Label frequency as historical frequency, ranking as a score, and never present either as next-tick probability.
6. Run a separate walk-forward validator against a random 10% baseline and payout-aware expected value before enabling real purchases. Until it passes, analysis is viewable but purchase is disabled.
7. Expire analysis results after the next tick window or timeout. Never reuse a stale candidate.

## Execution contract (must use existing Deriv service)
- Contract: `DIGITMATCH`; barrier: the selected digit as a string; duration: 1 tick.
- Request a fresh proposal for the exact symbol, stake, currency and barrier.
- Validate proposal response, ask price, payout, account type, risk limits and signal age before purchase.
- Enforce one in-flight purchase with an idempotency guard.
- Confirm purchase from Deriv's buy response; monitor the returned contract id until settlement.
- Record WIN/LOSS and profit only from Deriv's settled contract response.
- On timeout, malformed response, stale data, rejected proposal, or failed risk check: do not buy; show a completed/blocked reason and return to idle.
- No automatic retry of a purchase and no infinite scan loop.

## Safety / rollout
- Demo account only during initial verification.
- One trade at a time; configurable stake, session stop loss, profit target and maximum trade count.
- Do not enable live purchases until forward tests demonstrate calibrated performance after payout and transaction costs.
- A fair independent ten-digit process has a 10% baseline for each digit; historical deviations and repetitions alone do not establish predictive advantage.

## Current implementation in this branch
`src/features/digit-matches/digit-matches-engine.ts` implements bounded descriptive statistics and candidate ranking. It deliberately returns `tradeEligible: false`. UI routing, existing Deriv service integration, proposal/buy lifecycle, settlement journal and end-to-end tests must be connected to the repository's actual app modules before this feature can be called complete or deployed.
