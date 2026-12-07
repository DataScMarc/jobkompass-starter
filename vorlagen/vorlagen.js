'use strict';
const fields = {
  name: ['Name', 'Vor- und Nachname', 1], contact: ['Kontakt', 'E-Mail · Telefon oder Ort nach eigener Wahl', 2],
  role: ['Berufsziel oder Berufsbezeichnung', 'Welche Tätigkeit möchtest du ausüben?', 1],
  profile: ['Kurzprofil', 'Zwei bis drei Sätze über deine Erfahrung und dein Ziel.', 3],
  experience: ['Erfahrung und Praxis', 'Zeitraum · Tätigkeit · Betrieb oder Projekt, dann eigener Beitrag und Ergebnis. Auch Praktika, Ehrenamt und Familienarbeit sind möglich.', 6],
  education: ['Ausbildung und Weiterbildung', 'Zeitraum · Qualifikation · Einrichtung. Bei laufender Qualifikation den aktuellen Stand nennen.', 4],
  projects: ['Projekte und Arbeitsproben', 'Welche Aufgabe hast du selbst übernommen? Welches Ergebnis kannst du zeigen?', 3],
  abilities: ['Kenntnisse', 'Fähigkeiten und Werkzeuge mit einem kurzen Praxisbezug.', 4],
  languages: ['Sprachen', 'Sprache und das Niveau, das du selbst vertreten kannst.', 2],
  extra: ['Weitere Erfahrungen', 'Zum Beispiel Ehrenamt, Arbeitsproben oder Führerschein, wenn für die Stelle relevant.', 3],
  receiver: ['Empfänger', 'Organisation und Anschrift oder Ansprechperson.', 3],
  date: ['Ort und Datum', '', 1], subject: ['Betreff', 'Stelle und gegebenenfalls Kennziffer.', 1],
  greeting: ['Anrede', '', 1], body: ['Brieftext', 'Warum diese Aufgabe? Welche eigene Erfahrung passt? Was möchtest du im Gespräch klären?', 8],
  closing: ['Grußformel', '', 1]
};
const cvFields = ['role','profile','experience','education','projects','abilities','languages','extra'];
const letterFields = ['receiver','date','subject','greeting','body','closing'];
const values = Object.fromEntries(Object.keys(fields).map(key => [key, '']));
const select = id => document.getElementById(id);
let dirty = false;
function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function paragraph(parent, value, className) {
  if (value.trim()) parent.append(element('p', value.trim(), className));
}
function renderPaper() {
  const type = select('type').value;
  const paper = select('paper');
  paper.className = 'paper ' + select('design').value + ' ' + type;
  paper.replaceChildren();
  const head = element('header', '', 'document-head');
  if (values.name.trim()) head.append(element('h2', values.name));
  if (type === 'cv') paragraph(head, values.role);
  paragraph(head, values.contact);
  if (head.childElementCount) paper.append(head);
  if (type === 'cv') {
    const grid = element('div', '', 'cv-grid');
    const body = element('div');
    const side = element('div', '', 'cv-side');
    const first = select('order').value;
    const ordered = ['profile',first,...cvFields.slice(2).filter(key => key !== first)];
    for (const key of ordered) {
      if (!values[key].trim()) continue;
      const target = ['abilities','languages','extra'].includes(key) ? side : body;
      target.append(element('h3', fields[key][0]));
      paragraph(target, values[key]);
    }
    if (body.childElementCount || side.childElementCount) {
      grid.append(body, side); paper.append(grid);
    }
  } else {
    for (const key of letterFields) paragraph(paper, values[key], key === 'subject' ? 'letter-subject' : '');
    paragraph(paper, values.name);
  }
  if (!paper.childElementCount) paper.append(element('p', 'Hier erscheint dein Dokument, sobald du ein Feld ausfüllst.', 'empty'));
}
function renderFields() {
  const host = select('fields');
  select('order-field').hidden = select('type').value !== 'cv';
  host.replaceChildren();
  for (const key of ['name','contact', ...(select('type').value === 'cv' ? cvFields : letterFields)]) {
    const [label, hint, rows] = fields[key];
    const input = element(rows === 1 ? 'input' : 'textarea');
    if (rows > 1) input.rows = rows;
    input.id = 'field-' + key;
    input.maxLength = 20000;
    input.placeholder = hint;
    input.value = values[key];
    input.addEventListener('input', () => {
      values[key] = input.value; dirty = true; select('status').textContent = 'Ungesicherte Eingaben'; renderPaper();
    });
    const wrapper = element('label', label);
    wrapper.append(input); host.append(wrapper);
  }
  renderPaper();
}
for (const id of ['type','design','order']) select(id).addEventListener('change', () => { dirty = true; renderFields(); });
select('save').addEventListener('click', () => {
  const draft = {format:'jobkompass-unterlagen', version:1, type:select('type').value, design:select('design').value, order:select('order').value, values};
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], {type:'application/json'}));
  const link = element('a');
  link.href = url; link.download = 'meine-bewerbungsunterlagen.json';
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  dirty = false; select('status').textContent = 'Download gestartet. Bewahre die Datei privat auf.';
});
select('load').addEventListener('change', async event => {
  const file = event.target.files[0]; event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 2000000) throw Error();
    const d = JSON.parse(await file.text());
    if (d?.values && typeof d.values === 'object' && !Object.hasOwn(d.values,'projects')) d.values.projects = '';
    const order = d.order ?? 'experience';
    if (d.format !== 'jobkompass-unterlagen' || d.version !== 1 || !['cv','letter'].includes(d.type)
        || !['klassisch','studio','signal'].includes(d.design) || !['experience','education','projects'].includes(order) || !d.values
        || !Object.keys(fields).every(k => typeof d.values[k] === 'string' && d.values[k].length <= 20000)) throw Error();
    if (dirty && !confirm('Ungesicherte Eingaben durch diesen Entwurf ersetzen?')) return;
    for (const key of Object.keys(fields)) values[key] = d.values[key];
    select('type').value = d.type; select('design').value = d.design; select('order').value = order; dirty = false;
    renderFields(); select('status').textContent = 'Entwurf geladen.';
  } catch { select('status').textContent = 'Dieser Entwurf kann nicht geöffnet werden. Prüfe, ob die Datei aus „Entwurf sichern“ stammt.'; }
});
select('print').addEventListener('click', () => {
  if (select('paper').querySelector('.empty')) { select('status').textContent = 'Fülle vor dem Drucken mindestens ein Feld aus.'; return; }
  window.print();
});
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
renderFields();
