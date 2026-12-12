'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import {
  compass,
  fieldImage,
  gridBounds,
  sample,
  WAVE_RAMP,
  waveVectors,
  WIND_RAMP,
  windFrom,
  type WeatherData,
  type WeatherStep,
} from '../utils/weather';

const SOURCE = 'weather-field';
const CREDIT = 'weather-credit';
const ATTRIBUTION =
  'Vind og bølger: NOAA GFS og WAVEWATCH III via <a href="https://pae-paha.pacioos.hawaii.edu/erddap/" target="_blank" rel="noopener">PacIOOS</a>';

/** Above the water and the night lights, under coastlines, roads and names */
function beforeId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers || [];
  return (layers.find((l) => l.id === 'water-line') ?? layers.find((l) => l.type === 'symbol'))?.id;
}

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOfMercY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;
const comma = (n: number, d = 1) => n.toFixed(d).replace('.', ',');

type Field = (lon: number, lat: number) => [number, number] | null;

export type WeatherReadout = { text: string } | null;

/**
 * Wind and waves like the weather sites draw them: a colour field (wave height when waves are
 * on, else wind speed) and particles that drift with the wind (or, with only waves on, with the
 * waves), from the grid the API packs (scripts-runner/weather.ts). Fetched per forecast step
 * the first time it is shown. `onReadout` gets the values under the mouse.
 */
