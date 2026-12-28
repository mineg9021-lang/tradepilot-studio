import { PREMIUM_BOT_XML } from "./pages/premium-bots/premium-bot-xml";

interface Env {
  AI: { run(model: string, input: Record<string, unknown>): Promise<{ response?: string }> };
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: any;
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


const AUTH_SESSION_SECONDS = 60 * 60 * 24 * 7;
const encoder = new TextEncoder();
const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
};
const fromBase64Url = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
};
const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (value: string) => toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
const derivePasswordHash = async (password: string, salt: Uint8Array) => {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBuffer, iterations: 310000 }, key, 256);
  return toBase64Url(new Uint8Array(bits));
};
const constantTimeEqual = (left: string, right: string) => {
  const a = encoder.encode(left), b = encoder.encode(right);
  let difference = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index++) difference |= (a[index] || 0) ^ (b[index] || 0);
  return difference === 0;
};
const authJson = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const getCookie = (request: Request, name: string) => {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.split(";").map(part => part.trim()).find(part => part.startsWith(name + "="));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
};
const setSessionCookie = (token: string) => "tp_session=" + encodeURIComponent(token) + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=" + AUTH_SESSION_SECONDS;
const clearSessionCookie = () => "tp_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";
const sameOrigin = (request: Request) => {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
};
async function allowAuthAttempt(env: Env, request: Request, key: string): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rateKey = await sha256(key + ":" + ip);
  const current = await env.DB.prepare("SELECT window_started_at, attempts FROM auth_rate_limits WHERE rate_key = ?").bind(rateKey).first();
  if (!current || now - Number(current.window_started_at) >= 900) {
    await env.DB.prepare("INSERT INTO auth_rate_limits (rate_key, window_started_at, attempts) VALUES (?, ?, 1) ON CONFLICT(rate_key) DO UPDATE SET window_started_at = excluded.window_started_at, attempts = 1").bind(rateKey, now).run();
    return true;
  }
  if (Number(current.attempts) >= 10) return false;
  await env.DB.prepare("UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE rate_key = ?").bind(rateKey).run();
  return true;
}
async function currentAuthUser(request: Request, env: Env) {
  const token = getCookie(request, "tp_session");
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare("SELECT u.id, u.email, u.email_verified FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?").bind(tokenHash, now).first();
  return row ? { id: row.id as string, email: row.email as string, emailVerified: Boolean(row.email_verified) } : null;
}
async function createAuthSession(env: Env, userId: string) {
  const token = randomToken(), now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), userId, now, now + AUTH_SESSION_SECONDS).run();
  return token;
}
async function handleAuth(request: Request, env: Env, url: URL): Promise<Response | null> {
  const path = url.pathname;
  if (!path.startsWith("/api/auth/")) return null;
  if (!sameOrigin(request)) return authJson({ error: "Cross-origin request rejected." }, 403);
  if (path === "/api/auth/me" && request.method === "GET") return authJson({ user: await currentAuthUser(request, env) });
  if (path === "/api/auth/logout" && request.method === "POST") {
    const token = getCookie(request, "tp_session");
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    return authJson({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
  }
  if ((path === "/api/auth/register" || path === "/api/auth/login") && request.method === "POST") {
    const body = await request.json() as { email?: string; password?: string };
    const email = String(body.email || "").trim().toLowerCase(), password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return authJson({ error: "Enter a valid email address." }, 400);
    if (password.length < 12 || password.length > 128) return authJson({ error: "Password must be 12–128 characters." }, 400);
    if (!(await allowAuthAttempt(env, request, path))) return authJson({ error: "Too many attempts. Please wait 15 minutes and try again." }, 429);
    if (path.endsWith("/register")) {
      const id = crypto.randomUUID(), salt = crypto.getRandomValues(new Uint8Array(16)), now = Math.floor(Date.now() / 1000);
      const passwordHash = await derivePasswordHash(password, salt);
      try {
        await env.DB.prepare("INSERT INTO users (id, email, password_salt, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)").bind(id, email, toBase64Url(salt), passwordHash, now, now).run();
      } catch {
        return authJson({ error: "An account with this email may already exist." }, 409);
      }
      const token = await createAuthSession(env, id);
      return authJson({ user: { id, email, emailVerified: false }, emailVerification: "not_configured" }, 201, { "Set-Cookie": setSessionCookie(token) });
    }
    const user = await env.DB.prepare("SELECT id, email, password_salt, password_hash, email_verified FROM users WHERE email = ?").bind(email).first();
    const salt = user?.password_salt ? fromBase64Url(String(user.password_salt)) : new Uint8Array(16);
    const candidate = await derivePasswordHash(password, salt);
    if (!user || !constantTimeEqual(candidate, String(user.password_hash || ""))) return authJson({ error: "Email or password is incorrect." }, 401);
    const token = await createAuthSession(env, String(user.id));
    return authJson({ user: { id: user.id, email: user.email, emailVerified: Boolean(user.email_verified) }, emailVerification: "not_configured" }, 200, { "Set-Cookie": setSessionCookie(token) });
  }
  return authJson({ error: "Method not allowed." }, 405, { Allow: "GET, POST" });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const authResponse = await handleAuth(request, env, url);
    if (authResponse) return authResponse;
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
