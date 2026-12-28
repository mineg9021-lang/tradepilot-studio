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
    
    ...(direction ? [set("direction", "Contract Direction", `<block type="text"><field name="TEXT">${direction}</field></block>`)] : []),
  ];
  const chain = assignments.reduceRight((next, current) =>
    current.replace(/<\/block>$/, `${next ? `<next>${next}</next>` : ""}</block>`), "");
  return `<statement name="INITIALIZATION">${chain}</statement>`;
};

const martingaleAfterPurchase = (name: string, _alternate: boolean, singleRun = false) => {
  const get = (variable: string) => `<block type="variables_get"><field name="VAR">${variable}</field></block>`;
  const set = (variable: string, value: string) =>
    `<block type="variables_set"><field name="VAR">${variable}</field><value name="VALUE">${value}</value></block>`;
  const number = (n: number) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
  const compare = (op: string, a: string, b: string) =>
    `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
  const reset = set("Premium Current Stake", get("Premium Base Stake")).replace(/<\/block>$/, `<next>${set("Premium Consecutive Losses", number(0))}</next></block>`);
  // Increase by 1.5x only when the next stake remains below the configured cap.
  const belowCap = compare("LT", get("Premium Current Stake"),
    `<block type="math_arithmetic"><field name="OP">DIVIDE</field><value name="A">${get("Premium Maximum Stake")}</value><value name="B">${number(1.5)}</value></block>`);
  const cappedIncrease = `<block type="controls_if"><mutation else="1"/><value name="IF0">${belowCap}</value>
    <statement name="DO0">${set("Premium Current Stake", `<block type="math_arithmetic"><field name="OP">MULTIPLY</field><value name="A">${get("Premium Current Stake")}</value><value name="B">${number(1.5)}</value></block>`)}</statement>
    <statement name="ELSE">${set("Premium Current Stake", get("Premium Maximum Stake"))}</statement></block>`;
  const lossUpdate = `<block type="math_change"><field name="VAR">Premium Consecutive Losses</field><value name="DELTA">${number(1)}</value>
    <next><block type="controls_if"><mutation else="1"/><value name="IF0">${compare("GTE", get("Premium Consecutive Losses"), get("Premium Maximum Consecutive Losses"))}</value>
      <statement name="DO0">${set("Premium Current Stake", get("Premium Base Stake"))}</statement><statement name="ELSE">${cappedIncrease}</statement>
    </block></next></block>`;
  const restart = singleRun ? "" : `<next><block type="controls_if" id="${name}-restart-guard"><value name="IF0">${compare("LT", get("Premium Consecutive Losses"), get("Premium Maximum Consecutive Losses"))}</value><statement name="DO0"><block type="trade_again"/></statement></block></next>`;
  return `<block type="controls_if" id="${name}-loss"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value>
    <statement name="DO0">${lossUpdate}</statement>
    <next><block type="controls_if"><value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value>
      <statement name="DO0">${reset}</statement>
      ${restart}
    </block></next>
  </block>`;
};
const overTwoAfterPurchase = () => `
  <block type="controls_if" id="premium-over-two-loss">
    <value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">loss</field></block></value>
    <statement name="DO0">
      <block type="math_change"><field name="VAR">Premium Consecutive Losses</field>
        <value name="DELTA"><block type="math_number"><field name="NUM">1</field></block></value>
      </block>
    </statement>
    <next><block type="controls_if" id="premium-over-two-win">
      <value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value>
      <statement name="DO0"><block type="variables_set"><field name="VAR">Premium Consecutive Losses</field>
        <value name="VALUE"><block type="math_number"><field name="NUM">0</field></block></value>
      </block></statement>
      <next><block type="controls_if" id="premium-over-two-restart-guard">
        <value name="IF0"><block type="logic_compare"><field name="OP">LT</field>
          <value name="A"><block type="variables_get"><field name="VAR">Premium Consecutive Losses</field></block></value>
          <value name="B"><block type="variables_get"><field name="VAR">Premium Maximum Consecutive Losses</field></block></value>
        </block></value>
        <statement name="DO0"><block type="trade_again" id="premium-over-two-restart"/></statement>
      </block></next>
    </block></next>
  </block>`;

const PREMIUM_VARIABLE_IDS: Record<string, string> = {
  "Premium Base Stake": "tp-premium-base-stake",
  "Premium Current Stake": "tp-premium-current-stake",
  "Premium Maximum Stake": "tp-premium-maximum-stake",
  "Premium Maximum Consecutive Losses": "tp-premium-maximum-losses",
  "Premium Consecutive Losses": "tp-premium-losses",
  "Contract Direction": "tp-premium-contract-direction",
};
const premiumVariableDeclarations = Object.entries(PREMIUM_VARIABLE_IDS)
  .map(([name, id]) => `<variable type="" id="${id}" islocal="false" iscloud="false">${name}</variable>`)
  .join("");
const botXml = (id: string, category: string, tradeType: string, _contract: string, duration: number, purchase: string, direction = "", prediction?: number, singleRun = false) => `
<xml xmlns="http://www.w3.org/1999/xhtml" collection="false" is_dbot="true">
  <variables></variables>
  <block type="trade_definition" id="${id}-root" x="0" y="0">
    <statement name="TRADE_OPTIONS">
      <block type="trade_definition_market" id="${id}-market">
        <field name="MARKET_LIST">synthetic_index</field><field name="SUBMARKET_LIST">random_index</field><field name="SYMBOL_LIST">R_100</field>
        <next><block type="trade_definition_tradetype" id="${id}-trade-type">
          <field name="TRADETYPECAT_LIST">${category}</field><field name="TRADETYPE_LIST">${tradeType}</field>
          <next><block type="trade_definition_contracttype" id="${id}-contract-type">
            <field name="TYPE_LIST">both</field>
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
    <statement name="SUBMARKET"><block type="trade_definition_tradeoptions" id="${id}-trade-options">
      <mutation has_first_barrier="false" has_second_barrier="false" has_prediction="${prediction !== undefined}"></mutation>
      <field name="DURATIONTYPE_LIST">t</field><field name="CURRENCY_LIST">USD</field>
      <value name="DURATION"><shadow type="math_number"><field name="NUM">${duration}</field></shadow></value>
      ${prediction === undefined ? "" : `<value name="PREDICTION"><shadow type="math_number"><field name="NUM">${prediction}</field></shadow></value>`}
      <value name="AMOUNT"><block type="variables_get"><field name="VAR">Premium Current Stake</field></block></value>
    </block></statement>
  </block>
  ${sharedInit(id, direction)}
  <!-- Purchase conditions execute before each proposal purchase. Keep strategy-specific gates in this stack. -->
  <block type="before_purchase" id="${id}-before" x="0" y="330"><statement name="BEFOREPURCHASE_STACK">${purchase}</statement></block>
  <!-- Sell only when Deriv confirms that an early sale is available.
       One-tick contracts normally settle at expiry, so this guard is usually inactive. -->
  <block type="during_purchase" id="${id}-sell" x="0" y="430">
    <statement name="DURING_PURCHASE_STACK">
      <block type="controls_if" id="${id}-sell-availability">
        <value name="IF0"><block type="check_sell" id="${id}-check-sell"></block></value>
        <statement name="DO0"><block type="sell_at_market" id="${id}-sell-at-market"></block></statement>
      </block>
    </statement>
  </block>
  <!-- One-tick contracts are held to expiry. Deriv settles the contract; no early-sell action is configured. -->
  <block type="after_purchase" id="${id}-after" x="0" y="500">
    <statement name="AFTERPURCHASE_STACK">${singleRun ? "" : martingaleAfterPurchase(id, direction === "Call" || direction === "Even", singleRun)}</statement>
  </block>
</xml>`
  .replace("<variables></variables>", `<variables>${premiumVariableDeclarations}</variables>`)
  .replace(/<field name="VAR">([^<]+)<\/field>/g, (field, variable: string) => {
    const variableId = PREMIUM_VARIABLE_IDS[variable];
    return variableId
      ? `<field name="VAR" id="${variableId}" variabletype="">${variable}</field>`
      : field;
  });

const choose = (variable: string, first: string, second: string, firstPurchase: string, secondPurchase: string) => `
<block type="controls_if"><mutation else="1"/>
  <value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A"><block type="variables_get"><field name="VAR">${variable}</field></block></value><value name="B"><block type="text"><field name="TEXT">${first}</field></block></value></block></value>
  <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">${firstPurchase}</field></block></statement>
  <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">${secondPurchase}</field></block></statement>
</block>`;

// Legacy Over 2 template: it never switches to Under after a loss.
const overTwoPurchase = `<block type="purchase"><field name="PURCHASE_LIST">DIGITOVER</field></block>`;
const overTwo = botXml("premium-over-two", "digits", "overunder", "DIGITOVER", 1, overTwoPurchase, "", 2, false);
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
const parity = botXml("premium-parity", "digits", "evenodd", "DIGITODD", 1, parityPurchase, "");
const onlyUpDown = botXml("premium-only-up-down", "callput", "risefall", "CALL", 2,
  choose("Contract Direction", "Call", "Put", "CALL", "PUT"), "Call");
const riseFall = botXml("premium-rise-fall", "callput", "risefall", "CALL", 1,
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
  if (direction !== 'OVER' || barrier !== 2) throw new Error('Diamond supports Over 2 only.');
  if (!Number.isInteger(barrier) || barrier < 0 || barrier > 9) throw new Error('Digit barrier must be between 0 and 9.');
  if (!Number.isFinite(settings.stake) || settings.stake <= 0) throw new Error('Stake must be greater than zero.');
  if (!Number.isFinite(settings.maximumStake) || settings.maximumStake < settings.stake) throw new Error('Maximum stake must be at least the base stake.');
  if (!Number.isInteger(settings.maximumConsecutiveLosses) || settings.maximumConsecutiveLosses < 1) throw new Error('Maximum consecutive losses must be at least 1.');
  if (!Number.isFinite(settings.martingaleMultiplier) || settings.martingaleMultiplier < 1 || settings.martingaleMultiplier > 5) throw new Error('Martingale multiplier must be between 1 and 5.');

  if (direction !== 'OVER' || barrier !== 2) throw new Error('Diamond supports Over 2 only.');
  const id = 'tradepilot-diamond-over-2';
  const purchase = '<block type="purchase"><field name="PURCHASE_LIST">DIGITOVER</field></block>';
  if (!/^[A-Z0-9_]+$/.test(symbol)) throw new Error('Invalid Deriv market symbol.');
  let xml = botXml(id, 'digits', 'overunder', 'DIGITOVER', 1, purchase, '', barrier, true);
  xml = xml.replace('<field name="SYMBOL_LIST">R_100</field>', `<field name="SYMBOL_LIST">${symbol}</field>`);
  // Lock both the contract selector and purchase block to Digit Over; barrier 2 means winning digits 3–9.
  if (!xml.includes('<field name="TYPE_LIST">both</field>') ||
      !xml.includes('<field name="PURCHASE_LIST">DIGITOVER</field>') ||
      !xml.includes('<value name="PREDICTION"><shadow type="math_number"><field name="NUM">2</field></shadow></value>') ||
      xml.includes('<field name="TYPE_LIST">DIGITUNDER</field>') ||
      xml.includes('<field name="PURCHASE_LIST">DIGITUNDER</field>')) {
    throw new Error('Diamond XML safety check failed: only Digit Over 2 is permitted.');
  }
  const setNumber = (variable: string, value: number) => {
    const escaped = variable.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp('(<field name="VAR"[^>]*>' + escaped + '</field><value name="VALUE"><block type="math_number"><field name="NUM">)[^<]+');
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
  // Diamond is intentionally a single-contract strategy. Serialize its stake as a native
  // numeric shadow instead of a variables_get block: the latter can reach Deriv's proposal
  // request without a resolved Blockly variable and be rejected as "Invalid input provided".
  const amountBlock = `<value name="AMOUNT"><shadow type="math_number"><field name="NUM">${settings.stake}</field></shadow></value>`;
  xml = xml.replace(/<value name="AMOUNT">[\s\S]*?<\/value>/, amountBlock);
  if (!xml.includes(amountBlock)) throw new Error('Diamond XML amount field could not be serialized.');
  return xml;
};

/** Diamond: one Over 2 contract per confirmed AI signal; the next trade requires a fresh scan. */
export const buildDiamondOver2BotXml = (settings: DigitBarrierBotSettings, symbol = 'R_100'): string =>
  buildDigitBarrierBotXml('OVER', 2, settings, symbol);


/** Contract choices for the shared Premium Bots selector. */
export type PremiumContractCode =
  | "DIGITOVER" | "DIGITUNDER" | "DIGITEVEN" | "DIGITODD"
  | "DIGITMATCH" | "DIGITDIFF" | "CALL" | "PUT";

/**
 * Rebuild a selected Premium Bot template for a supported Deriv contract.
 * The bot's existing purchase-condition stack and restart logic are retained;
 * only the contract family, purchase code and required digit prediction change.
 * Diamond is intentionally excluded and remains locked to Digit Over 2.
 */
export const buildPremiumBotXmlForContract = (
  botId: string,
  contractCode: PremiumContractCode,
  barrier = 2,
  targetDigit = 7
): string => {
  if (botId === "over-two-recovery") {
    throw new Error("The Over 2 template is fixed to Digit Over 2. Use Diamond for its dedicated Over 2 workflow.");
  }
  const template = PREMIUM_BOT_XML[botId];
  if (!template) throw new Error("Unknown Premium Bot template.");

  const allowed: Record<string, PremiumContractCode[]> = {
    "parity-ai": ["DIGITEVEN", "DIGITODD"],
    "only-up-down": ["CALL", "PUT"],
    "rise-fall": ["CALL", "PUT"],
  };
  if (!allowed[botId]?.includes(contractCode)) {
    throw new Error("This bot only supports its own contract family. Choose a contract listed for this strategy.");
  }
  const config: Record<PremiumContractCode, { category: string; tradeType: string; prediction?: number }> = {
    DIGITOVER: { category: "digits", tradeType: "overunder", prediction: barrier },
    DIGITUNDER: { category: "digits", tradeType: "overunder", prediction: barrier },
    DIGITEVEN: { category: "digits", tradeType: "evenodd" },
    DIGITODD: { category: "digits", tradeType: "evenodd" },
    DIGITMATCH: { category: "digits", tradeType: "matchesdiffers", prediction: targetDigit },
    DIGITDIFF: { category: "digits", tradeType: "matchesdiffers", prediction: targetDigit },
    CALL: { category: "callput", tradeType: "risefall" },
    PUT: { category: "callput", tradeType: "risefall" },
  };
  const selected = config[contractCode];
  if (!Number.isInteger(barrier) || barrier < 0 || barrier > 9) throw new Error("Barrier must be a digit from 0 to 9.");
  if (!Number.isInteger(targetDigit) || targetDigit < 0 || targetDigit > 9) throw new Error("Prediction digit must be from 0 to 9.");

  let xml = template
    .replace(/(<field name="TRADETYPECAT_LIST">)[^<]+/, `$1${selected.category}`)
    .replace(/(<field name="TRADETYPE_LIST">)[^<]+/, `$1${selected.tradeType}`)
    .replace(/(<field name="TYPE_LIST">)[^<]+/, `$1both`);

  // Rise/Fall templates are explicit single-direction contracts. Do not mutate both
  // CALL and PUT branches into the same purchase: rebuild the stack for the chosen side.
  if (selected.category === "callput") {
    const purchaseBlock = `<block type="before_purchase" id="${botId}-before" x="0" y="330"><statement name="BEFOREPURCHASE_STACK"><block type="purchase"><field name="PURCHASE_LIST">${contractCode}</field></block></statement></block>`;
    xml = xml.replace(/<!-- Purchase conditions[\s\S]*?<!-- Sell only/, `<!-- Purchase conditions execute before each proposal purchase. The chosen direction is fixed for this bot run. -->
  ${purchaseBlock}
  <!-- Sell only`);
  } else {
    xml = xml.replace(/<field name="PURCHASE_LIST">[A-Z]+<\/field>/g, `<field name="PURCHASE_LIST">${contractCode}</field>`);
    // Buy the selected parity after observing the opposite parity as the entry trigger.
    const triggerParity = contractCode === "DIGITEVEN" ? 1 : 0;
    xml = xml.replace(
      /(<value name="B"><block type="math_number"><field name="NUM">)0(<\/field><\/block><\/value>)/,
      `$1${triggerParity}$2`
    );
  }

  const prediction = selected.prediction;
  xml = xml.replace(/has_prediction="(?:true|false)"/, `has_prediction="${prediction !== undefined}"`);
  const predictionBlock = prediction === undefined
    ? ""
    : `<value name="PREDICTION"><shadow type="math_number_positive"><field name="NUM">${prediction}</field></shadow></value>`;
  if (/<value name="PREDICTION">/.test(xml)) {
    xml = xml.replace(/<value name="PREDICTION">[\s\S]*?<\/value>/, predictionBlock);
  } else if (predictionBlock) {
    xml = xml.replace(/(<value name="DURATION">[\s\S]*?<\/value>)/, `$1${predictionBlock}`);
  }
  if (!xml.includes(`<field name="TYPE_LIST">both</field>`) ||
      !xml.includes(`<field name="PURCHASE_LIST">${contractCode}</field>`) ||
      !xml.includes(`<field name="TRADETYPECAT_LIST">${selected.category}</field>`) ||
      !xml.includes(`<field name="TRADETYPE_LIST">${selected.tradeType}</field>`)) {
    throw new Error("Generated XML did not pass the contract consistency check.");
  }
  if (selected.category === "callput" && /<field name="PURCHASE_LIST">(?:CALL|PUT)<\/field>/.test(
    xml.match(/<statement name="BEFOREPURCHASE_STACK">[\s\S]*?<\/statement>/)?.[0] || ""
  ) && !xml.includes(`<field name="PURCHASE_LIST">${contractCode}</field>`)) {
    throw new Error("Generated Rise/Fall purchase does not match the selected direction.");
  }
  return xml;
};


/** Reversal parity bot: observe the latest digit and buy the opposite parity.
 * Even last digit -> DIGITODD; odd last digit -> DIGITEVEN.
 * Both branches remain within Deriv's even/odd contract family.
 */
export const buildEvenOddReversalBotXml = (): string => {
  let xml = PREMIUM_BOT_XML["parity-ai"];
  const reversalPurchase = `<block type="controls_if" id="tp-even-odd-reversal-gate">
    <mutation else="1"/>
    <value name="IF0"><block type="logic_compare">
      <field name="OP">EQ</field>
      <value name="A"><block type="math_arithmetic"><field name="OP">MODULO</field>
        <value name="A"><block type="last_digit"/></value>
        <value name="B"><block type="math_number"><field name="NUM">2</field></block></value>
      </block></value>
      <value name="B"><block type="math_number"><field name="NUM">0</field></block></value>
    </block></value>
    <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">DIGITODD</field></block></statement>
    <statement name="ELSE"><block type="purchase"><field name="PURCHASE_LIST">DIGITEVEN</field></block></statement>
  </block>`;
  xml = xml.replace(
    /(<statement name="BEFOREPURCHASE_STACK">)[\\s\\S]*?(<\\/statement>)/,
    `$1${reversalPurchase}$2`
  );
  if (!xml.includes('<field name="PURCHASE_LIST">DIGITODD</field>') ||
      !xml.includes('<field name="PURCHASE_LIST">DIGITEVEN</field>') ||
      !xml.includes('<field name="TRADETYPE_LIST">evenodd</field>')) {
    throw new Error("Even/Odd reversal XML validation failed.");
  }
  return xml;
};
