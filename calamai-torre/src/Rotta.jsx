/* =====================================================================
   ROTTA — modulo di gestione editoriale per Torre di Controllo
   ---------------------------------------------------------------------
   Registro asset · Micro topic · Matrice pilastri×lenti · Calendario
   Quaderno delle domande · Cascata crossmediale

   Uso minimo:
     import Rotta from './Rotta';
     <Rotta storage={kvStorage('/api/rotta')} />

   Senza prop `storage` gira in memoria (stato perso al reload):
   utile per provarlo prima di collegare Vercel KV.
   ===================================================================== */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';

/* =====================================================================
   1. STORAGE
   ===================================================================== */

const memoryStore = { data: null };

export const memoryStorage = {
  async load() { return memoryStore.data; },
  async save(state) { memoryStore.data = state; return true; },
};

/** Adapter per una route serverless che parla con Vercel KV.
    `getKey` replica il meccanismo di autenticazione già in uso in App.jsx
    (funzione che legge la password dashboard, es. da localStorage). */
export function kvStorage(baseUrl = '/api/rotta', getKey = () => '') {
  return {
    async load() {
      const r = await fetch(baseUrl, { headers: { 'x-dashboard-key': getKey() } });
      if (r.status === 401) throw new Error('AUTH');
      if (!r.ok) throw new Error(`Caricamento fallito (${r.status})`);
      const j = await r.json();
      return j.state ?? null;
    },
    async save(state) {
      const r = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-dashboard-key': getKey() },
        body: JSON.stringify({ state }),
      });
      if (r.status === 401) throw new Error('AUTH');
      if (!r.ok) throw new Error(`Salvataggio fallito (${r.status})`);
      return true;
    },
  };
}

/* =====================================================================
   2. TASSONOMIE
   ===================================================================== */

const PILASTRI = [
  { id: 'P1', nome: 'Materia',   desc: 'Acciaio, dischi, provenienza, tracciabilità' },
  { id: 'P2', nome: 'Processo',  desc: 'Fusione, lavorazione, finitura, scarti' },
  { id: 'P3', nome: 'Persone',   desc: 'Famiglia, orologiaio, fonderia, chi risponde' },
  { id: 'P4', nome: 'Archivio',  desc: 'Giosuè, velivoli, documenti, storia' },
  { id: 'P5', nome: 'Metodo',    desc: 'Conto visione, contratto, assistenza, limiti' },
  { id: 'P6', nome: 'Prodotto',  desc: 'Referenze, design, specifiche, cosa non fate' },
  { id: 'P7', nome: 'Mondo',     desc: 'Cultura aeronautica e artigiana, senza Calamai' },
];

const LENTI = [
  { id: 'L1', nome: 'Cronaca',     desc: 'Cosa è successo questo mese' },
  { id: 'L2', nome: 'Dettaglio',   desc: 'Zoom su un solo elemento' },
  { id: 'L3', nome: 'Voce terza',  desc: 'Cliente, artigiano, recensore, pilota' },
  { id: 'L4', nome: 'Archivio',    desc: 'Com’era prima' },
  { id: 'L5', nome: 'Obiezione',   desc: 'Cosa ci hanno contestato' },
  { id: 'L6', nome: 'Digressione', desc: 'Cosa c’è intorno' },
];

const FAMIGLIE = [
  { id: 'A', nome: 'Fisici',      desc: 'Oggetti che si possono riprendere' },
  { id: 'B', nome: 'Documentali', desc: 'Carte, numeri, matricole, certificati' },
  { id: 'C', nome: 'Umani',       desc: 'Persone con nome che possono parlare' },
  { id: 'D', nome: 'Procedurali', desc: 'Come si fanno le cose' },
  { id: 'E', nome: 'Terzi',       desc: 'Stampa, forum, rivenditori, recensioni' },
  { id: 'F', nome: 'Prodotto',    desc: 'Referenze e specifiche' },
  { id: 'G', nome: 'Limiti',      desc: 'Cosa non fate. La famiglia che vale di più' },
];

const LIVELLI = [
  { id: 'V1', nome: 'Documentabile', desc: 'Prova mostrabile subito. Si pubblica con la prova.' },
  { id: 'V2', nome: 'Su richiesta',  desc: 'Prova in archivio. Si pubblica dichiarando che è disponibile.' },
  { id: 'V3', nome: 'Non documentabile', desc: 'Vero senza prova. Il limite va scritto nella frase.' },
  { id: 'V4', nome: 'Da non dire',   desc: 'Indifendibile. Non si pubblica: si riscrive dal fatto sotto.' },
];

const SLOT = [
  { id: 'perche',    nome: 'PERCHÉ del mese', sett: 1, desc: 'Il topic principale del mese: un fatto e il suo perché. Articolo diario + reel, poi tagliato nella cascata.' },
  { id: 'rapporti',  nome: 'Rapporti di Volo', sett: 2, desc: 'Voce terza: cliente, artigiano, pilota, recensore. Qualcun altro parla di Calamai al posto vostro.' },
  { id: 'fonderia',  nome: 'Officina',         sett: 3, desc: 'Cronaca dal presente: lavorazione, finitura, scarti. La colata vera e propria è rara (2-3 lanci l’anno): quando capita è il contenuto forte del mese; le altre settimane si racconta il lavoro ordinario di bottega.' },
  { id: 'hangar',    nome: 'Hangar',           sett: 4, desc: 'Archivio (com’era prima) o digressione (il mondo intorno). Il contenuto più libero del mese.' },
];

const CASCATA = [
  { id: 'diario',     nome: 'Articolo diario', nota: 'Si scrive per primo. Tutto il resto si taglia da qui.' },
  { id: 'reel',       nome: 'Reel' },
  { id: 'carosello',  nome: 'Carosello' },
  { id: 'storie',     nome: 'Storie' },
  { id: 'newsletter', nome: 'Newsletter', nota: 'Deve contenere una cosa che sui social non c’è.' },
  { id: 'stampa',     nome: 'Angolo stampa', nota: 'Solo se contiene una notizia vera.' },
];

const STATI_TOPIC = ['bozza', 'pronto', 'programmato', 'pubblicato'];
const STATI_ASSET = ['da-raccogliere', 'raccolto', 'verificato', 'usato'];

const FONTI_DOMANDA = ['DM', 'Commento', 'Telefono', 'Conto visione', 'Forum', 'Stampa', 'Altro'];

/* =====================================================================
   3. I CINQUE TEST
   ===================================================================== */

const GENERICI_VALORE = ['qualità', 'passione', 'eccellenza', 'cura', 'amore', 'unicità', 'tradizione'];
const DEMOGRAFICI     = ['anni', 'età', 'uomo', 'donna', 'target', 'reddito', 'fascia', 'maschi', 'femmine'];
const VUOTI_RISPOSTA  = ['passione', 'cuore', 'amore', 'ci crediamo'];

const has = (s, list) => list.some((w) => (s || '').toLowerCase().includes(w));

export function eseguiTest(t) {
  const fatto = (t.fatto || '').trim();
  const misurabile = /\d/.test(fatto) || /\s[A-Z][a-zà-ù]{2,}/.test(` ${fatto}`);
  return [
    {
      id: 1, nome: 'Fatto',
      ok: fatto.length > 15 && misurabile,
      aiuto: 'Serve almeno un elemento verificabile: numero, data, nome proprio, matricola, luogo.',
    },
    {
      id: 2, nome: 'Inverso',
      ok: (t.valore || '').trim().length > 10 && !has(t.valore, GENERICI_VALORE),
      aiuto: 'Il valore deve essere una scelta reale. Se il contrario è assurdo, è generico: restringilo.',
    },
    {
      id: 3, nome: 'Target',
      ok: (t.specchio || '').trim().length > 10 && !has(t.specchio, DEMOGRAFICI),
      aiuto: 'Descrivi una postura verso il mondo, non un dato demografico.',
    },
    {
      id: 4, nome: 'Obiezione',
      ok: (t.obiezione || '').trim().length > 10 &&
          (t.risposta || '').trim().length > 10 && !has(t.risposta, VUOTI_RISPOSTA),
      aiuto: 'Scrivi l’obiezione nella sua forma peggiore, e rispondi con un fatto.',
    },
    {
      id: 5, nome: 'Destinazione',
      ok: (t.destinazione || '').trim().length > 2,
      aiuto: 'Serve la pagina del sito che dà la risposta lunga. Se non esiste, va nel backlog sito.',
    },
  ];
}

