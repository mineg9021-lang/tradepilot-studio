interface Env {
  AI: { run(model: string, input: Record<string, unknown>): Promise<{ response?: string }> };
  ASSETS: { fetch(request: Request): Promise<Response> };
}
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const SYSTEM = `You are the Deriv DBot XML engineer for TradePilot Studio. Generate one complete Blockly XML document for Deriv DBot.
Return ONLY XML, no markdown or explanation. The XML must use the registered Deriv Blockly block types and standard DBot schema.
Mandatory top-level blocks: trade_definition, before_purchase and after_purchase. Do not require a top-level during_purchase block: standard Deriv DBot XML does not use it as a mandatory section. Only include a during-purchase/early-sell structure when the exact supported Deriv Blockly blocks and contract type permit it.
Inside trade_definition use the exact DBot shape: a TRADE_OPTIONS statement containing a next-chain of trade_definition_market, trade_definition_tradetype, trade_definition_contracttype, trade_definition_candleinterval, trade_definition_restartbuysell and trade_definition_restartonerror; a SUBMARKET statement containing trade_definition_tradeoptions with duration, currency, amount and prediction only where required; and an INITIALIZATION statement containing variables_set chains for every variable used later.
before_purchase must contain a real purchase condition and purchase block(s), not an empty placeholder.
Sell/exit policy: do not invent a top-level during_purchase section or unsupported sell blocks. For one-tick or expiry-based contracts, use the valid Deriv hold-to-expiry/settlement flow and add an XML comment explicitly stating that no early sale is configured. If the user requests early selling, only encode it when the exact relevant block is confirmed to be a registered Deriv DBot block; otherwise explain the limitation in an XML comment and preserve valid expiry settlement.
after_purchase must contain a non-empty AFTERPURCHASE_STACK that checks settled win/loss, updates results and stake safely, enforces configured stop loss, take profit and maximum consecutive losses, then places trade_again as the final restart action only while restart conditions permit.
Run-once-at-start logic belongs in INITIALIZATION and must initialize every variable before first purchase.
Use a 1 USD base stake, 8 USD maximum stake, 2x loss progression capped at 8 USD, reset after a win or 3 consecutive losses unless user specifies other values. Never claim profitability or a win rate.
Use the user's exact market/contract/entry/exit logic. If a requested rule cannot be represented by known Deriv blocks, return a minimal valid XML template only if safe, and add an XML comment clearly marking the unsupported requirement; do not fabricate block types.
Use only standard registered Deriv DBot block types; never invent blocks, fields, mutation names or statement names. The TRADE_OPTIONS, SUBMARKET, INITIALIZATION, BEFOREPURCHASE_STACK and AFTERPURCHASE_STACK statements must contain valid blocks; do not invent DURINGPURCHASE_STACK. Add clear XML comments for the five requested sections. Use XML escaped text and unique block IDs. Root: <xml xmlns="http://www.w3.org/1999/xhtml" collection="false" is_dbot="true">.`;
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/generate-bot" && request.method === "POST") {
      try {
        const body = await request.json() as { prompt?: string };
        const prompt = String(body.prompt || "").trim();
        if (prompt.length < 12 || prompt.length > 5000) return Response.json({ error: "Describe the bot in at least 12 characters (maximum 5,000)." }, { status: 400 });
        const result = await env.AI.run(MODEL, {
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: "Create the complete bot XML for this specification:\n" + prompt }
          ],
          max_tokens: 12000,
          temperature: 0.1
        });
        const xml = String(result.response || "").replace(/^```(?:xml)?\s*/i, "").replace(/\s*```$/i, "").replace(/^<\?xml[^>]*>\s*/i, "").trim();
        if (!xml.startsWith("<xml") || !xml.includes("</xml>")) return Response.json({ error: "The AI did not return a complete XML document. Please refine the strategy description and try again." }, { status: 422 });
        const required = ["trade_definition", "before_purchase", "after_purchase", "trade_definition_market", "trade_definition_tradetype", "trade_definition_contracttype", "trade_definition_restartbuysell", "trade_definition_restartonerror", "trade_definition_tradeoptions", "trade_again"];
        const missing = required.filter(type => !new RegExp("<block\\s+[^>]*type=[\"']" + type + "[\"']").test(xml));
        if (missing.length) return Response.json({ error: "Generated XML is incomplete. Missing required blocks: " + missing.join(", ") + ". Please refine the request or try again." }, { status: 422 });
        return Response.json({ xml, model: MODEL, validation: "required-blocks-present" });
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : "AI generation failed. Please try again." }, { status: 500 });
      }
    }
    return env.ASSETS.fetch(request);
  }
};
