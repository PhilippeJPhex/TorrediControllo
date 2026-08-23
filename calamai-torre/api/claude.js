import { kv } from "@vercel/kv";
import { checkAuth } from "./_auth.js";
import { USAGE_KEY } from "./usage.js";

/* ============================================================
   Motore LLM: Gemini (gratuito) prioritario, Anthropic a
   pagamento come riserva. Il resto dell'app chiama sempre
   /api/claude e riceve { text }: non sa quale motore ha
   risposto (campo "engine" nella risposta, informativo).

   Se GEMINI_API_KEY non è impostata, si salta dritti ad
   Anthropic. Qualunque errore Gemini (chiave assente, quota
   esaurita, servizio non raggiungibile, risposta malformata)
   fa cadere su Anthropic — Gemini è un tentativo "gratis prima",
   non un requisito.
   ============================================================ */

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

/* Registrazione dell'uso stimato (vedi api/usage.js per il dettaglio).
   Best-effort: se la scrittura fallisce non deve far fallire la risposta
   all'utente, la contabilità è un'aggiunta, non il cuore della funzione. */
async function recordGeminiCall() {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const usage = (await kv.get(USAGE_KEY)) || {};
    const g = usage.gemini?.day === today ? usage.gemini : { day: today, count: 0 };
    await kv.set(USAGE_KEY, { ...usage, gemini: { day: today, count: g.count + 1 } });
  } catch (e) { console.error("[claude] registrazione uso Gemini fallita:", e.message); }
}

async function recordAnthropicUsage(inputTokens, outputTokens) {
  try {
    const month = new Date().toISOString().slice(0, 7);
    const usage = (await kv.get(USAGE_KEY)) || {};
    const a = usage.anthropic?.month === month ? usage.anthropic : { month, inputTokens: 0, outputTokens: 0 };
    await kv.set(USAGE_KEY, {
      ...usage,
      anthropic: { month, inputTokens: a.inputTokens + (inputTokens || 0), outputTokens: a.outputTokens + (outputTokens || 0) },
    });
  } catch (e) { console.error("[claude] registrazione uso Anthropic fallita:", e.message); }
}

async function callGemini(prompt, useSearch, maxTokens) {
  const body = {
    model: GEMINI_MODEL,
    input: prompt,
    generation_config: { max_output_tokens: Math.min(8000, maxTokens) },
  };
  if (useSearch) {
    body.tools = [{ type: "google_search", search_types: ["web_search"] }];
  }

  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok || data.error) {
    throw new Error(data.error?.message || `Gemini HTTP ${r.status}`);
  }

  const text = (data.steps || [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  if (!text) throw new Error("Gemini: risposta senza testo");

  await recordGeminiCall();
  return text;
}

/* Messaggi più chiari per i due casi che contano davvero:
   credito esaurito (400, non ha un error.type dedicato in Anthropic,
   va riconosciuto sul messaggio) e rate limit (429, questo sì pulito). */
function friendlyAnthropicError(status, errorObj) {
  const raw = errorObj?.message || `HTTP ${status}`;
  if (status === 429) return "Limite di richieste Anthropic raggiunto. Riprova tra qualche istante.";
  if (status === 400 && /credit balance/i.test(raw)) {
    return "Credito Anthropic esaurito (o chiave non valida per questo modello). Controlla Plans & Billing su console.anthropic.com.";
  }
  return raw;
}

async function callAnthropic(prompt, useSearch, maxTokens) {
  const body = {
    model: "claude-sonnet-5",
    max_tokens: Math.min(4000, maxTokens),
    messages: [{ role: "user", content: prompt }],
  };
  if (useSearch) {
    body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];
  }

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (data.error) {
    const err = new Error(friendlyAnthropicError(r.status, data.error));
    err.status = r.status;
    err.errorType = data.error.type;
    throw err;
  }

  await recordAnthropicUsage(data.usage?.input_tokens, data.usage?.output_tokens);

  return (data.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!checkAuth(req)) return res.status(401).json({ error: "Non autorizzato" });

  const { prompt, useSearch = false, maxTokens = 1500 } = req.body || {};
  if (!prompt) return res.status(400).json({ error: "prompt mancante" });

  if (process.env.GEMINI_API_KEY) {
    try {
      const text = await callGemini(prompt, useSearch, maxTokens);
      return res.status(200).json({ text, engine: "gemini" });
    } catch (e) {
      console.error("[claude] Gemini non disponibile, fallback su Anthropic:", e.message);
    }
  }

  try {
    const text = await callAnthropic(prompt, useSearch, maxTokens);
    return res.status(200).json({ text, engine: "anthropic" });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message, errorType: e.errorType });
  }
}
