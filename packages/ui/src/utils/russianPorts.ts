/**
 * Ports Russia uses on the European side: Northern Fleet bases and the shipyards on the Kola
 * Peninsula and the White Sea, the Baltic, the Black Sea and Sea of Azov (with ports in occupied
 * Ukraine), and the Caspian, plus the Russian settlement of Barentsburg on Svalbard. Positions
 * from Wikidata (CC0) or, for the shipyards, OpenStreetMap: the port, base or yard where it has
 * its own entry, otherwise the town it lies in, which is close enough to centre a satellite image.
 */

export type RussianPortKind = 'naval' | 'oil' | 'trade' | 'air' | 'army';

export type RussianPort = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Sea for ports; airfields give `region` instead */
  sea?:
    | 'Barentshavet'
    | 'Kvitsjøen'
    | 'Petsjorahavet'
    | 'Isfjorden, Svalbard'
    | 'Østersjøen'
    | 'Svartehavet'
    | 'Azovhavet'
    | 'Kaspihavet';
  kind: RussianPortKind;
  /** Where an inland site lies, shown where ports show their sea */
  region?: string;
  note: string;
  /** In Ukraine, occupied by Russia */
  occupied?: boolean;
  /** A shipyard rather than a base (shown with the naval colour) */
  yard?: boolean;
  /** Satellite image zoom when the usual close-up (300 m scale) would miss what matters */
  zoom?: number;
  /** A live camera the owner publishes for anyone to watch */
  webcam?: { url: string; label: string; source: string };
};

