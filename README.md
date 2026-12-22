# Nim P2P — Jeu de Nim en pair-à-pair

Projet ISI3195 : application web du jeu de Nim à deux joueurs, sans serveur ni base de données.
Les deux navigateurs se connectent directement avec PeerJS. Le stockage (profil, historique, classement) reste dans le navigateur.

## Équipe

| Rôle | Membre | GitHub |
|---|---|---|
| M1 — Coordinateur (socle, intégration, tests) | Basile | @TODO-M1 |
| M2 — Moteur & équité | | @TODO-M2 |
| M3 — Réseau & temps réel | | @TODO-M3 |
| M4 — UI/UX cœur | | @TODO-M4 |
| M5 — Parcours & compétition | | @TODO-M5 |
| M6 — Données & analyse | | @TODO-M6 |

## Lancer le projet

Il faut un serveur local (les modules ES et `crypto.subtle` ne marchent pas en `file://`).

```bash
python3 -m http.server 8000
```

Puis ouvrir `http://localhost:8000` dans deux navigateurs différents (ou deux profils), car `localStorage` est partagé entre les onglets d'un même navigateur.

Les tests sont dans `http://localhost:8000/tests/`.

```bash
bash scripts/check-conformite.sh
```

## Ce que contient le projet

- `js/app/` : configuration, routeur, état, bus d'événements, session, traductions
- `js/domain/` : règles du Nim, génération du plateau, empreintes SHA-256, score, rejeu, suspect, tableau de tournoi, bot
- `js/network/` : protocole, transport, PeerJS, horloge, heartbeat
- `js/controllers/` : salon, partie, arcade, tournoi, résultat, statistiques, replay
- `js/storage/` : sauvegarde locale et IndexedDB
- `js/ui/` et `css/` : pages et styles
- `locales/` : textes en français
- `vendor/` : PeerJS et Chart.js (copiés en local, pas de CDN)
- `tests/` : tests unitaires et scénarios

## Librairies

| Librairie | Version | Fichier | Licence |
|---|---:|---|---|
| PeerJS | 1.5.4 | `vendor/peerjs.min.js` | MIT |
| Chart.js | 4.4.9 | `vendor/chart.umd.js` | MIT |

Les deux bibliothèques sont copiées en local (aucune URL CDN à l'exécution). Le détail des versions est dans `vendor/VERSIONS.md`.

## Contraintes respectées

- JavaScript natif en modules ES, sans framework.
- CSS écrit à la main, sans thème externe.
- PeerJS uniquement pour le P2P (aucun appel direct à `RTCPeerConnection`).
- Chart.js uniquement pour les graphiques.
- Web Crypto pour les empreintes.
- Aucun `fetch` ni `XMLHttpRequest` dans l'application : les textes sont des modules JS, les fichiers passent par `File`/`Blob` et les téléchargements par `URL.createObjectURL`.
- Pas de script inline dans `index.html` (CSP).

En cours, on a vu AJAX avec `XMLHttpRequest`, mais le sujet interdit les appels réseau applicatifs : toute la communication passe par PeerJS.

## Fonctionnalités

- Salon privé avec code, rôles hôte / invité / spectateur (le spectateur suit les coups en direct).
- Démarrage de partie avec engagement-révélation (commit-reveal) de la graine.
- Partie en temps réel : coups vérifiés par chaîne d'empreintes, chrono, Joker.
- Score local, écran de fin, historique, classement, export/import de parties (JSON et CSV).
- Rejeu d'une partie coup par coup avec vérification des empreintes.
- Arcade contre un adversaire simulé (repli local), tournoi à 4, 8 ou 16 joueurs (création, inscriptions, arbre).
- Textes en français, thèmes clair/sombre.

## Tests

- `tests/index.html` dans le navigateur : 123 tests.
- `tests/runner.js` peut aussi tourner sous Node avec un petit script.
- `scripts/check-conformite.sh` vérifie l'absence de WebRTC direct, de `fetch`/XHR, d'import dynamique, de CDN et de scripts inline.

## Démo

1. Créer un salon dans le navigateur A.
2. Rejoindre avec le code dans le navigateur B.
3. Lancer la partie et jouer jusqu'à l'écran de fin.
4. Montrer le rejeu, l'historique, le classement, l'arcade et un tournoi à 4.

Prévoir un partage de connexion : si le réseau bloque le serveur de signalisation PeerJS, la connexion échoue.

## Limites connues (état au 22 déc. 2026)

- **Tournoi** : la création, les inscriptions, le tirage de l'arbre et l'affectation des matchs fonctionnent entre navigateurs. Le lancement automatique des parties et la remontée des résultats au bracket restent à brancher.
- **Arcade en ligne** : le défi entre deux pairs n'est pas encore relié à l'interface ; le repli contre l'adversaire simulé et la carte fonctionnent.
- **Pause / reprise / forfait sur déconnexion** : les méthodes existent dans le contrôleur de partie, mais ne sont pas encore accessibles depuis l'interface ; l'abandon et le chrono automatique fonctionnent.
- **Réglages** : le thème est appliqué et conservé ; le style des bâtonnets et les sons sont enregistrés mais pas encore exploités par les vues.
- **Validation réelle** : salon à 2 joueurs + spectateur en direct, partie complète, écran de fin, rejeu JSON, tableau de bord, arcade contre le bot et absence de débordement horizontal sur les pages principales (390/768/1280) ont été vérifiés dans Chrome headless avec plusieurs profils. La recette complète sur 3 navigateurs, 2 appareils et 2 réseaux reste à faire, ainsi que les essais tournoi et pause/reprise de bout en bout.
