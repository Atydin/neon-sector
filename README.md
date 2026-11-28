# Neon Sector

Een Nederlandstalige retro 2D-ruimteschieter voor desktop en mobiel.

[Speel Neon Sector](https://atydin.github.io/neon-sector/)

- Beweeg met de pijltjes of A en D. Houd spatie ingedrukt om te vuren. Pauzeer met Esc.
- Op een aanraakscherm sleep je je schip om tegelijk te sturen en te vuren.
- Versla vijanden voor zeldzame power-ups (leven, booster, schild, tijdremmer, nova bom). Ze activeren meteen bij oppakken.
- Zwaardere tanks en jagers komen pas later en willekeurig opbouwend binnen; de nova bom veegt alle vijanden op het scherm weg.
- Kies eenmalig een nickname; scores gaan naar de ranglijst op dit toestel (IndexedDB via idb-keyval) en worden bijgewerkt als je jezelf verbetert.
- Op iPhone en Samsung houdt de layout rekening met statusbalk/safe-area, ook als geïnstalleerde PWA.
- Installeer het spel via het browsermenu. Na het eerste succesvolle online bezoek kan het ook offline starten. De hoogste score blijft op je toestel staan.

## Lokaal draaien

Start in deze map `python3 -m http.server 8080` en open `http://localhost:8080`. De service worker werkt via localhost en HTTPS. Alle bestanden worden statisch geserveerd, met relatieve paden voor GitHub Pages of een andere statische host.

Bij een nieuwe uitgave wijzig je de cacheversie in `sw.js` zodat bestaande installaties de nieuwe bestanden ophalen.
