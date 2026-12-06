/**
 * Map AIS shipType / shipTypeCode → coarse filter buckets (NAIS-style).
 * Military / law enforcement is a marker category (see vesselCategory), not a type bucket.
 * `device` is assigned by MMSI heuristics (buoys, beacons), never from the AIS type.
 */

export const SHIP_CLASS_KEYS = [
  'fishing',
  'cargo',
  'tanker',
  'passenger',
  'pleasure',
  'hsc',
  'tugWork',
  'other',
  'unknown',
  'device',
] as const;

export type ShipClass = (typeof SHIP_CLASS_KEYS)[number];

export const SHIP_CLASS_LABELS: Record<ShipClass, string> = {
  fishing: 'Fiskefartøy',
  cargo: 'Lasteskip',
  tanker: 'Tankskip',
  passenger: 'Passasjerskip',
  pleasure: 'Fritidsbåt / seilbåt',
  hsc: 'Hurtiggående fartøy',
  tugWork: 'Slepebåt / los / arbeidsfartøy',
  other: 'Annet',
  unknown: 'Ukjent type',
  device: 'Bøyer og AIS-enheter',
};

/** AIS ship type names (English, as the server and feeds give them) in Norwegian */
const SHIP_TYPE_NB: Record<string, string> = {
  unknown: 'Ukjent',
  'not available': 'Ikke oppgitt',
  'reserved for future use': 'Reservert',
  reserved: 'Reservert',
  'wing in ground': 'Bakkeeffektfartøy',
  wig: 'Bakkeeffektfartøy',
  fishing: 'Fiskefartøy',
  towing: 'Slep',
  'towing >200m or >25m': 'Slep over 200 m eller 25 m bredt',
  'dredging/underwater ops': 'Mudring / undervannsarbeid',
  'diving ops': 'Dykkeoperasjoner',
  'military ops': 'Militære operasjoner',
  sailing: 'Seilbåt',
  'pleasure craft': 'Fritidsbåt',
  'high speed craft': 'Hurtiggående fartøy',
  hsc: 'Hurtiggående fartøy',
  'pilot vessel': 'Losfartøy',
  'search and rescue': 'Redningsfartøy',
  tug: 'Slepebåt',
  'port tender': 'Havnefartøy',
  'anti-pollution': 'Oljevernfartøy',
  'law enforcement': 'Myndighetsfartøy',
  'spare - local vessel': 'Lokalt fartøy',
  'medical transport': 'Ambulansefartøy',
  'noncombatant ship': 'Ikke-stridende fartøy',
  passenger: 'Passasjerskip',
  cargo: 'Lasteskip',
  tanker: 'Tankskip',
  'other type': 'Annet',
  other: 'Annet',
};

/**
 * "Cargo, Hazardous A" → "Lasteskip, farlig last A"; "Tanker, No additional info" → "Tankskip";
 * names not in the table are left as they are.
 */
export function shipTypeLabel(shipType: unknown): string {
  const raw = String(shipType ?? '').trim();
  if (!raw) return '';
  const whole = SHIP_TYPE_NB[raw.toLowerCase()];
  if (whole) return whole;
  const m = raw.match(/^(.+?)(?:,\s*(.+)|\s*\((reserved)\))$/i);
  if (!m) return raw;
  const base = SHIP_TYPE_NB[m[1].toLowerCase()];
  if (!base) return raw;
  const rest = (m[2] || '').trim();
  const hazard = rest.match(/^hazardous\s+([A-D])$/i);
  if (hazard) return `${base}, farlig last ${hazard[1].toUpperCase()}`;
  return base;
}

function fromCode(n: number): ShipClass | null {
  if (!Number.isFinite(n) || n <= 0) return 'unknown';
  if (n === 30) return 'fishing';
  if (n === 36 || n === 37) return 'pleasure';
  if (n >= 40 && n <= 49) return 'hsc';
  if (
    n === 31 ||
    n === 32 ||
    n === 33 ||
    n === 34 ||
    (n >= 50 && n <= 54) ||
    n === 56 ||
    n === 57 ||
    n === 58
  ) {
    return 'tugWork';
  }
  if (n >= 60 && n <= 69) return 'passenger';
  if (n >= 70 && n <= 79) return 'cargo';
  if (n >= 80 && n <= 89) return 'tanker';
  if (n >= 90 && n <= 99) return 'other';
  if (n >= 20 && n <= 29) return 'other';
  if (n >= 1 && n <= 19) return 'other';
  return null;
}

function fromLabel(raw: string): ShipClass {
  const s = raw.toLowerCase().trim();
  if (!s || s === 'not available' || s === 'n/a' || s === 'null' || s === 'unknown') {
    return 'unknown';
  }
  if (s.includes('fish')) return 'fishing';
  if (s.includes('tanker')) return 'tanker';
  if (s.includes('cargo')) return 'cargo';
  if (s.includes('passenger')) return 'passenger';
  if (s.includes('pleasure') || s.includes('sailing')) return 'pleasure';
  if (s.includes('high speed') || s.startsWith('hsc')) return 'hsc';
  if (
    s.includes('tug') ||
    s.includes('tow') ||
    s.includes('pilot') ||
    s.includes('port tender') ||
    s.includes('dredg') ||
    s.includes('diving') ||
    s.includes('anti-pollution') ||
    s.includes('search and rescue') ||
    s.includes('medical') ||
    s.includes('local vessel') ||
    s.includes('spare')
  ) {
    return 'tugWork';
  }
  if (s.includes('other') || s.includes('wig') || s.includes('reserved')) return 'other';
  return 'other';
}

/** Resolve coarse ship class from AIS type string and/or numeric code. */
export function resolveShipClass(
  shipType?: string | number | null,
  shipTypeCode?: number | null
): ShipClass {
  if (shipTypeCode != null) {
    const fromN = fromCode(Number(shipTypeCode));
    if (fromN) return fromN;
  }
  if (typeof shipType === 'number') {
    const fromN = fromCode(shipType);
    if (fromN) return fromN;
  }
  if (shipType == null || shipType === '') return 'unknown';
  const asNum = Number(shipType);
  if (Number.isFinite(asNum) && String(shipType).trim() !== '' && !/[a-z]/i.test(String(shipType))) {
    const fromN = fromCode(asNum);
    if (fromN) return fromN;
  }
  return fromLabel(String(shipType));
}
