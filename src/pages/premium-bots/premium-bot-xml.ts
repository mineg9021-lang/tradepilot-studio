// Complete, self-contained Premium Bot XML templates built from registered DBot blocks.
// Martingale is deliberately capped: base stake 1, maximum stake 8, reset after a win
// or after three consecutive losses. These values are editable in Blockly.
const sharedInit = (name: string, direction: string) => {
  const set = (suffix: string, variable: string, value: string) =>
    `<block type="variables_set" id="${name}-${suffix}"><field name="VAR">${variable}</field><value name="VALUE">${value}</value></block>`;
  const number = (n: number) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
  const get = (variable: string) => `<block type="variables_get"><field name="VAR">${variable}</field></block>`;
  const assignments = [
    set("base", "Premium Base Stake", number(1)),
    set("stake", "Premium Current Stake", get("Premium Base Stake")),
    set("max-stake", "Premium Maximum Stake", number(8)),
    set("max-losses", "Premium Maximum Consecutive Losses", number(3)),
    set("losses", "Premium Consecutive Losses", number(0)),
    ...(name === "premium-over-two" ? [set("recovery", "Premium Recovery Mode", number(0))] : []),
    ...(direction ? [set("direction", "Contract Direction", `<block type="text"><field name="TEXT">${direction}</field></block>`)] : []),
  ];
  const chain = assignments.reduceRight((next, current) =>
    current.replace(/<\/block>$/, `${next ? `<next>${next}</next>` : ""}</block>`), "");
  return `<statement name="INITIALIZATION">${chain}</statement>`;
};

