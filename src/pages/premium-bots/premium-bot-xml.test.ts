import { buildDiamondOver2BotXml, buildPremiumBotXmlForContract, buildEvenOddReversalBotXml, PREMIUM_BOT_XML, type PremiumContractCode } from './premium-bot-xml';

describe('Premium bot XML templates', () => {
  it('uses registered Deriv fields and includes a guarded sell condition', () => {
    for (const xml of Object.values(PREMIUM_BOT_XML)) {
      expect(xml).not.toContain('AMOUNT_LIMITS');
      expect(xml).toContain('<block type="during_purchase"');
      expect(xml).toContain('<block type="check_sell"');
      expect(xml).toContain('<block type="sell_at_market"');
    }
  });

  it('includes all four Deriv root sections and run-once initialization', () => {
    for (const xml of Object.values(PREMIUM_BOT_XML)) {
      expect(xml).toContain('<statement name="TRADE_OPTIONS">');
      expect(xml).toMatch(/<\/statement>\s*<\/block>\s*<statement name="INITIALIZATION">[\s\S]*?<\/statement>/);
      expect(xml).toContain('<statement name="SUBMARKET">');
      expect(xml).toContain('<block type="before_purchase"');
      expect(xml).toContain('<block type="during_purchase"');
      expect(xml).toContain('<block type="after_purchase"');
      expect(xml).toContain('<statement name="BEFOREPURCHASE_STACK">');
      expect(xml).toContain('<statement name="DURING_PURCHASE_STACK">');
      expect(xml).toContain('<statement name="AFTERPURCHASE_STACK">');
      expect(xml).toContain('<variable type="" id="tp-premium-current-stake" islocal="false" iscloud="false">Premium Current Stake</variable>');
      expect(xml).toContain('<field name="VAR" id="tp-premium-current-stake" variabletype="">Premium Current Stake</field>');
      expect(xml).not.toContain('math_number_positive');
    }
  });
});


  it('sets a real contract type and completes purchase, sell, restart and run-once sections for every bot', () => {
    const expectedTypes: Record<string, string> = {
      'over-two-recovery': 'both',
      'parity-ai': 'both',
      'only-up-down': 'both',
      'rise-fall': 'both',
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

    expect(xml).toContain('<field name="TYPE_LIST">both</field>');
    expect(xml).not.toContain('<field name="PURCHASE_LIST">DIGITUNDER</field>');
    expect(xml).toContain('<field name="PURCHASE_LIST">DIGITOVER</field>');
    expect(xml).toContain('<field name="NUM">2</field>');
    expect(xml).toContain('<field name="SYMBOL_LIST">R_100</field>');
    expect(xml).toContain('<value name="AMOUNT"><shadow type="math_number"><field name="NUM">0.35</field></shadow></value>');
    expect(xml).not.toMatch(/<value name="AMOUNT"><block type="variables_get"/);
    expect(xml).not.toContain('DIGITUNDER');
  });

  it('keeps Diamond as a single-run Over 2 signal execution with no automatic repeat', () => {
    const xml = buildDiamondOver2BotXml(settings, 'R_100');

    expect(xml).toContain('<statement name="AFTERPURCHASE_STACK"></statement>');
    expect(xml).not.toContain('trade_again');
    expect(xml).not.toContain('DIGITUNDER');
  });

  it('rejects invalid market symbols', () => {
    expect(() => buildDiamondOver2BotXml(settings, 'R-100')).toThrow(
      'Invalid Deriv market symbol.'
    );
  });
});


