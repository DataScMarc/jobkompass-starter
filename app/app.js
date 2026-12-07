/* Die Oberfläche arbeitet ausschließlich mit der lokalen Datenschnittstelle. */
(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const content = $("#content");
  const modal = $("#editor");
  const addButton = $("#add-record");
  const library = window.KompassDaten;
  const views = {
    overview: "Übersicht", opportunities: "Chancen", companies: "Unternehmen",
    research: "Recherche", map: "Standorte", tasks: "Aufgaben",
    network: "Netzwerk", profile: "Profil", history: "Verlauf"
  };
  const addLabels = {
    chancen: "Chance hinzufügen", unternehmen: "Unternehmen hinzufügen", aufgaben: "Aufgabe hinzufügen",
    recherchen: "Suchlauf festhalten", interview: "Antwort hinzufügen", plattformen: "Plattform hinzufügen",
    anfragen: "Anfrage hinzufügen", kriterien: "Kriterium hinzufügen"
  };
  const primaryKeys = {
    chancen: "titel", unternehmen: "name", aufgaben: "titel", recherchen: "titel", interview: "frage",
    plattformen: "name", anfragen: "titel", kriterien: "titel"
  };
  const fieldLabels = {bestaetigt: "Antwort bestätigt"};
  const captions = {
    chancen: "Halte eine ausgeschriebene Stelle oder eine Idee für eine Initiativbewerbung fest.",
    unternehmen: "Merke dir Arbeitgeber, die zu dir passen könnten. Eine offene Stelle brauchst du dafür nicht.",
    aufgaben: "Plane einen konkreten nächsten Schritt. Mit einem Datum erscheint er auch in der Übersicht.",
    recherchen: "Halte fest, wo du gesucht hast, was du gefunden hast und wann du dort wieder nachsehen möchtest.",
    interview: "Schreibe Antworten auf Fragen zu deinem Werdegang und deinen Wünschen auf. Du entscheidest, welche Angaben bestätigt sind.",
    plattformen: "Entwirf deine Kurzvorstellung für ein Karriereportal oder berufliches Netzwerk.",
    anfragen: "Behalte eingehende Kontaktanfragen und deine nächsten Schritte im Blick.",
    kriterien: "Sammle, was eine Stelle erfüllen soll. Unterscheide Wünsche, Muss-Kriterien und Ausschlüsse."
  };
  const shortFields = {
    unternehmen: ["ort", "profil"], aufgaben: ["status", "faellig", "notiz"],
    recherchen: ["datum", "notiz"], interview: ["antwort", "bestaetigt"],
    plattformen: ["status", "profiltext"], anfragen: ["absender", "datum", "status"], kriterien: ["prioritaet", "wert"]
  };
  const sections = {profile: ["interview", "kriterien"], network: ["plattformen", "anfragen"]};
  const subNames = {interview: "Interview", kriterien: "Suchkriterien", plattformen: "Plattformen", anfragen: "Anfragen"};
  const subview = {profile: "interview", network: "plattformen"};
  const queries = Object.create(null);
  let store;
  let records;
  let view = "overview";
  let toastTimer;
  let returnFocus;
  let dirty = false;

  function el(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined && value !== null) node.textContent = String(value);
    if (className) node.className = className;
    return node;
  }
  function button(label, fn, className) {
    const node = el("button", label, className);
    node.type = "button";
    node.addEventListener("click", fn);
    return node;
  }
  function svg(path) {
    const ns = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(ns, "svg");
    icon.setAttribute("class", "icon");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const drawing = document.createElementNS(ns, "path");
    drawing.setAttribute("d", path);
    icon.append(drawing);
    return icon;
  }
  function labelFor(field) { return fieldLabels[field.key] || field.label; }
  function titleOf(type, record) { return record[primaryKeys[type]]; }
  function collection() {
    return {overview: "chancen", opportunities: "chancen", companies: "unternehmen", research: "recherchen",
      tasks: "aufgaben", network: subview.network, profile: subview.profile}[view];
  }
  function externalLink(value, label) {
    try {
      const url = new URL(value);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return el("span", value);
      const result = el("a", label || url.hostname);
      result.href = url.href;
      result.target = "_blank";
      result.rel = "noopener noreferrer";
      return result;
    } catch { return el("span", value); }
  }
  function localDate(daysFromToday = 0) {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    return [String(d.getFullYear()).padStart(4, "0"), String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0")].join("-");
  }
  function displayDate(value) {
    return value ? value.split("-").reverse().join(".") : "";
  }
  function toast(message) {
    const node = $("#toast");
    window.clearTimeout(toastTimer);
    node.textContent = message;
    node.hidden = false;
    toastTimer = window.setTimeout(() => { node.hidden = true; }, 3900);
  }
  function saved(message) {
    toast(store.status().fluechtig ? "Nur in diesem Tab übernommen. Lade jetzt eine Sicherung herunter." : message);
  }
  function errorText(error) {
    return error instanceof Error ? error.message : "Die Änderung konnte nicht gespeichert werden.";
  }
  function refreshStatus() {
    const status = store.status();
    const connection = $("#connection");
    connection.replaceChildren();
    $("#storage-label").textContent = status.fluechtig ? "Speicher eingeschränkt" : "Auf diesem Gerät";
    $(".sidebar-foot p").textContent = status.fluechtig ? "Sicherung empfohlen" : "Daten im Browser gespeichert";
    if (status.hinweis || status.fluechtig) {
      connection.append(el("span", status.hinweis || "Deine Änderungen sind nur in diesem Fenster verfügbar."),
        button("Sicherung herunterladen", downloadBackup, "text-btn"));
    }
  }
  function addAction(type) { return button(addLabels[type], () => editRecord(type), "primary"); }
  function linkToView(label, name, klass = "text-btn") {
    return button(label, () => navigate(name), klass);
  }
  function navigate(name) {
    if (!Object.hasOwn(views, name)) return;
    if (location.hash === "#" + name) { render(); focusContent(); }
    else location.hash = name;
  }
  function focusContent() {
    content.focus({preventScroll: true});
    window.scrollTo({top: 0});
  }
  function loadView(focus = false) {
    const key = location.hash.slice(1);
    view = Object.hasOwn(views, key) ? key : "overview";
    render();
    if (focus) focusContent();
  }
  function headingRow(title, action) {
    const row = el("div", null, "section-head");
    row.append(el("h2", title));
    if (action) row.append(action);
    return row;
  }
  function chanceDates(item) {
    const active = item.entscheidung !== "Abgelehnt" && item.bewerbungsstand !== "Abgeschlossen";
    return [
      {label: "Bewerbungsfrist", date: item.frist, active: active && ["Offen", "In Vorbereitung"].includes(item.bewerbungsstand)},
      {label: "Wiedervorlage", date: item.wiedervorlage, active}
    ].filter(entry => entry.date);
  }
  function dueItems() {
    const tasks = records.aufgaben.filter(x => x.faellig && x.status !== "Erledigt")
      .map(x => ({type: "aufgaben", item: x, date: x.faellig, label: "Aufgabe"}));
    const chances = records.chancen.flatMap(item => chanceDates(item).filter(entry => entry.active)
      .map(entry => ({type: "chancen", item, ...entry})));
    return [...tasks, ...chances].sort((a, b) => a.date.localeCompare(b.date));
  }
  function rowItem(type, item, subtitle, trailing) {
    const line = el("li", null, "record-row");
    const body = el("div");
    body.append(button(titleOf(type, item), () => openRecord(type, item), "record-link"));
    if (subtitle) body.append(el("small", subtitle));
    line.append(body);
    if (trailing) line.append(trailing);
    return line;
  }
  function overview() {
    const hasData = Object.keys(primaryKeys).some(key => records[key].length);
    const deadlines = dueItems();
    const hero = el("section", null, "hero home-hero");
    const heroText = el("div");
    if (!hasData) {
      heroText.append(el("h2", "Was suchst du als Nächstes?"), el("p", "Starte mit einer Frage zu deinem Wunschjob. Hast du schon eine Stelle gefunden, kannst du sie direkt als Chance festhalten."));
      const actions = el("div", null, "actions");
      actions.append(button("Erste Frage beantworten", () => editRecord("interview", null,
        {frage: "Was möchte ich in meinem nächsten Job tun?"}), "primary"));
      heroText.append(actions);
    } else {
      const first = deadlines.find(entry => entry.date >= localDate()) || deadlines.at(-1);
      heroText.append(el("h2", first ? titleOf(first.type, first.item) : "Wie geht deine Suche weiter?"),
        el("p", first ? first.label + " am " + displayDate(first.date) : "Plane deinen nächsten Schritt oder prüfe eine gespeicherte Chance."));
      const actions = el("div", null, "actions");
      actions.append(first ? button("Eintrag öffnen", () => openRecord(first.type, first.item), "primary") :
        button("Aufgabe hinzufügen", () => editRecord("aufgaben"), "primary"));
      heroText.append(actions);
    }
    hero.append(heroText);
    content.append(hero);
    const stats = el("div", null, "stats");
    for (const [label, count, target] of [
      ["Chancen", records.chancen.length, "opportunities"], ["Unternehmen", records.unternehmen.length, "companies"],
      ["Offene Aufgaben", records.aufgaben.filter(x => x.status !== "Erledigt").length, "tasks"],
      ["Angenommene Chancen", records.chancen.filter(x => x.entscheidung === "Angenommen").length, "opportunities"]
    ]) {
      const stat = button("", () => {
        if (target === "opportunities") queries.chancen = {suche: "", entscheidung: label === "Angenommene Chancen" ? "Angenommen" : ""};
        if (target === "tasks") queries.aufgaben = {suche: "", status: "offen-gesamt"};
        navigate(target);
      }, "stat stat-button");
      stat.append(el("strong", count), el("span", label));
      stats.append(stat);
    }
    content.append(stats);
    const columns = el("div", null, "columns home-columns");
    const left = el("section", null, "panel");
    const right = el("section", null, "panel");
    if (!hasData) {
      left.append(headingRow("Deine ersten Schritte"));
      for (const [index, title, caption, fn] of [
        [1, "Suchkriterium festlegen", "Was muss eine Stelle mitbringen? Was wäre ein Plus?", () => editRecord("kriterien")],
        [2, "Chance festhalten", "Speichere eine Stelle mit Quelle oder eine Idee für eine Initiativbewerbung.", () => editRecord("chancen")],
        [3, "Nächste Aufgabe planen", "Lege fest, wann du recherchierst oder deine Bewerbung vorbereitest.", () => editRecord("aufgaben")]
      ]) {
        const row = el("div", null, "step");
        const text = el("div");
        text.append(button(title, fn, "record-link"), el("small", caption));
        row.append(el("b", index), text); left.append(row);
      }
      right.append(headingRow("Hier bleiben deine Einträge"), el("p", "Dein Jobkompass speichert die Einträge in diesem Browser. Lade eine Sicherung herunter, bevor du den Browser wechselst oder seine Daten löschst."),
        button("Sicherung und Gerätewechsel", openHelp, "text-btn"));
    } else {
      left.append(headingRow("Anstehende Termine"));
      if (deadlines.length) {
        const today = localDate();
        const groups = [
          ["Heute und demnächst", deadlines.filter(entry => entry.date >= today)],
          ["Frühere Termine", deadlines.filter(entry => entry.date < today).reverse()]
        ];
        for (const [heading, entries] of groups) {
          if (!entries.length) continue;
          const section = el("div", null, "deadline-group");
          section.append(el("h3", heading));
          const list = el("ul", null, "record-list");
          function appendEntry(entry) {
            const date = el("span", displayDate(entry.date), "date-label");
            if (entry.date < today) date.append(el("small", entry.label === "Bewerbungsfrist" ? "Abgelaufen" : "Überfällig"));
            if (entry.date === today) date.append(el("small", "Heute"));
            list.append(rowItem(entry.type, entry.item, entry.label, date));
          }
          entries.slice(0, 4).forEach(appendEntry);
          section.append(list);
          if (entries.length > 4) {
            const more = button("Alle " + entries.length + " Termine anzeigen", () => {
              entries.slice(4).forEach(appendEntry); more.remove();
            }, "text-btn");
            section.append(more);
          }
          left.append(section);
        }
      } else left.append(el("p", "Du hast derzeit keine offenen Aufgaben, Bewerbungsfristen oder Wiedervorlagen mit Datum."));
      right.append(headingRow("Favoriten", linkToView("Alle Chancen", "opportunities")));
      const stars = records.chancen.filter(x => x.favorit);
      if (stars.length) {
        const list = el("ul", null, "record-list");
        stars.slice(0, 5).forEach(x => list.append(rowItem("chancen", x, x.firma)));
        right.append(list);
      } else right.append(el("p", "Markiere eine Chance mit dem Stern, um sie hier wiederzufinden."));
    }
    columns.append(left, right); content.append(columns);
  }

  function makeInput(field, value) {
    let node;
    if (field.type === "select") {
      node = el("select");
      for (const option of field.options) node.add(new Option(option, option));
      node.value = value || field.options[0];
    } else if (field.type === "textarea") {
      node = el("textarea");
      node.value = value || "";
    } else {
      node = el("input");
      node.type = field.type;
      if (field.type === "checkbox") node.checked = value === true;
      else node.value = value || "";
    }
    node.name = field.key;
    node.id = "field-" + field.key;
    node.required = !!field.required;
    return node;
  }
  function buildFilter(type, resultArea) {
    const filter = el("div", null, "filters opportunity-filters");
    const query = queries[type];
    const rerun = () => { query.limit = 40; displayResults(type, resultArea); };
    const searchLabel = el("label", "Suchen", "filter-search");
    const search = el("input");
    search.type = "search";
    search.placeholder = type === "chancen" ? "Titel, Unternehmen, Ort …" : "Suchbegriff eingeben";
    search.id = "record-search"; search.value = query.suche || "";
    search.addEventListener("input", () => { query.suche = search.value; rerun(); });
    searchLabel.append(search); filter.append(searchLabel);
    const pick = (key, label, options) => {
      const wrapper = el("label", label);
      const select = el("select");
      select.id = "filter-" + key;
      for (const [value, name] of options) select.add(new Option(name, value));
      select.value = query[key] || "";
      select.addEventListener("change", () => { query[key] = select.value; rerun(); });
      wrapper.append(select); filter.append(wrapper);
    };
    const selectKeys = type === "chancen" ? ["art", "entscheidung", "bewerbungsstand"] :
      ({aufgaben: ["status"], anfragen: ["status"], plattformen: ["status"], kriterien: ["prioritaet"]}[type] || []);
    for (const key of selectKeys) {
      const field = library.schema[type].felder.find(f => f.key === key);
      const options = [["", "Alle"], ...field.options.map(x => [x, x])];
      if (type === "aufgaben") options.splice(1, 0, ["offen-gesamt", "Alle offenen Aufgaben"]);
      pick(key, labelFor(field), options);
    }
    if (type === "chancen" || type === "aufgaben") {
      const options = [["", "Alle Termine"], ["faellig", "Heute oder überfällig"], ["geplant", "Mit Datum"]];
      if (type === "chancen") options.push(["frist-bald", "Bewerbungsfrist in den nächsten 7 Tagen"], ["frist-abgelaufen", "Bewerbungsfrist abgelaufen"]);
      pick("termin", "Fälligkeit", options);
    }
    if (type === "chancen" || type === "interview") {
      const key = type === "chancen" ? "favorit" : "bestaetigt";
      const wrapper = el("label", null, "favorite-filter");
      const check = el("input");
      check.type = "checkbox"; check.checked = !!query[key]; check.id = "filter-" + key;
      check.addEventListener("change", () => { query[key] = check.checked; rerun(); });
      wrapper.append(check, el("span", type === "chancen" ? "Nur Favoriten" : "Nur bestätigte Antworten")); filter.append(wrapper);
    }
    return filter;
  }
  function matches(type, item, query) {
    const search = (query.suche || "").trim().toLocaleLowerCase("de");
    if (search && !library.schema[type].felder.some(field =>
      typeof item[field.key] === "string" && item[field.key].toLocaleLowerCase("de").includes(search))) return false;
    for (const key of ["entscheidung", "art", "bewerbungsstand", "status", "prioritaet", "favorit", "bestaetigt"]) {
      if (query[key] === "offen-gesamt" && key === "status") { if (item.status === "Erledigt") return false; }
      else if (query[key] && item[key] !== query[key]) return false;
    }
    if (!query.termin) return true;
    const dates = type === "chancen" ? chanceDates(item) :
      (item.faellig ? [{date: item.faellig, active: item.status !== "Erledigt"}] : []);
    if (query.termin === "geplant") return dates.length > 0;
    const today = localDate();
    if (query.termin === "faellig") return dates.some(x => x.active && x.date <= today);
    const deadline = dates.find(x => x.label === "Bewerbungsfrist" && x.active);
    if (!deadline) return false;
    return query.termin === "frist-abgelaufen" ? deadline.date < today :
      deadline.date >= today && deadline.date <= localDate(7);
  }
  function opportunityCard(item) {
    const card = el("article", null, "card");
    const top = el("div", null, "topline");
    const star = button("", async () => {
      star.disabled = true;
      try {
        await store.speichern("chancen", {...item, favorit: !item.favorit}, item);
        render();
        if (store.status().fluechtig) saved();
        document.getElementById(star.id)?.focus({preventScroll: true});
      } catch (error) { star.disabled = false; toast(errorText(error)); refreshStatus(); }
    }, "star");
    star.id = "star-" + item.id;
    star.setAttribute("aria-label", (item.favorit ? "Favorit entfernen" : "Als Favorit markieren") + ": " + item.titel);
    star.setAttribute("aria-pressed", String(!!item.favorit));
    star.append(svg("m12 3 2.8 5.7 6.3.9-4.5 4.4 1 6.3-5.6-3-5.6 3 1-6.3L3 9.6l6.2-.9Z"));
    top.append(el("span", item.art, item.art === "Stelle" ? "tag job" : "tag initiative"), star); card.append(top);
    if (item.firma || item.ort) card.append(el("div", [item.firma, item.ort].filter(Boolean).join(" · "), "companyline"));
    card.append(el("h3", item.titel));
    if (item.briefing) card.append(el("p", item.briefing, "excerpt"));
    const tags = el("div", null, "card-meta");
    const classes = {Angenommen: "accepted", Zurückgestellt: "deferred", Abgelehnt: "rejected"};
    tags.append(el("span", item.entscheidung, "tag " + (classes[item.entscheidung] || "")));
    if (item.bewerbungsstand !== "Offen") tags.append(el("span", item.bewerbungsstand, "tag"));
    card.append(tags);
    const foot = el("div", null, "card-foot");
    const dates = el("div", null, "card-dates");
    for (const entry of chanceDates(item)) {
      const expired = entry.active && entry.label === "Bewerbungsfrist" && entry.date < localDate();
      dates.append(el("small", entry.label + " " + displayDate(entry.date) + (expired ? " · Abgelaufen" : "")));
    }
    foot.append(dates, button("Details", () => openRecord("chancen", item)));
    card.append(foot);
    return card;
  }
  function rowSubtitle(type, record) {
    const labels = [];
    for (const key of shortFields[type]) {
      const value = record[key];
      if (key === "bestaetigt") { labels.push(value ? "Bestätigt" : "Unbestätigt"); continue; }
      if (!value) continue;
      const field = library.schema[type].felder.find(f => f.key === key);
      labels.push(field.type === "date" ? displayDate(value) : String(value).slice(0, 130));
    }
    return labels.join(" · ");
  }
  function displayResults(type, resultArea) {
    const query = queries[type];
    const items = records[type].filter(x => matches(type, x, query));
    resultArea.replaceChildren();
    const count = el("p", items.length + (items.length === 1 ? " Eintrag" : " Einträge"), "count");
    count.setAttribute("role", "status"); resultArea.append(count);
    if (!items.length) {
      const none = el("div", null, "empty");
      none.append(el("p", "Kein Eintrag passt zu diesen Filtern."),
        button("Filter zurücksetzen", () => { queries[type] = {}; render(); }, "subtle"));
      resultArea.append(none); return;
    }
    const limit = query.limit || 40;
    if (type === "chancen") {
      const grid = el("div", null, "card-grid");
      for (const item of items.slice(0, limit)) grid.append(opportunityCard(item));
      resultArea.append(grid);
    } else {
      const list = el("ul", null, "record-list panel");
      for (const item of items.slice(0, limit)) list.append(rowItem(type, item, rowSubtitle(type, item),
        button("Bearbeiten", () => editRecord(type, item), "subtle")));
      resultArea.append(list);
    }
    if (items.length > limit) resultArea.append(button("Weitere Einträge anzeigen", () => {
      query.limit = limit + 40; displayResults(type, resultArea);
    }, "show-more"));
  }
  function collectionView(type) {
    if (sections[view]) {
      const switcher = el("div", null, "subnav");
      switcher.setAttribute("role", "group"); switcher.setAttribute("aria-label", "Bereiche in " + views[view]);
      for (const key of sections[view]) {
        const tab = button(subNames[key], () => {
          subview[view] = key; render(); document.getElementById("sub-" + key).focus({preventScroll: true});
        });
        tab.id = "sub-" + key; tab.setAttribute("aria-pressed", String(type === key)); switcher.append(tab);
      }
      content.append(switcher);
    }
    const intro = el("p", captions[type], "section-intro");
    content.append(intro);
    if (view === "research") {
      const bar = el("div", null, "research-import");
      bar.append(el("span", "Hast du Rechercheergebnisse als JSON?"), button("Daten importieren", openImport, "subtle"));
      content.append(bar);
    }
    if (!records[type].length) {
      const empty = el("section", null, "empty starter-empty");
      const headings = {chancen: "Deine Chancenliste ist noch leer", unternehmen: "Noch keine Unternehmen vorgemerkt",
        aufgaben: "Du hast noch keine Aufgaben", recherchen: "Dein erster Suchlauf", interview: "Dein erstes Interview",
        plattformen: "Dein erster Profilentwurf", anfragen: "Noch keine Anfragen erfasst", kriterien: "Dein erstes Suchkriterium"};
      empty.append(el("h2", headings[type]), addAction(type));
      content.append(empty); return;
    }
    const results = el("section"); results.id = "record-results";
    queries[type] ||= {};
    content.append(buildFilter(type, results), results); displayResults(type, results);
  }
  function places() {
    const byPlace = new Map();
    for (const type of ["unternehmen", "chancen"]) {
      for (const item of records[type]) {
        if (!item.ort) continue;
        const key = item.ort.trim().toLocaleLowerCase("de");
        if (!byPlace.has(key)) byPlace.set(key, {name: item.ort, items: []});
        byPlace.get(key).items.push({type, item});
      }
    }
    content.append(el("p", "Hier findest du Unternehmen und Chancen nach Arbeitsort. Erst beim Öffnen einer Karte wird der Ortsname an OpenStreetMap übergeben.", "section-intro"));
    if (!byPlace.size) {
      const empty = el("div", null, "empty");
      empty.append(el("p", "Ergänze einen Ort bei einer Chance oder einem Unternehmen."), linkToView("Chancen öffnen", "opportunities", "subtle"));
      content.append(empty); return;
    }
    const grid = el("div", null, "card-grid");
    for (const place of [...byPlace.values()].sort((a, b) => a.name.localeCompare(b.name, "de"))) {
      const panel = el("section", null, "panel");
      panel.append(el("h2", place.name));
      const list = el("ul", null, "record-list");
      place.items.forEach(({type, item}) => list.append(rowItem(type, item, library.schema[type].singular)));
      const link = externalLink("https://www.openstreetmap.org/search?query=" + encodeURIComponent(place.name), "Ort auf OpenStreetMap öffnen");
      panel.append(list, link); grid.append(panel);
    }
    content.append(grid);
  }
  function history() {
    content.append(el("p", "Deine festgehaltenen Suchläufe und geprüften Quellen, nach Datum geordnet. Das Datum kannst du direkt im Eintrag ergänzen.", "section-intro"));
    const list = el("ul", null, "record-list panel");
    const entries = [];
    for (const [type, field, label] of [["recherchen", "datum", "Suchlauf"], ["chancen", "pruefdatum", "Chance geprüft"], ["unternehmen", "pruefdatum", "Unternehmen geprüft"]]) {
      for (const item of records[type]) if (item[field]) entries.push({type, item, date: item[field], label});
    }
    entries.sort((a, b) => b.date.localeCompare(a.date));
    for (const entry of entries) list.append(rowItem(entry.type, entry.item, entry.label, el("time", displayDate(entry.date), "date-label")));
    if (entries.length) content.append(list);
    else {
      const empty = el("div", null, "empty");
      empty.append(el("p", "Dein Rechercheverlauf enthält noch keine datierten Einträge."), addAction("recherchen"));
      content.append(empty);
    }
  }
  function render() {
    records = store.lesen();
    $("#page-title").textContent = views[view];
    document.title = views[view] + " · Jobkompass";
    document.querySelectorAll("nav [data-view]").forEach(node => {
      const active = node.dataset.view === view;
      node.classList.toggle("active", active);
      if (active) node.setAttribute("aria-current", "page"); else node.removeAttribute("aria-current");
    });
    const type = collection();
    addButton.hidden = !type;
    if (type) addButton.querySelector("span").textContent = addLabels[type];
    refreshStatus();
    content.replaceChildren();
    if (view === "overview") overview();
    else if (view === "map") places();
    else if (view === "history") history();
    else collectionView(type);
  }

  function showDialog(title) {
    if (!modal.open) returnFocus = document.activeElement;
    dirty = false;
    const head = el("div", null, "dialog-head");
    const titleWrap = el("div");
    const h2 = el("h2", title); h2.id = "editor-title"; h2.tabIndex = -1; titleWrap.append(h2);
    const close = button("", requestClose, "close"); close.setAttribute("aria-label", "Schließen");
    close.append(svg("m6 6 12 12M18 6 6 18")); head.append(titleWrap, close);
    const body = el("div", null, "dialog-body");
    modal.replaceChildren(head, body);
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    h2.focus({preventScroll: true});
    return body;
  }
  function closeDialog() {
    dirty = false; modal.close();
    const target = returnFocus?.isConnected ? returnFocus : content;
    target.focus({preventScroll: true});
  }
  function allowDiscard() { return !dirty || window.confirm("Ungespeicherte Eingaben verwerfen?"); }
  function requestClose() { if (allowDiscard()) closeDialog(); }
  function errorArea() {
    const area = el("p", null, "form-error"); area.setAttribute("role", "alert"); return area;
  }
  function formField(field, value) {
    const wrap = el("label", null, field.type === "textarea" ? "wide" : "");
    const input = makeInput(field, value);
    const label = labelFor(field) + (field.required ? " *" : "");
    if (field.type === "checkbox") {
      wrap.className = "check-field";
      wrap.append(input, el("span", label));
    } else wrap.append(el("span", label), input);
    return wrap;
  }
  function formActions(primary, cancelFn) {
    const actions = el("div", null, "actions form-actions");
    const submit = el("button", primary, "primary"); submit.type = "submit";
    actions.append(submit, button("Abbrechen", cancelFn)); return actions;
  }
  function bindSave(form, type, record, fields, area) {
    form.addEventListener("input", () => { dirty = true; });
    form.addEventListener("change", () => { dirty = true; });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      const values = {...record};
      for (const field of fields) {
        const input = form.elements.namedItem(field.key);
        values[field.key] = input.type === "checkbox" ? input.checked : input.value;
      }
      submit.disabled = true; area.textContent = "";
      try {
        const result = await store.speichern(type, values, record);
        const revised = type === "interview" && record?.bestaetigt && !result.bestaetigt &&
          (result.frage !== record.frage || result.antwort !== record.antwort);
        render(); closeDialog();
        saved(revised ? "Geänderte Antwort gespeichert. Du kannst sie nach dem erneuten Öffnen bestätigen." : "Eintrag gespeichert.");
      } catch (error) {
        area.textContent = errorText(error); area.scrollIntoView({block: "nearest"});
        submit.disabled = false; refreshStatus();
      }
    });
  }
  function interviewConfirmation(form, record) {
    const question = form.elements.namedItem("frage");
    const answer = form.elements.namedItem("antwort");
    const check = form.elements.namedItem("bestaetigt");
    const hint = el("p", null, "form-hint");
    hint.id = "confirmation-info";
    hint.setAttribute("role", "status");
    check.setAttribute("aria-describedby", hint.id);
    check.closest("label").after(hint);
    let wanted = check.checked;
    check.addEventListener("change", () => { wanted = check.checked; });
    function update() {
      const revised = record?.bestaetigt && (question.value.trim() !== record.frage || answer.value.trim() !== record.antwort);
      check.disabled = revised || !answer.value.trim() || !question.value.trim();
      check.checked = !check.disabled && wanted;
      hint.textContent = revised ?
        "Die bisherige Bestätigung galt für den früheren Wortlaut. Speichere die Änderung und öffne den Eintrag erneut, um die neue Fassung zu bestätigen." :
        check.disabled ? "Du kannst die Antwort bestätigen, sobald Frage und Antwort ausgefüllt sind." : "";
      hint.hidden = !hint.textContent;
    }
    question.addEventListener("input", update);
    answer.addEventListener("input", update);
    update();
  }
  function editRecord(type, record = null, defaults = {}) {
    const body = showDialog(record ? library.schema[type].singular + " bearbeiten" : addLabels[type]);
    const fields = library.schema[type].felder;
    const form = el("form");
    const grid = el("div", null, "form-grid");
    if (!record && type === "recherchen" && !defaults.datum) defaults = {...defaults, datum: localDate()};
    body.append(el("p", "Mit * gekennzeichnete Felder sind erforderlich.", "form-hint"));
    for (const field of fields) grid.append(formField(field, (record || defaults)[field.key]));
    const area = errorArea();
    const actions = formActions("Speichern", requestClose);
    if (record) actions.append(button("Eintrag löschen", () => {
      if (allowDiscard()) confirmDelete(type, record);
    }, "delete-action"));
    form.append(grid, area, actions); body.append(form);
    if (type === "interview") interviewConfirmation(form, record);
    bindSave(form, type, record, fields, area);
  }
  function confirmDelete(type, record) {
    const body = showDialog("Eintrag löschen?");
    body.append(el("p", "„" + titleOf(type, record) + "“ wird aus deinem Jobkompass entfernt."));
    const area = errorArea();
    const actions = el("div", null, "actions");
    const remove = button("Endgültig löschen", async () => {
      remove.disabled = true;
      try {
        await store.entfernen(type, record);
        render(); closeDialog(); saved("Eintrag gelöscht.");
      } catch (error) { area.textContent = errorText(error); remove.disabled = false; refreshStatus(); }
    }, "delete-action");
    actions.append(button("Eintrag behalten", () => openRecord(type, record)), remove);
    body.append(area, actions);
  }
  function fieldList(fields, item) {
    const list = el("dl", null, "field-list");
    for (const field of fields) {
      const value = item[field.key];
      if (value === undefined || value === null || value === "") continue;
      const dt = el("dt", labelFor(field));
      const dd = el("dd");
      if (field.type === "url") dd.append(externalLink(value, value));
      else if (field.type === "date") dd.textContent = displayDate(value);
      else if (field.type === "checkbox") dd.textContent = value ? "Ja" : "Nein";
      else dd.textContent = value;
      list.append(dt, dd);
    }
    return list;
  }
  function openRecord(type, item) {
    const body = showDialog(titleOf(type, item));
    const allFields = library.schema[type].felder;
    const decisionKeys = ["entscheidung", "bewerbungsstand", "wiedervorlage", "favorit", "notiz"];
    const details = allFields.filter(field => field.key !== primaryKeys[type] &&
      !(type === "chancen" && decisionKeys.includes(field.key)));
    body.append(fieldList(details, item));
    const edit = button(type === "chancen" ? "Alle Angaben bearbeiten" : "Bearbeiten", () => {
      if (allowDiscard()) editRecord(type, item);
    }, "subtle");
    const actions = el("div", null, "actions detail-edit");
    actions.append(edit); body.append(actions);
    if (type !== "chancen") return;
    const form = el("form", null, "detail-controls");
    form.append(el("h3", "Deine Entscheidung"));
    const grid = el("div", null, "form-grid");
    const fields = decisionKeys.map(key => allFields.find(f => f.key === key));
    for (const field of fields) grid.append(formField(field, item[field.key]));
    const area = errorArea();
    form.append(grid, area, formActions("Änderungen speichern", requestClose));
    body.append(form); bindSave(form, type, item, fields, area);
  }
  function downloadBackup() {
    try {
      const blob = new Blob([store.exportieren()], {type: "application/json"});
      const href = URL.createObjectURL(blob);
      const link = el("a"); link.href = href; link.download = "jobkompass-sicherung-" + localDate() + ".json";
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 60000);
      toast("Download der Sicherung gestartet.");
    } catch (error) {
      const message = errorText(error);
      if (modal.open) {
        const area = errorArea(); area.textContent = message; modal.querySelector(".dialog-body").prepend(area);
      } else toast(message);
    }
  }
  function openImport() {
    const body = showDialog("Daten importieren");
    body.append(el("p", "Wähle eine Recherche oder eine vollständige Jobkompass-Sicherung. Prüfe die Vorschau, bevor du Daten übernimmst."));
    const area = errorArea();
    const choose = el("label", "JSON-Datei auswählen", "import-field");
    const file = el("input"); file.type = "file"; file.accept = ".json,application/json"; file.id = "import-file";
    choose.append(file);
    const paste = el("label", "JSON einfügen", "import-field");
    const input = el("textarea");
    input.id = "import-text"; input.spellcheck = false; input.placeholder = "Recherche oder Sicherung im JSON-Format"; paste.append(input);
    const previewArea = el("div"); previewArea.id = "import-preview";
    let fileVersion = 0;
    function clearPreview() { previewArea.replaceChildren(); area.textContent = ""; }
    input.addEventListener("input", () => { fileVersion++; file.value = ""; clearPreview(); });
    file.addEventListener("change", async () => {
      const version = ++fileVersion;
      clearPreview();
      const selected = file.files[0];
      if (!selected) return;
      input.value = "";
      if (selected.size > 8 * 1024 * 1024) { area.textContent = "Diese Datei ist größer als 8 MiB."; return; }
      try {
        const value = await selected.text();
        if (version === fileVersion) input.value = value;
      } catch { if (version === fileVersion) area.textContent = "Die Datei konnte nicht gelesen werden."; }
    });
    const preview = button("Vorschau prüfen", () => {
      clearPreview();
      try {
        const text = input.value;
        const result = store.vorschau(text);
        drawPreview(result, text);
      } catch (error) { area.textContent = errorText(error); }
    }, "primary");
    preview.id = "preview-import";
    body.append(choose, paste, preview, area, previewArea);

    function drawPreview(result, text) {
      const restore = result.art === "sicherung";
      const title = el("h3", restore ? "Sicherung wiederherstellen" : "Recherche übernehmen");
      title.tabIndex = -1;
      previewArea.append(title, el("p", restore ? result.gesamt + " Einträge in der Sicherung." :
        result.neu + " neu · " + result.geaendert + " geändert · " + result.unveraendert + " unverändert."));
      if (result.details?.length) {
        const list = el("ul", null, "preview-items");
        const maxVisible = 50;
        for (const entry of result.details.slice(0, maxVisible)) {
          list.append(el("li", entry.status + " · " + (library.schema[entry.typ]?.singular || entry.typ) + " · " + entry.titel));
        }
        previewArea.append(list);
        if (result.details.length > maxVisible) previewArea.append(el("p",
          "Die Liste zeigt die ersten 50 von " + result.details.length + " Einträgen. Der vollständige Inhalt steht im JSON-Feld.", "form-hint"));
      }
      const importErrors = errorArea();
      const apply = button(restore ? "Sicherung wiederherstellen" : "Recherche übernehmen", async () => {
        apply.disabled = true;
        try {
          await store.importieren(text, result);
          render(); closeDialog(); saved(restore ? "Sicherung wiederhergestellt." : "Recherche übernommen.");
        } catch (error) {
          importErrors.textContent = errorText(error) + " Prüfe die Vorschau erneut.";
          refreshStatus();
        }
      }, "primary");
      apply.id = "apply-import";
      if (restore) {
        const total = Object.keys(primaryKeys).reduce((sum, type) => sum + records[type].length, 0);
        const note = el("div", null, "restore-warning");
        note.append(el("p", "Die Sicherung ersetzt alle " + total + " derzeitigen Einträge. Sichere deinen aktuellen Stand, wenn du ihn behalten möchtest."),
          button("Aktuellen Stand herunterladen", downloadBackup, "text-btn"));
        const consent = el("label", null, "check-field");
        const check = el("input"); check.type = "checkbox"; check.id = "restore-consent";
        consent.append(check, el("span", "Ich möchte den aktuellen Datenbestand durch diese Sicherung ersetzen."));
        check.addEventListener("change", () => { apply.disabled = !check.checked; });
        apply.disabled = true; note.append(consent); previewArea.append(note);
      } else {
        previewArea.append(el("p", "Persönliche Entscheidungen, Favoriten und Notizen bleiben erhalten.", "form-hint"));
      }
      previewArea.append(importErrors, apply);
      title.focus({preventScroll: true}); title.scrollIntoView({block: "nearest"});
    }
  }
  function openHelp() {
    const body = showDialog("Hilfe & Installation");
    const paragraphs = [
      ["Wie fange ich an?", "Beantworte unter Profil eine Interviewfrage oder lege ein Suchkriterium fest. Erfasse unter Chancen den Titel einer Stelle oder einer Initiatividee. Trage eine Bewerbungsfrist ein, wenn die Ausschreibung ein Enddatum nennt. Die Wiedervorlage ist dein eigener Termin, um die Chance wieder anzusehen."],
      ["Mit einer KI arbeiten", "Im entpackten Starterpaket findest du den Ordner ki mit kopierbaren Arbeitskarten für deinen Chat. Wähle selbst, welche Angaben du dort teilst. Rechercheergebnisse im passenden JSON-Format kannst du hier unter Daten importieren prüfen und übernehmen."],
      ["Sicherung und Gerätewechsel", "Sicherung herunterladen speichert eine JSON-Datei mit deinen persönlichen Angaben. Bewahre sie privat auf. Öffne auf dem anderen Gerät Daten importieren, wähle die Datei und prüfe die Vorschau. Die Wiederherstellung ersetzt den gesamten Bestand auf diesem Gerät."],
      ["Speicherort", "Die Daten gehören zu diesem Browser und der Adresse, unter der du den Jobkompass öffnest. Ein anderer Browser, ein anderer Entpackordner, privates Surfen oder gelöschte Websitedaten können dir einen leeren Stand zeigen. Erstelle besonders vor einem Wechsel eine Sicherung."],
      ["Auf dem Smartphone", "Öffne die über HTTPS bereitgestellte App. Auf dem iPhone wählst du in Safari „Teilen“ und „Zum Home-Bildschirm“. Auf Android findest du die Installationsoption im Browsermenü. Warte vor der Offline-Nutzung auf die Meldung am Seitenende und prüfe sie mit einem erneuten Start ohne Netz."],
      ["Ohne Installation", "Am Computer kannst du das ZIP vollständig entpacken und app/index.html im Browser öffnen. Du kannst direkt mit eigenen Einträgen arbeiten. Lade regelmäßig eine Sicherung herunter."]
    ];
    for (const [heading, text] of paragraphs) {
      const section = el("section"); section.append(el("h3", heading), el("p", text)); body.append(section);
    }
  }
  function init() {
    if (!library) throw new Error("Die Datei daten.js fehlt. Entpacke das vollständige Starterpaket und öffne app/index.html erneut.");
    store = library.oeffnen();
    $(".skip-link").addEventListener("click", event => {
      event.preventDefault();
      content.focus();
    });
    document.querySelectorAll("nav [data-view]").forEach(node => node.addEventListener("click", () => navigate(node.dataset.view)));
    addButton.addEventListener("click", () => editRecord(collection()));
    $("#backup").addEventListener("click", downloadBackup);
    $("#import-trigger").addEventListener("click", openImport);
    $("#help").addEventListener("click", openHelp);
    modal.addEventListener("cancel", event => { event.preventDefault(); requestClose(); });
    window.addEventListener("hashchange", () => loadView(true));
    window.addEventListener("storage", () => {
      try { store.aktualisieren(); render(); } catch (error) { toast(errorText(error)); }
    });
    loadView();
  }
  try { init(); } catch (error) {
    content.replaceChildren(el("p", errorText(error), "notice"));
  }
})();
