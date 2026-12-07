/* Datenmodell der lokalen Jobkompass-App. Es führt keine Netzwerkanfragen aus. */
(function () {
  'use strict';

  const VERSION = 1;
  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_EINTRAEGE = 5000;
  const RECHERCHE = 'jobkompass-recherche';
  const SICHERUNG = 'jobkompass-sicherung';

  const feld = (key, label, type = 'text', required = false) => ({key, label, type, required});
  const auswahl = (key, label, options) => ({key, label, type: 'select', options});
  const notiz = feld('notiz', 'Eigene Notiz', 'textarea');
  const pruefdatum = feld('pruefdatum', 'Geprüft am', 'date');
  const titel = feld('titel', 'Titel', 'text', true);
  const name = feld('name', 'Name', 'text', true);
  const ort = feld('ort', 'Ort');
  const schema = {
    chancen: {label:'Chancen', singular:'Chance', felder:[
      feld('firma','Unternehmen','text',true), titel, auswahl('art','Art',['Stelle','Initiative']),
      ort, feld('bereich','Bereich'), feld('quelle','Quelle','url'), pruefdatum, feld('frist','Bewerbungsfrist','date'),
      feld('briefing','Briefing','textarea'), feld('huerden','Hürden und offene Fragen','textarea'), notiz,
      auswahl('entscheidung','Entscheidung',['Offen','Angenommen','Zurückgestellt','Abgelehnt']),
      feld('favorit','Favorit','checkbox'), feld('wiedervorlage','Wiedervorlage','date'),
      auswahl('bewerbungsstand','Bewerbungsstand',['Offen','In Vorbereitung','Versendet','Gespräch','Angebot','Abgeschlossen'])
    ]},
    unternehmen: {label:'Unternehmen', singular:'Unternehmen', felder:[
      name, ort, feld('website','Website','url'), feld('karriere','Karriereseite','url'),
      feld('profil','Unternehmensprofil','textarea'), pruefdatum, notiz
    ]},
    aufgaben: {label:'Aufgaben', singular:'Aufgabe', felder:[
      titel, feld('faellig','Fällig am','date'), auswahl('status','Status',['Offen','In Arbeit','Erledigt']), notiz
    ]},
    recherchen: {label:'Suchläufe', singular:'Suchlauf', felder:[
      titel, feld('datum','Suchdatum','date',true), feld('notiz','Ergebnis und offene Fragen','textarea')
    ]},
    interview: {label:'Interview', singular:'Interviewfrage', felder:[
      feld('frage','Frage','text',true), feld('antwort','Antwort','textarea'), feld('bestaetigt','Antwort bestätigt','checkbox')
    ]},
    plattformen: {label:'Plattformprofile', singular:'Plattformprofil', felder:[
      name, feld('url','Profiladresse','url'), feld('profiltext','Profiltext','textarea'),
      auswahl('status','Status',['Entwurf','Veröffentlicht']), notiz
    ]},
    anfragen: {label:'Anfragen', singular:'Anfrage', felder:[
      titel, feld('absender','Absender'), feld('datum','Eingang am','date'),
      auswahl('status','Status',['Offen','Beantwortet','Abgeschlossen']), notiz
    ]},
    kriterien: {label:'Suchkriterien', singular:'Suchkriterium', felder:[
      titel, feld('wert','Wert oder Beschreibung','textarea'),
      auswahl('prioritaet','Gewichtung',['Wunsch','Muss','Ausschluss'])
    ]}
  };
  const typen = Object.keys(schema);
  const rechercheFelder = {
    chancen:['firma','titel','art','ort','bereich','quelle','pruefdatum','frist','briefing','huerden'],
    unternehmen:['name','ort','website','karriere','profil','pruefdatum'],
    recherchen:['titel','datum','notiz']
  };
  const leer = () => Object.fromEntries(typen.map(typ => [typ, []]));
  const kopie = wert => JSON.parse(JSON.stringify(wert));
  const hat = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  function fehler(meldung) { throw new Error(meldung); }
  function schluessel(obj, erlaubt, pfad) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fehler(pfad + ' muss ein Objekt sein.');
    for (const key of Object.keys(obj)) {
      if (!erlaubt.includes(key)) fehler(pfad + ' enthält ein unbekanntes oder geschütztes Feld: ' + key.slice(0,100));
    }
  }
  function groessePruefen(text) {
    if (typeof text !== 'string') fehler('Bitte JSON als Text einfügen oder als Datei öffnen.');
    if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) {
      fehler('Die Daten überschreiten die Grenze von 8 MiB.');
    }
  }
  function jsonLesen(text) {
    groessePruefen(text);
    try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { fehler('Der Text ist kein gültiges JSON. Bitte die vollständige Datei ohne Chat-Markierungen verwenden.'); }
  }
  function wertPruefen(f, wert, pfad) {
    if (f.type === 'checkbox') {
      if (typeof wert !== 'boolean') fehler(pfad + ' muss true oder false sein.');
      return wert;
    }
    if (typeof wert !== 'string') fehler(pfad + ' muss Text sein.');
    const grenze = f.type === 'textarea' ? 20000 : f.type === 'url' ? 2048 : 500;
    if (wert.length > grenze) fehler(pfad + ' ist zu lang (höchstens ' + grenze + ' Zeichen).');
    wert = wert.trim();
    if (!wert && f.required) fehler(pfad + ' darf nicht leer sein.');
    if (f.type === 'select' && !f.options.includes(wert)) fehler(pfad + ' erlaubt ' + f.options.join(', ') + '.');
    if (f.type !== 'textarea' && /[\x00-\x1f\x7f]/.test(wert)) fehler(pfad + ' enthält ein Steuerzeichen.');
    if (f.type === 'date' && wert) {
      const zeit = Date.parse(wert + 'T00:00:00Z');
      if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(wert) || Number.isNaN(zeit) ||
          new Date(zeit).toISOString().slice(0,10) !== wert) fehler(pfad + ' braucht ein gültiges Datum im Format JJJJ-MM-TT.');
    }
    if (f.type === 'url' && wert) {
      let ziel;
      try { ziel = new URL(wert); } catch { /* Einheitliche Meldung für ungültige Adressen. */ }
      if (!/^https?:\/\//i.test(wert) || /[\s\\]/.test(wert) || !ziel || !ziel.hostname || ziel.username || ziel.password) {
        fehler(pfad + ' braucht eine vollständige HTTP(S)-Adresse ohne Zugangsdaten.');
      }
      if (ziel.href.length > grenze) fehler(pfad + ' ist als vollständige Webadresse zu lang (höchstens ' + grenze + ' Zeichen).');
      return ziel.href;
    }
    return wert;
  }
  function datensatz(typ, eingabe, modus, pfad) {
    if (!typen.includes(typ)) fehler('Unbekannter Datenbereich.');
    const felder = schema[typ].felder;
    const ausRecherche = modus === 'recherche';
    const mitId = modus === 'bestand';
    let erlaubt = ausRecherche ? rechercheFelder[typ] : felder.map(f => f.key);
    if (mitId) erlaubt = ['id', ...erlaubt];
    schluessel(eingabe, erlaubt, pfad);
    const result = {};
    if (mitId) {
      if (typeof eingabe.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(eingabe.id)) fehler(pfad + ' hat keine gültige ID.');
      result.id = eingabe.id;
    }
    for (const f of felder) {
      if (hat(eingabe, f.key)) result[f.key] = wertPruefen(f, eingabe[f.key], pfad + '.' + f.key);
      // Frühe Sicherungen der Version 1 enthielten noch keine Bewerbungsfrist.
      else if (mitId && typ === 'chancen' && f.key === 'frist') result.frist = '';
      else if (mitId || f.required || (ausRecherche && f.key === 'art')) fehler(pfad + '.' + f.key + ' fehlt.');
      else if (!ausRecherche) result[f.key] = f.options ? f.options[0] : f.type === 'checkbox' ? false : '';
    }
    return result;
  }
  function pruefeBestaetigung(typ, row) {
    if (typ === 'interview' && row.bestaetigt && !row.antwort) {
      fehler('Bitte zuerst eine Antwort eingeben und sie anschließend bestätigen.');
    }
  }
  function sicherungLesen(obj) {
    schluessel(obj, ['format','version','daten'], 'Sicherung');
    if (obj.format !== SICHERUNG || obj.version !== VERSION) fehler('Unbekanntes Sicherungsformat oder unbekannte Version.');
    schluessel(obj.daten, typen, 'daten');
    const daten = leer();
    let anzahl = 0;
    for (const typ of typen) {
      const zeilen = obj.daten[typ];
      if (!Array.isArray(zeilen)) fehler('In der Sicherung fehlt die Liste ' + typ + '.');
      anzahl += zeilen.length;
      if (anzahl > MAX_EINTRAEGE) fehler('Der Bestand darf höchstens 5.000 Einträge enthalten.');
      const ids = new Set();
      daten[typ] = zeilen.map((row, i) => {
        const geprueft = datensatz(typ, row, 'bestand', typ + '[' + i + ']');
        pruefeBestaetigung(typ, geprueft);
        if (ids.has(geprueft.id)) fehler('Doppelte ID im Bereich ' + typ + '.');
        ids.add(geprueft.id);
        return geprueft;
      });
    }
    return daten;
  }
  function sichern(daten) {
    if (typen.reduce((summe,typ) => summe + daten[typ].length,0) > MAX_EINTRAEGE) {
      fehler('Der Bestand darf höchstens 5.000 Einträge enthalten.');
    }
    const text = JSON.stringify({format:SICHERUNG, version:VERSION, daten});
    groessePruefen(text);
    return text;
  }
  function zeilenLesen(obj) {
    schluessel(obj, ['format','version','chancen','unternehmen','lauf'], 'Recherche');
    if (obj.format !== RECHERCHE || obj.version !== VERSION) fehler('Unbekanntes Rechercheformat oder unbekannte Version.');
    const zeilen = [];
    for (const typ of ['chancen','unternehmen']) {
      if (!hat(obj,typ)) continue;
      if (!Array.isArray(obj[typ])) fehler(typ + ' muss eine Liste sein.');
      if (obj[typ].length + zeilen.length > 1000) fehler('Eine Recherchedatei darf höchstens 1.000 Chancen und Unternehmen enthalten.');
      obj[typ].forEach((row,i) => zeilen.push([typ,datensatz(typ,row,'recherche',typ + '[' + i + ']')]));
    }
    if (!zeilen.length) fehler('Bitte mindestens eine Chance oder ein Unternehmen angeben.');
    if (hat(obj,'lauf')) zeilen.push(['recherchen',datensatz('recherchen',obj.lauf,'recherche','lauf')]);
    return zeilen;
  }
  const norm = text => (text || '').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de');
  function identitaet(typ, row) {
    if (typ === 'chancen') return JSON.stringify([norm(row.firma),norm(row.titel),row.art,norm(row.ort),row.quelle || '']);
    if (typ === 'unternehmen') return JSON.stringify([norm(row.name),norm(row.ort)]);
    return JSON.stringify([norm(row.titel),row.datum]);
  }
  function bezeichnung(row) {
    if (row.firma) return row.titel + ' · ' + row.firma;
    return row.titel || row.name || row.frage;
  }
  function neueId() {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
  }
  function importPlan(obj, bestand) {
    const bericht = {art:'recherche', neu:0, geaendert:0, unveraendert:0, gesamt:0, details:[]};
    if (obj?.format === SICHERUNG) {
      const daten = sicherungLesen(obj);
      bericht.art = 'sicherung';
      for (const typ of typen) for (const row of daten[typ]) {
        bericht.details.push({typ, titel:bezeichnung(row), status:'Wiederherstellen'});
      }
      bericht.gesamt = bericht.details.length;
      return {bericht, daten};
    }
    const zeilen = zeilenLesen(obj);
    const daten = kopie(bestand);
    const index = new Map(), gesehen = new Set();
    for (const typ of Object.keys(rechercheFelder)) for (const row of daten[typ]) {
      const key = typ + identitaet(typ,row);
      // Manuell erfasste, gleichnamige Einträge dürfen nicht versehentlich zusammenfallen.
      index.set(key,index.has(key) ? null : row);
    }
    for (const [typ, row] of zeilen) {
      const key = typ + identitaet(typ,row);
      const titel = bezeichnung(row);
      if (gesehen.has(key)) fehler('Die Recherche enthält den Eintrag mehrfach: ' + titel);
      gesehen.add(key);
      let status = 'Neu';
      if (!index.has(key)) {
        daten[typ].push({id:neueId(), ...datensatz(typ,row,'neu',typ)});
        bericht.neu++;
      } else {
        const alt = index.get(key);
        if (!alt) fehler('Mehrere vorhandene Einträge passen zu „' + titel + '“. Bitte vor dem Import manuell unterscheiden.');
        let geaendert = false;
        // Ein Suchlauf ist ein Protokolleintrag. Nachträgliche persönliche Notizen bleiben erhalten.
        if (typ !== 'recherchen') for (const [feld, wert] of Object.entries(row)) {
          if (wert !== '' && alt[feld] !== wert) {
            alt[feld] = wert;
            geaendert = true;
          }
        }
        status = geaendert ? 'Geändert' : 'Unverändert';
        if (geaendert) bericht.geaendert++;
        else bericht.unveraendert++;
      }
      bericht.details.push({typ,titel,status});
    }
    bericht.gesamt = zeilen.length;
    return {bericht,daten};
  }
  function oeffnen(optionen = {}) {
    const pfad = optionen.pfad ?? (globalThis.location ? new URL('.', globalThis.location.href).pathname : '/');
    const key = 'jobkompass-starter:' + pfad;
    let speicher, sperren, hinweis = '', bestand = leer(), stand = sichern(bestand);
    const vorschauen = new WeakMap();
    function fluechtig(grund) {
      hinweis = grund + ' Änderungen bleiben in diesem Tab. Vor dem Schließen bitte eine Sicherung herunterladen.';
    }
    function aktualisieren() {
      if (hinweis) return;
      let text;
      try { text = speicher.getItem(key); }
      catch { fluechtig('Der Browser verweigert den Speicherzugriff.'); return; }
      if (text === stand) return;
      try {
        bestand = text === null ? leer() : sicherungLesen(jsonLesen(text));
        stand = sichern(bestand);
      } catch {
        fluechtig('Der gespeicherte Bestand ist unlesbar oder hat eine andere Version. Die gespeicherten Daten bleiben erhalten.');
      }
    }
    try {
      speicher = hat(optionen,'speicher') ? optionen.speicher : globalThis.localStorage;
      sperren = hat(optionen,'sperren') ? optionen.sperren : globalThis.navigator?.locks;
      aktualisieren();
      if (!hinweis && !sperren?.request) fluechtig('Für diesen Browser fehlt die sichere Abstimmung zwischen Tabs.');
    } catch { fluechtig('Der Browser stellt keinen zugänglichen lokalen Speicher bereit.'); }

    async function aendern(aktion) {
      function anwenden() {
        aktualisieren();
        const entwurf = kopie(bestand);
        const ergebnis = aktion(entwurf);
        const text = sichern(entwurf);
        if (stand !== text) {
          if (!hinweis) {
            try { speicher.setItem(key,text); }
            catch { fluechtig('Der Browser konnte die Änderung nicht dauerhaft speichern.'); }
          }
          bestand = entwurf;
          stand = text;
        }
        return ergebnis;
      }
      if (hinweis) return anwenden();
      let ergebnis, fachfehler;
      try {
        await sperren.request(key, () => {
          // Auch nach einem fachlichen Konflikt wird die Sperre regulär freigegeben.
          try { ergebnis = anwenden(); } catch (e) { fachfehler = e; }
        });
      } catch {
        fluechtig('Der Browser kann gleichzeitige Schreibzugriffe nicht absichern.');
        return anwenden();
      }
      if (fachfehler) throw fachfehler;
      return ergebnis;
    }
    function position(daten,typ,vorher) {
      if (!typen.includes(typ) || !vorher?.id) fehler('Zum Bearbeiten bitte den Eintrag erneut öffnen.');
      const i = daten[typ].findIndex(x => x.id === vorher.id);
      if (i < 0 || schema[typ].felder.some(f => daten[typ][i][f.key] !== vorher[f.key])) {
        fehler('Der Eintrag wurde inzwischen geändert oder entfernt. Bitte den aktuellen Stand erneut öffnen.');
      }
      return i;
    }
    return {
      lesen: () => kopie(bestand),
      aktualisieren: () => { aktualisieren(); return kopie(bestand); },
      status: () => ({fluechtig:!!hinweis, hinweis}),
      exportieren: () => { aktualisieren(); return stand; },
      speichern(typ, werte, vorher = null) {
        return aendern(daten => {
          if (!typen.includes(typ)) fehler('Unbekannter Datenbereich.');
          const i = vorher || hat(werte,'id') ? position(daten,typ,vorher) : -1;
          const alt = daten[typ][i];
          if (alt && werte.id !== alt.id) fehler('Der bearbeitete Eintrag passt nicht zum Formular.');
          const row = alt ? datensatz(typ,{...alt,...werte},'bestand',typ)
                          : {id:neueId(), ...datensatz(typ,werte,'neu',typ)};
          if (typ === 'interview') {
            if (alt?.bestaetigt && (row.frage !== alt.frage || row.antwort !== alt.antwort)) row.bestaetigt = false;
          }
          pruefeBestaetigung(typ, row);
          if (alt) daten[typ][i] = row;
          else daten[typ].push(row);
          return kopie(row);
        });
      },
      entfernen(typ,vorher) {
        return aendern(daten => { const i = position(daten,typ,vorher); daten[typ].splice(i,1); });
      },
      vorschau(text) {
        aktualisieren();
        const plan = importPlan(jsonLesen(text),bestand);
        sichern(plan.daten); // Eine zu große Zusammenführung bereits vor der Freigabe melden.
        vorschauen.set(plan.bericht,{text,stand,daten:plan.daten});
        return plan.bericht;
      },
      importieren(text,vorschau) {
        return aendern(daten => {
          const geprueft = vorschauen.get(vorschau);
          if (!geprueft || geprueft.text !== text || geprueft.stand !== stand) {
            fehler('Text oder Datenbestand hat sich geändert. Bitte eine neue Vorschau erstellen.');
          }
          for (const typ of typen) daten[typ] = geprueft.daten[typ];
          vorschauen.delete(vorschau);
        });
      }
    };
  }
  const api = {schema, oeffnen};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KompassDaten = api;
})();
