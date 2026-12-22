"use strict";

const pageLabels = {
  home: "Tableau de bord", works: "Suivi de chantier", maintenance: "Maintenance",
  estate: "Liste des biens", bpu: "Contrôle des devis BPU",
  agents: "Dossiers par agent", calendar: "Agenda de maintenance",
  create: "Nouveau dossier", guide: "Guide d’utilisation",
};
const pageIcons = {
  works: "work", maintenance: "tool", estate: "site", bpu: "doc",
  agents: "loop", calendar: "tool", create: "add", guide: "doc",
};
const dossierModules = new Set(["works", "agents"]);
const nextDue = (a,b) => (a.Echeance || Infinity) - (b.Echeance || Infinity);
let moduleMode = "cards";
const estateFilters = {name: "", street: "", town: "", category: "", occupancy: ""};
const estatePageSize = 36;
let estatePageIndex = 0;

function currentLocation() {
  const values = new URLSearchParams(location.hash.slice(1));
  const page = values.get("vue");
  const id = Number(values.get("fiche"));
  return {
    page: Object.hasOwn(pageLabels, page) ? page : "home",
    id: Number.isSafeInteger(id) && id > 0 ? id : 0,
    section: values.get("section"),
    corps: Number(values.get("corps")) || 0,
  };
}

function moduleHref(page, id = 0, section = "", corps = 0) {
  const params = new URLSearchParams(location.hash.slice(1));
  params.set("vue", page);
  if (id > 0) params.set("fiche", String(id));
  else params.delete("fiche");
  if (section) params.set("section", section);
  else params.delete("section");
  if (corps > 0) params.set("corps", String(corps));
  else params.delete("corps");
  return "#" + params.toString();
}

function goTo(page, id = 0, section = "", corps = 0) {
  if (page !== currentLocation().page) moduleMode = "cards";
  element("search").value = "";
  const href = moduleHref(page, id, section, corps);
  if (location.hash !== href) history.pushState(null, "", href);
  render();
  const focus = id > 0 ? element("record-title") : element("page-title");
  focus?.focus({preventScroll: true});
  if (id > 0) focus?.scrollIntoView({block: "nearest"});
  else window.scrollTo({top: 0});
}

