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
const dossierModules = new Set(["works", "maintenance", "agents"]);
const nextDue = (a,b) => (a.Echeance || Infinity) - (b.Echeance || Infinity);
let moduleMode = "cards";

function currentLocation() {
  const values = new URLSearchParams(location.hash.slice(1));
  const page = values.get("vue");
  const id = Number(values.get("fiche"));
  return {
    page: Object.hasOwn(pageLabels, page) ? page : "home",
    id: Number.isSafeInteger(id) && id > 0 ? id : 0,
  };
}

function moduleHref(page, id = 0) {
  const params = new URLSearchParams(location.hash.slice(1));
  params.set("vue", page);
  if (id > 0) params.set("fiche", String(id));
  else params.delete("fiche");
  return "#" + params.toString();
}

function goTo(page, id = 0) {
  if (page !== currentLocation().page) moduleMode = "cards";
  element("search").value = "";
  const href = moduleHref(page, id);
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
    const pages = {estate: estatePage, bpu: bpuPage, calendar: calendarPage, create: createPage, guide: guidePage};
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
    box.append(node("dt", "", label), node("dd", "", value || "—"));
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

function dossiersPage(root, page, id, view) {
  const works = page === "works";
  const maintenance = page === "maintenance";
  const title = works ? "Chantiers" : maintenance ? "Dossiers de maintenance" : "Dossiers du secteur";
  const countable = readable(["Dossiers"]);
  let records = [...view.dossiers];
  if (works || maintenance) records = records.filter(record => record.Nature === (works ? "Chantier" : "Maintenance"));
  records.sort(nextDue);
  const primary = modulePanel(countable ? title + " (" + records.length + ")" : title);
  workspaceIntro(root, page, title,
    maintenance ? "Suivre les contrôles, les équipements et les prochaines interventions."
      : works ? "Consulter les dossiers, les prochaines actions et le suivi financier."
        : "Choisir un responsable en haut de page pour afficher ses dossiers.",
    maintenance ? [linkTo("calendar", "Voir l’agenda", "secondary")] : []);
  if (!records.length) {
    primary.append(countable ? empty("Aucun dossier à afficher", "Les dossiers créés dans Bâti Pro seront visibles ici.")
      : empty("Chargement ou accès indisponible"));
  } else {
    if (works) primary.append(modeButtons());
    const list = works && moduleMode === "status" ? dossierStatusColumns(records, id, view) : node("div", "module-grid");
    if (!works || moduleMode !== "status") {
      records.forEach(record => list.append(cardLink(page, record, dossierSubtitle(record, view), record.Statut, id)));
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
    [record.Nature === "Maintenance" ? "Prochaine maintenance" : "Avancement",
      record.Nature === "Maintenance" ? displayDate(record.EntretienSuivant) : amount(record.Avancement) + " %"],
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
  if (record.Nature === "Maintenance") {
    const related = view.passages.filter(passage => passage.Dossier === record.id);
    appendRows(detail, "Passages", related.map(row => [row.Nom || "Passage", [displayDate(row.PrevuLe),row.DateSuivi].filter(Boolean).join(" · ")]));
  }
  appendRows(detail, "Actions et réserves", view.reserves.filter(row => row.Dossier === record.id)
    .map(row => [row.Nom || "Réserve", [row.Statut, row.Action].filter(Boolean).join(" · ")]));
  if (record.Nature === "Maintenance") {
    const relevantEquipment = data.Equipements.filter(item => item.Bien === record.Bien && item.Famille === record.Type);
    appendRows(detail, "Équipements du contrat", relevantEquipment
      .map(item => [item.Nom || "Équipement", item.Localisation || ""]));
    appendRows(detail, "Commandes reprises", data.Commandes.filter(item => item.Dossier === record.id)
      .map(item => [item.Numero || "Commande", [typeof item.Montant === "number" && item.Montant > 0 ? money.format(item.Montant) : "Montant à confirmer",
        item.DatePiece ? displayDate(item.DatePiece) : "", "Historique à valider"].filter(Boolean).join(" · ")]));
    appendRows(detail, "Tarifs de référence 2026", data.Tarifs.filter(item => item.Dossier === record.id)
      .map(item => [[item.Article, item.Designation].filter(Boolean).join(" · "),
        [typeof item.PU === "number" ? money.format(item.PU) + " HT" : "", item.Unite].filter(Boolean).join(" / ")]));
  }
  appendDocuments(detail, data.Documents.filter(item => item.Dossier === record.id));
  detail.append(nativeAction(dossierRoute(record), "Gérer le dossier dans Grist"));
  return detail;
}

function appendRows(root, label, rows) {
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

function appendDocuments(root, documents) {
  if (!documents.length) return;
  const section = node("details", "module-section");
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

function estatePage(root, id, view) {
  const linked = new Set(view.dossiers.map(record => record.Bien));
  const properties = data.Biens.filter(record => !view.agentId || linked.has(record.id) || record.Responsable === view.agentId);
  workspaceIntro(root, "estate", "Patrimoine", "Accéder aux fiches des biens, à leurs équipements et aux dossiers associés.",
    [nativeAction("estate", "Gérer les biens dans Grist")]);
  const primary = modulePanel(readable(["Biens"]) ? "Biens (" + properties.length + ")" : "Biens");
  if (!properties.length) {
    primary.append(readable(["Biens"]) ? empty("Aucun bien à afficher", "Renseigner les biens dans Grist pour alimenter cette liste.")
      : empty("Chargement ou accès indisponible"));
  } else {
    const list = node("div", "module-grid");
    properties.forEach(row => list.append(cardLink("estate", row, [row.Adresse,row.Commune].filter(Boolean).join(" · "), row.Categorie, id)));
    primary.append(list);
  }
  const selected = properties.find(row => row.id === id);
  twoPanes(root, primary, selected ? estateDetails(selected, view) : null);
}

function estateDetails(record, view) {
  const detail = modulePanel(record.Nom || "Bien", true);
  renderFacts(detail, [["Adresse", record.Adresse],["Commune", record.Commune],["Catégorie",record.Categorie],
    ["Occupation", record.Occupation],["Responsable",view.agents.get(record.Responsable)]]);
  // Open the matching property in Grist, where access rules govern the linked security records.
  const securityLink = nativeAction("estate", "Transmetteurs et sécurisation");
  if (documentUrl && Number.isSafeInteger(record.id) && record.id > 0) {
    securityLink.hash = `a1.s82.r${record.id}`;
  }
  detail.append(securityLink);
  if (record.FicheSPI) {
    const fields = record.FicheSPI.split("\n").flatMap(line => {
      const split = line.indexOf(" · ");
      return split > 0 ? [[line.slice(0, split), line.slice(split + 3)]] : [];
    });
    const section = node("section", "module-section");
    section.append(node("h3", "", "Inventaire SPI"));
    renderFacts(section, fields);
    detail.append(section);
  }
  appendRows(detail, "Bâtiments", data.Batiments.filter(item => item.Bien === record.id)
    .map(item => [item.Nom, item.Designation || ""]));
  const equipment = data.Equipements.filter(item => item.Bien === record.id);
  appendRows(detail, "Équipements", equipment.map(item => [item.Nom || "Équipement", [item.Famille,item.Localisation].filter(Boolean).join(" · ")]));
  const related = view.dossiers.filter(item => item.Bien === record.id);
  if (related.length) {
    const section = node("section", "module-section");
    section.append(node("h3","","Dossiers liés"));
    for (const row of related) section.append(linkTo(dossierRoute(row), row.Nom || "Dossier", "module-list-link", row.id));
    detail.append(section);
  }
  appendDocuments(detail, data.Documents.filter(item => item.Bien === record.id && !item.Dossier));
  return detail;
}

function bpuPage(root, id, view) {
  const ids = new Set(view.dossiers.map(row => row.id));
  const rows = data.Controles_BPU.filter(row => ids.has(row.Dossier));
  workspaceIntro(root, "bpu", "Contrôles des devis", "Connexion à venir. Les contrôles saisis dans Grist se consultent ici.",
    [nativeAction("bpu", "Gérer les contrôles dans Grist")]);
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
        const entry = linkTo("maintenance", "", "event", passage.Dossier || 0);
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
