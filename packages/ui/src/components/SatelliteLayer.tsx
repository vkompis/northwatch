'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import { CLICK_PRIORITY, offerClick } from '../utils/clickPriority';
import { MAP_FONT_REGULAR } from '../utils/mapFonts';
import { esc } from '../utils/feedCard';
import { formatLatLonDm } from '../utils/vesselHover';
import {
  groundTrack,
  loadImagingSatellites,
  nextPasses,
  SAT_FAMILY,
  subPoint,
  swathRing,
  type ImagingSat,
  type Pass,
} from '../utils/satellites';

/** How far ahead the track and the imaged strip are drawn */
export const SATELLITE_TRACK_MINUTES = 45;
const SRC_SWATH = 'satellites-swath';
const SRC_TRACK = 'satellites-track';
const SRC_NOW = 'satellites-now';
const LAYERS = ['satellites-swath', 'satellites-swath-edge', 'satellites-track', 'satellites-now', 'satellites-label'];

const byFamily = (key: 'color') => [
  'match',
  ['get', 'family'],
  'sentinel-1',
  SAT_FAMILY['sentinel-1'][key],
  'sentinel-2',
  SAT_FAMILY['sentinel-2'][key],
  SAT_FAMILY.landsat[key],
];

const KIND = { radar: 'radar', optical: 'optisk' } as const;

/** Under the ships and markers, above areas and lines */
function beforeId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers || [];
  return layers.find((l) => l.id.startsWith('vessel') || l.id.startsWith('ships') || l.id.startsWith('gfw-'))?.id;
}

function when(iso: string): string {
  const d = new Date(iso);
  const dayPart = d.toLocaleDateString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const h = (d.getTime() - Date.now()) / 3600e3;
  const rel = h < 1 ? `om ${Math.max(1, Math.round(h * 60))} min` : `om ${Math.round(h)} t`;
  return `${dayPart} ${d.toISOString().slice(11, 16)} UTC · ${rel}`;
}

function satCard(p: any): string {
  const fam = SAT_FAMILY[p.family as keyof typeof SAT_FAMILY];
  return (
    `<div class="svalmap-ship-hover feed-hover">` +
    `<div class="ssh-head"><span class="sat-swatch" style="background:${fam.color}"></span>` +
    `<div class="ssh-title"><div class="ssh-name">${esc(p.name)}</div>` +
    `<div class="ssh-meta">Bildesatellitt · ${esc(KIND[fam.kind])}</div></div></div>` +
    `<div class="ssh-stats">` +
    `<div class="ssh-stat"><span class="ssh-k">Høyde</span><span class="ssh-v">${Math.round(p.altKm)} km</span></div>` +
    `<div class="ssh-stat"><span class="ssh-k">Fart</span><span class="ssh-v">7,5 km/s</span></div>` +
    `</div><div class="ssh-body"><div class="feed-note">${esc(fam.sees)} Stripen viser hva den kan ta bilde av de neste ${SATELLITE_TRACK_MINUTES} minuttene.</div></div></div>`
  );
}

export function passListHtml(passes: Pass[], max = 8): string {
  if (!passes.length) return '<div class="feed-note">Ingen passeringer de neste 48 timene.</div>';
  return (
    `<ul class="sat-passes">` +
    passes
      .slice(0, max)
      .map((p) => {
        const fam = SAT_FAMILY[p.family];
        return `<li><span class="sat-swatch" style="background:${fam.color}"></span><span><b>${esc(p.name)}</b> · ${esc(KIND[fam.kind])}<br><span class="sat-when">${esc(when(p.time))}</span></span></li>`;
      })
      .join('') +
    `</ul>`
  );
}

