'use client';

import {
  MapContainer,
  VesselLayer,
  OverlayLayers,
  BasemapTheme,
  GfwLayers,
  IncidentLayer,
  GpsInterferenceLayer,
  MilitaryAircraftLayer,
  type MilitaryAircraftData,
  NightLightsLayer,
  VesselDensityLayer,
  SeismicLayer,
  RadiationLayer,
  SatelliteLayer,
  WeatherLayer,
  type WeatherReadout,
  type WeatherStep,
  type WeatherAt,
  type WeatherShown,
  RussianPortsLayer,
  RUSSIAN_MILITARY_SITES,
  type RussianPort,
  AoiDrawLayer,
  type OverlayVisibility,
  type GfwVisibility,
  type VesselFeatureProps,
  type MapTheme,
  type GfwEventProps,
  type VesselLayerStatus,
  type VesselTrack,
  type VesselScrub,
  type CableFeatureProps,
  type PortFeatureProps,
  type RigFeatureProps,
  type PipelineFeatureProps,
  type RestrictedAreaProps,
  type EmergencyHarbourProps,
  type AirportProps,
  type FairwayProps,
  type PortFacilityProps,
  type NavWarningProps,
  type AlertPolygon,
  type VesselFilterFlags,
} from '@svalmap/ui';
import MapViewReporter, { type MapView } from './MapViewReporter';
import ZoomReadout from './ZoomReadout';

type Props = {
  mapStyle: string;
  attribution: string;
  maptilerKey?: string;
  overlays: OverlayVisibility;
  gfw: GfwVisibility;
  shipsVisible: boolean;
  selectedMmsi?: string | null;
  selectedFallback?: { mmsi: string; label?: string | null; lon: number | null; lat: number | null } | null;
  vesselFilters?: VesselFilterFlags;
  trackDays?: number;
  watchlistMmsis?: ReadonlySet<string> | string[];
  drawingAoi?: boolean;
  draftRing?: number[][];
  alertPolygons?: { id: string; polygon: AlertPolygon; label?: string }[];
  onDraftChange?: (ring: number[][]) => void;
  onDrawFinish?: () => void;
  onDrawCancel?: () => void;
  onVesselSelect?: (vessel: VesselFeatureProps) => void;
  onGfwEventSelect?: (event: GfwEventProps) => void;
  onCableSelect?: (cable: CableFeatureProps) => void;
  onPortSelect?: (port: PortFeatureProps) => void;
  onRigSelect?: (rig: RigFeatureProps) => void;
  onPipelineSelect?: (pipeline: PipelineFeatureProps) => void;
  onAreaSelect?: (area: RestrictedAreaProps) => void;
  onHarbourSelect?: (harbour: EmergencyHarbourProps) => void;
  onAirportSelect?: (airport: AirportProps) => void;
  onFairwaySelect?: (fairway: FairwayProps) => void;
  onPortFacilitySelect?: (facility: PortFacilityProps) => void;
  onRussianPortSelect?: (port: RussianPort) => void;
  onNavWarningSelect?: (warning: NavWarningProps) => void;
  onDeselect?: () => void;
  onVesselStatus?: (status: VesselLayerStatus) => void;
  onVesselsChange?: (vessels: VesselFeatureProps[]) => void;
  onTrack?: (track: VesselTrack | null) => void;
  onNavWarningsData?: (data: { onMap: number; notices: NavWarningProps[] }) => void;
  onMilitaryAircraftData?: (data: MilitaryAircraftData) => void;
  onSeismicCount?: (n: number) => void;
  onRadiationCount?: (n: number) => void;
  onSatelliteCount?: (n: number) => void;
  weatherStep?: WeatherStep;
  onWeatherTime?: (shown: WeatherShown) => void;
  /** The ship timeline's moment, to show the weather then */
  weatherAt?: WeatherAt | null;
  onWeatherReadout?: (r: WeatherReadout) => void;
  scrub?: VesselScrub | null;
  /** Panels over the map, kept clear when fitting to a clicked warning. */
  warningPadding?: { top: number; right: number; bottom: number; left: number };
  /** Light or dark basemap, switched in place */
  theme?: MapTheme;
  /** Map centre and zoom after each move */
  onViewChange?: (view: MapView) => void;
};

