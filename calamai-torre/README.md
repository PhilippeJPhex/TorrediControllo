# Torre di Controllo — Orologi Calamai

Dashboard privata per la gestione della comunicazione: attività per stakeholder con scoring LLM e decadimento temporale, proiezioni "Piano di volo", schede competitor con web search reale e mappa rivenditori geocodificata (sezione Ispo), KPI automatici da N8N.

## Deploy in 5 passi

1. **Push su GitHub** (repo privato) e importa il progetto su [vercel.com](https://vercel.com) → Add New → Project (preset: Vite).
2. **Storage → Create Database → KV** → Connect to project (le variabili KV_* si aggiungono da sole).
3. **Settings → Environment Variables**, aggiungi:

   | Nome | Valore |
   |---|---|
   | `ANTHROPIC_API_KEY` | chiave da console.anthropic.com — riserva a pagamento, usata solo se Gemini non risponde |
   | `GEMINI_API_KEY` | chiave gratuita da aistudio.google.com — motore prioritario. Se assente, si salta dritti su Anthropic |
   | `GEMINI_MODEL` | opzionale, default `gemini-2.5-flash` (quello confermato sul tier gratuito) |
   | `DASHBOARD_PASSWORD` | password di accesso alla dashboard |
   | `INGEST_KEY` | stringa casuale lunga per il webhook N8N (`openssl rand -hex 24`) |
   | `NOMINATIM_USER_AGENT` | identificativo per la geocodifica rivenditori (sezione Ispo), es. `TorreDiControllo-Calamai/1.0 (mail@dominio.it)`. Nominatim (OpenStreetMap) richiede un contatto reale nello User-Agent: senza questa variabile la geocodifica funziona ma con un valore segnaposto, a rischio di blocco se il traffico cresce |

4. **Redeploy** (Deployments → ⋯ → Redeploy) per applicare le variabili.
5. Apri l'URL del progetto → login con la password.

## Webhook per N8N

`POST /api/ingest` con header `x-ingest-key: <INGEST_KEY>`:

```json
{ "kpis": [ { "id": "ig_followers", "value": 512, "date": "2026-07-09" } ] }
```

ID validi: `ig_followers`, `ig_engagement`, `gsc_clicks`, `gsc_impressions`, `newsletter`, `visioni`.

Test rapido:

```bash
curl -X POST https://TUO-PROGETTO.vercel.app/api/ingest \
  -H "Content-Type: application/json" \
  -H "x-ingest-key: LA_TUA_INGEST_KEY" \
  -d '{"kpis":[{"id":"ig_followers","value":123}]}'
```

## Sviluppo locale

```bash
npm install
vercel dev   # serve frontend + API insieme (richiede vercel CLI e le env in .env)
```

## Contatore d'uso (footer)

In basso a destra: richieste Gemini di oggi (su 1500/giorno, tetto del tier gratuito) e costo Anthropic stimato del mese, calcolato dai token realmente usati a tariffa pubblica ($2/M input, $10/M output). **Non è il saldo reale dell'account** — né Anthropic né Gemini espongono un saldo interrogabile con una chiave API normale, solo dashboard web (console.anthropic.com, aistudio.google.com). Il reset di Gemini è approssimato: calcolato in UTC, quello vero di Google è a mezzanotte Pacifico.

## Sicurezza

- Repo privato, sempre.
- Imposta un limite di spesa mensile su console.anthropic.com.
- Tre segreti separati: se uno trapela, ruoti solo quello.