function passCard(lon: number, lat: number, passes: Pass[]): string {
  const copernicus = `https://browser.dataspace.copernicus.eu/?zoom=11&lat=${lat.toFixed(5)}&lng=${lon.toFixed(5)}&datasetId=S1_CDAS_IW_VVVH&layerId=1_VV_VH`;
  return (
    `<div class="svalmap-ship-hover feed-hover">` +
    `<div class="ssh-head"><div class="ssh-title"><div class="ssh-name">Neste mulige satellittbilder</div>` +
    `<div class="ssh-meta">${esc(formatLatLonDm(lat, lon))}</div></div></div>` +
    `<div class="ssh-body">${passListHtml(passes)}` +
    `<div class="feed-note">En passering betyr ikke at satellitten tar bilde: Sentinel-1 følger en fast opptaksplan, og Sentinel-2 tar bare bilder av land og kystnært farvann.</div>` +
    `<a class="air-link" href="${esc(copernicus)}" target="_blank" rel="noopener noreferrer">Se tidligere bilder i Copernicus ↗</a>` +
    `</div></div>`
  );
}

/**
 * The free imaging satellites (utils/satellites.ts): where each is now, its ground track and
 * the strip it can image for the next 45 minutes. A click on the map lists the next passes
 * over that spot. Positions move every few seconds; tracks are redrawn every minute.
 */
