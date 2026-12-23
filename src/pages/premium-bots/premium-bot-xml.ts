// Complete, self-contained Premium Bot XML templates built from registered DBot blocks.
// Martingale is deliberately capped: base stake 1, maximum stake 8, reset after a win
// or after three consecutive losses. These values are editable in Blockly.
const sharedInit = (name: string, direction: string) => `
  <statement name="INITIALIZATION">
    <block type="variables_set" id="${name}-base">
      <field name="VAR">Premium Base Stake</field>
      <value name="VALUE"><block type="math_number"><field name="NUM">1</field></block></value>
      <next><block type="variables_set" id="${name}-stake">
        <field name="VAR">Premium Current Stake</field>
        <value name="VALUE"><block type="variables_get"><field name="VAR">Premium Base Stake</field></block></value>
        <next><block type="variables_set" id="${name}-losses">
          <field name="VAR">Premium Consecutive Losses</field>
          <value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value>
          ${direction ? `<next><block type="variables_set" id="${name}-direction"><field name="VAR">Contract Direction</field><value name="VALUE"><block type="text"><field name="TEXT">${direction}</field></block></value></block></next>` : ""}
        </block></next>
      </block></next>
    </block>
  </statement>`;

const martingaleAfterPurchase = (name: string, alternate: boolean) =>
  '<block type="controls_if" id="' + name + '-loss"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value>' +
  '<statement name="DO0"><block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">LT</field><value name="A"><block type="variables_get"><field name="VAR">Premium Consecutive Losses</field></block></value><value name="B"><block type="math_number"><field name="NUM">3</field></block></value></block></value>' +
  '<statement name="DO0"><block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">LT</field><value name="A"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value><value name="B"><block type="math_number"><field name="NUM">4</field></block></value></block></value>' +
  '<statement name="DO0"><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="math_arithmetic"><field name="OP">MULTIPLY</field><value name="A"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value><value name="B"><block type="math_number"><field name="NUM">3</field></block></value></block></value></block></statement>' +
  '<statement name="ELSE"><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="math_number"><field name="NUM">8</field></block></value></block></statement>' +
  '<next><block type="math_change"><field name="VAR">Premium Consecutive Losses</field><value name="DELTA"><block type="math_number"><field name="NUM">1</field></block></value></block></next></block></statement>' +
  '<statement name="ELSE"><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="variables_get"><field name="VAR">Premium Base Stake</field></block></value><next><block type="variables_set"><field name="VAR">Premium Consecutive Losses</field><value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value></block></next></block></statement></block></statement>' +
  '<next><block type="controls_if"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value><statement name="DO0"><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="variables_get"><field name="VAR">Premium Base Stake</field></block></value><next><block type="variables_set"><field name="VAR">Premium Consecutive Losses</field><value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value></block></next></block></statement>' +
  (alternate ? '<next><block type="controls_if"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value><statement name="DO0"><block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">Contract Direction</field></block></value><value name="B"><block type="text"><field name="TEXT">' + (name.indexOf('parity') >= 0 ? 'Even' : 'Call') + '</field></block></value></block></value><statement name="DO0"><block type="variables_set"><field name="VAR">Contract Direction</field><value name="VALUE"><block type="text"><field name="TEXT">' + (name.indexOf('parity') >= 0 ? 'Odd' : 'Put') + '</field></block></value></block></statement><statement name="ELSE"><block type="variables_set"><field name="VAR">Contract Direction</field><value name="VALUE"><block type="text"><field name="TEXT">' + (name.indexOf('parity') >= 0 ? 'Even' : 'Call') + '</field></block></value></block></statement></block></statement><next><block type="trade_again"/></next></block></next>' : '') +
  (alternate ? '</block></next></block>' : '<next><block type="trade_again"/></next></block></next></block>');
