// Premium strategy XML templates. These use Blockly block types already registered by DBot.
const digitTemplate = (contract: 'DIGITOVER' | 'DIGITUNDER', prediction: number) => `<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <block type="trade" id="premium-digit-root" x="0" y="0">
    <field name="MARKET_LIST">volidx</field><field name="SUBMARKET_LIST">random_index</field><field name="SYMBOL_LIST">R_100</field>
    <field name="TRADETYPECAT_LIST">digits</field><field name="TRADETYPE_LIST">overunder</field><field name="TYPE_LIST">${contract}</field>
    <field name="CANDLEINTERVAL_LIST">60</field>
    <statement name="INITIALIZATION"><block type="notify"><field name="NOTIFICATION_TYPE">info</field><value name="MESSAGE"><shadow type="text"><field name="TEXT">Premium Digit strategy initialized</field></shadow></value></block></statement>
    <statement name="SUBMARKET"><block type="tradeOptions" id="premium-digit-options">
      <field name="DURATIONTYPE_LIST">t</field><field name="CURRENCY_LIST">USD</field>
      <value name="DURATION"><shadow type="math_number"><field name="NUM">1</field></shadow></value>
      <value name="AMOUNT"><shadow type="math_number"><field name="NUM">1</field></shadow></value>
      <value name="PREDICTION"><shadow type="math_number"><field name="NUM">${prediction}</field></shadow></value>
    </block></statement>
  </block>
  <block type="before_purchase" id="premium-digit-buy" x="0" y="280"><statement name="BEFOREPURCHASE_STACK"><block type="purchase"><field name="PURCHASE_LIST">${contract}</field></block></statement></block>
  <block type="during_purchase" id="premium-digit-sell" x="0" y="380"><statement name="DURING_PURCHASE_STACK"><block type="controls_if"><value name="IF0"><block type="check_sell"/></value></block></statement></block>
  <block type="after_purchase" id="premium-digit-restart" x="0" y="480"><statement name="AFTERPURCHASE_STACK"><block type="trade_again"/></statement></block>
</xml>`;

const parityXml = `<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <block type="trade" id="premium-parity-root" x="0" y="0"><statement name="INITIALIZATION"><block type="notify"><field name="NOTIFICATION_TYPE">info</field><value name="MESSAGE"><shadow type="text"><field name="TEXT">Parity strategy initialized</field></shadow></value></block></statement><statement name="SUBMARKET">
    <block type="variables_set"><field name="VAR">Contract Type</field><value name="VALUE"><block type="text"><field name="TEXT">Even</field></block></value>
    <next><block type="market"><field name="MARKET_LIST">volidx</field><field name="SUBMARKET_LIST">random_index</field><field name="SYMBOL_LIST">R_100</field><field name="TRADETYPECAT_LIST">digits</field><field name="TRADETYPE_LIST">evenodd</field><field name="TYPE_LIST">both</field><field name="CANDLEINTERVAL_LIST">60</field><field name="DURATIONTYPE_LIST">t</field><field name="PAYOUTTYPE_LIST">stake</field><field name="CURRENCY_LIST">USD</field><field name="RESTARTONERROR">FALSE</field>
      <value name="DURATION"><block type="math_number"><field name="NUM">1</field></block></value><value name="AMOUNT"><block type="math_number"><field name="NUM">1</field></block></value>
    </block></next></block>
  </statement></block>
  <block type="before_purchase" id="premium-parity-buy" x="0" y="280"><statement name="BEFOREPURCHASE_STACK">
    <block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">Contract Type</field></block></value><value name="B"><block type="text"><field name="TEXT">Even</field></block></value></block></value>
    <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITEVEN</field></block></statement><statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">DIGITODD</field></block></statement>
  </block></statement></block>
  <block type="after_purchase" id="premium-parity-restart" x="0" y="460"><statement name="AFTERPURCHASE_STACK">
    <block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">Contract Type</field></block></value><value name="B"><block type="text"><field name="TEXT">Even</field></block></value></block></value>
    <statement name="DO0"><block type="variables_set"><field name="VAR">Contract Type</field><value name="VALUE"><block type="text"><field name="TEXT">Odd</field></block></value></block></statement>
    <statement name="ELSE"><block type="variables_set"><field name="VAR">Contract Type</field><value name="VALUE"><block type="text"><field name="TEXT">Even</field></block></value></block></statement>
    <next><block type="trade_again"/></next>
  </block></statement></block>
</xml>`;

const callPutXml = (duration: number) => `<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <block type="trade" id="premium-rise-root" x="0" y="0"><statement name="INITIALIZATION"><block type="notify"><field name="NOTIFICATION_TYPE">info</field><value name="MESSAGE"><shadow type="text"><field name="TEXT">Rise Fall strategy initialized</field></shadow></value></block></statement><statement name="SUBMARKET">
    <block type="variables_set"><field name="VAR">Contract Type</field><value name="VALUE"><block type="text"><field name="TEXT">Call</field></block></value>
    <next><block type="market"><field name="MARKET_LIST">volidx</field><field name="SUBMARKET_LIST">random_index</field><field name="SYMBOL_LIST">R_100</field><field name="TRADETYPECAT_LIST">callput</field><field name="TRADETYPE_LIST">risefall</field><field name="TYPE_LIST">both</field><field name="CANDLEINTERVAL_LIST">60</field><field name="DURATIONTYPE_LIST">t</field><field name="PAYOUTTYPE_LIST">stake</field><field name="CURRENCY_LIST">USD</field><field name="RESTARTONERROR">FALSE</field>
      <value name="DURATION"><block type="math_number"><field name="NUM">${duration}</field></block></value><value name="AMOUNT"><block type="math_number"><field name="NUM">1</field></block></value>
    </block></next></block>
  </statement></block>
  <block type="before_purchase" id="premium-rise-buy" x="0" y="280"><statement name="BEFOREPURCHASE_STACK">
    <block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">Contract Type</field></block></value><value name="B"><block type="text"><field name="TEXT">Call</field></block></value></block></value>
    <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">CALL</field></block></statement><statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">PUT</field></block></statement>
  </block></statement></block>
  <block type="after_purchase" id="premium-rise-restart" x="0" y="460"><statement name="AFTERPURCHASE_STACK">
    <block type="controls_if"><mutation else="1"/><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value>
    <statement name="DO0"><block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">Contract Type</field></block></value><value name="B"><block type="text"><field name="TEXT">Call</field></block></value></block></value>
      <statement name="DO0"><block type="variables_set"><field name="VAR">Contract Type</field><value name="VALUE"><block type="text"><field name="TEXT">Put</field></block></value></block></statement>
      <statement name="ELSE"><block type="variables_set"><field name="VAR">Contract Type</field><value name="VALUE"><block type="text"><field name="TEXT">Call</field></block></value></block></statement>
    </block></statement><next><block type="trade_again"/></next>
  </block></statement></block>
</xml>`;

export const PREMIUM_BOT_XML: Record<string, string> = {
    'over-two': digitTemplate('DIGITOVER', 2),
    'loss-under-seven': digitTemplate('DIGITUNDER', 7),
    'parity-ai': parityXml,
    'only-up-down': callPutXml(2),
    'rise-fall': callPutXml(1),
};
