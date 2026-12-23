# Nim P2P — Jeu de Nim en pair-à-pair

Projet ISI3195 réalisé par une équipe de six étudiants.

Nous avons développé une application web du jeu de Nim à deux joueurs, sans serveur applicatif ni base de données. Les deux navigateurs se connectent directement grâce à PeerJS, et les données personnelles (profil, historique, classement) restent stockées dans le navigateur.

## Équipe

| Rôle | Membre | GitHub |
|---|---|---|
| M1 — Coordinateur, socle et intégration | Basile | [@bslik001](https://github.com/bslik001) |
| M2 — Moteur du jeu et règles | Ramses | [@pharaonbk](https://github.com/pharaonbk) |
| M3 — Réseau et temps réel | Kenne | [@esteban99-prog](https://github.com/esteban99-prog) |
| M4 — Interface et expérience utilisateur | Tietcheu | [@tsamuelngalani-cell](https://github.com/tsamuelngalani-cell) |
| M5 — Accueil, arcade, tournois et réglages | Anthony | [@Tidalslayer](https://github.com/Tidalslayer) |
| M6 — Données, statistiques et sauvegarde | Derick | [@tchouatadg](https://github.com/tchouatadg) |

## Lancer le projet

Le projet utilise des modules ES et `crypto.subtle`, qui ne fonctionnent pas correctement en ouvrant directement le fichier en `file://`. Il faut donc un petit serveur local :

```bash
python3 -m http.server 8000
```

Ensuite, ouvrir `http://localhost:8000` dans deux navigateurs différents, ou dans deux profils distincts. C'est nécessaire car `localStorage` est partagé entre les onglets d'un même navigateur.

## Fonctionnalités

- Créer un salon avec un code, ou rejoindre un salon existant.
- Jouer en temps réel avec les rôles hôte, invité et spectateur.
- Utiliser le chrono, le Joker, la pause, la reprise ou l'abandon.
- Reprendre une partie en cours après un rechargement de page.
- Retrouver ses parties dans l'historique, consulter son classement local et revoir une partie coup par coup.
- Exporter et importer des parties aux formats JSON et CSV.
- Découvrir le mode arcade : défis entre joueurs ou partie contre un adversaire simulé.
- Organiser un tournoi à 4, 8 ou 16 joueurs avec un arbre, des salons de match et un podium.
- Régler son profil, le thème, la langue (français ou anglais), le style des bâtonnets, les sons et les animations.

## Organisation du code

- `js/app/` : configuration, routes, état, session et traductions
- `js/domain/` : règles du Nim, génération du plateau, score, empreintes, bot et tournoi
- `js/network/` : protocole, PeerJS, horloge et reconnexion
- `js/controllers/` : logique des salons, parties, tournois, arcade, statistiques et rejeu
- `js/ui/` : vues et composants de l'interface
- `js/storage/` : sauvegarde avec `localStorage` et IndexedDB
- `locales/` : textes en français et en anglais
- `css/` : styles de l'application
- `vendor/` : bibliothèques externes copiées en local
- `assets/` : ressources graphiques

## Choix techniques et contraintes

Le sujet imposait plusieurs contraintes que nous avons suivies :

- HTML, CSS et JavaScript natif avec des modules ES, sans framework.
- CSS écrit à la main, sans thème externe.
- PeerJS uniquement pour le pair-à-pair, sans appel direct à `RTCPeerConnection`.
- Chart.js uniquement pour les graphiques.
- Web Crypto pour calculer les empreintes.
- Aucun `fetch` ni `XMLHttpRequest` dans l'application : les fichiers passent par `File`, `Blob` et `URL.createObjectURL`.
- Aucun code JavaScript directement dans `index.html`.

Pour limiter la triche pendant une partie, les joueurs échangent un engagement sur la graine aléatoire avant de la révéler. Les coups sont ensuite vérifiés à l'aide d'une chaîne d'empreintes.

## Ce que nous avons appris

- Organiser un projet à six avec Git, des branches par membre et des fusions régulières.
- Utiliser les modules ES et les promesses avec `.then` plutôt que `async/await`.
- Comprendre le fonctionnement de PeerJS et de WebRTC, et gérer les connexions, les déconnexions et les spectateurs.
- Manipuler le DOM, `localStorage`, IndexedDB, Web Crypto et Chart.js.
- Déboguer une application qui doit fonctionner dans plusieurs navigateurs en même temps.

Le projet reste un projet étudiant : nous avons cherché à obtenir une application fonctionnelle et lisible, sans chercher à reproduire une architecture professionnelle trop lourde.

## Librairies

| Librairie | Version | Fichier | Licence |
|---|---:|---|---|
| PeerJS | 1.5.4 | `vendor/peerjs.min.js` | MIT |
| Chart.js | 4.4.9 | `vendor/chart.umd.js` | MIT |

Les deux bibliothèques sont copiées en local : aucune URL CDN n'est utilisée à l'exécution.

## Démo

1. Créer un salon dans le navigateur A.
2. Rejoindre ce salon avec le code dans le navigateur B.
3. Lancer la partie et jouer jusqu'à l'écran de fin.
4. Montrer ensuite le rejeu, l'historique, le classement, l'arcade et un tournoi à 4 joueurs.

Si le réseau bloque le serveur de signalisation PeerJS, la connexion entre les deux navigateurs peut échouer. Dans ce cas, un partage de connexion mobile permet souvent de contourner le problème.

## Limites connues

- **Découverte des joueurs** : avec le serveur PeerJS public, il n'est pas possible de lister tous les joueurs connectés. L'annuaire de l'arcade reste local et se remplit avec les joueurs rencontrés dans les salons et les tournois. Deux nouveaux joueurs sans contact commun se rabattent sur l'adversaire simulé.
- **Scores auto-déclarés** : les scores du classement local ne sont pas vérifiés par un serveur tiers.
- **Réseau** : nous n'avons pas pu faire une démonstration complète sur plusieurs appareils et plusieurs réseaux physiques. Un réseau trop restrictif peut empêcher la signalisation PeerJS.
- **Tournois** : le tournoi à 4 joueurs a été utilisé de bout en bout. Les tableaux à 8 et 16 joueurs sont gérés par le code, mais nous ne les avons pas fait jouer en entier avec autant de navigateurs.
- **Coupure simultanée** : sans serveur d'arbitrage, chaque navigateur applique localement la règle de forfait si les deux joueurs se déconnectent en même temps.
