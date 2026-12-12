'use client';

import { useEffect, useRef } from 'react';
import type maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import { MAP_FONT_REGULAR } from '../utils/mapFonts';
import { CLICK_PRIORITY, offerClick } from '../utils/clickPriority';
import { RUSSIAN_PORTS, RUSSIAN_PORT_COLOURS, russianPortsGeoJSON, type RussianPort } from '../utils/russianPorts';
import { RUSSIAN_PORT_STROKE } from '../utils/mapSymbols';


/** Under the ships, above every other overlay */
function beforeId(map: maplibregl.Map): string | undefined {
  return (map.getStyle()?.layers || []).find((l) => l.id.startsWith('vessel') || l.id.startsWith('ships'))?.id;
}

/**
 * Ports Russia uses on the European side (utils/russianPorts.ts), or another list of Russian
 * sites such as the military airfields: a dot coloured by kind with the name from zoom 5.
 * A click selects the site. Each list needs its own `sourceId`.
 */
export default function RussianPortsLayer({
  visible = false,
  onSelect,
  sites = RUSSIAN_PORTS,
  sourceId = 'russian-ports',
}: {
  visible?: boolean;
  onSelect?: (port: RussianPort) => void;
  sites?: RussianPort[];
  sourceId?: string;
}) {
  const SOURCE = sourceId;
  const CIRCLE = `${SOURCE}-circle`;
  const LABEL = `${SOURCE}-label`;
  const LAYERS = [CIRCLE, LABEL];
  const map = useMap();
  const sitesRef = useRef(sites);
  sitesRef.current = sites;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const click = (e: any) => {
      const id = e.features?.[0]?.properties?.id;
      const port = sitesRef.current.find((p) => p.id === id);
      if (!port || !onSelectRef.current) return;
      offerClick(e, CLICK_PRIORITY.point, () => onSelectRef.current?.(port));
    };
    const enter = () => {
      if (onSelectRef.current) map.getCanvas().style.cursor = 'pointer';
    };
    const leave = () => {
      map.getCanvas().style.cursor = '';
    };

    const ensure = () => {
      if (cancelled || !mapStyleReady(map)) return;
      if (!safeGetSource(map, SOURCE)) {
        map.addSource(SOURCE, { type: 'geojson', data: russianPortsGeoJSON(sitesRef.current) as any });
        const below = beforeId(map);
        map.addLayer(
          {
            id: CIRCLE,
            type: 'circle',
            source: SOURCE,
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.5, 8, 6.5],
              'circle-color': [
                'match',
                ['get', 'kind'],
                'naval',
                RUSSIAN_PORT_COLOURS.naval,
                'oil',
                RUSSIAN_PORT_COLOURS.oil,
                'air',
                RUSSIAN_PORT_COLOURS.air,
                'army',
                RUSSIAN_PORT_COLOURS.army,
                RUSSIAN_PORT_COLOURS.trade,
              ],
              'circle-stroke-width': 1.5,
              'circle-stroke-color': RUSSIAN_PORT_STROKE,
            },
          },
          below
        );
        map.addLayer(
          {
            id: LABEL,
            type: 'symbol',
            source: SOURCE,
            minzoom: 5,
            layout: {
              'text-field': ['get', 'name'],
              'text-font': MAP_FONT_REGULAR,
              'text-size': 11,
              'text-offset': [0, 1.1],
              'text-anchor': 'top',
              'text-optional': true,
            },
            paint: { 'text-color': '#e2e8f0', 'text-halo-color': '#0f172a', 'text-halo-width': 1.2 },
          },
          below
        );
        map.on('click', CIRCLE, click);
        map.on('mouseenter', CIRCLE, enter);
        map.on('mouseleave', CIRCLE, leave);
      }
      for (const id of LAYERS) {
        if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', visibleRef.current ? 'visible' : 'none');
      }
    };
    syncRef.current = ensure;
    ensure();
    map.once('idle', ensure);

    return () => {
      cancelled = true;
      syncRef.current = null;
      map.off('idle', ensure);
      map.off('click', CIRCLE, click);
      map.off('mouseenter', CIRCLE, enter);
      map.off('mouseleave', CIRCLE, leave);
      if (!mapStyleReady(map)) return;
      try {
        for (const id of [...LAYERS].reverse()) if (safeGetLayer(map, id)) map.removeLayer(id);
        if (safeGetSource(map, SOURCE)) map.removeSource(SOURCE);
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, sourceId]);

  useEffect(() => {
    syncRef.current?.();
  }, [visible]);

  return null;
}
