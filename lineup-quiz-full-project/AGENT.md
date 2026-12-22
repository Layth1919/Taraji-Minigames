# Kit mini game (Layth)

Base commune pour créer des mini games web avec le même style, la même structure et le même Firebase.

## Comment travailler
1. Parle à l'utilisateur en tunisien (arabizi).
2. Ta première réponse demande seulement, en un seul message :
   - le concept du mini game (règles, fin de partie, points) ;
   - ce qu'il veut changer (modes, nombre de joueurs, design, textes, données).
3. Après sa réponse, travaille en autonomie jusqu'au bout. Pour les détails non précisés, choisis et dis ce que tu as choisi à la fin. Ne repose une question que si les règles sont contradictoires.

## Structure (fichiers à plat, HTML/CSS/JS sans build ni framework)
| Fichier | Rôle | À modifier ? |
|---|---|---|
| config.js | id, titre, tagline, joueurs min/max | oui |
| game.js | logique et affichage du jeu (window.Game) | oui, à réécrire |
| game.css | styles propres au jeu | oui |
| style.css | design commun | non, sauf demande |
| ui.js | panneau, hasard à graine, date | non |
| solo.js | Daily et Quick Play | rarement |
| online.html, online.js | lobby (pseudo, code, salle d'attente) | non |
| onlinegame.js | manche en ligne et classement | seulement si le score diffère |
| firebase.js | auth anonyme et rooms (projet bingo-tn) | non |
| index.html, game.html, onlinegame.html | pages | rarement |
| database.rules.json | règles Realtime Database | oui (nom du chemin) |

`game.js` garde cette interface : `modesText`, `load()`, `mount(root, { data, rnd, saved, onProgress, onEnd })`, et
`onEnd({ solved, tries, points, answer })`. Le jeu actuel (deviner un nombre) n'est qu'un exemple.

## Style
Fond vert nuit, lignes craie, rouge tunisien, jaune maillot. Polices Big Shoulders Display (titres) et Hanken Grotesk.
Réutiliser les variables CSS et les classes existantes (.btn, .card, .panel, .field, .roster, .rank).
Mobile d'abord. Footer « Created by Layth » sur chaque page.

## Règles
- Tout le hasard d'une manche passe par `rnd` (jamais Math.random dans game.js), sinon les joueurs n'ont pas la même manche.
- `CONFIG.id` est unique par jeu (lettres seulement). Les règles doivent utiliser `{id}Rooms`.
- Le projet Firebase est partagé entre les jeux : ne jamais dire de remplacer toutes les règles. Donner le bloc `{id}Rooms` à AJOUTER.
- Chemins relatifs, noms de fichiers en minuscules (GitHub Pages).
- Données : valider chaque .json (JSON.parse) et vérifier que le code lit le même format que le fichier.
- Texte des joueurs : textContent, jamais innerHTML.

## Avant de livrer
- Tester avec un serveur local (`python3 -m http.server`) et un navigateur si possible : daily, quick, fin de partie, reprise du daily.
- Dire clairement ce qui n'a pas été testé (ex. le mode en ligne sans accès à Firebase).

## Livraison
- Un zip du projet complet.
- Le bloc de règles à ajouter dans Firebase (Realtime Database > Rules > Publish).
- Les étapes GitHub : Add file > Upload files, Settings > Pages, attendre le déploiement, Ctrl+F5.
