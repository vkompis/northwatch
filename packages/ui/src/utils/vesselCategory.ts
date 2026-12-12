/** Vessel category / color helpers — source of truth matching scripts-runner legend */

import {
  isRussianResearchVessel,
  RESEARCH_COLOR,
} from './russianResearchVessels';
import { MID_COUNTRIES } from './mid';

export type VesselCategory =
  | 'norway'
  | 'russia'
  | 'eu'
  | 'china'
  | 'military'
  | 'research'
  | 'rest';

/** Flag / MID country bucket — independent of military/research marker category. */
export type FlagCountry = 'norway' | 'russia' | 'eu' | 'china' | 'rest';

export const HEADER_COLORS: Record<VesselCategory, string> = {
  norway: '#ff4040',
  russia: '#4dd0ff',
  eu: '#2b2bcc',
  china: '#f2c403',
  military: '#2b6206', // matches Mapmarkers/Militarycircle.svg
  research: RESEARCH_COLOR,
  rest: '#f7f7f7',
};

export function headerTextColor(cat: VesselCategory): string {
  return cat === 'rest' ? '#111' : '#fff';
}

const EU_ISO = new Set([
  'se', 'dk', 'fi', 'de', 'nl', 'fr', 'es', 'pt', 'it', 'gr', 'ie', 'pl', 'ee', 'lv', 'lt',
  'be', 'bg', 'ro', 'cz', 'sk', 'si', 'hr', 'cy', 'mt', 'hu', 'lu', 'at',
]);

/** Mainland China plus Hong Kong / Macao registries (Taiwan is not included). */
const CHINA_ISO = new Set(['cn', 'hk', 'mo']);

/**
 * Military ops (35) and law enforcement (55). Not 59, "noncombatant ship": it is meant for
 * ships protected under the Geneva conventions, but in Norway well boats and crane ships
 * report it. Navy ships that use it are on the MMSI list (militaryFlag) and stay military.
 */
const MILITARY_TYPE_CODES = new Set([35, 55]);

export function isMilitaryShipType(shipType: unknown): boolean {
  if (typeof shipType === 'number') return MILITARY_TYPE_CODES.has(shipType);
  const s = String(shipType ?? '').trim().toLowerCase();
  if (/^\d+$/.test(s)) return MILITARY_TYPE_CODES.has(Number(s));
  // "Military ops", "Law enforcement", and whatever other feeds call them
  return s.includes('military') || s.includes('law enforcement');
}

/** Norwegian navy, coast guard, home guard, police and governor names */
const NORWEGIAN_STATE_NAME = /^(KNM|HNOMS|KV|NOCGV)\b|\bHPB ?\d|^HS[- ]?\d|POLITI|SYSSEL|KYSTVAKT/;

/** Norwegian state vessels whose names do not say so, checked one by one */
const NORWEGIAN_STATE_MMSI = new Set([
  '257036200', // HAUK: the navy's 12 m patrol boat in Rogaland
  '257012200', // HD2 VIKEN: at Haakonsvern naval base
  '257087200', // POSEIDON: at Haakonsvern naval base
  '257095200', // SLURPEN II: at Haakonsvern naval base
  '259015040', // SOR VEST 1: Sør-Vest police district, next to POLITIBATEN TYR
]);

/**
 * A navy, coast guard or police vessel. AIS types 35 and 55 are set on board, and in Norway,
 * where the map shows every ship, small private boats, passenger boats and guard ships pick
 * them too (ROLF TOMMY, RANDOYSUND, ASPER AGATHA). So a Norwegian ship needs a name that says
 * what it is or to be on the list above; a foreign one needs only the type.
 */
