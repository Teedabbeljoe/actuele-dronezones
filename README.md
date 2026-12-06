# Actuele dronezones

Een kaart van de UAS-geozones met **alleen de restricties die nu gelden**, plus optioneel de zones die in de komende dagen (0–14) ingaan.

## Gebruik

1. Open `index.html` in een browser (lokaal of via GitHub Pages).
2. Laad het officiële ED-269 JSON-bestand met de Nederlandse geozones (te vinden via rijksoverheid.nl → drones → "waar mag ik vliegen"): plak de URL en klik **Laad**, of download het bestand en sleep het op de pagina. Als laden via URL mislukt door CORS, gebruik dan de sleep-optie.
3. Kies het startmoment (standaard: nu) en hoeveel dagen je vooruit wilt kijken.

- **Doorgetrokken vlak**: zone die op het gekozen moment actief is.
- **Gestippelde rand**: zone die binnen de gekozen periode ingaat.
- De lijst links toont de tijdelijke zones op volgorde van starttijd. Klik erop om naar de zone te gaan.
- Verlopen zones en zones die pas na de periode ingaan worden niet getoond.

De pagina leest `applicability` (`startDateTime`, `endDateTime`, `permanent`, en weekschema's via `schedule` met `day`/`startTime`/`endTime`, ook over middernacht). Tijden zijn UTC volgens ED-269 en worden in je lokale tijd getoond. Zonsopkomst/-ondergang-events worden als hele dag behandeld.

> Dit is een hulpmiddel, geen officiële bron. NOTAM's die niet in het ED-269-bestand staan, worden niet getoond. Controleer altijd de officiële bronnen voordat je vliegt.
