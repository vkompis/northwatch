/**
 * Ports Russia uses on the European side: Northern Fleet bases on the Kola Peninsula, the
 * White Sea, the Baltic, the Black Sea and Sea of Azov (with ports in occupied Ukraine), and the
 * Caspian. Positions from Wikidata (CC0): the port or base where it has its own entry,
 * otherwise the town it lies in, which is close enough to centre a satellite image.
 */

export type RussianPortKind = 'naval' | 'oil' | 'trade';

export type RussianPort = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  sea: 'Barents Sea' | 'White Sea' | 'Pechora Sea' | 'Baltic Sea' | 'Black Sea' | 'Sea of Azov' | 'Caspian Sea';
  kind: RussianPortKind;
  note: string;
  /** In Ukraine, occupied by Russia */
  occupied?: boolean;
  /** Satellite image zoom when the default (13) would miss what matters */
  zoom?: number;
};

export const RUSSIAN_PORTS: RussianPort[] = [
  // Kola Peninsula and the Barents Sea: Northern Fleet
  { id: 'severomorsk', name: 'Severomorsk', lat: 69.0692, lon: 33.4167, sea: 'Barents Sea', kind: 'naval', note: 'Northern Fleet headquarters and main surface fleet base.' },
  { id: 'zapadnaya-litsa', name: 'Zapadnaya Litsa (Zaozyorsk)', lat: 69.4508, lon: 32.4372, sea: 'Barents Sea', kind: 'naval', note: 'Northern Fleet nuclear submarine base.', zoom: 12 },
  { id: 'gadzhiyevo', name: 'Gadzhiyevo', lat: 69.2553, lon: 33.3167, sea: 'Barents Sea', kind: 'naval', note: 'Northern Fleet nuclear submarine base.' },
  { id: 'olenya-guba', name: 'Olenya Guba', lat: 69.2142, lon: 33.37, sea: 'Barents Sea', kind: 'naval', note: 'Base for special-purpose and deep-sea submarines (GUGI).' },
  { id: 'vidyayevo', name: 'Vidyayevo', lat: 69.3217, lon: 32.8064, sea: 'Barents Sea', kind: 'naval', note: 'Northern Fleet submarine base in Ara Bay.' },
  { id: 'polyarny', name: 'Polyarny', lat: 69.1983, lon: 33.4561, sea: 'Barents Sea', kind: 'naval', note: 'Northern Fleet base and submarine repair yard.' },
  { id: 'sayda-guba', name: 'Sayda-Guba', lat: 69.2456, lon: 33.2225, sea: 'Barents Sea', kind: 'naval', note: 'Storage of reactor sections from scrapped nuclear submarines.' },
  { id: 'snezhnogorsk', name: 'Snezhnogorsk', lat: 69.1942, lon: 33.2331, sea: 'Barents Sea', kind: 'naval', note: 'Nerpa shipyard: submarine repair and scrapping.' },
  { id: 'roslyakovo', name: 'Roslyakovo', lat: 69.0514, lon: 33.2194, sea: 'Barents Sea', kind: 'naval', note: 'Shipyard 82: repair of Northern Fleet ships.' },
  { id: 'gremikha', name: 'Gremikha (Ostrovnoy)', lat: 68.0531, lon: 39.5131, sea: 'Barents Sea', kind: 'naval', note: 'Former submarine base with stored nuclear waste.' },
  { id: 'liinakhamari', name: 'Liinakhamari', lat: 69.6414, lon: 31.3431, sea: 'Barents Sea', kind: 'naval', note: 'Pechenga Bay, about 40 km from the Norwegian border; closed military area.' },
  { id: 'murmansk', name: 'Murmansk', lat: 68.97, lon: 33.0583, sea: 'Barents Sea', kind: 'trade', note: 'Ice-free commercial port and coal terminal; base of the nuclear icebreakers (Atomflot).' },
  // White Sea and Pechora Sea
  { id: 'severodvinsk', name: 'Severodvinsk', lat: 64.5667, lon: 39.85, sea: 'White Sea', kind: 'naval', note: 'Sevmash and Zvezdochka: building and repair of nuclear submarines.' },
  { id: 'arkhangelsk', name: 'Arkhangelsk', lat: 64.5431, lon: 40.5375, sea: 'White Sea', kind: 'trade', note: 'Commercial port on the Northern Dvina.' },
  { id: 'kandalaksha', name: 'Kandalaksha', lat: 67.1367, lon: 32.4078, sea: 'White Sea', kind: 'trade', note: 'Commercial port.' },
  { id: 'vitino', name: 'Vitino', lat: 67.0761, lon: 32.3342, sea: 'White Sea', kind: 'oil', note: 'Oil and oil product terminal.' },
  { id: 'belomorsk', name: 'Belomorsk', lat: 64.5167, lon: 34.7667, sea: 'White Sea', kind: 'trade', note: 'White Sea end of the White Sea–Baltic Canal.' },
  { id: 'onega', name: 'Onega', lat: 63.9167, lon: 38.0833, sea: 'White Sea', kind: 'trade', note: 'Timber port.' },
  { id: 'naryan-mar', name: 'Naryan-Mar', lat: 67.6378, lon: 53.0067, sea: 'Pechora Sea', kind: 'trade', note: 'River port on the Pechora.' },
  { id: 'varandey', name: 'Varandey', lat: 68.82, lon: 58.07, sea: 'Pechora Sea', kind: 'oil', note: 'Arctic oil export terminal; tankers load at a fixed platform some 20 km offshore.', zoom: 10 },
  // Baltic
  { id: 'kronstadt', name: 'Kronstadt', lat: 59.9908, lon: 29.7747, sea: 'Baltic Sea', kind: 'naval', note: 'Baltic Fleet naval base.' },
  { id: 'baltiysk', name: 'Baltiysk', lat: 54.65, lon: 19.9167, sea: 'Baltic Sea', kind: 'naval', note: 'Baltic Fleet headquarters and main base.' },
  { id: 'st-petersburg', name: 'St. Petersburg', lat: 59.885, lon: 30.215, sea: 'Baltic Sea', kind: 'trade', note: 'Big Port St. Petersburg and the Admiralty and Baltic shipyards.' },
  { id: 'ust-luga', name: 'Ust-Luga', lat: 59.68, lon: 28.38, sea: 'Baltic Sea', kind: 'oil', note: 'Oil, coal and gas terminals; one of the main shadow-fleet loading ports.', zoom: 12 },
  { id: 'primorsk', name: 'Primorsk', lat: 60.3667, lon: 28.6167, sea: 'Baltic Sea', kind: 'oil', note: 'Crude oil and diesel export terminal; one of the main shadow-fleet loading ports.' },
  { id: 'vysotsk', name: 'Vysotsk', lat: 60.6256, lon: 28.5683, sea: 'Baltic Sea', kind: 'oil', note: 'Oil product terminal and LNG plant.' },
  { id: 'vyborg', name: 'Vyborg', lat: 60.7106, lon: 28.7497, sea: 'Baltic Sea', kind: 'trade', note: 'Commercial port and shipyard.' },
  { id: 'kaliningrad', name: 'Kaliningrad', lat: 54.69, lon: 20.45, sea: 'Baltic Sea', kind: 'trade', note: 'Commercial port of the exclave, reached by a canal from Baltiysk.' },
  // Black Sea and Sea of Azov
  { id: 'novorossiysk', name: 'Novorossiysk', lat: 44.7167, lon: 37.7667, sea: 'Black Sea', kind: 'naval', note: 'Black Sea Fleet base and the Sheskharis oil terminal.', zoom: 12 },
  { id: 'tuapse', name: 'Tuapse', lat: 44.0961, lon: 39.0617, sea: 'Black Sea', kind: 'oil', note: 'Oil terminal at the Tuapse refinery.' },
  { id: 'taman', name: 'Taman', lat: 45.2167, lon: 36.7167, sea: 'Black Sea', kind: 'oil', note: 'Oil, gas and bulk terminals at the Kerch Strait.', zoom: 12 },
  { id: 'port-kavkaz', name: 'Port Kavkaz', lat: 45.3333, lon: 36.6667, sea: 'Black Sea', kind: 'trade', note: 'Kerch Strait ferry and transshipment port.' },
  { id: 'temryuk', name: 'Temryuk', lat: 45.3269, lon: 37.3778, sea: 'Sea of Azov', kind: 'trade', note: 'Commercial port.' },
  { id: 'rostov', name: 'Rostov-on-Don', lat: 47.2225, lon: 39.71, sea: 'Sea of Azov', kind: 'trade', note: 'River and sea port on the Don.' },
  { id: 'azov', name: 'Azov', lat: 47.119, lon: 39.418, sea: 'Sea of Azov', kind: 'trade', note: 'River and sea port on the Don.' },
  { id: 'taganrog', name: 'Taganrog', lat: 47.2028, lon: 38.9486, sea: 'Sea of Azov', kind: 'trade', note: 'Commercial port.' },
  { id: 'yeysk', name: 'Yeysk', lat: 46.7111, lon: 38.2733, sea: 'Sea of Azov', kind: 'trade', note: 'Commercial port.' },
  // Occupied Ukraine
  { id: 'sevastopol', name: 'Sevastopol', lat: 44.605, lon: 33.5225, sea: 'Black Sea', kind: 'naval', note: 'Black Sea Fleet headquarters.', occupied: true, zoom: 12 },
  { id: 'feodosia', name: 'Feodosia', lat: 45.0167, lon: 35.4333, sea: 'Black Sea', kind: 'trade', note: 'Port and oil depot.', occupied: true },
  { id: 'kerch', name: 'Kerch', lat: 45.3386, lon: 36.468, sea: 'Black Sea', kind: 'trade', note: 'Port and shipyard at the Kerch Strait.', occupied: true },
  { id: 'berdiansk', name: 'Berdiansk', lat: 46.7556, lon: 36.7889, sea: 'Sea of Azov', kind: 'trade', note: 'Commercial port.', occupied: true },
  { id: 'mariupol', name: 'Mariupol', lat: 47.09, lon: 37.56, sea: 'Sea of Azov', kind: 'trade', note: 'Commercial port.', occupied: true },
  // Caspian
  { id: 'kaspiysk', name: 'Kaspiysk', lat: 42.8833, lon: 47.6333, sea: 'Caspian Sea', kind: 'naval', note: 'Caspian Flotilla headquarters.' },
  { id: 'makhachkala', name: 'Makhachkala', lat: 42.9825, lon: 47.505, sea: 'Caspian Sea', kind: 'trade', note: 'Commercial and oil port.' },
  { id: 'astrakhan', name: 'Astrakhan', lat: 46.35, lon: 48.035, sea: 'Caspian Sea', kind: 'trade', note: 'River port on the Volga.' },
  { id: 'olya', name: 'Olya', lat: 45.785, lon: 47.5339, sea: 'Caspian Sea', kind: 'trade', note: 'Port on the route to Iran.' },
];

export const RUSSIAN_PORT_KIND_LABEL: Record<RussianPortKind, string> = {
  naval: 'Naval base or shipyard',
  oil: 'Oil or gas terminal',
  trade: 'Commercial port',
};

/** Map colours by kind: the military green of the ship markers, oil amber, trade slate */
export const RUSSIAN_PORT_COLOURS: Record<RussianPortKind, string> = {
  naval: '#4d9a1f',
  oil: '#f59e0b',
  trade: '#94a3b8',
};

export function russianPortsGeoJSON() {
  return {
    type: 'FeatureCollection' as const,
    features: RUSSIAN_PORTS.map((p) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
      properties: { id: p.id, name: p.name, kind: p.kind, occupied: p.occupied ? 1 : 0 },
    })),
  };
}