export const RUSSIAN_PORTS: RussianPort[] = [
  // Kola Peninsula and the Barents Sea: Northern Fleet
  { id: 'severomorsk', name: 'Severomorsk', lat: 69.0692, lon: 33.4167, sea: 'Barentshavet', kind: 'naval', note: 'Hovedkvarter for Nordflåten og hovedbase for overflatefartøyene.' },
  { id: 'zapadnaya-litsa', name: 'Zapadnaya Litsa (Zaozyorsk)', lat: 69.4508, lon: 32.4372, sea: 'Barentshavet', kind: 'naval', note: 'Base for Nordflåtens atomubåter.' },
  { id: 'gadzhiyevo', name: 'Gadzhiyevo', lat: 69.2553, lon: 33.3167, sea: 'Barentshavet', kind: 'naval', note: 'Base for Nordflåtens atomubåter.' },
  { id: 'olenya-guba', name: 'Olenya Guba', lat: 69.2142, lon: 33.37, sea: 'Barentshavet', kind: 'naval', note: 'Base for spesialubåter og dyphavsubåter (GUGI).' },
  { id: 'vidyayevo', name: 'Vidyayevo', lat: 69.3217, lon: 32.8064, sea: 'Barentshavet', kind: 'naval', note: 'Nordflåtens ubåtbase i Arabukta.' },
  { id: 'polyarny', name: 'Polyarny', lat: 69.1983, lon: 33.4561, sea: 'Barentshavet', kind: 'naval', note: 'Nordflåtebase og ubåtverft.' },
  { id: 'sayda-guba', name: 'Sayda-Guba', lat: 69.2456, lon: 33.2225, sea: 'Barentshavet', kind: 'naval', note: 'Lager for reaktorseksjoner fra hugde atomubåter.' },
  { id: 'snezhnogorsk', name: 'Snezhnogorsk', lat: 69.1942, lon: 33.2331, sea: 'Barentshavet', kind: 'naval', yard: true, note: 'Nerpa-verftet: reparasjon og hugging av ubåter.' },
  { id: 'roslyakovo', name: 'Roslyakovo', lat: 69.0514, lon: 33.2194, sea: 'Barentshavet', kind: 'naval', yard: true, note: 'Verft 82: reparasjon av Nordflåtens skip.' },
  { id: 'srz-35', name: 'Verft 35 (Murmansk)', lat: 69.0284, lon: 33.0753, sea: 'Barentshavet', kind: 'naval', yard: true, note: 'Zvjozdotsjkas verft i Murmansk: reparasjon av Nordflåtens overflateskip, også hangarskipet Admiral Kuznetsov.' },
  { id: 'kola-yard', name: 'Kola-verftet (Belokamenka)', lat: 69.0826, lon: 33.1956, sea: 'Barentshavet', kind: 'naval', yard: true, note: 'Novateks verft der de flytende LNG-anleggene til Arctic LNG 2 bygges.' },
  { id: 'gremikha', name: 'Gremikha (Ostrovnoy)', lat: 68.0531, lon: 39.5131, sea: 'Barentshavet', kind: 'naval', note: 'Tidligere ubåtbase med lagret atomavfall.' },
  { id: 'liinakhamari', name: 'Liinakhamari', lat: 69.6414, lon: 31.3431, sea: 'Barentshavet', kind: 'naval', note: 'Petsjengafjorden, omkring 40 km fra norskegrensen; lukket militært område.' },
  { id: 'murmansk', name: 'Murmansk', lat: 68.97, lon: 33.0583, sea: 'Barentshavet', kind: 'trade', note: 'Isfri handelshavn og kullterminal; base for de atomdrevne isbryterne (Atomflot).' },
  // White Sea and Pechora Sea
  { id: 'sevmash', name: 'Sevmasj (Severodvinsk)', lat: 64.577, lon: 39.8257, sea: 'Kvitsjøen', kind: 'naval', yard: true, note: 'Russlands største verft: bygger Nordflåtens atomubåter.' },
  { id: 'zvezdochka', name: 'Zvjozdotsjka (Severodvinsk)', lat: 64.5915, lon: 39.8171, sea: 'Kvitsjøen', kind: 'naval', yard: true, note: 'Reparasjon og modernisering av atomubåter og overflateskip.' },
  { id: 'krasnaya-kuznitsa', name: 'Krasnaja Kuznitsa (Arkhangelsk)', lat: 64.5682, lon: 40.514, sea: 'Kvitsjøen', kind: 'naval', yard: true, note: 'Skipsreparasjonsverft i Solombala, en del av Zvjozdotsjka.' },
  { id: 'arkhangelsk', name: 'Arkhangelsk', lat: 64.5431, lon: 40.5375, sea: 'Kvitsjøen', kind: 'trade', note: 'Handelshavn ved Nord-Dvina.' },
  { id: 'kandalaksha', name: 'Kandalaksha', lat: 67.1367, lon: 32.4078, sea: 'Kvitsjøen', kind: 'trade', note: 'Handelshavn.' },
  { id: 'vitino', name: 'Vitino', lat: 67.0761, lon: 32.3342, sea: 'Kvitsjøen', kind: 'oil', note: 'Terminal for olje og oljeprodukter.' },
  { id: 'belomorsk', name: 'Belomorsk', lat: 64.5167, lon: 34.7667, sea: 'Kvitsjøen', kind: 'trade', note: 'Kvitsjø-enden av Kvitsjøkanalen.' },
  { id: 'onega', name: 'Onega', lat: 63.9167, lon: 38.0833, sea: 'Kvitsjøen', kind: 'trade', note: 'Tømmerhavn.' },
  { id: 'naryan-mar', name: 'Naryan-Mar', lat: 67.6378, lon: 53.0067, sea: 'Petsjorahavet', kind: 'trade', note: 'Elvehavn ved Petsjora.' },
  { id: 'varandey', name: 'Varandey', lat: 68.82, lon: 58.07, sea: 'Petsjorahavet', kind: 'oil', note: 'Arktisk oljeeksportterminal; tankskipene laster ved en fast plattform omkring 20 km til havs.', zoom: 10 },
  // Svalbard (Norway): Arktikugol's mining town, which publishes a camera on its square
  {
    id: 'barentsburg',
    name: 'Barentsburg',
    lat: 78.0667,
    lon: 14.2167,
    sea: 'Isfjorden, Svalbard',
    kind: 'trade',
    note: 'Arktikugols gruvesamfunn og kai på Svalbard, under norsk suverenitet.',
    webcam: {
      url: 'http://web.bar.arcticugol.ru:10190/video206.mjpg?resolution=&fps=',
      label: 'Webkamera, Leninplassen',
      source: 'Arktikugol',
    },
  },
  // Baltic
  { id: 'kronstadt', name: 'Kronstadt', lat: 59.9908, lon: 29.7747, sea: 'Østersjøen', kind: 'naval', note: 'Base for Østersjøflåten.' },
  { id: 'baltiysk', name: 'Baltiysk', lat: 54.65, lon: 19.9167, sea: 'Østersjøen', kind: 'naval', note: 'Hovedkvarter og hovedbase for Østersjøflåten.' },
  { id: 'st-petersburg', name: 'St. Petersburg', lat: 59.885, lon: 30.215, sea: 'Østersjøen', kind: 'trade', note: 'Storhavnen St. Petersburg og Admiralitets- og Baltijskij-verftene.' },
  { id: 'ust-luga', name: 'Ust-Luga', lat: 59.68, lon: 28.38, sea: 'Østersjøen', kind: 'oil', note: 'Olje-, kull- og gassterminaler; en av skyggeflåtens viktigste lastehavner.' },
  { id: 'primorsk', name: 'Primorsk', lat: 60.3667, lon: 28.6167, sea: 'Østersjøen', kind: 'oil', note: 'Eksportterminal for råolje og diesel; en av skyggeflåtens viktigste lastehavner.' },
  { id: 'vysotsk', name: 'Vysotsk', lat: 60.6256, lon: 28.5683, sea: 'Østersjøen', kind: 'oil', note: 'Terminal for oljeprodukter og LNG-anlegg.' },
  { id: 'vyborg', name: 'Vyborg', lat: 60.7106, lon: 28.7497, sea: 'Østersjøen', kind: 'trade', note: 'Handelshavn og verft.' },
  { id: 'kaliningrad', name: 'Kaliningrad', lat: 54.69, lon: 20.45, sea: 'Østersjøen', kind: 'trade', note: 'Eksklavens handelshavn, nådd gjennom en kanal fra Baltijsk.' },
  // Black Sea and Sea of Azov
  { id: 'novorossiysk', name: 'Novorossiysk', lat: 44.7167, lon: 37.7667, sea: 'Svartehavet', kind: 'naval', note: 'Base for Svartehavsflåten og oljeterminalen Sjeskharis.' },
  { id: 'tuapse', name: 'Tuapse', lat: 44.0961, lon: 39.0617, sea: 'Svartehavet', kind: 'oil', note: 'Oljeterminal ved raffineriet i Tuapse.' },
  { id: 'taman', name: 'Taman', lat: 45.2167, lon: 36.7167, sea: 'Svartehavet', kind: 'oil', note: 'Olje-, gass- og bulkterminaler ved Kertsjstredet.' },
  { id: 'port-kavkaz', name: 'Port Kavkaz', lat: 45.3333, lon: 36.6667, sea: 'Svartehavet', kind: 'trade', note: 'Ferje- og omlastingshavn ved Kertsjstredet.' },
  { id: 'temryuk', name: 'Temryuk', lat: 45.3269, lon: 37.3778, sea: 'Azovhavet', kind: 'trade', note: 'Handelshavn.' },
  { id: 'rostov', name: 'Rostov ved Don', lat: 47.2225, lon: 39.71, sea: 'Azovhavet', kind: 'trade', note: 'Elve- og sjøhavn ved Don.' },
  { id: 'azov', name: 'Azov', lat: 47.119, lon: 39.418, sea: 'Azovhavet', kind: 'trade', note: 'Elve- og sjøhavn ved Don.' },
  { id: 'taganrog', name: 'Taganrog', lat: 47.2028, lon: 38.9486, sea: 'Azovhavet', kind: 'trade', note: 'Handelshavn.' },
  { id: 'yeysk', name: 'Yeysk', lat: 46.7111, lon: 38.2733, sea: 'Azovhavet', kind: 'trade', note: 'Handelshavn.' },
  // Occupied Ukraine
  { id: 'sevastopol', name: 'Sevastopol', lat: 44.605, lon: 33.5225, sea: 'Svartehavet', kind: 'naval', note: 'Hovedkvarter for Svartehavsflåten.', occupied: true },
  { id: 'feodosia', name: 'Feodosia', lat: 45.0167, lon: 35.4333, sea: 'Svartehavet', kind: 'trade', note: 'Havn og oljelager.', occupied: true },
  { id: 'kerch', name: 'Kerch', lat: 45.3386, lon: 36.468, sea: 'Svartehavet', kind: 'trade', note: 'Havn og verft ved Kertsjstredet.', occupied: true },
  { id: 'berdiansk', name: 'Berdiansk', lat: 46.7556, lon: 36.7889, sea: 'Azovhavet', kind: 'trade', note: 'Handelshavn.', occupied: true },
  { id: 'mariupol', name: 'Mariupol', lat: 47.09, lon: 37.56, sea: 'Azovhavet', kind: 'trade', note: 'Handelshavn.', occupied: true },
  // Caspian
  { id: 'kaspiysk', name: 'Kaspiysk', lat: 42.8833, lon: 47.6333, sea: 'Kaspihavet', kind: 'naval', note: 'Hovedkvarter for Kaspiflotiljen.' },
  { id: 'makhachkala', name: 'Makhachkala', lat: 42.9825, lon: 47.505, sea: 'Kaspihavet', kind: 'trade', note: 'Handels- og oljehavn.' },
  { id: 'astrakhan', name: 'Astrakhan', lat: 46.35, lon: 48.035, sea: 'Kaspihavet', kind: 'trade', note: 'Elvehavn ved Volga.' },
  { id: 'olya', name: 'Olya', lat: 45.785, lon: 47.5339, sea: 'Kaspihavet', kind: 'trade', note: 'Havn på ruten til Iran.' },
];

