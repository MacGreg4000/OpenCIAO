# Traductions à faire relire

Les textes de l'app mobile (`mobile/*.ts`) ont été écrits en français, puis traduits automatiquement
dans les 9 autres langues. Avant la mise en production, faire relire chaque langue par une personne
qui la parle (idéalement un ouvrier du chantier) :

| Langue | Fichier | Relu par | Date |
|---|---|---|---|
| Néerlandais | `mobile/nl.ts` | | |
| Anglais | `mobile/en.ts` | | |
| Roumain | `mobile/ro.ts` | | |
| Portugais | `mobile/pt.ts` | | |
| Polonais | `mobile/pl.ts` | | |
| Espagnol | `mobile/es.ts` | | |
| Italien | `mobile/it.ts` | | |
| Bulgare | `mobile/bg.ts` | | |
| Turc | `mobile/tr.ts` | | |

Points d'attention :
- le vocabulaire du pointage (« prikken », « pontaj », « odbicie », « fichar »…) doit être celui qu'on entend sur chantier ;
- les messages d'erreur doivent rester très courts et lisibles en plein soleil ;
- garder tels quels les mots IN / OUT et les variables entre `{{ }}`.

Le type `MessagesMobile` garantit que chaque langue a toutes les clés : une clé manquante casse la compilation.

## À relire aussi (lot 8)

Dans la même séance de relecture, pour chaque langue :
- **le guide d'une page** : `scripts/generer-guide.mts` (objet `GUIDE`). Le générer à nouveau avec
  `node_modules/.bin/tsx scripts/generer-guide.mts`, ce qui produit `apps/admin/public/guide.html`.
  Les mots en bleu viennent de l'app : ils changent tout seuls si `mobile/*.ts` change.
- **les textes des autorisations iOS** (fenêtres système : position, caméra, Face ID) : `apps/mobile/locales/*.json`.
  Les phrases caméra et Face ID sont nouvelles. Les autres reprennent `activation.positionTexte`,
  `rappels.explication` et `rappels.viePrivee`.
