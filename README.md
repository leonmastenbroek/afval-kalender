# Kliko

Een Nederlandstalige, responsieve app die laat zien **welke kliko's er deze week worden geleegd** op jouw adres. Je kiest een adres door te typen (straat + huisnummer of postcode + huisnummer, met suggesties) of via je locatie. De app toont:

- een straatbeeld met de kliko's van deze week aan de stoeprand;
- de zeven dagen van deze of volgende week met per dag de containers;
- per container de eerstvolgende ophaaldag en het ritme (elke week, elke 2 weken …);
- een vooruitblik op de zes weken daarna.

Tik op een kliko in het straatbeeld: Arthur of Annabel loopt het beeld in en rijdt de kliko weg. Ze doen dat om en om. Een paar seconden later rolt de kliko terug.

Op je beginscherm zetten kan ook: kies op Android in Chrome **Toevoegen aan startscherm** (of **App installeren**), op iPhone/iPad in Safari **Deel → Zet op beginscherm**. De app krijgt dan het icoon met Arthur in de kliko.

Het gekozen adres en de opgehaalde kalender worden in de browser onthouden (localStorage). Bij een volgend bezoek staat alles direct op het scherm; pas als de gegevens ouder zijn dan 6 uur vraagt de app ze opnieuw op. Als de server dan niet bereikbaar is, blijft de opgeslagen kalender zichtbaar. Een directe link kan ook: `https://<domein>/?adres=5081CV%2012`.

## Databronnen

- **Adressen**: [PDOK Locatieserver](https://www.pdok.nl) (gratis, zonder sleutel), rechtstreeks vanuit de browser: suggesties, adres opzoeken en locatie → adres.
- **Ophaaldagen**: de publieke kalenderpagina van [mijnafvalwijzer.nl](https://www.mijnafvalwijzer.nl). De browser mag die site niet zelf aanroepen (CORS), dus de kleine Node-server in deze map haalt de pagina op, leest de ophaaldata eruit en cachet het resultaat 6 uur per adres.

Voor gemeenten die **Burgerportaal** gebruiken (de dienst achter o.a. de AfvalThuis-app: Tilburg, Goirle, Breda, Moerdijk, Groningen, Utrecht, Assen, Nijkerk, Barendrecht, Albrandswaard, Ridderkerk) haalt de server de kalender bij Burgerportaal op. Je hoeft de app zelf niet te gebruiken.

Voor **Voorne aan Zee** (Hellevoetsluis, Brielle, Westvoorne) en **Nissewaard** haalt de server de kalender bij [Reinis](https://reinis.nl) op.

**Terugvaloptie: [binable.app](https://binable.app).** Vindt de eigen bron geen kalender, of is die niet bereikbaar, dan vraagt de server het adres op bij binable.app. Die dienst heeft koppelingen met veel afvalinzamelaars. De bron wordt dan getoond als bijvoorbeeld "Reinis (Nissewaard, Voorne aan Zee) via binable.app". Vindt ook binable niets (bijvoorbeeld Eindhoven), dan krijg je de melding dat er geen kalender is gevonden.

Instellen gaat met een `.env`-bestand naast `compose.yaml` (zie [.env.example](.env.example)):

```sh
BINABLE_API_KEY=jouw-sleutel   # optioneel; zonder sleutel geldt een strengere rate limit
BINABLE_FALLBACK=on            # "off" = adressen nooit naar binable.app sturen
```

Na een wijziging: `docker compose up -d`. Op Synology kun je de variabelen ook in Container Manager bij het project invullen.

## Online zetten op Cloudflare (aanbevolen)

De app draait als Cloudflare Worker: Cloudflare serveert `public/` direct, en alleen `/api/ophaaldata` loopt via de Worker (`src/worker.js`). De ophaallogica (`lib/ophaaldata.js`) is dezelfde als in de Node-server.

1. Zet deze map in een GitHub-repo en koppel die in Cloudflare: **Workers & Pages → Create → Import a repository**.
   - Build command: leeg laten (er is geen buildstap)
   - Deploy command: `npx wrangler deploy`
2. API-sleutel van binable.app (optioneel): **Settings → Variables and Secrets → Add → Secret** `BINABLE_API_KEY`. `BINABLE_FALLBACK` staat in `wrangler.jsonc`.
3. **Settings → Domains & Routes → Add → Custom domain**: `afval.netvelop.nl`. Cloudflare regelt het certificaat. Verwijder daarna het oude A-record van `afval` dat naar de NAS wijst, als Cloudflare dat niet zelf vervangt.

Lokaal testen in de Cloudflare-runtime: `npm install` en `npm run dev` (http://localhost:8787). Handmatig deployen: `npx wrangler login` en `npm run deploy`.

## Starten op de Synology (Docker)

```sh
docker compose up -d --build
```

Open daarna `http://<nas-ip>:8081`. Lokaal zonder Docker: `node server.js` (poort 3000, Node 18+).

Op Synology: zet deze map op de NAS, maak in **Container Manager → Project** een project met deze map en start het. Koppel in Web Station een domein met HTTPS aan `http://127.0.0.1:8081`. Locatiebepaling werkt alleen via HTTPS (of localhost).
