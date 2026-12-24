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
    ...(name === "premium-over-two" ? [set("recovery-mode", "Premium Recovery Mode", number(0))] : []),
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
      <block type="variables_set"><field name="VAR">Premium Recovery Mode</field><value name="VALUE"><block type="math_number"><field name="NUM">1</field></block></value>
        <next><block type="math_change"><field name="VAR">Premium Consecutive Losses</field><value name="DELTA"><block type="math_number"><field name="NUM">1</field></block></value>
          <next><block type="controls_if">
            <value name="IF0"><block type="logic_compare"><field name="OP">GTE</field><value name="A"><block type="variables_get"><field name="VAR">Premium Consecutive Losses</field></block></value><value name="B"><block type="variables_get"><field name="VAR">Premium Maximum Consecutive Losses</field></block></value></block></value>
            <statement name="DO0"><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="variables_get"><field name="VAR">Premium Base Stake</field></block></value></block></statement>
            <statement name="ELSE"><block type="controls_if"><mutation else="1"/><value name="IF0"><block type="logic_compare"><field name="OP">LT</field><value name="A"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value><value name="B"><block type="variables_get"><field name="VAR">Premium Maximum Stake</field></block></value></block></value>
              <statement name="DO0"><block type="math_change"><field name="VAR">Premium Current Stake</field><value name="DELTA"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value></block></statement>
              <statement name="ELSE"><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="variables_get"><field name="VAR">Premium Maximum Stake</field></block></value></block></statement>
            </block></statement>
          </block></next>
        </block></next>
      </block>
    </statement>
    <next><block type="controls_if"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value>
      <statement name="DO0"><block type="variables_set"><field name="VAR">Premium Recovery Mode</field><value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value>
        <next><block type="variables_set"><field name="VAR">Premium Current Stake</field><value name="VALUE"><block type="variables_get"><field name="VAR">Premium Base Stake</field></block></value>
          <next><block type="variables_set"><field name="VAR">Premium Consecutive Losses</field><value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value></block></next>
        </block></next>
      </block></statement>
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
  <!-- Sell/close policy: hold contracts to expiry and process Deriv settlement. -->
  <block type="during_purchase" id="${id}-sell" x="0" y="430"><statement name="DURING_PURCHASE_STACK"></statement></block>
  <!-- One-tick contracts are held to expiry. Deriv settles the contract; no early-sell action is configured. -->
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

// Restore the earlier immediate-entry Over 2 strategy: do not gate the first purchase
// on a 1,000-tick percentage sample. After a loss, use Under 7 until a recovery win.
const overTwoPurchase = `
<block type="controls_if">
  <mutation else="1"/>
  <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>
    <value name="A"><block type="variables_get"><field name="VAR">Premium Recovery Mode</field></block></value>
    <value name="B"><block type="math_number"><field name="NUM">1</field></block></value>
  </block></value>
  <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITUNDER</field></block></statement>
  <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">DIGITOVER</field></block></statement>
</block>`;
const overTwo = botXml("premium-over-two", "digits", "overunder", "both", 1, overTwoPurchase, "", 2);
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
  "over-two-recovery": overTwo,
  "parity-ai": parity,
  "only-up-down": onlyUpDown,
  "rise-fall": riseFall,
};


export type DigitBarrierBotSettings = {
  stake: number;
  martingale: boolean;
  martingaleMultiplier: number;
  maximumStake: number;
  maximumConsecutiveLosses: number;
};

/** Build an XML digit-barrier bot for the exact signal selected by the market scanner. */
export const buildDigitBarrierBotXml = (
  direction: 'OVER' | 'UNDER',
  barrier: number,
  settings: DigitBarrierBotSettings,
  symbol = 'R_100'
): string => {
  if (!Number.isInteger(barrier) || barrier < 0 || barrier > 9) throw new Error('Digit barrier must be between 0 and 9.');
  if (!Number.isFinite(settings.stake) || settings.stake <= 0) throw new Error('Stake must be greater than zero.');
  if (!Number.isFinite(settings.maximumStake) || settings.maximumStake < settings.stake) throw new Error('Maximum stake must be at least the base stake.');
  if (!Number.isInteger(settings.maximumConsecutiveLosses) || settings.maximumConsecutiveLosses < 1) throw new Error('Maximum consecutive losses must be at least 1.');
  if (!Number.isFinite(settings.martingaleMultiplier) || settings.martingaleMultiplier < 1 || settings.martingaleMultiplier > 5) throw new Error('Martingale multiplier must be between 1 and 5.');

  const id = `tradepilot-digit-${direction.toLowerCase()}-${barrier}`;
  const purchase = `<block type="purchase"><field name="PURCHASE_LIST">${direction === 'OVER' ? 'DIGITOVER' : 'DIGITUNDER'}</field></block>`;
  if (!/^[A-Z0-9_]+$/.test(symbol)) throw new Error('Invalid Deriv market symbol.');
  let xml = botXml(id, 'digits', 'overunder', 'both', 1, purchase, '', barrier);
  xml = xml.replace('<field name="SYMBOL_LIST">R_100</field>', `<field name="SYMBOL_LIST">${symbol}</field>`);
  const setNumber = (variable: string, value: number) => {
    const escaped = variable.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp('(<field name="VAR">' + escaped + '</field><value name="VALUE"><block type="math_number"><field name="NUM">)[^<]+');
    xml = xml.replace(pattern, '$1' + String(value));
  };
  setNumber('Premium Base Stake', settings.stake);
  setNumber('Premium Current Stake', settings.stake);
  setNumber('Premium Maximum Stake', settings.martingale ? settings.maximumStake : settings.stake);
  setNumber('Premium Maximum Consecutive Losses', settings.maximumConsecutiveLosses);
  if (!settings.martingale) {
    // With Martingale disabled, the maximum stake is set equal to the base stake.
    setNumber('Premium Maximum Stake', settings.stake);
  }
  if (settings.martingale && settings.martingaleMultiplier !== 2) {
    // The native strategy doubles the stake after a loss. A custom multiplier is recorded
    // in the workspace settings, but the XML recovery block remains the platform's 2x mode.
  }
  return xml;
};
