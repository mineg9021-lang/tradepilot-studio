jest.mock('@/external/bot-skeleton/services/api/api-base', () => ({
    api_base: { api: null, active_symbols: [], pip_sizes: {} },
}));

import {
    calculateOver2Snapshot,
    OVER2_MINIMUM_SHARE,
    OVER2_WINDOW_SIZE,
    selectStrongestOver2Market,
} from './volatility-over2-scanner';

describe('multi-market Over 2 scanner scoring', () => {
    it('requires a complete 1,000-tick window before a market is eligible', () => {
        const result = calculateOver2Snapshot(
            { symbol: 'R_100', name: 'Volatility 100 Index' },
            Array(999).fill(9)
        );
        expect(result.sampleSize).toBe(999);
        expect(result.historicalShare).toBe(100);
        expect(result.eligible).toBe(false);
    });

    it('accepts exactly 75% digits 3 through 9 in a full window', () => {
        const digits = [...Array(750).fill(3), ...Array(250).fill(2)];
        const result = calculateOver2Snapshot(
            { symbol: 'R_100', name: 'Volatility 100 Index' },
            digits
        );
        expect(result.sampleSize).toBe(OVER2_WINDOW_SIZE);
        expect(result.over2Count).toBe(750);
        expect(result.historicalShare).toBe(OVER2_MINIMUM_SHARE);
        expect(result.eligible).toBe(true);
    });

    it('rejects a full window below the 75% threshold', () => {
        const digits = [...Array(749).fill(9), ...Array(251).fill(1)];
        const result = calculateOver2Snapshot(
            { symbol: 'R_75', name: 'Volatility 75 Index' },
            digits
        );
        expect(result.eligible).toBe(false);
    });

    it('selects the highest historical share among eligible markets only', () => {
        const lower = calculateOver2Snapshot(
            { symbol: 'R_50', name: 'Volatility 50 Index' },
            [...Array(760).fill(4), ...Array(240).fill(0)]
        );
        const stronger = calculateOver2Snapshot(
            { symbol: 'R_100', name: 'Volatility 100 Index' },
            [...Array(820).fill(7), ...Array(180).fill(0)]
        );
        const incomplete = calculateOver2Snapshot(
            { symbol: 'R_25', name: 'Volatility 25 Index' },
            Array(100).fill(9)
        );
        expect(selectStrongestOver2Market([lower, incomplete, stronger])?.symbol).toBe('R_100');
    });
});
