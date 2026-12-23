# Kliko

Een Nederlandstalige, responsieve app die laat zien **welke kliko's er deze week worden geleegd** op jouw adres. Je kiest een adres door te typen (straat + huisnummer of postcode + huisnummer, met suggesties) of via je locatie. De app toont:

- een straatbeeld met de kliko's van deze week aan de stoeprand;
- de zeven dagen van deze of volgende week met per dag de containers;
- per container de eerstvolgende ophaaldag en het ritme (elke week, elke 2 weken …);
- per container een kleine scheidingswijzer (“Wat hoort erin?”) met wat er wel en niet in mag en wat per gemeente verschilt;
- elke 10 seconden een andere tip, passend bij de bakken van de eerstvolgende ophaaldag en het seizoen;
- een vooruitblik op de zes weken daarna.

Tik op een kliko in het straatbeeld: Arthur of Annabel loopt het beeld in en rijdt de kliko weg. Ze doen dat om en om. Een paar seconden later rolt de kliko terug.

Rond feestdagen krijgt de app vanzelf een thema, met andere kleuren, een versierd straatbeeld, een groet en vaak een hoedje op de kliko's: Oud en Nieuw, Valentijnsdag, carnaval, Pasen, Koningsdag, Dodenherdenking (ingetogen), Bevrijdingsdag, Moederdag, Hemelvaart, Pinksteren, Suikerfeest, Offerfeest, Vaderdag, Dierendag, Halloween, Sint-Maarten, Sinterklaas en Kerst. Een thema bekijken buiten het seizoen kan met `?thema=kerst` achter het adres (de namen staan in `public/themes.js`), en `?thema=geen` zet het uit.

Op je beginscherm zetten kan ook: kies op Android in Chrome **Toevoegen aan startscherm** (of **App installeren**), op iPhone/iPad in Safari **Deel → Zet op beginscherm**. De app krijgt dan het icoon met Arthur in de kliko.

Het gekozen adres en de opgehaalde kalender worden in de browser onthouden (localStorage). Bij een volgend bezoek staat alles direct op het scherm; pas als de gegevens ouder zijn dan 6 uur vraagt de app ze opnieuw op. Als de server dan niet bereikbaar is, blijft de opgeslagen kalender zichtbaar. Een directe link kan ook: `https://<domein>/?adres=5081CV%2012`.

## Privacy

**Wij houden geen gegevens over bezoekers bij, maar je adres komt wel tijdelijk langs onze server.** Er zijn geen accounts, geen database, geen cookies en geen trackers. Je gekozen adres, de kalender en wie er de volgende kliko ophaalt (Arthur of Annabel) worden blijvend alleen in je eigen browser opgeslagen (localStorage). Je wist ze met de knop "Wis mijn gegevens" onder "Jouw privacy" onderaan de app.

Om de kalender op te halen is je adres wel even nodig. Dit gebeurt er dan mee, en dit blijft er tijdelijk bij Cloudflare (onze hosting) staan:

- **Adres zoeken**: wat je typt, gaat rechtstreeks van je browser naar PDOK (Kadaster), dat daarbij ook je IP-adres ziet. Je locatie wordt alleen gebruikt als je daar toestemming voor geeft en gaat dan ook naar PDOK.
- **Kalender ophalen**: je adres gaat via onze server bij Cloudflare naar de afvalbron van je gemeente (mijnafvalwijzer.nl, Burgerportaal of Reinis) en, als die niets vindt of niet bereikbaar is, naar binable.app.
- **Tijdelijke cache**: de opgehaalde kalender blijft maximaal 7 dagen per adres in de cache van Cloudflare staan, zodat de app snel is en blijft werken als een bron uitvalt. Daar staat niet bij wie het adres heeft opgevraagd.
- **Technische logs**: Cloudflare bewaart tijdelijk logs van verzoeken om storingen te kunnen oplossen. Daarin kunnen het opgevraagde adres en technische gegevens zoals je IP-adres staan.
- **Lettertypen**: die worden geladen van Google Fonts, dat daarbij je IP-adres ontvangt.