const botXml = (id: string, category: string, tradeType: string, contract: string, duration: number, purchase: string, direction = "", prediction?: number) => `
<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <block type="trade_definition" id="${id}-root" x="0" y="0">
    <statement name="TRADE_OPTIONS">
      <block type="trade_definition_market" id="${id}-market">
        <field name="MARKET_LIST">volidx</field><field name="SUBMARKET_LIST">random_index</field><field name="SYMBOL_LIST">R_100</field>
        <next><block type="trade_definition_tradetype" id="${id}-trade-type">
          <field name="TRADETYPECAT_LIST">${category}</field><field name="TRADETYPE_LIST">${tradeType}</field>
          <next><block type="trade_definition_contracttype" id="${id}-contract-type">
            <field name="TYPE_LIST">${contract}</field>
            <next><block type="trade_definition_candleinterval" id="${id}-candle">
              <field name="CANDLEINTERVAL_LIST">60</field>
              <next><block type="trade_definition_restartbuysell" id="${id}-restart-buy-sell">
                <field name="TIME_MACHINE_ENABLED">FALSE</field>
                <next><block type="trade_definition_restartonerror" id="${id}-restart-error"><field name="RESTARTONERROR">FALSE</field></block></next>
              </block></next>
            </block></next>
          </block></next>
        </block></next>
      </block>
    </statement>
    ${sharedInit(id, direction)}
    <statement name="SUBMARKET"><block type="tradeOptions" id="${id}-trade-options">
      <field name="DURATIONTYPE_LIST">t</field><field name="CURRENCY_LIST">USD</field>
      <value name="DURATION"><shadow type="math_number"><field name="NUM">${duration}</field></shadow></value>
      ${prediction === undefined ? "" : `<value name="PREDICTION"><shadow type="math_number"><field name="NUM">${prediction}</field></shadow></value>`}
      <value name="AMOUNT"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value>
    </block></statement>
  </block>
  <block type="before_purchase" id="${id}-before" x="0" y="330"><statement name="BEFOREPURCHASE_STACK">${purchase}</statement></block>
  <block type="during_purchase" id="${id}-during" x="0" y="500">
    <statement name="DURING_PURCHASE_STACK"><block type="controls_if"><value name="IF0"><block type="check_sell"/></value></block></statement>
  </block>
  <block type="after_purchase" id="${id}-after" x="0" y="650">
    <statement name="AFTERPURCHASE_STACK">${martingaleAfterPurchase(id, direction === "Call" || direction === "Even")}</statement>
  </block>
</xml>`;

const choose = (variable: string, first: string, second: string, firstPurchase: string, secondPurchase: string) => `
<block type="controls_if"><mutation else="1"/>
  <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">${variable}</field></block></value><value name="B"><block type="text"><field name="TEXT">${first}</field></block></value></block></value>
  <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">${firstPurchase}</field></block></statement>
  <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">${secondPurchase}</field></block></statement>
</block>`;

const digitOverThree = botXml("premium-over-three", "digits", "overunder", "DIGITOVER", 1,
  '<block type="purchase"><field name="PURCHASE_LIST">DIGITOVER</field></block>', "", 2);
const lossUnderSeven = botXml("premium-under-seven", "digits", "overunder", "DIGITUNDER", 1,
  `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="last_digit"/></value><value name="B"><block type="math_number"><field name="NUM">9</field></block></value></block></value><statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITUNDER</field></block></statement></block>`, "", 7);
const parity = botXml("premium-parity", "digits", "evenodd", "both", 1,
  choose("Contract Direction", "Even", "Odd", "DIGITEVEN", "DIGITODD"), "Even");
const onlyUpDown = botXml("premium-only-up-down", "callput", "risefall", "both", 2,
  choose("Contract Direction", "Call", "Put", "CALL", "PUT"), "Call");
const riseFall = botXml("premium-rise-fall", "callput", "risefall", "both", 1,
  choose("Contract Direction", "Call", "Put", "CALL", "PUT"), "Call");

export const PREMIUM_BOT_XML: Record<string, string> = {
  "over-three": digitOverThree,
  "loss-under-seven": lossUnderSeven,
  "parity-ai": parity,
  "only-up-down": onlyUpDown,
  "rise-fall": riseFall,
};
