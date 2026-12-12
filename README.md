# NorthWatch

Et kart over skipstrafikk og infrastruktur i nordområdene, bygd på åpne kilder. Kartet starter
med russiske skip, og kan også vise sanksjonerte skip, skyggeflåten, militære fartøy og
forskningsskip. Rundt dem ligger kabler, rørledninger, restriksjonsområder, varsler, vær og is.

Kartet ligger på <https://vkompis.github.io/northwatch/>. Det er en kopi som lages på nytt
omtrent hver halvtime, så last inn siden på nytt for nyere data. Hjelp-menyen på kartet forklarer
hvert lag.

## Hva som er på kartet

- **Skip:** AIS fra AISStream, BarentsWatch og Digitraffic (Finland). Hvert skip sjekkes mot
  sanksjonslistene fra EU, OpenSanctions og Ukrainas etterretning (GUR), og mot lister over
  skyggeflåten, blant annet fra FleetLeaks.
- **Aktivitet:** hendelser fra Global Fishing Watch (skip som ligger i ro, møter mellom skip, AIS
  slått av, havnebesøk og skip sett på radarsatellitt) og vanlig trafikk fra EMODnet.
- **Hav og havbunn:** havbunnsrelieff fra Kartverket, dybdekurver fra Open Waters, de norske
  sonene og gamle dumpefelt.
- **Vær og is:** vind og bølger fra NOAA og iskanten fra Copernicus Marine.
- **Infrastruktur:** sjøkabler (Nkom og TeleGeography), strømkabler (NVE), rørledninger og
  plattformer (Sokkeldirektoratet), havner, nødhavner og ankringsområder (Kystverket), og
  russiske havner, flyplasser og hærbaser med lenker til nye satellittbilder.
- **Luft og satellitt:** militærfly fra adsb.lol, nattlys fra NASA, bildesatellitter fra
  CelesTrak, jordskjelv fra EMSC og strålingsmålinger fra STUK.
- **Varsler og forbud:** NSMs fotoforbud, militære forbudsområder og skyte- og øvingsfelt i sjø,
  flyplasser med Avinors droneforbud, navigasjonsvarsler fra Kystverket og GPS-forstyrrelser fra
  GPSJam.

## Hva det koster

Ingenting. Alle kildene er gratis, og siden ligger på GitHub Pages, som er gratis for åpne repoer.
AISStream, BarentsWatch, Global Fishing Watch og Copernicus Marine krever en gratis konto eller
nøkkel. Flere av kildene, som Global Fishing Watch, OpenSanctions og TeleGeography, tillater bare
ikke-kommersiell bruk, og det er det dette er.

## Oppbygning

- `apps/web`: kartet (Next.js og MapLibre)
- `packages/ui`: kartlagene
- `scripts-runner`: et API (Express) som henter, slår sammen og mellomlagrer dataene

Det er ingen database. Skipene ligger i minnet, og resten er filer under `data/`. Lag som ikke
kan ligge i repoet, hentes av API-et når det starter og deretter etter en fast plan.

GitHub Actions bygger kopien på Pages (`.github/workflows/pages.yml`). Hver kjøring starter
API-et, samler data i noen minutter og bygger en statisk versjon av kartet. Nøklene ligger som
hemmeligheter i repoet og brukes bare mens dataene samles inn. De kommer ikke med i det som
publiseres.

## Kjøre det lokalt

Du trenger Node 22 og pnpm. Legg nøklene i miljøet før du starter API-et: `AISSTREAM_API_KEY`,
`BW_CLIENT_ID`, `BW_CLIENT_SECRET` og `GFW_API_TOKEN`. API-et starter uten dem, men da mangler
de kildene.

```bash
pnpm install
cd scripts-runner && npm ci && npx tsx server.ts
```

I en annen terminal:

```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787 pnpm --filter @svalmap/web dev
```

Kartet åpner på <http://localhost:3000>. Flere innstillinger står i
[docs/DEPLOY.md](docs/DEPLOY.md).

## Tester

```bash
cd scripts-runner && npm test
cd packages/ui && npm test && npx tsc --noEmit -p .
cd apps/web && npx tsc --noEmit -p .
```

## Lisens

Koden har ingen lisens ennå. Dataene har vilkårene til hver enkelt kilde.