export function statoTest(t) {
  if (t.livello === 'V4') return { passa: false, superati: 0, totale: 5, v4: true };
  const r = eseguiTest(t);
  const superati = r.filter((x) => x.ok).length;
  return { passa: superati === 5, superati, totale: 5, v4: false, dettaglio: r };
}

/* =====================================================================
   4. DATE
   ===================================================================== */

const oggi = () => new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const parse = (s) => (s ? new Date(`${s}T12:00:00`) : null);
const giorniDa = (s) => {
  const d = parse(s); if (!d) return null;
  return Math.round((d - oggi()) / 86400000);
};
const meseEtichetta = (s) => {
  const d = parse(s); if (!d) return '—';
  return d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
};
const dataBreve = (s) => {
  const d = parse(s); if (!d) return '—';
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' });
};

/* =====================================================================
   5. SEED — il lavoro fatto finora, già dentro il software
   ===================================================================== */

const uid = (p) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

const SEED_ASSET = [
  { id: 'B-001', famiglia: 'B', descrizione: 'Codice ASSY del disco di turbina inciso sul fondello', dove: 'Sul fondello di ogni esemplare', materiale: 'Da fotografare (macro)', livello: 'V1', chiConferma: 'Francesco', stato: 'raccolto', note: 'Asset più forte del marchio. Richiede registro matricola→esemplare per reggere l’obiezione.' },
  { id: 'B-002', famiglia: 'B', descrizione: 'Registro interno matricola disco → esemplari prodotti', dove: 'Da verificare se esiste', materiale: '', livello: '', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'SEMAFORO ROSSO. Senza questo, B-001 ha un’obiezione aperta.' },
  { id: 'A-001', famiglia: 'A', descrizione: 'Disco di turbina grezzo, prima della fusione', dove: 'Officina', materiale: 'Shot B1', livello: 'V1', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'Frame di apertura del Reel di lancio.' },
  { id: 'A-004', famiglia: 'A', descrizione: 'Colata in fonderia, microfusione a cera persa', dove: 'Fonderia', materiale: 'Shot A1, A2', livello: 'V1', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'L’audio reale è l’asset, non un accessorio.' },
  { id: 'A-008', famiglia: 'A', descrizione: 'Scarti e pezzi non riusciti', dove: 'Officina', materiale: 'Shot B8', livello: 'V1', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'Nessuno mostra gli scarti. Farlo.' },
  { id: 'C-001', famiglia: 'C', descrizione: 'Francesco Calamai, fondatore e pilota', dove: '—', materiale: 'Shot C1', livello: 'V1', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'SEMAFORO: accetta la camera?' },
  { id: 'C-002', famiglia: 'C', descrizione: 'Manfredi Calamai, terza generazione di piloti', dove: '—', materiale: '', livello: 'V2', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'Serve il suo consenso.' },
  { id: 'D-001', famiglia: 'D', descrizione: 'Conto visione: 3 giorni, nessun deposito, nessuna garanzia richiesta', dove: 'Contratto', materiale: 'Testo contratto', livello: 'V1', chiConferma: 'Francesco', stato: 'raccolto', note: 'SEMAFORO: allineare con il nodo Stripe prima di pubblicare.' },
  { id: 'E-001', famiglia: 'E', descrizione: 'Copertura Monochrome (CR42, G50 MKIII, GMT Automatico)', dove: 'monochrome-watches.com', materiale: 'Link', livello: 'V1', chiConferma: 'Filippo', stato: 'raccolto', note: 'Contatto più prezioso per la riattivazione stampa.' },
  { id: 'G-002', famiglia: 'G', descrizione: 'I movimenti non sono prodotti internamente', dove: '—', materiale: '', livello: '', chiConferma: 'Francesco', stato: 'da-raccogliere', note: 'SEMAFORO: serve decisione su cosa è dichiarabile (fornitore, calibro, grado).' },
];

const seedTopic = (o) => ({
  id: uid('t'), assetId: '', fatto: '', livello: 'V1', valore: '', specchio: '',
  obiezione: '', risposta: '', destinazione: '', senso: '', formato: '',
  gancio: '', chiusura: '', pilastro: '', lente: '', stato: 'bozza',
  slot: 'perche', data: '', bloccatoDa: '',
  cascata: { diario: false, reel: false, carosello: false, storie: false, newsletter: false, stampa: false },
  ...o,
});

const SEED_TOPIC = [
  seedTopic({
    assetId: 'B-001', pilastro: 'P1', lente: 'L2', slot: 'perche', stato: 'pronto',
    fatto: 'Sul fondello di ogni orologio è inciso il numero di matricola dello specifico disco di turbina General Electric da cui è stata ricavata la cassa.',
    livello: 'V1',
    valore: 'Un oggetto deve poter dimostrare ciò che dichiara, non chiedere di essere creduto.',
    specchio: 'Chi ha imparato a diffidare delle storie di marca e verifica prima di comprare.',
    obiezione: 'Un numero inciso lo incide chiunque. Come faccio a sapere che corrisponde davvero a quel disco?',
    risposta: 'Mostriamo il registro che lega matricola ed esemplari, e lo rendiamo disponibile a chi lo chiede.',
    destinazione: '/fusione', senso: 'Immagine + documento', formato: 'Carosello 4 slide',
    gancio: 'La macro del numero, senza spiegazione.',
    chiusura: 'Perché un orologio deve poter dimostrare da dove viene.',
    bloccatoDa: 'Conferma esistenza registro matricole (B-002)',
  }),
  seedTopic({
    assetId: 'A-004', pilastro: 'P2', lente: 'L1', slot: 'fonderia', stato: 'bozza',
    fatto: 'Le casse nascono per microfusione a cera persa; il processo non è comprimibile e ha una percentuale di scarto.',
    livello: 'V1',
    valore: 'Ci sono cose che non si possono accelerare senza peggiorarle.',
    specchio: 'Chi ha smesso di comprare oggetti pensati per essere sostituiti.',
    obiezione: 'Perché la fusione e non una barra lavorata dal pieno, che dà tolleranze migliori?',
    risposta: 'Perché il vincolo è il materiale: si parte da un disco esistente, che va rifuso. È una conseguenza della provenienza, non una scelta estetica.',
    destinazione: '/fusione', senso: 'Suono', formato: 'Reel 15-20"',
    gancio: 'Il metallo che cola, primo frame.',
    chiusura: 'Perché non si può andare più veloci di così.',
  }),
  seedTopic({
    assetId: 'G-002', pilastro: 'P6', lente: 'L5', slot: 'perche', stato: 'bozza',
    fatto: 'Il calibro è fornito da un produttore terzo; la cassa è progettata e lavorata in Italia intorno a quel calibro.',
    livello: 'V1',
    valore: 'Meglio dichiarare cosa non si fa che lasciarlo scoprire.',
    specchio: 'Chi sa già come funziona il settore e riconosce chi non prova a girarci intorno.',
    obiezione: 'Allora è un assemblatore come tutti gli altri.',
    risposta: 'La differenza non è il movimento: è la cassa, il materiale da cui viene e la sua tracciabilità. Il movimento è scelto, non prodotto, e lo diciamo noi per primi.',
    destinazione: '/orologi', senso: 'Testo-documento', formato: 'Carosello 3 slide',
    gancio: 'Cosa non facciamo.', chiusura: 'Perché preferiamo dirlo noi.',
    bloccatoDa: 'Decisione Francesco su calibri e fornitori dichiarabili',
  }),
];