export function isStateVessel(mmsi: unknown, name: unknown, shipType: unknown): boolean {
  if (!isMilitaryShipType(shipType)) return false;
  if (mmsiFlagCountry(mmsi) !== 'norway') return true;
  const n = String(name ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  return NORWEGIAN_STATE_NAME.test(n) || NORWEGIAN_STATE_MMSI.has(String(mmsi ?? ''));
}

function midOf(mmsi: unknown): number {
  return parseInt(String(mmsi || '').slice(0, 3), 10);
}

export function mmsiFlagCountry(mmsi: unknown): FlagCountry {
  const iso = MID_COUNTRIES[midOf(mmsi)]?.[0];
  if (iso === 'no') return 'norway';
  if (iso === 'ru') return 'russia';
  if (iso && EU_ISO.has(iso)) return 'eu';
  if (iso && CHINA_ISO.has(iso)) return 'china';
  return 'rest';
}

/**
 * Marker category — one per vessel, and the same bucket the category filters use.
 * Precedence: curated research list → military / law enforcement → flag.
 */
export function mmsiCategory(
  mmsi: unknown,
  shipType?: unknown,
  imo?: unknown,
  militaryFlag?: unknown,
  name?: unknown
): VesselCategory {
  if (isRussianResearchVessel(mmsi, imo)) return 'research';
  // The server's flag decides when it is there; otherwise the same rule from the AIS type and name
  const known = typeof militaryFlag === 'boolean' || militaryFlag === 0 || militaryFlag === 1;
  if (known ? militaryFlag === true || militaryFlag === 1 : isStateVessel(mmsi, name, shipType)) {
    return 'military';
  }
  return mmsiFlagCountry(mmsi);
}

/** Registries the region names would get wrong: islands with their own MID, places without a region code */
const COUNTRY_NAME_NB: Record<string, string> = {
  Azores: 'Azorene',
  Madeira: 'Madeira',
  'Crozet Archipelago': 'Crozetøyene',
  'Netherlands Antilles': 'De nederlandske Antillene',
  'Hong Kong': 'Hongkong',
  Macao: 'Macao',
};

let regionNames: Intl.DisplayNames | null | undefined;

/** The flag country in Norwegian (bokmål), from its ISO code; the MID table's English name if that fails */
function countryNameNb(iso: string, english: string): string {
  if (COUNTRY_NAME_NB[english]) return COUNTRY_NAME_NB[english];
  try {
    regionNames ??= new Intl.DisplayNames(['nb'], { type: 'region' });
    const name = regionNames.of(iso.toUpperCase());
    return name && name.toUpperCase() !== iso.toUpperCase() ? name : english;
  } catch {
    regionNames = null;
    return english;
  }
}

export function countryInfoFromMmsi(mmsi: unknown): { iso: string; name: string } {
  const hit = MID_COUNTRIES[midOf(mmsi)];
  return hit ? { iso: hit[0], name: countryNameNb(hit[0], hit[1]) } : { iso: 'xx', name: 'Ukjent' };
}

const BUOY_NAME = /\b(BUOY|BOUY|BOYE|BØYE|BOEYE)\b/i;

/**
 * Fishing-gear buoys, AtoN, MOB / SART beacons and other AIS transmitters that are not ships.
 * Ship MMSIs start with a known MID (first digit 2–7); anything with an IMO is treated as a ship.
 */
export function isLikelyAisDevice(v: {
  mmsi?: unknown;
  imo?: unknown;
  name?: unknown;
}): boolean {
  if (v.imo != null && String(v.imo).replace(/\D/g, '').length >= 7) return false;
  const mmsi = String(v.mmsi ?? '');
  if (!/^[2-7]/.test(mmsi)) return true;
  if (!MID_COUNTRIES[midOf(mmsi)]) return true;
  return BUOY_NAME.test(String(v.name ?? ''));
}

export function navStatusLabel(code: unknown): string {
  const n = typeof code === 'number' ? code : parseInt(String(code ?? ''), 10);
  const map: Record<number, string> = {
    0: 'Under fart med motor',
    1: 'Til ankers',
    2: 'Ikke under kommando',
    3: 'Begrenset manøvreringsevne',
    4: 'Begrenset av dypgang',
    5: 'Fortøyd',
    6: 'På grunn',
    7: 'Driver fiske',
    8: 'Under seil',
    14: 'AIS-SART aktiv',
    15: 'Ikke oppgitt',
  };
  if (Number.isNaN(n)) return code == null || code === '' ? 'Ukjent' : String(code);
  return map[n] ?? String(code);
}

export {
  isRussianResearchVessel,
  RUSSIAN_RESEARCH_VESSELS,
  RUSSIAN_RESEARCH_MMSI,
  RESEARCH_COLOR,
} from './russianResearchVessels';
