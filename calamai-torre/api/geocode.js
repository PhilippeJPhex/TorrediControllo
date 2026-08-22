import { checkAuth } from "./_auth.js";

/* Geocodifica indirizzi -> lat/lng via Nominatim (OpenStreetMap), lato server:
   - User-Agent obbligatorio secondo la policy Nominatim, impostabile con la
     variabile d'ambiente NOMINATIM_USER_AGENT (nome app + contatto reale).
   - Limite di 1 richiesta/secondo: throttling sequenziale qui sotto.
   - Batch limitato per restare sotto il timeout delle funzioni serverless;
     il client deve spezzare gruppi più grandi in più chiamate. */
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = process.env.NOMINATIM_USER_AGENT
  || "TorreDiControllo-CalamaiWatches/1.0 (contatto non configurato: impostare NOMINATIM_USER_AGENT)";
const MAX_BATCH = 8;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function geocodeOne(query) {
  const url = `${NOMINATIM_URL}?format=json&limit=1&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT, "Accept-Language": "it" } });
  if (!r.ok) return null;
  const j = await r.json();
  if (!Array.isArray(j) || !j.length) return null;
  const lat = parseFloat(j[0].lat), lng = parseFloat(j[0].lon);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}

export default async function handler(req, res) {
  if (!checkAuth(req)) return res.status(401).json({ error: "Non autorizzato" });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const indirizzi = Array.isArray(req.body?.indirizzi) ? req.body.indirizzi : [];
  if (!indirizzi.length) return res.status(400).json({ error: "Nessun indirizzo da geocodificare." });
  if (indirizzi.length > MAX_BATCH) {
    return res.status(400).json({ error: `Troppi indirizzi in un solo batch (max ${MAX_BATCH}). Suddividi la richiesta.` });
  }

  const risultati = [];
  for (let i = 0; i < indirizzi.length; i++) {
    const { id, query } = indirizzi[i] || {};
    let coords = null;
    if (id && query) {
      try { coords = await geocodeOne(query); } catch (e) { coords = null; }
    }
    risultati.push({ id, lat: coords?.lat ?? null, lng: coords?.lng ?? null });
    if (i < indirizzi.length - 1) await sleep(1100);
  }

  return res.status(200).json({ risultati });
}
