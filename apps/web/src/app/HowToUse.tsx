'use client';

import { HEADER_COLORS, SNAPSHOT_MODE } from '@svalmap/ui';
import { LastSeenMarker, MasterMarker, SANCTION_EDGE, SHADOW_EDGE, SpoofMarker, StarMarker, TriangleMarker, WarningMarker } from './LayerRow';

/** The "Hjelp" panel: what each part of the map shows, and what it cannot tell you. */
export default function HowToUse() {
  return (
    <div className="guide">
      <h3>Skip på kartet</h3>
      <p>
        Innenfor Norges økonomiske sone, fiskerisonen ved Jan Mayen og vernesonen ved Svalbard ser
        du alle registrerte skip. Utenfor sonene og i Østersjøen ser du bare russiske, sanksjonerte
        og militære skip, forskningsskip, skyggeflåten og skip med tegn på AIS-forfalskning.
        Russiske forskningsskip følges over hele verden. Fargen viser flaggstaten, men marine,
        kystvakt og politi er grønne. Når du zoomer inn, peker trekanten i fartsretningen.
      </p>
      <ul className="guide-keys">
        <li>
          <WarningMarker edge={SANCTION_EDGE} /> Står på en sanksjonsliste (EU, USA, Storbritannia, Canada m.fl.)
        </li>
        <li>
          <WarningMarker edge={SHADOW_EDGE} /> Skyggeflåten (ukrainsk etterretning, GUR)
        </li>
        <li>
          <MasterMarker /> Kapteinen står på GURs liste over sanksjonerte kapteiner
        </li>
        <li>
          <SpoofMarker /> Mulig AIS-forfalskning
        </li>
        <li>
          <LastSeenMarker /> Siste kjente posisjon for et russisk forskningsskip, fra Global Fishing
          Watch. Den kan være flere uker gammel; datoen står ved navnet
        </li>
        <li>
          <StarMarker /> På overvåkingslisten din
        </li>
        <li>
          <TriangleMarker color={HEADER_COLORS.russia} /> Russisk flagg
        </li>
      </ul>
      <p>
        Kartet starter med russiske skip. Under <b>Skip</b> velger du hva som vises: en
        hurtigvisning som «Alle skip», eller avkrysninger under «Vis bare» for gruppene du vil se.
        Søkefeltet øverst finner skip på navn, MMSI eller IMO.
      </p>

      <h3>Skipskortet</h3>
      <p>
        Klikk på et skip for å åpne skipskortet. Under <b>Lister</b> står det hvilke lister skipet
        er oppført på, med navn og IMO slik listen har dem, og om treffet gjelder IMO eller bare
        MMSI. Et treff bare på MMSI, mot et skip med et annet navn, skyldes ofte at nummeret er
        gjenbrukt. FleetLeaks vises som en ekstra bekreftelse, eller som et hint når den oppgir et
        skip som ikke står på listene våre. Under <b>Slå opp</b> finner du skipet hos VesselFinder,
        MarineTraffic og sanksjonslistene, og i satellittbilder. Notater lagres bare i denne
        nettleseren.
      </p>
      <p>
        <b>Navn og flagg over tid</b> viser navnene og flaggene skipet har sendt på AIS, og eierne i
        skipsregistrene, fra Global Fishing Watch. Kortet varsler når skipet har byttet flagg eller
        navn flere ganger på tre år, eller når flagget på AIS ikke stemmer med registeret. Begge er
        kjente tegn på skyggeflåten. Eiere som ikke er selskaper, vises uten navn. I den publiserte
        kopien finnes historikken for russiske, sanksjonerte, militære og forskningsskip.{' '}
        <b>Neste mulige satellittbilder</b> viser når Sentinel og Landsat neste gang passerer over
        skipet, regnet ut der det vil være om det holder kurs og fart fra siste signal.
      </p>
      <p>
        <b>Lag rapport</b> åpner en kort rapport om skipet i en ny fane: hovedfunnene, identitet og
        siste posisjon, navn og flagg over tid, listetreff, dine notater og kildene med lenker.
        Lagre den som PDF fra fanen.
      </p>
      <p>
        <b>Mulig AIS-forfalskning</b> markeres bare når skipet melder noe som er fysisk umulig: en
        kurs over 360°, 40 knop eller mer for et laste-, tank-, fiske- eller slepefartøy, posisjoner
        som hopper lenger enn noe skip kan seile, posisjoner som hopper rundt i en ring mens skipet
        melder lav fart, eller flere skip som melder samme posisjon i umulig fart. De to siste tyder
        på at GPS-en er forfalsket og at skipene egentlig er et annet sted; posisjonen de deler,
        vises under <b>Aktivitet</b>. Én enkelt avvikende posisjon er ikke nok. Sporet viser alle
        posisjonene skipet har sendt, også de som trolig er forfalsket; skipskortet forklarer hvorfor.
      </p>
      <p>
        <b>Tidslinjen</b> under kartet viser fart, posisjonsmeldinger, perioder uten posisjon og
        hendelser fra Global Fishing Watch. Hold musen over eller dra langs den for å se hvor skipet
        var; ▶ spiller av sporet.
      </p>

      <h3>Aktivitet</h3>
      <p>
        <b>Skip over kabler, stopp og møter</b> har to lister. Den første viser alle skip som holder
        under 2 knop i 30 minutter innenfor 500 m fra en sjøkabel, rørledning eller stor strømkabel
        i norske farvann. Sjøkablene er Nkoms, ikke de forenklede fra TeleGeography. Den andre viser
        skip av interesse som ligger stille eller tett inntil et annet skip, hvor som helst til sjøs,
        også langt fra kabler. Skip som ligger tett nærmere land enn 5 km, regnes ikke som et møte,
        siden skip ofte venter samlet utenfor en havn. <b>Mulig AIS-forfalskning</b> viser bare skipene
        med tegn på forfalskning, med en liste over dem og hva som ble funnet; slår du den av, får du
        tilbake skipene du viste før. <b>Global Fishing Watch</b> viser AIS-brudd, kadreiing/lav fart til
        sjøs, møter og havnebesøk de siste 30 dagene, og radardeteksjoner, som kommer omtrent fem
        dager forsinket.
      </p>
      <p>
        Åpner du en radardeteksjon uten AIS, ser du <b>hvem det kan være</b>: skip som slo av AIS og
        kunne ha vært der den dagen, med lenke til Sentinel-1-bildet av stedet. Et AIS-brudd viser
        motsatt vei hvilke radardeteksjoner som kan være skipet.
      </p>
      <p>
        <b>Normal skipstrafikk</b> fra EMODnet viser hvor mye trafikk et område har i et vanlig år,
        for alle skip eller bare militære fartøy og myndighetsfartøy. Bruk den for å se om et skip
        er der skip pleier å gå.
      </p>

      <h3>Hav, infrastruktur og varsler</h3>
      <p>
        <b>Hav og havbunn</b> har havbunnsrelieff (Kartverkets modell med 50–5 m oppløsning nær
        Norge), dybdekurver, soner, gamle dumpefelt (mest ammunisjon) og en lenke til
        satellittbilder av området du ser på.{' '}
        <b>Vær</b> har vind og bølger fra NOAA, nå eller opptil 48 timer frem, og iskanten. Vind og
        bølger vises én om gangen. Med vind er fargen vindstyrke, og de hvite strekene driver med
        vinden: jo sterkere den blåser, desto raskere, lengre og lysere er de. Med bølger er fargen
        bølgehøyde, og små buer viser bølgekammene og hvilken vei bølgene går. Holder du musen over kartet, ser du verdiene der nede
        til høyre. Har du valgt et skip og bruker
        tidslinjen, viser kartet været rundt sporet slik det var på det tidspunktet, og boksen viser
        vind og bølger der skipet var.{' '}
        <b>Infrastruktur</b> har tele- og strømkabler, rørledninger, plattformer og havner. De
        navngitte kablene fra TeleGeography er tegnet forenklet og ligger ikke der kabelen faktisk
        går; Sjøkabler fra Nkom viser de norske traseene mer nøyaktig. Her er også
        Kystverkets nødhavner, der et skip i nød kan tas inn, og ankringsområdene, der skip ankrer
        og skip og rigger ligger i opplag; lagene fra sjøkartet dukker opp når
        du zoomer inn. Kystverkets hovedled og biled, farledene langs kysten, vises også først når
        du zoomer inn, og ISPS-havneanleggene er havnene som tar imot skip i utenriksfart og må
        sikres etter ISPS-koden. Trafikkseparasjon viser feltene og de anbefalte rutene store skip
        skal følge langs kysten, losbordingsfeltene er der losen går om bord (et skip som venter der,
        venter ofte på los), og LNG-omlasting er plassene ved Honningsvåg der LNG lastes om fra
        skip til skip. Russiske havner er farget etter type: grønn for
        marinebase eller verft, oransje for olje- og gassterminal og grå for handelshavn.
        Russiske militærflyplasser er blå og hærbaser som bygges ut nær Finland og Norge rosa, med
        lenker til de siste satellittbildene.{' '}
        <b>Varsler og forbud</b> har NSMs områder med forbud mot foto og andre sensorer, Forsvarets
        forbudsområder i sjø, Forsvarets skyte- og øvingsfelt i sjø (stiplet), flyplassene med
        Avinors droneforbud 5 km rundt, navigasjonsvarslene som gjelder nå, og{' '}
        <b>GPS-forstyrrelser</b> fra GPSJam: områder der fly meldte dårlig GPS det siste hele døgnet.
      </p>

      <h3>Luft og satellitt</h3>
      <p>
        <b>Militærfly</b> er fly som sender posisjon (ADS-B), fra adsb.lol. Røde fly har russisk
        registrering; de fleste russiske militærfly sender ikke, så de mangler som regel.{' '}
        <b>Nattlys</b> er NASAs satellittbilde av lys om natten, bare over Nordatlanteren og
        Polhavet: byer, fiskeflåter med lys, fakling og opplyste anlegg. Om sommeren er det ingen
        natt å se i nord. <b>Jordskjelv og eksplosjoner</b> kommer fra EMSC, og eksplosjoner er
        hvite. <b>Strålingsmålinger</b> er STUKs målestasjoner i Finland, også nær Kola: grønn er
        normal bakgrunn, gul over STUKs varslingsnivå.
      </p>
      <p>
        <b>Bildesatellitter</b> viser hvor Sentinel-1 (radar), Sentinel-2 og Landsat (optiske) er nå,
        og stripen de kan ta bilde av de neste 45 minuttene. Klikk et sted i kartet for å se når de
        neste gang passerer der. En passering betyr ikke at det blir tatt bilde: Sentinel-1 følger en
        fast opptaksplan, og Sentinel-2 tar bare bilder av land og kystnært farvann. Radaren ser
        gjennom skyer og mørke, de optiske bare i dagslys.
      </p>

      <h3>{SNAPSHOT_MODE ? 'Deling' : 'Områdevarsler og deling'}</h3>
      <p>
        {!SNAPSHOT_MODE && (
          <>
            Med <b>Områdevarsler</b> (nede til venstre) overvåker du et område du tegner selv: klikk
            ut hjørnene og avslutt på det første. Varselet kan gjelde bestemte skip eller alle
            skip.{' '}
          </>
        )}
        <b>Del</b> kopierer en lenke med skipsfiltrene, det valgte skipet og tidsrommet for sporet.
      </p>

      <h3>Husk</h3>
      <ul>
        <li>AIS sendes av skipet selv og kan slås av eller forfalskes.</li>
        <li>At et skip ikke vises på kartet, betyr ikke at det ikke er der.</li>
        <li>Markeringene er et utgangspunkt. Sjekk kilden før du bygger på dem.</li>
        <li>
          Noen kilder (Global Fishing Watch, OpenSanctions, TeleGeography) kan bare brukes
          ikke-kommersielt. Data fra adsb.lol er under ODbL, og fra FMI under CC BY 4.0. Satellittbanene
          kommer fra CelesTrak, og været fra NOAA via PacIOOS.
        </li>
      </ul>
    </div>
  );
}
