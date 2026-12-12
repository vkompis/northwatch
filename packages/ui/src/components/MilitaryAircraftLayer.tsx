'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import { MAP_FONT_REGULAR } from '../utils/mapFonts';
import { CLICK_PRIORITY, offerClick } from '../utils/clickPriority';
import { AIRCRAFT_PATH, AIRCRAFT_SYMBOL } from '../utils/mapSymbols';

const SOURCE = 'military-aircraft';
const ICON = `${SOURCE}-icon`;
const LABEL = `${SOURCE}-label`;
const LAYERS = [ICON, LABEL];
const IMAGE = 'military-aircraft-plane';
const IMAGE_RUSSIAN = 'military-aircraft-plane-ru';
/** The feed is asked at most once a minute on the server */
const REFRESH_MS = 60_000;

export type MilitaryAircraftData = { count: number; fetchedAt: string | null };

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The plane in its colour with a dark edge, drawn at twice the size for sharp screens */
function addPlaneImage(map: maplibregl.Map, name: string, colour: string) {
  if (map.hasImage(name)) return;
  const SIZE = 64;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.scale(1.6, 1.6);
  ctx.translate(-16, -16);
  const plane = new Path2D(AIRCRAFT_PATH);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = AIRCRAFT_SYMBOL.halo;
  ctx.stroke(plane);
  ctx.fillStyle = colour;
  ctx.fill(plane);
  map.addImage(name, ctx.getImageData(0, 0, SIZE, SIZE), { pixelRatio: 2 });
}

const utcTime = (iso: unknown) => {
  const t = Date.parse(String(iso));
  return Number.isFinite(t) ? `${new Date(t).toISOString().slice(11, 16)} UTC` : '';
};

function altitudeText(p: any): string {
  if (Number(p.onGround) === 1) return 'På bakken';
  const ft = Number(p.altitudeFt);
  if (!Number.isFinite(ft) || p.altitudeFt == null) return 'Ukjent';
  return `${Math.round(ft).toLocaleString('nb-NO')} fot (${Math.round(ft * 0.3048).toLocaleString('nb-NO')} m)`;
}

/** Card in the style of the ship hover card (vesselHover.ts); the pinned one has a link */
function cardHtml(p: any, pinned: boolean): string {
  const russian = Number(p.russian) === 1;
  const colour = russian ? AIRCRAFT_SYMBOL.russian : AIRCRAFT_SYMBOL.color;
  const name = p.callsign || p.registration || String(p.hex || '').toUpperCase();
  const meta = [p.type, p.description, p.operator].filter(Boolean).map(esc).join(' · ');
  const speed = Number(p.speedKn);
  const track = Number(p.track);
  const row = (k: string, v: string) =>
    v ? `<div class="ssh-row"><span class="ssh-k">${k}</span><span class="ssh-v">${esc(v)}</span></div>` : '';
  return (
    `<div class="svalmap-ship-hover air-hover">` +
    `<div class="ssh-head">` +
    `<svg class="air-swatch" width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"` +
    ` style="transform:rotate(${Number.isFinite(track) ? track : 0}deg)">` +
    `<path d="${AIRCRAFT_PATH}" fill="${colour}" stroke="${AIRCRAFT_SYMBOL.halo}" stroke-width="1.5" /></svg>` +
    `<div class="ssh-title"><div class="ssh-name">${esc(name)}</div>` +
    `<div class="ssh-meta">${meta || 'Militærfly'}</div></div>` +
    `</div>` +
    `<div class="ssh-stats">` +
    `<div class="ssh-stat"><span class="ssh-k">Høyde</span><span class="ssh-v">${esc(altitudeText(p))}</span></div>` +
    `<div class="ssh-stat"><span class="ssh-k">Fart</span><span class="ssh-v">${
      Number.isFinite(speed) && p.speedKn != null ? `${Math.round(speed)} kn` : '–'
    }</span></div>` +
    `</div>` +
    `<div class="ssh-body">` +
    (russian ? row('Land', 'Russland (ICAO-adresse)') : '') +
    row('Registrering', p.registration || '') +
    row('ICAO', String(p.hex || '').toUpperCase()) +
    row('Posisjon', utcTime(p.positionTime)) +
    (pinned
      ? `<a class="air-link" href="https://globe.adsb.lol/?icao=${encodeURIComponent(String(p.hex || ''))}" target="_blank" rel="noopener noreferrer">Følg flyet på adsb.lol ↗</a>`
      : '') +
    `</div></div>`
  );
}

/**
 * Military aircraft that broadcast ADS-B in the watched area (scripts-runner/militaryAircraft.ts),
 * a plane turned along its track, red when the ICAO address is Russian. Hover shows a card;
 * a click pins it with a link to the aircraft on adsb.lol. Refreshed every minute while on.
 */