const SEED_DOMANDE = [
  { id: uid('d'), data: iso(oggi()), fonte: 'Forum', testo: 'L’acciaio della turbina F-104 ha proprietà meccaniche diverse dal comune 316L?', pilastro: 'P1', risposta: false, topicId: '' },
  { id: uid('d'), data: iso(oggi()), fonte: 'Forum', testo: 'Perché il nome G50, se non era il migliore della sua serie?', pilastro: 'P4', risposta: false, topicId: '' },
];

const SEED = {
  versione: 1,
  asset: SEED_ASSET,
  topic: SEED_TOPIC,
  domande: SEED_DOMANDE,
  pubblicazioni: [],   // { pilastro, lente, data, topicId }
  aggiornato: null,
};

/* =====================================================================
   6. UI PRIMITIVES
   ===================================================================== */

const Pill = ({ tono = 'neutro', children }) => (
  <span className={`rt-pill rt-pill--${tono}`}>{children}</span>
);

const Campo = ({ label, aiuto, children }) => (
  <label className="rt-campo">
    <span className="rt-campo__label">{label}</span>
    {children}
    {aiuto && <span className="rt-campo__aiuto">{aiuto}</span>}
  </label>
);

const Vuoto = ({ titolo, azione, onAzione }) => (
  <div className="rt-vuoto">
    <p>{titolo}</p>
    {azione && <button className="rt-btn rt-btn--primario" onClick={onAzione}>{azione}</button>}
  </div>
);

const Sezione = ({ titolo, contatore, children, azione }) => (
  <section className="rt-sezione">
    <header className="rt-sezione__testa">
      <h3>{titolo}{contatore != null && <span className="rt-conta">{contatore}</span>}</h3>
      {azione}
    </header>
    {children}
  </section>
);

/* =====================================================================
   7. VISTA — OGGI
   ===================================================================== */

