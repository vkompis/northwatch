'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type {
  OverlayVisibility,
  GfwVisibility,
  VesselFeatureProps,
  GfwEventProps,
  VesselLayerStatus,
  CableFeatureProps,
  PortFeatureProps,
  RigFeatureProps,
  PipelineFeatureProps,
  RestrictedAreaProps,
  EmergencyHarbourProps,
  AirportProps,
  FairwayProps,
  PortFacilityProps,
  NavWarningProps,
  AreaAlertRule,
  VesselFilterFlags,
  VesselTrack,
  VesselScrub,
  WatchlistState,
  SpoofReason,
} from '@svalmap/ui';
import {
  AlertPanel,
  VesselSearch,
  WatchlistPanel,
  LiveIncidentsPanel,
  INITIAL_VESSEL_FILTERS,
  searchLoadedVessels,
  SAR_MATCHED_FLAG_OPTIONS,
  mmsiCategory,
  mmsiFlagCountry,
  countryInfoFromMmsi,
  loadWatchlist,
  saveWatchlist,
  upsertWatchEntry,
  removeWatchEntry,
  setVesselNote,
  exportVesselPack,
  exportGeoJSONSnapshot,
  parseUrlState,
  writeUrlState,
  copyShareUrl,
  mergeVesselFilters,
  vesselFiltersToUrlTokens,
  vesselFiltersFromUrlTokens,
  resolveShipClass,
  vesselPassesFilter,
  VESSEL_FILTER_PRESETS,
  SPOOFING_ONLY_FILTERS,
  sameFilters,
  type MapTheme,
  isRussianResearchVessel,
  RUSSIAN_RESEARCH_VESSELS,
  BASE_PATH,
  SNAPSHOT_MODE,
  SNAPSHOT_AT,
  loadSnapshotTrack,
  RUSSIAN_PORTS,
  RUSSIAN_MILITARY_SITES,
  RUSSIAN_PORT_COLOURS,
  RUSSIAN_PORT_KIND_LABEL,
  type RussianPort,
  GFW_SYMBOLS,
  PETROLEUM_SYMBOL,
  MOVEABLE_RIG_SYMBOL,
  RUSSIAN_PORT_STROKE,
  NAV_WARNING_SYMBOL,
  TRACK_SYMBOL,
  BATHYMETRY_LINE,
  overlayLineSymbol,
  FAIRWAY_MINZOOM,
  type MilitaryAircraftData,
  nightLightsDay,
  VESSEL_DENSITY_YEAR,
  SEISMIC_SYMBOLS,
  RADIATION_SYMBOLS,
  SEISMIC_DAYS,
  SAT_FAMILY,
  SATELLITE_TRACK_MINUTES,
  WEATHER_STEPS,
  WIND_RAMP,
  WAVE_RAMP,
  rampCss,
  type WeatherStep,
  type WeatherReadout,
  type WeatherShown,
  trackWeatherGrid,
} from '@svalmap/ui';
import VesselFilterPanel from './VesselFilterPanel';
import MapMenu, { MENU_ICONS, type MapMenuId, type MapMenuItem } from './MapMenu';
import type { MapView } from './MapViewReporter';
import DarkLeads from './DarkLeads';
import RussianPortCard from './RussianPortCard';
import type { IdentityState } from './VesselDossier';
import HowToUse from './HowToUse';

/** Copernicus Browser on Sentinel-2 true colour over the current map view (its own default date: latest). */
/** Snapshot list entries by MMSI, read once and shared by every dossier opened */
let snapshotLookups: Promise<Record<string, any>> | null = null;
function loadSnapshotLookups(apiBase: string): Promise<Record<string, any>> {
  snapshotLookups ??= fetch(`${apiBase}/api/sanctions/lookups`)
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return snapshotLookups;
}

function copernicusAreaUrl(view: MapView | null): string {
  const params = new URLSearchParams({
    themeId: 'DEFAULT-THEME',
    datasetId: 'S2_L2A_CDAS',
    layerId: '1_TRUE_COLOR',
    cloudCoverage: '30',
  });
  if (view) {
    // Copernicus shows little below z7; zoom out no further than that
    params.set('zoom', String(Math.max(7, Math.min(14, Math.round(view.zoom)))));
    params.set('lat', view.lat.toFixed(5));
    params.set('lng', view.lon.toFixed(5));
  }
  return `https://browser.dataspace.copernicus.eu/?${params}`;
}
import LayerRow, {
  AreaMarker,
  DensityMarker,
  DotMarker,
  LineMarker,
  NightLightsMarker,
  SatelliteMarker,
  RampMarker,
  PlaneMarker,
  RingMarker,
  SpoofMarker,
} from './LayerRow';
import SpoofedShipsPanel, { spoofedShips } from './SpoofedShipsPanel';
import VesselDossier from './VesselDossier';
import VesselTimeline from './VesselTimeline';

const MapCanvas = dynamic(() => import('./MapCanvas'), { ssr: false });

const PREFS_KEY = 'svalmap.layerPrefs.v10';

const DEFAULT_OVERLAYS: OverlayVisibility = {
  'eez-norway': false,
  'eez-janmayen': false,
  'eez-svalbard': false,
  cables: false,
  'cables-telegeography': false,
  pipelines: false,
  'pipelines-old': false,
  'power-cables': false,
  'chart-cables': false,
  'chart-pipelines': false,
  'chart-spans': false,
  petroleum: false,
  bathymetry: false,
  'seabed-relief': false,
  nsm: false,
  skytefelt: false,
  ports: false,
  nodhavner: false,
  anchorages: false,
  fairways: false,
  isps: false,
  tss: false,
  'lng-transfer': false,
  'pilot-boarding': false,
  airports: false,
  'exercise-areas': false,
  'dumping-grounds': false,
  'ice-edge': false,
  'gps-interference': false,
  'russian-ports': false,
  'russian-airfields': false,
  'military-aircraft': false,
  'night-lights': false,
  'vessel-density': false,
  'vessel-density-military': false,
  seismic: false,
  radiation: false,
  satellites: false,
  wind: false,
  waves: false,
  navwarnings: false,
  'navwarnings-30d': false,
};

const DEFAULT_GFW: GfwVisibility = {
  loitering: false,
  encounters: false,
  aisoff: false,
  port: false,
  sarUnmatched: false,
  sarMatched: false,
  sarMatchedFlags: [],
  viirs: false,
};

const GFW_HEADER_COLORS: Record<string, string> = {
  loitering: GFW_SYMBOLS.loitering.color,
  encounter: GFW_SYMBOLS.encounter.color,
  ais_off: GFW_SYMBOLS.ais_off.color,
  port_visit: GFW_SYMBOLS.port_visit.color,
  sar: GFW_SYMBOLS.sar.color,
  sar_matched: GFW_SYMBOLS.sar_matched.color,
  viirs: '#c9a000',
};

type DetailSelection =
  | { kind: 'vessel'; vessel: VesselFeatureProps }
  | { kind: 'gfw'; event: GfwEventProps }
  | { kind: 'cable'; cable: CableFeatureProps }
  | { kind: 'port'; port: PortFeatureProps }
  | { kind: 'rig'; rig: RigFeatureProps }
  | { kind: 'pipeline'; pipeline: PipelineFeatureProps }
  | { kind: 'area'; area: RestrictedAreaProps }
  | { kind: 'harbour'; harbour: EmergencyHarbourProps }
  | { kind: 'airport'; airport: AirportProps }
  | { kind: 'fairway'; fairway: FairwayProps }
  | { kind: 'portfacility'; facility: PortFacilityProps }
  | { kind: 'navwarning'; warning: NavWarningProps }
  | { kind: 'ruport'; port: RussianPort };

