// Map components
export { default as MapContainer } from './components/MapContainer';
export { default as VesselLayer } from './components/VesselLayer';
export type {
  VesselFeatureProps,
  VesselLayerStatus,
  VesselTrack,
  SpoofReason,
  VesselScrub,
} from './components/VesselLayer';
export {
  mmsiCategory,
  mmsiFlagCountry,
  countryInfoFromMmsi,
  isLikelyAisDevice,
  HEADER_COLORS,
  headerTextColor,
  navStatusLabel,
  isRussianResearchVessel,
  RUSSIAN_RESEARCH_VESSELS,
  RESEARCH_COLOR,
} from './utils/vesselCategory';
export type { VesselCategory, FlagCountry } from './utils/vesselCategory';
export { default as OverlayLayers, overlayLineSymbol, FAIRWAY_MINZOOM } from './components/OverlayLayers';
export {
  GFW_SYMBOLS,
  PETROLEUM_SYMBOL,
  MOVEABLE_RIG_SYMBOL,
  RUSSIAN_PORT_STROKE,
  NAV_WARNING_SYMBOL,
  TRACK_SYMBOL,
  BATHYMETRY_LINE,
  type DotSymbol,
  type LineSymbol,
  type AreaSymbol,
  AIRCRAFT_SYMBOL,
  AIRCRAFT_PATH,
  SEISMIC_SYMBOLS,
  RADIATION_SYMBOLS,
} from './utils/mapSymbols';
export { default as BasemapTheme } from './components/BasemapTheme';
export type { MapTheme } from './utils/kartverketRelief';
export type {
  OverlayVisibility,
  CableFeatureProps,
  PortFeatureProps,
  RigFeatureProps,
  PipelineFeatureProps,
  RestrictedAreaProps,
  EmergencyHarbourProps,
  AirportProps,
  FairwayProps,
  PortFacilityProps,
} from './components/OverlayLayers';
export { default as GfwLayers } from './components/GfwLayers';
export {
  SAR_MATCHED_FLAG_OPTIONS,
  matchedSarLayerFilter,
} from './components/GfwLayers';
export type { GfwVisibility, GfwEventProps } from './components/GfwLayers';
export { default as IncidentLayer } from './components/IncidentLayer';
export { default as GpsInterferenceLayer } from './components/GpsInterferenceLayer';
export { default as MilitaryAircraftLayer, type MilitaryAircraftData } from './components/MilitaryAircraftLayer';
export { default as NightLightsLayer } from './components/NightLightsLayer';
export { default as VesselDensityLayer, VESSEL_DENSITY_YEAR } from './components/VesselDensityLayer';
export { default as SeismicLayer } from './components/SeismicLayer';
export { default as RadiationLayer } from './components/RadiationLayer';
export { default as WeatherLayer, type WeatherReadout, type WeatherAt, type WeatherShown } from './components/WeatherLayer';
export { WEATHER_STEPS, WIND_RAMP, WAVE_RAMP, rampCss, trackWeatherGrid, type WeatherStep, type WeatherGridSpec } from './utils/weather';
export { default as SatelliteLayer, SATELLITE_TRACK_MINUTES, passListHtml } from './components/SatelliteLayer';
export {
  SAT_FAMILY,
  MIN_MOVING_KN,
  loadImagingSatellites,
  nextPasses,
  type Pass as SatellitePass,
  type ImagingSat,
  type Motion as ShipMotion,
} from './utils/satellites';
export { SEISMIC_DAYS } from './utils/seismic';
export { RADIATION_ALARM } from './utils/radiation';
export { nightLightsDay, NIGHT_LIGHT_BOUNDS } from './utils/nightLights';
export { default as RussianPortsLayer } from './components/RussianPortsLayer';
export {
  RUSSIAN_PORTS,
  RUSSIAN_AIRFIELDS,
  RUSSIAN_BASES,
  RUSSIAN_MILITARY_SITES,
  RUSSIAN_PORT_COLOURS,
  RUSSIAN_PORT_KIND_LABEL,
  type RussianPort,
  type RussianPortKind,
} from './utils/russianPorts';
export {
  copernicusDayUrl,
  latestImageDay,
  zoomForMetresPerPixel,
  SENTINEL1_LAYER_ID,
  type Imagery,
} from './utils/latestImagery';
export type { NavWarningProps } from './components/IncidentLayer';
export { default as AoiDrawLayer } from './components/AoiDrawLayer';

