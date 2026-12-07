'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../app/daten.js');
const chance = { firma: 'Übungsfirma', titel: 'Fachkraft', art: 'Stelle' };
const recherche = (zeile = chance, extra = {}) => JSON.stringify({
  format: 'jobkompass-recherche', version: 1, chancen: [zeile], ...extra
});

function geraet() {
  const werte = new Map();
  // Node-Versionen ohne Web Locks verwenden dieselbe Exklusivreihenfolge wie ein Browser.
  let ende = Promise.resolve();
  const sperren = globalThis.navigator?.locks ?? { request(_name,aktion) {
    const schritt = ende.then(aktion);
    ende = schritt.catch(() => {});
    return schritt;
  }};
  const speicher = {
    getItem: key => werte.get(key) ?? null,
    setItem: (key, wert) => werte.set(key, wert)
  };
  return { werte, speicher, tab: () => D.oeffnen({ speicher, sperren, pfad: '/beispiel/app/' }) };
}
async function importiere(tab, text) {
  const plan = tab.vorschau(text);
  await tab.importieren(text, plan);
  return plan;
}

test('ein frischer Bestand ist leer und Kopien verändern den Bestand nicht', async () => {
  assert.equal(typeof D.oeffnen, 'function');
  const g = geraet(), s = g.tab();
  assert.equal(Object.keys(s.lesen()).length, 8);
  assert.ok(Object.values(s.lesen()).every(rows => !rows.length));
  const row = await s.speichern('chancen', chance);
  assert.equal(row.entscheidung, 'Offen');
  assert.equal(row.favorit, false);
  row.titel = 'Kopie';
  s.lesen().chancen.pop();
  assert.equal(g.tab().lesen().chancen[0].titel, 'Fachkraft');
});

test('Wiederholungsimport erhält Entscheidung, Bewerbungsstand, Favorit, Wiedervorlage und Notiz', async () => {
  const s = geraet().tab();
  const text = recherche({...chance, briefing:'Alt', huerden:'Praxis offen'}, {
    unternehmen:[{name:'Übungsfirma', ort:'Ort'}], lauf:{titel:'Erster Lauf', datum:'2028-02-29', notiz:'Quelle geprüft'}
  });
  assert.equal((await importiere(s, text)).neu, 3);
  const pers = {entscheidung:'Angenommen', bewerbungsstand:'In Vorbereitung', favorit:true,
    notiz:'Persönlicher Stand', wiedervorlage:'2028-03-01'};
  const vorher = s.lesen().chancen[0];
  await s.speichern('chancen', {...vorher, ...pers}, vorher);
  const update = text.replace('"Alt"', '"Neu"');
  const plan = await importiere(s, update);
  assert.equal(plan.geaendert, 1);
  assert.equal(plan.unveraendert, 2);
  for (const [k,v] of Object.entries(pers)) assert.equal(s.lesen().chancen[0][k],v);
  const snapshot = s.exportieren();
  assert.equal((await importiere(s, update)).unveraendert, 3);
  assert.equal(s.exportieren(), snapshot);
  await importiere(s, recherche({...chance, briefing:'', huerden:'Weitere Praxis'}));
  assert.equal(s.lesen().chancen[0].briefing,'Neu');
});

test('die Vorschau verwirft den ganzen Stapel bei fachlich ungültigen oder fremden Feldern', async () => {
  const s = geraet().tab();
  await importiere(s, recherche());
  const stand = s.exportieren();
  for (const feld of [
    {favorit:true}, {entscheidung:'Abgelehnt'}, {notiz:'Eigen'}, {quelle:'file:///ordner'}, {quelle:'/stellen'},
    {quelle:'https://name:pass@example.org/'}, {pruefdatum:'2027-02-29'}, {titel:[]},
    {firma:' '}, {art:'Arbeitsstelle'}, {briefing:'x'.repeat(20001)}, {briefing:null},
    JSON.parse('{"__proto__":{}}')
  ]) {
    const text = recherche(chance, {chancen:[{...chance,titel:'Weitere Stelle'}, {...chance,...feld}]});
    assert.throws(() => s.vorschau(text));
  }
  for (const text of ['{}', 'null', '[1]', '{', recherche(chance,{version:2}),
    recherche(chance,{aufgaben:[]}), recherche(chance,{chancen:'x'}),
    recherche(chance,{chancen:[]}), ' '.repeat(8*1024*1024+1)]) {
    assert.throws(() => s.vorschau(text));
  }
  assert.equal(s.exportieren(), stand);
});

test('verschiedene Stellenlinks und Orte bleiben getrennt, doppelte Eingaben werden gemeldet', async () => {
  const s = geraet().tab();
  const zeilen = [
    {...chance,ort:'Ort A',quelle:'https://example.org/a'},
    {...chance,ort:'Ort A',quelle:'https://example.org/b'},
    {...chance,ort:'Ort B',quelle:'https://example.org/a'}
  ];
  assert.equal((await importiere(s, recherche(chance,{chancen:zeilen}))).neu,3);
  assert.equal(s.lesen().chancen.length,3);
  assert.throws(() => s.vorschau(recherche(chance,{chancen:[zeilen[0],zeilen[0]]})));
});

