// Tests de la comparaison avec Grist et de la ligne du journal des passages (version 0.3.0).
const assert = require("assert");
const ICE = require(process.argv[2]);

const L = (ex, dep, v) => ({ Exercice: ex, Departement: dep, Avec_hebergement: v[0], Scoutisme: v[1], ASH_Jeunes: v[2], ASH_Loisirs: v[3], ASH_Periscolaire: v[4] });
const G = (id, ex, dep, v) => ({ id, fields: { Exercice: ex, Departement: dep, Avec_hebergement: v[0], Scoutisme: v[1], ASH_Jeunes: v[2], ASH_Loisirs: v[3], ASH_Periscolaire: v[4] } });

const lues = [
  L("2025/2026", "08", [146, 21, 6, 111, 114]),   // identique
  L("2025/2026", "10", [170, 28, 1, 101, 156]),   // modifiée (scoutisme)
  L("2026/2027", "08", [5, 2, 5, 77, 113]),       // nouvelle
  L("2026/2027", "57", [23, 22, 0, 281, 469])     // case vide dans Grist ≠ 0
];
const index = {
  "2025/2026|08": G(91, "2025/2026", "08", [146, 21, 6, 111, 114]),
  "2025/2026|10": G(92, "2025/2026", "10", [170, 27, 1, 101, 156]),
  "2026/2027|57": G(109, "2026/2027", "57", [23, 22, null, 281, 469])
};

// 1. Classement des lignes.
const comp = ICE.comparerAvecGrist(lues, index);
assert.deepStrictEqual(comp.identiques.map((x) => x.avant.id), [91]);
assert.deepStrictEqual(comp.modifiees.map((x) => x.avant.id), [92, 109]);
assert.deepStrictEqual(comp.nouvelles.map((x) => x.ligne.Departement), ["08"]);
assert.strictEqual(comp.nouvelles[0].avant, null);

// 2. Valeurs Grist : vide → null, texte numérique → nombre.
assert.strictEqual(ICE.valeurGrist(""), null);
assert.strictEqual(ICE.valeurGrist(undefined), null);
assert.strictEqual(ICE.valeurGrist("12"), 12);

// 3. Ligne du journal : date en secondes, exercices triés et dédoublonnés, comptes.
const date = new Date("2026-11-27T22:50:00Z");
const j = ICE.ligneJournal({ type: "Lecture GAM", date, lues, comparaison: comp, ecrites: 0, version: "0.3.0", remarques: ["a", "b"] });
assert.deepStrictEqual(j, {
  Date: 1795819800, Type: "Lecture GAM", Exercices: "2025/2026, 2026/2027",
  Lues: 4, Identiques: 1, Nouvelles: 1, Modifiees: 2, Ecrites: 0, Version: "0.3.0", Remarques: "a ; b"
});

// 4. Après une écriture, tout est identique et le nombre de lignes écrites est repris.
const indexApres = {};
lues.forEach((l, k) => { indexApres[l.Exercice + "|" + l.Departement] = { id: 200 + k, fields: { ...l } }; });
const apres = ICE.comparerAvecGrist(lues, indexApres);
assert.strictEqual(apres.identiques.length, 4);
const j2 = ICE.ligneJournal({ type: "Écriture dans Grist", date, lues, comparaison: apres, ecrites: 3 });
assert.strictEqual(j2.Ecrites, 3);
assert.strictEqual(j2.Version, "");
assert.strictEqual(j2.Remarques, "");

console.log("4 tests réussis");
