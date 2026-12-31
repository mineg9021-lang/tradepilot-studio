export type DirectionalCandle = { open: number; high: number; low: number; close: number; epoch?: number };
export type DirectionalEntry = {
    direction: 'up' | 'down';
    ready: boolean;
    pattern: 'bullish-engulfing' | 'bearish-engulfing' | 'two-bullish' | 'two-bearish' | 'none';
    pullbackTicks: number;
    reason: string;
};

const isBullishPattern = (pattern: DirectionalEntry['pattern']) =>
    pattern === 'bullish-engulfing' || pattern === 'two-bullish';
const isBearishPattern = (pattern: DirectionalEntry['pattern']) =>
    pattern === 'bearish-engulfing' || pattern === 'two-bearish';

/** Detects a pattern only from completed candles; it never infers an entry from old ticks. */
export const analyzeDirectionalCandlePattern = (rawCandles: DirectionalCandle[]): DirectionalEntry => {
    const candles = rawCandles
        .filter(c => [c.open, c.high, c.low, c.close].every(Number.isFinite))
        .slice(-4);
    if (candles.length < 2) {
        return { direction: 'down', ready: false, pattern: 'none', pullbackTicks: 0, reason: 'Waiting for at least two completed candles.' };
    }

    const [previous, latest] = candles.slice(-2);
    const bullishEngulfing = previous.close < previous.open && latest.close > latest.open
        && latest.open <= previous.close && latest.close >= previous.open;
    const bearishEngulfing = previous.close > previous.open && latest.close < latest.open
        && latest.open >= previous.close && latest.close <= previous.open;
    const twoBullish = previous.close > previous.open && latest.close > latest.open;
    const twoBearish = previous.close < previous.open && latest.close < latest.open;
    const pattern: DirectionalEntry['pattern'] = bullishEngulfing ? 'bullish-engulfing'
        : bearishEngulfing ? 'bearish-engulfing'
        : twoBullish ? 'two-bullish'
        : twoBearish ? 'two-bearish'
        : 'none';

    if (isBearishPattern(pattern)) {
        return { direction: 'down', ready: false, pattern, pullbackTicks: 0, reason: 'Bearish completed-candle pattern found. Waiting for fresh upward ticks before Fall.' };
    }
    if (isBullishPattern(pattern)) {
        return { direction: 'up', ready: false, pattern, pullbackTicks: 0, reason: 'Bullish completed-candle pattern found. Waiting for fresh downward ticks before Rise.' };
    }
    return { direction: 'down', ready: false, pattern: 'none', pullbackTicks: 0, reason: 'No qualifying two-candle bullish or bearish pattern.' };
};

/** Confirms two consecutive counter-trend movements from a supplied fresh tick sequence. */
export const confirmDirectionalPullback = (
    patternEntry: DirectionalEntry,
    rawTicks: number[]
): DirectionalEntry => {
    if (patternEntry.pattern === 'none') return patternEntry;
    const ticks = rawTicks.filter(Number.isFinite);
    if (ticks.length < 3) {
        return { ...patternEntry, ready: false, pullbackTicks: 0, reason: patternEntry.direction === 'down'
            ? 'Bearish pattern found. Waiting for two fresh upward tick movements before Fall.'
            : 'Bullish pattern found. Waiting for two fresh downward tick movements before Rise.' };
    }
    const [a, b, c] = ticks.slice(-3);
    const confirmed = patternEntry.direction === 'down' ? b > a && c > b : b < a && c < b;
    return {
        ...patternEntry,
        ready: confirmed,
        pullbackTicks: confirmed ? 2 : 0,
        reason: confirmed
            ? patternEntry.direction === 'down'
                ? 'Bearish candle pattern confirmed; two fresh upward pullback ticks confirmed. Fall entry is ready.'
                : 'Bullish candle pattern confirmed; two fresh downward pullback ticks confirmed. Rise entry is ready.'
            : patternEntry.direction === 'down'
                ? 'Bearish pattern found; the required two consecutive upward ticks have not occurred. No Fall entry.'
                : 'Bullish pattern found; the required two consecutive downward ticks have not occurred. No Rise entry.',
    };
};

/** Backward-compatible combined analyzer for deterministic strategy tests. */
export const analyzeDirectionalCandleEntry = (rawCandles: DirectionalCandle[], rawTicks: number[]): DirectionalEntry =>
    confirmDirectionalPullback(analyzeDirectionalCandlePattern(rawCandles), rawTicks);
