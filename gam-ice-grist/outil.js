/* Page de l'outil : lecture dans GAM, comparaison avec Grist, écriture des chiffres sur demande.
   Chaque comparaison réussie est tracée dans Grist : date de vérification des lignes identiques
   (colonne Verifie_le) et une ligne dans le journal des passages (table ICE_Synchros). */
"use strict";

const DEFAUTS = {
  gristUrl: "https://drajes.getgrist.com",
  docId: "wGBmTgkpqgkm",
  table: "ICE_Accueils",
  apiKey: ""
};
const GAM_URL = "https://gam.in.phm.education.gouv.fr/*";
const COLONNES_REQUISES = ["Exercice", "Departement", "Source", ...ICE.CHAMPS.map((c) => c.id)];
const COL_VERIF = "Verifie_le";         // date de dernière vérification, dans la table des accueils
const TABLE_JOURNAL = "ICE_Synchros";   // journal des passages de l'extension

const $ = (id) => document.getElementById(id);
let lues = [];        // lignes lues dans GAM
let aEcrire = [];     // lignes nouvelles ou modifiées par rapport à Grist
let diagnostic = {};
let remarques = [];   // avertissements de la dernière lecture, repris dans le journal des passages

// ---------- utilitaires ----------
function echapper(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function journal(message, type) {
  const li = document.createElement("li");
  li.textContent = new Date().toLocaleTimeString("fr-FR") + " — " + message;
  if (type) li.className = type;
  $("journal").appendChild(li);
  li.scrollIntoView({ block: "nearest" });
}

function verrouiller(oui) {
  for (const id of ["btnEtat", "btnLire", "btnTesterGrist", "btnEnregistrer"]) $(id).disabled = oui;
  $("btnEcrire").disabled = oui || !aEcrire.length;
}

function exercicesDeReference() {
  const d = new Date();
  const y = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; // exercice du 1er septembre au 31 août
  return { cours: y + "/" + (y + 1), precedent: (y - 1) + "/" + y };
}

function exercicesVoulus() {
  const { cours, precedent } = exercicesDeReference();
  const choix = document.querySelector("input[name=exercices]:checked").value;
  if (choix === "tous") return "tous";
  return choix === "cours" ? [cours] : [precedent, cours];
}

async function config() {
  const stockee = await chrome.storage.local.get(Object.keys(DEFAUTS));
  return { ...DEFAUTS, ...stockee };
}

// ---------- GAM ----------
async function ongletGam() {
  const onglets = await chrome.tabs.query({ url: GAM_URL });
  if (!onglets.length) throw new Error("Aucun onglet GAM ouvert : ouvrez GAM et connectez-vous.");
  return onglets.find((o) => o.active) || onglets[0];
}

async function gam(cmd, arg) {
  const onglet = await ongletGam();
  const [r] = await chrome.scripting.executeScript({
    target: { tabId: onglet.id },
    world: "MAIN",
    func: gamCommand,
    args: [cmd, arg === undefined ? null : arg]
  });
  const v = r && r.result;
  if (!v) throw new Error("GAM n'a pas répondu (onglet en cours de chargement ?).");
  if (v.erreur) throw new Error(v.erreur);
  return v;
}

async function verifierGam() {
  const etat = await gam("etat");
  const p = $("etatGam");
  if (!etat.connecte) {
    p.textContent = "Non connecté : reconnectez-vous dans l'onglet GAM.";
    p.className = "etat erreur";
    throw new Error("Vous n'êtes pas connecté à GAM.");
  }
  p.textContent = "Connecté à GAM (département affiché : " + etat.courant + ").";
  p.className = "etat ok";
  return etat;
}

// ---------- Grist ----------
async function grist(chemin, options) {
  const c = await config();
  if (!c.apiKey) throw new Error("Clé API Grist manquante (section 2).");
  const url = c.gristUrl.replace(/\/+$/, "") + "/api/docs/" + encodeURIComponent(c.docId) + chemin;
  const r = await fetch(url, {
    ...(options || {}),
    headers: { "Authorization": "Bearer " + c.apiKey, "Content-Type": "application/json" }
  });
  const texte = await r.text();
  if (!r.ok) {
    const site = c.gristUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (/invalid api key/i.test(texte)) {
      throw new Error("Grist ne reconnaît pas la clé API. Elle doit venir du même service Grist que le document (" +
        site + ", et non grist.numerique.gouv.fr) : sur " + site + ", menu du profil → Paramètres du profil → API. " +
        "Collez-la entière, puis « Enregistrer ».");
    }
    if (r.status === 401 || r.status === 403) {
      throw new Error("Grist refuse l'accès : le compte de cette clé n'a pas les droits d'édition sur le document " + c.docId + ".");
    }
    if (r.status === 404) throw new Error("Document ou table introuvable sur " + site + " (vérifiez l'identifiant du document et le nom de la table).");
    throw new Error("Grist " + r.status + " : " + texte.slice(0, 200));
  }
  return texte ? JSON.parse(texte) : {};
}

async function tableGrist() {
  return encodeURIComponent((await config()).table);
}

async function testerGrist() {
  const data = await grist("/tables/" + (await tableGrist()) + "/columns");
  const ids = data.columns.map((c) => c.id);
  const manquantes = COLONNES_REQUISES.filter((c) => !ids.includes(c));
  if (manquantes.length) throw new Error("Colonnes absentes de la table : " + manquantes.join(", "));
  return ids.length;
}

async function lignesGrist(codes) {
  const filtre = encodeURIComponent(JSON.stringify({ Departement: codes }));
  const data = await grist("/tables/" + (await tableGrist()) + "/records?filter=" + filtre);
  const index = {};
  for (const r of data.records) index[r.fields.Exercice + "|" + r.fields.Departement] = { id: r.id, fields: r.fields };
  return index;
}

// ---------- lecture ----------
async function lire() {
  verrouiller(true);
  lues = [];
  aEcrire = [];
  remarques = [];
  diagnostic = { date: new Date().toISOString(), version: chrome.runtime.getManifest().version };
  $("resultat").innerHTML = "<p class='aide'>Lecture en cours (le rapport peut mettre une minute à s'afficher)…</p>";
  try {
    await verifierGam();
    const voulus = exercicesVoulus();
    journal("Lecture de la statistique ICE, exercices : " + (voulus === "tous" ? "tous" : voulus.join(", ")) + "…");
    const res = await gam("statsIce", { exercices: voulus });
    const it = ICE.lireRapport(res, null, voulus === "tous" ? null : voulus);
    lues = it.lignes;
    const parExercice = {};
    for (const l of it.lignes) parExercice[l.Exercice] = (parExercice[l.Exercice] || 0) + 1;
    Object.assign(diagnostic, {
      exercicesDisponibles: res.exercicesDisponibles, exercicesDemandes: res.exercicesDemandes,
      nbPages: res.nbPages, pagesNonAlignees: res.pagesNonAlignees,
      disposition: it.disposition, correspondances: it.correspondances,
      avertissements: it.avertissements, erreurs: it.erreurs, nbLignes: it.lignes.length,
      lignesParExercice: parExercice,
      grilles: (res.grilles || []).slice(0, 4).map((g) => g.slice(0, 40)),
      texte: (res.texte || "").slice(0, 1500)
    });
    if (res.nbPages) journal("Rapport GAM lu sur " + res.nbPages + " page(s).");
    if (res.pagesNonAlignees) {
      journal("Certaines pages du rapport n'ont pas la même disposition que la première : vérifiez le tableau avant d'écrire.", "erreur");
    }
    if (voulus !== "tous") {
      const absents = voulus.filter((e) => !(res.exercicesDisponibles || []).includes(e));
      if (absents.length) journal("Exercice(s) absent(s) de GAM : " + absents.join(", ") + ".", "erreur");
    }
    const sansLigne = (res.exercicesDemandes || []).filter((e) => !parExercice[e]);
    if (sansLigne.length) journal("Aucun accueil dans le rapport pour : " + sansLigne.join(", ") + ".");
    (it.avertissements || []).forEach((a) => journal(a, "erreur"));
    it.erreurs.forEach((e) => journal(e, "erreur"));
    remarques = [...(it.avertissements || []), ...it.erreurs];
    if (res.pagesNonAlignees) remarques.unshift("Pages du rapport de dispositions différentes.");
    const nbEx = new Set(it.lignes.map((l) => l.Exercice)).size;
    const nbDep = new Set(it.lignes.map((l) => l.Departement)).size;
    journal(it.lignes.length + " ligne(s) lue(s) : " + nbEx + " exercice(s), " + nbDep + " département(s)" +
      (it.controles ? " ; total régional contrôlé pour " + it.controles + " exercice(s)." : "."),
      it.lignes.length ? "ok" : "erreur");
    await comparer({ type: "Lecture GAM", ecrites: 0 });
  } catch (e) {
    journal(e.message, "erreur");
    if (!lues.length) $("resultat").innerHTML = "<p class='aide'>Aucune donnée lue.</p>";
  } finally {
    verrouiller(false);
  }
}

// ---------- comparaison avec Grist ----------
// contexte : { type: "Lecture GAM" | "Écriture dans Grist", ecrites: nombre de lignes envoyées }
async function comparer(contexte) {
  aEcrire = [];
  if (!lues.length) {
    $("resultat").innerHTML = "<p class='aide'>Aucune ligne exploitable. Voir le journal.</p>";
    return;
  }
  let index = null;
  try {
    index = await lignesGrist([...new Set(lues.map((l) => l.Departement))]);
  } catch (e) {
    journal("Comparaison avec Grist impossible : " + e.message, "erreur");
  }
  const comp = index ? ICE.comparerAvecGrist(lues, index) : null;
  const cle = (l) => l.Exercice + "|" + l.Departement;
  const etats = {};
  if (comp) {
    comp.nouvelles.forEach((x) => { etats[cle(x.ligne)] = { etat: "nouvelle ligne", classe: "nouveau", avant: null }; });
    comp.modifiees.forEach((x) => { etats[cle(x.ligne)] = { etat: "modifiée", classe: "modifie", avant: x.avant.fields }; });
    comp.identiques.forEach((x) => { etats[cle(x.ligne)] = { etat: "identique", classe: "", avant: x.avant.fields }; });
    aEcrire = lues.filter((l) => etats[cle(l)].classe);
  }
  const entete = "<tr><th>Département</th><th>Exercice</th>" +
    ICE.CHAMPS.map((c) => "<th>" + echapper(c.libelle) + "</th>").join("") + "<th>État</th></tr>";
  const corps = lues.map((l) => {
    const e = etats[cle(l)] || { etat: "non comparé", classe: "", avant: null };
    const avant = e.avant;
    const cellules = ICE.CHAMPS.map((c) => {
      const diff = avant && ICE.valeurGrist(avant[c.id]) !== l[c.id];
      return "<td>" + echapper(l[c.id]) +
        (diff ? "<span class='avant'>avant : " + echapper(avant[c.id] == null ? "vide" : avant[c.id]) + "</span>" : "") +
        "</td>";
    }).join("");
    return "<tr class='" + e.classe + "'><td>" + echapper(l.Departement) + "</td><td>" + echapper(l.Exercice) +
      "</td>" + cellules + "<td>" + e.etat + "</td></tr>";
  }).join("");
  const resume = comp
    ? aEcrire.length + " ligne(s) à écrire sur " + lues.length + " lue(s) (" + comp.identiques.length + " identique(s))."
    : lues.length + " ligne(s) lue(s) ; comparaison avec Grist indisponible.";
  $("resultat").innerHTML = "<p>" + resume + "</p><table>" + entete + corps + "</table>";
  const btn = $("btnEcrire");
  if (aEcrire.length) btn.textContent = "Écrire " + aEcrire.length + " ligne(s) dans Grist";
  else btn.textContent = comp ? "Rien à écrire : Grist est à jour" : "Écrire dans Grist";
  btn.disabled = !aEcrire.length;
  if (comp) await tracer(contexte, comp);
}

// Trace du passage dans Grist. Une erreur ici est signalée mais n'interrompt pas la lecture.
async function tracer(contexte, comp) {
  const date = new Date();
  const table = await tableGrist();
  const maj = comp.identiques.map((x) => ({ id: x.avant.id, fields: { [COL_VERIF]: Math.round(date.getTime() / 1000) } }));
  try {
    for (let i = 0; i < maj.length; i += 100) {
      await grist("/tables/" + table + "/records", {
        method: "PATCH",
        body: JSON.stringify({ records: maj.slice(i, i + 100) })
      });
    }
    if (maj.length) {
      journal(maj.length + " ligne(s) identique(s) à GAM : date de vérification mise à jour dans Grist (" +
        date.toLocaleString("fr-FR") + ").", "ok");
    }
  } catch (e) {
    journal("Date de vérification non enregistrée dans Grist (colonne " + COL_VERIF + ") : " + e.message, "erreur");
  }
  try {
    const fields = ICE.ligneJournal({
      type: contexte.type, date, lues, comparaison: comp, ecrites: contexte.ecrites,
      version: chrome.runtime.getManifest().version, remarques
    });
    await grist("/tables/" + encodeURIComponent(TABLE_JOURNAL) + "/records", {
      method: "POST",
      body: JSON.stringify({ records: [{ fields }] })
    });
    journal("Passage ajouté au journal des passages (table " + TABLE_JOURNAL + ").", "ok");
  } catch (e) {
    journal("Journal des passages non mis à jour (table " + TABLE_JOURNAL + ") : " + e.message, "erreur");
  }
}

// ---------- écriture ----------
async function ecrire() {
  if (!aEcrire.length) return;
  verrouiller(true);
  try {
    await testerGrist();
    const source = "GAM – extension (synchro du " + new Date().toLocaleDateString("fr-FR") + ")";
    const records = aEcrire.map((l) => {
      const fields = { Source: source };
      for (const c of ICE.CHAMPS) fields[c.id] = l[c.id];
      return { require: { Exercice: l.Exercice, Departement: l.Departement }, fields };
    });
    const table = await tableGrist();
    for (let i = 0; i < records.length; i += 100) {
      await grist("/tables/" + table + "/records", {
        method: "PUT",
        body: JSON.stringify({ records: records.slice(i, i + 100) })
      });
    }
    journal(records.length + " ligne(s) envoyée(s) à Grist. Vérification…", "ok");
    await comparer({ type: "Écriture dans Grist", ecrites: records.length });
    if (aEcrire.length) journal("Vérification : " + aEcrire.length + " ligne(s) encore différente(s) dans Grist.", "erreur");
    else journal("Vérification : Grist est à jour pour toutes les lignes lues.", "ok");
  } catch (e) {
    journal("Écriture interrompue : " + e.message, "erreur");
  } finally {
    verrouiller(false);
  }
}

// ---------- initialisation ----------
async function initialiser() {
  const { cours, precedent } = exercicesDeReference();
  document.querySelectorAll(".exCours").forEach((e) => { e.textContent = cours; });
  document.querySelectorAll(".exPrec").forEach((e) => { e.textContent = precedent + " et " + cours; });

  const c = await config();
  for (const k of Object.keys(DEFAUTS)) $(k).value = c[k];

  // Enregistre les champs ; la clé est nettoyée (espaces, guillemets, « Bearer » collés par mégarde).
  async function enregistrer() {
    const valeurs = {};
    for (const k of Object.keys(DEFAUTS)) valeurs[k] = $(k).value.trim();
    valeurs.apiKey = valeurs.apiKey.replace(/^bearer\s+/i, "").replace(/[\s"'«»​-‍﻿]/g, "");
    valeurs.gristUrl = valeurs.gristUrl.replace(/\/+$/, "");
    $("apiKey").value = valeurs.apiKey;
    await chrome.storage.local.set(valeurs);
  }

  $("btnEnregistrer").addEventListener("click", async () => {
    await enregistrer();
    $("etatGrist").textContent = "Paramètres enregistrés.";
    $("etatGrist").className = "etat ok";
  });

  $("btnTesterGrist").addEventListener("click", async () => {
    try {
      await enregistrer(); // teste toujours la clé affichée, même si « Enregistrer » a été oublié
      const n = await testerGrist();
      $("etatGrist").textContent = "Accès à la table vérifié (" + n + " colonnes).";
      $("etatGrist").className = "etat ok";
    } catch (e) {
      $("etatGrist").textContent = e.message;
      $("etatGrist").className = "etat erreur";
    }
  });

  $("btnEtat").addEventListener("click", () => verifierGam().catch((e) => journal(e.message, "erreur")));
  $("btnLire").addEventListener("click", () => lire());
  $("btnEcrire").addEventListener("click", ecrire);
  $("btnDiag").addEventListener("click", async () => {
    await navigator.clipboard.writeText(JSON.stringify(diagnostic, null, 1));
    journal("Diagnostic copié dans le presse-papiers.", "ok");
  });

  verifierGam().catch(() => {});
}

initialiser();
