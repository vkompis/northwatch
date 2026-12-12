/**
 * How the map draws its points, lines and areas. The map layers paint from these,
 * and the map key and the menus draw their small symbols from the same values,
 * so a symbol looks the same everywhere.
 */
import type { MapTheme } from './kartverketRelief';

/** A circle as MapLibre draws it: the stroke sits outside the radius */
export type DotSymbol = {
  color: string;
  opacity: number;
  stroke?: string;
  strokeWidth?: number;
  strokeOpacity?: number;
  /** A faint wider circle behind the dot */
  halo?: { color: string; opacity: number };
};

export type LineSymbol = {
  color: string;
  width: number;
  opacity: number;
  dash?: number[];
  /** Several colours in turn, for layers where every line has its own colour */
  colors?: string[];
};

export type AreaSymbol = { fill: string; fillOpacity: number; line: string };

/** Fill opacity of event and detection dots, so the ships stand out above them */
const EVENT_OPACITY = 0.5;

/** Global Fishing Watch events and radar detections */
export const GFW_SYMBOLS = {
  ais_off: {
    color: '#a855f7',
    opacity: EVENT_OPACITY,
    stroke: '#f5d0fe',
    strokeWidth: 1.5,
    strokeOpacity: EVENT_OPACITY,
    halo: { color: '#a855f7', opacity: 0.15 },
  },
  loitering: { color: '#f6a21a', opacity: EVENT_OPACITY, stroke: '#ffffff', strokeWidth: 1.5, strokeOpacity: 1 },
  encounter: { color: '#ff3b30', opacity: EVENT_OPACITY, stroke: '#ffffff', strokeWidth: 1.5, strokeOpacity: 1 },
  port_visit: { color: '#22c55e', opacity: EVENT_OPACITY, stroke: '#ffffff', strokeWidth: 1.5, strokeOpacity: 1 },
  sar: { color: '#f59e0b', opacity: EVENT_OPACITY, stroke: '#fde68a', strokeWidth: 1.5, strokeOpacity: EVENT_OPACITY },
  sar_matched: {
    color: '#4ade80',
    opacity: EVENT_OPACITY,
    stroke: '#bbf7d0',
    strokeWidth: 1.5,
    strokeOpacity: EVENT_OPACITY,
  },
} satisfies Record<string, DotSymbol>;

/** AIS-off dots whose gap GFW judges a likely intentional switch-off get a yellow edge */
export const AIS_OFF_INTENTIONAL_STROKE = '#fef08a';

/** Fixed oil and gas facilities (Sodir) */
export const PETROLEUM_SYMBOL: DotSymbol = {
  color: '#f97316',
  opacity: 0.5,
  stroke: '#ffffff',
  strokeWidth: 1.5,
  strokeOpacity: 0.5,
};

/** Moveable rigs placed by AIS: a hollow ring in the same orange */
export const MOVEABLE_RIG_SYMBOL: DotSymbol = {
  color: '#1c1917',
  opacity: 0.85,
  stroke: '#f97316',
  strokeWidth: 2.5,
};

/** Russian ports: full colour with a dark edge */
export const RUSSIAN_PORT_STROKE = '#0f172a';

/** Navigation warnings: faint red areas with a red outline (routes dashed) */
export const NAV_WARNING_SYMBOL: AreaSymbol = { fill: '#ef4444', fillOpacity: 0.08, line: '#f87171' };

/** The selected ship's track */
export const TRACK_SYMBOL: LineSymbol = { color: '#f6a21a', width: 2.5, opacity: 0.9 };

/** Depth contours, the 500 m lines that the key shows */
export const BATHYMETRY_LINE: Record<MapTheme, string> = { dark: '#8aa4bc', light: '#7f94a4' };

/** A few of TeleGeography's own cable colours, which the dark map draws each cable in */
export const NAMED_CABLE_SAMPLE_COLOURS = ['#cf3a26', '#2fbfcc', '#dabb26', '#97489b'];

/** Military aircraft from ADS-B: a plane pointing along its track, red when Russian */
export const AIRCRAFT_SYMBOL = { color: '#7dd3fc', russian: '#f87171', halo: '#0f172a' };
/** The plane, nose up, in a 32 × 32 box; the map and the key draw the same path */
export const AIRCRAFT_PATH =
  'M16 2C17.4 2 18 3.6 18 5L18 12L30 18.5L30 21L18 17.6L18 25L22 28L22 30.2L16 28.6L10 30.2L10 28L14 25L14 17.6L2 21L2 18.5L14 12L14 5C14 3.6 14.6 2 16 2Z';

/** Seismic events from EMSC, sized by magnitude: a rose ring for earthquakes, white with a red edge for explosions */
export const SEISMIC_SYMBOLS: Record<'earthquake' | 'explosion' | 'other', DotSymbol> = {
  earthquake: { color: '#fb7185', opacity: 0.45, stroke: '#e11d48', strokeWidth: 1.5 },
  explosion: { color: '#fef2f2', opacity: 0.95, stroke: '#dc2626', strokeWidth: 2.5 },
  other: { color: '#fcd34d', opacity: 0.6, stroke: '#b45309', strokeWidth: 1.5 },
};

/** Radiation stations by dose rate: normal background, over STUK's alarm level, over 1 µSv/h */
export const RADIATION_SYMBOLS: Record<'normal' | 'raised' | 'high', DotSymbol> = {
  normal: { color: '#34d399', opacity: 0.9, stroke: '#064e3b', strokeWidth: 1 },
  raised: { color: '#facc15', opacity: 0.95, stroke: '#713f12', strokeWidth: 1.5 },
  high: { color: '#ef4444', opacity: 1, stroke: '#ffffff', strokeWidth: 2 },
};