test('gleichzeitige Tabs erhalten getrennte Einträge und erkennen überholte Bearbeitungen', async () => {
  const g = geraet(), a = g.tab(), b = g.tab();
  await Promise.all([a.speichern('aufgaben',{titel:'Erste'}), b.speichern('aufgaben',{titel:'Zweite'})]);
  assert.equal(g.tab().lesen().aufgaben.length,2);
  const vorher = a.aktualisieren().aufgaben[0];
  await a.speichern('aufgaben',{...vorher,notiz:'Neuer Stand'},vorher);
  await assert.rejects(b.speichern('aufgaben',{...vorher,notiz:'Anderer Stand'},vorher), /geändert|erneut/i);
  await assert.rejects(b.entfernen('aufgaben',vorher), /geändert|erneut/i);
  const frisch = b.aktualisieren().aufgaben.find(x => x.id === vorher.id);
  await b.entfernen('aufgaben',frisch);
  assert.equal(g.tab().lesen().aufgaben.length,1);
});

test('Sicherung stellt alle acht Datenbereiche wieder her und lehnt beschädigte Kopien ab', async () => {
  const a = geraet().tab();
  for (const [typ,werte] of Object.entries({
    chancen:chance, unternehmen:{name:'Beispiel'}, aufgaben:{titel:'Quelle prüfen'}, recherchen:{titel:'Erster Lauf',datum:'2027-01-01'},
    interview:{frage:'Welche Region?',antwort:'Region A',bestaetigt:true}, plattformen:{name:'Eigene Plattform',url:'https://example.org/'},
    anfragen:{titel:'Rückmeldung'}, kriterien:{titel:'Wegzeit',wert:'30 Minuten'}
  })) await a.speichern(typ,werte);
  const backup = a.exportieren(), b = geraet().tab();
  await b.speichern('aufgaben',{titel:'Wird ersetzt'});
  const plan = await importiere(b,backup);
  assert.equal(plan.art,'sicherung');
  assert.equal(plan.gesamt,8);
  assert.deepEqual(b.lesen(),a.lesen());
  const defekt = JSON.parse(backup);
  defekt.daten.aufgaben.push(defekt.daten.aufgaben[0]);
  assert.throws(() => b.vorschau(JSON.stringify(defekt)));
  delete defekt.daten.aufgaben;
  assert.throws(() => b.vorschau(JSON.stringify(defekt)));
});

test('Import ist an Text und Ausgangsstand seiner Vorschau gebunden', async () => {
  const g = geraet(), a = g.tab(), b = g.tab(), text = recherche();
  const plan = a.vorschau(text);
  await assert.rejects(a.importieren(recherche({...chance,titel:'Andere Stelle'}),plan));
  await b.speichern('aufgaben',{titel:'In anderem Tab'});
  await assert.rejects(a.importieren(text,plan),/Vorschau/);
  assert.equal(g.tab().lesen().aufgaben.length,1);
  assert.equal(g.tab().lesen().chancen.length,0);
  assert.equal((await importiere(a,text)).neu,1);
});

test('ein Speicherfehler erhält Änderungen für den Export und schützt den letzten gespeicherten Stand', async () => {
  const g = geraet(), a = g.tab();
  await a.speichern('aufgaben',{titel:'Gespeichert'});
  g.speicher.setItem = () => { throw new Error('QuotaExceeded'); };
  await a.speichern('aufgaben',{titel:'Nur im Tab'});
  assert.equal(a.status().fluechtig,true);
  assert.match(a.status().hinweis,/Sicherung/i);
  assert.equal(a.aktualisieren().aufgaben.length,2);
  const b = geraet().tab();
  await importiere(b,a.exportieren());
  assert.equal(b.lesen().aufgaben.length,2);
  assert.equal(g.tab().lesen().aufgaben.length,1);
});

test('beschädigter vorhandener Speicher bleibt beim Weiterarbeiten erhalten', async () => {
  const g = geraet(), a = g.tab();
  await a.speichern('aufgaben',{titel:'Alt'});
  const key = [...g.werte.keys()][0];
  g.werte.set(key,'{"unterbrochen"');
  const b = g.tab();
  assert.equal(b.status().fluechtig,true);
  await b.speichern('aufgaben',{titel:'Rettbar'});
  assert.equal(g.werte.get(key),'{"unterbrochen"');
  assert.equal(JSON.parse(b.exportieren()).daten.aufgaben[0].titel,'Rettbar');
});

