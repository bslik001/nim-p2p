# Nim P2P — Jeu de Nim en pair-à-pair

Projet ISI3195 : application web du jeu de Nim à deux joueurs, sans serveur ni base de données.
Les deux navigateurs se connectent directement avec PeerJS. Le stockage (profil, historique, classement) reste dans le navigateur.

## Équipe

| Rôle | Membre | GitHub |
|---|---|---|
| M1 — Coordinateur (socle, intégration, tests) | Basile | [@bslik001](https://github.com/bslik001) |
| M2 — Moteur & équité | Ramses | [@pharaonbk](https://github.com/pharaonbk) |
| M3 — Réseau & temps réel | Kenne | [@esteban99-prog](https://github.com/esteban99-prog) |
| M4 — UI/UX cœur | Tietcheu | [@tsamuelngalani-cell](https://github.com/tsamuelngalani-cell) |
| M5 — Parcours & compétition | Anthony | [@Tidalslayer](https://github.com/Tidalslayer) |
| M6 — Données & analyse | Derick | [@tchouatadg](https://github.com/tchouatadg) |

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
- `locales/` : textes en français et en anglais (modules ES)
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
- Partie en temps réel : coups vérifiés par chaîne d'empreintes, chrono, Joker, pause/reprise, abandon, reprise de session après rechargement et forfait sur déconnexion.
- Score local, écran de fin, historique filtré et paginé, classement, export/import de parties (JSON et CSV enrichi : métadonnées, configuration, catégories).
- Rejeu d'une partie coup par coup avec vérification des empreintes.
- Arcade : défi P2P via l'annuaire local et la signalisation entre pairs, repli contre un adversaire simulé, carte animée, progression sans double score.
- Tournoi à 4, 8 ou 16 joueurs : création, inscriptions, arbre en direct, salons de match, remontée et vérification des journaux, arbitrage des litiges, podium.
- Réglages : profil, thème clair/sombre, français/anglais, style des bâtonnets, sons, animations réduites, valeurs d'hôte, sauvegarde/import/restauration ; panneau de diagnostic (`Ctrl+Shift+D`).

## Tests

- `tests/index.html` dans le navigateur : 134 tests.
- `tests/runner.js` peut aussi tourner sous Node avec un petit script.
- `scripts/check-conformite.sh` vérifie l'absence de WebRTC direct, de `fetch`/XHR, d'import dynamique, de CDN et de scripts inline.

## Démo

1. Créer un salon dans le navigateur A.
2. Rejoindre avec le code dans le navigateur B.
3. Lancer la partie et jouer jusqu'à l'écran de fin.
4. Montrer le rejeu, l'historique, le classement, l'arcade et un tournoi à 4.

Prévoir un partage de connexion : si le réseau bloque le serveur de signalisation PeerJS, la connexion échoue.

## Limites connues (état au 22 déc. 2026)

- **Découverte des pairs** : le serveur de signalisation PeerJS public ne permet pas de lister les joueurs. L'annuaire Arcade est local et s'alimente par les salons rencontrés, les tournois et les échanges `DIR_SHARE` ; deux nouveaux joueurs sans référence commune se rabattent sur l'adversaire simulé.
- **Scores auto-déclarés** : les scores de l'annuaire et du classement ne sont pas vérifiés par un tiers.
- **Réseau** : la recette complète sur 3 navigateurs, 2 appareils et 2 réseaux physiques reste à faire ; un réseau qui bloque la signalisation PeerJS fait échouer la connexion (l'Arcade contre le bot reste disponible).
- **Tournoi** : le flux complet est validé à 4 joueurs ; les arbres 8 et 16 sont couverts par les tests unitaires mais pas encore joués de bout en bout dans 8 ou 16 navigateurs.
- **Partage réseau** : en cas de coupure simultanée des deux côtés, chaque navigateur applique localement la règle de forfait ; il n'y a pas de serveur pour arbitrer.
