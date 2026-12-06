# Appli d'entraînement aux dames internationales (usage personnel)

Un seul utilisateur : Axel (Alexandre). Pas de multijoueur, pas de distribution. PC + téléphone (PWA), données synchronisées via Supabase.
Langue de l'interface et des réponses : français.

## But
Jouer contre un moteur à plusieurs niveaux, recevoir des conseils après partie, faire des exercices ciblés, suivre sa progression.
Faiblesse à corriger : il joue des coups qui « ont l'air bons » sans vérifier la réponse adverse, et se fait prendre trop tôt.

## Règles du jeu (à implémenter et TESTER en premier)
- Damier 10x10, 50 cases numérotées. Case sombre si (r+c)%2===1 ; numéro = r*5 + floor(c/2) + 1 (1 en haut à gauche, 46 en bas à gauche pour les Blancs).
- Prise obligatoire ET prise majoritaire obligatoire. Dames volantes. Pions prennent en avant et en arrière.
- Une prise multiple ne passe pas deux fois sur la même pièce adverse ; les pièces prises sont retirées en fin de rafle.
- Écrire une suite de tests automatisés (positions connues, rafles multiples, promotion) AVANT toute interface.

## Moteur
- Évaluation + alpha-bêta côté client (Web Worker). Niveaux = profondeur de recherche + bruit : Facile / Moyen / Difficile.
- Risque principal du projet. Option : moteur open source existant (ex. Scan) en WASM, licence et faisabilité NON vérifiées.

## Coaching (priorité CORE)
- Trois modes de partie : libre (aucune aide), coachée, et bilan de fin de partie.
- Partie coachée : après chaque coup du joueur, un retour court généré PAR LE MOTEUR (modèles de phrases + évaluation : pion laissé sans appui, prise adverse évitée ou non, meilleur coup). Instantané, gratuit, sans Claude.
- Bilan de fin de partie : « bien joué » (coups proches du meilleur, prises adverses évitées) et « à revoir » (coups instinctifs), puis explication détaillée par Claude une fois par partie.
- Ne pas appeler Claude à chaque coup : trop lent et trop coûteux.

## Analyse après partie
- Le moteur détecte les coups instinctifs (perte d'évaluation importante par rapport au meilleur coup).
- Claude explique ces coups en français, uniquement à la demande, uniquement pour les erreurs détectées.
- Appel à l'API Claude depuis une Supabase Edge Function. La clé n'est JAMAIS dans le navigateur. API payée à l'usage (séparée de l'abonnement Claude) : plafond de dépense à fixer dans la Console, et plafond mensuel affiché dans les réglages (exemple 5 €).

## Progression
- Niveau, XP, séries, stats (parties, victoires, nuls, défaites), compétences (Vision, Anticipation, Stratégie, Décision), erreurs fréquentes.
- IMPORTANT : tous les chiffres de la maquette sont des exemples. Les vraies valeurs viennent de l'analyse des parties.
- XP calculée côté serveur (pas modifiable depuis le navigateur). Pas de personnalisation d'apparence ni de récompenses cosmétiques : un seul style (marbre, pions or et noir).

## Design
Maquette : dossier design/. Écrans supplémentaires (PC) : Nouvelle partie, Analyse après partie, Académie, Historique, Profil et réglages. Pas de page d'apparence. Les .dc.html dans design/reference sont des sources de référence (ils nécessitent le runtime Design Components, ne pas les ouvrir directement). Écrans : Jeu PC, Progression PC, Jeu mobile, Progression mobile. Les captures sont à exporter depuis la page de maquette et à placer dans design/screens/.
Le design est défini par Axel : ne pas inventer d'autre direction artistique.
- Style : bordeaux et or, antique, marbre, fleurs d'hibiscus rouges.
- Couleurs : fond #14040A / #2B0A10, panneaux rgba(58,12,24,.82), or #C99A45 / #E8C676 / #F0D58E, texte #F1E6D6 / #E6D3BC, vert succès #86D9A0.
- Polices : Cinzel (titres) + Inter.
- Images dans design/assets : piece-or, piece-noir, marbre-clair (cases claires), marbre-bordeaux (cases sombres), decor-hall (fond), fleurs-bouquet, fleur-seule, guirlande (PNG transparents).
- PC : rail d'icônes 72 px à gauche, plateau central 640 px, panneau coach à gauche, niveau + compétences à droite.
- Mobile : plateau en haut, carte du coach (Indice / Annuler / Abandon), barre d'onglets Jouer / Académie / Coach / Progrès / Profil.

## Ordre de construction (ne pas passer à l'étape suivante si la précédente est instable)
1. Moteur de règles + tests automatisés.
2. Plateau jouable (humain contre humain local), prise obligatoire, historique, annuler.
3. Moteur IA, 3 niveaux.
4. Intégration du design (écrans Jeu PC et mobile).
5. Sauvegarde des parties + Supabase (auth, sync PC/téléphone) + PWA installable.
6. Analyse : détection des coups instinctifs.
7. Explications Claude. D'ABORD en mode « copier-coller » : l'appli génère un texte (position + coup joué + meilleur coup) que l'utilisateur colle dans sa conversation Claude, sans API ni coût. L'API (Edge Function, clé côté serveur, plafond de dépense) n'est ajoutée que si l'utilisateur le décide plus tard.
8. Progression (écrans Progression) avec vraies données.
9. Exercices ciblés générés à partir des erreurs réelles.

## Hors périmètre (FUTUR)
Multijoueur, boutique, cartes, économie complexe.

## Méthode
Tester chaque étape (règles, erreurs, sauvegarde, mobile, annulation) avant la suivante. Signaler honnêtement les idées inutiles ou trop complexes.
