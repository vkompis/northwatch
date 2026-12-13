'use client';

import React, { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import axios from 'axios';
import {
  mmsiCategory,
  mmsiFlagCountry,
  countryInfoFromMmsi,
  isLikelyAisDevice,
  HEADER_COLORS,
  type VesselCategory,
  type FlagCountry,
} from '../utils/vesselCategory';
import {
  vesselPassesFilter,
  type VesselFilterFlags,
  DEFAULT_VESSEL_FILTERS,
} from '../utils/vesselFilters';
import { resolveShipClass } from '../utils/shipClass';
import { TRACK_SYMBOL } from '../utils/mapSymbols';
import { buildVesselHoverHtml } from '../utils/vesselHover';
import { buildProjectionRingFeatures } from '../utils/projectionRings';
import { mapStyleReady } from '../utils/mapSafe';
import type { MapTheme } from '../utils/kartverketRelief';
import { MAP_FONT_BOLD, MAP_FONT_REGULAR } from '../utils/mapFonts';
import { CLICK_PRIORITY, offerClick } from '../utils/clickPriority';
import { BASE_PATH, SNAPSHOT_MODE } from '../utils/siteMode';
import { loadSnapshotTrack } from '../utils/snapshotTrack';

/** The spoofing colour of the ring marker (markers/Circles/spoofring.svg) */
const SPOOF_RING_COLOUR = '#c026d3';

/** A spoofed ring from the track check (scripts-runner/aisSpoofing.ts) as a closed line */
function spoofRingFeature(ring: { lon: number; lat: number; radiusKm: number }) {
  const coords: [number, number][] = [];
  const kx = 111.32 * Math.cos((ring.lat * Math.PI) / 180);
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * 2 * Math.PI;
    coords.push([ring.lon + (ring.radiusKm * Math.sin(a)) / kx, ring.lat + (ring.radiusKm * Math.cos(a)) / 111.32]);
  }
  return {
    type: 'Feature' as const,
    geometry: { type: 'LineString' as const, coordinates: coords },
    properties: { kind: 'spoof-ring' },
  };
}

export type VesselFeatureProps = {
  mmsi: string;
  name: string;
  label: string;
  category: VesselCategory;
  /** Flag / MID country — used by country filters (military/research still have a flag). */
  flagCountry: FlagCountry;
  /** Coarse AIS type bucket for ship-type filters. */
  shipClass: string;
  speed: number | null;
  imo: string | null;
  course: number | null;
  heading: number | null;
  destination: string | null;
  shipType: string | null;
  status: string | number | null;
  eta: string | null;
  timestamp: string | null;
  /** AIS feed id when known (aisstream, barentswatch, …). */
  source: string | null;
  sanctioned: number;
  shadowfleet: number;
  /** Master on GUR's sanctioned-captains list; only set when the ship itself is not sanctioned */
  sanctionedMaster: number;
  /** 1 when a report or the track breaks the AIS spoofing rules; the reasons are in spoofingWhy */
  spoofing: number;
  /** JSON list of { kind, text, at } from the server, or null */
  spoofingWhy: string | null;
  /** 1 when this is a research ship's last Global Fishing Watch position, not live AIS */
  lastSeenOnly: number;
  military: number;
  research: number;
  country: string;
  flag: string;
  lon: number | null;
  lat: number | null;
};

/** Historic fixes behind the selected vessel's track line (for the timeline). */
export type VesselTrack = {
  mmsi: string;
  days: number;
  /** Sampling interval the track was requested with, minutes */
  intervalMin: number;
  points: { t: number; lon: number; lat: number; speed: number | null; course: number | null }[];
  /** AIS spoofing evidence the server found in every fix of this track */
  spoofing?: SpoofReason[];
};

/** One piece of evidence for "Possible AIS spoofing" (scripts-runner/aisSpoofing.ts). */
export type SpoofReason = { kind: 'values' | 'jumps'; text: string; at: string };

/** A moment picked on the timeline, drawn as a ghost marker on the map. */
export type VesselScrub = {
  lon: number;
  lat: number;
  /** The moment the timeline points at, ms */
  t?: number;
  label: string;
  /** No fix near this moment — the marker shows the last known position. */
  stale?: boolean;
  /** Pan the map when the marker leaves the view (picked or playing, not hover). */
  follow?: boolean;
  /** Screen edges covered by panels, px — the marker is kept inside what is left. */
  padding?: { top: number; right: number; bottom: number; left: number };
};

export type VesselLayerStatus = {
  vesselCount: number;
  lastUpdate: string | null;
  error: string | null;
  /** `none`: the static copy saved no track for this ship */
  trackStatus: 'idle' | 'loading' | 'ready' | 'error' | 'none';
  trackError: string | null;
  trackDays?: number;
};

type Props = {
  onVesselSelect?: (vessel: VesselFeatureProps) => void;
  onDeselect?: () => void;
  onStatus?: (status: VesselLayerStatus) => void;
  onVesselsChange?: (vessels: VesselFeatureProps[]) => void;
  selectedMmsi?: string | null;
  visible?: boolean;
  /** When false, ship/background clicks are ignored (e.g. AOI draw mode). */
  interactive?: boolean;
  filters?: VesselFilterFlags;
  /** Historic track lookback 1–14 days (BarentsWatch free open data). */
  trackDays?: number;
  /** Fly map camera when selecting a vessel with known coords. */
  flyToSelected?: boolean;
  /** Watchlist MMSIs — used when filters.watchlistOnly is on. */
  watchlistMmsis?: ReadonlySet<string> | string[];
  /**
   * Selected vessel as the page knows it — name and position for the highlight when
   * the vessel is not in the live feed (search hit outside coverage, GFW handoff).
   */
  selectedFallback?: { mmsi: string; label?: string | null; lon: number | null; lat: number | null } | null;
  /** Called with the loaded track (or null when cleared / failed). */
  onTrack?: (track: VesselTrack | null) => void;
  /** Position picked on the timeline (null hides the marker). */
  scrub?: VesselScrub | null;
  /** Basemap theme: light labels on the dark map, dark labels on the light one */
  theme?: MapTheme;
};

const LABEL_THEME: Record<MapTheme, Record<string, [string, string]>> = {
  dark: {
    'vessels-label': ['#ffffff', 'rgba(0, 0, 0, 0.85)'],
    'vessel-selected-label': ['#fde68a', 'rgba(4, 10, 20, 0.95)'],
    'vessel-scrub-label': ['#f2c27f', 'rgba(4, 10, 20, 0.95)'],
    'vessel-projection-labels': ['#e2e8f0', 'rgba(11, 18, 32, 0.92)'],
    'vessel-track-spoof-label': ['#e879f9', 'rgba(4, 10, 20, 0.95)'],
  },
  light: {
    'vessels-label': ['#1c2a30', 'rgba(255, 255, 255, 0.92)'],
    'vessel-selected-label': ['#8a4b0f', 'rgba(255, 255, 255, 0.95)'],
    'vessel-scrub-label': ['#8a4b0f', 'rgba(255, 255, 255, 0.95)'],
    'vessel-projection-labels': ['#334155', 'rgba(255, 255, 255, 0.92)'],
    'vessel-track-spoof-label': ['#a21caf', 'rgba(255, 255, 255, 0.95)'],
  },
};

function applyLabelTheme(
  map: { getLayer: (id: string) => unknown; setPaintProperty: (id: string, p: string, v: unknown) => void },
  theme: MapTheme
) {
  for (const [id, [color, halo]] of Object.entries(LABEL_THEME[theme])) {
    if (!map.getLayer(id)) continue;
    map.setPaintProperty(id, 'text-color', color);
    map.setPaintProperty(id, 'text-halo-color', halo);
  }
}

