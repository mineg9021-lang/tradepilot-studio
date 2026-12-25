import { buildDiamondOver2BotXml } from './premium-bot-xml';

describe('Diamond Over 2 XML', () => {
  const settings = {
    stake: 0.35,
    martingale: false,
    martingaleMultiplier: 2,
    maximumStake: 2,
    maximumConsecutiveLosses: 3,
  };

  it('builds a single Digit Over 2 contract for the selected market', () => {
    const xml = buildDiamondOver2BotXml(settings, 'R_100');

    expect(xml).toContain('<field name="TYPE_LIST">DIGITOVER</field>');
    expect(xml).toContain('<field name="PURCHASE_LIST">DIGITOVER</field>');
    expect(xml).toContain('<field name="NUM">2</field>');
    expect(xml).toContain('<field name="SYMBOL_LIST">R_100</field>');
    expect(xml).not.toContain('DIGITUNDER');
  });

  it('does not add automatic recovery or repeat trading', () => {
    const xml = buildDiamondOver2BotXml(settings, 'R_100');

    const afterPurchase = xml.match(
      /<statement name="AFTERPURCHASE_STACK">([\s\S]*?)<\/statement>/
    )?.[1];

    expect(afterPurchase).toBe('');
    expect(xml).not.toContain('trade_again');
  });

  it('rejects invalid market symbols', () => {
    expect(() => buildDiamondOver2BotXml(settings, 'R-100')).toThrow(
      'Invalid Deriv market symbol.'
    );
  });
});