export default function WeatherLayer({
  wind = false,
  waves = false,
  step = 0,
  onData,
  onReadout,
}: {
  wind?: boolean;
  waves?: boolean;
  step?: WeatherStep;
  /** The time the shown forecast is valid for, or null when off or failed */
  onData?: (validTime: string | null) => void;
  onReadout?: (r: WeatherReadout) => void;
}) {
  const map = useMap();
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL as string) || 'http://localhost:8787';
  const stateRef = useRef({ wind, waves, step });
  stateRef.current = { wind, waves, step };
  const cbRef = useRef({ onData, onReadout });
  cbRef.current = { onData, onReadout };
  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cache = new Map<number, Promise<WeatherData>>();
    let data: WeatherData | null = null;
    let waveVec: { x: (number | null)[]; y: (number | null)[] } | null = null;
    let shownKey = '';
    let field: Field | null = null;
    let speedScale = 0.12;

    // Particles on a canvas over the map
    const canvas = document.createElement('canvas');
    canvas.className = 'weather-particles';
    Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', display: 'none' });
    map.getCanvasContainer().appendChild(canvas);
    const ctx = canvas.getContext('2d')!;
    let dpr = 1;
    let W = 0;
    let H = 0;
    let xs = new Float32Array(0);
    let ys = new Float32Array(0);
    let ages = new Uint16Array(0);
    const MAX_AGE = 90;
    let frame = 0;
    let moving = false;
    // Screen → lon/lat for an unrotated map, cheaper than unproject for thousands of points a frame
    let view = { w: 0, e: 0, yN: 0, yS: 0, flat: true };

    const resize = () => {
      const c = map.getCanvas();
      dpr = window.devicePixelRatio || 1;
      W = c.clientWidth;
      H = c.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      const n = Math.min(4500, Math.round((W * H) / 260));
      xs = new Float32Array(n);
      ys = new Float32Array(n);
      ages = new Uint16Array(n);
      for (let i = 0; i < n; i++) spawn(i, true);
      const b = map.getBounds();
      view = {
        w: b.getWest(),
        e: b.getEast(),
        yN: mercY(Math.min(85.05, b.getNorth())),
        yS: mercY(Math.max(-85.05, b.getSouth())),
        flat: map.getBearing() === 0 && map.getPitch() === 0,
      };
    };
    const spawn = (i: number, anyAge = false) => {
      xs[i] = Math.random() * W;
      ys[i] = Math.random() * H;
      ages[i] = anyAge ? Math.floor(Math.random() * MAX_AGE) : 0;
    };
    const lonLat = (x: number, y: number): [number, number] => {
      let lon: number;
      let lat: number;
      if (view.flat) {
        lon = view.w + (x / W) * (view.e - view.w);
        lat = latOfMercY(view.yN - (y / H) * (view.yN - view.yS));
      } else {
        const ll = map.unproject([x, y]);
        lon = ll.lng;
        lat = ll.lat;
      }
      lon = ((((lon + 180) % 360) + 360) % 360) - 180;
      return [lon, lat];
    };

    const tick = () => {
      frame = 0;
      if (cancelled || !field || moving) return;
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = 'rgba(0,0,0,0.92)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1.1 * dpr;
      ctx.beginPath();
      const k = speedScale;
      for (let i = 0; i < xs.length; i++) {
        if (ages[i]++ > MAX_AGE) {
          spawn(i);
          continue;
        }
        const [lon, lat] = lonLat(xs[i], ys[i]);
        const v = field(lon, lat);
        if (!v) {
          spawn(i);
          continue;
        }
        const nx = xs[i] + v[0] * k;
        const ny = ys[i] - v[1] * k;
        if (nx < 0 || ny < 0 || nx > W || ny > H) {
          spawn(i);
          continue;
        }
        ctx.moveTo(xs[i] * dpr, ys[i] * dpr);
        ctx.lineTo(nx * dpr, ny * dpr);
        xs[i] = nx;
        ys[i] = ny;
      }
      ctx.stroke();
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!frame && field && !moving) frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const onMoveStart = () => {
      moving = true;
      stop();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    const onMoveEnd = () => {
      moving = false;
      if (!field) return;
      resize();
      start();
    };

    const readout = (e: maplibregl.MapMouseEvent) => {
      if (!data || !field) return;
      const { lng, lat } = e.lngLat.wrap();
      const g = data.grid;
      const parts: string[] = [];
      const st = stateRef.current;
      if (st.wind) {
        const u = sample(g, data.u, lng, lat);
        const v = sample(g, data.v, lng, lat);
        if (u != null && v != null) parts.push(`Vind ${Math.round(Math.hypot(u, v))} m/s fra ${compass(windFrom(u, v))}`);
      }
      if (st.waves) {
        const hs = sample(g, data.hs, lng, lat);
        const x = waveVec && sample(g, waveVec.x, lng, lat);
        const y = waveVec && sample(g, waveVec.y, lng, lat);
        if (hs != null) {
          const from = x != null && y != null ? ` fra ${compass((Math.atan2(x, y) * 180) / Math.PI + 180)}` : '';
          const per = x != null && y != null ? `, ${Math.round(Math.hypot(x, y))} s` : '';
          parts.push(`Bølger ${comma(hs)} m${from}${per}`);
        }
      }
      cbRef.current.onReadout?.(parts.length ? { text: parts.join(' · ') } : null);
    };
    const clearReadout = () => cbRef.current.onReadout?.(null);

    const load = (s: number) => {
      let p = cache.get(s);
      if (!p) {
        p = fetch(`${apiBase}/api/weather/${s}`).then(async (r) => {
          const j = await r.json();
          if (!r.ok || !Array.isArray(j?.u)) throw new Error(j?.error || `weather ${r.status}`);
          return j as WeatherData;
        });
        p.catch(() => cache.delete(s));
        cache.set(s, p);
      }
      return p;
    };

    const hide = () => {
      for (const id of [SOURCE, CREDIT]) if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', 'none');
      field = null;
      stop();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.style.display = 'none';
      clearReadout();
      cbRef.current.onData?.(null);
    };

    const sync = async () => {
      if (cancelled || !mapStyleReady(map)) return;
      const st = stateRef.current;
      if (!st.wind && !st.waves) return hide();
      let d: WeatherData;
      try {
        d = await load(st.step);
      } catch (e) {
        console.warn('[weather] load failed', e);
        hide();
        return;
      }
      const now = stateRef.current;
      if (cancelled || !mapStyleReady(map) || now.step !== st.step || (!now.wind && !now.waves)) return;
      data = d;
      waveVec = waveVectors(d);
      const g = d.grid;
      const colourWaves = now.waves;
      const key = `${d.time}|${colourWaves ? 'waves' : 'wind'}`;
      if (key !== shownKey) {
        const img = colourWaves
          ? fieldImage(g, (lon, lat) => sample(g, d.hs, lon, lat), WAVE_RAMP)
          : fieldImage(g, (lon, lat) => {
              const u = sample(g, d.u, lon, lat);
              const v = sample(g, d.v, lon, lat);
              return u == null || v == null ? null : Math.hypot(u, v);
            }, WIND_RAMP);
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d')!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
        const url = c.toDataURL('image/png');
        const source = safeGetSource(map, SOURCE) as maplibregl.ImageSource | undefined;
        if (source) source.updateImage({ url, coordinates: img.coordinates as any });
        else {
          map.addSource(SOURCE, { type: 'image', url, coordinates: img.coordinates as any });
          // Image sources take no attribution: an empty source carries it while the layer shows
          map.addSource(CREDIT, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: ATTRIBUTION });
          map.addLayer({ id: CREDIT, type: 'circle', source: CREDIT });
          map.addLayer(
            { id: SOURCE, type: 'raster', source: SOURCE, paint: { 'raster-opacity': 0.62, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } },
            beforeId(map)
          );
        }
        shownKey = key;
      }
      for (const id of [SOURCE, CREDIT]) if (safeGetLayer(map, id)) map.setLayoutProperty(id, 'visibility', 'visible');

      // Particles: with the wind when it is on, else with the waves
      const [w, s, e, n] = gridBounds(g);
      const inside = (lon: number, lat: number) => lon >= w && lon <= e && lat >= s && lat <= n;
      if (now.wind) {
        speedScale = 0.11;
        field = (lon, lat) => {
          if (!inside(lon, lat)) return null;
          const u = sample(g, d.u, lon, lat);
          const v = sample(g, d.v, lon, lat);
          return u == null || v == null ? null : [u, v];
        };
      } else {
        const vec = waveVec!;
        speedScale = 0.09;
        field = (lon, lat) => {
          if (!inside(lon, lat)) return null;
          const x = sample(g, vec.x, lon, lat);
          const y = sample(g, vec.y, lon, lat);
          return x == null || y == null ? null : [x, y];
        };
      }
      canvas.style.display = 'block';
      resize();
      start();
      cbRef.current.onData?.(d.time);
    };

    syncRef.current = () => void sync();
    void sync();
    map.once('idle', () => void sync());
    map.on('movestart', onMoveStart);
    map.on('moveend', onMoveEnd);
    map.on('resize', onMoveEnd);
    map.on('mousemove', readout);
    map.getCanvas().addEventListener('mouseleave', clearReadout);

    return () => {
      cancelled = true;
      syncRef.current = null;
      stop();
      canvas.remove();
      map.off('movestart', onMoveStart);
      map.off('moveend', onMoveEnd);
      map.off('resize', onMoveEnd);
      map.off('mousemove', readout);
      map.getCanvas().removeEventListener('mouseleave', clearReadout);
      if (!mapStyleReady(map)) return;
      try {
        for (const id of [SOURCE, CREDIT]) {
          if (safeGetLayer(map, id)) map.removeLayer(id);
          if (safeGetSource(map, id)) map.removeSource(id);
        }
      } catch {
        /* ignore */
      }
    };
  }, [map, apiBase]);

  useEffect(() => {
    syncRef.current?.();
  }, [wind, waves, step]);

  return null;
}