/** "11. des." for a UTC day such as 2026-12-11 */
function dayMonth(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "lør. 13. des. 18:00 UTC" for a forecast time */
function weatherWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${day} ${d.toISOString().slice(11, 16)} UTC`;
}

/** Maritime convention: show warning times in UTC. */
function formatUtc(iso: string | null | undefined) {
  if (!iso) return 'Ukjent';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function formatWhen(iso: string | null | undefined) {
  if (!iso) return 'Ukjent';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // A bare date, or midnight in Norway (Sodir stores 2026-02-19T23:00Z), is a day, not a moment
  const osloTime = d.toLocaleTimeString('nb-NO', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso) || osloTime === '00:00:00') {
    return d.toLocaleDateString('nb-NO', { timeZone: 'Europe/Oslo' });
  }
  return d.toLocaleString('nb-NO', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Sodir's English pipeline words in Norwegian; anything else as it is */
const PIPELINE_WORDS_NB: Record<string, string> = {
  GAS: 'Gass',
  OIL: 'Olje',
  CONDENSATE: 'Kondensat',
  'CO2 INJECTION': 'CO₂-injeksjon',
  'OIL/GAS': 'Olje og gass',
  MULTIPHASE: 'Flerfase',
  WATER: 'Vann',
  'WATER INJECTION': 'Vanninjeksjon',
  'IN SERVICE': 'I drift',
  DECOMMISSIONED: 'Tatt ut av drift',
  'ABANDONED IN PLACE': 'Forlatt på stedet',
  INSTALLATION: 'Under bygging',
  'NOT IN USE': 'Ikke i bruk',
  REMOVED: 'Fjernet',
};
function pipelineWord(s: string | null): string | null {
  return s ? PIPELINE_WORDS_NB[s.trim().toUpperCase()] ?? s : null;
}

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState<MapMenuId | null>(null);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
  const [selection, setSelection] = useState<DetailSelection | null>(null);
  const [shipsVisible, setShipsVisible] = useState(true);
  const [overlays, setOverlays] = useState<OverlayVisibility>(DEFAULT_OVERLAYS);
  const [gfw, setGfw] = useState<GfwVisibility>(DEFAULT_GFW);
  const [prefsReady, setPrefsReady] = useState(false);
  const [aisStatus, setAisStatus] = useState<VesselLayerStatus>({
    vesselCount: 0,
    lastUpdate: null,
    error: null,
    trackStatus: 'idle',
    trackError: null,
  });
  const [alertDraft, setAlertDraft] = useState<{ mmsi: string; name: string } | null>(null);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [drawingAoi, setDrawingAoi] = useState(false);
  const [draftRing, setDraftRing] = useState<number[][]>([]);
  const [alertRules, setAlertRules] = useState<AreaAlertRule[]>([]);
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [vesselFilters, setVesselFilters] = useState<VesselFilterFlags>(INITIAL_VESSEL_FILTERS);
  const [trackDays, setTrackDays] = useState(1);
  /** The ship the dossier was last opened for; a different one starts on 24 h again */
  const openedMmsiRef = useRef<string | null>(null);
  const [track, setTrack] = useState<VesselTrack | null>(null);
  /**
   * The static copy saves tracks of flagged ships only. The timeline waits for this ship's answer,
   * so a ship without a track does not flash an empty one, and stays while another range loads.
   */
  const [savedTrackFor, setSavedTrackFor] = useState<string | null>(null);
  const [scrub, setScrub] = useState<VesselScrub | null>(null);
  const [navData, setNavData] = useState<{ onMap: number; notices: NavWarningProps[] } | null>(null);
  const [aircraftData, setAircraftData] = useState<MilitaryAircraftData | null>(null);
  const [seismicCount, setSeismicCount] = useState<number | null>(null);
  const [radiationCount, setRadiationCount] = useState<number | null>(null);
  const [satelliteCount, setSatelliteCount] = useState<number | null>(null);
  const [weatherStep, setWeatherStep] = useState<WeatherStep>(0);
  const [weatherTime, setWeatherTime] = useState<WeatherShown>(null);
  const [weatherReadout, setWeatherReadout] = useState<WeatherReadout>(null);
  const [watchlist, setWatchlist] = useState<WatchlistState>({ entries: [], notes: {} });
  const [liveVessels, setLiveVessels] = useState<VesselFeatureProps[]>([]);
  const [showIncidents, setShowIncidents] = useState(false);
  const [healthMeta, setHealthMeta] = useState<any>(null);
  const [sanctionsInfo, setSanctionsInfo] = useState<any>(null);
  const [gfwLastSeen, setGfwLastSeen] = useState<any>(null);
  const [identity, setIdentity] = useState<IdentityState>(undefined);
  const [shareHint, setShareHint] = useState<string | null>(null);
  // Light / dark map; layout.tsx sets data-theme before first paint from the same key
  const [theme, setTheme] = useState<MapTheme>('dark');
  // Full screen where the browser allows it; iPhone Safari only allows it for video,
  // so there the button stays hidden and "Add to Home Screen" gives the full-screen app
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    setCanFullscreen(Boolean(document.fullscreenEnabled));
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  /** Where the map is — for "satellite images of this area" */
  const [mapView, setMapView] = useState<MapView | null>(null);
  const [pendingMmsi, setPendingMmsi] = useState<string | null>(null);

  const mapStyle =
    process.env.NEXT_PUBLIC_MAP_STYLE || `${BASE_PATH}/styles/svalmap-dark.json`;
  const attribution =
    process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
    // Default set in next.config.js; the basemap credit (OpenFreeMap · OpenMapTiles ·
    // OpenStreetMap) comes from the style source
    '';
  const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY || '';
  // If style URL is MapTiler without ?key=, append it
  const mapStyleWithKey =
    maptilerKey &&
    mapStyle.includes('api.maptiler.com') &&
    !/[?&]key=/.test(mapStyle)
      ? `${mapStyle}${mapStyle.includes('?') ? '&' : '?'}key=${maptilerKey}`
      : mapStyle;
  const apiBase =
    process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8787';

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p.overlays) {
          const legacyPet = p.overlays.petroleum === true;
          const hasSplit =
            typeof p.overlays.pipelines === 'boolean' ||
            typeof p.overlays['pipelines-old'] === 'boolean';
          setOverlays({
            ...DEFAULT_OVERLAYS,
            ...p.overlays,
            // v4 combined "Pipelines & oil rigs" → split toggles
            pipelines: hasSplit
              ? Boolean(p.overlays.pipelines)
              : legacyPet,
            petroleum: Boolean(p.overlays.petroleum),
            'pipelines-old': Boolean(p.overlays['pipelines-old']),
            // "Bathymetry" used to be relief + contours in one toggle
            'seabed-relief':
              typeof p.overlays['seabed-relief'] === 'boolean'
                ? p.overlays['seabed-relief']
                : Boolean(p.overlays.bathymetry),
            // Wind and waves were once allowed together; keep the wind
            waves: Boolean(p.overlays.waves) && !p.overlays.wind,
            // Always start with nav warnings off (enable in session as needed)
            navwarnings: false,
            'navwarnings-30d': false,
          });
        }
        if (p.gfw) {
          const legacySar = (p.gfw as { sar?: boolean }).sar;
          const rawFlags = (p.gfw as { sarMatchedFlags?: unknown }).sarMatchedFlags;
          setGfw({
            ...DEFAULT_GFW,
            ...p.gfw,
            viirs: false,
            aisoff: Boolean(p.gfw.aisoff),
            sarUnmatched:
              typeof p.gfw.sarUnmatched === 'boolean'
                ? p.gfw.sarUnmatched
                : Boolean(legacySar),
            sarMatched:
              typeof p.gfw.sarMatched === 'boolean'
                ? p.gfw.sarMatched
                : Boolean(legacySar),
            sarMatchedFlags: Array.isArray(rawFlags)
              ? rawFlags
                  .map((f) => String(f || '').trim().toUpperCase())
                  .filter((f) => /^[A-Z]{3}$/.test(f))
              : [],
          });
        }
        if (typeof p.shipsVisible === 'boolean') setShipsVisible(p.shipsVisible);
        if (p.vesselFilters) setVesselFilters(mergeVesselFilters(p.vesselFilters));
        if (typeof p.trackDays === 'number') setTrackDays(Math.max(1, Math.min(14, p.trackDays)));
        if (typeof p.showIncidents === 'boolean') setShowIncidents(p.showIncidents);
      }
      setWatchlist(loadWatchlist());
      setLegendOpen(false);
      const url = parseUrlState();
      if (url.mmsi) {
        setPendingMmsi(url.mmsi);
        // A shared link keeps its own track range when the ship opens
        openedMmsiRef.current = url.mmsi;
      }
      if (typeof url.ships === 'boolean') setShipsVisible(url.ships);
      if (url.trackDays) setTrackDays(url.trackDays);
      // A link's filters win over saved ones, first visit included, so a shared
      // ?filter= link opens as it was sent: with the ships showing, even for a
      // visitor who last turned them off (unless the link itself says ships=0)
      if (url.filters?.length) {
        setVesselFilters(vesselFiltersFromUrlTokens(url.filters));
        if (url.ships !== false) setShipsVisible(true);
      }
      if (url.navActive) {
        setOverlays((o) => ({ ...o, navwarnings: true }));
      }
      if (url.nav30d) {
        setOverlays((o) => ({ ...o, 'navwarnings-30d': true }));
      }
    } catch {
      /* ignore */
    }
    setPrefsReady(true);
  }, []);

  useEffect(() => {
    if (!prefsReady) return;
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          overlays,
          gfw,
          shipsVisible,
          vesselFilters,
          trackDays,
          showIncidents,
        })
      );
    } catch {
      /* ignore */
    }
  }, [overlays, gfw, shipsVisible, vesselFilters, trackDays, showIncidents, prefsReady]);

  useEffect(() => {
    try {
      if (localStorage.getItem('svalmap.theme') === 'light') setTheme('light');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!prefsReady) return;
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('svalmap.theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme, prefsReady]);

  useEffect(() => {
    // Until the stored list is loaded, `watchlist` is the empty initial state; saving it would
    // wipe the list (React runs mount effects twice in dev, so the reload then reads it empty)
    if (!prefsReady) return;
    saveWatchlist(watchlist);
  }, [watchlist, prefsReady]);

  useEffect(() => {
    let cancelled = false;
    const ping = async () => {
      try {
        const r = await fetch(`${apiBase}/api/health`, { cache: 'no-store' });
        if (!cancelled) {
          setApiOk(r.ok);
          if (r.ok) {
            const j = await r.json();
            setHealthMeta(j);
          }
        }
      } catch {
        if (!cancelled) setApiOk(false);
      }
    };
    ping();
    const t = setInterval(ping, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [apiBase]);

  const setOverlay = (key: keyof OverlayVisibility, on: boolean) => {
    setOverlays((prev) => ({
      ...prev,
      [key]: on,
      // Wind and waves colour the same sea, so one at a time
      ...(on && key === 'wind' ? { waves: false } : {}),
      ...(on && key === 'waves' ? { wind: false } : {}),
    }));
  };
  const setGfwFlag = (
    key: Exclude<keyof GfwVisibility, 'sarMatchedFlags'>,
    on: boolean
  ) => {
    setGfw((prev) => ({ ...prev, [key]: on }));
  };

  const toggleSarMatchedFlag = (code: string) => {
    const c = code.toUpperCase();
    setGfw((prev) => {
      const cur = new Set(prev.sarMatchedFlags || []);
      if (cur.has(c)) cur.delete(c);
      else cur.add(c);
      return { ...prev, sarMatchedFlags: [...cur] };
    });
  };

  const closeDetail = useCallback(() => {
    openedMmsiRef.current = null;
    setDetailDrawerOpen(false);
    setSelection(null);
    setPendingMmsi(null);
    setSanctionsInfo(null);
  }, []);

  const openGfwEvent = (event: GfwEventProps) => {
    setSelection({ kind: 'gfw', event });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openCable = (cable: CableFeatureProps) => {
    setSelection({ kind: 'cable', cable });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openPort = (port: PortFeatureProps) => {
    setSelection({ kind: 'port', port });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openRig = (rig: RigFeatureProps) => {
    setSelection({ kind: 'rig', rig });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openPipeline = (pipeline: PipelineFeatureProps) => {
    setSelection({ kind: 'pipeline', pipeline });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openArea = (area: RestrictedAreaProps) => {
    setSelection({ kind: 'area', area });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openHarbour = (harbour: EmergencyHarbourProps) => {
    setSelection({ kind: 'harbour', harbour });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openAirport = (airport: AirportProps) => {
    setSelection({ kind: 'airport', airport });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openFairway = (fairway: FairwayProps) => {
    setSelection({ kind: 'fairway', fairway });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openPortFacility = (facility: PortFacilityProps) => {
    setSelection({ kind: 'portfacility', facility });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openRussianPort = (port: RussianPort) => {
    setSelection({ kind: 'ruport', port });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };
  const openNavWarning = (warning: NavWarningProps) => {
    setSelection({ kind: 'navwarning', warning });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
  };

  // Each ship you open starts on the last 24 h; a longer range only sticks while you stay on it
  const startOnLastDay = useCallback((mmsi: string) => {
    if (openedMmsiRef.current !== mmsi) setTrackDays(1);
    openedMmsiRef.current = mmsi;
  }, []);

  const openVessel = useCallback((vessel: VesselFeatureProps) => {
    startOnLastDay(vessel.mmsi);
    setSelection({ kind: 'vessel', vessel });
    setDetailDrawerOpen(true);
    setAlertsExpanded(false);
    setPendingMmsi(null);
  }, [startOnLastDay]);

  /**
   * Open a vessel by MMSI from anywhere (search, watchlist, GFW, incidents).
   * Uses the live record when present; otherwise shows a stub that upgrades
   * itself once the vessel shows up in the live feed.
   */
  const openVesselByMmsi = useCallback(
    (
      mmsi: string,
      opts?: {
        name?: string | null;
        imo?: string | null;
        shipType?: string | null;
        russian?: boolean;
        sanctioned?: boolean;
        shadowfleet?: boolean;
        sanctionedMaster?: boolean;
        /** Spoofing evidence from the server (search hits) */
        spoofing?: SpoofReason[] | null;
        military?: boolean;
        research?: boolean;
        lon?: number;
        lat?: number;
        /** Latest fix when the caller has one (search hits outside the map's coverage) */
        speed?: number | null;
        course?: number | null;
        heading?: number | null;
        status?: string | number | null;
        destination?: string | null;
        eta?: string | null;
        timestamp?: string | null;
      }
    ) => {
      const id = String(mmsi || '').replace(/\D/g, '').padStart(9, '0').slice(-9);
      if (!id || id === '000000000') return;
      setShipsVisible(true);
      const hit = liveVessels.find((v) => v.mmsi === id);
      if (hit) {
        openVessel(hit);
        return;
      }
      const country = countryInfoFromMmsi(id);
      const name = (opts?.name && opts.name.trim()) || `MMSI ${id}`;
      const imo = opts?.imo || null;
      const shipType = opts?.shipType || null;
      const category = opts?.research
        ? 'research'
        : mmsiCategory(id, shipType, imo, opts?.military, opts?.name);
      // Keep pending so the stub upgrades when the vessel appears live
      startOnLastDay(id);
      setPendingMmsi(id);
      setSelection({
        kind: 'vessel',
        vessel: {
          mmsi: id,
          name,
          label: name,
          category: opts?.russian && category === 'rest' ? 'russia' : category,
          flagCountry: mmsiFlagCountry(id),
          shipClass: resolveShipClass(shipType),
          speed: opts?.speed ?? null,
          imo,
          course: opts?.course ?? null,
          heading: opts?.heading != null && opts.heading !== 511 ? opts.heading : null,
          destination: opts?.destination || null,
          shipType,
          status: opts?.status ?? null,
          eta: opts?.eta || null,
          timestamp: opts?.timestamp || null,
          source: null,
          sanctioned: opts?.sanctioned ? 1 : 0,
          shadowfleet: opts?.shadowfleet ? 1 : 0,
          sanctionedMaster: opts?.sanctionedMaster ? 1 : 0,
          spoofing: opts?.spoofing?.length ? 1 : 0,
          spoofingWhy: opts?.spoofing?.length ? JSON.stringify(opts.spoofing) : null,
          lastSeenOnly: 0,
          military: category === 'military' ? 1 : 0,
          research: category === 'research' ? 1 : 0,
          country: country.name,
          flag: country.iso,
          lon: Number.isFinite(opts?.lon) ? (opts!.lon as number) : null,
          lat: Number.isFinite(opts?.lat) ? (opts!.lat as number) : null,
        },
      });
      setDetailDrawerOpen(true);
      setAlertsExpanded(false);
    },
    [liveVessels, openVessel, startOnLastDay]
  );

  const selectedMmsi =
    selection?.kind === 'vessel' ? selection.vessel.mmsi : pendingMmsi;
  const selVessel = selection?.kind === 'vessel' ? selection.vessel : null;
  useEffect(() => {
    // The track and the status arrive in one update, so a "none" answer never counts
    if (track && track.mmsi === selVessel?.mmsi && aisStatus.trackStatus !== 'none') setSavedTrackFor(track.mmsi);
  }, [track, aisStatus.trackStatus, selVessel?.mmsi]);
  const selectedFallback = useMemo(
    () =>
      selVessel
        ? {
            mmsi: selVessel.mmsi,
            label: selVessel.name || selVessel.label,
            lon: selVessel.lon,
            lat: selVessel.lat,
          }
        : null,
    [selVessel?.mmsi, selVessel?.name, selVessel?.label, selVessel?.lon, selVessel?.lat]
  );

  useEffect(() => {
    if (!prefsReady) return;
    writeUrlState({
      mmsi: selectedMmsi,
      ships: shipsVisible,
      trackDays,
      filters: vesselFiltersToUrlTokens(vesselFilters),
      navActive: overlays.navwarnings,
      nav30d: overlays['navwarnings-30d'],
    });
  }, [
    prefsReady,
    selectedMmsi,
    shipsVisible,
    trackDays,
    vesselFilters,
    overlays.navwarnings,
    overlays['navwarnings-30d'],
  ]);

  // Resolve / upgrade deep-linked or GFW-handoff MMSI once live vessels arrive
  useEffect(() => {
    if (!pendingMmsi) return;
    const hit = liveVessels.find((v) => v.mmsi === pendingMmsi);
    if (hit) {
      openVessel(hit);
      return;
    }
    // A research ship may stay unheard for weeks, so its link opens the dossier without waiting
    if (selection || !liveVessels.length) return;
    const research = RUSSIAN_RESEARCH_VESSELS.find((v) => v.mmsi === pendingMmsi);
    if (research) openVesselByMmsi(research.mmsi, { name: research.name, imo: research.imo, research: true });
  }, [pendingMmsi, liveVessels, openVessel, openVesselByMmsi, selection]);

  // Keep the open detail card in step with the 2-minute live refresh
  useEffect(() => {
    setSelection((prev) => {
      if (prev?.kind !== 'vessel') return prev;
      const hit = liveVessels.find((v) => v.mmsi === prev.vessel.mmsi);
      return hit && hit !== prev.vessel ? { kind: 'vessel', vessel: hit } : prev;
    });
  }, [liveVessels]);

  // Wind and waves follow the timeline: the weather around the ship's track at the moment it points at
  const trackGrid = useMemo(
    () => (selVessel && track && track.mmsi === selVessel.mmsi ? trackWeatherGrid(track.points) : null),
    [selVessel?.mmsi, track]
  );
  const weatherOn = overlays.wind || overlays.waves;
  const weatherAt = useMemo(
    () =>
      weatherOn && trackGrid && scrub?.t != null ? { t: scrub.t, lon: scrub.lon, lat: scrub.lat, grid: trackGrid } : null,
    [weatherOn, trackGrid, scrub]
  );

  // Timeline marker, kept clear of the chrome, the layers panel, the dossier and the timeline
  const mapScrub = useMemo(
    () =>
      selVessel && scrub
        ? {
            ...scrub,
            padding: {
              top: 56,
              right: detailDrawerOpen ? 380 : 0,
              bottom: 146,
              left: 0,
            },
          }
        : null,
    [selVessel, scrub, detailDrawerOpen]
  );

  // A clicked warning opens the detail card on the right; fit its shape beside it
  const warningPadding = useMemo(() => ({ top: 56, right: 380, bottom: 40, left: 0 }), []);

  const dossierMmsi = selection?.kind === 'vessel' ? selection.vessel.mmsi : null;
  const dossierImo = selection?.kind === 'vessel' ? selection.vessel.imo : null;

  // Sanctions dossier for selected vessel
  useEffect(() => {
    // Clear first so the previous vessel's "Yes (list hit)" never shows on the new one
    setSanctionsInfo(null);
    if (!dossierMmsi && !dossierImo) return;
    let cancelled = false;
    (async () => {
      try {
        if (SNAPSHOT_MODE) {
          // The snapshot carries the entries of every flagged ship (writeSiteSnapshot.ts)
          const all = await loadSnapshotLookups(apiBase);
          if (!cancelled) setSanctionsInfo((dossierMmsi && all[dossierMmsi]) || null);
          return;
        }
        const q = new URLSearchParams();
        if (dossierMmsi) q.set('mmsi', dossierMmsi);
        if (dossierImo) q.set('imo', dossierImo);
        const r = await fetch(`${apiBase}/api/sanctions/lookup?${q}`, { cache: 'no-store' });
        const j = await r.json();
        if (!cancelled) setSanctionsInfo(j);
      } catch {
        if (!cancelled) setSanctionsInfo(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dossierMmsi, dossierImo, apiBase]);

  // Names, flags and owners over time, from Global Fishing Watch
  useEffect(() => {
    setIdentity(undefined);
    if (!dossierMmsi) return;
    let cancelled = false;
    (async () => {
      try {
        const url = SNAPSHOT_MODE
          ? `${apiBase}/api/vessel-identity/${dossierMmsi}`
          : `${apiBase}/api/vessel-identity?${new URLSearchParams({ mmsi: dossierMmsi, ...(dossierImo ? { imo: dossierImo } : {}) })}`;
        const r = await fetch(url, { cache: SNAPSHOT_MODE ? 'default' : 'no-store' });
        // The snapshot has no file for ships it does not track; a live API without a GFW token says 400
        const j = r.status === 404 || r.status === 400 ? null : r.ok ? await r.json() : { error: String(r.status) };
        if (!cancelled) setIdentity(j && !j.error && !Array.isArray(j.ais) ? null : j);
      } catch {
        if (!cancelled) setIdentity({ error: 'unreachable' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dossierMmsi, dossierImo, apiBase]);

  // Fallback "last seen" from Global Fishing Watch for research ships
  useEffect(() => {
    setGfwLastSeen(null);
    if (SNAPSHOT_MODE || !dossierMmsi || !isRussianResearchVessel(dossierMmsi)) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`${apiBase}/api/gfw/vessel-last-seen?mmsi=${dossierMmsi}`, { cache: 'no-store' });
        const j = await r.json();
        if (!cancelled) setGfwLastSeen(j);
      } catch {
        if (!cancelled) setGfwLastSeen({ error: 'unreachable' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dossierMmsi, apiBase]);

  const anyGfw =
    gfw.loitering ||
      gfw.encounters ||
      gfw.aisoff ||
      gfw.port ||
      gfw.sarUnmatched ||
      gfw.sarMatched;

  // The published copy has no search API: search the ships it loaded
  const searchLoaded = useCallback((q: string) => searchLoadedVessels(liveVessels, q), [liveVessels]);

  const watchlistMmsis = useMemo(
    () => new Set(watchlist.entries.map((e) => String(e.mmsi))),
    [watchlist.entries]
  );

  const statusLabel = useMemo(() => {
    if (aisStatus.error) return 'AIS-feil';
    if (aisStatus.lastUpdate) {
      // Shown of all received, so the header and the Skip menu agree when a filter is on
      const total = liveVessels.length;
      const n = (x: number) => x.toLocaleString('nb-NO');
      const count =
        total && aisStatus.vesselCount < total
          ? `${n(aisStatus.vesselCount)} av ${n(total)} fartøy`
          : `${n(aisStatus.vesselCount)} fartøy`;
      if (SNAPSHOT_AT) {
        // No year: the snapshot is at most hours old, and the short form keeps the phone header on one line
        const at = new Date(SNAPSHOT_AT).toLocaleString('nb-NO', {
          day: 'numeric',
          month: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        return `${count} · data fra ${at}`;
      }
      return `${count} · ${new Date(aisStatus.lastUpdate).toLocaleTimeString('nb-NO')}`;
    }
    return 'Laster skip…';
  }, [aisStatus, liveVessels.length]);

  const freshnessHint = useMemo(() => {
    if (SNAPSHOT_MODE) return 'Last inn siden på nytt for nyere data';
    const parts: string[] = [];
    if (healthMeta?.sanctions?.cacheAgeMs != null) {
      const h = Math.round(healthMeta.sanctions.cacheAgeMs / 3600000);
      parts.push(`sanksjoner ~${h} t`);
    }
    if (healthMeta?.aisstream?.connected != null) {
      parts.push(healthMeta.aisstream.connected ? 'AISStream oppe' : 'AISStream nede');
    }
    return parts.join(' · ');
  }, [healthMeta]);

  // The Aktivitet switch for possible AIS spoofing narrows the ships to those; turning it off
  // gives back the filters from before
  const spoofingOnly = sameFilters(vesselFilters, SPOOFING_ONLY_FILTERS);
  const filtersBeforeSpoofingRef = useRef<VesselFilterFlags | null>(null);
  const setSpoofingOnly = (on: boolean) => {
    if (on) {
      if (!spoofingOnly) filtersBeforeSpoofingRef.current = vesselFilters;
      setVesselFilters(SPOOFING_ONLY_FILTERS);
      setShipsVisible(true);
    } else {
      setVesselFilters(filtersBeforeSpoofingRef.current ?? INITIAL_VESSEL_FILTERS);
      filtersBeforeSpoofingRef.current = null;
    }
  };
  const spoofed = useMemo(() => spoofedShips(liveVessels), [liveVessels]);

  // Badges: what each group is doing right now, readable without opening it
  const shipsPreset = VESSEL_FILTER_PRESETS.find((p) => sameFilters(vesselFilters, p.filters));
  const PRESET_BADGE: Record<string, string> = { interest: 'Interesse', sanctions: 'Sanksjoner', watchlist: 'Overvåking' };
  const activeCount = (flags: unknown[]) => flags.filter(Boolean).length;
  const navOn = overlays.navwarnings || overlays['navwarnings-30d'];
  const menuItems: MapMenuItem[] = [
    {
      id: 'ships',
      label: 'Skip',
      icon: MENU_ICONS.ships,
      badge: !shipsVisible
        ? 'Av'
        : shipsPreset
          ? PRESET_BADGE[shipsPreset.id] || null
          : spoofingOnly
            ? 'Forfalskning'
            : 'Filtrert',
      tone: 'accent',
      title: 'Skip',
      content: (
        <>
            <LayerRow
              label={SNAPSHOT_MODE ? 'Skip' : 'Skip i sanntid'}
              sub={
                SNAPSHOT_MODE
                  ? 'AISStream, BarentsWatch, Digitraffic · ny kopi hver halvtime'
                  : 'AISStream, BarentsWatch, Digitraffic · hvert 2. min'
              }
              count={liveVessels.length || null}
              checked={shipsVisible}
              onChange={setShipsVisible}
            />
            <VesselFilterPanel
              filters={vesselFilters}
              onChange={setVesselFilters}
              vessels={liveVessels}
              watchlistMmsis={watchlistMmsis}
            />

            <WatchlistPanel
              state={watchlist}
              onOpen={(mmsi) => {
                const entry = watchlist.entries.find((e) => e.mmsi === mmsi);
                openVesselByMmsi(mmsi, { name: entry?.name, imo: entry?.imo });
              }}
              onRemove={(mmsi) => setWatchlist((s) => removeWatchEntry(s, mmsi))}
            />

            <button
              type="button"
              className="panel-link"
              onClick={() =>
                exportGeoJSONSnapshot({
                  vessels: liveVessels
                    .filter((v) => vesselPassesFilter(v, vesselFilters, { watchlistMmsis }))
                    .map((v) => ({
                    type: 'Feature',
                    geometry: {
                      type: 'Point',
                      coordinates: [v.lon ?? 0, v.lat ?? 0],
                    },
                    properties: v,
                  })),
                  label: 'synlige skip',
                })
              }
            >
              Eksporter synlige skip (GeoJSON)
            </button>

            <button
              type="button"
              className={`disclaimer-toggle coverage-toggle ${coverageOpen ? 'open' : ''}`}
              onClick={() => setCoverageOpen((v) => !v)}
              aria-expanded={coverageOpen}
            >
              Dekning
            </button>
            {coverageOpen && (
              <div className="disclaimer">
                Innenfor Norges økonomiske sone, fiskerisonen ved Jan Mayen og vernesonen ved
                Svalbard vises alle registrerte fartøy, unntatt fiskefartøy under 15&nbsp;m og
                fritidsfartøy under 45&nbsp;m. Ellers i Nord-Atlanteren nord for 54°N og i
                Østersjøen vises russiske fartøy, utvalgte forskningsfartøy, skyggeflåten,
                sanksjonerte fartøy og militære fartøy og myndighetsfartøy. AIS-dataene kommer fra
                AISStream, BarentsWatch og Digitraffic (finske kyststasjoner i Finskebukta og
                Bottenviken). Redskapsbøyer og andre AIS-sendere er skjult som standard
                (Skip → Skipstype).
              </div>
            )}
        </>
      ),
    },
    {
      id: 'activity',
      label: 'Aktivitet',
      icon: MENU_ICONS.activity,
      badge: activeCount([
        showIncidents,
        spoofingOnly,
        gfw.aisoff,
        gfw.loitering,
        gfw.encounters,
        gfw.port,
        gfw.sarUnmatched,
        gfw.sarMatched,
        overlays['vessel-density'],
        overlays['vessel-density-military'],
      ]),
      title: 'Aktivitet',
      content: (
        <>
            <LayerRow
              label="Skip over kabler, stopp og møter"
              sub="AIS · alle skip som blir liggende over kabler eller rør; stopp og møter for skip av interesse"
              marker={<RingMarker color="#F0704A" />}
              checked={showIncidents}
              onChange={setShowIncidents}
            />
            <LiveIncidentsPanel
              apiBase={apiBase}
              enabled={showIncidents}
              onFocus={(inc) => openVesselByMmsi(inc.mmsi[0])}
            />
            <LayerRow
              label="Mulig AIS-forfalskning"
              sub="AIS · viser bare skip som melder umulige posisjoner, farter eller kurser"
              marker={<SpoofMarker />}
              count={spoofed.length || null}
              checked={spoofingOnly}
              onChange={setSpoofingOnly}
            />
            {spoofingOnly && <SpoofedShipsPanel ships={spoofed} onOpen={(mmsi) => openVesselByMmsi(mmsi)} />}
            <LayerRow
              label="AIS-brudd"
              sub="Global Fishing Watch · 30 dager"
              marker={<DotMarker symbol={GFW_SYMBOLS.ais_off} />}
              checked={gfw.aisoff}
              onChange={(on) => setGfwFlag('aisoff', on)}
            />
            <LayerRow
              label="Kadreiing/lav fart til sjøs"
              sub="Global Fishing Watch · 30 dager"
              marker={<DotMarker symbol={GFW_SYMBOLS.loitering} />}
              checked={gfw.loitering}
              onChange={(on) => setGfwFlag('loitering', on)}
            />
            <LayerRow
              label="Møter mellom skip"
              sub="Global Fishing Watch · 30 dager"
              marker={<DotMarker symbol={GFW_SYMBOLS.encounter} />}
              checked={gfw.encounters}
              onChange={(on) => setGfwFlag('encounters', on)}
            />
            <LayerRow
              label="Havnebesøk"
              sub="Global Fishing Watch · 30 dager"
              marker={<DotMarker symbol={GFW_SYMBOLS.port_visit} />}
              checked={gfw.port}
              onChange={(on) => setGfwFlag('port', on)}
            />
            <LayerRow
              label="Mørke fartøy (SAR)"
              sub="Radar uten AIS-treff · ~5 dagers forsinkelse"
              marker={<DotMarker symbol={GFW_SYMBOLS.sar} />}
              checked={gfw.sarUnmatched}
              onChange={(on) => setGfwFlag('sarUnmatched', on)}
            />
            <LayerRow
              label="Radar med AIS-treff"
              sub="SAR · ~5 dagers forsinkelse"
              marker={<DotMarker symbol={GFW_SYMBOLS.sar_matched} />}
              checked={gfw.sarMatched}
              onChange={(on) => setGfwFlag('sarMatched', on)}
            />
            {gfw.sarMatched && (
              <div className="flag-filter" role="group" aria-label="Flagg på fartøy med radar- og AIS-treff">
                <div className="panel-kicker flag-filter-head">
                  <span>
                    Flagg ·{' '}
                    {gfw.sarMatchedFlags.length === 0
                      ? 'alle land'
                      : `${gfw.sarMatchedFlags.length} av ${SAR_MATCHED_FLAG_OPTIONS.length}`}
                  </span>
                  {gfw.sarMatchedFlags.length > 0 && (
                    <button
                      type="button"
                      className="flag-filter-clear"
                      onClick={() => setGfw((prev) => ({ ...prev, sarMatchedFlags: [] }))}
                    >
                      Vis alle
                    </button>
                  )}
                </div>
                <div className="flag-filter-list">
                  {SAR_MATCHED_FLAG_OPTIONS.map((opt) => {
                    const on = gfw.sarMatchedFlags.includes(opt.code);
                    return (
                      <label key={opt.code} className={`flag-option ${on ? 'on' : ''}`} title={opt.code}>
                        <input type="checkbox" checked={on} onChange={() => toggleSarMatchedFlag(opt.code)} />
                        {/* Tick first, so in two columns it never reads as the next country's */}
                        <svg className="flag-option-tick" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                        <img src={`${BASE_PATH}/flag-icons/${opt.iso2}.svg`} alt="" width={16} height={11} />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
            <p className="panel-note">
              Global Fishing Watch-hendelsene gjelder russiske og sanksjonerte fartøy og skyggeflåten.
              Radar dekker de norske sonene.
            </p>
            <div className="panel-kicker">Vanlig trafikk · EMODnet, snitt for {VESSEL_DENSITY_YEAR}</div>
            <LayerRow
              label="Normal skipstrafikk"
              sub="Timer skip er i området per km² i måneden"
              marker={<DensityMarker />}
              checked={overlays['vessel-density']}
              onChange={(on) => setOverlay('vessel-density', on)}
            />
            <LayerRow
              label="Normal trafikk av militære fartøy"
              sub="Militære fartøy og myndighetsfartøy med AIS"
              marker={<DensityMarker />}
              checked={overlays['vessel-density-military']}
              onChange={(on) => setOverlay('vessel-density-military', on)}
            />
        </>
      ),
    },
    {
      id: 'sea',
      label: 'Hav og havbunn',
      icon: MENU_ICONS.sea,
      badge: activeCount([
        overlays['seabed-relief'],
        overlays.bathymetry,
        overlays['eez-svalbard'],
        overlays['eez-norway'],
        overlays['eez-janmayen'],
        overlays['dumping-grounds'],
      ]),
      title: 'Hav og havbunn',
      content: (
        <>
            <LayerRow
              label="Havbunnsrelieff"
              sub="Kartverket 50–5 m · ellers AWS Terrain"
              checked={overlays['seabed-relief']}
              onChange={(on) => setOverlay('seabed-relief', on)}
            />
            <LayerRow
              label="Dybdekurver"
              sub="Open Waters · Kartverket nær kysten"
              marker={<LineMarker color={BATHYMETRY_LINE[theme]} />}
              checked={overlays.bathymetry}
              onChange={(on) => setOverlay('bathymetry', on)}
            />
            <LayerRow
              label="Vernesonen ved Svalbard"
              marker={<LineMarker symbol={overlayLineSymbol('eez-svalbard', theme)} />}
              checked={overlays['eez-svalbard']}
              onChange={(on) => setOverlay('eez-svalbard', on)}
            />
            <LayerRow
              label="Norges økonomiske sone"
              marker={<LineMarker symbol={overlayLineSymbol('eez-norway', theme)} />}
              checked={overlays['eez-norway']}
              onChange={(on) => setOverlay('eez-norway', on)}
            />
            <LayerRow
              label="Fiskerisonen ved Jan Mayen"
              marker={<LineMarker symbol={overlayLineSymbol('eez-janmayen', theme)} />}
              checked={overlays['eez-janmayen']}
              onChange={(on) => setOverlay('eez-janmayen', on)}
            />
            <LayerRow
              label="Dumpefelt"
              sub="Kartverket · mest ammunisjon fra etter krigen, ingen er i bruk"
              marker={<AreaMarker color={overlayLineSymbol('dumping-grounds', theme).color} />}
              checked={overlays['dumping-grounds']}
              onChange={(on) => setOverlay('dumping-grounds', on)}
            />
            <a
              className="panel-link"
              href={copernicusAreaUrl(mapView)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Satellittbilder av området (Copernicus) ↗
            </a>
        </>
      ),
    },
    {
      id: 'weather',
      label: 'Vær',
      icon: MENU_ICONS.weather,
      badge: activeCount([overlays.wind, overlays.waves, overlays['ice-edge']]),
      title: 'Vær og is',
      lede: 'Med et skip valgt følger vind og bølger tidslinjen.',
      content: (
        <>
            <LayerRow
              label="Vind"
              sub="NOAA GFS · farge og strømlinjer"
              marker={<RampMarker ramp={WIND_RAMP} />}
              checked={overlays.wind}
              onChange={(on) => setOverlay('wind', on)}
            />
            <LayerRow
              label="Bølger"
              sub="NOAA WAVEWATCH III · høyde og retning, til 77,5° N"
              marker={<RampMarker ramp={WAVE_RAMP} />}
              checked={overlays.waves}
              onChange={(on) => setOverlay('waves', on)}
            />
            {(overlays.wind || overlays.waves) && (
              <div className="weather-steps" role="group" aria-label="Tidspunkt for værvarselet">
                {WEATHER_STEPS.map((s) => (
                  <button key={s} type="button" aria-pressed={weatherStep === s} onClick={() => setWeatherStep(s)}>
                    {s === 0 ? 'Nå' : `+${s} t`}
                  </button>
                ))}
                {weatherTime && (
                  <span className="weather-valid">
                    {weatherTime.fromTimeline ? 'Følger tidslinjen: ' : 'Gjelder '}
                    {weatherWhen(weatherTime.time)}
                  </span>
                )}
              </div>
            )}
            <div className="panel-kicker">Is</div>
            <LayerRow
              label="Iskant"
              sub="Copernicus Marine · daglig"
              marker={<LineMarker symbol={overlayLineSymbol('ice-edge', theme)} />}
              checked={overlays['ice-edge']}
              onChange={(on) => setOverlay('ice-edge', on)}
            />
        </>
      ),
    },
    {
      id: 'infra',
      label: 'Infrastruktur',
      icon: MENU_ICONS.infra,
      badge: activeCount([
        overlays.cables,
        overlays['cables-telegeography'],
        overlays.pipelines,
        overlays['pipelines-old'],
        overlays['power-cables'],
        overlays.petroleum,
        overlays.ports,
        overlays.nodhavner,
        overlays.anchorages,
        overlays.fairways,
        overlays.isps,
        overlays.tss,
        overlays['lng-transfer'],
        overlays['pilot-boarding'],
        overlays['russian-ports'],
        overlays['russian-airfields'],
        overlays['chart-cables'],
        overlays['chart-pipelines'],
        overlays['chart-spans'],
      ]),
      title: 'Infrastruktur',
      content: (
        <>
            <LayerRow
              label="Sjøkabler"
              sub="Nkom"
              marker={<LineMarker symbol={overlayLineSymbol('cables', theme)} />}
              checked={overlays.cables}
              onChange={(on) => setOverlay('cables', on)}
            />
            <LayerRow
              label="Navngitte kabler"
              sub="TeleGeography · forenklet trasé"
              marker={<LineMarker symbol={overlayLineSymbol('cables-telegeography', theme)} />}
              checked={overlays['cables-telegeography']}
              onChange={(on) => setOverlay('cables-telegeography', on)}
            />
            <LayerRow
              label="Strømkabler"
              sub="NVE · høyspent i sjø, med eier"
              marker={<LineMarker symbol={overlayLineSymbol('power-cables', theme)} />}
              checked={overlays['power-cables']}
              onChange={(on) => setOverlay('power-cables', on)}
            />
            <LayerRow
              label="Rørledninger"
              sub="Sodir · i bruk"
              marker={<LineMarker symbol={overlayLineSymbol('pipelines', theme)} />}
              checked={overlays.pipelines}
              onChange={(on) => setOverlay('pipelines', on)}
            />
            <LayerRow
              label="Gamle rørledninger"
              sub="Sodir og sjøkart · tatt ut av drift eller forlatt"
              marker={<LineMarker symbol={overlayLineSymbol('pipelines-old', theme)} />}
              checked={overlays['pipelines-old']}
              onChange={(on) => setOverlay('pipelines-old', on)}
            />
            <LayerRow
              label="Plattformer og rigger"
              sub="Sodir · flyttbare rigger etter AIS"
              marker={<DotMarker symbol={PETROLEUM_SYMBOL} />}
              checked={overlays.petroleum}
              onChange={(on) => setOverlay('petroleum', on)}
            />
            <LayerRow
              label="Norske havner"
              marker={
                <DotMarker
                  symbol={{
                    color: overlayLineSymbol('ports', theme).color,
                    opacity: 0.5,
                    stroke: '#ffffff',
                    strokeWidth: 1.5,
                    strokeOpacity: 0.5,
                  }}
                />
              }
              checked={overlays.ports}
              onChange={(on) => setOverlay('ports', on)}
            />
            <LayerRow
              label="Nødhavner"
              sub="Kystverket · hvor skip i nød kan tas inn"
              marker={
                <DotMarker
                  symbol={{
                    color: overlayLineSymbol('nodhavner', theme).color,
                    opacity: 0.85,
                    stroke: '#ffffff',
                    strokeWidth: 1.5,
                    strokeOpacity: 0.8,
                  }}
                />
              }
              checked={overlays.nodhavner}
              onChange={(on) => setOverlay('nodhavner', on)}
            />
            <LayerRow
              label="ISPS-havneanlegg"
              sub="Kystverket · havneanlegg for skip i utenriksfart"
              marker={
                <DotMarker
                  symbol={{
                    color: overlayLineSymbol('isps', theme).color,
                    opacity: 0.85,
                    stroke: '#ffffff',
                    strokeWidth: 1.5,
                    strokeOpacity: 0.8,
                  }}
                />
              }
              checked={overlays.isps}
              onChange={(on) => setOverlay('isps', on)}
            />
            <LayerRow
              label="LNG-omlasting"
              sub="Kystverket · skip til skip ved Honningsvåg"
              marker={<AreaMarker color={overlayLineSymbol('lng-transfer', theme).color} />}
              checked={overlays['lng-transfer']}
              onChange={(on) => setOverlay('lng-transfer', on)}
            />
            <LayerRow
              label="Ankringsområder"
              sub="Kystverket · også opplag for skip og rigger"
              marker={<AreaMarker color={overlayLineSymbol('anchorages', theme).color} />}
              checked={overlays.anchorages}
              onChange={(on) => setOverlay('anchorages', on)}
            />
            <LayerRow
              label="Hovedled og biled"
              sub={`Kystverket · farledene langs kysten, fra zoom ${FAIRWAY_MINZOOM}`}
              marker={<LineMarker symbol={overlayLineSymbol('fairways', theme)} />}
              checked={overlays.fairways}
              onChange={(on) => setOverlay('fairways', on)}
            />
            <LayerRow
              label="Trafikkseparasjon"
              sub="Kystverket · felt og ruter for store skip langs kysten"
              marker={<AreaMarker color={overlayLineSymbol('tss', theme).color} />}
              checked={overlays.tss}
              onChange={(on) => setOverlay('tss', on)}
            />
            <LayerRow
              label="Losbordingsfelt"
              sub="Kystverket · der losen går om bord"
              marker={
                <DotMarker
                  symbol={{
                    color: overlayLineSymbol('pilot-boarding', theme).color,
                    opacity: 0.85,
                    stroke: '#ffffff',
                    strokeWidth: 1.5,
                    strokeOpacity: 0.8,
                  }}
                />
              }
              checked={overlays['pilot-boarding']}
              onChange={(on) => setOverlay('pilot-boarding', on)}
            />
            <LayerRow
              label="Russiske havner"
              sub="Med siste satellittbilder"
              marker={<DotMarker color={RUSSIAN_PORT_COLOURS.naval} stroke={RUSSIAN_PORT_STROKE} />}
              count={RUSSIAN_PORTS.length}
              checked={overlays['russian-ports']}
              onChange={(on) => setOverlay('russian-ports', on)}
            />
            {overlays['russian-ports'] && (
              <div className="port-key" aria-label="Fargene på russiske havner">
                {(['naval', 'oil', 'trade'] as const).map((kind) => (
                  <span key={kind}>
                    <DotMarker color={RUSSIAN_PORT_COLOURS[kind]} stroke={RUSSIAN_PORT_STROKE} />
                    {RUSSIAN_PORT_KIND_LABEL[kind]}
                  </span>
                ))}
              </div>
            )}
            <LayerRow
              label="Russiske flyplasser og hærbaser"
              sub="Med siste satellittbilder · baser som bygges ut nær Finland og Norge"
              marker={<DotMarker color={RUSSIAN_PORT_COLOURS.air} stroke={RUSSIAN_PORT_STROKE} />}
              count={RUSSIAN_MILITARY_SITES.length}
              checked={overlays['russian-airfields']}
              onChange={(on) => setOverlay('russian-airfields', on)}
            />
            {overlays['russian-airfields'] && (
              <div className="port-key" aria-label="Fargene på russiske flyplasser og hærbaser">
                {(['air', 'army'] as const).map((kind) => (
                  <span key={kind}>
                    <DotMarker color={RUSSIAN_PORT_COLOURS[kind]} stroke={RUSSIAN_PORT_STROKE} />
                    {RUSSIAN_PORT_KIND_LABEL[kind]}
                  </span>
                ))}
              </div>
            )}
            <div className="panel-kicker">Fra sjøkart · synlige når du zoomer inn</div>
            <LayerRow
              label="Kabler"
              sub="Kartverket · fra zoom 12"
              marker={<LineMarker color="#9ca3af" />}
              checked={overlays['chart-cables']}
              onChange={(on) => setOverlay('chart-cables', on)}
            />
            <LayerRow
              label="Rørledninger"
              sub="Kartverket · fra zoom 8"
              marker={<LineMarker color="#f43f5e" />}
              checked={overlays['chart-pipelines']}
              onChange={(on) => setOverlay('chart-pipelines', on)}
            />
            <LayerRow
              label="Luftspenn og bruer"
              sub="Kartverket · med seilingshøyde"
              marker={<LineMarker color="#cbd5e1" dashed />}
              checked={overlays['chart-spans']}
              onChange={(on) => setOverlay('chart-spans', on)}
            />
        </>
      ),
    },
    {
      id: 'sky',
      label: 'Luft og satellitt',
      icon: MENU_ICONS.sky,
      badge: activeCount([overlays['military-aircraft'], overlays['night-lights'], overlays.satellites, overlays.seismic, overlays.radiation]),
      title: 'Fly, satellitt og målinger',
      content: (
        <>
          <LayerRow
            label="Militærfly"
            sub={
              SNAPSHOT_MODE
                ? 'adsb.lol · fly som sender posisjon, ved siste kopi'
                : 'adsb.lol · fly som sender posisjon, hvert minutt'
            }
            marker={<PlaneMarker />}
            count={overlays['military-aircraft'] && aircraftData ? aircraftData.count : null}
            checked={overlays['military-aircraft']}
            onChange={(on) => setOverlay('military-aircraft', on)}
          />
          <LayerRow
            label="Nattlys fra satellitt"
            sub={`NASA VIIRS · ${dayMonth(nightLightsDay())} · bare Nordatlanteren og Polhavet`}
            marker={<NightLightsMarker />}
            checked={overlays['night-lights']}
            onChange={(on) => setOverlay('night-lights', on)}
          />
          <LayerRow
            label="Bildesatellitter"
            sub={`Sentinel-1, Sentinel-2 og Landsat · neste ${SATELLITE_TRACK_MINUTES} min · klikk i kartet for neste passering · det kan ta noen sekunder før de vises på kartet`}
            marker={<SatelliteMarker color={SAT_FAMILY['sentinel-1'].color} />}
            count={overlays.satellites ? satelliteCount : null}
            checked={overlays.satellites}
            onChange={(on) => setOverlay('satellites', on)}
          />
          <div className="panel-kicker">Målinger</div>
          <LayerRow
            label="Jordskjelv og eksplosjoner"
            sub={`EMSC · siste ${SEISMIC_DAYS} dager, Nordatlanteren og Polhavet`}
            marker={<DotMarker symbol={SEISMIC_SYMBOLS.earthquake} />}
            count={overlays.seismic ? seismicCount : null}
            checked={overlays.seismic}
            onChange={(on) => setOverlay('seismic', on)}
          />
          <LayerRow
            label="Strålingsmålinger"
            sub="STUK · Finland, også nær Kola, hvert 10. minutt"
            marker={<DotMarker symbol={RADIATION_SYMBOLS.normal} />}
            count={overlays.radiation ? radiationCount : null}
            checked={overlays.radiation}
            onChange={(on) => setOverlay('radiation', on)}
          />
        </>
      ),
    },
    {
      id: 'warnings',
      label: 'Varsler og forbud',
      icon: MENU_ICONS.warnings,
      // In force right now when navigation warnings are on; otherwise how many layers are on
      badge:
        navOn && navData
          ? navData.onMap + navData.notices.length
          : activeCount([
              overlays.nsm,
              overlays.skytefelt,
              overlays['exercise-areas'],
              overlays.airports,
              overlays['gps-interference'],
            ]),
      tone: navOn && navData ? 'alert' : undefined,
      title: 'Varsler og forbud',
      content: (
        <>
            <LayerRow
              label="NSM-restriksjoner"
              sub="NSM · forbud mot foto og andre sensorer"
              marker={<AreaMarker color={overlayLineSymbol('nsm', theme).color} />}
              checked={overlays.nsm}
              onChange={(on) => setOverlay('nsm', on)}
            />
            <LayerRow
              label="Militære forbudsområder"
              sub="Forsvarsdepartementet · ingen adgang, ankring, dykking eller fiske"
              marker={<AreaMarker color={overlayLineSymbol('skytefelt', theme).color} />}
              checked={overlays.skytefelt}
              onChange={(on) => setOverlay('skytefelt', on)}
            />
            <LayerRow
              label="Skyte- og øvingsfelt i sjø"
              sub="Forsvarsbygg · hvor Forsvaret kan skyte og øve, forslag fra 2021"
              marker={<AreaMarker color={overlayLineSymbol('exercise-areas', theme).color} dashed />}
              checked={overlays['exercise-areas']}
              onChange={(on) => setOverlay('exercise-areas', on)}
            />
            <LayerRow
              label="Flyplasser og droneforbud"
              sub="Avinor · drone krever tillatelse innen 5 km fra flyplassen"
              marker={<AreaMarker color={overlayLineSymbol('airports', theme).color} />}
              checked={overlays.airports}
              onChange={(on) => setOverlay('airports', on)}
            />
            <LayerRow
              label="Navigasjonsvarsler"
              sub="Kystverket · NAVAREA XIX og kystvarsler i kraft"
              marker={<AreaMarker symbol={NAV_WARNING_SYMBOL} />}
              count={navData ? navData.onMap + navData.notices.length : null}
              checked={overlays.navwarnings || overlays['navwarnings-30d']}
              onChange={(on) =>
                setOverlays((o) => ({ ...o, navwarnings: on, 'navwarnings-30d': false }))
              }
            />
            <LayerRow
              label="GPS-forstyrrelser"
              sub="GPSJam · fly med dårlig GPS, siste hele døgn"
              marker={<AreaMarker color="#c026d3" />}
              checked={overlays['gps-interference']}
              onChange={(on) => setOverlay('gps-interference', on)}
            />
            {(overlays.navwarnings || overlays['navwarnings-30d']) && !!navData?.notices.length && (
              <div className="nav-notices">
                <div className="panel-kicker">Ikke på kartet · {navData.notices.length}</div>
                {navData.notices.map((n) => (
                  <button
                    key={`${n.kind}-${n.eventid}`}
                    type="button"
                    className="nav-notice"
                    onClick={() => openNavWarning(n)}
                  >
                    <span className="nav-notice-title">{n.title}</span>
                    <span className="nav-notice-text">
                      {(n.messageNo || n.message || '').replace(/^NAVAREA XIX \S+\s*/i, '').split('\n').find((l) => l.trim()) ||
                        'Ingen tekst'}
                    </span>
                  </button>
                ))}
              </div>
            )}
        </>
      ),
    },
    {
      id: 'guide',
      label: 'Hjelp',
      icon: MENU_ICONS.guide,
      title: 'Slik bruker du NorthWatch',
      content: <HowToUse />,
    },
  ];

  return (
    <div
      className={`relative w-full h-screen overflow-hidden ${selVessel ? 'has-timeline' : ''} ${
        detailDrawerOpen ? 'detail-open' : ''
      }`}
    >
      <header className="app-chrome" aria-label="NorthWatch status">
        <div className="brand">NorthWatch</div>
        <VesselSearch
          apiBase={apiBase}
          localSearch={SNAPSHOT_MODE ? searchLoaded : undefined}
          onSelect={(hit) =>
            openVesselByMmsi(hit.mmsi, {
              name: hit.vessel_name || hit.name,
              imo: hit.imo,
              shipType: hit.shipType,
              sanctioned: hit.sanctioned,
              shadowfleet: hit.shadowfleet,
              sanctionedMaster: hit.sanctionedMaster,
              spoofing: hit.spoofing,
              military: hit.military,
              research: hit.research,
              lon: hit.lon,
              lat: hit.lat,
              speed: hit.speed,
              course: hit.course,
              heading: hit.heading,
              status: hit.status,
              destination: hit.destination,
              eta: hit.eta,
              timestamp: hit.timestamp,
            })
          }
          onOpenMmsi={(mmsi) => openVesselByMmsi(mmsi)}
        />
        <MapMenu items={menuItems} open={menuOpen} onOpenChange={setMenuOpen} />
        <div className="chrome-meta">
          <span
            className={`status-dot ${apiOk === false ? 'bad' : apiOk ? 'ok' : ''}`}
            title={apiOk === false ? 'API utilgjengelig' : 'API ok'}
          />
          <span className="chrome-status">{statusLabel}</span>
          {freshnessHint && <span className="chrome-hint">{freshnessHint}</span>}
          {aisStatus.trackStatus === 'loading' && (
            <span className="chrome-hint">Laster spor ({trackDays} d)…</span>
          )}
          {aisStatus.trackStatus === 'error' && aisStatus.trackError && (
            <span className="chrome-hint warn">{aisStatus.trackError}</span>
          )}
          {aisStatus.trackStatus === 'none' && (
            <span className="chrome-hint">
              {/* writeSiteSnapshot.ts saves these ships' tracks; one position is not a track yet */}
              {selVessel &&
              (selVessel.sanctioned ||
                selVessel.shadowfleet ||
                selVessel.sanctionedMaster ||
                selVessel.category === 'research' ||
                selVessel.category === 'military' ||
                String(selVessel.mmsi).startsWith('273'))
                ? 'Ingen spor lagret ennå; lagringen starter ved neste oppdatering'
                : 'Spor lagres bare for russiske, militære og listeførte skip'}
            </span>
          )}
          {/* A home-screen app on iPhone has no browser reload, and the snapshot only changes on reload */}
          {SNAPSHOT_MODE && (
            <button
              type="button"
              className="chrome-btn theme-toggle"
              onClick={() => window.location.reload()}
              aria-label="Last inn nyere data"
              title="Last inn nyere data"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
              </svg>
            </button>
          )}
          {canFullscreen && (
            <button
              type="button"
              className="chrome-btn theme-toggle"
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void document.documentElement.requestFullscreen().catch(() => {});
              }}
              aria-label={isFullscreen ? 'Avslutt fullskjerm' : 'Fullskjerm'}
              title={isFullscreen ? 'Avslutt fullskjerm' : 'Fullskjerm'}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path
                  d={
                    isFullscreen
                      ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'
                      : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'
                  }
                />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="chrome-btn theme-toggle"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Bytt til lyst kart' : 'Bytt til mørkt kart'}
            title={theme === 'dark' ? 'Lyst kart' : 'Mørkt kart'}
          >
            {theme === 'dark' ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className="chrome-btn"
            onClick={() => {
              copyShareUrl()
                .then(() => {
                  setShareHint('Lenke kopiert');
                  setTimeout(() => setShareHint(null), 2000);
                })
                .catch(() => setShareHint('Kunne ikke kopiere'));
            }}
          >
            {shareHint || 'Del'}
          </button>
        </div>
      </header>

      <div className="map-stage">
        <MapCanvas
          mapStyle={mapStyleWithKey}
          attribution={attribution}
          maptilerKey={maptilerKey}
          overlays={overlays}
          gfw={gfw}
          shipsVisible={shipsVisible}
          selectedMmsi={selectedMmsi}
          selectedFallback={selectedFallback}
          vesselFilters={vesselFilters}
          trackDays={trackDays}
          watchlistMmsis={watchlistMmsis}
          drawingAoi={drawingAoi}
          draftRing={draftRing}
          alertPolygons={alertRules
            .filter((r) => r.areaId === 'custom' && r.polygon && r.status === 'watching')
            .map((r) => ({ id: r.id, polygon: r.polygon!, label: r.areaLabel }))}
          onDraftChange={setDraftRing}
          onDrawFinish={() => setDrawingAoi(false)}
          onDrawCancel={() => {
            setDrawingAoi(false);
            setDraftRing([]);
          }}
          onVesselSelect={openVessel}
          onGfwEventSelect={openGfwEvent}
          onCableSelect={drawingAoi ? undefined : openCable}
          onPortSelect={drawingAoi ? undefined : openPort}
          onRigSelect={drawingAoi ? undefined : openRig}
          onPipelineSelect={drawingAoi ? undefined : openPipeline}
          onAreaSelect={drawingAoi ? undefined : openArea}
          onHarbourSelect={drawingAoi ? undefined : openHarbour}
          onAirportSelect={drawingAoi ? undefined : openAirport}
          onFairwaySelect={drawingAoi ? undefined : openFairway}
          onPortFacilitySelect={drawingAoi ? undefined : openPortFacility}
          onRussianPortSelect={drawingAoi ? undefined : openRussianPort}
          onNavWarningSelect={drawingAoi ? undefined : openNavWarning}
          onDeselect={closeDetail}
          onVesselStatus={setAisStatus}
          onVesselsChange={setLiveVessels}
          onTrack={setTrack}
          onNavWarningsData={setNavData}
          onMilitaryAircraftData={setAircraftData}
          onSeismicCount={setSeismicCount}
          onRadiationCount={setRadiationCount}
          onSatelliteCount={setSatelliteCount}
          weatherStep={weatherStep}
          onWeatherTime={setWeatherTime}
          weatherAt={weatherAt}
          onWeatherReadout={setWeatherReadout}
          scrub={mapScrub}
          warningPadding={warningPadding}
          theme={theme}
          onViewChange={setMapView}
        />
      </div>

      {selVessel && (!SNAPSHOT_MODE || savedTrackFor === selVessel.mmsi) && (
        <VesselTimeline
          apiBase={apiBase}
          mmsi={selVessel.mmsi}
          name={selVessel.name || `MMSI ${selVessel.mmsi}`}
          days={trackDays}
          onDaysChange={setTrackDays}
          track={track}
          loading={aisStatus.trackStatus === 'loading'}
          onScrub={setScrub}
          onShowDetails={detailDrawerOpen ? undefined : () => setDetailDrawerOpen(true)}
          className={detailDrawerOpen ? 'right-open' : ''}
        />
      )}

      {!SNAPSHOT_MODE && (
        <div
          className={`alerts-slot ${!alertsExpanded ? 'tucked' : ''}`}
        >
          <AlertPanel
            apiBase={apiBase}
            draftMmsi={alertDraft?.mmsi || null}
            draftName={alertDraft?.name || null}
            onDraftConsumed={() => setAlertDraft(null)}
            drawing={drawingAoi}
            onDrawingChange={setDrawingAoi}
            draftRing={draftRing}
            onDraftRingChange={setDraftRing}
            onRulesChange={setAlertRules}
            collapsed={!alertsExpanded}
            onExpand={() => setAlertsExpanded(true)}
            onCollapse={() => setAlertsExpanded(false)}
          />
        </div>
      )}

      <div
        id="detail-drawer"
        className={detailDrawerOpen ? 'open' : ''}
        role="dialog"
        aria-label="Detaljer"
      >
        <div id="detail-card">
          {selection?.kind === 'vessel' && (() => {
            const selectedVessel = selection.vessel;
            return (
              <VesselDossier
                vessel={selectedVessel}
                trackSpoofing={track?.mmsi === selectedVessel.mmsi ? track.spoofing : undefined}
                track={track?.mmsi === selectedVessel.mmsi ? track : null}
                sanctions={sanctionsInfo}
                gfwLastSeen={gfwLastSeen}
                identity={identity}
                note={watchlist.notes[selectedVessel.mmsi] || ''}
                onNoteChange={(text) =>
                  setWatchlist((s) => setVesselNote(s, selectedVessel.mmsi, text))
                }
                watched={watchlistMmsis.has(selectedVessel.mmsi)}
                onWatch={() =>
                  setWatchlist((s) =>
                    watchlistMmsis.has(selectedVessel.mmsi)
                      ? removeWatchEntry(s, selectedVessel.mmsi)
                      : upsertWatchEntry(s, {
                          mmsi: selectedVessel.mmsi,
                          name: selectedVessel.name || `MMSI ${selectedVessel.mmsi}`,
                          imo: selectedVessel.imo,
                        })
                  )
                }
                onAreaAlert={
                  SNAPSHOT_MODE
                    ? undefined
                    : () => {
                        setAlertDraft({
                          mmsi: selectedVessel.mmsi,
                          name: selectedVessel.name || `MMSI ${selectedVessel.mmsi}`,
                        });
                        setAlertsExpanded(true);
                      }
                }
                onExport={async () => {
                  let track: any = null;
                  try {
                    if (SNAPSHOT_MODE) {
                      track = await loadSnapshotTrack(apiBase, selectedVessel.mmsi, trackDays);
                    } else {
                      const r = await fetch(
                        `${apiBase}/api/tracks24h?mmsi=${encodeURIComponent(selectedVessel.mmsi)}&days=${trackDays}&interval=15`
                      );
                      track = await r.json();
                    }
                  } catch {
                    /* ignore */
                  }
                  exportVesselPack({
                    vessel: selectedVessel as any,
                    track,
                    sanctions: sanctionsInfo,
                    note: watchlist.notes[selectedVessel.mmsi] || null,
                  });
                }}
              />
            );
          })()}
          {selection?.kind === 'gfw' && (() => {
            const ev = selection.event;
            const headerBg = GFW_HEADER_COLORS[ev.subtype] || '#334155';
            // A satellite detection is one moment and, unless GFW names the AIS match, no known ship
            const detection = ev.subtype === 'sar' || ev.subtype === 'sar_matched' || ev.subtype === 'viirs';
            const knownShip = !detection || Boolean(ev.vessels || ev.mmsi);
            return (
              <>
                <div className="head" data-kicker="Fishing Watch-hendelse" style={{ ['--kind' as string]: headerBg } as React.CSSProperties}>
                  {ev.title}
                  <div className="country" style={{ marginTop: 6, opacity: 0.95 }}>
                    Global Fishing Watch
                  </div>
                  {ev.russian && (
                    <div className="country" style={{ marginTop: 6 }}>
                      Russisk fartøy
                    </div>
                  )}
                  {ev.sanctioned && (
                    <div className="country" style={{ marginTop: 6 }}>
                      <img
                        src={`${BASE_PATH}/markers/Circles/Sanksjon.svg`}
                        alt=""
                        style={{ width: 16, height: 12 }}
                      />
                      Sanksjonert fartøy
                    </div>
                  )}
                  {ev.shadowfleet && (
                    <div className="country" style={{ marginTop: 6 }}>
                      <img
                        src={`${BASE_PATH}/markers/Circles/shadowtriangle.svg`}
                        alt=""
                        style={{ width: 16, height: 12 }}
                      />
                      Russisk skyggeflåte
                    </div>
                  )}
                </div>
                <div className="body">
                  {knownShip && (
                    <>
                      <div className="row">
                        <span className="k">Fartøy:</span>
                        <span className="v">{ev.vessels || 'Ukjent'}</span>
                      </div>
                      <div className="row">
                        <span className="k">Flagg:</span>
                        <span className="v">{ev.flag || 'Ukjent'}</span>
                      </div>
                      <div className="row">
                        <span className="k">MMSI:</span>
                        <span className="v">{ev.mmsi || 'Ukjent'}</span>
                      </div>
                    </>
                  )}
                  {ev.partnerMmsi && (
                    <div className="row">
                      <span className="k">MMSI, motpart:</span>
                      <span className="v">{ev.partnerMmsi}</span>
                    </div>
                  )}
                  {detection ? (
                    <div className="row">
                      <span className="k">Observert:</span>
                      <span className="v">{formatWhen(ev.time)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="row">
                        <span className="k">Start:</span>
                        <span className="v">{formatWhen(ev.time)}</span>
                      </div>
                      <div className="row">
                        <span className="k">Slutt:</span>
                        <span className="v">{formatWhen(ev.end)}</span>
                      </div>
                      <div className="row">
                        <span className="k">Varighet:</span>
                        <span className="v">{ev.duration || 'Ukjent'}</span>
                      </div>
                    </>
                  )}
                  {(ev.subtype === 'sar' ||
                    ev.subtype === 'sar_matched' ||
                    ev.matched != null) && (
                    <div className="row">
                      <span className="k">AIS-treff:</span>
                      <span className="v">
                        {ev.matched === true
                          ? 'Ja'
                          : ev.matched === false || ev.subtype === 'sar'
                            ? 'Nei (mulig mørkt fartøy)'
                            : 'Ukjent'}
                      </span>
                    </div>
                  )}
                  {(ev.subtype === 'ais_off' || ev.intentionalDisabling === true) && (
                    <>
                      {/* GFW's API only returns gaps that pass its disabling filter, so every one is flagged */}
                      <div className="row">
                        <span className="k">Vurdering:</span>
                        <span className="v">Mulig bevisst avslått AIS (Global Fishing Watch)</span>
                      </div>
                      <div className="row muted" style={{ display: 'block', lineHeight: 1.45 }}>
                        Gjelder bare brudd på minst 12 timer som begynner minst 50 nm fra land, i områder
                        med god satellittdekning. Brudd nærmere kysten er ikke med.
                      </div>
                    </>
                  )}
                  {ev.subtype === 'sar_matched' && !knownShip && (
                    <div className="row muted" style={{ display: 'block', lineHeight: 1.45 }}>
                      Radarsatellitten så et fartøy her som også sendte AIS. Global Fishing Watch
                      oppgir for tiden ikke hvilket fartøy det var.
                    </div>
                  )}
                  {ev.subtype === 'sar' && (
                    <div className="row muted" style={{ display: 'block', lineHeight: 1.45 }}>
                      Ingen AIS-signal passet med det radarsatellitten så. Det kan være et fartøy som
                      ikke sender AIS, et lite fartøy uten AIS-plikt eller en feilaktig deteksjon.
                    </div>
                  )}
                  {ev.note && ev.subtype !== 'sar' && ev.subtype !== 'sar_matched' && (
                    <div className="row muted">{ev.note}</div>
                  )}
                  {!SNAPSHOT_MODE && (
                    <DarkLeads
                      apiBase={apiBase}
                      event={ev}
                      onOpenVessel={(mmsi, name) => openVesselByMmsi(mmsi, { name })}
                    />
                  )}
                  <div className="row">
                    <span className="k">Posisjon:</span>
                    <span className="v">
                      {Math.abs(ev.lat).toFixed(4)}°{ev.lat >= 0 ? 'N' : 'S'},{' '}
                      {Math.abs(ev.lon).toFixed(4)}°{ev.lon >= 0 ? 'Ø' : 'V'}
                    </span>
                  </div>
                  {ev.mmsi && (
                    <div className="row detail-actions">
                      <button
                        type="button"
                        className="detail-action"
                        onClick={() =>
                          openVesselByMmsi(ev.mmsi!, {
                            name: ev.vessels,
                            russian: ev.russian,
                            sanctioned: ev.sanctioned,
                            shadowfleet: ev.shadowfleet,
                            lon: ev.lon,
                            lat: ev.lat,
                          })
                        }
                      >
                        Åpne fartøyet
                      </button>
                      <button
                        type="button"
                        className="detail-action"
                        onClick={() => {
                          setWatchlist((s) =>
                            upsertWatchEntry(s, {
                              mmsi: ev.mmsi!,
                              name: ev.vessels || `MMSI ${ev.mmsi}`,
                            })
                          );
                        }}
                      >
                        Legg til i overvåkingslisten
                      </button>
                      {!SNAPSHOT_MODE && (
                        <button
                          type="button"
                          className="detail-action"
                          onClick={() => {
                            setAlertDraft({
                              mmsi: ev.mmsi!,
                              name: ev.vessels || `MMSI ${ev.mmsi}`,
                            });
                            setAlertsExpanded(true);
                          }}
                        >
                          Lag områdevarsel
                        </button>
                      )}
                    </div>
                  )}
                  {ev.partnerMmsi && (
                    <div className="row detail-actions">
                      <button
                        type="button"
                        className="detail-action"
                        onClick={() =>
                          openVesselByMmsi(ev.partnerMmsi!, {
                            name: `Motpart ${ev.partnerMmsi}`,
                          })
                        }
                      >
                        Åpne motparten
                      </button>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
          {selection?.kind === 'cable' && (() => {
            const c = selection.cable;
            return (
              <>
                <div
                  className="head"
                  data-kicker={c.kind === 'landing' ? 'Kabelilandføring' : c.kind === 'power' ? 'Strømkabel' : 'Sjøkabel'}
                  style={
                    {
                      ['--kind' as string]:
                        c.color || (c.kind === 'nkom' ? '#0891b2' : c.kind === 'power' ? '#84cc16' : '#db2777'),
                    } as React.CSSProperties
                  }
                >
                  {c.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    {c.kind === 'landing' ? 'Ilandføringspunkt' : c.kind === 'power' ? 'Høyspent sjøkabel' : 'Sjøkabel'}
                  </div>
                </div>
                <div className="body">
                  <div className="row">
                    <span className="k">Kilde:</span>
                    <span className="v">{c.source}</span>
                  </div>
                  <div className="row">
                    <span className="k">ID:</span>
                    <span className="v">{c.id}</span>
                  </div>
                  {c.kabeltype && (
                    <div className="row">
                      <span className="k">Type:</span>
                      <span className="v">{c.kabeltype}</span>
                    </div>
                  )}
                  {c.kind === 'power' &&
                    ([
                      ['Eier:', c.owner],
                      ['Nettnivå:', c.netLevel],
                      ['Spenning:', c.voltageKv != null ? `${c.voltageKv} kV` : null],
                      ['I drift siden:', c.year != null ? String(c.year) : null],
                    ] as [string, string | null | undefined][])
                      .filter(([, v]) => v)
                      .map(([k, v]) => (
                        <div className="row" key={k}>
                          <span className="k">{k}</span>
                          <span className="v">{v}</span>
                        </div>
                      ))}
                  {c.rfs_year != null && (
                    <div className="row">
                      <span className="k">I drift fra:</span>
                      <span className="v">{c.rfs_year}</span>
                    </div>
                  )}
                  {c.is_planned && (
                    <div className="row">
                      <span className="k">Status:</span>
                      <span className="v">Planlagt</span>
                    </div>
                  )}
                  {c.kind === 'telegeography' && (
                    <>
                      <p className="panel-note">
                        Traseen er forenklet og viser ikke nøyaktig hvor kabelen ligger; den kan være
                        flere kilometer unna. I norske farvann viser Sjøkabler (Nkom) traseene mer
                        nøyaktig.
                      </p>
                      <div className="row muted">
                        © TeleGeography Submarine Cable Map (CC BY-NC-SA)
                      </div>
                    </>
                  )}
                </div>
              </>
            );
          })()}
          {selection?.kind === 'port' && (() => {
            const p = selection.port;
            const rows: [string, string | null][] = [
              ['Havn', p.harbour],
              ['Anleggs-ID', p.id],
              ['Eier', p.ownerType],
              ['Status', p.status],
              ['Funksjoner', p.functions],
              ['Cruise', p.hasCruise],
              ['Sikker lasting', p.safeLoading],
              ['Godkjent til', p.approvalValidTo],
              ['Kommune', p.council],
              ['Fylke', p.county],
            ];
            return (
              <>
                <div className="head" data-kicker="Havn" style={{ ['--kind' as string]: '#94a3b8' } as React.CSSProperties}>
                  {p.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    Havneanlegg
                    {p.harbour ? ` · ${p.harbour}` : ''}
                  </div>
                </div>
                <div className="body">
                  {rows
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div className="row" key={k}>
                        <span className="k">{k}:</span>
                        <span className="v">{v}</span>
                      </div>
                    ))}
                  <div className="row muted">
                    Kilde: Kystverket, havneanlegg (GeoNorge)
                  </div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'ruport' && <RussianPortCard port={selection.port} />}
          {selection?.kind === 'rig' && (() => {
            const r = selection.rig;
            const rows: [string, string | null][] = [
              ['Type', r.kind],
              ['Fase', r.phase],
              ['Fast / flyttbar', r.fixedOrMoveable],
              ['Operatør', r.operator],
              ['Felt / tilhører', r.belongsTo],
              ['Funksjoner', r.functions],
              ['SUT-status', r.status],
              [
                'Havdybde',
                // Sodir reports 0 m for moveable units
                r.waterDepthM ? `${r.waterDepthM} m` : null,
              ],
              ['ID', r.id],
              ['Oppdatert', r.updated ? formatWhen(r.updated) : null],
              ['AIS-posisjon', r.aisTimestamp ? formatWhen(r.aisTimestamp) : null],
              ['AIS-navn / MMSI', r.mmsi ? `${r.aisName || '–'} · ${r.mmsi}` : null],
            ];
            return (
              <>
                <div className="head" data-kicker={r.mmsi ? 'Flyttbar rigg' : 'Innretning'} style={{ ['--kind' as string]: '#f97316' } as React.CSSProperties}>
                  {r.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    {r.mmsi ? 'Flyttbar rigg (AIS-posisjon)' : 'Olje- og gassinnretning'}
                    {r.phase ? ` · ${r.phase}` : ''}
                  </div>
                </div>
                <div className="body">
                  {rows
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div className="row" key={k}>
                        <span className="k">{k}:</span>
                        <span className="v">{v}</span>
                      </div>
                    ))}
                  {r.factPageUrl && (
                    <div className="row">
                      <a
                        href={r.factPageUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#fdba74', fontSize: 12 }}
                      >
                        Sodirs faktaside ↗
                      </a>
                    </div>
                  )}
                  {r.mmsi && (
                    <div className="row detail-actions">
                      <button
                        type="button"
                        className="detail-action"
                        onClick={() => openVesselByMmsi(r.mmsi!, { name: r.aisName || r.name })}
                      >
                        Åpne som fartøy
                      </button>
                    </div>
                  )}
                  <div className="row muted">
                    {r.mmsi
                      ? 'Kilde: Sodir FactMaps; posisjon fra AIS'
                      : 'Kilde: Sodir FactMaps'}
                  </div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'pipeline' && (() => {
            const p = selection.pipeline;
            const rows: [string, string | null][] = [
              ['Status', p.inUse ? 'I bruk' : 'Ikke i bruk'],
              ['Medium', pipelineWord(p.medium)],
              ['Fase', pipelineWord(p.phase)],
              ['Karttype', p.source === 'geonorge' ? p.chartType : null],
              ['Operatør', p.operator],
              ['Tilhører', p.belongsTo],
              ['Fra', p.fromFacility],
              ['Til', p.toFacility],
              [
                'Dimensjon',
                p.dimensionInch != null ? `${p.dimensionInch}"` : null,
              ],
              [
                'Største havdybde',
                p.waterDepthM != null ? `${p.waterDepthM} m` : null,
              ],
              ['ID', p.id],
              ['Oppdatert', p.updated ? formatWhen(p.updated) : null],
            ];
            const headBg = p.inUse ? '#ea580c' : '#64748b';
            return (
              <>
                <div className="head" data-kicker="Rørledning" style={{ ['--kind' as string]: headBg } as React.CSSProperties}>
                  {p.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    {p.inUse
                      ? 'Petroleumsrørledning'
                      : p.source === 'sodir'
                        ? 'Petroleumsrørledning · ikke i bruk'
                        : 'Rørledning fra sjøkart · ikke i bruk'}
                    {p.medium ? ` · ${pipelineWord(p.medium)}` : ''}
                  </div>
                </div>
                <div className="body">
                  {rows
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div className="row" key={k}>
                        <span className="k">{k}:</span>
                        <span className="v">{v}</span>
                      </div>
                    ))}
                  {p.factPageUrl && (
                    <div className="row">
                      <a
                        href={p.factPageUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#fdba74', fontSize: 12 }}
                      >
                        Sodirs faktaside ↗
                      </a>
                    </div>
                  )}
                  <div className="row muted">
                    {p.source === 'sodir'
                      ? 'Kilde: Sodir FactMaps'
                      : 'Kilde: GeoNorge (sjøkart, ikke i bruk)'}
                  </div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'harbour' && (() => {
            const h = selection.harbour;
            const category =
              h.category === 1
                ? 'Kategori 1 · for de største skipene, som tankskip og store bulkskip'
                : h.category === 2
                  ? 'Kategori 2 · for vanlig trafikk i området, opptil 200 m'
                  : h.category === 3
                    ? 'Kategori 3 · for skip opptil 120 m'
                    : null;
            return (
              <>
                <div
                  className="head"
                  data-kicker="Nødhavn"
                  style={{ ['--kind' as string]: overlayLineSymbol('nodhavner', theme).color } as React.CSSProperties}
                >
                  {h.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    {[h.municipality, h.county].filter(Boolean).join(', ') || 'Kystverket'}
                  </div>
                </div>
                <div className="body">
                  <p className="panel-note" style={{ marginTop: 0 }}>
                    Et sted Kystverket har vurdert på forhånd for å ta inn et skip i nød, slik at
                    akutt forurensning unngås eller begrenses.
                  </p>
                  {category && (
                    <div className="row">
                      <span className="k">Egnet for:</span>
                      <span className="v">{category}</span>
                    </div>
                  )}
                  {h.iua && (
                    <div className="row">
                      <span className="k">IUA:</span>
                      <span className="v">{h.iua}</span>
                    </div>
                  )}
                  {h.charts && (
                    <div className="row">
                      <span className="k">Sjøkart:</span>
                      <span className="v">{h.charts}</span>
                    </div>
                  )}
                  {h.factSheetUrl && (
                    <div className="row">
                      <a className="panel-link" href={h.factSheetUrl} target="_blank" rel="noreferrer">
                        Kystverkets faktaark (PDF) ↗
                      </a>
                    </div>
                  )}
                  <div className="row muted">Kilde: Kystverket via Geonorge</div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'area' && (() => {
            const a = selection.area;
            if (a.kind === 'exercise') {
              return (
                <>
                  <div
                    className="head"
                    data-kicker="Skyte- og øvingsfelt"
                    style={{ ['--kind' as string]: overlayLineSymbol('exercise-areas', theme).color } as React.CSSProperties}
                  >
                    {a.name || 'Skyte- og øvingsfelt'}
                    <div className="country" style={{ marginTop: 6 }}>
                      Forsvaret
                    </div>
                  </div>
                  <div className="body">
                    <p className="panel-note" style={{ marginTop: 0 }}>
                      Et område der Forsvaret kan skyte og øve, i luften, på sjøen og under vann. Det er
                      ikke stengt hele tiden; skyting og øvelser varsles som navigasjonsvarsel.
                    </p>
                    <p className="panel-note">
                      Grensene er fra Forsvarets forslag til ny forskrift om skyte- og øvingsfelt i sjø
                      (høring 13. september 2021), og kan avvike fra det som gjelder.
                    </p>
                    <p className="panel-note">
                      Innenfor én nautisk mil fra grunnlinjen bestemmer kommunen arealbruken. Der ber
                      Forsvarsbygg kommunene legge feltet inn som hensynssone i arealplanen (plan- og
                      bygningsloven § 11-8 a), så det ikke bygges faste anlegg. Lenger ute skal feltene
                      sikres med en forskrift etter sikkerhetsloven.
                    </p>
                    <div className="row muted">Kilde: Forsvarsbygg via Geonorge</div>
                  </div>
                </>
              );
            }
            if (a.kind === 'tss' || a.kind === 'tss-route') {
              const title =
                a.kind === 'tss-route'
                  ? // "… mellom trafikkseparasjonssystemene Utenfor Vardø og Utenfor Slettnes" → "Vardø – Slettnes"
                    (a.name?.match(/mellom (?:trafikkseparasjonssystemene|TSS) (?:utenfor )?(.+?) og (?:TSS )?(?:utenfor )?(.+)$/i) || [])
                      .slice(1, 3)
                      .join(' – ') || 'Anbefalt seilingsrute'
                  : a.part === 'separation'
                    ? 'Separasjonssone'
                    : a.part === 'caution'
                      ? 'Aktsomhetsområde'
                      : 'Seilingsled';
              return (
                <>
                  <div
                    className="head"
                    data-kicker={a.kind === 'tss-route' ? 'Anbefalt seilingsrute' : 'Trafikkseparasjon'}
                    style={{ ['--kind' as string]: overlayLineSymbol('tss', theme).color } as React.CSSProperties}
                  >
                    {title}
                    {a.system && (
                      <div className="country" style={{ marginTop: 6 }}>
                        {a.system}
                      </div>
                    )}
                  </div>
                  <div className="body">
                    <p className="panel-note" style={{ marginTop: 0 }}>
                      {a.kind === 'tss-route'
                        ? 'En anbefalt rute mellom to trafikkseparasjonssystemer, lagt så langt ut fra land at et skip med motorstans rekker å få hjelp før det driver i land.'
                        : a.part === 'separation'
                          ? 'Sonen mellom to felt med trafikk i hver sin retning. Skip skal som hovedregel ikke gå inn i den.'
                          : a.part === 'caution'
                            ? 'Et område der trafikk fra flere retninger møtes, og skipene skal vise særlig aktsomhet.'
                            : 'Et felt i et trafikkseparasjonssystem. Trafikken i feltet går i én retning; motgående trafikk har sitt eget felt på andre siden av separasjonssonen.'}
                    </p>
                    <p className="panel-note">
                      {/Vardø og Røst/i.test(a.system || '')
                        ? 'Langs kysten fra Vardø til Røst skal alle tankskip, og andre lasteskip på 5 000 bruttotonn eller mer, i internasjonal fart følge systemene og de anbefalte rutene.'
                        : 'Sjøtrafikkforskriften bestemmer hvilke skip som skal bruke systemet.'}{' '}
                      Et skip som skulle fulgt dem, men går utenfor, kan være verdt å se nærmere på.
                    </p>
                    {a.regulation && (
                      <div className="row">
                        <span className="k">Forskrift:</span>
                        <span className="v">{a.regulation.replace(/Vedlegg/, 'vedlegg')}</span>
                      </div>
                    )}
                    <div className="row muted">Kilde: Kystverket</div>
                  </div>
                </>
              );
            }
            if (a.kind === 'lng') {
              const zone = a.radius != null;
              return (
                <>
                  <div
                    className="head"
                    data-kicker="LNG-omlasting"
                    style={{ ['--kind' as string]: overlayLineSymbol('lng-transfer', theme).color } as React.CSSProperties}
                  >
                    {zone ? `Sikkerhetssone ${a.radius} m` : a.name || 'Omlastingsplass'}
                    <div className="country" style={{ marginTop: 6 }}>
                      {zone && a.name ? `Rundt ${a.name}, ved Honningsvåg` : 'Ved Honningsvåg'}
                    </div>
                  </div>
                  <div className="body">
                    <p className="panel-note" style={{ marginTop: 0 }}>
                      {zone
                        ? `En av de to sikkerhetssonene, på 540 og 840 meter, rundt plassen der LNG lastes om.`
                        : 'En av plassene Kystverket har godkjent for omlasting av flytende naturgass (LNG) fra skip til skip.'}{' '}
                      Plassene ved Honningsvåg har vært brukt til å laste om LNG fra Jamal i Russland. Et
                      LNG-skip som ligger her, kan være i ferd med å laste om.
                    </p>
                    <div className="row muted">Kilde: Kystverket</div>
                  </div>
                </>
              );
            }
            if (a.kind === 'pilot') {
              return (
                <>
                  <div
                    className="head"
                    data-kicker="Losbordingsfelt"
                    style={{ ['--kind' as string]: overlayLineSymbol('pilot-boarding', theme).color } as React.CSSProperties}
                  >
                    {a.name || 'Losbordingsfelt'}
                    {a.municipality && (
                      <div className="country" style={{ marginTop: 6 }}>
                        {a.municipality}
                      </div>
                    )}
                  </div>
                  <div className="body">
                    <p className="panel-note" style={{ marginTop: 0 }}>
                      Her går losen om bord. Et skip som ligger stille eller går sakte her, venter ofte på los.
                    </p>
                    {a.note && (
                      <div className="row">
                        <span className="k">Begrensning:</span>
                        <span className="v">{a.note}</span>
                      </div>
                    )}
                    {a.detail && <p className="panel-note">{a.detail}</p>}
                    <div className="row muted">Kilde: Kystverket</div>
                  </div>
                </>
              );
            }
            if (a.kind === 'anchorage' || a.kind === 'layup' || a.kind === 'rig') {
              const kicker =
                a.kind === 'anchorage' ? 'Ankringsområde' : a.kind === 'layup' ? 'Opplagsområde' : 'Riggområde';
              // Kystverket's own description of each class, 1 being the most used
              const about =
                a.kind === 'anchorage'
                  ? [
                      'Mye brukt ved anløp til nasjonalt viktige havner og store industri- og cruisehavner.',
                      'Jevnlig brukt ved anløp til regionale havner og andre viktige trafikk-, industri- og fiskerihavner.',
                      'Strategisk viktig langs hoved- og bileden, og ved anløp til lokale havner.',
                    ]
                  : a.kind === 'layup'
                    ? [
                        'Mye brukt til opplag når det trengs, og gjerne godt tilrettelagt for det.',
                        'Brukt til opplag flere ganger, og i hvert fall delvis tilrettelagt for det.',
                        'Bare brukt til opplag noen få ganger.',
                      ]
                    : [
                        'Mye brukt, og gjerne godt tilrettelagt med landstrøm, vann og pullerter.',
                        'En del brukt, og kan være tilrettelagt med landstrøm, vann og pullerter.',
                        'Lite brukt.',
                      ];
              return (
                <>
                  <div
                    className="head"
                    data-kicker={kicker}
                    style={{ ['--kind' as string]: overlayLineSymbol('anchorages', theme).color } as React.CSSProperties}
                  >
                    {a.name || kicker}
                    <div className="country" style={{ marginTop: 6 }}>
                      Kystverket
                    </div>
                  </div>
                  <div className="body">
                    <p className="panel-note" style={{ marginTop: 0 }}>
                      {a.kind === 'anchorage'
                        ? 'Et område der skip kan ankre, for eksempel mens de venter på kai, los eller bedre vær.'
                        : a.kind === 'layup'
                          ? 'Et område der skip kan ligge i opplag over lengre tid.'
                          : 'Et område der borerigger og andre flyttbare innretninger kan ankre eller ligge i opplag over lengre tid.'}
                    </p>
                    {a.level != null && about[a.level - 1] && (
                      <p className="panel-note">
                        Kystverkets klasse {a.level} av 3: {about[a.level - 1]}
                      </p>
                    )}
                    <div className="row muted">Kilde: Kystverket via Geonorge</div>
                  </div>
                </>
              );
            }
            if (a.kind === 'dumping') {
              const what =
                a.dumped === 'ammunisjon'
                  ? 'ammunisjon'
                  : a.dumped === 'båtvrak'
                    ? 'båtvrak'
                    : a.dumped === 'muddermasser'
                      ? 'mudret masse'
                      : null;
              const title = what ? `Dumpefelt for ${what}` : 'Dumpefelt';
              // The chart's note, unless it only repeats the title
              const note = a.info && a.info.toLowerCase() !== title.toLowerCase() ? a.info : null;
              return (
                <>
                  <div
                    className="head"
                    data-kicker="Dumpefelt"
                    style={{ ['--kind' as string]: overlayLineSymbol('dumping-grounds', theme).color } as React.CSSProperties}
                  >
                    {title}
                    <div className="country" style={{ marginTop: 6 }}>
                      Ikke i bruk
                    </div>
                  </div>
                  <div className="body">
                    {note && <p className="panel-note" style={{ marginTop: 0 }}>{note}</p>}
                    <p className="panel-note" style={note ? undefined : { marginTop: 0 }}>
                      Her ble det tidligere dumpet masse eller avfall som kan være skadelig, og som det må
                      tas hensyn til ved bruk og ferdsel i området. All dumping i sjø er nå forbudt.
                    </p>
                    <div className="row muted">Kilde: Kartverket (sjøkart) via Geonorge</div>
                  </div>
                </>
              );
            }
            const nsm = a.kind === 'nsm';
            return (
              <>
                <div
                  className="head"
                  data-kicker={nsm ? 'NSM-restriksjon' : 'Militært forbudsområde'}
                  style={{ ['--kind' as string]: nsm ? '#ef4444' : '#eab308' } as React.CSSProperties}
                >
                  {a.name || (nsm ? 'Område med restriksjoner' : 'Forbudsområde')}
                  <div className="country" style={{ marginTop: 6 }}>
                    {nsm ? 'Nasjonal sikkerhetsmyndighet' : 'Forsvarsdepartementet'}
                  </div>
                </div>
                <div className="body">
                  {a.restriction && (
                    <div className="row">
                      <span className="k">Forbudt:</span>
                      <span className="v">{a.restriction}</span>
                    </div>
                  )}
                  {a.ref && (
                    <div className="row">
                      <span className="k">Ref.nr.:</span>
                      <span className="v">{a.ref}</span>
                    </div>
                  )}
                  {a.regulationUrl && (
                    <div className="row">
                      <a className="panel-link" href={a.regulationUrl} target="_blank" rel="noreferrer">
                        Forskriften på Lovdata ↗
                      </a>
                    </div>
                  )}
                  <div className="row muted">
                    {nsm ? 'Kilde: NSM' : 'Kilde: Geonorge (militære forbudsområder, Sjøforsvaret)'}
                  </div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'airport' && (() => {
            const a = selection.airport;
            const codes = [a.icao, a.iata].filter(Boolean).join(' · ');
            const airspace =
              a.airspace === 'CTR'
                ? 'Kontrollsone (CTR)'
                : a.airspace === 'TIZ'
                  ? 'Trafikkinformasjonssone (TIZ)'
                  : null;
            return (
              <>
                <div
                  className="head"
                  data-kicker="Flyplass"
                  style={{ ['--kind' as string]: overlayLineSymbol('airports', theme).color } as React.CSSProperties}
                >
                  {a.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    {[codes, a.town].filter(Boolean).join(' · ') || 'Norge'}
                  </div>
                </div>
                <div className="body">
                  {a.droneZone && (
                    <p className="panel-note" style={{ marginTop: 0 }}>
                      Innenfor 5 km fra flyplassen må du ha tillatelse fra lufttrafikktjenesten (tårnet)
                      før du flyr drone.
                    </p>
                  )}
                  {a.airForce && (
                    <div className="row">
                      <span className="k">Militært:</span>
                      <span className="v">{a.airForce}</span>
                    </div>
                  )}
                  {airspace && (
                    <div className="row">
                      <span className="k">Luftrom:</span>
                      <span className="v">{airspace}</span>
                    </div>
                  )}
                  {a.ninox && (
                    <div className="row">
                      <span className="k">Drone:</span>
                      <span className="v">Søk om tillatelse i appen NINOX Drone</span>
                    </div>
                  )}
                  {a.note && (
                    <div className="row">
                      <span className="k">Ved flystasjonen:</span>
                      <span className="v" style={{ whiteSpace: 'pre-line' }}>
                        {a.note}
                      </span>
                    </div>
                  )}
                  {a.droneZone && (
                    <div className="row">
                      <a
                        className="panel-link"
                        href="https://www.avinor.no/praktisk-info/drone/dronekart/"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Avinors dronekart ↗
                      </a>
                    </div>
                  )}
                  <div className="row muted">
                    {a.droneZone ? 'Kilde: Avinor (droneforbud) og OurAirports' : 'Kilde: OurAirports'}
                  </div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'fairway' && (() => {
            const f = selection.fairway;
            const kicker = f.kind === 'hovedled' ? 'Hovedled' : 'Biled';
            return (
              <>
                <div
                  className="head"
                  data-kicker={kicker}
                  style={{ ['--kind' as string]: overlayLineSymbol('fairways', theme).color } as React.CSSProperties}
                >
                  {f.name || kicker}
                  <div className="country" style={{ marginTop: 6 }}>
                    {f.number != null ? `Farled nr. ${f.number} · Kystverket` : 'Kystverket'}
                  </div>
                </div>
                <div className="body">
                  <p className="panel-note" style={{ marginTop: 0 }}>
                    {f.kind === 'hovedled'
                      ? 'Hovedleden er stamnettet for skipstrafikken langs kysten, og går inn til de største havnene.'
                      : 'En biled knytter mindre havner og steder langs kysten til hovedleden.'}{' '}
                    Begge er fastsatt i farledsforskriften. Streken viser hvor leden går; selve
                    farledsarealet er bredere.
                  </p>
                  <div className="row muted">Kilde: Kystverket</div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'portfacility' && (() => {
            const p = selection.facility;
            const place = [p.port, p.municipality && p.municipality !== p.port ? p.municipality : null]
              .filter(Boolean)
              .join(', ');
            const functions = p.functions ? p.functions.charAt(0).toUpperCase() + p.functions.slice(1) : null;
            return (
              <>
                <div
                  className="head"
                  data-kicker="ISPS-havneanlegg"
                  style={{ ['--kind' as string]: overlayLineSymbol('isps', theme).color } as React.CSSProperties}
                >
                  {p.name}
                  <div className="country" style={{ marginTop: 6 }}>
                    {place || p.county || 'Kystverket'}
                  </div>
                </div>
                <div className="body">
                  <p className="panel-note" style={{ marginTop: 0 }}>
                    Et havneanlegg som tar imot skip i utenriksfart, og derfor må følge ISPS-koden for
                    sikring mot terror og andre ytre trusler. Kystverket fører tilsyn.
                  </p>
                  {p.port && (
                    <div className="row">
                      <span className="k">Havn:</span>
                      <span className="v">{p.port}</span>
                    </div>
                  )}
                  {functions && (
                    <div className="row">
                      <span className="k">Brukes til:</span>
                      <span className="v">{functions}</span>
                    </div>
                  )}
                  {p.owner && (
                    <div className="row">
                      <span className="k">Eier:</span>
                      <span className="v">{p.owner === 'offentlig' ? 'Offentlig' : 'Privat'}</span>
                    </div>
                  )}
                  {p.status && p.status !== 'Godkjent' && (
                    <div className="row">
                      <span className="k">Status:</span>
                      <span className="v">{p.status}</span>
                    </div>
                  )}
                  {p.id && (
                    <div className="row">
                      <span className="k">IMO-anleggsnr.:</span>
                      <span className="v">{p.id}</span>
                    </div>
                  )}
                  <div className="row muted">Kilde: Kystverket</div>
                </div>
              </>
            );
          })()}
          {selection?.kind === 'navwarning' && (() => {
            const w = selection.warning;
            return (
              <>
                <div className="head" data-kicker="Navigasjonsvarsel" style={{ ['--kind' as string]: '#ef4444' } as React.CSSProperties}>
                  {w.title}
                  <div className="country" style={{ marginTop: 6 }}>
                    {w.kind === 'coastal' ? 'Kystvarsel' : 'NAVAREA XIX'}
                    {w.status ? ` · ${w.status}` : ''}
                  </div>
                </div>
                <div className="body">
                  {w.warningnumber && (
                    <div className="row">
                      <span className="k">Nummer:</span>
                      <span className="v">{w.warningnumber}</span>
                    </div>
                  )}
                  {w.location && (
                    <div className="row">
                      <span className="k">Område:</span>
                      <span className="v">{w.location}</span>
                    </div>
                  )}
                  {w.chart && (
                    <div className="row">
                      <span className="k">Kart:</span>
                      <span className="v">{w.chart}</span>
                    </div>
                  )}
                  <div className="row">
                    {/* NAVAREA DTGs are broadcast slots (06:30 / 18:30 UTC) and can lie ahead */}
                    <span className="k">DTG:</span>
                    <span className="v">{formatUtc(w.issued)}</span>
                  </div>
                  {w.updated_at && (
                    <div className="row">
                      <span className="k">Oppdatert:</span>
                      <span className="v">{formatUtc(w.updated_at)}</span>
                    </div>
                  )}
                  {w.eventid != null && (
                    <div className="row">
                      <span className="k">Hendelses-ID:</span>
                      <span className="v">{String(w.eventid)}</span>
                    </div>
                  )}
                  {(w.messageNo || w.message) && (
                    <div className="row" style={{ display: 'block' }}>
                      <div className="k" style={{ marginBottom: 6 }}>
                        Melding:
                      </div>
                      <div className="v" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                        {w.messageNo || w.message}
                      </div>
                    </div>
                  )}
                  {w.messageNo && w.message && w.messageNo !== w.message && (
                    <div className="row" style={{ display: 'block' }}>
                      <div className="k" style={{ marginBottom: 6 }}>
                        Engelsk:
                      </div>
                      <div className="v" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                        {w.message}
                      </div>
                    </div>
                  )}
                  <div className="row muted">
                    {w.onMap === false
                      ? w.areaWide
                        ? 'Gjelder hele NAVAREA XIX og er ikke tegnet på kartet.'
                        : 'Ingen posisjon oppgitt; ikke tegnet på kartet.'
                      : w.shapeFrom === 'joined'
                        ? 'Tegnet som ett område mellom posisjonene i meldingen. Kontroller mot teksten.'
                        : w.shapeFrom === 'text'
                        ? 'Tegnet etter posisjonene i meldingen. Kontroller mot teksten.'
                        : 'Posisjon fra Kystverket, for noen varsler hentet automatisk fra teksten.'}
                  </div>
                  <div className="row muted">
                    Kilde: Kystverket. Erstatter ikke NAVTEX / SafetyNET.
                  </div>
                </div>
              </>
            );
          })()}
          {/* Phones: the dossier covers the map and the timeline; this hides it and keeps the ship */}
          {selection?.kind === 'vessel' && (
            <button
              id="detail-hide"
              type="button"
              onClick={() => setDetailDrawerOpen(false)}
              aria-label="Vis kartet og tidslinjen"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 17l5-5 4 4 8-9" />
                <path d="M14 7h6v6" />
              </svg>
              Tidslinje
            </button>
          )}
          <button
            id="detail-close"
            type="button"
            onClick={closeDetail}
            aria-label="Lukk"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </div>

      {weatherReadout && (overlays.wind || overlays.waves) && (
        <div className="weather-readout" aria-live="off">
          {weatherReadout.text}
        </div>
      )}

      <div id="legend" className={legendOpen ? 'open' : 'collapsed'}>
        <button
          type="button"
          className="legend-toggle"
          onClick={() => setLegendOpen((v) => !v)}
          aria-expanded={legendOpen}
        >
          Tegnforklaring {legendOpen ? '▾' : '▴'}
        </button>
        {legendOpen && (
          <>
            {shipsVisible && (
              <>
                <div className="legend-section">Skip</div>
                <div className="indicators">
                  <div className="item">
                    <img
                      className="legend-icon shadow"
                      src={`${BASE_PATH}/markers/Circles/shadowtriangle.svg`}
                      alt=""
                    />
                    Skyggeflåten
                  </div>
                  <div className="item">
                    <img className="legend-icon" src={`${BASE_PATH}/markers/Circles/Sanksjon.svg`} alt="" />
                    Sanksjonert
                  </div>
                  <div className="item">
                    <img className="legend-icon" src={`${BASE_PATH}/markers/Circles/Militarycircle.svg`} alt="" />
                    Militær og myndighet
                  </div>
                  <div className="item">
                    <img className="legend-icon" src={`${BASE_PATH}/markers/Circles/Researchcircle.svg`} alt="" />
                    Russisk forskningsskip
                  </div>
                  <div className="item">
                    <img className="legend-icon" src={`${BASE_PATH}/markers/Circles/lastseenring.svg`} alt="" />
                    Siste kjente posisjon (forskningsskip uten AIS)
                  </div>
                </div>
                <div className="row">
                  <div className="item">
                    <span className="swatch norway" />
                    Norge
                  </div>
                  <div className="item">
                    <span className="swatch russia" />
                    Russland
                  </div>
                  <div className="item">
                    <span className="swatch eu" />
                    EU
                  </div>
                  <div className="item">
                    <span className="swatch china" />
                    Kina
                  </div>
                  <div className="item">
                    <span className="swatch rest" />
                    Resten av verden
                  </div>
                </div>
              </>
            )}
            {(overlays['ice-edge'] ||
              overlays.bathymetry ||
              overlays.navwarnings ||
              overlays['navwarnings-30d'] ||
              overlays.nsm ||
              overlays.skytefelt ||
              overlays['exercise-areas'] ||
              overlays.airports ||
              overlays['dumping-grounds'] ||
              overlays['gps-interference'] ||
              overlays.nodhavner ||
              overlays.anchorages ||
              overlays.fairways ||
              overlays.isps ||
              overlays.tss ||
              overlays['lng-transfer'] ||
              overlays['pilot-boarding'] ||
              overlays['cables-telegeography'] ||
              overlays.cables ||
              overlays.pipelines ||
              overlays['pipelines-old'] ||
              overlays.petroleum ||
              overlays['russian-ports'] ||
              overlays['russian-airfields'] ||
              overlays['military-aircraft'] ||
              overlays['night-lights'] ||
              overlays['vessel-density'] ||
              overlays['vessel-density-military'] ||
              overlays.seismic ||
              overlays.radiation ||
              overlays.satellites ||
              overlays.wind ||
              overlays.waves ||
              selection?.kind === 'vessel') && (
              <>
                <div className="legend-section">Kartlag</div>
                <div className="row extras">
                  {overlays['ice-edge'] && (
                    <div className="item">
                      <LineMarker symbol={overlayLineSymbol('ice-edge', theme)} />
                      Iskant
                    </div>
                  )}
                  {overlays.bathymetry && (
                    <div className="item">
                      <LineMarker color={BATHYMETRY_LINE[theme]} />
                      Dybdekurver
                    </div>
                  )}
                  {(overlays.navwarnings || overlays['navwarnings-30d']) && (
                    <div className="item">
                      <AreaMarker symbol={NAV_WARNING_SYMBOL} />
                      Navigasjonsvarsler
                    </div>
                  )}
                  {overlays.nsm && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('nsm', theme).color} />
                      NSM-restriksjoner
                    </div>
                  )}
                  {overlays.skytefelt && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('skytefelt', theme).color} />
                      Militære forbudsområder
                    </div>
                  )}
                  {overlays['exercise-areas'] && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('exercise-areas', theme).color} dashed />
                      Skyte- og øvingsfelt
                    </div>
                  )}
                  {overlays.airports && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('airports', theme).color} />
                      Droneforbud ved flyplass
                    </div>
                  )}
                  {overlays['dumping-grounds'] && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('dumping-grounds', theme).color} />
                      Dumpefelt
                    </div>
                  )}
                  {overlays['gps-interference'] && (
                    <div className="item">
                      <AreaMarker color="#c026d3" />
                      GPS-forstyrrelser
                    </div>
                  )}
                  {overlays.nodhavner && (
                    <div className="item">
                      <DotMarker
                        symbol={{
                          color: overlayLineSymbol('nodhavner', theme).color,
                          opacity: 0.85,
                          stroke: '#ffffff',
                          strokeWidth: 1.5,
                          strokeOpacity: 0.8,
                        }}
                      />
                      Nødhavn
                    </div>
                  )}
                  {overlays.anchorages && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('anchorages', theme).color} />
                      Ankringsområde
                    </div>
                  )}
                  {overlays.fairways && (
                    <>
                      <div className="item">
                        <LineMarker symbol={overlayLineSymbol('fairways', theme)} />
                        Hovedled
                      </div>
                      <div className="item">
                        <LineMarker symbol={overlayLineSymbol('fairways-secondary', theme)} />
                        Biled
                      </div>
                    </>
                  )}
                  {overlays.isps && (
                    <div className="item">
                      <DotMarker
                        symbol={{
                          color: overlayLineSymbol('isps', theme).color,
                          opacity: 0.85,
                          stroke: '#ffffff',
                          strokeWidth: 1.5,
                          strokeOpacity: 0.8,
                        }}
                      />
                      ISPS-havneanlegg
                    </div>
                  )}
                  {overlays['lng-transfer'] && (
                    <div className="item">
                      <AreaMarker color={overlayLineSymbol('lng-transfer', theme).color} />
                      LNG-omlasting
                    </div>
                  )}
                  {overlays.tss && (
                    <>
                      <div className="item">
                        <AreaMarker color={overlayLineSymbol('tss', theme).color} />
                        Trafikkseparasjon
                      </div>
                      <div className="item">
                        <LineMarker symbol={overlayLineSymbol('tss-routes', theme)} />
                        Anbefalt seilingsrute
                      </div>
                    </>
                  )}
                  {overlays['pilot-boarding'] && (
                    <div className="item">
                      <DotMarker
                        symbol={{
                          color: overlayLineSymbol('pilot-boarding', theme).color,
                          opacity: 0.85,
                          stroke: '#ffffff',
                          strokeWidth: 1.5,
                          strokeOpacity: 0.8,
                        }}
                      />
                      Losbordingsfelt
                    </div>
                  )}
                  {overlays['cables-telegeography'] && (
                    <div className="item">
                      <LineMarker symbol={overlayLineSymbol('cables-telegeography', theme)} />
                      Navngitte kabler (forenklet)
                    </div>
                  )}
                  {overlays.cables && (
                    <div className="item">
                      <LineMarker symbol={overlayLineSymbol('cables', theme)} />
                      Sjøkabler
                    </div>
                  )}
                  {overlays.pipelines && (
                    <div className="item">
                      <LineMarker symbol={overlayLineSymbol('pipelines', theme)} />
                      Rørledninger
                    </div>
                  )}
                  {overlays['pipelines-old'] && (
                    <div className="item">
                      <LineMarker symbol={overlayLineSymbol('pipelines-old', theme)} />
                      Gamle rørledninger
                    </div>
                  )}
                  {overlays.petroleum && (
                    <>
                      <div className="item">
                        <DotMarker symbol={PETROLEUM_SYMBOL} />
                        Plattformer
                      </div>
                      <div className="item">
                        <DotMarker symbol={MOVEABLE_RIG_SYMBOL} />
                        Flyttbare rigger
                      </div>
                    </>
                  )}
                  {overlays['russian-ports'] &&
                    (['naval', 'oil', 'trade'] as const).map((kind) => (
                      <div className="item" key={kind}>
                        <DotMarker color={RUSSIAN_PORT_COLOURS[kind]} stroke={RUSSIAN_PORT_STROKE} />
                        {RUSSIAN_PORT_KIND_LABEL[kind]}
                      </div>
                    ))}
                  {overlays['russian-airfields'] && (
                    <>
                      <div className="item">
                        <DotMarker color={RUSSIAN_PORT_COLOURS.air} stroke={RUSSIAN_PORT_STROKE} />
                        Russisk militærflyplass
                      </div>
                      <div className="item">
                        <DotMarker color={RUSSIAN_PORT_COLOURS.army} stroke={RUSSIAN_PORT_STROKE} />
                        Russisk hærbase
                      </div>
                    </>
                  )}
                  {overlays['military-aircraft'] && (
                    <>
                      <div className="item">
                        <PlaneMarker />
                        Militærfly
                      </div>
                      <div className="item">
                        <PlaneMarker russian />
                        Russisk militærfly
                      </div>
                    </>
                  )}
                  {overlays['night-lights'] && (
                    <div className="item">
                      <NightLightsMarker />
                      Nattlys (satellitt)
                    </div>
                  )}
                  {(overlays['vessel-density'] || overlays['vessel-density-military']) && (
                    <div className="item">
                      <DensityMarker />
                      Normal trafikk, lite til mye
                    </div>
                  )}
                  {(overlays.wind || overlays.waves) && (
                    <div className="item weather-key">
                      <span>{overlays.waves ? 'Bølgehøyde' : 'Vind'}</span>
                      <span className="weather-ramp" style={{ background: rampCss(overlays.waves ? WAVE_RAMP : WIND_RAMP) }} />
                      <span>{overlays.waves ? '0–12 m' : '0–32 m/s'}</span>
                    </div>
                  )}
                  {overlays.satellites &&
                    (['sentinel-1', 'sentinel-2', 'landsat'] as const).map((f) => (
                      <div className="item" key={f}>
                        <SatelliteMarker color={SAT_FAMILY[f].color} />
                        {SAT_FAMILY[f].label} ({SAT_FAMILY[f].kind === 'radar' ? 'radar' : 'optisk'})
                      </div>
                    ))}
                  {overlays.seismic && (
                    <>
                      <div className="item">
                        <DotMarker symbol={SEISMIC_SYMBOLS.earthquake} />
                        Jordskjelv
                      </div>
                      <div className="item">
                        <DotMarker symbol={SEISMIC_SYMBOLS.explosion} />
                        Eksplosjon
                      </div>
                    </>
                  )}
                  {overlays.radiation && (
                    <>
                      <div className="item">
                        <DotMarker symbol={RADIATION_SYMBOLS.normal} />
                        Stråling normal
                      </div>
                      <div className="item">
                        <DotMarker symbol={RADIATION_SYMBOLS.raised} />
                        Stråling forhøyet
                      </div>
                    </>
                  )}
                  {selection?.kind === 'vessel' && (
                    <div className="item">
                      <LineMarker symbol={TRACK_SYMBOL} />
                      Spor
                    </div>
                  )}
                </div>
              </>
            )}
            {anyGfw && (
              <>
                <div className="legend-section">Aktivitet</div>
                <div className="row extras">
                  {gfw.aisoff && (
                    <div className="item">
                      <DotMarker symbol={GFW_SYMBOLS.ais_off} />
                      AIS-brudd
                    </div>
                  )}
                  {gfw.loitering && (
                    <div className="item">
                      <DotMarker symbol={GFW_SYMBOLS.loitering} />
                      Kadreiing/lav fart til sjøs
                    </div>
                  )}
                  {gfw.encounters && (
                    <div className="item">
                      <DotMarker symbol={GFW_SYMBOLS.encounter} />
                      Møter mellom skip
                    </div>
                  )}
                  {gfw.port && (
                    <div className="item">
                      <DotMarker symbol={GFW_SYMBOLS.port_visit} />
                      Havnebesøk
                    </div>
                  )}
                  {gfw.sarUnmatched && (
                    <div className="item">
                      <DotMarker symbol={GFW_SYMBOLS.sar} />
                      Mørke fartøy (SAR)
                    </div>
                  )}
                  {gfw.sarMatched && (
                    <div className="item">
                      <DotMarker symbol={GFW_SYMBOLS.sar_matched} />
                      Radar med AIS-treff
                      {gfw.sarMatchedFlags.length > 0
                        ? ` (${gfw.sarMatchedFlags.join(', ')})`
                        : ''}
                    </div>
                  )}
                </div>
              </>
            )}
            <div className="legend-note">Zoom inn for kurs og navn</div>
          </>
        )}
      </div>
    </div>
  );
}
