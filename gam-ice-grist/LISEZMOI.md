# GAM → Grist · Stats ICE (version 0.3.0)

Extension Chrome qui lit l'édition « Stats ICE » de GAM et met à jour la table `ICE_Accueils` du document Grist « ICE - Programmation des contrôles ».

L'édition « Stats ICE » (`StatsIceDepartemental`) donne en une seule fois, pour les exercices choisis, une ligne par département de la région et une ligne « Total région ». L'extension n'a donc pas besoin de changer de département dans GAM.

Depuis la version 0.3.0, chaque lecture réussie laisse une trace dans Grist, même quand aucun chiffre ne change (voir « Trace des vérifications »).

Le rapport est découpé en pages d'environ 48 lignes (soit un peu plus de 4 exercices). Depuis la version 0.2.2, l'extension lit toutes les pages avec le bouton « Page suivante » du rapport et les recolle ; le journal indique le nombre de pages lues.

## Installation

1. Décompresser le dossier `gam-ice-grist` (ou le prendre dans le dépôt).
2. Dans Chrome, ouvrir `chrome://extensions`, activer le **mode développeur** (en haut à droite).
3. Cliquer sur **Charger l'extension non empaquetée** et choisir le dossier. Pour une mise à jour : bouton **Actualiser** de l'extension.
4. Épingler l'icône « GAM → Grist (Stats ICE) » dans la barre d'outils.

Si le mode développeur est bloqué sur le poste académique, il faudra passer par l'assistance informatique.

## Utilisation

1. Ouvrir GAM dans un onglet et se connecter.
2. Cliquer sur l'icône de l'extension : la page de l'outil s'ouvre.
3. **Section 2** : saisir la clé API Grist (Grist → Paramètres du profil → API), enregistrer, puis « Tester l'accès à la table ».
4. **Section 3** : choisir les exercices, puis « Lire la statistique ICE ». Le rapport met environ 10 secondes à s'afficher, une trentaine de secondes pour tous les exercices (3 pages).
5. **Section 4** : contrôler le tableau (lignes nouvelles en vert, modifiées en jaune avec l'ancienne valeur), puis « Écrire dans Grist ». L'outil relit Grist après l'écriture pour vérifier. Quand tout est identique, le bouton reste grisé et affiche « Rien à écrire : Grist est à jour ».

## Trace des vérifications (depuis 0.3.0)

À chaque comparaison réussie avec Grist (après une lecture de GAM, puis après chaque écriture), l'extension enregistre automatiquement :

- dans `ICE_Accueils`, la colonne **Vérifié le** (`Verifie_le`) des lignes identiques à GAM : date et heure de la dernière confirmation. Une ligne modifiée n'est datée qu'une fois écrite et revérifiée ;
- dans la table **`ICE_Synchros`** (journal des passages), une ligne par passage : date, type (« Lecture GAM » ou « Écriture dans Grist »), exercices lus, nombre de lignes lues, identiques, nouvelles, modifiées, écrites, version de l'extension et avertissements éventuels.

Ces deux écritures ne modifient aucun chiffre. Si elles échouent (table absente, droits insuffisants), le journal de l'outil le signale et la lecture continue.

## Contrôles

- Les colonnes sont repérées par leur libellé dans le rapport ; une ligne n'est retenue que si ses cinq comptages sont des nombres (une case vide vaut 0, comme dans le rapport).
- La somme des départements est comparée à la ligne « Total région » ; un écart est signalé dans le journal.
- Le journal signale les exercices demandés pour lesquels le rapport ne contient aucun accueil (normal pour un exercice futur, anormal pour un exercice passé).
- Essai du 27/11/2026 sur 2024/2025 et 2025/2026 : 20 lignes lues, totaux régionaux cohérents (7 625 et 7 649), aucune différence avec les valeurs déjà présentes dans Grist.
- Essai du 27/11/2026 sur tous les exercices (2016/2017 à 2028/2029) : 3 pages, 111 lignes (10 départements × 11 exercices + Moselle en 2027/2028), 12 totaux régionaux cohérents, aucune différence avec Grist. La version 0.2.1 ne lisait que la première page (44 lignes).

## Ce que fait l'extension, et ce qu'elle ne fait pas

- Elle agit uniquement dans votre session GAM, avec vos droits, comme la page « Éditions » de GAM : préparation de l'édition, choix des exercices, « Afficher le rapport ».
- Elle n'écrit rien dans GAM et ne change pas le département affiché.
- Dans Grist, elle ne fait que créer ou mettre à jour des lignes, repérées par le couple **Exercice + Département**, et ajouter des lignes au journal des passages. Elle ne supprime rien. Colonnes écrites dans `ICE_Accueils` : `Avec_hebergement`, `Scoutisme`, `ASH_Jeunes`, `ASH_Loisirs`, `ASH_Periscolaire`, `Source` (sur clic du bouton) et `Verifie_le` (à chaque vérification).
- Elle ne lit que des chiffres agrégés, sans donnée nominative.
- La clé API Grist reste dans ce navigateur (stockage local de l'extension).

## En cas de problème

Cliquer sur **Copier le diagnostic** et transmettre le texte copié (il ne contient que le tableau chiffré du rapport).

## Étape suivante prévue

Rafraîchir de la même façon la liste des visites de contrôle (`ListeVisitesDeControle`), dont dépendent les colonnes Visites et Taux de contrôle de `ICE_Accueils`.
