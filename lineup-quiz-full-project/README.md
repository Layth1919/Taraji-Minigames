# Lineup Quiz

Mini-game web statique : HTML, CSS et JavaScript sans framework ni build.

## Fichiers de données

- `matches.json` : les matches, formations et compositions. Le jeu attend 11 joueurs par match.
- `liste.json` : un tableau JSON de noms utilisés pour l'autocomplétion.
- Les joueurs visibles au départ sont sélectionnés par le jeu selon le mode ; ils ne sont pas définis dans `matches.json`.

## Firebase Realtime Database

Le projet de base utilise déjà le projet Firebase `bingo-tn` dans `firebase.js`. Garde cette configuration si tu utilises le même Firebase partagé.

1. Dans Firebase Console, ouvre le projet `bingo-tn`.
2. Va dans **Security > Authentication > Sign-in method** et active **Anonymous**.
3. Ouvre **Realtime Database**. Crée la base si elle n'existe pas déjà dans ce projet.
4. Dans **Realtime Database > Security Rules**, ajoute le bloc `lineupguessRooms` fourni dans `database.rules.json` à l'intérieur de l'objet `rules` existant.
5. Ne supprime pas les règles des autres mini-games. Publie les règles après avoir ajouté ce nouveau bloc.

Pour tester une partie online, ouvre le site dans deux sessions avec deux identifiants anonymes différents (par exemple un navigateur normal et une fenêtre privée). Le score et le nombre de joueurs trouvés sont synchronisés ; les réponses et les tentatives individuelles ne sont pas envoyées à l'adversaire.

## GitHub Pages

1. Ouvre le dépôt GitHub et choisis **Add file > Upload files**.
2. Envoie tous les fichiers du ZIP à la racine du dépôt, en conservant les noms et la casse.
3. Va dans **Settings > Pages**.
4. Choisis la branche et le dossier racine (`/root`), puis sauvegarde.
5. Ouvre l'adresse publiée en HTTPS et fais `Ctrl + F5` après le déploiement.

Le Daily garde la progression et le streak dans le stockage local du navigateur. Effacer les données du site efface aussi cette progression locale.

## Limite à connaître

Les fichiers JSON sont servis au navigateur avec le site statique. Un visiteur qui inspecte les fichiers du site peut donc voir la composition du match. Firebase protège les mises à jour de score, mais ce montage statique ne fournit pas une validation anti-triche côté serveur.
