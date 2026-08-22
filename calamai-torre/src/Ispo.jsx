import React, { useState, useEffect, useCallback, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { uid, fmtDT, api, callClaude, extractJSON, BRAND_CONTEXT } from "./lib.js";

/* ============================================================
   ISPO — indice competitor + scheda dedicata (osservazioni + rivenditori)
   Storage dedicato (calamai-ispo-v1), separato dal blob principale.
   ============================================================ */

const TIPI_AMBITO = [
  { id: "citta", nome: "Città" },
  { id: "provincia", nome: "Provincia" },
  { id: "regione", nome: "Regione" },
  { id: "nazione", nome: "Nazione" },
];

const escapeHtml = (s) =>
  String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const chiaveRivenditore = (r) => `${(r.nome || "").toLowerCase().trim()}|${(r.indirizzo || "").toLowerCase().trim()}`;

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const entryVuota = () => ({ observations: [], rivenditori: [], ambitiCercati: [], ultimaRicercaAt: null });

/* Migrazione una tantum dal vecchio formato piatto (data.ispoScans) al nuovo
   indice per-competitor. Le osservazioni migrate sono marcate già lette. */
function migraDaScansioniLegacy(scans) {
  const out = {};
  for (const sc of scans || []) {
    for (const o of sc.observations || []) {
      if (!o.who) continue;
      if (!out[o.who]) out[o.who] = entryVuota();
      out[o.who].observations.push({ id: uid(), ...o, generatedAt: sc.generatedAt, letto: true });
      if (!out[o.who].ultimaRicercaAt || sc.generatedAt > out[o.who].ultimaRicercaAt) out[o.who].ultimaRicercaAt = sc.generatedAt;
    }
  }
  return out;
}

/* ---------- Mappa Leaflet (integrazione imperativa, nessun wrapper React) ---------- */
function MappaRivenditori({ rivenditori, selezionatoId, onSelect, coloreOk, coloreDubbio }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({});

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView([43.78, 11.29], 6);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    Object.values(markersRef.current).forEach((m) => map.removeLayer(m));
    markersRef.current = {};

    const validi = rivenditori.filter((r) => r.lat != null && r.lng != null);
    validi.forEach((r) => {
      const marker = L.circleMarker([r.lat, r.lng], {
        radius: 7,
        color: r.verificato ? coloreOk : coloreDubbio,
        fillColor: r.verificato ? coloreOk : coloreDubbio,
        fillOpacity: 0.85,
        weight: 2,
      }).addTo(map);
      const azioni = [
        r.telefono ? `<a href="tel:${escapeHtml(r.telefono)}">${escapeHtml(r.telefono)}</a>` : "",
        r.email ? `<a href="mailto:${escapeHtml(r.email)}">${escapeHtml(r.email)}</a>` : "",
      ].filter(Boolean).join(" · ");
      marker.bindPopup(
        `<strong>${escapeHtml(r.nome)}</strong><br>${escapeHtml(r.indirizzo || "")}` +
        (azioni ? `<br>${azioni}` : "") +
        (!r.verificato ? `<br><em>non verificato</em>` : "")
      );
      marker.on("click", () => onSelect(r.id));
      markersRef.current[r.id] = marker;
    });

    if (validi.length) {
      const bounds = L.latLngBounds(validi.map((r) => [r.lat, r.lng]));
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
    }
  }, [rivenditori, coloreOk, coloreDubbio]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = selezionatoId && markersRef.current[selezionatoId];
    if (map && marker) {
      map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 13));
      marker.openPopup();
    }
  }, [selezionatoId]);

  return <div ref={containerRef} style={{ height: 380, borderRadius: 3 }} />;
}

