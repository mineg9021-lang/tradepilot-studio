interface Env {
  AI: { run(model: string, input: Record<string, unknown>): Promise<{ response?: string }> };
  ASSETS: { fetch(request: Request): Promise<Response> };
}
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const SYSTEM = `You are the Deriv DBot XML engineer for TradePilot Studio. Generate one complete Blockly XML document for Deriv DBot.
Return ONLY XML, no markdown or explanation. The XML must use the registered Deriv Blockly block types and standard DBot schema.
Mandatory top-level blocks: trade_definition, before_purchase, during_purchase, after_purchase.
Inside trade_definition include TRADE_OPTIONS with market, trade type, contract type, candle interval, restart buy/sell and restart on error blocks; SUBMARKET with duration, currency, amount and prediction only where the contract requires it; INITIALIZATION with every variable initialized.
before_purchase must contain a real purchase condition and purchase block(s), not an empty placeholder.
during_purchase must contain an explicit sell/hold policy using supported Deriv check-sell behavior; never invent unsupported exit blocks. If the contract is intended to expire, explicitly encode expiry/hold-to-settlement behavior and explain it in XML comments.
after_purchase must inspect settled win/loss, update results and stake safely, enforce configured stop loss, take profit and maximum consecutive losses, then trade_again only while restart conditions permit.
Run-once-at-start logic belongs in INITIALIZATION and must initialize every variable before first purchase.
Use a 1 USD base stake, 8 USD maximum stake, 2x loss progression capped at 8 USD, reset after a win or 3 consecutive losses unless user specifies other values. Never claim profitability or a win rate.
Use the user's exact market/contract/entry/exit logic. If a requested rule cannot be represented by known Deriv blocks, return a minimal valid XML template only if safe, and add an XML comment clearly marking the unsupported requirement; do not fabricate block types.
Use XML escaped text and unique block IDs. Root: <xml xmlns="http://www.w3.org/1999/xhtml" collection="false" is_dbot="true">.`;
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
        const required = ["trade_definition", "before_purchase", "during_purchase", "after_purchase", "trade_definition_market", "trade_definition_tradetype", "trade_definition_contracttype", "trade_definition_restartbuysell", "trade_definition_restartonerror", "trade_definition_tradeoptions", "trade_again"];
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