export default function MilitaryAircraftLayer({
  visible = false,
  onData,
}: {
  visible?: boolean;
  onData?: (data: MilitaryAircraftData) => void;
}) {
  const map = useMap();
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL as string) || 'http://localhost:8787';
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const onDataRef = useRef(onData);
  onDataRef.current = onData;
  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    let fetchedAt = 0;
    let loading = false;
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
        offset: 12,
        className: 'svalmap-ship-hover-popup',
        maxWidth: 'none',
      });
      hover.setLngLat(f.geometry.coordinates).setHTML(cardHtml(f.properties, false)).addTo(map);
    };
    const leave = () => {
      map.getCanvas().style.cursor = '';
      hover?.remove();
    };
    const click = (e: any) => {
      const f = e.features?.[0];
      if (!f) return;
      offerClick(e, CLICK_PRIORITY.aircraft, () => {
        hover?.remove();
        pinned?.remove();
        pinned = new maplibregl.Popup({
          closeButton: true,
          closeOnClick: true,
          offset: 12,
          className: 'svalmap-ship-hover-popup air-pinned',
          maxWidth: 'none',
        })
          .setLngLat(f.geometry.coordinates)
          .setHTML(cardHtml(f.properties, true))
          .addTo(map);
      });
    };

    const show = () => {
      for (const id of LAYERS) {
        if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', visibleRef.current ? 'visible' : 'none');
      }
      if (!visibleRef.current) {
        hover?.remove();
        pinned?.remove();
      }
    };

    const ensureLayers = (data: any) => {
      const source = safeGetSource(map, SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(data);
        return;
      }
      addPlaneImage(map, IMAGE, AIRCRAFT_SYMBOL.color);
      addPlaneImage(map, IMAGE_RUSSIAN, AIRCRAFT_SYMBOL.russian);
      map.addSource(SOURCE, {
        type: 'geojson',
        data,
        attribution: 'Militærfly: <a href="https://adsb.lol/" target="_blank" rel="noopener">adsb.lol</a> (ODbL)',
      } as any);
      map.addLayer({
        id: ICON,
        type: 'symbol',
        source: SOURCE,
        layout: {
          'icon-image': ['case', ['==', ['get', 'russian'], 1], IMAGE_RUSSIAN, IMAGE],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 8, 1.15],
          'icon-rotate': ['get', 'track'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      map.addLayer({
        id: LABEL,
        type: 'symbol',
        source: SOURCE,
        minzoom: 5,
        layout: {
          'text-field': ['coalesce', ['get', 'callsign'], ['get', 'registration'], ''],
          'text-font': MAP_FONT_REGULAR,
          'text-size': 11,
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { 'text-color': '#e0f2fe', 'text-halo-color': '#0f172a', 'text-halo-width': 1.2 },
      });
      map.on('mouseenter', ICON, enter);
      map.on('mouseleave', ICON, leave);
      map.on('click', ICON, click);
    };

    async function load() {
      if (loading || cancelled || !visibleRef.current || !mapStyleReady(map)) return;
      if (Date.now() - fetchedAt < REFRESH_MS - 1000 && safeGetSource(map, SOURCE)) return;
      loading = true;
      try {
        const res = await fetch(`${apiBase}/api/military-aircraft`, { cache: 'no-store' });
        const body = await res.json();
        if (cancelled || !mapStyleReady(map)) return;
        const data = { type: 'FeatureCollection', features: Array.isArray(body?.features) ? body.features : [] };
        ensureLayers(data);
        fetchedAt = Date.now();
        onDataRef.current?.({ count: data.features.length, fetchedAt: body?.meta?.fetchedAt ?? null });
        show();
      } catch (e) {
        console.warn('[MilitaryAircraftLayer] load failed', e);
      } finally {
        loading = false;
      }
    }

    const sync = () => {
      show();
      if (visibleRef.current) {
        void load();
        timer ??= setInterval(() => void load(), REFRESH_MS);
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    syncRef.current = sync;
    sync();
    // The style may not be ready on the first try
    map.once('idle', sync);

    return () => {
      cancelled = true;
      syncRef.current = null;
      if (timer) clearInterval(timer);
      map.off('idle', sync);
      map.off('mouseenter', ICON, enter);
      map.off('mouseleave', ICON, leave);
      map.off('click', ICON, click);
      hover?.remove();
      pinned?.remove();
      if (!mapStyleReady(map)) return;
      try {
        for (const id of [...LAYERS].reverse()) if (safeGetLayer(map, id)) map.removeLayer(id);
        if (safeGetSource(map, SOURCE)) map.removeSource(SOURCE);
      } catch {
        /* ignore */
      }
    };
  }, [map, apiBase]);

  useEffect(() => {
    syncRef.current?.();
  }, [visible]);

  return null;
}