function renderPage(view) {
  const {page, id} = currentLocation();
  const title = pageLabels[page];
  element("page-title").textContent = title;
  document.title = "Bâti Pro · " + title;
  element("dashboard").hidden = page !== "home";
  element("module").hidden = page === "home";
  document.querySelectorAll("#navigation [data-route]").forEach(link => {
    const route = link.dataset.route;
    const active = page === route || (page === "calendar" && route === "maintenance");
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (page === "home") return;
  const root = element("module");
  root.replaceChildren();
  if (dossierModules.has(page)) {
    dossiersPage(root, page, id, view);
  } else {
    const pages = {estate: estatePage, maintenance: maintenancePage, bpu: bpuPage, calendar: calendarPage, create: createPage, guide: guidePage};
    pages[page](root, id, view);
  }
}

function workspaceIntro(root, page, title, description, actions = []) {
  const header = node("div", "module-lead");
  const copy = node("div");
  const heading = node("h2");
  heading.append(icon(pageIcons[page], "section-icon"), document.createTextNode(title));
  copy.append(heading, node("p", "", description));
  header.append(copy, ...actions);
  root.append(header);
}

function modulePanel(title, details = false) {
  const pane = node("section", details ? "panel details" : "panel");
  const header = node("div", "module-heading");
  const h = node("h2", "", title);
  if (details) {
    h.id = "record-title";
    h.tabIndex = -1;
  }
  header.append(h);
  pane.append(header);
  return pane;
}

function twoPanes(root, primary, details) {
  const grid = node("div", "module-layout");
  grid.append(primary);
  if (details) grid.append(details);
  root.append(grid);
}

function renderFacts(details, values) {
  const facts = node("dl", "facts");
  for (const [label, value] of values) {
    const box = node("div");
    box.append(node("dt", "", label), node("dd", "", value === 0 ? "0" : value || "—"));
    facts.append(box);
  }
  details.append(facts);
}

function appendNote(root, label, value) {
  if (!value) return;
  const section = node("section", "module-section");
  section.append(node("h3", "", label), node("p", "", value));
  root.append(section);
}

function cardLink(page, record, subtext, state, selectedId) {
  const link = linkTo(page, "", "card" + (record.id === selectedId ? " picked" : ""), record.id);
  if (record.id === selectedId) link.setAttribute("aria-current", "true");
  link.append(node("strong", "", record.Nom || "Sans titre"), badge(state));
  if (subtext) link.append(node("span", "muted", subtext));
  return link;
}

function dossierRoute(dossier) {
  return dossier.Nature === "Maintenance" ? "maintenance" : "works";
}

function propertyAddress(property) {
  const {Adresse: address, Commune: town} = property || {};
  if (address && town && filterText(address).endsWith(filterText(town))) return address;
  return [address, town].filter(Boolean).join(" · ");
}

function detailLink(page, id, section, label, style = "secondary", corps = 0) {
  const link = node("a", style, label);
  link.href = moduleHref(page, id, section, corps);
  link.addEventListener("click", event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goTo(page, id, section, corps);
  });
  return link;
}

function recordTabs(page, id, current, options, corps = 0) {
  const tabs = node("nav", "module-tabs");
  tabs.setAttribute("aria-label", "Sections de la fiche");
  for (const [section, label] of options) {
    const link = detailLink(page, id, section, label, "section-tab", corps);
    if (section === current) link.setAttribute("aria-current", "page");
    tabs.append(link);
  }
  return tabs;
}

function recordSheet(page, title, caption) {
  const detail = modulePanel(title, true);
  detail.classList.add("record-sheet");
  const heading = detail.querySelector(".module-heading");
  const back = linkTo(page, page === "estate" ? "← Liste des biens" : "← Bâtiments suivis", "text-link");
  detail.prepend(back);
  if (caption) heading.append(node("p", "record-caption", caption));
  return detail;
}

function dossiersPage(root, page, id, view) {
  const works = page === "works";
  const title = works ? "Chantiers" : "Dossiers du secteur";
  const countable = readable(["Dossiers"]);
  let records = [...view.dossiers];
  if (works) records = records.filter(record => record.Nature === "Chantier");
  records.sort(nextDue);
  const primary = modulePanel(countable ? title + " (" + records.length + ")" : title);
  workspaceIntro(root, page, title,
    works ? "Consulter les dossiers, les prochaines actions et le suivi financier."
      : "Choisir un responsable en haut de page pour afficher ses dossiers.");
  if (!records.length) {
    primary.append(countable ? empty("Aucun dossier à afficher", "Les dossiers créés dans Bâti Pro seront visibles ici.")
      : empty("Chargement ou accès indisponible"));
  } else {
    if (works) primary.append(modeButtons());
    const list = works && moduleMode === "status" ? dossierStatusColumns(records, id, view) : node("div", "module-grid");
    if (!works || moduleMode !== "status") {
      records.forEach(record => list.append(cardLink(dossierRoute(record), record, dossierSubtitle(record, view), record.Statut, id)));
    }
    primary.append(list);
  }
  const picked = records.find(record => record.id === id);
  twoPanes(root, primary, picked ? dossierDetails(picked, view) : null);
}

function dossierSubtitle(record, view) {
  return [view.agents.get(record.Responsable), record.Echeance ? displayDate(record.Echeance) : ""].filter(Boolean).join(" · ");
}

function modeButtons() {
  const group = node("div", "module-tabs");
  group.setAttribute("aria-label", "Présentation des chantiers");
  for (const [key,label] of [["cards","Cartes"],["status","Par statut"]]) {
    const button = node("button", "", label);
    button.type = "button";
    button.setAttribute("aria-pressed", String(moduleMode === key));
    button.dataset.mode = key;
    button.addEventListener("click", () => {
      moduleMode = key;
      render();
      element("module").querySelector('[data-mode="' + key + '"]')?.focus();
    });
    group.append(button);
  }
  return group;
}

function dossierStatusColumns(records, id, view) {
  const statuses = ["À planifier", "En cours", "Bloqué", "Terminé", "Annulé"];
  const layout = node("div", "status-columns");
  const groups = statuses.map(label => [label, records.filter(record => record.Statut === label)]);
  const other = records.filter(record => !statuses.includes(record.Statut));
  if (other.length) groups.push(["À renseigner", other]);
  for (const [label, rows] of groups) {
    const column = node("div", "status-column");
    column.append(node("strong", "", label + " · " + rows.length));
    for (const row of rows) column.append(cardLink("works", row, dossierSubtitle(row, view), row.Pilotage, id));
    layout.append(column);
  }
  return layout;
}

function dossierDetails(record, view) {
  const detail = modulePanel(record.Nom || "Dossier", true);
  const property = data.Biens.find(row => row.id === record.Bien);
  detail.append(badge(record.Statut));
  renderFacts(detail, [
    ["Bien", property?.Nom], ["Adresse", property?.Adresse],
    ["Responsable", view.agents.get(record.Responsable)],
    ["Suppléant", record.RelaisActif ? view.agents.get(record.Suppleant) : ""],
    ["Échéance", displayDate(record.Echeance)],
    ["Avancement", amount(record.Avancement) + " %"],
  ]);
  if (record.Description) appendNote(detail, "Description", record.Description);
  appendNote(detail, "Prochaine action", record.ProchaineAction);
  if (record.Blocage) appendNote(detail, "Blocage", record.Blocage);
  if (property) detail.append(linkTo("estate", "Voir la fiche du bien →", "text-link", property.id));
  const finance = node("section", "module-section");
  finance.append(node("h3", "", "Suivi financier HT"));
  renderFacts(finance, [
    ["Prévisionnel", money.format(amount(record.Budget))], ["Commandé", money.format(amount(record.Commandes))],
    ["Facturé", money.format(amount(record.Facture))], ["Reste à facturer", money.format(amount(record.Reste))],
  ]);
  detail.append(finance);
  appendRows(detail, "Actions et réserves", view.reserves.filter(row => row.Dossier === record.id)
    .map(row => [row.Nom || "Réserve", [row.Statut, row.Action].filter(Boolean).join(" · ")]));
  appendDocuments(detail, data.Documents.filter(item => item.Dossier === record.id));
  detail.append(nativeAction(dossierRoute(record), "Gérer le dossier dans Grist"));
  return detail;
}

function appendRows(root, label, rows, emptyLabel = "") {
  if (!rows.length && emptyLabel) root.append(empty(emptyLabel));
  if (!rows.length) return;
  const section = node("section","module-section");
  section.append(node("h3","",label));
  const list = node("div", "module-list");
  for (const [title, caption] of rows) {
    const entry = node("div", "module-list-link");
    entry.append(node("strong","",title), node("span","caption",caption || ""));
    list.append(entry);
  }
  section.append(list);
  root.append(section);
}

function appendDocuments(root, documents, expanded = false) {
  if (!documents.length) return;
  const section = node("details", "module-section");
  section.open = expanded;
  section.append(node("summary", "", "Références documentaires (" + documents.length + ")"));
  const list = node("div", "module-list");
  for (const documentRow of documents) {
    let source;
    try {
      source = new URL(documentRow.Lien);
      if (source.origin !== "https://grist.grandlyon.fr" || source.username || source.password) source = null;
    } catch {
      source = null;
    }
    const label = documentRow.Nom || "Document";
    const item = node(source ? "a" : "span", "module-list-link", label);
    if (source) {
      item.href = source.href;
      item.target = "_top";
    }
    list.append(item);
  }
  section.append(list);
  root.append(section);
}

const maintenanceSections = [
  ["overview", "Vue d’ensemble"], ["contrats", "Préventif & contrats"], ["marches", "Marchés"],
  ["correctif", "Actions & correctif"], ["planning", "Planning"], ["equipements", "Équipements"],
  ["commandes", "Commandes"], ["documents", "Documents"], ["tarifs", "BPU historique"],
];
const titleOfTrade = row => row.Type || row.Nom || "Corps d’état à renseigner";

function maintenancePage(root, id, view) {
  const dossiers = view.dossiers.filter(row => row.Nature === "Maintenance");
  const groups = new Map();
  for (const row of dossiers) {
    const key = row.Batiment ? "batiment:" + row.Batiment : row.Bien ? "bien:" + row.Bien : "dossier:" + row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const sites = [...groups.values()].map(rows => {
    const first = rows[0];
    const building = data.Batiments.find(row => row.id === first.Batiment);
    const property = data.Biens.find(row => row.id === first.Bien);
    return {
      id: first.id,
      building,
      property,
      address: propertyAddress(property),
      Nom: building?.Nom || building?.Designation || property?.Nom || first.Nom || "Bâtiment à rattacher",
      rows: [...rows].sort((a, b) => titleOfTrade(a).localeCompare(titleOfTrade(b), "fr")),
    };
  }).sort((a, b) => a.Nom.localeCompare(b.Nom, "fr"));
  const site = sites.find(item => item.rows.some(row => row.id === id));
  if (site) {
    root.append(maintenanceDetails(site, id, view));
    return;
  }
  workspaceIntro(root, "maintenance", "Bâtiments suivis", "Choisir un bâtiment pour consulter ses corps d’état, ses passages et ses actions.",
    [linkTo("calendar", "Agenda général", "secondary")]);
  const panel = modulePanel(readable(["Dossiers"]) ? "Bâtiments (" + sites.length + ")" : "Bâtiments");
  const cards = node("div", "module-grid");
  for (const item of sites) {
    const ids = new Set(item.rows.map(row => row.id));
    const open = view.reserves.filter(row => ids.has(row.Dossier) && row.Statut !== "Levée").length;
    const card = linkTo("maintenance", "", "card site-card", item.id);
    card.append(icon("site", "section-icon"), node("strong", "", item.Nom), node("span", "muted", item.address),
      node("span", "site-summary", new Set(item.rows.map(titleOfTrade)).size + " corps d’état · " + open + " actions ouvertes"),
      node("span", "text-link", "Ouvrir la fiche →"));
    cards.append(card);
  }
  panel.append(sites.length ? cards : empty(readable(["Dossiers"]) ? "Aucun bâtiment suivi" : "Chargement ou accès indisponible"));
  root.append(panel);
}

function maintenanceDetails(site, id, view) {
  const location = currentLocation();
  const section = maintenanceSections.some(([key]) => key === location.section) ? location.section : "overview";
  const selectedTrade = site.rows.find(row => row.id === location.corps);
  const rows = selectedTrade && section !== "overview" ? site.rows.filter(row => titleOfTrade(row) === titleOfTrade(selectedTrade)) : site.rows;
  const lookup = new Map(rows.map(row => [row.id, row]));
  const trade = row => titleOfTrade(lookup.get(row.Dossier) || {});
  const scope = table => table.filter(row => lookup.has(row.Dossier));
  const detail = recordSheet("maintenance", site.Nom, site.address);
  detail.append(recordTabs("maintenance", id, section, maintenanceSections, selectedTrade?.id));
  const actions = scope(view.reserves);
  const passages = scope(view.passages);
  const openActions = actions.filter(row => row.Statut !== "Levée");
  const nextVisits = passages.filter(row => ["En retard", "À venir", "À confirmer"].includes(row.DateSuivi))
    .sort((a, b) => (a.PrevuLe || Infinity) - (b.PrevuLe || Infinity));
  const visits = list => list.map(row => [row.Nom || "Passage",
    [trade(row), displayDate(row.PrevuLe), row.DateSuivi || row.Statut,
      row.RealiseLe ? "Réalisé le " + displayDate(row.RealiseLe) : "", row.Rapport, row.RapportJoint ? "Rapport en pièce jointe Grist" : ""].filter(Boolean).join(" · ")]);
  const corrections = list => list.map(row => [row.Nom || "Action",
    [trade(row), row.Statut, row.Action, row.Echeance ? "Échéance " + displayDate(row.Echeance) : "",
      row.LeveeLe ? "Levée le " + displayDate(row.LeveeLe) : "", row.Preuve, row.PreuveJointe ? "Preuve en pièce jointe Grist" : ""].filter(Boolean).join(" · ")]);
  if (section !== "overview" && section !== "contrats") {
    const label = node("label", "trade-filter", "Corps d’état");
    const filter = node("select", "control");
    const trades = new Map(site.rows.map(row => [titleOfTrade(row), row.id]));
    filter.append(new Option("Tous les corps d’état", ""), ...[...trades].map(([name, value]) => new Option(name, value)));
    filter.value = selectedTrade ? String(trades.get(titleOfTrade(selectedTrade))) : "";
    filter.addEventListener("change", () => goTo("maintenance", id, section, Number(filter.value)));
    label.append(filter);
    detail.append(label);
  }
  if (section === "overview") {
    const stats = node("div", "record-stats");
    for (const [tab, count, label] of [
      ["contrats", new Set(site.rows.map(titleOfTrade)).size, "Corps d’état"],
      ["correctif", openActions.length, "Actions à suivre"],
      ["planning", nextVisits.length, "Passages à suivre"],
      ["planning", passages.filter(row => row.RealiseLe && !row.Rapport && !row.RapportJoint).length, "Rapports attendus"],
    ]) {
      const link = detailLink("maintenance", id, tab, "", "record-stat");
      link.append(node("strong", "", String(count)), node("span", "", label));
      stats.append(link);
    }
    detail.append(stats);
    const due = [...openActions].sort(nextDue).slice(0, 5);
    appendRows(detail, "Actions à suivre", corrections(due), "Aucune action ouverte");
    appendRows(detail, "Prochains passages", visits(nextVisits.slice(0, 5)), "Aucun passage à suivre");
    if (site.property) detail.append(linkTo("estate", "Voir la fiche du bien →", "text-link", site.property.id));
  }
  if (section === "contrats") {
    const tradeCards = node("div", "module-grid");
    const seen = new Set();
    for (const row of site.rows) {
      const name = titleOfTrade(row);
      if (seen.has(name)) continue;
      seen.add(name);
      const card = detailLink("maintenance", id, section, name, "card trade-card", row.id);
      if (selectedTrade && name === titleOfTrade(selectedTrade)) card.setAttribute("aria-current", "true");
      tradeCards.append(card);
    }
    detail.append(tradeCards);
    if (selectedTrade) {
      for (const row of rows) {
        const contract = node("section", "module-section record-block");
        contract.append(node("h3", "", titleOfTrade(row)), badge(row.Statut));
        renderFacts(contract, [["Responsable", view.agents.get(row.Responsable)],
          ["Fréquence", row.FrequenceMois ? row.FrequenceMois + " mois" : ""],
          ["Prochain entretien", displayDate(row.EntretienSuivant)], ["Échéance", displayDate(row.Echeance)]]);
        appendNote(contract, "Contrat et consignes", row.Description);
        appendNote(contract, "Prochaine action", row.ProchaineAction);
        appendNote(contract, "Blocage", row.Blocage);
        contract.append(maintenanceEntry(row, "Modifier le contrat dans Grist"));
        detail.append(contract);
      }
    }
  }
  if (section === "marches") appendRows(detail, "Marchés, lots et titulaires",
    scope(data.Marches).map(row => [[row.Numero, row.Lot].filter(Boolean).join(" · ") || "Marché",
      [trade(row), row.Titulaire, row.Objet].filter(Boolean).join(" · ")]), "Aucun marché associé");
  if (section === "correctif") appendRows(detail, "Actions et réserves", corrections([...actions].sort(nextDue)), "Aucune action enregistrée");
  if (section === "planning") {
    appendRows(detail, "Passages et rapports", visits([...passages].sort((a,b) => (a.PrevuLe || Infinity) - (b.PrevuLe || Infinity))), "Aucun passage enregistré");
    detail.append(linkTo("calendar", "Voir l’agenda général", "secondary"));
  }
  if (section === "equipements") {
    const equipment = data.Equipements.filter(row => (site.building && row.Batiment
      ? row.Batiment === site.building.id : site.property && row.Bien === site.property.id)
      && (!selectedTrade || row.Famille === titleOfTrade(selectedTrade)));
    appendRows(detail, "Équipements", equipment.map(row => [row.Nom || "Équipement", [
      row.Famille, row.Localisation, row.Reference, row.DonneesMaintenance,
    ].filter(Boolean).join(" · ")]), "Aucun équipement associé");
  }
  if (section === "commandes") appendRows(detail, "Commandes",
    scope(data.Commandes).map(row => [row.Numero || "Commande", [trade(row), displayDate(row.DatePiece),
      amount(row.Montant) > 0 ? money.format(amount(row.Montant)) : "Montant à confirmer", row.Etat].filter(Boolean).join(" · ")]),
    "Aucune commande enregistrée");
  if (section === "documents") {
    const documents = scope(data.Documents);
    if (documents.length) appendDocuments(detail, documents, true);
    else detail.append(empty("Aucun document associé"));
  }
  if (section === "tarifs") appendRows(detail, "BPU historique",
    scope(data.Tarifs).map(row => [[row.Article, row.Designation].filter(Boolean).join(" · "),
      [trade(row), typeof row.PU === "number" ? money.format(row.PU) + " HT" : "", row.Unite].filter(Boolean).join(" · ")]),
    "Aucun tarif de référence");
  if (["correctif", "planning"].includes(section)) {
    const management = node("section", "module-section record-block");
    management.append(node("h3", "", section === "planning" ? "Saisir un passage ou un rapport" : "Saisir une action ou une preuve de levée"));
    for (const row of rows) management.append(maintenanceEntry(row, titleOfTrade(row)));
    detail.append(management);
  }
  return detail;
}

function maintenanceEntry(row, label) {
  const link = nativeAction("maintenance", label);
  if (documentUrl) link.hash = `a1.s72.r${row.id}`;
  return link;
}

const addressAbbreviations = new Map([
  ["r", "rue"], ["av", "avenue"], ["bd", "boulevard"], ["bld", "boulevard"], ["blvd", "boulevard"],
  ["rte", "route"], ["ch", "chemin"], ["imp", "impasse"], ["pl", "place"], ["all", "allee"],
]);
const estateCollator = new Intl.Collator("fr", {sensitivity: "base", numeric: true});

function estateWords(value) {
  return filterText(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
}

function estateFacet(value) {
  return estateWords(value).join(" ") || "_blank";
}

function estateAddressWords(value) {
  return estateWords(value).flatMap(word => {
    const suffix = word.match(/^(\d+)(bis|ter|quater)$/);
    return suffix ? suffix.slice(1) : [addressAbbreviations.get(word) || word];
  });
}

function searchEstateProperties(properties, filters) {
  const name = estateWords(filters.name);
  const street = estateAddressWords(filters.street);
  return properties.filter(property => {
    if (filters.town && estateFacet(property.Commune) !== filters.town) return false;
    if (filters.category && estateFacet(property.Categorie) !== filters.category) return false;
    if (filters.occupancy && estateFacet(property.Occupation) !== filters.occupancy) return false;
    if (name.length) {
      const identity = estateWords([property.Nom, property.FicheSPI].filter(Boolean).join(" ")).join(" ");
      if (!name.every(word => identity.includes(word))) return false;
    }
    if (!street.length) return true;
    const address = estateAddressWords(property.Adresse);
    return street.every(word => /^\d+$/.test(word) ? address.includes(word) : address.some(part => part.includes(word)));
  });
}

function estateFacetOptions(properties, column, allLabel) {
  const labels = new Map();
  for (const property of properties) {
    const value = property[column]?.trim();
    const key = estateFacet(value);
    if (!labels.has(key)) labels.set(key, value || "Non renseigné");
  }
  const sorted = [...labels].sort((a, b) => estateCollator.compare(a[1], b[1]));
  return [new Option(allLabel, ""), ...sorted.map(([key, label]) => new Option(label, key))];
}

function estateFilterForm(properties, onChange) {
  const form = node("form", "estate-filters");
  form.setAttribute("role", "search");
  form.setAttribute("aria-label", "Recherche avancée des biens");
  const controls = new Map();
  for (const [key, label, options] of [
    ["name", "Bien ou référence", "Nom ou référence SPI"],
    ["town", "Commune", estateFacetOptions(properties, "Commune", "Toutes les communes")],
    ["street", "Rue ou adresse", "Nom de la voie, avec ou sans numéro"],
    ["category", "Type de bien", estateFacetOptions(properties, "Categorie", "Tous les types")],
    ["occupancy", "Occupation", estateFacetOptions(properties, "Occupation", "Toutes les occupations")],
  ]) {
    const field = node("label", "estate-field");
    const control = node(Array.isArray(options) ? "select" : "input", "control");
    if (Array.isArray(options)) control.append(...options);
    else {
      control.type = "search";
      control.placeholder = options;
      control.autocomplete = "off";
    }
    if (Array.isArray(options) && !options.some(option => option.value === estateFilters[key])) estateFilters[key] = "";
    control.value = estateFilters[key];
    control.addEventListener(Array.isArray(options) ? "change" : "input", () => {
      estateFilters[key] = control.value;
      estatePageIndex = 0;
      onChange();
    });
    controls.set(key, control);
    field.append(node("span", "", label), control);
    form.append(field);
  }
  const reset = node("button", "secondary", "Réinitialiser");
  reset.type = "reset";
  form.append(reset);
  form.addEventListener("submit", event => event.preventDefault());
  form.addEventListener("reset", event => {
    event.preventDefault();
    for (const [key, control] of controls) {
      estateFilters[key] = "";
      control.value = "";
    }
    estatePageIndex = 0;
    onChange();
    controls.get("name").focus();
  });
  return form;
}

function estatePage(root, id, view) {
  const linked = new Set(view.dossiers.map(record => record.Bien));
  const properties = data.Biens.filter(record => !view.agentId || linked.has(record.id) || record.Responsable === view.agentId);
  const selected = properties.find(row => row.id === id);
  if (selected) {
    root.append(estateDetails(selected, view));
    return;
  }
  const primary = modulePanel("Recherche avancée");
  root.append(primary);
  if (!readable(["Biens"])) {
    primary.append(empty("Chargement ou accès indisponible"));
    return;
  }
  properties.sort((a, b) => estateCollator.compare(a.Commune || "", b.Commune || "")
    || estateCollator.compare(a.Adresse || a.Nom || "", b.Adresse || b.Nom || ""));
  const results = node("section", "estate-results");
  const summary = node("p", "muted estate-results-summary");
  summary.setAttribute("role", "status");
  summary.tabIndex = -1;
  const content = node("div");
  results.append(summary, content);
  let matches = [];

  function showResults(focus = false) {
    const last = Math.max(0, Math.ceil(matches.length / estatePageSize) - 1);
    estatePageIndex = Math.min(estatePageIndex, last);
    const start = estatePageIndex * estatePageSize;
    const page = matches.slice(start, start + estatePageSize);
    const suffix = matches.length === 1 ? " bien trouvé" : " biens trouvés";
    summary.textContent = matches.length + suffix + " sur " + properties.length
      + (last ? " · " + (start + 1) + " à " + (start + page.length) : "");
    content.replaceChildren();
    if (!page.length) {
      content.append(properties.length ? empty("Aucun bien ne correspond aux filtres", "Modifiez un critère ou réinitialisez la recherche.")
        : empty("Aucun bien à afficher"));
      return;
    }
    const list = node("div", "module-grid");
    for (const row of page) list.append(cardLink("estate", row, propertyAddress(row), row.Categorie, id));
    content.append(list);
    if (last) {
      const pager = node("nav", "estate-pager");
      pager.setAttribute("aria-label", "Pages des biens");
      for (const [label, delta] of [["Précédent", -1], ["Suivant", 1]]) {
        const button = node("button", "secondary", label);
        button.type = "button";
        button.disabled = estatePageIndex + delta < 0 || estatePageIndex + delta > last;
        button.addEventListener("click", () => {
          estatePageIndex += delta;
          showResults(true);
        });
        pager.append(button);
      }
      content.append(pager);
    }
    if (focus) summary.focus();
  }

  function updateResults() {
    matches = searchEstateProperties(properties, estateFilters);
    showResults();
  }

  primary.append(estateFilterForm(properties, updateResults), results);
  updateResults();
}

function estateDetails(record, view) {
  const tabs = [["identite", "Identité"], ["batiments", "Bâtiments & équipements"], ["dossiers", "Dossiers liés"],
    ["documents", "Documents"], ["securisation", "Sécurisation"]];
  const current = currentLocation().section;
  const sectionName = tabs.some(([key]) => key === current) ? current : "identite";
  const detail = recordSheet("estate", record.Nom || "Bien", propertyAddress(record));
  if (record.Occupation) detail.querySelector(".module-heading").append(badge(record.Occupation));
  detail.append(recordTabs("estate", record.id, sectionName, tabs));
  if (sectionName === "identite") {
    const identity = node("section", "module-section record-block");
    identity.append(node("h3", "", "Identification du bien"));
    renderFacts(identity, [["Adresse", record.Adresse],["Commune", record.Commune],["Catégorie",record.Categorie],
      ["Occupation", record.Occupation],["Responsable",view.agents.get(record.Responsable)]]);
    detail.append(identity);
    const fields = (record.FicheSPI || "").split("\n").flatMap(line => {
      const split = line.indexOf(" · ");
      return split > 0 ? [[line.slice(0, split), line.slice(split + 3)]] : [];
    });
    if (fields.length) {
      const inventory = node("section", "module-section record-block");
      inventory.append(node("h3", "", "Inventaire SPI"));
      renderFacts(inventory, fields);
      detail.append(inventory);
    }
  }
  if (sectionName === "batiments") {
    appendRows(detail, "Bâtiments", data.Batiments.filter(item => item.Bien === record.id)
      .map(item => [item.Nom || item.Designation, item.Designation !== item.Nom ? item.Designation : ""]), "Aucun bâtiment rattaché");
    const equipment = data.Equipements.filter(item => item.Bien === record.id);
    appendRows(detail, "Équipements", equipment.map(item => [item.Nom || "Équipement", [item.Famille,item.Localisation].filter(Boolean).join(" · ")]),
      "Aucun équipement rattaché");
  }
  if (sectionName === "dossiers") {
    const related = view.dossiers.filter(item => item.Bien === record.id);
    const records = node("section", "module-list");
    for (const row of related) records.append(row.Nature === "Maintenance"
      ? detailLink("maintenance", row.id, "contrats", titleOfTrade(row), "module-list-link", row.id)
      : linkTo("works", row.Nom || "Dossier", "module-list-link", row.id));
    detail.append(related.length ? records : empty("Aucun dossier lié"));
  }
  if (sectionName === "documents") {
    const documents = data.Documents.filter(item => item.Bien === record.id && !item.Dossier);
    if (documents.length) appendDocuments(detail, documents, true);
    else detail.append(empty("Aucun document associé"));
  }
  if (sectionName === "securisation") {
    const security = node("section", "module-section record-block");
    const link = nativeAction("estate", "Ouvrir les équipements de sécurisation");
    if (documentUrl) link.hash = `a1.s82.r${record.id}`;
    security.append(node("h3", "", "Portes SITEX, clés et transmetteurs Securitas"),
      node("p", "", "Chaque tableau peut être agrandi. Pour ajouter un équipement, choisissez d’abord SITEX ou Securitas dans la colonne Type de la ligne +. Double-cliquez sur la clé ou le transmetteur pour corriger son numéro. Pour retirer un équipement, utilisez le menu de sa ligne."),
      link);
    detail.append(security);
  }
  return detail;
}

function bpuPage(root, id, view) {
  const ids = new Set(view.dossiers.map(row => row.id));
  const rows = data.Controles_BPU.filter(row => ids.has(row.Dossier));
  workspaceIntro(root, "bpu", "Contrôles des devis", "Connexion à venir. Les contrôles saisis dans Grist se consultent ici.");
  const primary = modulePanel(readable(["Controles_BPU"]) ? "Contrôles (" + rows.length + ")" : "Contrôles");
  if (!rows.length) {
    primary.append(readable(["Controles_BPU"]) ? empty("Aucun contrôle enregistré") : empty("Chargement ou accès indisponible"));
  } else {
    const list = node("div", "module-grid");
    rows.forEach(row => list.append(cardLink("bpu", row, [row.Marche,row.Lot].filter(Boolean).join(" · "), row.Etat || "Connexion à venir", id)));
    primary.append(list);
  }
  const selected = rows.find(row => row.id === id);
  let detail = null;
  if (selected) {
    detail = modulePanel(selected.Nom || "Contrôle", true);
    renderFacts(detail, [["Marché",selected.Marche],["Lot",selected.Lot],["Titulaire",selected.Titulaire],
      ["Version du BPU",selected.VersionBPU],["Devis",selected.Devis],["Connexion",selected.Etat || "Connexion à venir"]]);
    appendNote(detail, "Résultat", selected.Resultat);
  }
  twoPanes(root, primary, detail);
}

function calendarPage(root, id, view) {
  workspaceIntro(root, "calendar", "Agenda des interventions", "Parcourir les passages par date.",
    [linkTo("maintenance","Voir les maintenances","secondary")]);
  const primary = modulePanel("Passages");
  const rows = [...view.passages].sort((a,b) => (a.PrevuLe || Infinity) - (b.PrevuLe || Infinity));
  if (!rows.length) {
    primary.append(readable(["Dossiers","Passages"]) ? empty("Aucun passage à afficher") : empty("Chargement ou accès indisponible"));
  } else {
    const groups = new Map();
    const monthFormat = new Intl.DateTimeFormat("fr-FR", {month:"long",year:"numeric",timeZone:"UTC"});
    for (const row of rows) {
      const month = row.PrevuLe ? monthFormat.format(row.PrevuLe * 1000) : "Date à confirmer";
      if (!groups.has(month)) groups.set(month, []);
      groups.get(month).push(row);
    }
    for (const [month, passages] of groups) {
      const section = node("section","module-section");
      section.append(node("h3","",month));
      for (const passage of passages) {
        const entry = detailLink("maintenance", passage.Dossier || 0, "planning", "", "event", passage.Dossier);
        const title = node("div");
        title.append(node("strong","",passage.Nom || "Passage"),
          node("span","muted",view.dossiers.find(row => row.id === passage.Dossier)?.Nom || ""));
        entry.append(node("time","",displayDate(passage.PrevuLe)),title,badge(passage.DateSuivi));
        section.append(entry);
      }
      primary.append(section);
    }
  }
  root.append(primary);
}

function createPage(root) {
  workspaceIntro(root, "create", "Préparer un nouveau dossier",
    "Le dossier se rattache à un bien et à son secteur. La saisie dans Grist applique les habilitations existantes.");
  const guide = modulePanel("Saisie du dossier");
  guide.append(node("p","notice","Choisir un bien, saisir le titre puis sélectionner Chantier ou Maintenance."),
    nativeAction("create", "Ouvrir la saisie Grist", "primary"));
  root.append(guide);
}

function guidePage(root) {
  workspaceIntro(root, "guide", "Se repérer dans Bâti Pro",
    "La navigation latérale conserve le tableau de bord et ses modules dans le même espace.");
  const guide = modulePanel("Consulter et renseigner les dossiers");
  guide.append(node("p","notice","Choisir un module, utiliser le filtre par responsable, puis ouvrir une fiche. Les boutons de gestion ouvrent la saisie Grist dans le même onglet."),
    nativeAction("guide", "Voir le guide d’administration dans Grist"));
  root.append(guide);
}