const MARKER_IMAGES: { name: string; url: string }[] = [
  { name: 'Norwaycircle', url: `${BASE_PATH}/markers/Circles/Norwaycircle.svg` },
  { name: 'Russiacircle', url: `${BASE_PATH}/markers/Circles/Russiacircle.svg` },
  { name: 'EUcircle', url: `${BASE_PATH}/markers/Circles/EUcircle.svg` },
  { name: 'Chinacircle', url: `${BASE_PATH}/markers/Circles/Chinacircle.svg` },
  { name: 'Unknowncircle', url: `${BASE_PATH}/markers/Circles/Unknowncircle.svg` },
  { name: 'Militarycircle', url: `${BASE_PATH}/markers/Circles/Militarycircle.svg` },
  { name: 'Researchcircle', url: `${BASE_PATH}/markers/Circles/Researchcircle.svg` },
  { name: 'Sanksjon', url: `${BASE_PATH}/markers/Circles/Sanksjon.svg` },
  { name: 'ShadowTriangle', url: `${BASE_PATH}/markers/Circles/shadowtriangle.svg` },
  { name: 'WatchStar', url: `${BASE_PATH}/markers/Circles/watchstar.svg` },
  { name: 'MasterBadge', url: `${BASE_PATH}/markers/Circles/masterbadge.svg` },
  { name: 'SpoofRing', url: `${BASE_PATH}/markers/Circles/spoofring.svg` },
  { name: 'LastSeenRing', url: `${BASE_PATH}/markers/Circles/lastseenring.svg` },
  { name: 'Norwaytriangle', url: `${BASE_PATH}/markers/Countries/Norwaytriangle.svg` },
  { name: 'Russiatriangle', url: `${BASE_PATH}/markers/Countries/Russiatriangle.svg` },
  { name: 'EUtriangle', url: `${BASE_PATH}/markers/Countries/EUtriangle.svg` },
  { name: 'Chinatriangle', url: `${BASE_PATH}/markers/Countries/Chinatriangle.svg` },
  { name: 'Unknowntriangle', url: `${BASE_PATH}/markers/Countries/Unknowntriangle.svg` },
  { name: 'Militarytriangle', url: `${BASE_PATH}/markers/Countries/Militarytriangle.svg` },
  { name: 'Researchtriangle', url: `${BASE_PATH}/markers/Countries/Researchtriangle.svg` },
];

const IS_LAST_SEEN: any = ['==', ['get', 'lastSeenOnly'], 1];

function iconForCategoryCircle() {
  return [
    'case',
    IS_LAST_SEEN,
    'LastSeenRing',
    ['==', ['get', 'category'], 'research'],
    'Researchcircle',
    ['==', ['get', 'category'], 'military'],
    'Militarycircle',
    ['==', ['get', 'category'], 'norway'],
    'Norwaycircle',
    ['==', ['get', 'category'], 'russia'],
    'Russiacircle',
    ['==', ['get', 'category'], 'china'],
    'Chinacircle',
    ['==', ['get', 'category'], 'eu'],
    'EUcircle',
    'Unknowncircle',
  ] as any;
}

function iconForCategoryTriangle() {
  return [
    'case',
    IS_LAST_SEEN,
    'LastSeenRing',
    ['==', ['get', 'category'], 'research'],
    'Researchtriangle',
    ['==', ['get', 'category'], 'military'],
    'Militarytriangle',
    ['==', ['get', 'category'], 'norway'],
    'Norwaytriangle',
    ['==', ['get', 'category'], 'russia'],
    'Russiatriangle',
    ['==', ['get', 'category'], 'china'],
    'Chinatriangle',
    ['==', ['get', 'category'], 'eu'],
    'EUtriangle',
    'Unknowntriangle',
  ] as any;
}

/** Rasterize Mapmarkers SVGs so MapLibre gets real pixel dimensions (viewBox-only SVGs often fail). */
async function loadIcon(
  map: {
    hasImage: (name: string) => boolean;
    addImage: (
      name: string,
      image: HTMLImageElement | ImageData | { width: number; height: number; data: Uint8Array | Uint8ClampedArray },
      options?: { sdf?: boolean; pixelRatio?: number }
    ) => void;
  },
  name: string,
  url: string
): Promise<void> {
  if (map.hasImage(name)) return;
  const SIZE = 64;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let svg = await res.text();
    // Force explicit size so the browser rasterizes at usable resolution
    if (!/\swidth\s*=/.test(svg)) {
      svg = svg.replace(/<svg\b/, `<svg width="${SIZE}" height="${SIZE}"`);
    }
    // Inline CSS class fills — some raster paths drop <style> rules
    const fillMatch = svg.match(/\.cls-1\s*\{\s*fill:\s*(#[0-9a-fA-F]{3,8})\s*;/);
    if (fillMatch) {
      svg = svg.replace(/class="cls-1"/g, `fill="${fillMatch[1]}"`);
    }
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const objectUrl = URL.createObjectURL(blob);
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = SIZE;
          canvas.height = SIZE;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, SIZE, SIZE);
            ctx.drawImage(img, 0, 0, SIZE, SIZE);
            const imageData = ctx.getImageData(0, 0, SIZE, SIZE);
            if (!map.hasImage(name)) {
              map.addImage(name, imageData, { sdf: false, pixelRatio: 2 });
            }
          } else if (!map.hasImage(name)) {
            map.addImage(name, img, { sdf: false });
          }
        } catch (e) {
          console.error('[VesselLayer] addImage failed', name, e);
        }
        URL.revokeObjectURL(objectUrl);
        resolve();
      };
      img.onerror = () => {
        console.error('[VesselLayer] Failed to load icon', url);
        URL.revokeObjectURL(objectUrl);
        resolve();
      };
      img.src = objectUrl;
    });
  } catch (e) {
    console.error('[VesselLayer] Failed to fetch icon', url, e);
  }
}

/** How often the map reloads the live ship list. The server's own checks (alerts, cables,
 * spoofing) run every minute regardless; 2 minutes is ~900 m for a ship at 15 kn. */
const LIVE_REFRESH_MS = 2 * 60 * 1000;

function toFeature(v: any) {
  const lon = Number(v.lon ?? v.longitude);
  const lat = Number(v.lat ?? v.latitude);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;

  const mmsi = String(v.mmsi ?? '');
  const shipType = v.shipType ?? null;
  const imo =
    v.imo != null && v.imo !== '' ? String(v.imo) : null;
  const name = v.vessel_name || v.name || '';
  const sanctioned = v.sanctioned === true || v.sanctioned === 1;
  const shadowfleet = v.shadowfleet === true || v.shadowfleet === 1;
  const sanctionedMaster = !sanctioned && (v.sanctionedMaster === true || v.sanctionedMaster === 1);
  const spoofingWhy =
    Array.isArray(v.spoofing) && v.spoofing.length ? JSON.stringify(v.spoofing) : typeof v.spoofingWhy === 'string' ? v.spoofingWhy : null;
  const category = mmsiCategory(mmsi, shipType, imo, v.military, name);
  const flagCountry = mmsiFlagCountry(mmsi);
  const country = countryInfoFromMmsi(mmsi);
  // Never bucket vessels of interest as buoys, even with odd MMSIs
  const ofInterest =
    sanctioned || shadowfleet || sanctionedMaster || !!spoofingWhy || category === 'military' || category === 'research';
  const shipClass =
    !ofInterest && isLikelyAisDevice({ mmsi, imo, name })
      ? 'device'
      : resolveShipClass(shipType, v.shipTypeCode ?? null);
  const headingRaw = v.heading ?? v.course ?? null;
  const heading =
    headingRaw == null || headingRaw === '' || Number(headingRaw) === 511
      ? null
      : Number(headingRaw);

  const lastSeenOnly = v.lastSeenOnly === true || v.lastSeenOnly === 1;
  // The date on the map label keeps an old position from reading as a live one
  const lastSeenDay = lastSeenOnly && v.timestamp ? new Date(v.timestamp).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';

  const props: VesselFeatureProps = {
    mmsi,
    name,
    label: `${name || `MMSI ${mmsi}`}${lastSeenDay ? ` · ${lastSeenDay}` : ''}`,
    category,
    flagCountry,
    shipClass,
    speed: v.speed ?? null,
    imo,
    course: v.course ?? null,
    heading,
    destination: v.destination || null,
    shipType: typeof shipType === 'string' ? shipType : shipType != null ? String(shipType) : null,
    status: v.status ?? null,
    eta: v.eta || null,
    timestamp: v.timestamp || null,
    source: v.source != null && v.source !== '' ? String(v.source) : null,
    sanctioned: sanctioned ? 1 : 0,
    shadowfleet: shadowfleet ? 1 : 0,
    sanctionedMaster: sanctionedMaster ? 1 : 0,
    spoofing: spoofingWhy ? 1 : 0,
    spoofingWhy,
    lastSeenOnly: lastSeenOnly ? 1 : 0,
    military: category === 'military' ? 1 : 0,
    research: category === 'research' ? 1 : 0,
    country: country.name,
    flag: country.iso,
    lon,
    lat,
  };

  return {
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: [lon, lat] },
    properties: props,
  };
}

/**
 * The hit layer is much larger than the dots, so several ships can sit under the
 * cursor. Pick the one whose marker is closest to the pointer instead of whatever
 * MapLibre happens to return first.
 */
