import { kv } from "@vercel/kv";
import { checkAuth } from "./_auth.js";

/* Persistenza del modulo Rotta, isolata dal blob principale (calamai-comms-v1):
   Rotta salva con debounce a 700ms, un blob condiviso creerebbe clobbering
   fra le scritture di Rotta e quelle degli altri tab nella stessa sessione. */
const KEY = "calamai-rotta-v1";
const KEY_BACKUP = "calamai-rotta-v1-backup";

export default async function handler(req, res) {
  if (!checkAuth(req)) return res.status(401).json({ error: "Non autorizzato" });

  try {
    if (req.method === "GET") {
      const state = await kv.get(KEY);
      return res.status(200).json({ state: state ?? null });
    }

    if (req.method === "POST") {
      const state = req.body?.state;
      if (!state || typeof state !== "object") {
        return res.status(400).json({ error: 'Corpo non valido: manca "state".' });
      }

      const precedente = await kv.get(KEY);
      if (precedente) await kv.set(KEY_BACKUP, precedente);

      await kv.set(KEY, state);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    console.error("[rotta]", e);
    return res.status(500).json({ error: "Errore nel salvataggio." });
  }
}