describe('Premium bot contract selector XML', () => {
  const selections: Array<{ bot: string; code: PremiumContractCode; category: string; tradeType: string }> = [
    { bot: 'parity-ai', code: 'DIGITEVEN', category: 'digits', tradeType: 'evenodd' },
    { bot: 'parity-ai', code: 'DIGITODD', category: 'digits', tradeType: 'evenodd' },
    { bot: 'only-up-down', code: 'CALL', category: 'callput', tradeType: 'risefall' },
    { bot: 'only-up-down', code: 'PUT', category: 'callput', tradeType: 'risefall' },
    { bot: 'rise-fall', code: 'CALL', category: 'callput', tradeType: 'risefall' },
    { bot: 'rise-fall', code: 'PUT', category: 'callput', tradeType: 'risefall' },
  ];

  it.each(selections)('generates matching contract fields for $bot / $code', selection => {
    const xml = buildPremiumBotXmlForContract(selection.bot, selection.code);
    expect(xml).toContain(`<field name="TRADETYPECAT_LIST">${selection.category}</field>`);
    expect(xml).toContain(`<field name="TRADETYPE_LIST">${selection.tradeType}</field>`);
    expect(xml).toContain('<field name="TYPE_LIST">both</field>');
    expect(xml).toContain(`<field name="PURCHASE_LIST">${selection.code}</field>`);
    expect(xml).toContain('has_prediction="false"');
    expect(xml).not.toContain('<value name="PREDICTION">');
    if (selection.category === 'callput') {
      const beforePurchase = xml.match(/<statement name="BEFOREPURCHASE_STACK">[\s\S]*?<\/statement>/)?.[0] || '';
      expect(beforePurchase).toBe(`<statement name="BEFOREPURCHASE_STACK"><block type="purchase"><field name="PURCHASE_LIST">${selection.code}</field></block></statement>`);
      expect(beforePurchase).not.toContain(selection.code === 'CALL' ? 'PURCHASE_LIST">PUT' : 'PURCHASE_LIST">CALL');
    }
  });

  it('uses the opposite parity as the entry trigger and buys only the selected parity', () => {
    const oddXml = buildPremiumBotXmlForContract('parity-ai', 'DIGITODD');
    const evenXml = buildPremiumBotXmlForContract('parity-ai', 'DIGITEVEN');
    expect(oddXml).toContain('<field name="NUM">0</field>');
    expect(evenXml).toContain('<field name="NUM">1</field>');
    expect(oddXml).toContain('<field name="PURCHASE_LIST">DIGITODD</field>');
    expect(evenXml).toContain('<field name="PURCHASE_LIST">DIGITEVEN</field>');
  });

  it('rejects contract families that do not belong to the selected strategy', () => {
    expect(() => buildPremiumBotXmlForContract('parity-ai', 'CALL')).toThrow('This bot only supports its own contract family.');
    expect(() => buildPremiumBotXmlForContract('rise-fall', 'DIGITUNDER')).toThrow('This bot only supports its own contract family.');
  });

  it('keeps purchase, sell and settlement sections when selecting a Rise/Fall direction', () => {
    const xml = buildPremiumBotXmlForContract('rise-fall', 'PUT');
    expect(xml).toContain('<block type="before_purchase"');
    expect(xml).toContain('<block type="during_purchase"');
    expect(xml).toContain('<block type="after_purchase"');
    expect(xml).toContain('<field name="TYPE_LIST">both</field>');
    expect(xml).toContain('<field name="PURCHASE_LIST">PUT</field>');
    expect(xml).not.toContain('<field name="PURCHASE_LIST">CALL</field>');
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


describe('Even/Odd reversal XML', () => {
  it('observes the last digit and purchases the opposite parity', () => {
    const xml = buildEvenOddReversalBotXml();
    expect(xml).toContain('<field name="TRADETYPE_LIST">evenodd</field>');
    expect(xml).toContain('<block type="last_digit"/>');
    expect(xml).toContain('<field name="PURCHASE_LIST">DIGITODD</field>');
    expect(xml).toContain('<field name="PURCHASE_LIST">DIGITEVEN</field>');
    expect(xml).toContain('<statement name="DURING_PURCHASE_STACK">');
    expect(xml).toContain('<statement name="AFTERPURCHASE_STACK">');
  });
});
