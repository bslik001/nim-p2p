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
node --input-type=module -e "globalThis.document={getElementById:()=>null}; const {run}=await import('./tests/runner.js'); for (const f of ['config','prng','board','rules','protocol','integrity','storage']) await import('./tests/'+f+'.test.js'); const r=await run(); console.log(r.length-r.filter(x=>!x.ok).length+'/'+r.length+' OK');"
```

## Modules livrés (J1)
| Couche | Fichiers | Responsable |
|---|---|---|
| Socle | `js/app/*`, `js/main.js`, `index.html` | M1 |
| UI Lobby / Accès / Salon | `js/ui/views/*`, `css/*` | M4/M5 |
| Protocole & transport | `js/network/*` | M3 |
| Moteur, empreintes, score | `js/domain/*` | M2 |
| Stockage local & IndexedDB | `js/storage/*` | M6 |

 Les contrats détaillés entre modules sont tenus à jour dans `docs/contrats_modules.md` (document local).

## Installation locale
`crypto.subtle` (empreintes) exige un contexte sécurisé : **HTTPS ou `http://localhost`**.
Ouvrir `index.html` en `file://` ou par une IP LAN en HTTP ne fonctionne pas pour les empreintes.

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Démonstration
- Utiliser **deux navigateurs différents** (ou un profil privé), jamais 2 onglets du même navigateur (`localStorage` partagé).
- Tester sur 2 réseaux (Wi-Fi + hot-spot) pour la connexion P2P.

## Structure
Voir `docs/dossier_architecture_nim_p2p.md` (§5) et `docs/plan_projet_nim_p2p.md`.

## Dépendances (figées, copiées en local, pas de CDN)
- PeerJS — `vendor/peerjs.min.js` (voir `vendor/VERSIONS.md`)
- Chart.js — `vendor/chart.umd.js` (voir `vendor/VERSIONS.md`)

## Documentation
Les documents de conception (besoins, cahier des charges, architecture, UML, spec UI, plan, journal) sont conservés localement dans `docs/` et ne sont pas versionnés sur le dépôt distant.