export default function MapCanvas({
  mapStyle,
  attribution,
  maptilerKey,
  overlays,
  gfw,
  shipsVisible,
  selectedMmsi,
  selectedFallback,
  vesselFilters,
  trackDays = 1,
  watchlistMmsis,
  drawingAoi = false,
  draftRing = [],
  alertPolygons = [],
  onDraftChange,
  onDrawFinish,
  onDrawCancel,
  onVesselSelect,
  onGfwEventSelect,
  onCableSelect,
  onPortSelect,
  onRigSelect,
  onPipelineSelect,
  onAreaSelect,
  onHarbourSelect,
  onAirportSelect,
  onFairwaySelect,
  onPortFacilitySelect,
  onRussianPortSelect,
  onNavWarningSelect,
  onDeselect,
  onVesselStatus,
  onVesselsChange,
  onTrack,
  onNavWarningsData,
  onMilitaryAircraftData,
  onSeismicCount,
  onRadiationCount,
  onSatelliteCount,
  weatherStep = 0,
  onWeatherTime,
  weatherAt = null,
  onWeatherReadout,
  scrub = null,
  warningPadding,
  theme = 'dark',
  onViewChange,
}: Props) {
  return (
    <MapContainer
      center={{ latitude: 62, longitude: -15 }}
      zoom={2.8}
      fitNorway
      mapStyle={mapStyle}
      attribution={attribution}
      maptilerKey={maptilerKey}
    >
      <BasemapTheme theme={theme} />
      {onViewChange && <MapViewReporter onChange={onViewChange} />}
      <ZoomReadout />
      <OverlayLayers
        visibility={overlays}
        onCableSelect={onCableSelect}
        onPortSelect={onPortSelect}
        onRigSelect={onRigSelect}
        onPipelineSelect={onPipelineSelect}
        onAreaSelect={onAreaSelect}
        onHarbourSelect={onHarbourSelect}
        onAirportSelect={onAirportSelect}
        onFairwaySelect={onFairwaySelect}
        onPortFacilitySelect={onPortFacilitySelect}
        theme={theme}
      />
      <NightLightsLayer visible={overlays['night-lights']} />
      <VesselDensityLayer kind="all" visible={overlays['vessel-density']} />
      <VesselDensityLayer kind="military" visible={overlays['vessel-density-military']} />
      <WeatherLayer wind={overlays.wind} waves={overlays.waves} step={weatherStep} at={weatherAt} onData={onWeatherTime} onReadout={onWeatherReadout} />
      <GpsInterferenceLayer visible={overlays['gps-interference']} />
      <SeismicLayer visible={overlays.seismic && !drawingAoi} onData={onSeismicCount} />
      <RadiationLayer visible={overlays.radiation && !drawingAoi} onData={onRadiationCount} />
      <SatelliteLayer visible={overlays.satellites && !drawingAoi} onData={onSatelliteCount} />
      <RussianPortsLayer visible={overlays['russian-ports']} onSelect={onRussianPortSelect} />
      <RussianPortsLayer
        sourceId="russian-airfields"
        sites={RUSSIAN_MILITARY_SITES}
        visible={overlays['russian-airfields']}
        onSelect={onRussianPortSelect}
      />
      <IncidentLayer
        // The feed only has in-force warnings, so "last 30 days" was the same set — one toggle
        showActive={overlays.navwarnings || overlays['navwarnings-30d']}
        onData={onNavWarningsData}
        fitPadding={warningPadding}
        theme={theme}
        interactive={!drawingAoi}
        onWarningSelect={drawingAoi ? undefined : onNavWarningSelect}
      />
      <VesselLayer
        visible={shipsVisible && !drawingAoi}
        interactive={!drawingAoi}
        selectedMmsi={selectedMmsi}
        selectedFallback={selectedFallback}
        filters={vesselFilters}
        trackDays={trackDays}
        watchlistMmsis={watchlistMmsis}
        onVesselSelect={drawingAoi ? undefined : onVesselSelect}
        onDeselect={drawingAoi ? undefined : onDeselect}
        onStatus={onVesselStatus}
        onVesselsChange={onVesselsChange}
        onTrack={onTrack}
        scrub={scrub}
        theme={theme}
      />
      <GfwLayers
        visibility={gfw}
        onEventSelect={drawingAoi ? undefined : onGfwEventSelect}
      />
      <MilitaryAircraftLayer visible={overlays['military-aircraft'] && !drawingAoi} onData={onMilitaryAircraftData} />
      <AoiDrawLayer
        active={drawingAoi}
        draftRing={draftRing}
        polygons={alertPolygons}
        onDraftChange={onDraftChange}
        onFinish={onDrawFinish}
        onCancel={onDrawCancel}
      />
    </MapContainer>
  );
}
