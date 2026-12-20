# Nim P2P — Plateforme E-Sport (ISI3195)

Application web de **Jeu de Nim décentralisée (P2P)** : deux navigateurs s'affrontent en temps réel sans serveur applicatif ni base de données. Inspirée de chess.com.

## Équipe
- **M1 (coordinateur)** : Basile — `m.basile.j@gmail.com` (GitHub handle : `@TODO-M1`)
- **M2 — Moteur & équité** : `@TODO-M2`
- **M3 — Réseau & temps réel** : `@TODO-M3`
- **M4 — UI/UX cœur** : `@TODO-M4`
- **M5 — Parcours & compétition** : `@TODO-M5`
- **M6 — Données & analyse** : `@TODO-M6`

> Les handles GitHub seront ajoutés dans `docs/equipe.md` dès réception.

## Contraintes du sujet (non négociables)
- Aucun framework JS (React/Vue/Angular/Svelte…) — **JavaScript natif ES Modules**.
- Aucun thème CSS existant (Bootstrap/Tailwind autorisés sans thème).
- Aucun backend avec base de données ; calcul et stockage dans le navigateur.
- P2P : **PeerJS uniquement** (aucun appel direct à l'API WebRTC).
- Statistiques/graphiques : **Chart.js uniquement**.
- Empreintes : **Web Crypto API** autorisée.
- **Aucun `fetch` dans le code de l'application** (décision équipe/prof) : les locales sont des modules ES, les fichiers sont lus via `File`/`Blob`, les téléchargements via `Blob` + `URL.createObjectURL`.
- Livrables : dépôt GitHub Education + PowerPoint.

## Preuves de conformité (à maintenir)
- `grep -R "RTCPeerConnection" js/` → vide (PeerJS isolé dans `js/network/peerClient.js`).
- `grep -R "fetch(\|XMLHttpRequest" js/` → vide.
- `scripts/check-conformite.sh` rejoue ces contrôles : WebRTC direct, fetch/XHR, import dynamique, CDN, scripts inline, présence des vendors.

```bash
bash scripts/check-conformite.sh
python3 -m http.server 8000       # tests navigateur : http://localhost:8000/tests/
node --input-type=module -e "globalThis.document={getElementById:()=>null}; const {run}=await import('./tests/runner.js'); for (const f of ['config','prng','board','rules','protocol','integrity','storage','room','game','domainExtra','resilience','replay','repos','stats','replayUi','arcade','botOpponent','tournament','result']) await import('./tests/'+f+'.test.js'); const r=await run(); console.log(r.length-r.filter(x=>!x.ok).length+'/'+r.length+' OK');"
```

## Modules livrés (J1)
| Couche | Fichiers | Responsable |
|---|---|---|
| Socle (routes, bus, session, i18n) | `js/app/*`, `js/main.js`, `index.html` | M1 |
| Moteur, empreintes, score, replay | `js/domain/*` | M2 |
| Protocole, transport PeerJS, signalement Arcade | `js/network/*` | M3 |
| Vues (Lobby, Salon, Partie, Arcade, Tournoi, Dashboard, Replay, Historique, Classement, Paramètres, Fin) | `js/ui/views/*`, `js/ui/charts.js`, `css/*` | M4/M5 |
| Contrôleurs (room, game, tournament, arcade, bot, replay, stats, résultat) | `js/controllers/*` | M1/M3/M5 |
| Stockage local & IndexedDB (`nimdb` v1) | `js/storage/*` | M6 |

 Les contrats détaillés entre modules sont tenus à jour dans `docs/contrats_modules.md` (document local).

## Installation locale
`crypto.subtle` (empreintes) exige un contexte sécurisé : **HTTPS ou `http://localhost`**.
Ouvrir `index.html` en `file://` ou par une IP LAN en HTTP ne fonctionne pas pour les empreintes.

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Tests & conformité
- **122 tests** : `bash scripts/check-conformite.sh` → `== OK ==` (WebRTC direct, fetch/XHR, import dynamique, CDN, scripts inline, vendors).
- Suites : config, prng, board, rules, protocol, integrity, storage, room, game, domainExtra, resilience, replay, repos, stats, replayUi, arcade, botOpponent, tournament, result.
- Navigateur : `http://localhost:8000/tests/` (le `file://` casse les modules ES et `crypto.subtle`).

## Vérification (18 déc.)
**Automatique** — `123 tests` verts (`node` + `tests/runner.js`) et `scripts/check-conformite.sh` → `== OK ==`.

**Spike deux navigateurs** (Chrome headless, deux profils distincts, serveur local, PeerJS réel) : **9/9**
1. création d'un salon `nim-…` et inscription de l'invité par le code ;
2. premier `HELLO` envoyé avant l'ouverture de WebRTC (file d'attente) puis participants affichés des deux côtés ;
3. lancement avec commit–reveal, identique plateau (22 bâtonnets) sur les deux pages ;
4. 20+ coups échangés en direct, rejets/ACK conformes ;
5. fin de partie → `#/end/G-…` ouvert automatiquement, écran Fin rendu, score 1195 (−5), intégrité « toutes les empreintes conformes » ;
6. aucune erreur JS côté hôte ni côté invité.

**Pas encore vérifié en navigateur** : tournoi 4/8/16 en P2P (4 navigateurs), défi Arcade entre deux pairs,
pause/reconnexion, spectateur, import d'un fichier de replay exporté. Le socle réseau est le même que pour
les salons, mais ces parcours restent à jouer à la main avant la soutenance.

## Démonstration
- Utiliser **deux navigateurs différents** (ou un profil privé), jamais 2 onglets du même navigateur (`localStorage` partagé).
- Tester sur 2 réseaux (Wi-Fi + hot-spot) pour la connexion P2P.
- Déroulé conseillé : créer un salon → rejoindre avec le code → lancer → jouer → écran Fin → Replay ; puis Arcade (défi) et un tournoi à 4.
- Prévoir un hot-spot : si le réseau de l'école bloque le signalling PeerJS, la connexion P2P échoue côté `peerClient`.

## Structure
Voir `docs/dossier_architecture_nim_p2p.md` (§5) et `docs/plan_projet_nim_p2p.md`.

## Dépendances (figées, copiées en local, pas de CDN)
- PeerJS — `vendor/peerjs.min.js` (voir `vendor/VERSIONS.md`)
- Chart.js — `vendor/chart.umd.js` (voir `vendor/VERSIONS.md`)

## Documentation
Les documents de conception (besoins, cahier des charges, architecture, UML, spec UI, plan, journal) sont conservés localement dans `docs/` et ne sont pas versionnés sur le dépôt distant.
