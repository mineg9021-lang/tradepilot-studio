import { PREMIUM_BOT_XML } from "./pages/premium-bots/premium-bot-xml";

interface Env {
  AI: { run(model: string, input: Record<string, unknown>): Promise<{ response?: string }> };
  ASSETS: { fetch(request: Request): Promise<Response> };
}
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

type Strategy = "over-two-recovery" | "parity-ai" | "only-up-down" | "rise-fall" | "unsupported";
type Plan = { strategy: Strategy; symbol: string; baseStake: number; maxStake: number; duration: number; explanation: string };

const SYMBOLS = new Set(["R_10", "R_25", "R_50", "R_75", "R_100", "1HZ10V", "1HZ15V", "1HZ25V", "1HZ30V", "1HZ50V", "1HZ75V", "1HZ90V", "1HZ100V"]);
const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;

function parsePlan(raw: string): Plan {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI strategy planner did not return structured settings. Please try a clearer strategy description.");
  const data = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  const allowed: Strategy[] = ["over-two-recovery", "parity-ai", "only-up-down", "rise-fall", "unsupported"];
  const strategy = allowed.includes(data.strategy as Strategy) ? data.strategy as Strategy : "unsupported";
  const symbol = typeof data.symbol === "string" && SYMBOLS.has(data.symbol) ? data.symbol : "R_100";
  const baseStake = clamp(data.baseStake, 0.35, 1000, 1);
  const maxStake = clamp(data.maxStake, baseStake, 1000, Math.max(8, baseStake));
  const duration = Math.round(clamp(data.duration, 1, 10, strategy === "only-up-down" ? 2 : 1));
  return { strategy, symbol, baseStake, maxStake, duration, explanation: typeof data.explanation === "string" ? data.explanation.slice(0, 500) : "" };
}

function compile(plan: Plan): string {
  const ids: Record<Exclude<Strategy, "unsupported">, string> = {
    "over-two-recovery": "over-two-recovery",
    "parity-ai": "parity-ai",
    "only-up-down": "only-up-down",
    "rise-fall": "rise-fall",
  };
  if (plan.strategy === "unsupported") throw new Error("This request does not match a verified built-in Deriv strategy yet. The generator will not invent Blockly blocks. Try Digit Over 2, Even-trigger-to-ODD, Even/Odd, Only Up/Down, or Rise/Fall.");
  let xml = PREMIUM_BOT_XML[ids[plan.strategy]];
  if (!xml) throw new Error("No verified XML template is available for the selected strategy.");
  xml = xml.replace(/<field name="SYMBOL_LIST">[^<]+<\/field>/, `<field name="SYMBOL_LIST">${plan.symbol}</field>`);
  xml = xml.replace(/(<value name="DURATION"><shadow type="math_number_positive"><field name="NUM">)\d+(<\/field>)/, `$1${plan.duration}$2`);
  xml = xml.replace(/(<field name="VAR">Premium Base Stake<\/field><value name="VALUE"><block type="math_number"><field name="NUM">)\d+(<\/field>)/, `$1${plan.baseStake}$2`);
  xml = xml.replace(/(<field name="VAR">Premium Maximum Stake<\/field><value name="VALUE"><block type="math_number"><field name="NUM">)\d+(<\/field>)/, `$1${plan.maxStake}$2`);
  return xml;
}

function validateCompiledXml(xml: string, strategy: Strategy): void {
  const singleRun = strategy === "over-two-recovery";
  const required = [
    "trade_definition",
    "before_purchase",
    "after_purchase",
    "trade_definition_market",
    "trade_definition_tradetype",
    "trade_definition_contracttype",
    "trade_definition_restartbuysell",
    "trade_definition_restartonerror",
    "trade_definition_tradeoptions",
  ];

  if (!xml.startsWith("<xml") || !xml.includes("</xml>")) {
    throw new Error("The XML compiler did not produce a complete document.");
  }

  for (const type of required) {
    if (!new RegExp(`<block\s+[^>]*type=["']${type}["']`).test(xml)) {
      throw new Error(`Verified XML template is missing required block: ${type}`);
    }
  }

  if (!singleRun && !/<block\s+[^>]*type=["']trade_again["']/.test(xml)) {
    throw new Error("Verified repeating template is missing trade_again.");
  }

  for (const statement of ["TRADE_OPTIONS", "INITIALIZATION", "SUBMARKET", "BEFOREPURCHASE_STACK", "AFTERPURCHASE_STACK"]) {
    const pattern = new RegExp(`<statement\s+name=["']${statement}["']>`);
    if (!pattern.test(xml)) {
      throw new Error(`Verified XML template is missing ${statement}.`);
    }

    if (!(singleRun && statement === "AFTERPURCHASE_STACK")) {
      const content = xml.split(pattern)[1];
      if (!content || !/^\s*<block/.test(content)) {
        throw new Error(`Verified XML template has an empty ${statement} section.`);
      }
    }
  }
}
const PLANNER = `You are a strategy-to-configuration parser for a Deriv DBot compiler. You do NOT write XML or Blockly code. Return only one JSON object with keys strategy, symbol, baseStake, maxStake, duration, explanation. strategy must be exactly one of: over-two-recovery, parity-ai, only-up-down, rise-fall, unsupported. Map Digit Over 2 to over-two-recovery. Choose unsupported if the requested entry/exit logic cannot be represented by those exact templates. Map "odd only after an even last digit" to parity-ai. Map a request for rising/falling or call/put direction selection to rise-fall or only-up-down as appropriate. Supported symbols: R_10, R_25, R_50, R_75, R_100, 1HZ10V, 1HZ15V, 1HZ25V, 1HZ30V, 1HZ50V, 1HZ75V, 1HZ90V, 1HZ100V. Use R_100 if no market is specified. Stake defaults: baseStake 1 USD, maxStake 8 USD. Duration is ticks, default 1 (only-up-down defaults 2). Keep baseStake between 0.35 and 1000, maxStake >= baseStake and <=1000, duration 1-10. Do not claim a strategy is profitable. Never invent additional strategies or custom Blockly logic. User request follows:`;



export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/generate-bot" && request.method === "POST") {
      try {
        const body = await request.json() as { prompt?: string };
        const prompt = String(body.prompt || "").trim();
        if (prompt.length < 12 || prompt.length > 5000) return Response.json({ error: "Describe the bot in at least 12 characters (maximum 5,000)." }, { status: 400 });
        const result = await env.AI.run(MODEL, {
          messages: [{ role: "system", content: PLANNER }, { role: "user", content: prompt }],
          max_tokens: 700,
          temperature: 0
        });
        const plan = parsePlan(String(result.response || ""));
        const xml = compile(plan);
        validateCompiledXml(xml, plan.strategy);
        return Response.json({ xml, strategy: plan.strategy, symbol: plan.symbol, settings: { baseStake: plan.baseStake, maxStake: plan.maxStake, duration: plan.duration }, explanation: plan.explanation, model: MODEL, validation: "compiled-from-verified-template" });
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : "AI XML generation failed. Please try again." }, { status: 422 });
      }
    }
    return env.ASSETS.fetch(request);
  }
};
