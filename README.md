# Neon Sector

Een Nederlandstalige retro 2D-ruimteschieter voor desktop en mobiel.

[Speel Neon Sector](https://atydin.github.io/neon-sector/)

- Beweeg met de pijltjes of A en D. Houd spatie ingedrukt om te vuren. Pauzeer met Esc.
- Op een aanraakscherm kun je de knoppen onder het speelveld gebruiken of je schip verslepen om tegelijk te sturen en vuren.
- Installeer het spel via het browsermenu. Na het eerste succesvolle online bezoek kan het ook offline starten. De hoogste score blijft op je toestel staan.

## Lokaal draaien

Start in deze map `python3 -m http.server 8080` en open `http://localhost:8080`. De service worker werkt via localhost en HTTPS. Alle bestanden worden statisch geserveerd, met relatieve paden voor GitHub Pages of een andere statische host.

Bij een nieuwe uitgave wijzig je de cacheversie in `sw.js` zodat bestaande installaties de nieuwe bestanden ophalen.
