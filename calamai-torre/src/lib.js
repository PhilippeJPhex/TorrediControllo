/* Utility condivise fra App.jsx e i moduli dei tab (Ispo.jsx).
   Estratte qui per evitare un import circolare (App.jsx <-> Ispo.jsx). */

export const uid = () => Math.random().toString(36).slice(2, 10);
export const fmtDT = (iso) => new Date(iso).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });

export const getKey = () => localStorage.getItem("dash-key") || "";

export async function api(path, opts = {}) {
  const r = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", "x-dashboard-key": getKey(), ...(opts.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error("AUTH");
  if (!r.ok || j.error) {
    const err = new Error(j.error || `HTTP ${r.status}`);
    err.status = r.status;
    err.errorType = j.errorType;
    throw err;
  }
  return j;
}

export async function callClaude(prompt, useSearch = false, maxTokens = 1500) {
  const j = await api("/api/claude", { method: "POST", body: JSON.stringify({ prompt, useSearch, maxTokens }) });
  return j.text;
}

export function extractJSON(txt) {
  const clean = txt.replace(/```json|```/g, "");
  const s = clean.indexOf("{");
  if (s === -1) throw new Error("Risposta senza JSON");
  let body = clean.slice(s, clean.lastIndexOf("}") + 1 || undefined);

  const tryParse = (str) => { try { return JSON.parse(str); } catch { return null; } };

  let parsed = tryParse(body);
  if (parsed) return parsed;

  /* Riparazione per risposte troncate: taglia all'ultimo oggetto completo
     e chiude le parentesi rimaste aperte (ignorando quelle dentro le stringhe). */
  const closersFor = (str) => {
    const stack = [];
    let inStr = false, esc = false;
    for (const ch of str) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === "{" || ch === "[") stack.push(ch);
      else if (ch === "}" || ch === "]") stack.pop();
    }
    return stack.reverse().map((c) => (c === "{" ? "}" : "]")).join("");
  };

  let cut = body.length;
  for (let attempt = 0; attempt < 30; attempt++) {
    cut = body.lastIndexOf("}", cut - 1);
    if (cut <= 0) break;
    const candidate = body.slice(0, cut + 1);
    parsed = tryParse(candidate + closersFor(candidate));
    if (parsed) return parsed;
  }
  throw new Error("JSON non riparabile");
}

export const BRAND_CONTEXT = `Orologi Calamai è un microbrand artigianale di orologi con sede a Fiesole (Toscana). Casse ricavate da acciaio di turbine aeronautiche militari (F-104 Starfighter, Panavia Tornado). Tre generazioni di tradizione familiare. Tagline: "Dal cielo al polso". Modelli: G50 Freccia (varianti blu, stone, marrone), MKIV (bianco, nero). Vendita diretta con "conto visione" gratuito. Fondatore e voce del brand: Francesco Calamai. Fase attuale: lancio comunicazione, notorietà molto bassa, budget contenuto.`;
