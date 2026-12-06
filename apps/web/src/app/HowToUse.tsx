'use client';

import { HEADER_COLORS } from '@svalmap/ui';
import { LastSeenMarker, MasterMarker, SANCTION_EDGE, SHADOW_EDGE, SpoofMarker, StarMarker, TriangleMarker, WarningMarker } from './LayerRow';

/** The "Hjelp" panel: what each part of the map shows, and what it cannot tell you. */
export default function HowToUse() {
  return (
    <div className="guide">
      <h3>Skip på kartet</h3>
      <p>
        I Norges økonomiske sone, fiskerisonen ved Jan Mayen og vernesonen ved Svalbard vises alle
        registrerte skip. Lenger ut og i Østersjøen vises bare russiske, sanksjonerte, militære
        skip, forskningsskip, skyggeflåten og skip med tegn på AIS-forfalskning. Russiske
        forskningsskip følges over hele verden. Fargen viser flagget; zoomet inn peker trekanten
        dit skipet går.
      </p>
      <ul className="guide-keys">
        <li>
          <WarningMarker edge={SANCTION_EDGE} /> På en sanksjonsliste (EU, USA, Storbritannia, Canada, …)
        </li>
        <li>
          <WarningMarker edge={SHADOW_EDGE} /> Skyggeflåten (ukrainsk etterretning, GUR)
        </li>
        <li>
          <MasterMarker /> Kapteinen er på GURs liste over sanksjonerte kapteiner
        </li>
        <li>
          <SpoofMarker /> Mulig AIS-forfalskning
        </li>
        <li>
          <LastSeenMarker /> Russisk forskningsskips siste kjente posisjon (Global Fishing Watch).
          Kan være uker gammel; datoen står ved navnet
        </li>
        <li>
          <StarMarker /> På overvåkingslisten din
        </li>
        <li>
          <TriangleMarker color={HEADER_COLORS.russia} /> Russisk flagg
        </li>
      </ul>
      <p>
        <b>Skip</b> filtrerer hva som vises: velg en hurtigvisning, eller kryss av under «Vis bare».
      </p>

      <h3>Skipskortet</h3>
      <p>
        Klikk på et skip, eller søk på navn, MMSI eller IMO. <b>Lister</b> viser hvilken liste
        skipet står på, under hvilket navn og IMO, og om treffet er på IMO eller bare MMSI. Et
        treff bare på MMSI mot et skip med annet navn er ofte et gjenbrukt nummer. FleetLeaks
        vises som støtte, eller som et hint når den har et skip våre lister mangler.{' '}
        <b>Slå opp</b> åpner skipet hos VesselFinder, MarineTraffic, sanksjonslistene og i
        satellittbilder. Notater lagres bare i denne nettleseren.
      </p>
      <p>
        <b>Mulig AIS-forfalskning</b> meldes bare for det ingen ekte skip kan rapportere: kurs over
        360°, 40 knop eller mer for laste-, tank-, fiske- og slepefartøy, posisjoner som hopper
        lenger enn et skip kan seile, eller flere skip som melder samme punkt i umulig fart. Det
        siste tyder på forfalsket GPS; skipene er trolig et annet sted, og <b>Aktivitet</b> viser
        punktet. Én enkelt feil posisjon er ikke nok.
      </p>
      <p>
        <b>Tidslinjen</b> viser fart, posisjonsmeldinger, brudd og Fishing Watch-hendelser. Hold
        over eller dra langs den for å se hvor skipet var; ▶ spiller av.
      </p>

      <h3>Aktivitet</h3>
      <p>
        <b>Stopp, møter og opphold over kabler</b> markerer skip av interesse som ligger stille
        eller tett på et annet skip, og alle skip under 2 knop i 30 minutter innen 500 m fra en
        kabel eller rørledning. <b>Global Fishing Watch</b> gir 30 dager med AIS-brudd, opphold til
        sjøs, møter og havnebesøk, og radardeteksjoner (omtrent 5 dager forsinket).
      </p>
      <p>
        Åpne en radardeteksjon uten AIS for å se <b>hvem det kan være</b>: skip som gikk mørke og
        kan ha vært der den dagen, med lenke til Sentinel-1 for samme sted og dag. Et AIS-brudd
        viser radardeteksjonene skipet kan ha vært.
      </p>

      <h3>Hav, infrastruktur og varsler</h3>
      <p>
        <b>Hav og havbunn</b>: havbunnsrelieff (Kartverkets 50–5 m-modell nær Norge),
        dybdekurver, soner, iskant og satellittbilder av området du ser på.{' '}
        <b>Infrastruktur</b>: tele- og strømkabler, rørledninger, plattformer og havner;
        sjøkartlagene kommer når du zoomer inn. Fargene på russiske havner: grønn er marinebase
        eller verft, oransje olje- eller gassterminal, grå handelshavn. <b>Varsler</b>:
        navigasjonsvarsler i kraft og <b>GPS-forstyrrelser</b> fra GPSJam, der fly meldte dårlig
        GPS siste hele døgn.
      </p>

      <h3>Områdevarsler og deling</h3>
      <p>
        <b>Områdevarsler</b> (nede til venstre) overvåker et område du tegner (klikk hjørnene og
        lukk på det første) for valgte skip eller alle skip. <b>Del</b> kopierer en lenke med
        skipsfiltrene, valgt skip og sporlengden.
      </p>

      <h3>Les med omhu</h3>
      <ul>
        <li>AIS meldes av skipet selv og kan slås av eller forfalskes.</li>
        <li>Ingen skip på kartet betyr ikke ingen skip på sjøen.</li>
        <li>Markeringer og spor her er utgangspunkt; sjekk kilden før du stoler på dem.</li>
        <li>
          Noen kilder (Global Fishing Watch, OpenSanctions, TeleGeography) er bare til ikke-kommersiell
          bruk.
        </li>
      </ul>
    </div>
  );
}