export const RUSSIAN_PORT_KIND_LABEL: Record<RussianPortKind, string> = {
  naval: 'Marinebase eller verft',
  oil: 'Olje- eller gassterminal',
  trade: 'Handelshavn',
  air: 'Militærflyplass',
  army: 'Hærbase eller garnison',
};

/** Map colours by kind: the military green of the ship markers, oil amber, trade slate */
export const RUSSIAN_PORT_COLOURS: Record<RussianPortKind, string> = {
  naval: '#4d9a1f',
  oil: '#f59e0b',
  trade: '#94a3b8',
  air: '#38bdf8',
  army: '#f472b6',
};

/**
 * Military airfields Russia flies from towards the Barents Sea, the Norwegian Sea and the
 * Baltic. Positions from Wikidata (CC0). The satellite links open wide enough for the runways.
 */
export const RUSSIAN_AIRFIELDS: RussianPort[] = [
  // Kola Peninsula
  { id: 'olenya', name: 'Olenya', lat: 68.1517, lon: 33.47, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Langtrekkende bombefly og maritime patruljefly.' },
  { id: 'severomorsk-1', name: 'Severomorsk-1', lat: 69.0317, lon: 33.4183, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Nordflåtens hovedflyplass for marineflyvåpenet.' },
  { id: 'severomorsk-2', name: 'Severomorsk-2', lat: 69.015, lon: 33.2917, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Nordflåtens helikopterbase.' },
  { id: 'severomorsk-3', name: 'Severomorsk-3', lat: 68.8667, lon: 33.7167, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Base for hangarskipsflyene (Su-33, MiG-29K).' },
  { id: 'kilpyavr', name: 'Kilpyavr', lat: 69.0967, lon: 32.4083, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Avskjæringsjagerfly (MiG-31).' },
  { id: 'monchegorsk', name: 'Monchegorsk', lat: 67.9867, lon: 33.0183, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Luftforsvarets flybase.' },
  { id: 'luostari', name: 'Luostari (Korzunovo)', lat: 69.4, lon: 30.9883, region: 'Kolahalvøya', kind: 'air', zoom: 12, note: 'Hærens flyplass ved Petsjenga, omkring 16 km fra norskegrensen, brukt til øving for kjøretøy og infanteri. To nye øvingsfelt og støttebygg ryddet 2025–2026 (Reuters, desember 2026).' },
  // White Sea and inland bases of the Northern Fleet
  { id: 'lakhta', name: 'Lakhta (Katunino)', lat: 64.3833, lon: 40.7167, region: 'Arkhangelsk', kind: 'air', zoom: 12, note: 'Militær flyplass ved Arkhangelsk.' },
  { id: 'fedotovo', name: 'Fedotovo (Kipelovo)', lat: 59.1883, lon: 39.1233, region: 'Vologda', kind: 'air', zoom: 12, note: 'Base for Nordflåtens Tu-142 ubåtjaktfly.' },
  { id: 'besovets', name: 'Besovets (Petrozavodsk)', lat: 61.885, lon: 34.1567, region: 'Karelen', kind: 'air', zoom: 12, note: 'Jagerfly nær finskegrensen.' },
  // Arctic
  { id: 'rogachevo', name: 'Rogachevo', lat: 71.6167, lon: 52.4783, region: 'Novaja Semlja', kind: 'air', zoom: 12, note: 'Arktisk flybase på Novaja Semlja.' },
  { id: 'amderma', name: 'Amderma', lat: 69.7633, lon: 61.5633, region: 'Karahavet', kind: 'air', zoom: 12, note: 'Arktisk flyplass ved Karastredet.' },
  { id: 'nagurskoye', name: 'Nagurskoye', lat: 80.8023, lon: 47.6694, region: 'Frans Josefs land', kind: 'air', zoom: 12, note: 'Arktisk flybase på Frans Josefs land.' },
  // Baltic
  { id: 'chkalovsk', name: 'Chkalovsk', lat: 54.7667, lon: 20.3967, region: 'Kaliningrad', kind: 'air', zoom: 12, note: 'Østersjøflåtens marineflyvåpen.' },
  { id: 'donskoye', name: 'Donskoye', lat: 54.9349, lon: 19.9825, region: 'Kaliningrad', kind: 'air', zoom: 12, note: 'Østersjøflåtens flyplass.' },
];

/**
 * Army bases near Finland and Norway that are being built or expanded, from Reuters' satellite
 * analysis of 4 December 2026 and Yle's. Positions from OpenStreetMap and satellite imagery;
 * where the new construction itself has no published position, the note says so. (The training
 * ground at Korzunovo is on the Luostari airfield above.)
 */
export const RUSSIAN_BASES: RussianPort[] = [
  { id: 'novaya-vilga', name: 'Novaja Vilga', lat: 61.8147, lon: 34.1616, region: 'Karelen', kind: 'army', zoom: 12, note: 'Ny militærby for deler av 44. armékorps, omkring 170 km fra finskegrensen: skog tilsvarende 116 fotballbaner ryddet og minst 13 bygg reist fra oktober 2025 til oktober 2026 (Reuters). Punktet er landsbyen; byggeplassen ligger ved den.' },
  { id: 'petrozavodsk-depot', name: 'Petrozavodsk, materiellager', lat: 61.8315, lon: 34.2511, region: 'Karelen', kind: 'army', zoom: 13, note: 'Det største lageret for militært materiell nær Finland, med stridsvogner, kjøretøy og artilleri i rekker og haller. Tre nye bygg og mer ryddet skog i 2026, kanskje bunkere for ammunisjon (Reuters).' },
  { id: 'rybka', name: 'Rybka (Petrozavodsk)', lat: 61.8002, lon: 34.2762, region: 'Karelen', kind: 'army', zoom: 13, note: 'Garnison fra sovjettiden ved varmekraftverket som ryddes og pusses opp, med nye brakker planlagt; trolig for den nye jernbanebrigaden (Yle, Reuters). Omtrentlig posisjon.' },
  { id: 'kamenka', name: 'Kamenka', lat: 60.4456, lon: 29.0853, region: 'Leningrad oblast', kind: 'army', zoom: 12, note: 'Garnison for 69. motoriserte infanteridivisjon, omkring 60 km fra finskegrensen. Nye skytebaner og lagerbygg bygges sør for garnisonen (Reuters, november 2026).' },
];

/** Airfields and army bases together: one layer, one menu row */
export const RUSSIAN_MILITARY_SITES: RussianPort[] = [...RUSSIAN_AIRFIELDS, ...RUSSIAN_BASES];

export function russianPortsGeoJSON(sites: RussianPort[] = RUSSIAN_PORTS) {
  return {
    type: 'FeatureCollection' as const,
    features: sites.map((p) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
      properties: { id: p.id, name: p.name, kind: p.kind, occupied: p.occupied ? 1 : 0 },
    })),
  };
}