const martingaleAfterPurchase = (name: string, _alternate: boolean) => {
  const get = (variable: string) => `<block type="variables_get"><field name="VAR">${variable}</field></block>`;
  const set = (variable: string, value: string) =>
    `<block type="variables_set"><field name="VAR">${variable}</field><value name="VALUE">${value}</value></block>`;
  const number = (n: number) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
  const compare = (op: string, a: string, b: string) =>
    `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
  const reset = set("Premium Current Stake", get("Premium Base Stake")).replace(/<\/block>$/, `<next>${set("Premium Consecutive Losses", number(0))}</next></block>`);
  const cappedDouble = `<block type="controls_if"><mutation else="1"/><value name="IF0">${compare("LT", get("Premium Current Stake"), get("Premium Maximum Stake"))}</value>
    <statement name="DO0">${set("Premium Current Stake", `<block type="math_arithmetic"><field name="OP">MULTIPLY</field><value name="A">${get("Premium Current Stake")}</value><value name="B">${number(2)}</value></block>`)}</statement>
    <statement name="ELSE">${set("Premium Current Stake", get("Premium Maximum Stake"))}</statement></block>`;
  const directionSwitch = _alternate
    ? `<block type="controls_if"><mutation else="1"/><value name="IF0">${compare("EQ", get("Contract Direction"), `<block type="text"><field name="TEXT">${name.indexOf("parity") >= 0 ? "Even" : "Call"}</field></block>`)}</value>
        <statement name="DO0">${set("Contract Direction", `<block type="text"><field name="TEXT">${name.indexOf("parity") >= 0 ? "Odd" : "Put"}</field></block>`)}</statement>
        <statement name="ELSE">${set("Contract Direction", `<block type="text"><field name="TEXT">${name.indexOf("parity") >= 0 ? "Even" : "Call"}</field></block>`)}</statement></block>`
    : "";
  const lossUpdate = `<block type="math_change"><field name="VAR">Premium Consecutive Losses</field><value name="DELTA">${number(1)}</value>
    <next><block type="controls_if"><mutation else="1"/><value name="IF0">${compare("GTE", get("Premium Consecutive Losses"), get("Premium Maximum Consecutive Losses"))}</value>
      <statement name="DO0">${reset}</statement><statement name="ELSE">${cappedDouble}</statement>
      ${directionSwitch ? `<next>${directionSwitch}</next>` : ""}
    </block></next></block>`;
  return `<block type="controls_if" id="${name}-loss"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value>
    <statement name="DO0">${lossUpdate}</statement>
    <next><block type="controls_if"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value>
      <statement name="DO0">${reset}</statement>
      <next><block type="trade_again"/></next>
    </block></next>
  </block>`;
};
const overTwoAfterPurchase = () => `
  <block type="controls_if" id="premium-over-two-loss">
    <value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value>
    <statement name="DO0">
      <block type="controls_if"><mutation else="1"/>
        <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>
          <value name="A"><block type="variables_get"><field name="VAR">Premium Recovery Mode</field></block></value>
          <value name="B"><block type="math_number"><field name="NUM">0</field></block></value>
        </block></value>
        <statement name="DO0"><block type="variables_set"><field name="VAR">Premium Recovery Mode</field><value name="VALUE"><block type="math_number"><field name="NUM">1</field></block></value></block></statement>
        <statement name="ELSE"><block type="variables_set"><field name="VAR">Premium Recovery Mode</field><value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value></block></statement>
      </block>
    </statement>
    <next><block type="controls_if">
      <value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value>
      <statement name="DO0"><block type="variables_set"><field name="VAR">Premium Recovery Mode</field><value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value></block></statement>
      <next><block type="trade_again"/></next>
    </block></next>
  </block>`;

const botXml = (id: string, category: string, tradeType: string, contract: string, duration: number, purchase: string, direction = "", prediction?: number) => `
<xml xmlns="http://www.w3.org/1999/xhtml" collection="false" is_dbot="true">
  <variables></variables>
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
    <statement name="SUBMARKET"><block type="trade_definition_tradeoptions" id="${id}-trade-options">
      <mutation has_first_barrier="false" has_second_barrier="false" has_prediction="${prediction !== undefined}"></mutation>
      <field name="DURATIONTYPE_LIST">t</field><field name="CURRENCY_LIST">USD</field>
      <value name="DURATION"><shadow type="math_number_positive"><field name="NUM">${duration}</field></shadow></value>
      ${prediction === undefined ? "" : `<value name="PREDICTION"><shadow type="math_number_positive"><field name="NUM">${prediction}</field></shadow></value>`}
      <value name="AMOUNT"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value>
    </block></statement>
  </block>
  <!-- Purchase conditions execute before each proposal purchase. Keep strategy-specific gates in this stack. -->
  <block type="before_purchase" id="${id}-before" x="0" y="330"><statement name="BEFOREPURCHASE_STACK">${purchase}</statement></block>
  <!-- One-tick contracts are held to expiry. Deriv settles the contract; no early-sell action is configured. -->
  <!-- Sell/close policy: one-tick expiry only. This stack processes the settled win/loss and restart rules. -->
  <block type="after_purchase" id="${id}-after" x="0" y="500">
    <statement name="AFTERPURCHASE_STACK">${id === "premium-over-two" ? overTwoAfterPurchase() : martingaleAfterPurchase(id, direction === "Call" || direction === "Even")}</statement>
  </block>
</xml>`;

const choose = (variable: string, first: string, second: string, firstPurchase: string, secondPurchase: string) => `
<block type="controls_if"><mutation else="1"/>
  <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">${variable}</field></block></value><value name="B"><block type="text"><field name="TEXT">${first}</field></block></value></block></value>
  <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">${firstPurchase}</field></block></statement>
  <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">${secondPurchase}</field></block></statement>
</block>`;

// Digit Over 2 makes its normal Over 2 entry. After a loss, one recovery trade
// uses the latest tick's parity (Even or Odd), then the bot returns to Over 2.
const overTwoPurchase = `
<block type="controls_if"><mutation else="1"/>
  <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>
    <value name="A"><block type="variables_get"><field name="VAR">Premium Recovery Mode</field></block></value>
    <value name="B"><block type="math_number"><field name="NUM">1</field></block></value>
  </block></value>
  <statement name="DO0"><block type="controls_if"><mutation else="1"/>
    <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>
      <value name="A"><block type="math_arithmetic"><field name="OP">MODULO</field>
        <value name="A"><block type="last_digit"/></value>
        <value name="B"><block type="math_number"><field name="NUM">2</field></block></value>
      </block></value>
      <value name="B"><block type="math_number"><field name="NUM">0</field></block></value>
    </block></value>
    <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITEVEN</field></block></statement>
    <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">DIGITODD</field></block></statement>
  </block></statement>
  <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">DIGITOVER</field></block></statement>
</block>`;
// Keep Over 2 on DBot's established single-root trade block format. The newer
// trade_definition_* chain was rendering empty Market/Trade Type/Contract Type
// dropdowns in the user's live Blockly workspace. This legacy format is the
// same structure used by the original Premium Digit template.
const digitOver2 = `
<xml xmlns="http://www.w3.org/1999/xhtml" collection="false">
  <block type="trade" id="premium-over-two-root" x="0" y="0">
    <field name="MARKET_LIST">volidx</field>
    <field name="SUBMARKET_LIST">random_index</field>
    <field name="SYMBOL_LIST">R_100</field>
    <field name="TRADETYPECAT_LIST">digits</field>
    <field name="TRADETYPE_LIST">overunder</field>
    <field name="TYPE_LIST">DIGITOVER</field>
    <field name="CANDLEINTERVAL_LIST">60</field>
    <field name="RESTARTONERROR">FALSE</field>
    <field name="TIME_MACHINE_ENABLED">FALSE</field>
    ${sharedInit("premium-over-two", "")}
    <statement name="SUBMARKET">
      <block type="tradeOptions" id="premium-over-two-options">
        <field name="DURATIONTYPE_LIST">t</field>
        <field name="CURRENCY_LIST">USD</field>
        <value name="DURATION"><shadow type="math_number"><field name="NUM">1</field></shadow></value>
        <value name="AMOUNT"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value>
        <value name="PREDICTION"><shadow type="math_number"><field name="NUM">2</field></shadow></value>
      </block>
    </statement>
  </block>
  <block type="before_purchase" id="premium-over-two-before" x="0" y="330">
    <statement name="BEFOREPURCHASE_STACK">${overTwoPurchase}</statement>
  </block>
  <block type="after_purchase" id="premium-over-two-after" x="0" y="500">
    <statement name="AFTERPURCHASE_STACK">${overTwoAfterPurchase()}</statement>
  </block>
</xml>`;
const lossUnderSeven = botXml("premium-under-seven", "digits", "overunder", "DIGITUNDER", 1,
  `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="last_digit"/></value><value name="B"><block type="math_number"><field name="NUM">9</field></block></value></block></value><statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITUNDER</field></block></statement></block>`, "", 7);
// Even/Odd Sniper: an EVEN observed last digit is only the entry trigger.
// The bot submits ODD contracts exclusively; odd trigger digits are ignored.
const parityPurchase = `<block type="controls_if">
  <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>
    <value name="A"><block type="math_arithmetic"><field name="OP">MODULO</field>
      <value name="A"><block type="last_digit"/></value>
      <value name="B"><block type="math_number"><field name="NUM">2</field></block>
    </block></value>
    <value name="B"><block type="math_number"><field name="NUM">0</field></block></value>
  </block></value>
  <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITODD</field></block></statement>
</block>`;
const parity = botXml("premium-parity", "digits", "evenodd", "both", 1, parityPurchase, "");
const onlyUpDown = botXml("premium-only-up-down", "callput", "risefall", "both", 2,
  choose("Contract Direction", "Call", "Put", "CALL", "PUT"), "Call");
const riseFall = botXml("premium-rise-fall", "callput", "risefall", "both", 1,
  choose("Contract Direction", "Call", "Put", "CALL", "PUT"), "Call");

export const PREMIUM_BOT_XML: Record<string, string> = {
  "over-two": digitOver2,
  "loss-under-seven": lossUnderSeven,
  "parity-ai": parity,
  "only-up-down": onlyUpDown,
  "rise-fall": riseFall,
};
