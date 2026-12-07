# Mesures du moteur (étape 1 du brief V2)

Mesuré le 6 décembre 2026 sur le PC d'Axel. 20 parties par duel, couleurs alternées (10 avec les Blancs, 10 avec les Noirs).
Une partie se termine par une victoire, ou par une nulle selon les règles officielles (triple répétition, 25 coups de dames, finales 16/5 coups).

Pour relancer un duel :

```
BENCH=moyen:facile GAMES=20 OUT=mesures.jsonl npx vitest run tests/levels.bench.test.ts
```

## Réglages mesurés (inchangés)

| Niveau | Profondeur | Temps max | Choix parmi les coups à moins de | Coup au hasard |
|---|---|---|---|---|
| Facile | 2 demi-coups | 0,4 s | 1,2 pion du meilleur | 10 % des coups |
| Moyen | 4 demi-coups | 1 s | 0,35 pion du meilleur | jamais |
| Difficile | jusqu'à 20 | 1,5 s | toujours le meilleur | jamais |

## Résultats

| Duel (A contre B) | Victoires A | Nuls | Victoires B | Score A (nul = ½) | Coups par partie | Pièces perdues par A | Temps par coup de A |
|---|---|---|---|---|---|---|---|
| Facile contre aléatoire | 20 | 0 | 0 | 100 % | 40 | 9,1 | 5 ms |
| Moyen contre aléatoire | 20 | 0 | 0 | 100 % | 37 | 8,2 | 90 ms |
| Difficile contre aléatoire | 20 | 0 | 0 | 100 % | 35 | 7,0 | 1,0 s |
| Moyen contre Facile | 20 | 0 | 0 | 100 % | 46 | 10,6 | 97 ms |
| Difficile contre Facile | 20 | 0 | 0 | 100 % | 42 | 9,7 | 1,0 s |
| Difficile contre Moyen | 19 | 1 | 0 | 98 % | 56 | 14,1 | 1,2 s |

Cibles du brief : Moyen bat Facile ≥ 80 % (mesuré 100 %), Difficile bat Moyen ≥ 80 % (mesuré 95 % de victoires),
chacun écrase l'aléatoire (20/20 pour les trois). **Atteintes sans changer les réglages.**

Plus le niveau est fort, plus il gagne vite contre l'aléatoire et moins il perd de pièces (35 coups et 7 pièces pour Difficile,
40 coups et 9 pièces pour Facile). Une partie gagnée demande de prendre les 20 pièces adverses (ou de les bloquer), d'où au moins
une trentaine de coups même contre un joueur au hasard.

## Positions connues

`tests/engineKnown.test.ts` : 11 positions (prise obligatoire, prise majoritaire, choix d'arrivée d'une rafle, combinaison,
dame volante, finales simples). La recherche du coach (profondeur 8) et le niveau Difficile trouvent le bon coup dans les 11.
Le niveau Moyen est testé sur 10 tirages dans 8 positions et les réussit toutes ; les 3 finales demandent de voir plus loin que ses 4 demi-coups (sur « la dame ne se met pas en prise », il se trompe parfois : c'est voulu, c'est un niveau intermédiaire).
Quand un coup tentant est mauvais, le bilan le classe « à revoir » et propose le bon.

## Limite connue

Difficile réfléchit 1,5 s maximum : sur un téléphone plus lent, il voit moins loin et joue un peu moins bien qu'ici.

## Mesures du 7 décembre 2026 (étape 1 V3, après plafonnement du temps à 1,5 s)

20 parties par duel, couleurs alternées, mêmes réglages de niveaux. Facile et Moyen respectent désormais le plafond de temps (approfondissement progressif).

| Duel (A contre B) | V – N – D de A | Victoires de A | Temps moyen par coup de A | Coup le plus long de A |
|---|---|---|---|---|
| Facile contre aléatoire | 20-0-0 | 100 % | 6,5 ms | 36 ms |
| Moyen contre aléatoire | 20-0-0 | 100 % | 145 ms | 823 ms |
| Difficile contre aléatoire | 20-0-0 | 100 % | 1,0 s | 1 580 ms |
| Moyen contre Facile | 20-0-0 | 100 % | 158 ms | 873 ms |
| Difficile contre Facile | 20-0-0 | 100 % | 1,07 s | 1 560 ms |
| Difficile contre Moyen | 19-0-1 | 95 % | non fiable | non fiable |

Difficile dépasse la limite de 1,5 s d'environ 5 % (la recherche vérifie l'horloge tous les 1 024 nœuds). La ligne de temps de Difficile contre Moyen est inexploitable (un coup chronométré à plus de 900 s : machine en pause pendant la mesure) ; le score 19-0-1 reste valable.