export {
  ALERT_AREAS,
  ALERTS_STORAGE_KEY,
  createAlertRule,
  evaluateAlertRule,
  normalizeRule,
  loadAlertRules,
  saveAlertRules,
  areaLabel,
  parseMmsiList,
  ruleWatchSummary,
} from './utils/areaAlerts';
export type {
  AlertAreaId,
  AreaAlertRule,
  AlertAreaDef,
  AlertPolygon,
  AlertHit,
} from './utils/areaAlerts';
export { pointInGeoJSON, pointInGeometry } from './utils/geo';
export { BASE_PATH, SNAPSHOT_MODE, SNAPSHOT_AT } from './utils/siteMode';
export { loadSnapshotTrack } from './utils/snapshotTrack';

// UI components
export { default as VesselMarker } from './components/VesselMarker';
export { default as IncidentMarker } from './components/IncidentMarker';
export { default as AlertPanel } from './components/AlertPanel';
export { default as ShipPhoto, shipInfoPhotoUrl, shipInfoPageUrl } from './components/ShipPhoto';
export { default as VesselInfo } from './components/VesselInfo';

export { default as VesselSearch } from './components/VesselSearch';
export type { VesselSearchHit } from './components/VesselSearch';
export { searchLoadedVessels } from './utils/localVesselSearch';
export { default as WatchlistPanel } from './components/WatchlistPanel';
export { default as LiveIncidentsPanel } from './components/LiveIncidentsPanel';
export type { LiveIncident } from './components/LiveIncidentsPanel';
export {
  DEFAULT_VESSEL_FILTERS,
  INITIAL_VESSEL_FILTERS,
  CATEGORY_KEYS,
  FOCUS_KEYS,
  anyFilterActive,
  anyFocusActive,
  vesselCategoryKey,
  vesselShipClass,
  vesselPassesFilter,
  VESSEL_FILTER_PRESETS,
  SPOOFING_ONLY_FILTERS,
  sameFilters,
  mergeVesselFilters,
  vesselFiltersToUrlTokens,
  vesselFiltersFromUrlTokens,
} from './utils/vesselFilters';
export type { VesselFilterFlags, VesselFilterExtras } from './utils/vesselFilters';
export {
  SHIP_CLASS_KEYS,
  SHIP_CLASS_LABELS,
  resolveShipClass,
  shipTypeLabel,
} from './utils/shipClass';
export type { ShipClass } from './utils/shipClass';
export { buildVesselHoverHtml, formatLatLonDm } from './utils/vesselHover';
export type { VesselHoverInput } from './utils/vesselHover';
export {
  buildProjectionRingFeatures,
  formatProjectionLabel,
  PROJECTION_MINUTES,
} from './utils/projectionRings';
export {
  loadWatchlist,
  saveWatchlist,
  upsertWatchEntry,
  removeWatchEntry,
  setVesselNote,
  WATCHLIST_KEY,
} from './utils/watchlists';
export type { WatchlistState, WatchlistEntry } from './utils/watchlists';
export {
  exportVesselPack,
  exportGeoJSONSnapshot,
  defaultProvenance,
  downloadBlob,
} from './utils/exportPack';
export { parseUrlState, writeUrlState, copyShareUrl } from './utils/urlState';
export type { UrlMapState } from './utils/urlState';

// Hooks
export { useMap } from './hooks/useMap';