test('mitgelieferte Übungsdatei ergibt eine Stelle, einen Betrieb und einen Suchlauf', async () => {
  const json = fs.readFileSync(path.join(__dirname,'../ki/uebungsrecherche.json'),'utf8');
  const s = geraet().tab();
  const vorschau = await importiere(s,json);
  assert.equal(vorschau.neu,3);
  assert.equal(s.lesen().chancen[0].titel,'Mitarbeit im Ersatzteillager');
  assert.equal(s.lesen().unternehmen.length,1);
  assert.equal(s.lesen().recherchen.length,1);
  assert.equal((await importiere(s,json)).unveraendert,3);
});

test('eine beschädigte Sicherung darf einen persönlichen Einzelwert nicht stillschweigend entfernen', async () => {
  const s = geraet().tab();
  await s.speichern('chancen',{...chance,notiz:'Mein Vermerk'});
  const obj = JSON.parse(s.exportieren());
  delete obj.daten.chancen[0].notiz;
  assert.throws(() => s.vorschau(JSON.stringify(obj)),/notiz/i);
});

test('zurückgestellte und abgelehnte Chancen behalten ihre Entscheidung, entfernte werden neu angelegt', async () => {
  const s = geraet().tab(), text = recherche();
  await importiere(s,text);
  for (const entscheidung of ['Zurückgestellt','Abgelehnt']) {
    const vorher = s.lesen().chancen[0];
    await s.speichern('chancen',{...vorher,entscheidung},vorher);
    const plan = await importiere(s,recherche({...chance,briefing:entscheidung + ' im Test'}));
    assert.equal(plan.neu,0);
    assert.equal(s.lesen().chancen[0].entscheidung,entscheidung);
  }
  await s.entfernen('chancen',s.lesen().chancen[0]);
  assert.equal((await importiere(s,text)).neu,1);
  assert.equal(s.lesen().chancen[0].entscheidung,'Offen');
});

test('Bewerbungsfrist ist ein unabhängiges, validiertes Recherchefeld, alte Sicherung bleibt lesbar', async () => {
  const s = geraet().tab();
  await importiere(s,recherche());
  const backupAlt = JSON.parse(s.exportieren());
  delete backupAlt.daten.chancen[0].frist;
  await importiere(s,JSON.stringify(backupAlt));
  assert.equal(s.lesen().chancen[0].frist,'');
  const vorher = s.lesen().chancen[0];
  await s.speichern('chancen',{...vorher,wiedervorlage:'2028-04-04'},vorher);
  const plan = await importiere(s,recherche({...chance,frist:'2028-04-12'}));
  assert.equal(plan.geaendert,1);
  assert.equal(s.lesen().chancen[0].wiedervorlage,'2028-04-04');
  assert.equal(s.lesen().chancen[0].frist,'2028-04-12');
  assert.throws(() => s.vorschau(recherche({...chance,frist:'2028-04-31'})));
  assert.equal((await importiere(s,recherche())).unveraendert,1);
  assert.equal(s.lesen().chancen[0].frist,'2028-04-12');
});

test('gültige gespeicherte internationale Webadressen bleiben nach dem Öffnen lesbar', async () => {
  const geraeteSpeicher = geraet(), s = geraeteSpeicher.tab();
  await s.speichern('unternehmen', {name:'Beispiel', website:'https://example.org/' + 'ö'.repeat(250)});
  const sicherung = s.exportieren();
  await assert.rejects(s.speichern('unternehmen', {name:'Weitere Firma', website:'https://example.org/' + 'ö'.repeat(400)}), /zu lang/);
  assert.equal(geraeteSpeicher.tab().exportieren(), sicherung);
  assert.equal(s.vorschau(sicherung).gesamt, 1);
});

test('bestätigte Interviewaussagen verlieren die Bestätigung bei geänderter Antwort oder Frage', async () => {
  const s = geraet().tab();
  let alt = await s.speichern('interview',{frage:'Wo?',antwort:'Stadt A',bestaetigt:true});
  for (const aenderung of [{antwort:'Stadt B'},{frage:'Wann?'}]) {
    const neu = await s.speichern('interview',{...alt,...aenderung},alt);
    assert.equal(neu.bestaetigt,false);
    alt = await s.speichern('interview',{...neu,bestaetigt:true},neu);
    assert.equal(alt.bestaetigt,true);
  }
  const roh = await s.speichern('interview',{...alt,antwort:''},alt);
  assert.equal(roh.bestaetigt,false);
  await assert.rejects(s.speichern('interview',{...roh,bestaetigt:true},roh),/Antwort/);
  await assert.rejects(s.speichern('interview',{frage:'Wann?',bestaetigt:true}),/Antwort/);
  const vorRestore = s.exportieren();
  const fehlerhafteSicherung = JSON.parse(vorRestore);
  fehlerhafteSicherung.daten.interview[0].bestaetigt = true;
  assert.throws(() => s.vorschau(JSON.stringify(fehlerhafteSicherung)), /Antwort/);
  assert.equal(s.exportieren(), vorRestore);
});
