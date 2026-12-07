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