De broncode is openbaar, dus je kunt dit zelf nakijken: [github.com/leonmastenbroek/afval-kalender](https://github.com/leonmastenbroek/afval-kalender).

## Databronnen

- **Adressen**: [PDOK Locatieserver](https://www.pdok.nl) (gratis, zonder sleutel), rechtstreeks vanuit de browser: suggesties, adres opzoeken en locatie → adres.
- **Ophaaldagen**: de publieke kalenderpagina van [mijnafvalwijzer.nl](https://www.mijnafvalwijzer.nl). De browser mag die site niet zelf aanroepen (CORS), dus een Cloudflare Worker (`src/worker.js`) haalt de pagina op, leest de ophaaldata eruit en cachet het resultaat 6 uur per adres.

Voor gemeenten die **Burgerportaal** gebruiken (de dienst achter o.a. de AfvalThuis-app: Tilburg, Goirle, Breda, Moerdijk, Groningen, Utrecht, Assen, Nijkerk, Barendrecht, Albrandswaard, Ridderkerk) haalt de server de kalender bij Burgerportaal op. Je hoeft de app zelf niet te gebruiken.

Voor **Voorne aan Zee** (Hellevoetsluis, Brielle, Westvoorne) en **Nissewaard** haalt de server de kalender bij [Reinis](https://reinis.nl) op.

**Terugvaloptie: [binable.app](https://binable.app).** Vindt de eigen bron geen kalender, of is die niet bereikbaar, dan vraagt de server het adres op bij binable.app. Die dienst heeft koppelingen met veel afvalinzamelaars. De bron wordt dan getoond als bijvoorbeeld "Reinis (Nissewaard, Voorne aan Zee) via binable.app". Vindt ook binable niets (bijvoorbeeld Eindhoven), dan krijg je de melding dat er geen kalender is gevonden.

Instellen op Cloudflare: `BINABLE_FALLBACK` staat in `wrangler.jsonc`, de sleutel zet je als secret `BINABLE_API_KEY` (Settings → Variables and Secrets). Lokaal gebruikt `npm run dev` een `.env`-bestand (zie [.env.example](.env.example)):

```sh
BINABLE_API_KEY=jouw-sleutel   # optioneel; zonder sleutel geldt een strengere rate limit
BINABLE_FALLBACK=on            # "off" = adressen nooit naar binable.app sturen
```

## Online zetten op Cloudflare

De app draait als Cloudflare Worker: Cloudflare serveert `public/` direct, en alleen `/api/ophaaldata` loopt via de Worker (`src/worker.js`). De ophaallogica staat in `lib/ophaaldata.js`.

1. Zet deze map in een GitHub-repo en koppel die in Cloudflare via **Workers & Pages → Create**. Beide soorten projecten werken:
   - **Worker** (*Import a repository*): build command `npm run build` (alleen een syntaxcheck), deploy command `npx wrangler deploy`. Gebruikt `src/worker.js` + `wrangler.jsonc`.
   - **Pages** (*Pages → Connect to Git*): framework preset *None*, build command `npm run build`, build output directory `public`. De API draait dan via `functions/` (Pages Functions, zelfde code). Pages negeert `wrangler.jsonc`; `BINABLE_FALLBACK` staat dan standaard aan.
2. API-sleutel van binable.app (optioneel): **Settings → Variables and Secrets → Add → Secret** `BINABLE_API_KEY`. `BINABLE_FALLBACK` staat in `wrangler.jsonc`.
3. **Settings → Domains & Routes → Add → Custom domain**: `afval.netvelop.nl`. Cloudflare regelt het certificaat. Verwijder daarna het oude A-record van `afval` dat naar de NAS wijst, als Cloudflare dat niet zelf vervangt.

Lokaal testen in de Cloudflare-runtime: `npm install` en `npm run dev` (http://localhost:8787). Handmatig deployen: `npx wrangler login` en `npm run deploy`.

Locatiebepaling werkt alleen via HTTPS (of localhost).