function Oggi({ stato, setVista, apriTopic, aggiungiDomanda }) {
  const [nuova, setNuova] = useState('');
  const [fonte, setFonte] = useState('DM');

  const topics = stato.topic;

  const inSettimana = topics.filter((t) => {
    const g = giorniDa(t.data);
    return t.stato !== 'pubblicato' && g !== null && g >= -1 && g <= 7;
  }).sort((a, b) => (a.data > b.data ? 1 : -1));

  const scaduti = topics.filter((t) => {
    const g = giorniDa(t.data);
    return t.stato !== 'pubblicato' && g !== null && g < -1;
  });

  const bloccati = topics.filter((t) => t.bloccatoDa || t.livello === 'V4');

  const nonPassano = topics.filter((t) => {
    const s = statoTest(t);
    return t.stato !== 'pubblicato' && !s.passa && !t.bloccatoDa && t.livello !== 'V4';
  });

  const domandeAperte = stato.domande.filter((d) => !d.risposta);

  const cascateAperte = topics.filter(
    (t) => t.stato === 'pubblicato' && CASCATA.some((c) => !t.cascata?.[c.id])
  );

  const assetDaRaccogliere = stato.asset.filter((a) => a.stato === 'da-raccogliere');

  const salva = () => {
    if (!nuova.trim()) return;
    aggiungiDomanda({ testo: nuova.trim(), fonte });
    setNuova('');
  };

  return (
    <div className="rt-oggi">
      <div className="rt-oggi__cattura">
        <Campo label="Annota una domanda ricevuta" aiuto="Una domanda arrivata da fuori è un argomento già validato. Trenta secondi adesso valgono un contenuto fra un mese.">
          <div className="rt-cattura">
            <select value={fonte} onChange={(e) => setFonte(e.target.value)} className="rt-select rt-select--stretto">
              {FONTI_DOMANDA.map((f) => <option key={f}>{f}</option>)}
            </select>
            <input
              className="rt-input"
              value={nuova}
              placeholder="Cosa vi hanno chiesto, con le loro parole"
              onChange={(e) => setNuova(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && salva()}
            />
            <button className="rt-btn rt-btn--primario" onClick={salva}>Annota</button>
          </div>
        </Campo>
      </div>

      <div className="rt-griglia-sintesi">
        <button className="rt-tessera" onClick={() => setVista('calendario')}>
          <span className="rt-tessera__num">{inSettimana.length}</span>
          <span className="rt-tessera__lab">in uscita entro 7 giorni</span>
        </button>
        <button className={`rt-tessera ${scaduti.length ? 'rt-tessera--allarme' : ''}`} onClick={() => setVista('calendario')}>
          <span className="rt-tessera__num">{scaduti.length}</span>
          <span className="rt-tessera__lab">oltre la data</span>
        </button>
        <button className={`rt-tessera ${bloccati.length ? 'rt-tessera--allarme' : ''}`} onClick={() => setVista('topic')}>
          <span className="rt-tessera__num">{bloccati.length}</span>
          <span className="rt-tessera__lab">bloccati</span>
        </button>
        <button className="rt-tessera" onClick={() => setVista('domande')}>
          <span className="rt-tessera__num">{domandeAperte.length}</span>
          <span className="rt-tessera__lab">domande senza risposta</span>
        </button>
        <button className="rt-tessera" onClick={() => setVista('asset')}>
          <span className="rt-tessera__num">{assetDaRaccogliere.length}</span>
          <span className="rt-tessera__lab">asset da raccogliere</span>
        </button>
      </div>

      <Sezione titolo="Questa settimana" contatore={inSettimana.length}>
        {inSettimana.length === 0
          ? <Vuoto titolo="Niente in uscita nei prossimi sette giorni. Se è voluto va bene: meglio saltare un mese che pubblicare per riempire." azione="Apri il calendario" onAzione={() => setVista('calendario')} />
          : inSettimana.map((t) => <RigaTopic key={t.id} t={t} onApri={() => apriTopic(t.id)} />)}
      </Sezione>

      {scaduti.length > 0 && (
        <Sezione titolo="Oltre la data" contatore={scaduti.length}>
          {scaduti.map((t) => <RigaTopic key={t.id} t={t} onApri={() => apriTopic(t.id)} />)}
        </Sezione>
      )}

      {bloccati.length > 0 && (
        <Sezione titolo="Bloccati da una decisione" contatore={bloccati.length}>
          {bloccati.map((t) => (
            <RigaTopic key={t.id} t={t} onApri={() => apriTopic(t.id)} />
          ))}
        </Sezione>
      )}

      {nonPassano.length > 0 && (
        <Sezione titolo="Non passano i cinque test" contatore={nonPassano.length}>
          {nonPassano.map((t) => <RigaTopic key={t.id} t={t} onApri={() => apriTopic(t.id)} />)}
        </Sezione>
      )}

      {cascateAperte.length > 0 && (
        <Sezione titolo="Cascata da completare" contatore={cascateAperte.length}>
          {cascateAperte.map((t) => (
            <div key={t.id} className="rt-riga" onClick={() => apriTopic(t.id)} role="button" tabIndex={0}
                 onKeyDown={(e) => e.key === 'Enter' && apriTopic(t.id)}>
              <div className="rt-riga__testo">
                <strong>{t.fatto?.slice(0, 90) || 'Senza fatto'}</strong>
                <span className="rt-riga__meta">
                  {CASCATA.filter((c) => !t.cascata?.[c.id]).map((c) => c.nome).join(' · ')}
                </span>
              </div>
            </div>
          ))}
        </Sezione>
      )}
    </div>
  );
}

function RigaTopic({ t, onApri }) {
  const s = statoTest(t);
  const g = giorniDa(t.data);
  return (
    <div className="rt-riga" role="button" tabIndex={0} onClick={onApri}
         onKeyDown={(e) => e.key === 'Enter' && onApri()}>
      <div className="rt-riga__testo">
        <strong>{t.fatto?.slice(0, 100) || <em>Micro topic senza fatto</em>}</strong>
        <span className="rt-riga__meta">
          {t.pilastro && <>{PILASTRI.find((p) => p.id === t.pilastro)?.nome} · </>}
          {t.lente && <>{LENTI.find((l) => l.id === t.lente)?.nome} · </>}
          {t.formato || 'formato da definire'}
          {t.data && <> · {dataBreve(t.data)}{g !== null && g < 0 ? ` (${Math.abs(g)}g fa)` : ''}</>}
        </span>
      </div>
      <div className="rt-riga__segnali">
        {t.livello && <Pill tono={t.livello === 'V4' ? 'rosso' : t.livello === 'V3' ? 'ambra' : 'neutro'}>{t.livello}</Pill>}
        {t.bloccatoDa && <Pill tono="rosso">bloccato</Pill>}
        {!t.bloccatoDa && <Pill tono={s.passa ? 'verde' : 'ambra'}>{s.superati}/5</Pill>}
        <Pill tono="neutro">{t.stato}</Pill>
      </div>
    </div>
  );
}

/* =====================================================================
   8. VISTA — ASSET
   ===================================================================== */

function Asset({ stato, aggiorna, aggiungi, elimina, creaTopicDaAsset }) {
  const [filtro, setFiltro] = useState('');
  const [famiglia, setFamiglia] = useState('');
  const [apertoId, setApertoId] = useState(null);

  const lista = stato.asset.filter((a) => {
    if (famiglia && a.famiglia !== famiglia) return false;
    if (!filtro) return true;
    return `${a.id} ${a.descrizione} ${a.note}`.toLowerCase().includes(filtro.toLowerCase());
  });

  const nuovo = () => {
    const n = { id: uid('X'), famiglia: famiglia || 'A', descrizione: '', dove: '', materiale: '', livello: '', chiConferma: 'Francesco', stato: 'da-raccogliere', note: '' };
    aggiungi(n);
    setApertoId(n.id);
  };

  return (
    <div>
      <div className="rt-barra">
        <input className="rt-input" placeholder="Cerca fra gli asset" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        <select className="rt-select" value={famiglia} onChange={(e) => setFamiglia(e.target.value)}>
          <option value="">Tutte le famiglie</option>
          {FAMIGLIE.map((f) => <option key={f.id} value={f.id}>{f.id} — {f.nome}</option>)}
        </select>
        <button className="rt-btn rt-btn--primario" onClick={nuovo}>Aggiungi asset</button>
      </div>

      {famiglia === 'G' && (
        <p className="rt-nota">I limiti dichiarati per primi sono asset. Un limite scoperto da altri è un danno.</p>
      )}

      {lista.length === 0
        ? <Vuoto titolo="Nessun asset con questi criteri." azione="Aggiungi asset" onAzione={nuovo} />
        : lista.map((a) => (
          <div key={a.id} className="rt-scheda">
            <div className="rt-scheda__testa" role="button" tabIndex={0}
                 onClick={() => setApertoId(apertoId === a.id ? null : a.id)}
                 onKeyDown={(e) => e.key === 'Enter' && setApertoId(apertoId === a.id ? null : a.id)}>
              <div>
                <span className="rt-cod">{a.id}</span>
                <strong>{a.descrizione || <em>Senza descrizione</em>}</strong>
                <span className="rt-riga__meta">{FAMIGLIE.find((f) => f.id === a.famiglia)?.nome} · {a.dove || 'posizione da indicare'}</span>
              </div>
              <div className="rt-riga__segnali">
                {a.livello
                  ? <Pill tono={a.livello === 'V4' ? 'rosso' : a.livello === 'V3' ? 'ambra' : 'verde'}>{a.livello}</Pill>
                  : <Pill tono="ambra">da filtrare</Pill>}
                <Pill tono="neutro">{a.stato}</Pill>
              </div>
            </div>

            {apertoId === a.id && (
              <div className="rt-scheda__corpo">
                <div className="rt-due">
                  <Campo label="Descrizione"><input className="rt-input" value={a.descrizione} onChange={(e) => aggiorna(a.id, { descrizione: e.target.value })} /></Campo>
                  <Campo label="Dove si trova" aiuto="Fisicamente. «Archivio Francesco», «in fonderia», «sul fondello del MK IV»."><input className="rt-input" value={a.dove} onChange={(e) => aggiorna(a.id, { dove: e.target.value })} /></Campo>
                </div>
                <div className="rt-due">
                  <Campo label="Famiglia">
                    <select className="rt-select" value={a.famiglia} onChange={(e) => aggiorna(a.id, { famiglia: e.target.value })}>
                      {FAMIGLIE.map((f) => <option key={f.id} value={f.id}>{f.id} — {f.nome}</option>)}
                    </select>
                  </Campo>
                  <Campo label="Materiale già esistente"><input className="rt-input" value={a.materiale} onChange={(e) => aggiorna(a.id, { materiale: e.target.value })} /></Campo>
                </div>

                <Campo label="Livello di verificabilità" aiuto={LIVELLI.find((l) => l.id === a.livello)?.desc || 'Scegli il livello: determina come si può comunicare.'}>
                  <div className="rt-scelte">
                    {LIVELLI.map((l) => (
                      <button key={l.id}
                        className={`rt-scelta ${a.livello === l.id ? 'rt-scelta--attiva' : ''} ${l.id === 'V4' ? 'rt-scelta--rossa' : ''}`}
                        onClick={() => aggiorna(a.id, { livello: l.id })}>
                        <strong>{l.id}</strong><span>{l.nome}</span>
                      </button>
                    ))}
                  </div>
                </Campo>

                {a.livello === 'V3' && (
                  <p className="rt-nota rt-nota--ambra">V3: il limite va scritto dentro la frase pubblicata, non in nota. Con questo pubblico l’ammissione vale più della prova.</p>
                )}
                {a.livello === 'V4' && (
                  <p className="rt-nota rt-nota--rossa">V4: non si pubblica. Riscrivi partendo dal fatto verificabile che c’è sotto.</p>
                )}

                <div className="rt-due">
                  <Campo label="Chi lo può confermare"><input className="rt-input" value={a.chiConferma} onChange={(e) => aggiorna(a.id, { chiConferma: e.target.value })} /></Campo>
                  <Campo label="Stato">
                    <select className="rt-select" value={a.stato} onChange={(e) => aggiorna(a.id, { stato: e.target.value })}>
                      {STATI_ASSET.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </Campo>
                </div>

                <Campo label="Note"><textarea className="rt-input rt-area" rows={2} value={a.note} onChange={(e) => aggiorna(a.id, { note: e.target.value })} /></Campo>

                <div className="rt-azioni">
                  <button className="rt-btn rt-btn--primario" disabled={!a.livello || a.livello === 'V4'} onClick={() => creaTopicDaAsset(a)}>
                    Genera micro topic
                  </button>
                  <button className="rt-btn rt-btn--fantasma" onClick={() => elimina(a.id)}>Elimina</button>
                </div>
                {(!a.livello || a.livello === 'V4') && (
                  <p className="rt-campo__aiuto">Un asset diventa micro topic solo dopo il filtro, e mai se è V4.</p>
                )}
              </div>
            )}
          </div>
        ))}
    </div>
  );
}

/* =====================================================================
   9. VISTA — MICRO TOPIC
   ===================================================================== */

function Topic({ stato, aggiorna, aggiungi, elimina, apertoId, setApertoId, pubblica }) {
  const [filtroStato, setFiltroStato] = useState('');

  const lista = stato.topic.filter((t) => !filtroStato || t.stato === filtroStato);

  const nuovo = () => {
    const t = seedTopic({});
    aggiungi(t);
    setApertoId(t.id);
  };

  return (
    <div>
      <div className="rt-barra">
        <select className="rt-select" value={filtroStato} onChange={(e) => setFiltroStato(e.target.value)}>
          <option value="">Tutti gli stati</option>
          {STATI_TOPIC.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="rt-btn rt-btn--primario" onClick={nuovo}>Nuovo micro topic</button>
      </div>

      {lista.length === 0
        ? <Vuoto titolo="Nessun micro topic. Si parte da un asset verificato, non da un’idea." azione="Nuovo micro topic" onAzione={nuovo} />
        : lista.map((t) => (
          <SchedaTopic key={t.id} t={t} aperto={apertoId === t.id}
            onToggle={() => setApertoId(apertoId === t.id ? null : t.id)}
            aggiorna={(p) => aggiorna(t.id, p)} elimina={() => elimina(t.id)}
            pubblica={() => pubblica(t.id)} asset={stato.asset} />
        ))}
    </div>
  );
}

function SchedaTopic({ t, aperto, onToggle, aggiorna, elimina, pubblica, asset }) {
  const s = statoTest(t);
  const test = s.dettaglio || [];

  const campo = (k, label, aiuto, area = false) => (
    <Campo label={label} aiuto={aiuto}>
      {area
        ? <textarea className="rt-input rt-area" rows={2} value={t[k] || ''} onChange={(e) => aggiorna({ [k]: e.target.value })} />
        : <input className="rt-input" value={t[k] || ''} onChange={(e) => aggiorna({ [k]: e.target.value })} />}
    </Campo>
  );

  return (
    <div className="rt-scheda">
      <div className="rt-scheda__testa" role="button" tabIndex={0} onClick={onToggle}
           onKeyDown={(e) => e.key === 'Enter' && onToggle()}>
        <div>
          <strong>{t.fatto?.slice(0, 110) || <em>Micro topic senza fatto</em>}</strong>
          <span className="rt-riga__meta">
            {PILASTRI.find((p) => p.id === t.pilastro)?.nome || 'pilastro?'} ·
            {' '}{LENTI.find((l) => l.id === t.lente)?.nome || 'lente?'} ·
            {' '}{SLOT.find((x) => x.id === t.slot)?.nome}
            {t.data && ` · ${dataBreve(t.data)}`}
          </span>
        </div>
        <div className="rt-riga__segnali">
          {t.livello && <Pill tono={t.livello === 'V4' ? 'rosso' : t.livello === 'V3' ? 'ambra' : 'neutro'}>{t.livello}</Pill>}
          {t.bloccatoDa && <Pill tono="rosso">bloccato</Pill>}
          <Pill tono={s.passa ? 'verde' : 'ambra'}>{s.v4 ? 'V4' : `${s.superati}/5`}</Pill>
          <Pill tono="neutro">{t.stato}</Pill>
        </div>
      </div>

      {aperto && (
        <div className="rt-scheda__corpo">
          <div className="rt-test">
            {test.map((x) => (
              <div key={x.id} className={`rt-test__voce ${x.ok ? 'is-ok' : ''}`} title={x.aiuto}>
                <span className="rt-test__segno">{x.ok ? '✓' : '·'}</span>{x.nome}
              </div>
            ))}
          </div>
          {!s.passa && !s.v4 && (
            <p className="rt-nota rt-nota--ambra">
              {test.find((x) => !x.ok)?.aiuto}
            </p>
          )}
          {s.v4 && <p className="rt-nota rt-nota--rossa">Livello V4: non si pubblica. Riscrivi partendo dal fatto verificabile sottostante.</p>}

          <div className="rt-due">
            <Campo label="Asset di origine" aiuto="Uno solo. Se ne servono due, sono due micro topic.">
              <select className="rt-select" value={t.assetId} onChange={(e) => aggiorna({ assetId: e.target.value })}>
                <option value="">—</option>
                {asset.map((a) => <option key={a.id} value={a.id}>{a.id} — {a.descrizione.slice(0, 50)}</option>)}
              </select>
            </Campo>
            <Campo label="Livello">
              <select className="rt-select" value={t.livello} onChange={(e) => aggiorna({ livello: e.target.value })}>
                {LIVELLI.map((l) => <option key={l.id} value={l.id}>{l.id} — {l.nome}</option>)}
              </select>
            </Campo>
          </div>

          {campo('fatto', 'Fatto', 'Frase dichiarativa, senza aggettivi, con almeno un elemento misurabile.', true)}
          {campo('valore', 'Valore', 'Che visione del mondo implica. Deve essere una scelta, non una virtù generica.', true)}
          {campo('specchio', 'Target', 'Chi è la persona per cui questo conta. Una postura, mai un dato demografico.', true)}
          {campo('obiezione', 'Obiezione', 'Nella sua forma più cattiva.', true)}
          {campo('risposta', 'Risposta', 'Con un fatto. Se la risposta è «ci mettiamo passione», il topic torna indietro.', true)}

          <div className="rt-due">
            <Campo label="Pilastro">
              <select className="rt-select" value={t.pilastro} onChange={(e) => aggiorna({ pilastro: e.target.value })}>
                <option value="">—</option>
                {PILASTRI.map((p) => <option key={p.id} value={p.id}>{p.id} {p.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Lente">
              <select className="rt-select" value={t.lente} onChange={(e) => aggiorna({ lente: e.target.value })}>
                <option value="">—</option>
                {LENTI.map((l) => <option key={l.id} value={l.id}>{l.id} {l.nome}</option>)}
              </select>
            </Campo>
          </div>

          <div className="rt-due">
            {campo('destinazione', 'Destinazione sul sito', 'La pagina che dà la risposta lunga.')}
            {campo('senso', 'Senso dominante', 'Suono, immagine, testo-documento, voce, gesto.')}
          </div>
          <div className="rt-due">
            {campo('formato', 'Formato', 'Reel, carosello, post, storia, articolo.')}
            <Campo label="Slot">
              <select className="rt-select" value={t.slot} onChange={(e) => aggiorna({ slot: e.target.value })}>
                {SLOT.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </Campo>
          </div>
          <div className="rt-due">
            {campo('gancio', 'Gancio', 'I primi tre secondi. Mai la domanda: sempre il fatto o l’immagine.')}
            {campo('chiusura', 'Chiusura', 'Il perché, più il rimando alla destinazione.')}
          </div>

          <div className="rt-due">
            <Campo label="Data di uscita">
              <input type="date" className="rt-input" value={t.data} onChange={(e) => aggiorna({ data: e.target.value })} />
            </Campo>
            <Campo label="Bloccato da" aiuto="Se compilato, il topic resta fermo e compare fra i bloccati.">
              <input className="rt-input" value={t.bloccatoDa} onChange={(e) => aggiorna({ bloccatoDa: e.target.value })} />
            </Campo>
          </div>

          <Campo label="Cascata crossmediale" aiuto="L’articolo del diario si scrive per primo: tutto il resto si taglia da lì.">
            <div className="rt-cascata">
              {CASCATA.map((c) => (
                <label key={c.id} className={`rt-cascata__voce ${t.cascata?.[c.id] ? 'is-ok' : ''}`} title={c.nota || ''}>
                  <input type="checkbox" checked={!!t.cascata?.[c.id]}
                         onChange={(e) => aggiorna({ cascata: { ...t.cascata, [c.id]: e.target.checked } })} />
                  {c.nome}
                </label>
              ))}
            </div>
          </Campo>

          <div className="rt-azioni">
            <select className="rt-select" value={t.stato} onChange={(e) => aggiorna({ stato: e.target.value })}>
              {STATI_TOPIC.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <button className="rt-btn rt-btn--primario"
                    disabled={!s.passa || !!t.bloccatoDa || t.stato === 'pubblicato'}
                    onClick={pubblica}>
              Segna come pubblicato
            </button>
            <button className="rt-btn rt-btn--fantasma" onClick={elimina}>Elimina</button>
          </div>
          {(!s.passa || t.bloccatoDa) && t.stato !== 'pubblicato' && (
            <p className="rt-campo__aiuto">
              {t.bloccatoDa ? `Prima va sciolto: ${t.bloccatoDa}` : 'Si pubblica solo dopo i cinque test.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* =====================================================================
   10. VISTA — MATRICE
   ===================================================================== */

function Matrice({ stato, creaDaCasella }) {
  const usi = useMemo(() => {
    const m = {};
    [...stato.pubblicazioni, ...stato.topic.filter((t) => t.stato === 'programmato' && t.pilastro && t.lente)
      .map((t) => ({ pilastro: t.pilastro, lente: t.lente, data: t.data, topicId: t.id, programmato: true }))]
      .forEach((u) => {
        if (!u.pilastro || !u.lente) return;
        const k = `${u.pilastro}-${u.lente}`;
        if (!m[k] || (u.data || '') > (m[k].data || '')) m[k] = u;
      });
    return m;
  }, [stato]);

  const raffredda = (u) => {
    if (!u?.data) return null;
    const g = giorniDa(u.data);
    return g === null ? null : 365 + g; // giorni residui prima del riuso
  };

  const libere = PILASTRI.length * LENTI.length - Object.keys(usi).length;

  return (
    <div>
      <p className="rt-nota">
        Sette pilastri per sei lenti: quarantadue caselle. Una casella non si riusa per dodici mesi.
        Oggi ne restano <strong>{libere}</strong> mai toccate.
      </p>

      <div className="rt-matrice-wrap">
        <table className="rt-matrice">
          <thead>
            <tr>
              <th />
              {LENTI.map((l) => <th key={l.id} title={l.desc}><span className="rt-mat__lente">{l.id}</span>{l.nome}</th>)}
            </tr>
          </thead>
          <tbody>
            {PILASTRI.map((p) => (
              <tr key={p.id}>
                <th title={p.desc}><span className="rt-mat__pil">{p.id}</span>{p.nome}</th>
                {LENTI.map((l) => {
                  const u = usi[`${p.id}-${l.id}`];
                  const res = raffredda(u);
                  const calda = res !== null && res > 0;
                  return (
                    <td key={l.id}>
                      <button
                        className={`rt-cella ${u ? (calda ? 'rt-cella--calda' : 'rt-cella--fredda') : 'rt-cella--libera'}`}
                        onClick={() => !calda && creaDaCasella(p.id, l.id)}
                        title={u
                          ? `Usata ${u.data ? dataBreve(u.data) : ''}${calda ? ` · libera fra ${res} giorni` : ' · riutilizzabile'}`
                          : 'Mai usata. Clicca per creare un micro topic qui.'}>
                        {u ? (calda ? `${Math.ceil(res / 30)}m` : '↻') : '+'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rt-legenda">
        <span><i className="rt-dot rt-dot--libera" /> mai usata</span>
        <span><i className="rt-dot rt-dot--calda" /> in raffreddamento (mesi al riuso)</span>
        <span><i className="rt-dot rt-dot--fredda" /> riutilizzabile</span>
      </div>
    </div>
  );
}

/* =====================================================================
   11. VISTA — CALENDARIO
   ===================================================================== */

function Calendario({ stato, apriTopic }) {
  const mesi = useMemo(() => {
    const gruppi = {};
    stato.topic.forEach((t) => {
      const k = t.data ? t.data.slice(0, 7) : 'senza-data';
      (gruppi[k] = gruppi[k] || []).push(t);
    });
    return Object.entries(gruppi).sort(([a], [b]) => (a === 'senza-data' ? 1 : b === 'senza-data' ? -1 : a > b ? 1 : -1));
  }, [stato.topic]);

  if (mesi.length === 0) return <Vuoto titolo="Nessun contenuto in calendario." />;

  return (
    <div>
      <p className="rt-nota">
        Quattro slot al mese. Solo il primo richiede lavoro vero: gli altri tre si alimentano di materiale
        che arriva comunque, se qualcuno lo raccoglie.
      </p>
      {mesi.map(([k, lista]) => (
        <Sezione key={k} titolo={k === 'senza-data' ? 'Senza data' : meseEtichetta(`${k}-01`)} contatore={lista.length}>
          {SLOT.map((sl) => {
            const t = lista.filter((x) => x.slot === sl.id);
            return (
              <div key={sl.id} className="rt-slot">
                <div className="rt-slot__testa">
                  <span className="rt-slot__sett">S{sl.sett}</span>
                  <strong>{sl.nome}</strong>
                  <span className="rt-riga__meta">{sl.desc}</span>
                </div>
                {t.length === 0
                  ? <div className="rt-slot__vuoto">Slot libero</div>
                  : t.map((x) => <RigaTopic key={x.id} t={x} onApri={() => apriTopic(x.id)} />)}
              </div>
            );
          })}
          {lista.filter((x) => !SLOT.some((s) => s.id === x.slot)).map((x) => (
            <RigaTopic key={x.id} t={x} onApri={() => apriTopic(x.id)} />
          ))}
        </Sezione>
      ))}
    </div>
  );
}

/* =====================================================================
   12. VISTA — QUADERNO DELLE DOMANDE
   ===================================================================== */

function Domande({ stato, aggiorna, elimina, creaTopicDaDomanda }) {
  const [soloAperte, setSoloAperte] = useState(true);
  const lista = stato.domande.filter((d) => !soloAperte || !d.risposta);

  return (
    <div>
      <p className="rt-nota">
        Una domanda arrivata da fuori è un argomento già validato: non devi indovinare cosa interessa.
        Obiettivo, quattro-sei domande nuove al mese. Se il quaderno si svuota, i contenuti non stanno
        generando conversazione.
      </p>

      <div className="rt-barra">
        <label className="rt-check">
          <input type="checkbox" checked={soloAperte} onChange={(e) => setSoloAperte(e.target.checked)} />
          Solo senza risposta
        </label>
      </div>

      {lista.length === 0
        ? <Vuoto titolo="Quaderno vuoto. Si annota dalla vista Oggi, in trenta secondi." />
        : lista.map((d) => (
          <div key={d.id} className="rt-riga rt-riga--domanda">
            <div className="rt-riga__testo">
              <strong>{d.testo}</strong>
              <span className="rt-riga__meta">{d.fonte} · {dataBreve(d.data)}</span>
            </div>
            <div className="rt-riga__segnali">
              <select className="rt-select rt-select--stretto" value={d.pilastro || ''}
                      onChange={(e) => aggiorna(d.id, { pilastro: e.target.value })}>
                <option value="">pilastro</option>
                {PILASTRI.map((p) => <option key={p.id} value={p.id}>{p.id}</option>)}
              </select>
              <button className="rt-btn rt-btn--piccolo" onClick={() => creaTopicDaDomanda(d)}>Trasforma in topic</button>
              <button className="rt-btn rt-btn--fantasma rt-btn--piccolo" onClick={() => aggiorna(d.id, { risposta: !d.risposta })}>
                {d.risposta ? 'Riapri' : 'Risposta data'}
              </button>
              <button className="rt-btn rt-btn--fantasma rt-btn--piccolo" onClick={() => elimina(d.id)}>×</button>
            </div>
          </div>
        ))}
    </div>
  );
}

/* =====================================================================
   13. COMPONENTE PRINCIPALE
   ===================================================================== */

const VISTE = [
  { id: 'oggi', nome: 'Oggi' },
  { id: 'asset', nome: 'Asset' },
  { id: 'topic', nome: 'Micro topic' },
  { id: 'matrice', nome: 'Matrice' },
  { id: 'calendario', nome: 'Calendario' },
  { id: 'domande', nome: 'Domande' },
];

const T_DEFAULT = { ink: '#16181c', cream: '#f5f2ec', red: '#C93741', green: '#2f7a52', amber: '#9a6b12' };

export default function Rotta({ storage = memoryStorage, statoIniziale = SEED, T = T_DEFAULT }) {
  const [stato, setStato] = useState(statoIniziale);
  const [vista, setVista] = useState('oggi');
  const [apertoId, setApertoId] = useState(null);
  const [caricato, setCaricato] = useState(false);
  const [salvataggio, setSalvataggio] = useState('');
  const primoRender = useRef(true);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const s = await storage.load();
        if (vivo && s) setStato({ ...SEED, ...s });
      } catch (e) {
        if (vivo) setSalvataggio('Caricamento non riuscito: si lavora sui dati locali.');
      } finally {
        if (vivo) setCaricato(true);
      }
    })();
    return () => { vivo = false; };
  }, [storage]);

  useEffect(() => {
    if (!caricato) return;
    if (primoRender.current) { primoRender.current = false; return; }
    const timer = setTimeout(async () => {
      setSalvataggio('Salvataggio…');
      try {
        await storage.save({ ...stato, aggiornato: new Date().toISOString() });
        setSalvataggio('Salvato');
        setTimeout(() => setSalvataggio(''), 1500);
      } catch (e) {
        setSalvataggio('Salvataggio non riuscito. Le modifiche restano in questa sessione.');
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [stato, caricato, storage]);

  /* --- mutazioni --- */
  const aggiornaAsset  = useCallback((id, p) => setStato((s) => ({ ...s, asset: s.asset.map((a) => (a.id === id ? { ...a, ...p } : a)) })), []);
  const aggiungiAsset  = useCallback((a) => setStato((s) => ({ ...s, asset: [a, ...s.asset] })), []);
  const eliminaAsset   = useCallback((id) => setStato((s) => ({ ...s, asset: s.asset.filter((a) => a.id !== id) })), []);

  const aggiornaTopic  = useCallback((id, p) => setStato((s) => ({ ...s, topic: s.topic.map((t) => (t.id === id ? { ...t, ...p } : t)) })), []);
  const aggiungiTopic  = useCallback((t) => setStato((s) => ({ ...s, topic: [t, ...s.topic] })), []);
  const eliminaTopic   = useCallback((id) => setStato((s) => ({ ...s, topic: s.topic.filter((t) => t.id !== id) })), []);

  const aggiornaDomanda = useCallback((id, p) => setStato((s) => ({ ...s, domande: s.domande.map((d) => (d.id === id ? { ...d, ...p } : d)) })), []);
  const eliminaDomanda  = useCallback((id) => setStato((s) => ({ ...s, domande: s.domande.filter((d) => d.id !== id) })), []);
  const aggiungiDomanda = useCallback(({ testo, fonte }) => setStato((s) => ({
    ...s, domande: [{ id: uid('d'), data: iso(oggi()), fonte, testo, pilastro: '', risposta: false, topicId: '' }, ...s.domande],
  })), []);

  const pubblica = useCallback((id) => setStato((s) => {
    const t = s.topic.find((x) => x.id === id);
    if (!t) return s;
    const data = t.data || iso(oggi());
    return {
      ...s,
      topic: s.topic.map((x) => (x.id === id ? { ...x, stato: 'pubblicato', data } : x)),
      pubblicazioni: [...s.pubblicazioni, { pilastro: t.pilastro, lente: t.lente, data, topicId: id }],
    };
  }), []);

  const apriTopic = useCallback((id) => { setApertoId(id); setVista('topic'); }, []);

  const creaTopicDaAsset = useCallback((a) => {
    const t = seedTopic({ assetId: a.id, livello: a.livello, fatto: a.descrizione });
    aggiungiTopic(t); setApertoId(t.id); setVista('topic');
  }, [aggiungiTopic]);

  const creaTopicDaDomanda = useCallback((d) => {
    const t = seedTopic({ pilastro: d.pilastro, lente: 'L5', obiezione: d.testo, slot: 'perche' });
    aggiungiTopic(t);
    aggiornaDomanda(d.id, { topicId: t.id });
    setApertoId(t.id); setVista('topic');
  }, [aggiungiTopic, aggiornaDomanda]);

  const creaDaCasella = useCallback((pilastro, lente) => {
    const t = seedTopic({ pilastro, lente });
    aggiungiTopic(t); setApertoId(t.id); setVista('topic');
  }, [aggiungiTopic]);

  return (
    <div className="rt">
      <style>{css(T)}</style>

      <header className="rt__testa">
        <div>
          <h2 className="rt__titolo">Rotta</h2>
          <p className="rt__sotto">Perché Orologi Calamai — dagli asset al calendario</p>
        </div>
        <span className="rt__salvataggio">{salvataggio}</span>
      </header>

      <nav className="rt__nav">
        {VISTE.map((v) => (
          <button key={v.id} className={`rt__tab ${vista === v.id ? 'is-attiva' : ''}`} onClick={() => setVista(v.id)}>
            {v.nome}
          </button>
        ))}
      </nav>

      <div className="rt__corpo">
        {vista === 'oggi' && <Oggi stato={stato} setVista={setVista} apriTopic={apriTopic} aggiungiDomanda={aggiungiDomanda} />}
        {vista === 'asset' && <Asset stato={stato} aggiorna={aggiornaAsset} aggiungi={aggiungiAsset} elimina={eliminaAsset} creaTopicDaAsset={creaTopicDaAsset} />}
        {vista === 'topic' && <Topic stato={stato} aggiorna={aggiornaTopic} aggiungi={aggiungiTopic} elimina={eliminaTopic} apertoId={apertoId} setApertoId={setApertoId} pubblica={pubblica} />}
        {vista === 'matrice' && <Matrice stato={stato} creaDaCasella={creaDaCasella} />}
        {vista === 'calendario' && <Calendario stato={stato} apriTopic={apriTopic} />}
        {vista === 'domande' && <Domande stato={stato} aggiorna={aggiornaDomanda} elimina={eliminaDomanda} creaTopicDaDomanda={creaTopicDaDomanda} />}
      </div>
    </div>
  );
}

/* =====================================================================
   14. CSS — eredita i token dell’app ospite, con fallback
   ===================================================================== */

const css = (T) => `
.rt {
  --rt-ink: ${T.ink};
  --rt-cream: ${T.cream};
  --rt-accent: ${T.red};
  --rt-linea: color-mix(in srgb, var(--rt-ink) 14%, transparent);
  --rt-lieve: color-mix(in srgb, var(--rt-ink) 5%, transparent);
  --rt-fioco: color-mix(in srgb, var(--rt-ink) 55%, transparent);
  --rt-verde: ${T.green};
  --rt-ambra: ${T.amber};
  color: var(--rt-ink);
  font-family: 'Inter', system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
}
.rt *, .rt *::before, .rt *::after { box-sizing: border-box; }
.rt button { font: inherit; cursor: pointer; }
.rt :focus-visible { outline: 2px solid var(--rt-accent); outline-offset: 2px; }

.rt__testa { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 18px; }
.rt__titolo { font-family: 'Fraunces', Georgia, serif; font-style: italic; font-weight: 400; font-size: 30px; margin: 0; letter-spacing: -0.01em; }
.rt__sotto { margin: 2px 0 0; color: var(--rt-fioco); font-size: 13px; }
.rt__salvataggio { font-size: 12px; color: var(--rt-fioco); min-height: 18px; text-align: right; }

.rt__nav { display: flex; flex-wrap: wrap; gap: 2px; border-bottom: 1px solid var(--rt-linea); margin-bottom: 20px; }
.rt__tab { background: none; border: 0; padding: 9px 14px; color: var(--rt-fioco); border-bottom: 2px solid transparent; margin-bottom: -1px; }
.rt__tab:hover { color: var(--rt-ink); }
.rt__tab.is-attiva { color: var(--rt-ink); border-bottom-color: var(--rt-accent); font-weight: 500; }

.rt-sezione { margin-bottom: 26px; }
.rt-sezione__testa { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
.rt-sezione h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.09em; font-weight: 500; margin: 0; color: var(--rt-fioco); }
.rt-conta { margin-left: 8px; color: var(--rt-ink); font-variant-numeric: tabular-nums; }

.rt-griglia-sintesi { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin: 18px 0 26px; }
.rt-tessera { background: var(--rt-lieve); border: 1px solid transparent; border-radius: 3px; padding: 14px 12px; text-align: left; display: flex; flex-direction: column; gap: 3px; }
.rt-tessera:hover { border-color: var(--rt-linea); }
.rt-tessera--allarme { border-left: 2px solid var(--rt-accent); }
.rt-tessera__num { font-family: 'Fraunces', Georgia, serif; font-size: 26px; line-height: 1; font-variant-numeric: tabular-nums; }
.rt-tessera__lab { font-size: 11px; color: var(--rt-fioco); line-height: 1.3; }

.rt-riga { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 12px; border: 1px solid var(--rt-linea); border-radius: 3px; margin-bottom: 6px; background: transparent; text-align: left; width: 100%; }
.rt-riga:hover { background: var(--rt-lieve); }
.rt-riga__testo { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.rt-riga__testo strong { font-weight: 500; }
.rt-riga__meta { font-size: 11.5px; color: var(--rt-fioco); }
.rt-riga__segnali { display: flex; gap: 5px; align-items: center; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
.rt-riga--domanda { align-items: flex-start; }

.rt-pill { font-size: 10.5px; padding: 2px 7px; border-radius: 2px; border: 1px solid var(--rt-linea); color: var(--rt-fioco); white-space: nowrap; }
.rt-pill--verde { color: var(--rt-verde); border-color: color-mix(in srgb, var(--rt-verde) 40%, transparent); }
.rt-pill--ambra { color: var(--rt-ambra); border-color: color-mix(in srgb, var(--rt-ambra) 40%, transparent); }
.rt-pill--rosso { color: var(--rt-accent); border-color: color-mix(in srgb, var(--rt-accent) 45%, transparent); }

.rt-scheda { border: 1px solid var(--rt-linea); border-radius: 3px; margin-bottom: 8px; }
.rt-scheda__testa { display: flex; justify-content: space-between; gap: 12px; padding: 12px; cursor: pointer; }
.rt-scheda__testa:hover { background: var(--rt-lieve); }
.rt-scheda__testa strong { display: block; font-weight: 500; }
.rt-scheda__corpo { padding: 4px 14px 16px; border-top: 1px solid var(--rt-linea); }
.rt-cod { font-size: 11px; color: var(--rt-fioco); margin-right: 8px; font-variant-numeric: tabular-nums; }

.rt-campo { display: block; margin: 12px 0; }
.rt-campo__label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--rt-fioco); margin-bottom: 4px; }
.rt-campo__aiuto { display: block; font-size: 11.5px; color: var(--rt-fioco); margin-top: 4px; }
.rt-due { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 620px) { .rt-due { grid-template-columns: 1fr; gap: 0; } }

.rt-input, .rt-select { width: 100%; padding: 8px 10px; border: 1px solid var(--rt-linea); border-radius: 3px; background: transparent; color: inherit; font: inherit; }
.rt-input:focus, .rt-select:focus { border-color: var(--rt-ink); }
.rt-area { resize: vertical; min-height: 52px; line-height: 1.45; }
.rt-select--stretto { width: auto; min-width: 92px; }

.rt-barra { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 14px; }
.rt-barra .rt-input { flex: 1 1 200px; }
.rt-barra .rt-select { width: auto; }
.rt-cattura { display: flex; gap: 6px; flex-wrap: wrap; }
.rt-cattura .rt-input { flex: 1 1 240px; }
.rt-oggi__cattura { border: 1px solid var(--rt-linea); border-left: 2px solid var(--rt-accent); border-radius: 3px; padding: 4px 14px 14px; }

.rt-btn { padding: 8px 14px; border-radius: 3px; border: 1px solid var(--rt-linea); background: transparent; color: inherit; }
.rt-btn:hover:not(:disabled) { background: var(--rt-lieve); }
.rt-btn--primario { background: var(--rt-ink); color: var(--rt-cream); border-color: var(--rt-ink); }
.rt-btn--primario:hover:not(:disabled) { opacity: 0.88; background: var(--rt-ink); }
.rt-btn--fantasma { border-color: transparent; color: var(--rt-fioco); }
.rt-btn--piccolo { padding: 5px 9px; font-size: 12px; }
.rt-btn:disabled { opacity: 0.35; cursor: not-allowed; }

.rt-azioni { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 16px; }
.rt-azioni .rt-select { width: auto; }

.rt-nota { font-size: 12.5px; color: var(--rt-fioco); line-height: 1.55; border-left: 2px solid var(--rt-linea); padding-left: 12px; margin: 12px 0; }
.rt-nota--ambra { border-left-color: var(--rt-ambra); color: var(--rt-ambra); }
.rt-nota--rossa { border-left-color: var(--rt-accent); color: var(--rt-accent); }

.rt-scelte { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 6px; }
.rt-scelta { display: flex; flex-direction: column; gap: 1px; padding: 9px; border: 1px solid var(--rt-linea); border-radius: 3px; background: transparent; color: inherit; text-align: left; }
.rt-scelta span { font-size: 11px; color: var(--rt-fioco); }
.rt-scelta--attiva { border-color: var(--rt-ink); background: var(--rt-lieve); }
.rt-scelta--rossa.rt-scelta--attiva { border-color: var(--rt-accent); color: var(--rt-accent); }

.rt-test { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 6px; }
.rt-test__voce { display: flex; align-items: center; gap: 5px; font-size: 11.5px; padding: 4px 9px; border: 1px solid var(--rt-linea); border-radius: 2px; color: var(--rt-fioco); }
.rt-test__voce.is-ok { color: var(--rt-verde); border-color: color-mix(in srgb, var(--rt-verde) 35%, transparent); }
.rt-test__segno { font-weight: 600; }

.rt-cascata { display: flex; flex-wrap: wrap; gap: 6px; }
.rt-cascata__voce { display: flex; align-items: center; gap: 6px; font-size: 12px; padding: 6px 10px; border: 1px solid var(--rt-linea); border-radius: 2px; cursor: pointer; color: var(--rt-fioco); }
.rt-cascata__voce.is-ok { color: var(--rt-verde); border-color: color-mix(in srgb, var(--rt-verde) 35%, transparent); }

.rt-matrice-wrap { overflow-x: auto; margin: 16px 0; }
.rt-matrice { border-collapse: collapse; width: 100%; min-width: 560px; }
.rt-matrice th { font-weight: 400; font-size: 11px; color: var(--rt-fioco); padding: 8px 6px; text-align: center; vertical-align: bottom; }
.rt-matrice tbody th { text-align: left; white-space: nowrap; padding-right: 14px; }
.rt-mat__lente, .rt-mat__pil { display: block; font-size: 10px; opacity: 0.55; letter-spacing: 0.06em; }
.rt-matrice td { padding: 3px; text-align: center; }
.rt-cella { width: 100%; min-width: 42px; height: 40px; border-radius: 2px; border: 1px solid var(--rt-linea); background: transparent; color: var(--rt-fioco); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.rt-cella--libera { border-style: dashed; }
.rt-cella--libera:hover { border-style: solid; border-color: var(--rt-ink); color: var(--rt-ink); }
.rt-cella--calda { background: color-mix(in srgb, var(--rt-accent) 12%, transparent); border-color: color-mix(in srgb, var(--rt-accent) 30%, transparent); color: var(--rt-accent); cursor: not-allowed; }
.rt-cella--fredda { background: var(--rt-lieve); }

.rt-legenda { display: flex; gap: 16px; flex-wrap: wrap; font-size: 11.5px; color: var(--rt-fioco); }
.rt-dot { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: middle; border: 1px solid var(--rt-linea); }
.rt-dot--libera { border-style: dashed; }
.rt-dot--calda { background: color-mix(in srgb, var(--rt-accent) 25%, transparent); border-color: var(--rt-accent); }
.rt-dot--fredda { background: var(--rt-lieve); }

.rt-slot { margin-bottom: 14px; }
.rt-slot__testa { display: flex; align-items: baseline; gap: 8px; margin-bottom: 5px; }
.rt-slot__sett { font-size: 10px; letter-spacing: 0.08em; color: var(--rt-cream); background: var(--rt-ink); padding: 2px 6px; border-radius: 2px; }
.rt-slot__vuoto { font-size: 12px; color: var(--rt-fioco); padding: 9px 12px; border: 1px dashed var(--rt-linea); border-radius: 3px; }

.rt-vuoto { padding: 26px 16px; text-align: center; border: 1px dashed var(--rt-linea); border-radius: 3px; color: var(--rt-fioco); }
.rt-vuoto p { margin: 0 0 12px; font-size: 13px; line-height: 1.55; max-width: 46ch; margin-inline: auto; }
.rt-check { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--rt-fioco); cursor: pointer; }

@media (prefers-reduced-motion: reduce) { .rt * { transition: none !important; animation: none !important; } }
`;
