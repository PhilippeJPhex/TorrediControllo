import { kv } from "@vercel/kv";
import { checkAuth } from "./_auth.js";

/* Persistenza del modulo Ispo (schede competitor + rivenditori), isolata dal
   blob principale (calamai-comms-v1) per lo stesso motivo di calamai-rotta-v1:
   dati che crescono in modo indipendente non devono gonfiare il blob riscritto
   ad ogni salvataggio degli altri tab. */
const KEY = "calamai-ispo-v1";
const KEY_BACKUP = "calamai-ispo-v1-backup";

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
    console.error("[ispo]", e);
    return res.status(500).json({ error: "Errore nel salvataggio." });
  }
}
