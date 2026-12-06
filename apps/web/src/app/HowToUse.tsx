'use client';

import { HEADER_COLORS } from '@svalmap/ui';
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
        Russiske forskningsskip følges over hele verden. Fargen viser flaggstaten, og når du zoomer
        inn, peker trekanten i fartsretningen.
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
        Under <b>Skip</b> velger du hva som vises: start med en hurtigvisning, eller kryss av under
        «Vis bare» for gruppene du vil se.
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
        <b>Mulig AIS-forfalskning</b> markeres bare når skipet melder noe som er fysisk umulig: en
        kurs over 360°, 40 knop eller mer for et laste-, tank-, fiske- eller slepefartøy, posisjoner
        som hopper lenger enn noe skip kan seile, eller flere skip som melder samme posisjon i umulig
        fart. Det siste tyder på at GPS-en er forfalsket og at skipene egentlig er et annet sted;
        posisjonen de deler, vises under <b>Aktivitet</b>. Én enkelt avvikende posisjon er ikke nok.
      </p>
      <p>
        <b>Tidslinjen</b> under kartet viser fart, posisjonsmeldinger, perioder uten posisjon og
        hendelser fra Global Fishing Watch. Hold musen over eller dra langs den for å se hvor skipet
        var; ▶ spiller av sporet.
      </p>

      <h3>Aktivitet</h3>
      <p>
        <b>Stopp, møter og opphold over kabler</b> viser skip av interesse som ligger stille til sjøs
        eller tett inntil et annet skip, og alle skip som holder under 2 knop i 30 minutter innenfor
        500 m fra en kabel eller rørledning. <b>Global Fishing Watch</b> viser AIS-brudd, kadreiing/lav fart til
        sjøs, møter og havnebesøk de siste 30 dagene, og radardeteksjoner, som kommer omtrent fem
        dager forsinket.
      </p>
      <p>
        Åpner du en radardeteksjon uten AIS, ser du <b>hvem det kan være</b>: skip som slo av AIS og
        kunne ha vært der den dagen, med lenke til Sentinel-1-bildet av stedet. Et AIS-brudd viser
        motsatt vei hvilke radardeteksjoner som kan være skipet.
      </p>

      <h3>Hav, infrastruktur og varsler</h3>
      <p>
        <b>Hav og havbunn</b> har havbunnsrelieff (Kartverkets modell med 50–5 m oppløsning nær
        Norge), dybdekurver, soner, iskanten og en lenke til satellittbilder av området du ser på.{' '}
        <b>Infrastruktur</b> har tele- og strømkabler, rørledninger, plattformer og havner; lagene
        fra sjøkartet dukker opp når du zoomer inn. Russiske havner er farget etter type: grønn for
        marinebase eller verft, oransje for olje- og gassterminal og grå for handelshavn.{' '}
        <b>Varsler</b> har navigasjonsvarslene som gjelder nå, og <b>GPS-forstyrrelser</b> fra
        GPSJam: områder der fly meldte dårlig GPS det siste hele døgnet.
      </p>

      <h3>Områdevarsler og deling</h3>
      <p>
        Med <b>Områdevarsler</b> (nede til venstre) overvåker du et område du tegner selv: klikk ut
        hjørnene og avslutt på det første. Varselet kan gjelde bestemte skip eller alle skip.{' '}
        <b>Del</b> kopierer en lenke med skipsfiltrene, det valgte skipet og tidsrommet for sporet.
      </p>

      <h3>Husk</h3>
      <ul>
        <li>AIS sendes av skipet selv og kan slås av eller forfalskes.</li>
        <li>At et skip ikke vises på kartet, betyr ikke at det ikke er der.</li>
        <li>Markeringene er et utgangspunkt. Sjekk kilden før du bygger på dem.</li>
        <li>
          Noen kilder (Global Fishing Watch, OpenSanctions, TeleGeography) kan bare brukes
          ikke-kommersielt.
        </li>
      </ul>
    </div>
  );
}
