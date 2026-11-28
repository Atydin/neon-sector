# Neon Sector

Een Nederlandstalige retro 2D-ruimteschieter voor desktop en mobiel.

[Speel Neon Sector](https://atydin.github.io/neon-sector/)

- Beweeg met de pijltjes of A en D. Houd spatie ingedrukt om te vuren. Pauzeer met Esc.
- Op een aanraakscherm sleep je je schip om tegelijk te sturen en te vuren.
- Versla vijanden voor zeldzame power-ups (leven, booster, schild, tijdremmer, nova bom). Ze activeren meteen bij oppakken.
- Zwaardere tanks en jagers komen pas later en willekeurig opbouwend binnen; de nova bom veegt alle vijanden op het scherm weg.
- Kies eenmalig een nickname. Scores gaan naar de **gedeelde SQLite-ranglijst** (rechtsboven 🏆).
- Op iPhone en Samsung houdt de layout rekening met statusbalk/safe-area, ook als geïnstalleerde PWA.
- Installeer het spel via het browsermenu. Na het eerste succesvolle online bezoek kan het ook offline starten.

## Gedeelde ranglijst (SQLite)

De PWA op GitHub Pages praat met een kleine Node-API + SQLite:

- `GET /api/scores`
- `POST /api/scores` `{ "name", "score", "wave" }`
- Databasepad: `DB_PATH` (standaard `/data/neon-sector.db`)

Zet in `config.js` je publieke API-URL, bijvoorbeeld:

```js
window.NEON_API_BASE = "https://neon.thuis.pro";
```

### NAS / Komodo

1. Image: `ghcr.io/atydin/neon-sector:latest` (bouw via GitHub Actions op `main`)
2. Compose: `compose.komodo.yaml`
3. Env: kopieer `.env.komodo.example` naar Komodo Stack Environment
4. Datamap als `999:10`, bv. `/volume2/docker_ssd/neon-sector/data`
5. Hostpoort standaard `3082`
6. Bestaande Cloudflare Tunnel doorverwijzen naar `http://<NAS-IP>:3082`

## Lokaal draaien

```bash
npm install
DB_PATH=./data/neon-sector.db PORT=8080 npm start
```

Open daarna `http://localhost:8080`. Voor alleen de statische PWA zonder API: `python3 -m http.server 8080`.

Bij een nieuwe frontend-uitgave wijzig je de cacheversie in `sw.js`.
