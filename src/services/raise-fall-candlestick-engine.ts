export type DirectionalCandle = { open: number; high: number; low: number; close: number; epoch?: number };
export type DirectionalEntry = {
    direction: 'up' | 'down';
    ready: boolean;
    pattern: 'bullish-engulfing' | 'bearish-engulfing' | 'two-bullish' | 'two-bearish' | 'none';
    pullbackTicks: number;
    reason: string;
};

/**
 * Directional entries require a completed two-candle pattern and a 2–3 tick
 * counter-trend pullback. These are confirmation rules, not a prediction.
 */
export const analyzeDirectionalCandleEntry = (
    rawCandles: DirectionalCandle[],
    rawTicks: number[]
): DirectionalEntry => {
    const candles = rawCandles
        .filter(c => [c.open, c.high, c.low, c.close].every(Number.isFinite))
        .slice(-4);
    const ticks = rawTicks.filter(Number.isFinite).slice(-4);
    if (candles.length < 2 || ticks.length < 3) {
        return { direction: 'down', ready: false, pattern: 'none', pullbackTicks: 0, reason: 'Waiting for at least two completed candles and three fresh ticks.' };
    }

    const [previous, latest] = candles.slice(-2);
    const bullishEngulfing = previous.close < previous.open && latest.close > latest.open
        && latest.open <= previous.close && latest.close >= previous.open;
    const bearishEngulfing = previous.close > previous.open && latest.close < latest.open
        && latest.open >= previous.close && latest.close <= previous.open;
    const twoBullish = previous.close > previous.open && latest.close > latest.open;
    const twoBearish = previous.close < previous.open && latest.close < latest.open;

    const pattern = bullishEngulfing ? 'bullish-engulfing'
        : bearishEngulfing ? 'bearish-engulfing'
        : twoBullish ? 'two-bullish'
        : twoBearish ? 'two-bearish'
        : 'none';

    const [a, b, c] = ticks.slice(-3);
    const risingTicks = b > a && c > b;
    const fallingTicks = b < a && c < b;
    if (pattern === 'bearish-engulfing' || pattern === 'two-bearish') {
        const ready = risingTicks;
        return {
            direction: 'down', ready, pattern, pullbackTicks: ready ? 2 : 0,
            reason: ready ? 'Bearish candle pattern confirmed; two upward pullback ticks confirmed. Fall entry is ready.'
                : 'Bearish candle pattern found; waiting for a two-tick upward pullback before Fall.'
        };
    }
    if (pattern === 'bullish-engulfing' || pattern === 'two-bullish') {
        const ready = fallingTicks;
        return {
            direction: 'up', ready, pattern, pullbackTicks: ready ? 2 : 0,
            reason: ready ? 'Bullish candle pattern confirmed; two downward pullback ticks confirmed. Rise entry is ready.'
                : 'Bullish candle pattern found; waiting for a two-tick downward pullback before Rise.'
        };
    }
    return {
        direction: 'down', ready: false, pattern: 'none', pullbackTicks: 0,
        reason: 'No qualifying two-candle bullish or bearish pattern. No directional entry.'
    };
};
