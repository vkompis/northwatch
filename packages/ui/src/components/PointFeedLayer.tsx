'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import { CLICK_PRIORITY, offerClick } from '../utils/clickPriority';

export type PointFeed = {
  type: 'FeatureCollection';
  features: { type: 'Feature'; geometry: { type: 'Point'; coordinates: number[] }; properties: Record<string, unknown> }[];
};

/** Under the ships and the GFW markers, above areas and lines */
function beforeId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers || [];
  return layers.find((l) => l.id.startsWith('vessel') || l.id.startsWith('ships') || l.id.startsWith('gfw-'))?.id;
}

/**
 * A layer of points from an open feed, fetched in the browser the first time it is switched on
 * and again every `refreshMs` while it is on. Hover shows `card(props, false)`; a click pins
 * `card(props, true)`, which may hold links. Used for earthquakes and radiation stations.
 */
export default function PointFeedLayer({
  id,
  visible = false,
  load,
  paint,
  sortKey,
  card,
  attribution,
  refreshMs = 0,
  onData,
}: {
  id: string;
  visible?: boolean;
  load: (signal: AbortSignal) => Promise<PointFeed>;
  paint: Record<string, unknown>;
  /** Higher draws on top, e.g. the magnitude */
  sortKey?: unknown;
  card: (props: any, pinned: boolean) => string;
  attribution: string;
  refreshMs?: number;
  onData?: (count: number) => void;
}) {
  const map = useMap();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const propsRef = useRef({ load, card, onData });
  propsRef.current = { load, card, onData };
  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let fetchedAt = 0;
    let loading: AbortController | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let hover: maplibregl.Popup | null = null;
    let pinned: maplibregl.Popup | null = null;

    const enter = (e: any) => {
      const f = e.features?.[0];
      if (!f) return;
      map.getCanvas().style.cursor = 'pointer';
      if (pinned?.isOpen()) return;
      hover ??= new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 10,
        className: 'svalmap-ship-hover-popup',
        maxWidth: 'none',
      });
      hover.setLngLat(f.geometry.coordinates).setHTML(propsRef.current.card(f.properties, false)).addTo(map);
    };
    const leave = () => {
      map.getCanvas().style.cursor = '';
      hover?.remove();
    };
    const click = (e: any) => {
      const f = e.features?.[0];
      if (!f) return;
      offerClick(e, CLICK_PRIORITY.point, () => {
        hover?.remove();
        pinned?.remove();
        pinned = new maplibregl.Popup({
          closeButton: true,
          closeOnClick: true,
          offset: 10,
          className: 'svalmap-ship-hover-popup feed-pinned',
          maxWidth: 'none',
        })
          .setLngLat(f.geometry.coordinates)
          .setHTML(propsRef.current.card(f.properties, true))
          .addTo(map);
      });
    };

    const show = () => {
      if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', visibleRef.current ? 'visible' : 'none');
      if (!visibleRef.current) {
        hover?.remove();
        pinned?.remove();
      }
    };

    async function refresh() {
      if (loading || cancelled || !visibleRef.current || !mapStyleReady(map)) return;
      if (fetchedAt && (!refreshMs || Date.now() - fetchedAt < refreshMs - 1000)) return;
      loading = new AbortController();
      try {
        const data = await propsRef.current.load(loading.signal);
        if (cancelled || !mapStyleReady(map)) return;
        const source = safeGetSource(map, id) as maplibregl.GeoJSONSource | undefined;
        if (source) source.setData(data as any);
        else {
          map.addSource(id, { type: 'geojson', data: data as any, attribution });
          map.addLayer(
            {
              id,
              type: 'circle',
              source: id,
              ...(sortKey !== undefined && { layout: { 'circle-sort-key': sortKey as any } }),
              paint: paint as any,
            },
            beforeId(map)
          );
          map.on('mouseenter', id, enter);
          map.on('mouseleave', id, leave);
          map.on('click', id, click);
        }
        fetchedAt = Date.now();
        propsRef.current.onData?.(data.features.length);
        show();
      } catch (e: any) {
        if (e?.name !== 'AbortError') console.warn(`[${id}] load failed`, e);
      } finally {
        loading = null;
      }
    }

    const sync = () => {
      show();
      if (visibleRef.current) {
        void refresh();
        if (refreshMs && !timer) timer = setInterval(() => void refresh(), refreshMs);
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    syncRef.current = sync;
    sync();
    map.once('idle', sync);

    return () => {
      cancelled = true;
      syncRef.current = null;
      loading?.abort();
      if (timer) clearInterval(timer);
      map.off('idle', sync);
      map.off('mouseenter', id, enter);
      map.off('mouseleave', id, leave);
      map.off('click', id, click);
      hover?.remove();
      pinned?.remove();
      if (!mapStyleReady(map)) return;
      try {
        if (safeGetLayer(map, id)) map.removeLayer(id);
        if (safeGetSource(map, id)) map.removeSource(id);
      } catch {
        /* ignore */
      }
    };
    // The paint and attribution are fixed per layer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, id, refreshMs]);

  useEffect(() => {
    syncRef.current?.();
  }, [visible]);

  return null;
}