/* ---------- Componente principale ---------- */
export default function Ispo({ T, S, data, persist, storage }) {
  const [ispoState, setIspoState] = useState({ competitors: {} });
  const [caricato, setCaricato] = useState(false);
  const [salvataggio, setSalvataggio] = useState("");
  const primoRender = useRef(true);
  const migrato = useRef(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const s = await storage.load();
        if (vivo && s && s.competitors) {
          setIspoState(s);
        } else if (vivo && !migrato.current && data.ispoScans?.length) {
          migrato.current = true;
          setIspoState({ competitors: migraDaScansioniLegacy(data.ispoScans) });
        }
      } catch (e) {
        if (vivo) setSalvataggio("Caricamento non riuscito: si lavora sui dati locali.");
      } finally {
        if (vivo) setCaricato(true);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storage]);

  useEffect(() => {
    if (!caricato) return;
    if (primoRender.current) { primoRender.current = false; return; }
    const timer = setTimeout(async () => {
      setSalvataggio("Salvataggio…");
      try {
        await storage.save(ispoState);
        setSalvataggio("Salvato");
        setTimeout(() => setSalvataggio(""), 1500);
      } catch (e) {
        setSalvataggio("Salvataggio non riuscito. Le modifiche restano in questa sessione.");
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [ispoState, caricato, storage]);

  const getEntry = useCallback((brand) => ispoState.competitors[brand] || entryVuota(), [ispoState]);

  const [vista, setVista] = useState({ tipo: "indice" });

  const apriScheda = (brand) => {
    setIspoState((prev) => {
      const cur = prev.competitors[brand];
      if (!cur || !cur.observations.some((o) => !o.letto)) return prev;
      return { ...prev, competitors: { ...prev.competitors, [brand]: { ...cur, observations: cur.observations.map((o) => ({ ...o, letto: true })) } } };
    });
    setVista({ tipo: "scheda", brand });
  };

  /* ---------- gestione lista competitor (sul blob principale) ---------- */
  const [newCompetitor, setNewCompetitor] = useState("");
  const addCompetitor = () => {
    const name = newCompetitor.trim();
    if (!name || data.competitors.some((c) => c.toLowerCase() === name.toLowerCase())) return;
    persist({ ...data, competitors: [...data.competitors, name] });
    setNewCompetitor("");
  };
  const removeCompetitor = (name) => persist({ ...data, competitors: data.competitors.filter((c) => c !== name) });

  /* ---------- ricerca competitor (per singolo brand) ---------- */
  const [ricercaLoading, setRicercaLoading] = useState(false);
  const [ricercaError, setRicercaError] = useState("");

  const activitiesDone = () =>
    Object.entries(data.activities).flatMap(([cat, acts]) => acts.slice(0, 5).map((a) => `[${cat}] ${a.title}`)).join("\n") || "nessuna attività registrata";

  const researchCompetitor = async (brand) => {
    setRicercaError(""); setRicercaLoading(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const oneYearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
      const research = await callClaude(
        `Sei un analista di competitive intelligence per il settore orologiero. Oggi è ${today}. Cerca sul web le attività di comunicazione e marketing del brand orologiero "${brand}" pubblicate ESCLUSIVAMENTE tra ${oneYearAgo} e ${today} (ultimi 12 mesi). Scarta e ignora qualsiasi attività antecedente a ${oneYearAgo}, anche se rilevante: se una fonte non riporta una data verificabile in questa finestra, non includerla. Fai più ricerche mirate e datate: collaborazioni e edizioni speciali, uscite stampa e recensioni, campagne social e community, eventi e fiere, lanci di prodotto — dando priorità alle notizie più recenti all'interno della finestra.\n\nPer OGNI singola attività trovata, riporta con la massima specificità possibile:\n- COSA esattamente (meccanica: che tipo di collab/campagna/lancio, quanti pezzi, che prezzo se noto)\n- CHI è coinvolto (nome del partner, della testata, del designer, dell'evento)\n- QUANDO (data o mese preciso dalle fonti, DEVE cadere entro gli ultimi 12 mesi) e durata/stato\n- DOVE (canali: IG, YouTube, stampa specifica; mercati geografici)\n- Segnali di risultato se presenti (sold out, tempi di esaurimento, copertura ottenuta, numeri citati)\n\nNON generalizzare in strategie ("puntano sulle collaborazioni") — voglio i fatti specifici, uno per uno, con nomi e date verificabili nella finestra richiesta. Se una informazione non c'è nelle fonti, dillo. Rispondi in italiano.`,
        true, 3000
      );

      const txt = await callClaude(
        `${BRAND_CONTEXT}\n\nRisultati di ricerca sulle attività recenti di "${brand}":\n${research}\n\nStruttura le attività specifiche trovate come schede di competitive intelligence. Una scheda per attività (non riassunti di strategia). MASSIMO 6 schede: se le attività trovate sono di più, scegli le 6 più significative. Sii telegrafico in ogni campo. Rispondi SOLO con JSON puro, senza backtick:\n{"observations":[{"who":"${brand}","what":"<titolo attività specifico, max 12 parole>","type":"<collaborazione|lancio prodotto|PR/stampa|evento|campagna social|altro>","partners":"<nomi coinvolti, o 'non indicato'>","when":"<data o periodo, o 'non determinabile'>","duration":"<'in corso'|'one-shot'|'edizione limitata N pezzi'|durata|'non determinabile'>","where":"<canali e mercati>","mechanics":"<come funziona, max 30 parole>","why":"<obiettivo che rivela, max 15 parole>","impact":"<segnali di risultato dalle fonti, o 'non misurabile'>","implications":"<cosa dice sulle intenzioni, max 20 parole>","takeaway":"<lezione per Calamai, max 20 parole>"}]}\nRegola ferrea: se un dato non emerge dalle fonti scrivi 'non determinabile' o 'non indicato' — MAI inventare nomi, date o numeri.`,
        false, 3800
      );
      const j = extractJSON(txt);
      const nuove = j.observations || [];
      if (!nuove.length) throw new Error("nessuna attività strutturabile trovata");

      const generatedAt = new Date().toISOString();
      const nuoveConId = nuove.map((o) => ({ id: uid(), ...o, generatedAt, letto: false }));

      setIspoState((prev) => {
        const cur = prev.competitors[brand] || entryVuota();
        return { ...prev, competitors: { ...prev.competitors, [brand]: { ...cur, observations: [...nuoveConId, ...cur.observations], ultimaRicercaAt: generatedAt } } };
      });

      /* idee dal quadro appena raccolto */
      try {
        const prevIdeas = data.ideas.slice(0, 20).map((i) => `- ${i.title}`).join("\n") || "nessuna";
        const obsSummary = nuove.map((o) => `- [${o.who}] ${o.what} (${o.when}) → takeaway: ${o.takeaway}`).join("\n");
        const entry = getEntry(brand);
        const prevNotes = entry.observations.filter((o) => o.userNote).map((o) => `- [${o.who}] ${o.what}: ${o.userNote}`).slice(0, 15).join("\n");
        const ideasTxt = await callClaude(
          `${BRAND_CONTEXT}\n\nAttività già svolte da Calamai:\n${activitiesDone()}\n\nIdee già proposte (NON riproporle):\n${prevIdeas}\n\nIntelligence raccolta su "${brand}":\n${obsSummary}\n${prevNotes ? `\nNote manuali del PR manager su osservazioni precedenti (pesale molto — sono verifiche di prima mano):\n${prevNotes}\n` : ""}\nGenera 3-5 NUOVE idee di comunicazione per Calamai che sfruttino ciò che l'intelligence rivela, ciascuna con piano di attuazione in 3-5 passi concreti. Rispondi SOLO con JSON puro:\n{"ideas":[{"title":"<idea, max 10 parole>","detail":"<come applicarla a Calamai e da quale evidenza nasce, max 45 parole>","effort":"<basso|medio|alto>","plan":["<passo 1>","<passo 2>","<passo 3>"]}]}`,
          false, 2500
        );
        const ji = extractJSON(ideasTxt);
        const newIdeas = (ji.ideas || []).map((i) => ({ id: uid(), createdAt: generatedAt, source: "scan", brief: null, ...i }));
        if (newIdeas.length) persist({ ...data, ideas: [...newIdeas, ...data.ideas] });
      } catch (e) { /* idee non generate: le osservazioni restano comunque salvate */ }
    } catch (e) {
      setRicercaError(`Ricerca non riuscita (${e.message}). Riprova — i dati già raccolti restano intatti.`);
    }
    setRicercaLoading(false);
  };

  const saveObsNote = (brand, obsId, testo) => {
    setIspoState((prev) => {
      const cur = prev.competitors[brand];
      if (!cur) return prev;
      return {
        ...prev,
        competitors: {
          ...prev.competitors,
          [brand]: { ...cur, observations: cur.observations.map((o) => (o.id === obsId ? { ...o, userNote: testo.trim() || null, userNoteAt: testo.trim() ? new Date().toISOString() : null } : o)) },
        },
      };
    });
  };

  /* ---------- rivenditori ---------- */
  const [ambitoTipo, setAmbitoTipo] = useState("citta");
  const [ambitoValore, setAmbitoValore] = useState("");
  const [rivLoading, setRivLoading] = useState(false);
  const [rivError, setRivError] = useState("");
  const [rivMsg, setRivMsg] = useState("");
  const [filtroTipoTop, setFiltroTipoTop] = useState("");

  const cercaRivenditori = async (brand) => {
    const valore = ambitoValore.trim();
    if (!valore) return;
    setRivError(""); setRivMsg(""); setRivLoading(true);
    try {
      const testoRicerca = await callClaude(
        `Sei un ricercatore commerciale. Cerca sul web punti vendita, gioiellerie o concept store che vendono o potrebbero vendere orologi del brand "${brand}", nell'ambito geografico: ${ambitoTipo} = "${valore}". Se non trovi rivenditori ufficiali specifici di "${brand}", cerca negozi di orologeria/gioielleria indipendenti in quella zona che trattano microbrand o orologi artigianali simili, come potenziali target per una proposta commerciale.\n\nPer ognuno riporta: nome del negozio, indirizzo completo, città, provincia, regione, nazione, telefono se trovato, email se trovata, sito web se trovato. Rispondi in italiano.`,
        true, 3000
      );
      const strutturaTxt = await callClaude(
        `Risultati di ricerca su punti vendita/rivenditori per "${brand}" (ambito ${ambitoTipo}: ${valore}):\n${testoRicerca}\n\nStruttura come elenco JSON. Rispondi SOLO con JSON puro:\n{"rivenditori":[{"nome":"...","indirizzo":"...","citta":"...","provincia":"...","regione":"...","nazione":"Italia","telefono":"","email":"","sito":"","fonte":"<da dove viene questa informazione>"}]}\nSe un campo non emerge dalle fonti, lascialo stringa vuota. Non inventare indirizzi o contatti.`,
        false, 2500
      );
      const j = extractJSON(strutturaTxt);
      const grezzi = (j.rivenditori || []).filter((r) => r.nome && r.indirizzo);
      if (!grezzi.length) { setRivMsg("Nessun rivenditore trovato per questo ambito."); setRivLoading(false); return; }

      const daGeocodificare = grezzi.map((r, idx) => ({ id: `tmp-${idx}`, query: [r.indirizzo, r.citta, r.provincia, r.nazione || "Italia"].filter(Boolean).join(", ") }));
      const coords = {};
      for (const gruppo of chunk(daGeocodificare, 8)) {
        try {
          const g = await api("/api/geocode", { method: "POST", body: JSON.stringify({ indirizzi: gruppo }) });
          (g.risultati || []).forEach((x) => { coords[x.id] = x; });
        } catch (e) { /* geocodifica di questo gruppo non riuscita: si salva comunque senza coordinate */ }
      }

      const entry = getEntry(brand);
      const chiaviEsistenti = new Set(entry.rivenditori.map(chiaveRivenditore));
      const daAggiungere = [];
      let duplicati = 0;
      grezzi.forEach((r, idx) => {
        const key = chiaveRivenditore(r);
        if (chiaviEsistenti.has(key)) { duplicati++; return; }
        chiaviEsistenti.add(key);
        const c = coords[`tmp-${idx}`];
        daAggiungere.push({
          id: uid(), nome: r.nome, indirizzo: r.indirizzo, citta: r.citta || "", provincia: r.provincia || "",
          regione: r.regione || "", nazione: r.nazione || "Italia",
          lat: c?.lat ?? null, lng: c?.lng ?? null,
          telefono: r.telefono || "", email: r.email || "", sito: r.sito || "",
          fonte: r.fonte || "ricerca web", verificato: false, contattato: false, note: "",
          aggiuntoIl: new Date().toISOString(),
        });
      });

      setIspoState((prev) => {
        const cur = prev.competitors[brand] || entryVuota();
        return {
          ...prev,
          competitors: {
            ...prev.competitors,
            [brand]: {
              ...cur,
              rivenditori: [...daAggiungere, ...cur.rivenditori],
              ambitiCercati: [{ tipo: ambitoTipo, valore, data: new Date().toISOString() }, ...cur.ambitiCercati],
            },
          },
        };
      });
      setRivMsg(`${daAggiungere.length} nuov${daAggiungere.length === 1 ? "o" : "i"} rivenditor${daAggiungere.length === 1 ? "e" : "i"} aggiunt${daAggiungere.length === 1 ? "o" : "i"}${duplicati ? `, ${duplicati} già presente${duplicati === 1 ? "" : "i"}` : ""}.`);
      setAmbitoValore("");
    } catch (e) {
      setRivError(`Ricerca non riuscita (${e.message}). I rivenditori già raccolti restano intatti.`);
    }
    setRivLoading(false);
  };

  const marcaVerificato = (brand, id) => {
    setIspoState((prev) => {
      const cur = prev.competitors[brand];
      if (!cur) return prev;
      return { ...prev, competitors: { ...prev.competitors, [brand]: { ...cur, rivenditori: cur.rivenditori.map((r) => (r.id === id ? { ...r, verificato: true } : r)) } } };
    });
  };

  const marcaContattato = (brand, id) => {
    setIspoState((prev) => {
      const cur = prev.competitors[brand];
      if (!cur) return prev;
      return { ...prev, competitors: { ...prev.competitors, [brand]: { ...cur, rivenditori: cur.rivenditori.map((r) => (r.id === id ? { ...r, contattato: new Date().toISOString().slice(0, 10) } : r)) } } };
    });
  };

  const [emailEditingId, setEmailEditingId] = useState(null);
  const [emailTesto, setEmailTesto] = useState("");
  const [selezionatoId, setSelezionatoId] = useState(null);

  const apriEditorEmail = (brand, r) => {
    setEmailEditingId(r.id);
    setEmailTesto(`Buongiorno,\n\nSiamo Orologi Calamai, microbrand artigianale di orologi con sede a Fiesole. Vorremmo proporvi la nostra collezione per la vostra vetrina.\n\nRestiamo a disposizione per maggiori informazioni.\n\nCordiali saluti,\nOrologi Calamai`);
  };

  const inviaEmail = (brand, r) => {
    const subject = encodeURIComponent(`Orologi Calamai — proposta rivenditore`);
    const body = encodeURIComponent(emailTesto);
    window.location.href = `mailto:${r.email}?subject=${subject}&body=${body}`;
    marcaContattato(brand, r.id);
    setEmailEditingId(null);
  };

  /* ============================================================ */

  const brandList = data.competitors;

  if (vista.tipo === "indice") {
    return (
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <h2 style={S.h2}>Ispo</h2>
            <p style={S.sub}>Un competitor, una scheda: osservazioni di mercato e rivenditori. {salvataggio && <span style={{ color: T.grey }}>· {salvataggio}</span>}</p>
          </div>
        </div>

        <div style={{ ...S.card, padding: 14, marginTop: 14, maxWidth: 480 }}>
          <div style={{ ...S.mono, fontSize: 10, fontWeight: 700, marginBottom: 8 }}>Aggiungi competitor</div>
          <div style={{ display: "flex", gap: 6 }}>
            <input style={S.input} placeholder="Aggiungi brand (es. Serica, Ollech & Wajs…)" value={newCompetitor} onChange={(e) => setNewCompetitor(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addCompetitor()} />
            <button style={S.btn} onClick={addCompetitor}>+</button>
          </div>
        </div>

        <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
          {brandList.length === 0 && <p style={{ fontSize: 13, color: T.grey }}>Nessun competitor in lista. Aggiungine uno per iniziare.</p>}
          {brandList.map((brand) => {
            const entry = getEntry(brand);
            const perTipo = {};
            entry.observations.forEach((o) => { const t = o.type || "altro"; perTipo[t] = (perTipo[t] || 0) + 1; });
            const nonLetti = entry.observations.filter((o) => !o.letto).length;
            return (
              <div key={brand} style={{ ...S.card, padding: 14, position: "relative", cursor: "pointer" }} onClick={() => apriScheda(brand)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && apriScheda(brand)}>
                {nonLetti > 0 && (
                  <span style={{ position: "absolute", top: 10, right: 10, background: T.red, color: T.cream, borderRadius: 10, fontSize: 10, padding: "2px 7px", ...S.mono }}>{nonLetti} nuove</span>
                )}
                <div style={{ fontWeight: 600, fontSize: 16 }}>{brand}</div>
                <div style={{ fontSize: 11, color: T.grey, marginTop: 6, display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {Object.keys(perTipo).length === 0 && <span>Nessuna ricerca ancora</span>}
                  {Object.entries(perTipo).map(([t, n]) => <span key={t}>{t} {n}</span>)}
                  {entry.rivenditori.length > 0 && <span>Rivenditori {entry.rivenditori.length}</span>}
                </div>
                <div style={{ fontSize: 10, color: T.grey, marginTop: 8 }}>
                  {entry.ultimaRicercaAt ? `Ultima ricerca: ${fmtDT(entry.ultimaRicercaAt)}` : "Mai cercato"}
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); removeCompetitor(brand); }}
                  title="Rimuovi competitor dalla lista"
                  style={{ position: "absolute", bottom: 10, right: 10, background: "none", border: "none", cursor: "pointer", color: T.grey, fontSize: 12 }}
                >
                  rimuovi
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---------- Livello 2: scheda competitor ---------- */
  const brand = vista.brand;
  const entry = getEntry(brand);
  const tipiPresenti = [...new Set(entry.observations.map((o) => o.type).filter(Boolean))];
  const osservazioniFiltrate = (filtroTipoTop ? entry.observations.filter((o) => o.type === filtroTipoTop) : entry.observations)
    .slice().sort((a, b) => (b.generatedAt || "").localeCompare(a.generatedAt || ""));

  return (
    <div>
      <button onClick={() => setVista({ tipo: "indice" })} style={{ ...S.btn, ...S.btnGhost, marginBottom: 12 }}>← Indice competitor</button>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h2 style={S.h2}>{brand}</h2>
          <p style={S.sub}>{entry.ultimaRicercaAt ? `Ultima ricerca: ${fmtDT(entry.ultimaRicercaAt)}` : "Nessuna ricerca ancora"} {salvataggio && <span style={{ color: T.grey }}>· {salvataggio}</span>}</p>
        </div>
        <button style={{ ...S.btn, ...S.btnRed }} onClick={() => researchCompetitor(brand)} disabled={ricercaLoading}>{ricercaLoading ? "Ricerca web in corso…" : "Nuova ricerca"}</button>
      </div>
      {ricercaError && <p style={{ color: T.red, fontSize: 13 }}>{ricercaError}</p>}

      {/* ---------- Cronologia ---------- */}
      <div style={{ marginTop: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
          <div style={{ ...S.mono, fontSize: 11, fontWeight: 700 }}>Cronologia ({entry.observations.length})</div>
          {tipiPresenti.length > 0 && (
            <select style={{ ...S.input, width: "auto" }} value={filtroTipoTop} onChange={(e) => setFiltroTipoTop(e.target.value)}>
              <option value="">Tutti i tipi</option>
              {tipiPresenti.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
        </div>

        {osservazioniFiltrate.length === 0 && <p style={{ fontSize: 13, color: T.grey }}>Nessuna osservazione ancora. Avvia una nuova ricerca.</p>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 10 }}>
          {osservazioniFiltrate.map((o) => (
            <ObservationCard key={o.id} o={o} T={T} S={S} onSaveNote={(testo) => saveObsNote(brand, o.id, testo)} />
          ))}
        </div>
      </div>

      {/* ---------- Rivenditori ---------- */}
      <div style={{ marginTop: 28 }}>
        <div style={{ ...S.mono, fontSize: 11, fontWeight: 700, marginBottom: 8 }}>Rivenditori ({entry.rivenditori.length})</div>

        <div style={{ ...S.card, padding: 14 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <select style={{ ...S.input, width: "auto" }} value={ambitoTipo} onChange={(e) => setAmbitoTipo(e.target.value)}>
              {TIPI_AMBITO.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
            <input style={{ ...S.input, flex: "1 1 220px" }} placeholder={`Valore (es. ${ambitoTipo === "citta" ? "Firenze" : ambitoTipo === "provincia" ? "Firenze" : ambitoTipo === "regione" ? "Toscana" : "Italia"})`} value={ambitoValore} onChange={(e) => setAmbitoValore(e.target.value)} onKeyDown={(e) => e.key === "Enter" && cercaRivenditori(brand)} />
            <button style={{ ...S.btn, ...S.btnRed }} onClick={() => cercaRivenditori(brand)} disabled={rivLoading}>{rivLoading ? "Ricerca…" : "Cerca rivenditori"}</button>
          </div>
          {entry.ambitiCercati.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {entry.ambitiCercati.slice(0, 10).map((a, i) => (
                <span key={i} style={{ ...S.chip, fontSize: 10 }}>{TIPI_AMBITO.find((t) => t.id === a.tipo)?.nome}: {a.valore} · {fmtDT(a.data)}</span>
              ))}
            </div>
          )}
          {rivError && <p style={{ color: T.red, fontSize: 12, marginTop: 8 }}>{rivError}</p>}
          {rivMsg && <p style={{ color: T.green, fontSize: 12, marginTop: 8 }}>{rivMsg}</p>}
        </div>

        {entry.rivenditori.length > 0 && (
          <>
            <div style={{ marginTop: 14 }}>
              <MappaRivenditori
                rivenditori={entry.rivenditori}
                selezionatoId={selezionatoId}
                onSelect={setSelezionatoId}
                coloreOk={T.green}
                coloreDubbio={T.amber}
              />
            </div>

            <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
              {entry.rivenditori.map((r) => (
                <div
                  key={r.id}
                  id={`riv-${r.id}`}
                  onClick={() => setSelezionatoId(r.id)}
                  style={{ ...S.card, padding: 12, cursor: "pointer", borderLeft: `3px solid ${r.verificato ? T.green : T.amber}`, ...(selezionatoId === r.id ? { background: T.paper } : {}) }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <div>
                      <span style={{ fontWeight: 600, fontSize: 14 }}>{r.nome}</span>
                      {!r.verificato && <span style={{ ...S.mono, fontSize: 8, color: T.amber, border: `1px solid ${T.amber}`, borderRadius: 10, padding: "1px 7px", marginLeft: 8 }}>non verificato</span>}
                      {r.contattato && <span style={{ ...S.mono, fontSize: 8, color: T.green, marginLeft: 8 }}>contattato {r.contattato}</span>}
                    </div>
                    {r.lat == null && <span style={{ fontSize: 10, color: T.grey, fontStyle: "italic" }}>non geolocalizzato</span>}
                  </div>
                  <div style={{ fontSize: 12, color: T.inkSoft, marginTop: 3 }}>{r.indirizzo}{r.citta ? `, ${r.citta}` : ""}{r.provincia ? ` (${r.provincia})` : ""}</div>
                  <div style={{ fontSize: 11, color: T.grey, marginTop: 3 }}>fonte: {r.fonte}</div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                    {r.telefono && <a href={`tel:${r.telefono}`} style={{ ...S.btn, ...S.btnGhost, padding: "5px 10px", fontSize: 11, textDecoration: "none" }}>Chiama</a>}
                    {r.email && <a href={`mailto:${r.email}`} style={{ ...S.btn, ...S.btnGhost, padding: "5px 10px", fontSize: 11, textDecoration: "none" }}>Email diretta</a>}
                    {r.sito && <a href={r.sito} target="_blank" rel="noreferrer" style={{ ...S.btn, ...S.btnGhost, padding: "5px 10px", fontSize: 11, textDecoration: "none" }}>Sito</a>}
                    {r.email && <button style={{ ...S.btn, ...S.btnGhost, padding: "5px 10px", fontSize: 11 }} onClick={() => apriEditorEmail(brand, r)}>Email precompilata</button>}
                    {!r.verificato && <button style={{ ...S.btn, ...S.btnGhost, padding: "5px 10px", fontSize: 11 }} onClick={() => marcaVerificato(brand, r.id)}>Segna verificato</button>}
                  </div>

                  {emailEditingId === r.id && (
                    <div style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                      <textarea style={{ ...S.input, minHeight: 110, resize: "vertical", fontFamily: "inherit" }} value={emailTesto} onChange={(e) => setEmailTesto(e.target.value)} autoFocus />
                      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                        <button style={{ ...S.btn, ...S.btnRed, padding: "6px 12px" }} onClick={() => inviaEmail(brand, r)}>Apri email e segna contattato</button>
                        <button style={{ ...S.btn, ...S.btnGhost, padding: "6px 12px" }} onClick={() => setEmailEditingId(null)}>Annulla</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ObservationCard({ o, T, S, onSaveNote }) {
  const [editing, setEditing] = useState(false);
  const [testo, setTesto] = useState(o.userNote || "");

  return (
    <div style={{ ...S.card, padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        {o.type && <span style={{ ...S.mono, fontSize: 8, color: T.grey, border: `1px solid ${T.line}`, borderRadius: 10, padding: "2px 8px" }}>{o.type}</span>}
        <span style={{ fontSize: 10, color: T.grey }}>{o.generatedAt ? fmtDT(o.generatedAt) : ""}</span>
      </div>
      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 6 }}>{o.what}</div>
      {(o.mechanics || o.detail) && <div style={{ fontSize: 12, color: T.inkSoft, marginTop: 4 }}>{o.mechanics || o.detail}</div>}
      <div style={{ display: "grid", gap: 3, marginTop: 8, fontSize: 11 }}>
        {o.partners && o.partners !== "non indicato" && <div><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>CHI</b> {o.partners}</div>}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {o.when && <span><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>QUANDO</b> {o.when}</span>}
          {o.duration && <span><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>DURATA</b> {o.duration}</span>}
        </div>
        {o.where && <div><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>DOVE</b> {o.where}</div>}
        {o.why && <div><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>PERCHÉ</b> {o.why}</div>}
        {o.impact && <div><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>IMPATTO</b> {o.impact}</div>}
        {o.implications && <div><b style={{ ...S.mono, fontSize: 8, color: T.grey }}>IMPLICAZIONI</b> {o.implications}</div>}
      </div>
      {o.takeaway && (
        <div style={{ background: T.paper, borderRadius: 3, padding: "8px 10px", marginTop: 8, fontSize: 12 }}>
          <span style={{ ...S.mono, fontSize: 8, color: T.red }}>PER CALAMAI</span> {o.takeaway}
        </div>
      )}
      {editing ? (
        <div style={{ marginTop: 8 }}>
          <textarea style={{ ...S.input, minHeight: 60, resize: "vertical", fontFamily: "inherit" }} placeholder="Le tue note: dettagli raccolti, fonti, valutazioni…" value={testo} onChange={(e) => setTesto(e.target.value)} autoFocus />
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <button style={{ ...S.btn, ...S.btnRed, padding: "6px 12px" }} onClick={() => { onSaveNote(testo); setEditing(false); }}>Salva</button>
            <button style={{ ...S.btn, ...S.btnGhost, padding: "6px 12px" }} onClick={() => setEditing(false)}>Annulla</button>
          </div>
        </div>
      ) : (
        <>
          {o.userNote && (
            <div style={{ borderLeft: `3px solid ${T.amber}`, background: "#fdfaf2", borderRadius: 3, padding: "8px 10px", marginTop: 8, fontSize: 12, whiteSpace: "pre-wrap" }}>
              <span style={{ ...S.mono, fontSize: 8, color: T.amber }}>NOTA MIA{o.userNoteAt ? ` · ${fmtDT(o.userNoteAt)}` : ""}</span>
              <div style={{ marginTop: 2 }}>{o.userNote}</div>
            </div>
          )}
          <button style={{ ...S.btn, ...S.btnGhost, padding: "5px 10px", fontSize: 9, marginTop: 8 }} onClick={() => { setTesto(o.userNote || ""); setEditing(true); }}>
            {o.userNote ? "Modifica nota" : "+ Aggiungi nota"}
          </button>
        </>
      )}
    </div>
  );
}