export default function SatelliteLayer({ visible = false, onData }: { visible?: boolean; onData?: (n: number) => void }) {
  const map = useMap();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const onDataRef = useRef(onData);
  onDataRef.current = onData;
  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let sats: ImagingSat[] = [];
    let moveTimer: ReturnType<typeof setInterval> | null = null;
    let trackTimer: ReturnType<typeof setInterval> | null = null;
    let hover: maplibregl.Popup | null = null;
    let pinned: maplibregl.Popup | null = null;
    let added = false;

    const nowData = () => {
      const at = new Date();
      return {
        type: 'FeatureCollection',
        features: sats.flatMap((s) => {
          const p = subPoint(s, at);
          return p
            ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { name: s.name, family: s.family, altKm: p.altKm } }]
            : [];
        }),
      };
    };

    const trackData = () => {
      const at = new Date();
      const tracks: any[] = [];
      const swaths: any[] = [];
      for (const s of sats) {
        const line = groundTrack(s, at, SATELLITE_TRACK_MINUTES, 30);
        if (line.length < 2) continue;
        tracks.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: { name: s.name, family: s.family } });
        swaths.push({
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [swathRing(line, SAT_FAMILY[s.family].swathKm)] },
          properties: { name: s.name, family: s.family },
        });
      }
      return {
        tracks: { type: 'FeatureCollection', features: tracks },
        swaths: { type: 'FeatureCollection', features: swaths },
      };
    };

    const enter = (e: any) => {
      const f = e.features?.[0];
      if (!f) return;
      map.getCanvas().style.cursor = 'pointer';
      if (pinned?.isOpen()) return;
      hover ??= new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'svalmap-ship-hover-popup', maxWidth: 'none' });
      hover.setLngLat(f.geometry.coordinates).setHTML(satCard(f.properties)).addTo(map);
    };
    const leave = () => {
      map.getCanvas().style.cursor = '';
      hover?.remove();
    };
    const pin = (lngLat: [number, number], html: string) => {
      hover?.remove();
      pinned?.remove();
      pinned = new maplibregl.Popup({ closeButton: true, closeOnClick: true, offset: 10, className: 'svalmap-ship-hover-popup feed-pinned', maxWidth: 'none' })
        .setLngLat(lngLat)
        .setHTML(html)
        .addTo(map);
    };
    const clickSat = (e: any) => {
      const f = e.features?.[0];
      if (f) offerClick(e, CLICK_PRIORITY.point, () => pin(f.geometry.coordinates, satCard(f.properties)));
    };
    // Anywhere else on the map: the next passes over that spot
    const clickMap = (e: any) => {
      if (!visibleRef.current || !sats.length) return;
      const { lng, lat } = e.lngLat.wrap();
      offerClick(e, CLICK_PRIORITY.satellitePasses, () => pin([lng, lat], passCard(lng, lat, nextPasses(sats, lng, lat, new Date(), 48))));
    };

    const addLayers = () => {
      const t = trackData();
      map.addSource(SRC_SWATH, { type: 'geojson', data: t.swaths as any, attribution: 'Satellittbaner: <a href="https://celestrak.org/" target="_blank" rel="noopener">CelesTrak</a>' });
      map.addSource(SRC_TRACK, { type: 'geojson', data: t.tracks as any });
      map.addSource(SRC_NOW, { type: 'geojson', data: nowData() as any });
      const before = beforeId(map);
      map.addLayer({ id: 'satellites-swath', type: 'fill', source: SRC_SWATH, paint: { 'fill-color': byFamily('color') as any, 'fill-opacity': 0.1 } }, before);
      map.addLayer(
        { id: 'satellites-swath-edge', type: 'line', source: SRC_SWATH, paint: { 'line-color': byFamily('color') as any, 'line-opacity': 0.35, 'line-width': 0.8 } },
        before
      );
      map.addLayer(
        {
          id: 'satellites-track',
          type: 'line',
          source: SRC_TRACK,
          paint: { 'line-color': byFamily('color') as any, 'line-width': 1.4, 'line-dasharray': [2, 2], 'line-opacity': 0.9 },
        },
        before
      );
      map.addLayer(
        {
          id: 'satellites-now',
          type: 'circle',
          source: SRC_NOW,
          paint: { 'circle-radius': 5, 'circle-color': byFamily('color') as any, 'circle-stroke-color': '#0f172a', 'circle-stroke-width': 1.5 },
        },
        before
      );
      map.addLayer(
        {
          id: 'satellites-label',
          type: 'symbol',
          source: SRC_NOW,
          layout: { 'text-field': ['get', 'name'], 'text-font': MAP_FONT_REGULAR, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top' },
          paint: { 'text-color': '#f1f5f9', 'text-halo-color': '#0f172a', 'text-halo-width': 1.2 },
        },
        before
      );
      map.on('mouseenter', 'satellites-now', enter);
      map.on('mouseleave', 'satellites-now', leave);
      map.on('click', 'satellites-now', clickSat);
      added = true;
    };

    const show = () => {
      for (const id of LAYERS) if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', visibleRef.current ? 'visible' : 'none');
      if (!visibleRef.current) {
        hover?.remove();
        pinned?.remove();
      }
    };

    const move = () => (safeGetSource(map, SRC_NOW) as maplibregl.GeoJSONSource | undefined)?.setData(nowData() as any);
    const redrawTracks = () => {
      const t = trackData();
      (safeGetSource(map, SRC_SWATH) as maplibregl.GeoJSONSource | undefined)?.setData(t.swaths as any);
      (safeGetSource(map, SRC_TRACK) as maplibregl.GeoJSONSource | undefined)?.setData(t.tracks as any);
    };

    const sync = async () => {
      if (cancelled || !mapStyleReady(map)) return;
      if (!visibleRef.current) {
        show();
        if (moveTimer) clearInterval(moveTimer);
        if (trackTimer) clearInterval(trackTimer);
        moveTimer = trackTimer = null;
        return;
      }
      if (!sats.length) {
        try {
          sats = await loadImagingSatellites();
        } catch (e) {
          console.warn('[satellites] CelesTrak unreachable', e);
          return;
        }
        if (cancelled || !mapStyleReady(map)) return;
        onDataRef.current?.(sats.length);
      }
      if (!added && !safeGetSource(map, SRC_NOW)) addLayers();
      else {
        move();
        redrawTracks();
      }
      show();
      moveTimer ??= setInterval(move, 5_000);
      trackTimer ??= setInterval(redrawTracks, 60_000);
    };
    syncRef.current = () => void sync();
    void sync();
    map.once('idle', () => void sync());
    map.on('click', clickMap);

    return () => {
      cancelled = true;
      syncRef.current = null;
      if (moveTimer) clearInterval(moveTimer);
      if (trackTimer) clearInterval(trackTimer);
      map.off('click', clickMap);
      map.off('mouseenter', 'satellites-now', enter);
      map.off('mouseleave', 'satellites-now', leave);
      map.off('click', 'satellites-now', clickSat);
      hover?.remove();
      pinned?.remove();
      if (!mapStyleReady(map)) return;
      try {
        for (const id of [...LAYERS].reverse()) if (safeGetLayer(map, id)) map.removeLayer(id);
        for (const id of [SRC_SWATH, SRC_TRACK, SRC_NOW]) if (safeGetSource(map, id)) map.removeSource(id);
      } catch {
        /* ignore */
      }
    };
  }, [map]);

  useEffect(() => {
    syncRef.current?.();
  }, [visible]);

  return null;
}
