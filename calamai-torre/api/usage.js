import { kv } from "@vercel/kv";
import { checkAuth } from "./_auth.js";

/* Lettura del contatore d'uso stimato, scritto da api/claude.js ad ogni
   chiamata. Non è il saldo reale dell'account (nessuno dei due fornitori
   lo espone con una chiave normale) — è una stima interna:
   - Gemini: conteggio richieste di oggi, contro il tetto noto del tier
     gratuito (1500/giorno). Il giorno è calcolato in UTC, il reset vero
     di Google è a mezzanotte Pacifico: può sfasare fino a ~8 ore.
   - Anthropic: costo stimato dai token realmente usati questo mese
     solare, a tariffa pubblica ($2/M input, $10/M output — Claude Sonnet 5).
*/
export const USAGE_KEY = "calamai-usage-v1";

const PREZZO_INPUT_PER_M = 2;
const PREZZO_OUTPUT_PER_M = 10;

export default async function handler(req, res) {
  if (!checkAuth(req)) return res.status(401).json({ error: "Non autorizzato" });
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const today = new Date().toISOString().slice(0, 10);
  const month = new Date().toISOString().slice(0, 7);
  const usage = (await kv.get(USAGE_KEY)) || {};

  const gemini = usage.gemini?.day === today ? usage.gemini : { day: today, count: 0 };
  const anthropic = usage.anthropic?.month === month ? usage.anthropic : { month, inputTokens: 0, outputTokens: 0 };
  const costUsd = (anthropic.inputTokens / 1e6) * PREZZO_INPUT_PER_M + (anthropic.outputTokens / 1e6) * PREZZO_OUTPUT_PER_M;

  return res.status(200).json({
    gemini: { count: gemini.count, cap: 1500 },
    anthropic: { inputTokens: anthropic.inputTokens, outputTokens: anthropic.outputTokens, costUsd },
  });
}
