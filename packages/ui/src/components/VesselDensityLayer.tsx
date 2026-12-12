'use client';

import { useEffect, useRef } from 'react';
import type maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';

/** EMODnet's newest year of annual averages; the label in the menu names it too */
export const VESSEL_DENSITY_YEAR = 2024;

/** EMODnet WMS layers: every ship type, or only military and law enforcement */
export type VesselDensityKind = 'all' | 'military';
const WMS_LAYER: Record<VesselDensityKind, string> = {
  all: 'vesseldensity_allavg',
  military: 'vesseldensity_11avg',
};

export function vesselDensityTileUrl(kind: VesselDensityKind, year = VESSEL_DENSITY_YEAR): string {
  const params = new URLSearchParams({
    service: 'WMS',
    request: 'GetMap',
    version: '1.3.0',
    layers: WMS_LAYER[kind],
    styles: '',
    crs: 'EPSG:3857',
    width: '256',
    height: '256',
    format: 'image/png',
    transparent: 'true',
    time: `${year}-01-01T00:00:00.000Z`,
  });
  // MapLibre fills in the tile's box; URLSearchParams would escape the braces
  return `https://ows.emodnet-humanactivities.eu/wms?${params}&bbox={bbox-epsg-3857}`;
}

/** Above the water and the night lights, under coastlines, roads and names */
function beforeId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers || [];
  return (layers.find((l) => l.id === 'water-line') ?? layers.find((l) => l.type === 'symbol'))?.id;
}

/**
 * How much ship traffic an area normally has: EMODnet's vessel density, hours ships spent per
 * square kilometre a month, averaged over a year from satellite and coastal AIS. Blue is a
 * little traffic, red a lot. Useful as the normal pattern to hold today's ships against.
 */
export default function VesselDensityLayer({
  visible = false,
  kind = 'all',
}: {
  visible?: boolean;
  kind?: VesselDensityKind;
}) {
  const map = useMap();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const syncRef = useRef<(() => void) | null>(null);
  const id = `vessel-density-${kind}`;

  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      if (cancelled || !mapStyleReady(map)) return;
      // Added the first time it is switched on, so nothing is fetched for a hidden layer
      if (!safeGetSource(map, id) && visibleRef.current) {
        map.addSource(id, {
          type: 'raster',
          tiles: [vesselDensityTileUrl(kind)],
          tileSize: 256,
          attribution:
            'Skipstrafikk: <a href="https://emodnet.ec.europa.eu/en/human-activities" target="_blank" rel="noopener">EMODnet Human Activities</a>',
        });
        map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.8 } }, beforeId(map));
      }
      if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', visibleRef.current ? 'visible' : 'none');
    };
    syncRef.current = sync;
    sync();
    map.once('idle', sync);
    return () => {
      cancelled = true;
      syncRef.current = null;
      map.off('idle', sync);
      if (!mapStyleReady(map)) return;
      try {
        if (safeGetLayer(map, id)) map.removeLayer(id);
        if (safeGetSource(map, id)) map.removeSource(id);
      } catch {
        /* ignore */
      }
    };
  }, [map, id, kind]);

  useEffect(() => {
    syncRef.current?.();
  }, [visible]);

  return null;
}
