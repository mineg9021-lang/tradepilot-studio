import { buildDiamondOver2BotXml, buildPremiumBotXmlForContract, PREMIUM_BOT_XML, type PremiumContractCode } from './premium-bot-xml';

describe('Premium bot XML templates', () => {
  it('includes the native trade options amount-limits field and a guarded sell condition', () => {
    for (const xml of Object.values(PREMIUM_BOT_XML)) {
      expect(xml).toContain('<field name="AMOUNT_LIMITS"></field>');
      expect(xml).toContain('<block type="during_purchase"');
      expect(xml).toContain('<block type="check_sell"');
      expect(xml).toContain('<block type="sell_at_market"');
    }
  });

  it('includes all four Deriv root sections and run-once initialization', () => {
    for (const xml of Object.values(PREMIUM_BOT_XML)) {
      expect(xml).toContain('<statement name="TRADE_OPTIONS">');
      expect(xml).toContain('<statement name="INITIALIZATION">');
      expect(xml).toContain('<statement name="SUBMARKET">');
      expect(xml).toContain('<block type="before_purchase"');
      expect(xml).toContain('<block type="during_purchase"');
      expect(xml).toContain('<block type="after_purchase"');
      expect(xml).toContain('<statement name="BEFOREPURCHASE_STACK">');
      expect(xml).toContain('<statement name="DURING_PURCHASE_STACK">');
      expect(xml).toContain('<statement name="AFTERPURCHASE_STACK">');
    }
  });
});


  it('sets a real contract type and completes purchase, sell, restart and run-once sections for every bot', () => {
    const expectedTypes: Record<string, string> = {
      'over-two-recovery': 'DIGITOVER',
      'parity-ai': 'DIGITODD',
      'only-up-down': 'CALL',
      'rise-fall': 'CALL',
    };
    for (const [botId, xml] of Object.entries(PREMIUM_BOT_XML)) {
      expect(xml).toContain(`<field name="TYPE_LIST">${expectedTypes[botId]}</field>`);
      expect(xml).toMatch(/<statement name="INITIALIZATION">[\s\S]*?<block type="variables_set"/);
      expect(xml).toMatch(/<statement name="BEFOREPURCHASE_STACK">[\s\S]*?<block/);
      expect(xml).toMatch(/<statement name="DURING_PURCHASE_STACK">[\s\S]*?<block type="controls_if"/);
      expect(xml).toMatch(/<statement name="AFTERPURCHASE_STACK">[\s\S]*?<block/);
      expect(xml).toContain('<block type="trade_definition_restartbuysell"');
      expect(xml).toContain('<block type="trade_definition_restartonerror"');
      expect(xml).toContain('<block type="trade_again"');
    }
  });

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
    expect(xml).not.toContain('<field name="TYPE_LIST">both</field>');
    expect(xml).toContain('<field name="PURCHASE_LIST">DIGITOVER</field>');
    expect(xml).toContain('<field name="NUM">2</field>');
    expect(xml).toContain('<field name="SYMBOL_LIST">R_100</field>');
    expect(xml).toContain('<value name="AMOUNT"><shadow type="math_number_positive"><field name="NUM">0.35</field></shadow></value>');
    expect(xml).not.toMatch(/<value name="AMOUNT"><block type="variables_get"/);
    expect(xml).not.toContain('DIGITUNDER');
  });

  it('restarts the fixed Over 2 strategy after settlement without switching to Under', () => {
    const xml = buildDiamondOver2BotXml(settings, 'R_100');

    const afterPurchase = xml.match(
      /<statement name="AFTERPURCHASE_STACK">([\s\S]*?)<\/statement>/
    )?.[1];

    expect(afterPurchase).toContain('contract_check_result');
    expect(afterPurchase).toContain('trade_again');
    expect(xml).not.toContain('DIGITUNDER');
  });

  it('rejects invalid market symbols', () => {
    expect(() => buildDiamondOver2BotXml(settings, 'R-100')).toThrow(
      'Invalid Deriv market symbol.'
    );
  });
});


describe('Premium bot contract selector XML', () => {
  const selections: Array<{ code: PremiumContractCode; category: string; tradeType: string; prediction?: number }> = [
    { code: 'DIGITOVER', category: 'digits', tradeType: 'overunder', prediction: 3 },
    { code: 'DIGITUNDER', category: 'digits', tradeType: 'overunder', prediction: 6 },
    { code: 'DIGITEVEN', category: 'digits', tradeType: 'evenodd' },
    { code: 'DIGITODD', category: 'digits', tradeType: 'evenodd' },
    { code: 'DIGITMATCH', category: 'digits', tradeType: 'matchesdiffers', prediction: 5 },
    { code: 'DIGITDIFF', category: 'digits', tradeType: 'matchesdiffers', prediction: 5 },
    { code: 'CALL', category: 'callput', tradeType: 'risefall' },
    { code: 'PUT', category: 'callput', tradeType: 'risefall' },
  ];

  it.each(selections)('generates matching contract fields for $code', selection => {
    const xml = buildPremiumBotXmlForContract('parity-ai', selection.code, selection.prediction ?? 3, selection.prediction ?? 5);
    expect(xml).toContain(`<field name="TRADETYPECAT_LIST">${selection.category}</field>`);
    expect(xml).toContain(`<field name="TRADETYPE_LIST">${selection.tradeType}</field>`);
    expect(xml).toContain(`<field name="PURCHASE_LIST">${selection.code}</field>`);
    if (selection.prediction !== undefined) {
      expect(xml).toContain(`<value name="PREDICTION"><shadow type="math_number_positive"><field name="NUM">${selection.prediction}</field></shadow></value>`);
      expect(xml).toContain('has_prediction="true"');
    } else {
      expect(xml).toContain('has_prediction="false"');
      expect(xml).not.toContain('<value name="PREDICTION">');
    }
  });

  it('retains the selected bot purchase and settlement sections when switching contracts', () => {
    const xml = buildPremiumBotXmlForContract('rise-fall', 'DIGITUNDER', 7, 4);
    expect(xml).toContain('<block type="before_purchase"');
    expect(xml).toContain('<block type="during_purchase"');
    expect(xml).toContain('<block type="after_purchase"');
    expect(xml).toContain('<field name="NUM">7</field>');
  });

  it('keeps the Over 2 template locked and rejects changing it', () => {
    expect(() => buildPremiumBotXmlForContract('over-two-recovery', 'DIGITODD')).toThrow(
      'The Over 2 template is fixed to Digit Over 2.'
    );
    expect(buildDiamondOver2BotXml({
      stake: 0.35,
      martingale: false,
      martingaleMultiplier: 2,
      maximumStake: 2,
      maximumConsecutiveLosses: 3,
    })).toContain('<field name="PURCHASE_LIST">DIGITOVER</field>');
  });
});