function nearestFeature(
  map: { project: (lngLat: [number, number]) => { x: number; y: number } },
  features: any[] | undefined,
  point: { x: number; y: number }
): any | null {
  if (!features?.length) return null;
  let best: any = null;
  let bestD = Infinity;
  for (const f of features) {
    const c = f?.geometry?.coordinates;
    if (!Array.isArray(c) || c.length < 2) continue;
    const p = map.project([Number(c[0]), Number(c[1])]);
    const d = (p.x - point.x) ** 2 + (p.y - point.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best ?? features[0];
}

/**
 * Live AIS markers using Mapmarkers SVGs:
 * - small circles when zoomed out
 * - heading triangles when zoomed in (>= ~7)
 */
export default function VesselLayer({
  onVesselSelect,
  onDeselect,
  onStatus,
  onVesselsChange,
  selectedMmsi = null,
  visible = true,
  interactive = true,
  filters = DEFAULT_VESSEL_FILTERS,
  trackDays = 1,
  flyToSelected = true,
  watchlistMmsis,
  selectedFallback = null,
  onTrack,
  scrub = null,
  theme = 'dark',
}: Props) {
  const map = useMap();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const apiBase =
    (process.env.NEXT_PUBLIC_API_BASE_URL as string) || 'http://localhost:8787';
  const onSelectRef = useRef(onVesselSelect);
  onSelectRef.current = onVesselSelect;
  const onDeselectRef = useRef(onDeselect);
  onDeselectRef.current = onDeselect;
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  const onVesselsRef = useRef(onVesselsChange);
  onVesselsRef.current = onVesselsChange;
  const onTrackRef = useRef(onTrack);
  onTrackRef.current = onTrack;
  const clearTrackRef = useRef<(() => void) | null>(null);
  const showTrackRef = useRef<((mmsi: string) => Promise<void>) | null>(null);
  const showProjectionRef = useRef<((mmsi: string) => void) | null>(null);
  const clearProjectionRef = useRef<(() => void) | null>(null);
  const vesselsByMmsiRef = useRef<Map<string, VesselFeatureProps>>(new Map());
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const trackDaysRef = useRef(trackDays);
  trackDaysRef.current = trackDays;
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const watchlistRef = useRef<ReadonlySet<string>>(new Set());
  if (watchlistMmsis instanceof Set) {
    watchlistRef.current = watchlistMmsis;
  } else if (Array.isArray(watchlistMmsis)) {
    watchlistRef.current = new Set(watchlistMmsis.map(String));
  } else {
    watchlistRef.current = new Set();
  }
  const selectedMmsiRef = useRef(selectedMmsi);
  selectedMmsiRef.current = selectedMmsi;
  const selectedFallbackRef = useRef(selectedFallback);
  selectedFallbackRef.current = selectedFallback;
  const showSelectedRef = useRef<(() => void) | null>(null);
  const scrubRef = useRef(scrub);
  scrubRef.current = scrub;
  const showScrubRef = useRef<(() => void) | null>(null);
  const applyFilterRef = useRef<(() => void) | null>(null);
  const allFeaturesRef = useRef<any[]>([]);
  /** MMSI the camera last flew to — deep links resolve before the vessel list arrives. */
  const flownToRef = useRef<string | null>(null);
  const flyToVesselRef = useRef<((mmsi: string) => void) | null>(null);
  const flyToSelectedRef = useRef(flyToSelected);
  flyToSelectedRef.current = flyToSelected;

  useEffect(() => {
    const sourceId = 'ships';
    let interval: ReturnType<typeof setInterval> | undefined;
    let destroyed = false;
    let clickHandler: ((e: any) => void) | undefined;
    let hoverEnterHandler: ((e: any) => void) | undefined;
    let hoverMoveHandler: ((e: any) => void) | undefined;
    let hoverLeaveHandler: (() => void) | undefined;
    let hoverPopup: maplibregl.Popup | null = null;

    const layerIds = [
      'vessels-dot',
      'vessels-circle',
      'vessels-triangle',
      'ships-hit',
      'vessels-label',
      'sanction-indicator',
      'shadow-indicator',
      'master-indicator',
      'spoof-indicator',
      'watch-indicator',
    ];
    const trackSourceId = 'vessel-track';
    const trackLayerIds = ['vessel-track-line', 'vessel-track-points', 'vessel-track-spoof-ring', 'vessel-track-spoof-label'];
    const projSourceId = 'vessel-projection';
    const selSourceId = 'vessel-selected';
    const selLayerIds = ['vessel-selected-glow', 'vessel-selected-ring', 'vessel-selected-label'];
    const scrubSourceId = 'vessel-scrub';
    const scrubLayerIds = ['vessel-scrub-halo', 'vessel-scrub-dot', 'vessel-scrub-label'];
    const projLayerIds = ['vessel-projection-rings', 'vessel-projection-labels'];
    let trackAbort: AbortController | undefined;
    let activeTrackMmsi: string | null = null;
    let bgClickHandler: ((e: any) => void) | undefined;
    let projHoverEnter: ((e: any) => void) | undefined;
    let projHoverLeave: (() => void) | undefined;
    let ringHoverPopup: maplibregl.Popup | null = null;

    const hideHover = () => {
      try {
        hoverPopup?.remove();
      } catch {
        /* ignore */
      }
    };

    /** The ship's card: what hover shows, and what a tap shows on a phone */
    const shipCard = (feature: any): { html: string; lon: number; lat: number } | null => {
      if (!feature?.properties) return null;
      const p = feature.properties as Record<string, unknown>;
      const mmsi = String(p.mmsi ?? '');
      const coords = feature.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return null;
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;

      const numOrNull = (v: unknown) => {
        if (v == null || v === '' || v === 'null' || v === 'undefined') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      const strOrNull = (v: unknown) => {
        if (v == null || v === '' || v === 'null' || v === 'undefined') return null;
        return String(v);
      };

      const html = buildVesselHoverHtml({
        mmsi,
        name: strOrNull(p.name),
        label: strOrNull(p.label),
        category: (p.category as VesselCategory) || 'rest',
        country: strOrNull(p.country),
        flag: strOrNull(p.flag),
        shipType: strOrNull(p.shipType),
        heading: (() => {
          const h = numOrNull(p.heading);
          return h === 511 ? null : h;
        })(),
        course: numOrNull(p.course),
        speed: numOrNull(p.speed),
        destination: strOrNull(p.destination),
        timestamp: strOrNull(p.timestamp),
        source: strOrNull(p.source),
        lon,
        lat,
        sanctioned: Number(p.sanctioned) ? 1 : 0,
        shadowfleet: Number(p.shadowfleet) ? 1 : 0,
        sanctionedMaster: Number(p.sanctionedMaster) ? 1 : 0,
        spoofing: spoofShown() && Number(p.spoofing) ? 1 : 0,
        lastSeenOnly: Number(p.lastSeenOnly) ? 1 : 0,
      });
      return { html, lon, lat };
    };

    const showHover = (feature: any) => {
      if (!interactiveRef.current || !feature?.properties) return;
      if (selectedMmsiRef.current && String(feature.properties.mmsi ?? '') === String(selectedMmsiRef.current)) {
        hideHover();
        return;
      }
      const card = shipCard(feature);
      if (!card) return;
      const { html, lon, lat } = card;
      if (!hoverPopup) {
        hoverPopup = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 14,
          className: 'svalmap-ship-hover-popup',
          maxWidth: '280px',
          anchor: 'top',
        });
      }
      hoverPopup.setLngLat([lon, lat]).setHTML(html).addTo(map);
    };

    // Phones have no hover: the browser's emulated mouse flashed the hover card just before
    // the tap opened the dossier. There a tap shows the card, and More info opens the dossier.
    const touchFirst = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches;
    let tapPopup: maplibregl.Popup | null = null;
    const hideTapCard = () => {
      try {
        tapPopup?.remove();
      } catch {
        /* ignore */
      }
    };
    const showTapCard = (feature: any, onMore: () => void) => {
      const card = shipCard(feature);
      if (!card) return;
      hideTapCard();
      tapPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 14,
        className: 'svalmap-ship-hover-popup svalmap-ship-tap-popup',
        maxWidth: '280px',
        anchor: 'top',
      })
        .setLngLat([card.lon, card.lat])
        .setHTML(`${card.html}<button type="button" class="ssh-more">Mer info</button>`)
        .addTo(map);
      tapPopup
        .getElement()
        .querySelector('.ssh-more')
        ?.addEventListener('click', () => {
          hideTapCard();
          onMore();
        });
    };

    let lastStatus: VesselLayerStatus = {
      vesselCount: 0,
      lastUpdate: null,
      error: null,
      trackStatus: 'idle',
      trackError: null,
    };
    const emitStatus = (partial: Partial<VesselLayerStatus>) => {
      lastStatus = { ...lastStatus, ...partial };
      onStatusRef.current?.(lastStatus);
    };

    // Tiny solid dots through ~z4.7, then a long smooth handoff to marker icons.
    const dotRadius: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      1,
      2.4,
      4.7,
      2.6,
      6.8,
      4.2,
    ];
    const dotOpacity: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      4.7,
      0.95,
      6.8,
      0,
    ];
    // A last known position is hollow: the outline of a dot with nothing inside
    const dotStroke: any = ['case', IS_LAST_SEEN, 2, 0];
    const dotColor: any = [
      'case',
      IS_LAST_SEEN,
      'rgba(0, 0, 0, 0)',
      [
        'match',
        ['get', 'category'],
        'norway',
        HEADER_COLORS.norway,
        'russia',
        HEADER_COLORS.russia,
        'eu',
        HEADER_COLORS.eu,
        'china',
        HEADER_COLORS.china,
        'military',
        HEADER_COLORS.military,
        'research',
        HEADER_COLORS.research,
        HEADER_COLORS.rest,
      ],
    ];
    // Marker icons: fade/grow in from z4.7 over ~2 zoom levels
    const circleSize: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      4.7,
      0.18,
      5.8,
      0.3,
      6.8,
      0.45,
      8.5,
      0.58,
    ];
    // Triangles take over later so mid-zoom stays as circles
    const triangleSize: any = ['interpolate', ['linear'], ['zoom'], 6, 0.35, 8, 0.55, 10, 0.7];
    const circleOpacity: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      4.7,
      0,
      6.8,
      1,
      7.5,
      0,
    ];
    const triangleOpacity: any = ['interpolate', ['linear'], ['zoom'], 6.8, 0, 7.5, 1];
    // Names start a bit after heading triangles, then fade in over ~1 zoom
    const labelOpacity: any = ['interpolate', ['linear'], ['zoom'], 7.5, 0, 8.5, 1];
    // Sanction / shadow badges — 50% larger than base vessel markers for scanability
    const badgeSize: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      2,
      0.57,
      5,
      0.75,
      8,
      0.93,
    ];
    // Badge offsets follow the marker size: zoomed out a ship is a dot a few pixels wide,
    // and a fixed offset made for the triangles left the badges far from it
    const badgeTranslate: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      4.7,
      ['literal', [0, -9]],
      6.8,
      ['literal', [0, -18]],
      8,
      ['literal', [0, -24]],
    ];
    // Watchlist star sits up and to the right, clear of the sanction / shadow badge above
    const watchSize: any = ['interpolate', ['linear'], ['zoom'], 2, 0.42, 6.8, 0.6, 8, 0.8];
    const watchTranslate: any = [
      'interpolate',
      ['linear'],
      ['zoom'],
      4.7,
      ['literal', [6, -5]],
      6.8,
      ['literal', [12, -8]],
      8,
      ['literal', [17, -10]],
    ];
    const watchFilter = (): any => ['in', ['get', 'mmsi'], ['literal', [...watchlistRef.current]]];
    // Dashed ring around the ship itself: its position may not be real
    const spoofSize: any = ['interpolate', ['linear'], ['zoom'], 2, 0.55, 6, 0.7, 10, 0.95];
    // The ring and the card's spoofing line only while "Possible AIS spoofing" is ticked:
    // the evidence is often one bad value, too thin to mark ships by default
    const spoofShown = () => !!filtersRef.current?.spoofing;
    const spoofOpacity = (): any => (spoofShown() ? ['case', ['==', ['get', 'spoofing'], 1], 1, 0] : 0);

    function setLayersVisible(on: boolean) {
      const v = on ? 'visible' : 'none';
      for (const id of layerIds) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
      }
    }

    function clearTrack() {
      trackAbort?.abort();
      trackAbort = undefined;
      activeTrackMmsi = null;
      try {
        const src = map.getSource(trackSourceId) as any;
        if (src) src.setData({ type: 'FeatureCollection', features: [] });
        for (const id of trackLayerIds) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
        }
      } catch {
        /* ignore */
      }
      emitStatus({ trackStatus: 'idle', trackError: null });
      onTrackRef.current?.(null);
    }
    clearTrackRef.current = clearTrack;

    function clearProjection() {
      try {
        ringHoverPopup?.remove();
      } catch {
        /* ignore */
      }
      try {
        const src = map.getSource(projSourceId) as any;
        if (src) src.setData({ type: 'FeatureCollection', features: [] });
        for (const id of projLayerIds) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
        }
      } catch {
        /* ignore */
      }
    }
    clearProjectionRef.current = clearProjection;

    function ensureProjectionLayers() {
      if (!map.getSource(projSourceId)) {
        map.addSource(projSourceId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getLayer('vessel-projection-rings')) {
        map.addLayer({
          id: 'vessel-projection-rings',
          type: 'line',
          source: projSourceId,
          layout: {
            visibility: 'none',
            'line-cap': 'butt',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#cbd5e1',
            'line-width': 1.1,
            'line-dasharray': [1.2, 2.2],
            'line-opacity': 0.85,
          },
        });
      }
      if (!map.getLayer('vessel-projection-labels')) {
        map.addLayer({
          id: 'vessel-projection-labels',
          type: 'symbol',
          source: projSourceId,
          layout: {
            visibility: 'none',
            'symbol-placement': 'line',
            'symbol-spacing': 280,
            'text-field': ['get', 'label'],
            'text-size': 11,
            'text-font': MAP_FONT_REGULAR,
            'text-max-angle': 30,
            'text-pitch-alignment': 'viewport',
            'text-rotation-alignment': 'map',
          },
          paint: {
            'text-color': LABEL_THEME[themeRef.current]['vessel-projection-labels'][0],
            'text-halo-color': LABEL_THEME[themeRef.current]['vessel-projection-labels'][1],
            'text-halo-width': 1.2,
          },
        });
      }
      if (!projHoverEnter) {
        projHoverEnter = (e: any) => {
          const f = e.features?.[0];
          if (!f?.properties) return;
          map.getCanvas().style.cursor = 'pointer';
          const short =
            String(f.properties.shortLabel || f.properties.label || '').trim();
          if (!short) return;
          const coords = e.lngLat;
          if (!ringHoverPopup) {
            ringHoverPopup = new maplibregl.Popup({
              closeButton: false,
              closeOnClick: false,
              offset: 8,
              className: 'svalmap-ring-hover-popup',
              maxWidth: '200px',
            });
          }
          ringHoverPopup
            .setLngLat(coords)
            .setHTML(
              `<div class="svalmap-ring-tip">${short
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')}</div>`
            )
            .addTo(map);
        };
        projHoverLeave = () => {
          map.getCanvas().style.cursor = '';
          try {
            ringHoverPopup?.remove();
          } catch {
            /* ignore */
          }
        };
        map.on('mouseenter', 'vessel-projection-rings', projHoverEnter);
        map.on('mousemove', 'vessel-projection-rings', projHoverEnter);
        map.on('mouseleave', 'vessel-projection-rings', projHoverLeave!);
      }
    }

    function showProjection(mmsi: string) {
      if (!mmsi) {
        clearProjection();
        return;
      }
      const v = vesselsByMmsiRef.current.get(mmsi);
      if (
        !v ||
        v.lon == null ||
        v.lat == null ||
        !Number.isFinite(v.lon) ||
        !Number.isFinite(v.lat) ||
        // Distance rings from a speed the ship may never have sailed would mislead
        v.spoofing === 1
      ) {
        clearProjection();
        return;
      }
      ensureProjectionLayers();
      const features = buildProjectionRingFeatures(v.lon, v.lat, v.speed);
      const src = map.getSource(projSourceId) as any;
      if (src) src.setData({ type: 'FeatureCollection', features });
      const vis = features.length ? 'visible' : 'none';
      for (const id of projLayerIds) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
      }
      try {
        // Keep rings under ship markers but above track
        if (map.getLayer('ships-hit')) {
          map.moveLayer('vessel-projection-rings', 'ships-hit');
          map.moveLayer('vessel-projection-labels', 'ships-hit');
        }
      } catch {
        /* ignore */
      }
    }
    showProjectionRef.current = showProjection;
    flyToVesselRef.current = flyToVessel;

    /** Centre on the selected vessel once per selection, as soon as its position is known. */
    function flyToVessel(mmsi: string) {
      if (!flyToSelectedRef.current || flownToRef.current === mmsi) return;
      const v = selectedPosition(mmsi);
      if (!v) return;
      flownToRef.current = mmsi;
      try {
        map.flyTo({ center: [v.lon, v.lat], zoom: Math.max(map.getZoom(), 7.5), speed: 1.2 });
      } catch {
        /* ignore */
      }
    }

    /** Live position first; the page's copy covers vessels outside the live feed. */
    function selectedPosition(mmsi: string): { lon: number; lat: number; label: string } | null {
      const live = vesselsByMmsiRef.current.get(mmsi);
      const fb = selectedFallbackRef.current;
      const src = live ?? (fb && fb.mmsi === mmsi ? fb : null);
      if (!src || src.lon == null || src.lat == null) return null;
      if (!Number.isFinite(src.lon) || !Number.isFinite(src.lat)) return null;
      const label = (live?.name || live?.label || fb?.label || `MMSI ${mmsi}`) as string;
      return { lon: src.lon as number, lat: src.lat as number, label };
    }

    function ensureSelectedLayers() {
      if (!map.getSource(selSourceId)) {
        map.addSource(selSourceId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getLayer('vessel-selected-glow')) {
        map.addLayer({
          id: 'vessel-selected-glow',
          type: 'circle',
          source: selSourceId,
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 14, 8, 22, 12, 28],
            'circle-color': '#facc15',
            'circle-opacity': 0.18,
            'circle-blur': 0.6,
          },
        });
      }
      if (!map.getLayer('vessel-selected-ring')) {
        map.addLayer({
          id: 'vessel-selected-ring',
          type: 'circle',
          source: selSourceId,
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 9, 8, 15, 12, 19],
            'circle-color': 'rgba(0, 0, 0, 0)',
            'circle-stroke-color': '#facc15',
            'circle-stroke-width': 2.5,
          },
        });
      }
      if (!map.getLayer('vessel-selected-label')) {
        map.addLayer({
          id: 'vessel-selected-label',
          type: 'symbol',
          source: selSourceId,
          layout: {
            'text-field': ['get', 'label'],
            'text-font': MAP_FONT_BOLD,
            'text-size': 13,
            'text-anchor': 'top',
            'text-offset': [0, 1.6],
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          },
          paint: {
            'text-color': LABEL_THEME[themeRef.current]['vessel-selected-label'][0],
            'text-halo-color': LABEL_THEME[themeRef.current]['vessel-selected-label'][1],
            'text-halo-width': 2,
          },
        });
      }
    }

    /** Yellow ring + name on the selected vessel at every zoom, above all ship markers. */
    function showSelected() {
      if (!mapStyleReady(map)) return;
      const mmsi = selectedMmsiRef.current;
      const pos = mmsi ? selectedPosition(mmsi) : null;
      ensureSelectedLayers();
      const src = map.getSource(selSourceId) as any;
      src?.setData({
        type: 'FeatureCollection',
        features: pos
          ? [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [pos.lon, pos.lat] },
                properties: { mmsi, label: pos.label },
              },
            ]
          : [],
      });
      for (const id of selLayerIds) {
        try {
          if (map.getLayer(id)) map.moveLayer(id);
        } catch {
          /* ignore */
        }
      }
      // The selected name is drawn by the highlight; avoid a second label underneath
      if (map.getLayer('vessels-label')) {
        map.setFilter('vessels-label', mmsi ? ['!=', ['get', 'mmsi'], mmsi] : null);
      }
    }
    showSelectedRef.current = showSelected;

    /** Ghost marker for the moment picked on the timeline; dashed when it is the last known fix. */
    function showScrub() {
      if (!mapStyleReady(map)) return;
      const sc = scrubRef.current;
      if (!map.getSource(scrubSourceId)) {
        map.addSource(scrubSourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addLayer({
          id: 'vessel-scrub-halo',
          type: 'circle',
          source: scrubSourceId,
          paint: {
            'circle-radius': 10,
            'circle-color': 'rgba(0, 0, 0, 0)',
            'circle-stroke-color': '#e7a54a',
            'circle-stroke-width': 2,
            'circle-stroke-opacity': ['case', ['==', ['get', 'stale'], 1], 0.55, 1],
          },
        });
        map.addLayer({
          id: 'vessel-scrub-dot',
          type: 'circle',
          source: scrubSourceId,
          paint: {
            'circle-radius': 3.5,
            'circle-color': '#e7a54a',
            'circle-opacity': ['case', ['==', ['get', 'stale'], 1], 0.4, 1],
          },
        });
        map.addLayer({
          id: 'vessel-scrub-label',
          type: 'symbol',
          source: scrubSourceId,
          layout: {
            'text-field': ['get', 'label'],
            'text-font': MAP_FONT_BOLD,
            'text-size': 11.5,
            'text-anchor': 'bottom',
            'text-offset': [0, -1.3],
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          },
          paint: {
            'text-color': LABEL_THEME[themeRef.current]['vessel-scrub-label'][0],
            'text-halo-color': LABEL_THEME[themeRef.current]['vessel-scrub-label'][1],
            'text-halo-width': 2,
          },
        });
      }
      (map.getSource(scrubSourceId) as any)?.setData({
        type: 'FeatureCollection',
        features: sc
          ? [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [sc.lon, sc.lat] },
                properties: { label: sc.label, stale: sc.stale ? 1 : 0 },
              },
            ]
          : [],
      });
      for (const id of scrubLayerIds) {
        try {
          if (map.getLayer(id)) map.moveLayer(id);
        } catch {
          /* ignore */
        }
      }
      if (sc?.follow) {
        const pad = sc.padding || { top: 0, right: 0, bottom: 0, left: 0 };
        const p = map.project([sc.lon, sc.lat]);
        const c = map.getCanvas();
        const margin = 60;
        const outside =
          p.x < pad.left + margin ||
          p.y < pad.top + margin ||
          p.x > c.clientWidth - pad.right - margin ||
          p.y > c.clientHeight - pad.bottom - margin;
        if (outside && !map.isMoving()) {
          // Centre in the uncovered part of the map, not behind a panel
          map.easeTo({
            center: [sc.lon, sc.lat],
            offset: [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2],
            duration: 450,
          });
        }
      }
    }
    showScrubRef.current = showScrub;

    function ensureTrackLayers() {
      if (!map.getSource(trackSourceId)) {
        map.addSource(trackSourceId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getLayer('vessel-track-line')) {
        map.addLayer({
          id: 'vessel-track-line',
          type: 'line',
          source: trackSourceId,
          filter: ['==', ['get', 'kind'], 'track'],
          layout: {
            visibility: 'none',
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': TRACK_SYMBOL.color,
            'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.5, 8, 2.5, 12, 3.5],
            'line-opacity': TRACK_SYMBOL.opacity,
          },
        });
      }
      // Where spoofed fixes went round in a circle; the track leaves those fixes out
      if (!map.getLayer('vessel-track-spoof-ring')) {
        map.addLayer({
          id: 'vessel-track-spoof-ring',
          type: 'line',
          source: trackSourceId,
          filter: ['==', ['get', 'kind'], 'spoof-ring'],
          layout: { visibility: 'none', 'line-join': 'round' },
          paint: {
            'line-color': SPOOF_RING_COLOUR,
            'line-width': 1.8,
            'line-dasharray': [2, 2],
            'line-opacity': 0.9,
          },
        });
      }
      if (!map.getLayer('vessel-track-spoof-label')) {
        map.addLayer({
          id: 'vessel-track-spoof-label',
          type: 'symbol',
          source: trackSourceId,
          filter: ['==', ['get', 'kind'], 'spoof-ring'],
          layout: {
            visibility: 'none',
            'symbol-placement': 'line',
            'symbol-spacing': 220,
            'text-field': 'Forfalsket GPS',
            'text-size': 11,
            'text-font': MAP_FONT_REGULAR,
            'text-max-angle': 40,
            'text-rotation-alignment': 'map',
          },
          paint: {
            'text-color': LABEL_THEME[themeRef.current]['vessel-track-spoof-label'][0],
            'text-halo-color': LABEL_THEME[themeRef.current]['vessel-track-spoof-label'][1],
            'text-halo-width': 1.4,
          },
        });
      }
      if (!map.getLayer('vessel-track-points')) {
        map.addLayer({
          id: 'vessel-track-points',
          type: 'circle',
          source: trackSourceId,
          filter: ['==', ['get', 'kind'], 'point'],
          layout: { visibility: 'none' },
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 2, 10, 3.5],
            'circle-color': '#f6a21a',
            'circle-stroke-width': 1,
            'circle-stroke-color': '#fff',
            'circle-opacity': 0.85,
          },
        });
      }
    }

    async function showTrack(mmsi: string) {
      if (!mmsi) return;
      ensureTrackLayers();
      const days = Math.max(1, Math.min(14, trackDaysRef.current || 1));
      // Always refetch when days change even for same MMSI
      clearTrack();
      activeTrackMmsi = mmsi;
      emitStatus({ trackStatus: 'loading', trackError: null, trackDays: days });
      const controller = new AbortController();
      trackAbort = controller;
      let intervalMin = days > 3 ? 30 : 15;
      try {
        // The static copy has no API to ask; it saved the Russian, military and flagged ships' tracks
        const data = SNAPSHOT_MODE
          ? await loadSnapshotTrack(apiBase, mmsi, days, controller.signal)
          : (
              await axios.get(`${apiBase}/api/tracks24h`, {
                params: { mmsi, interval: intervalMin, days },
                timeout: 60000,
                signal: controller.signal as any,
              })
            ).data;
        if (destroyed || activeTrackMmsi !== mmsi) return;
        if (!data) {
          onTrackRef.current?.({ mmsi, days, intervalMin, points: [] });
          emitStatus({ trackStatus: 'none', trackError: null });
          return;
        }
        if (SNAPSHOT_MODE) intervalMin = data.meta.intervalMin;
        const features: any[] = [];
        const coords = data?.line?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          features.push({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: coords },
            properties: { kind: 'track', mmsi },
          });
        }
        for (const r of Array.isArray(data?.meta?.spoofing) ? data.meta.spoofing : []) {
          if (r?.kind === 'ring' && r.ring) features.push(spoofRingFeature(r.ring));
        }
        const pts = data?.points?.features;
        onTrackRef.current?.({
          mmsi,
          days,
          intervalMin,
          spoofing: Array.isArray(data?.meta?.spoofing) ? data.meta.spoofing : [],
          points: (Array.isArray(pts) ? pts : [])
            .map((f: any) => {
              const p = f?.properties || {};
              const c = f?.geometry?.coordinates || [];
              const n = (v: unknown) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
              return {
                t: Date.parse(String(p.time ?? '')),
                lon: Number(c[0]),
                lat: Number(c[1]),
                speed: n(p.speed),
                course: n(p.course),
              };
            })
            .filter((p: { t: number; lon: number; lat: number }) =>
              Number.isFinite(p.t) && Number.isFinite(p.lon) && Number.isFinite(p.lat)
            )
            .sort((a: { t: number }, b: { t: number }) => a.t - b.t),
        });
        if (Array.isArray(pts)) {
          for (const f of pts) {
            if (!f?.geometry?.coordinates) continue;
            features.push({
              type: 'Feature',
              geometry: f.geometry,
              properties: { kind: 'point', mmsi, time: f.properties?.time || null },
            });
          }
        }
        const src = map.getSource(trackSourceId) as any;
        if (src) src.setData({ type: 'FeatureCollection', features });
        for (const id of trackLayerIds) {
          if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
        }
        try {
          if (map.getLayer('ships-hit')) {
            map.moveLayer('vessel-track-spoof-ring', 'ships-hit');
            map.moveLayer('vessel-track-line', 'ships-hit');
            map.moveLayer('vessel-track-points', 'ships-hit');
            map.moveLayer('vessel-track-spoof-label', 'ships-hit');
          }
        } catch {
          /* ignore */
        }
        emitStatus({
          trackStatus: features.length ? 'ready' : 'error',
          trackError: features.length
            ? null
            : `Ingen sporpunkter siste ${days} d (BarentsWatch dekker norske farvann)`,
          trackDays: days,
        });
      } catch (e: any) {
        if (e?.name === 'CanceledError' || e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return;
        console.warn('[VesselLayer] track fetch failed', mmsi, e?.message || e);
        onTrackRef.current?.({ mmsi, days, intervalMin, points: [] });
        emitStatus({ trackStatus: 'error', trackError: e?.message || 'Sporet er ikke tilgjengelig' });
      }
    }
    showTrackRef.current = showTrack;

    function applyFeatureFilter() {
      const f = filtersRef.current;
      const all = allFeaturesRef.current;
      const extras = { watchlistMmsis: watchlistRef.current };
      const features = all.filter((feat) =>
        // A selected vessel stays on the map even when the filters would hide it
        feat?.properties?.mmsi === selectedMmsiRef.current ||
        vesselPassesFilter(feat?.properties || {}, f, extras)
      );
      const src = map.getSource(sourceId) as any;
      if (src) {
        src.setData({ type: 'FeatureCollection', features });
      }
      if (map.getLayer('watch-indicator')) map.setFilter('watch-indicator', watchFilter());
      if (map.getLayer('spoof-indicator')) map.setPaintProperty('spoof-indicator', 'icon-opacity', spoofOpacity());
      emitStatus({ vesselCount: features.length });
    }
    applyFilterRef.current = applyFeatureFilter;

    function applyMarkerStyles() {
      if (map.getLayer('vessels-dot')) {
        map.setPaintProperty('vessels-dot', 'circle-radius', dotRadius);
        map.setPaintProperty('vessels-dot', 'circle-color', dotColor);
        map.setPaintProperty('vessels-dot', 'circle-stroke-color', HEADER_COLORS.research);
        map.setPaintProperty('vessels-dot', 'circle-stroke-opacity', dotOpacity);
        map.setPaintProperty('vessels-dot', 'circle-stroke-width', dotStroke);
        map.setPaintProperty('vessels-dot', 'circle-opacity', dotOpacity);
        map.setLayerZoomRange('vessels-dot', 0, 7.2);
      }
      if (map.getLayer('vessels-circle')) {
        map.setLayoutProperty('vessels-circle', 'icon-image', iconForCategoryCircle());
        map.setLayoutProperty('vessels-circle', 'icon-size', circleSize);
        map.setPaintProperty('vessels-circle', 'icon-opacity', circleOpacity);
        map.setLayerZoomRange('vessels-circle', 4.7, 24);
      }
      if (map.getLayer('vessels-triangle')) {
        map.setLayoutProperty('vessels-triangle', 'icon-image', iconForCategoryTriangle());
        map.setLayoutProperty('vessels-triangle', 'icon-size', triangleSize);
        map.setPaintProperty('vessels-triangle', 'icon-opacity', triangleOpacity);
      }
      if (map.getLayer('vessels-label')) {
        map.setLayoutProperty('vessels-label', 'text-font', MAP_FONT_BOLD);
        map.setLayoutProperty('vessels-label', 'text-size', 12);
        map.setLayoutProperty('vessels-label', 'text-allow-overlap', true);
        map.setLayoutProperty('vessels-label', 'text-ignore-placement', true);
        map.setLayoutProperty('vessels-label', 'text-optional', true);
        map.setPaintProperty('vessels-label', 'text-opacity', labelOpacity);
        map.setLayerZoomRange('vessels-label', 7.5, 24);
      }
      applyLabelTheme(map, themeRef.current);
      if (map.getLayer('sanction-indicator')) {
        map.setLayoutProperty('sanction-indicator', 'icon-size', badgeSize);
        map.setPaintProperty('sanction-indicator', 'icon-translate', badgeTranslate);
      }
      if (map.getLayer('shadow-indicator')) {
        map.setLayoutProperty('shadow-indicator', 'icon-size', badgeSize);
        map.setPaintProperty('shadow-indicator', 'icon-translate', badgeTranslate);
      }
      if (map.getLayer('master-indicator')) {
        map.setLayoutProperty('master-indicator', 'icon-size', badgeSize);
        map.setPaintProperty('master-indicator', 'icon-translate', badgeTranslate);
      }
    }

    async function ensureLayers() {
      await Promise.all(MARKER_IMAGES.map((i) => loadIcon(map, i.name, i.url)));
      if (destroyed) return;

      if (!map.getSource(sourceId)) {
        map.addSource(sourceId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }

      if (!map.getLayer('vessels-dot')) {
        map.addLayer({
          id: 'vessels-dot',
          type: 'circle',
          source: sourceId,
          maxzoom: 7.2,
          paint: {
            'circle-radius': dotRadius,
            'circle-color': dotColor,
            'circle-opacity': dotOpacity,
            'circle-stroke-color': HEADER_COLORS.research,
            'circle-stroke-opacity': dotOpacity,
            'circle-stroke-width': dotStroke,
          },
        });
      }

      if (!map.getLayer('vessels-circle')) {
        map.addLayer({
          id: 'vessels-circle',
          type: 'symbol',
          source: sourceId,
          minzoom: 4.7,
          layout: {
            'icon-image': iconForCategoryCircle(),
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': circleSize,
          },
          paint: {
            'icon-opacity': circleOpacity,
          },
        });
      }

      if (!map.getLayer('vessels-triangle')) {
        map.addLayer({
          id: 'vessels-triangle',
          type: 'symbol',
          source: sourceId,
          layout: {
            'icon-image': iconForCategoryTriangle(),
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-rotate': ['coalesce', ['get', 'heading'], ['get', 'course'], 0],
            'icon-rotation-alignment': 'map',
            'icon-size': triangleSize,
          },
          paint: {
            'icon-opacity': triangleOpacity,
          },
        });
      }

      if (!map.getLayer('ships-hit')) {
        map.addLayer({
          id: 'ships-hit',
          type: 'circle',
          source: sourceId,
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 10, 7, 16, 10, 20],
            'circle-color': '#000',
            'circle-opacity': 0,
          },
        });
      }

      if (!map.getLayer('vessels-label')) {
        map.addLayer({
          id: 'vessels-label',
          type: 'symbol',
          source: sourceId,
          // Slightly past heading-triangle zoom, then fade in
          minzoom: 7.5,
          layout: {
            'text-field': ['coalesce', ['get', 'name'], ['get', 'label']],
            'text-font': MAP_FONT_BOLD,
            'text-size': 12,
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
            'text-optional': true,
            // Dense AIS clusters otherwise hide almost every name
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          },
          paint: {
            'text-color': LABEL_THEME[themeRef.current]['vessels-label'][0],
            'text-halo-color': LABEL_THEME[themeRef.current]['vessels-label'][1],
            'text-halo-width': 1.5,
            'text-opacity': labelOpacity,
          },
        });
      }

      ensureTrackLayers();

      if (!map.getLayer('sanction-indicator')) {
        map.addLayer({
          id: 'sanction-indicator',
          type: 'symbol',
          source: sourceId,
          layout: {
            'icon-image': 'Sanksjon',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': badgeSize,
            'icon-anchor': 'center',
          },
          paint: {
            'icon-opacity': ['case', ['==', ['get', 'sanctioned'], 1], 1, 0],
            'icon-translate': badgeTranslate,
            'icon-translate-anchor': 'viewport',
          },
        });
      }

      if (!map.getLayer('shadow-indicator')) {
        map.addLayer({
          id: 'shadow-indicator',
          type: 'symbol',
          source: sourceId,
          layout: {
            'icon-image': 'ShadowTriangle',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': badgeSize,
            'icon-anchor': 'center',
          },
          paint: {
            'icon-opacity': ['case', ['==', ['get', 'shadowfleet'], 1], 1, 0],
            'icon-translate': badgeTranslate,
            'icon-translate-anchor': 'viewport',
          },
        });
      }

      // Same spot as the sanction / shadow badges, so only when neither of those is drawn
      if (!map.getLayer('master-indicator')) {
        map.addLayer({
          id: 'master-indicator',
          type: 'symbol',
          source: sourceId,
          layout: {
            'icon-image': 'MasterBadge',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': badgeSize,
            'icon-anchor': 'center',
          },
          paint: {
            'icon-opacity': [
              'case',
              ['all', ['==', ['get', 'sanctionedMaster'], 1], ['!=', ['get', 'shadowfleet'], 1]],
              1,
              0,
            ],
            'icon-translate': badgeTranslate,
            'icon-translate-anchor': 'viewport',
          },
        });
      }

      if (!map.getLayer('spoof-indicator')) {
        map.addLayer({
          id: 'spoof-indicator',
          type: 'symbol',
          source: sourceId,
          layout: {
            'icon-image': 'SpoofRing',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': spoofSize,
            'icon-anchor': 'center',
          },
          paint: {
            'icon-opacity': spoofOpacity(),
          },
        });
      }

      if (!map.getLayer('watch-indicator')) {
        map.addLayer({
          id: 'watch-indicator',
          type: 'symbol',
          source: sourceId,
          filter: watchFilter(),
          layout: {
            'icon-image': 'WatchStar',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': watchSize,
            'icon-anchor': 'center',
          },
          paint: {
            'icon-translate': watchTranslate,
            'icon-translate-anchor': 'viewport',
          },
        });
      }

      // Drop legacy selection ring if present (HMR / older builds)
      if (map.getLayer('vessel-selected')) {
        map.removeLayer('vessel-selected');
      }

      // Keep styles in sync after HMR / remount without tearing down layers
      applyMarkerStyles();

      // Drop leftover MapLibre layer filters from older setFilter-based builds.
      // The watchlist star is the one vessel layer that is meant to be filtered.
      for (const id of layerIds) {
        if (!map.getLayer(id)) continue;
        try {
          map.setFilter(id, id === 'watch-indicator' ? watchFilter() : (null as any));
        } catch {
          /* ignore */
        }
      }

      if (!clickHandler) {
        const selectShip = (e: any, f: any) => {
          e.originalEvent?.stopPropagation?.();
          hideHover();
          const p = f.properties as Record<string, unknown>;
          const numOrNull = (v: unknown) => {
            if (v == null || v === '' || v === 'null' || v === 'undefined') return null;
            const n = Number(v);
            return Number.isFinite(n) ? n : null;
          };
          const strOrEmpty = (v: unknown) => {
            if (v == null || v === 'null' || v === 'undefined') return '';
            return String(v);
          };
          const strOrNull = (v: unknown) => {
            const s = strOrEmpty(v);
            return s === '' ? null : s;
          };
          const mmsi = String(p.mmsi ?? '');
          const coords = f.geometry?.coordinates;
          const lon = Array.isArray(coords) ? Number(coords[0]) : null;
          const lat = Array.isArray(coords) ? Number(coords[1]) : null;
          onSelectRef.current?.({
            mmsi,
            name: strOrEmpty(p.name),
            label: strOrEmpty(p.label) || strOrEmpty(p.name) || `MMSI ${p.mmsi}`,
            category: (p.category as VesselCategory) || 'rest',
            flagCountry:
              (p.flagCountry as FlagCountry) ||
              mmsiFlagCountry(mmsi),
            shipClass: strOrEmpty(p.shipClass) || resolveShipClass(strOrNull(p.shipType)),
            speed: numOrNull(p.speed),
            imo: strOrNull(p.imo),
            course: numOrNull(p.course),
            heading: (() => {
              const h = numOrNull(p.heading);
              return h === 511 ? null : h;
            })(),
            destination: strOrNull(p.destination),
            shipType: strOrNull(p.shipType),
            status: p.status == null || p.status === '' || p.status === 'null' ? null : p.status as string | number,
            eta: strOrNull(p.eta),
            timestamp: strOrNull(p.timestamp),
            source: strOrNull(p.source),
            sanctioned: Number(p.sanctioned) ? 1 : 0,
            shadowfleet: Number(p.shadowfleet) ? 1 : 0,
            sanctionedMaster: Number(p.sanctionedMaster) ? 1 : 0,
            spoofing: Number(p.spoofing) ? 1 : 0,
            spoofingWhy: strOrNull(p.spoofingWhy),
            lastSeenOnly: Number(p.lastSeenOnly) ? 1 : 0,
            military: Number(p.military) ? 1 : 0,
            research: Number(p.research) ? 1 : 0,
            country: strOrEmpty(p.country) || 'Ukjent',
            flag: strOrEmpty(p.flag) || 'xx',
            lon: Number.isFinite(lon as number) ? (lon as number) : null,
            lat: Number.isFinite(lat as number) ? (lat as number) : null,
          });
        };
        clickHandler = (e: any) => {
          if (!interactiveRef.current || !onSelectRef.current) return;
          const f = nearestFeature(map, e.features, e.point);
          if (!f?.properties) return;
          // A moveable rig sits on its own AIS position — its card wins (it links to the vessel)
          if (map.getLayer('overlay-petroleum-moveable-hit')) {
            const rigHit = map
              .queryRenderedFeatures(e.point, { layers: ['overlay-petroleum-moveable-hit'] })
              .some((r: any) => String(r.properties?.mmsi) === String(f.properties.mmsi));
            if (rigHit) return;
          }
          offerClick(e, CLICK_PRIORITY.ship, () =>
            touchFirst() ? showTapCard(f, () => selectShip({}, f)) : selectShip(e, f)
          );
        };
        map.on('click', 'ships-hit', clickHandler);
        hoverEnterHandler = (e: any) => {
          if (!interactiveRef.current || touchFirst()) return;
          map.getCanvas().style.cursor = 'pointer';
          const f = nearestFeature(map, e.features, e.point);
          if (f) showHover(f);
        };
        hoverMoveHandler = (e: any) => {
          if (!interactiveRef.current || touchFirst()) return;
          const f = nearestFeature(map, e.features, e.point);
          if (f) showHover(f);
        };
        hoverLeaveHandler = () => {
          map.getCanvas().style.cursor = '';
          hideHover();
        };
        map.on('mouseenter', 'ships-hit', hoverEnterHandler);
        map.on('mousemove', 'ships-hit', hoverMoveHandler);
        map.on('mouseleave', 'ships-hit', hoverLeaveHandler);
      }

      if (!bgClickHandler) {
        bgClickHandler = (e: any) => {
          if (!interactiveRef.current) return;
          // Don't clear selection when the click hit another interactive overlay
          // (GFW events, cables, nav warnings) — those handlers open their own detail.
          const overlayLayerIds = [
            'gfw-events-hit',
            'gfw-detections-hit',
            'gfw-loitering',
            'gfw-encounters-point',
            'gfw-aisoff',
            'gfw-port',
            'gfw-sar-unmatched',
            'gfw-sar-matched',
            'gfw-viirs',
            'gfw-sanction-badge',
            'gfw-shadow-badge',
            'overlay-cables-hit',
            'overlay-cables-telegeography-hit',
            'overlay-power-cables-hit',
            'overlay-tg-landings-circle',
            'overlay-ports-hit',
            'overlay-ports-circle',
            'overlay-petroleum-points-hit',
            'overlay-petroleum-points-circle',
            'overlay-petroleum-moveable-hit',
            'overlay-petroleum-moveable-circle',
            'overlay-pipelines-hit',
            'overlay-pipelines-old-hit',
            'nav-warnings-fill',
            'nav-warnings-line',
            'nav-warnings-route',
            'nav-warnings-route-hit',
            'nav-warnings-point',
            'nav-warnings-label',
            'ships-hit',
            'vessel-projection-rings',
            'vessel-projection-labels',
          ].filter((id) => map.getLayer(id));
          const hits = overlayLayerIds.length
            ? map.queryRenderedFeatures(e.point, { layers: overlayLayerIds })
            : [];
          if (!hits.some((h: any) => h.layer?.id === 'ships-hit')) hideTapCard();
          if (hits.length) return;
          offerClick(e, CLICK_PRIORITY.background, () => {
            clearTrack();
            onDeselectRef.current?.();
          });
        };
        map.on('click', bgClickHandler);
      }

      setLayersVisible(visibleRef.current);
    }

    let refreshing = false;
    let lastRefreshAt = 0;
    async function refresh() {
      // load / idle / interval can overlap; a slow response must not overwrite a newer one.
      // A hidden tab loads nothing; it catches up when shown again.
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        await ensureLayers();
        if (destroyed) return;
        const { data } = await axios.get(`${apiBase}/api/live-positions`, {
          timeout: 30000,
        });
        if (destroyed) return;
        const list = Array.isArray(data) ? data : data?.data || [];
        const features = list.map(toFeature).filter(Boolean);
        allFeaturesRef.current = features as any[];
        const byMmsi = new Map<string, VesselFeatureProps>();
        for (const f of features as any[]) {
          if (f?.properties?.mmsi) byMmsi.set(String(f.properties.mmsi), f.properties);
        }
        vesselsByMmsiRef.current = byMmsi;
        onVesselsRef.current?.(Array.from(byMmsi.values()));
        applyFeatureFilter();
        const sel = selectedMmsiRef.current;
        if (sel) {
          showProjection(sel);
          flyToVessel(sel);
        }
        showSelected();
        // Keep the timeline marker above the selection highlight
        if (scrubRef.current) showScrub();
        lastRefreshAt = Date.now();
        emitStatus({
          lastUpdate: new Date().toISOString(),
          error: null,
        });
      } catch (e: any) {
        console.error('[VesselLayer] Failed to load AIS:', e);
        emitStatus({
          error: e?.message || 'AIS-oppdateringen feilet',
        });
      } finally {
        refreshing = false;
      }
    }

    const start = () => {
      // Called from mount, load and idle; once ships have arrived the timer takes over
      if (lastRefreshAt) return;
      refresh();
      if (!interval) {
        // Quick follow-up so BarentsWatch merge lands soon after AISStream-first paint
        setTimeout(() => {
          if (!destroyed) refresh();
        }, 3000);
        interval = setInterval(refresh, LIVE_REFRESH_MS);
      }
    };
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastRefreshAt >= LIVE_REFRESH_MS) refresh();
    };

    start();
    map.once('load', start);
    map.once('idle', start);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      destroyed = true;
      trackAbort?.abort();
      clearTrackRef.current = null;
      if (interval) clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      map.off('load', start);
      map.off('idle', start);
      if (clickHandler) {
        map.off('click', 'ships-hit', clickHandler);
      }
      if (hoverEnterHandler) map.off('mouseenter', 'ships-hit', hoverEnterHandler);
      if (hoverMoveHandler) map.off('mousemove', 'ships-hit', hoverMoveHandler);
      if (hoverLeaveHandler) map.off('mouseleave', 'ships-hit', hoverLeaveHandler);
      hideHover();
      hoverPopup = null;
      hideTapCard();
      tapPopup = null;
      if (projHoverEnter) {
        map.off('mouseenter', 'vessel-projection-rings', projHoverEnter);
        map.off('mousemove', 'vessel-projection-rings', projHoverEnter);
      }
      if (projHoverLeave) map.off('mouseleave', 'vessel-projection-rings', projHoverLeave);
      clearProjection();
      try {
        ringHoverPopup?.remove();
      } catch {
        /* ignore */
      }
      ringHoverPopup = null;
      if (bgClickHandler) {
        map.off('click', bgClickHandler);
      }
      // MapContainer's cleanup runs first on unmount and has already called map.remove()
      if (!mapStyleReady(map)) return;
      for (const id of [...layerIds].reverse()) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      for (const id of [...trackLayerIds].reverse()) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      for (const id of [...projLayerIds, ...selLayerIds, ...scrubLayerIds].reverse()) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource(selSourceId)) map.removeSource(selSourceId);
      if (map.getSource(scrubSourceId)) map.removeSource(scrubSourceId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      if (map.getSource(trackSourceId)) map.removeSource(trackSourceId);
      if (map.getSource(projSourceId)) map.removeSource(projSourceId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, apiBase]);

  useEffect(() => {
    const v = visible ? 'visible' : 'none';
    if (!map?.style) return;
    try {
      for (const id of [
        'vessels-dot',
        'vessels-circle',
        'vessels-triangle',
        'ships-hit',
        'vessels-label',
        'sanction-indicator',
        'shadow-indicator',
        'master-indicator',
        'spoof-indicator',
        'watch-indicator',
      ]) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
      }
    } catch {
      /* style not ready */
    }
  }, [map, visible]);

  useEffect(() => {
    applyFilterRef.current?.();
  }, [filters, watchlistMmsis]);

  useEffect(() => {
    applyFilterRef.current?.();
    showSelectedRef.current?.();
    if (!selectedMmsi) {
      flownToRef.current = null;
      clearTrackRef.current?.();
      clearProjectionRef.current?.();
      return;
    }
    showTrackRef.current?.(selectedMmsi).catch(() => undefined);
    showProjectionRef.current?.(selectedMmsi);
    // Unknown position yet (deep link before first refresh) → refresh() flies once it lands
    flyToVesselRef.current?.(selectedMmsi);
  }, [selectedMmsi, trackDays, map]);

  useEffect(() => {
    showScrubRef.current?.();
  }, [scrub]);

  useEffect(() => {
    if (map && mapStyleReady(map)) applyLabelTheme(map, theme);
  }, [map, theme]);

  // Position / name for vessels outside the live feed can arrive after the selection
  useEffect(() => {
    showSelectedRef.current?.();
    if (selectedMmsi) flyToVesselRef.current?.(selectedMmsi);
  }, [selectedFallback?.lon, selectedFallback?.lat, selectedFallback?.label, selectedMmsi]);

  return null;
}
