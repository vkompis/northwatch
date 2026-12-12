'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import {
  compass,
  fieldImage,
  gridBounds,
  gridKey,
  loadWeatherAt,
  nearestWeatherTime,
  sample,
  sampleWeighted,
  coastFade,
  WAVE_RAMP,
  waveVectors,
  WIND_RAMP,
  windFrom,
  type WeatherData,
  type WeatherGridSpec,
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

/** East and north parts of the motion at a point (for waves also the height, m), or null */
type Field = (lon: number, lat: number) => [number, number, number?] | null;

/*
 * Two kinds of particles. Wind: short streaks with a fading tail, moving with the wind, so
 * strong wind gives fast, long and bright streaks and calm gives faint, almost still ones.
 * Waves: small curved crests across the way the waves go, drifting slowly (faster with a
 * longer period), a little longer in high seas, fading in and out without a tail.
 */
const WIND = { pxPerMs: 0.075, fade: 0.94, life: [50, 110], perPx: 220, max: 5000 } as const;
const WAVES = { pxPerS: 0.013, life: [90, 220], perPx: 650, max: 2600 } as const;
/** Streak brightness by wind speed, m/s */
const WIND_BANDS: [number, string][] = [
  [4, 'rgba(255,255,255,0.32)'],
  [9, 'rgba(255,255,255,0.58)'],
  [Infinity, 'rgba(255,255,255,0.88)'],
];
const CREST_ALPHA = ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.5)', 'rgba(255,255,255,0.8)'];
/**
 * Crests only at sea. The wave grid is 0.5°, and a point counts as having waves if one of its
 * four corners does, which reaches tens of kilometres inland. So crests also need this much of
 * the grid weight (the colour fades out around the same place), and they must lie on the
 * basemap's own water.
 */
const CREST_MIN_SEA_WEIGHT = 0.5;
const WATER_LAYER = 'water-fill';
/** Water mask pixels per CSS pixel */
const MASK_SCALE = 0.5;

export type WeatherReadout = { text: string } | null;
/** A moment on the ship timeline: where the ship was then, and the grid around its track */
export type WeatherAt = { t: number; lon: number; lat: number; grid: WeatherGridSpec };
export type WeatherShown = { time: string; fromTimeline: boolean } | null;

/** After the timeline lets go, wait this long before going back to the forecast */
const TIMELINE_HOLD_MS = 800;

const shortWhen = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' })} ${d.toISOString().slice(11, 16)} UTC`;
};

/**
 * Wind and waves like the weather sites draw them: a colour field (wave height when waves are
 * on, else wind speed) and particles that drift with the wind (or, with only waves on, with the
 * waves). The forecast comes from the grid the API packs (scripts-runner/weather.ts), fetched
 * per step the first time it is shown. While the ship timeline points at a moment (`at`), the
 * layer shows the weather around the track at that time instead, fetched from ERDDAP in the
 * browser one request at a time, and the readout gives the weather at the ship. Otherwise
 * `onReadout` gets the values under the mouse.
 */
export default function WeatherLayer({
  wind = false,
  waves = false,
  step = 0,
  at = null,
  onData,
  onReadout,
}: {
  wind?: boolean;
  waves?: boolean;
  step?: WeatherStep;
  at?: WeatherAt | null;
  /** The time the shown weather is valid for, or null when off or failed */
  onData?: (shown: WeatherShown) => void;
  onReadout?: (r: WeatherReadout) => void;
}) {
  const map = useMap();
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL as string) || 'http://localhost:8787';
  const stateRef = useRef({ wind, waves, step });
  stateRef.current = { wind, waves, step };
  const cbRef = useRef({ onData, onReadout });
  cbRef.current = { onData, onReadout };
  const syncRef = useRef<(() => void) | null>(null);
  const shipRef = useRef<(() => void) | null>(null);
  /** The timeline moment the layer follows; held a moment after the timeline lets go */
  const atRef = useRef<WeatherAt | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cache = new Map<number, Promise<WeatherData>>();
    const pastCache = new Map<string, Promise<WeatherData>>();
    let pastBusy = false;
    let data: WeatherData | null = null;
    let fromTimeline = false;
    let overMap = false;
    let waveVec: { x: (number | null)[]; y: (number | null)[] } | null = null;
    let shownKey = '';
    let field: Field | null = null;
    let mode: 'wind' | 'waves' = 'wind';
    // Where the basemap draws water in the current view, for the wave crests. 'none' when the
    // style has no water layer (crests are then drawn everywhere), 'pending' until it is built.
    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
    let seaMask: Uint8Array | null = null;
    let maskW = 0;
    let maskH = 0;
    let maskState: 'none' | 'pending' | 'ready' = 'none';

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
    let lives = new Uint16Array(0);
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
      const kind = mode === 'wind' ? WIND : WAVES;
      const n = Math.min(kind.max, Math.round((W * H) / kind.perPx));
      xs = new Float32Array(n);
      ys = new Float32Array(n);
      ages = new Uint16Array(n);
      lives = new Uint16Array(n);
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
    /** Whether a screen point is on the basemap's water; true when there is no mask */
    const atSea = (x: number, y: number) => {
      if (maskState !== 'ready' || !seaMask) return true;
      const mx = Math.floor(x * MASK_SCALE);
      const my = Math.floor(y * MASK_SCALE);
      return mx >= 0 && my >= 0 && mx < maskW && my < maskH && seaMask[my * maskW + mx] === 1;
    };
    const spawn = (i: number, anyAge = false) => {
      const [lo, hi] = (mode === 'wind' ? WIND : WAVES).life;
      xs[i] = Math.random() * W;
      ys[i] = Math.random() * H;
      // Crests start at sea; a few tries, so a view that is mostly land still gets some
      for (let t = 0; mode === 'waves' && t < 6 && !atSea(xs[i], ys[i]); t++) {
        xs[i] = Math.random() * W;
        ys[i] = Math.random() * H;
      }
      lives[i] = lo + Math.floor(Math.random() * (hi - lo));
      ages[i] = anyAge ? Math.floor(Math.random() * lives[i]) : 0;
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

    const windFrame = (f: Field) => {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = `rgba(0,0,0,${WIND.fade})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 1.2 * dpr;
      ctx.lineCap = 'round';
      const paths = WIND_BANDS.map(() => new Path2D());
      for (let i = 0; i < xs.length; i++) {
        if (ages[i]++ > lives[i]) {
          spawn(i);
          continue;
        }
        const [lon, lat] = lonLat(xs[i], ys[i]);
        const v = f(lon, lat);
        if (!v) {
          spawn(i);
          continue;
        }
        const nx = xs[i] + v[0] * WIND.pxPerMs;
        const ny = ys[i] - v[1] * WIND.pxPerMs;
        if (nx < 0 || ny < 0 || nx > W || ny > H) {
          spawn(i);
          continue;
        }
        const speed = Math.hypot(v[0], v[1]);
        const band = WIND_BANDS.findIndex(([max]) => speed < max);
        paths[band].moveTo(xs[i] * dpr, ys[i] * dpr);
        paths[band].lineTo(nx * dpr, ny * dpr);
        xs[i] = nx;
        ys[i] = ny;
      }
      paths.forEach((p, b) => {
        ctx.strokeStyle = WIND_BANDS[b][1];
        ctx.stroke(p);
      });
    };

    /** The water in view as a bitmap, drawn from the basemap's rendered water polygons */
    const buildSeaMask = () => {
      if (cancelled || mode !== 'waves' || moving || !W || !H) return;
      if (!safeGetLayer(map, WATER_LAYER)) {
        maskState = 'none';
        return;
      }
      maskW = Math.max(1, Math.round(W * MASK_SCALE));
      maskH = Math.max(1, Math.round(H * MASK_SCALE));
      maskCanvas.width = maskW;
      maskCanvas.height = maskH;
      maskCtx.clearRect(0, 0, maskW, maskH);
      maskCtx.fillStyle = '#000';
      const toPx = (lon: number, lat: number): [number, number] => {
        if (view.flat) {
          return [
            ((lon - view.w) / (view.e - view.w)) * maskW,
            ((view.yN - mercY(Math.max(-85.05, Math.min(85.05, lat)))) / (view.yN - view.yS)) * maskH,
          ];
        }
        const p = map.project([lon, lat]);
        return [p.x * MASK_SCALE, p.y * MASK_SCALE];
      };
      let features: maplibregl.MapGeoJSONFeature[] = [];
      try {
        features = map.queryRenderedFeatures({ layers: [WATER_LAYER] });
      } catch {
        maskState = 'none';
        return;
      }
      for (const f of features) {
        const g = f.geometry as any;
        const polygons: number[][][][] = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
        // One fill per polygon: its islands stay holes, and the overlapping pieces of
        // neighbouring tiles add up instead of cancelling out
        for (const rings of polygons) {
          const path = new Path2D();
          for (const ring of rings) {
            ring.forEach(([lon, lat], k) => {
              const [x, y] = toPx(lon, lat);
              if (k) path.lineTo(x, y);
              else path.moveTo(x, y);
            });
            path.closePath();
          }
          maskCtx.fill(path, 'evenodd');
        }
      }
      const alpha = maskCtx.getImageData(0, 0, maskW, maskH).data;
      seaMask = new Uint8Array(maskW * maskH);
      for (let i = 0; i < seaMask.length; i++) seaMask[i] = alpha[i * 4 + 3] > 127 ? 1 : 0;
      maskState = 'ready';
      // Crests placed before the mask that landed ashore start again at sea, mid-life
      for (let i = 0; i < xs.length; i++) if (!atSea(xs[i], ys[i])) spawn(i, true);
    };
    /** Build the mask once the view's tiles are in */
    const requestSeaMask = () => {
      if (mode !== 'waves') return;
      maskState = safeGetLayer(map, WATER_LAYER) ? 'pending' : 'none';
      if (maskState === 'none') return;
      if (map.areTilesLoaded()) buildSeaMask();
      else map.once('idle', buildSeaMask);
    };

    const waveFrame = (f: Field) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Nothing until the water is known, rather than crests over land for a moment
      if (maskState === 'pending') return;
      ctx.lineWidth = 1.3 * dpr;
      ctx.lineCap = 'round';
      const paths = CREST_ALPHA.map(() => new Path2D());
      for (let i = 0; i < xs.length; i++) {
        if (ages[i]++ > lives[i]) {
          spawn(i);
          continue;
        }
        if (!atSea(xs[i], ys[i])) {
          spawn(i);
          continue;
        }
        const [lon, lat] = lonLat(xs[i], ys[i]);
        const v = f(lon, lat);
        const period = v ? Math.hypot(v[0], v[1]) : 0;
        if (!v || period < 0.5) {
          spawn(i);
          continue;
        }
        // Screen direction the waves go, and the crest across it
        const dx = v[0] / period;
        const dy = -v[1] / period;
        xs[i] += dx * period * WAVES.pxPerS;
        ys[i] += dy * period * WAVES.pxPerS;
        const half = (3 + Math.min(v[2] ?? 1, 10) * 0.45) * dpr;
        const cx = xs[i] * dpr;
        const cy = ys[i] * dpr;
        const fade = Math.sin((Math.PI * ages[i]) / lives[i]);
        const p = paths[fade < 0.35 ? 0 : fade < 0.7 ? 1 : 2];
        p.moveTo(cx + dy * half, cy - dx * half);
        p.quadraticCurveTo(cx + dx * half * 0.55, cy + dy * half * 0.55, cx - dy * half, cy + dx * half);
      }
      paths.forEach((p, b) => {
        ctx.strokeStyle = CREST_ALPHA[b];
        ctx.stroke(p);
      });
      // Cut what reaches over the shore
      if (maskState === 'ready') {
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(maskCanvas, 0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'source-over';
      }
    };

    const tick = () => {
      frame = 0;
      if (cancelled || !field || moving) return;
      if (mode === 'wind') windFrame(field);
      else waveFrame(field);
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
      requestSeaMask();
      start();
    };

    /** "Vind 12 m/s fra sørvest · Bølger 3,1 m fra vest, 9 s" at a point, or null */
    const valuesAt = (lng: number, lat: number): string | null => {
      if (!data) return null;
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
      return parts.length ? parts.join(' · ') : null;
    };
    /** The weather at the ship at the timeline's moment, when the mouse is not over the map */
    const shipReadout = () => {
      if (overMap) return;
      const a = atRef.current;
      const text = a && data && fromTimeline && field ? valuesAt(a.lon, a.lat) : null;
      cbRef.current.onReadout?.(text && data ? { text: `Ved skipet ${shortWhen(data.time)}: ${text}` } : null);
    };
    const readout = (e: maplibregl.MapMouseEvent) => {
      overMap = true;
      if (!data || !field) return;
      const { lng, lat } = e.lngLat.wrap();
      const text = valuesAt(lng, lat);
      cbRef.current.onReadout?.(text ? { text: fromTimeline ? `${shortWhen(data.time)}: ${text}` : text } : null);
    };
    const clearReadout = () => {
      overMap = false;
      shipReadout();
    };

    const load = (s: number) => {
      let p = cache.get(s);
      if (!p) {
        // Asks the server each time (an unchanged file costs a 304), so a failed answer the
        // browser kept, or the last run's forecast, is not shown after a new one is out
        p = fetch(`${apiBase}/api/weather/${s}`, { cache: 'no-cache' }).then(async (r) => {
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
      cbRef.current.onReadout?.(null);
      cbRef.current.onData?.(null);
    };

    const sync = async () => {
      if (cancelled || !mapStyleReady(map)) return;
      const st = stateRef.current;
      if (!st.wind && !st.waves) return hide();
      // What should show: the timeline's moment, else the forecast step
      const wanted = () => {
        const a = atRef.current;
        return a ? `past|${nearestWeatherTime(a.t)}|${gridKey(a.grid)}` : `step|${stateRef.current.step}`;
      };
      const want = wanted();
      const a = atRef.current;
      let d: WeatherData;
      try {
        if (a) {
          let p = pastCache.get(want);
          if (!p) {
            // One past moment at a time; the newest wanted one loads when this is done
            if (pastBusy) return;
            pastBusy = true;
            const loading = loadWeatherAt(nearestWeatherTime(a.t), a.grid);
            p = loading;
            pastCache.set(want, loading);
            if (pastCache.size > 40) pastCache.delete(pastCache.keys().next().value as string);
            loading
              .catch(() => pastCache.delete(want))
              .finally(() => {
                pastBusy = false;
                if (!cancelled) void sync();
              });
          }
          d = await p;
        } else {
          d = await load(st.step);
        }
      } catch (e) {
        console.warn('[weather] load failed', e);
        if (!a) hide();
        return;
      }
      const now = stateRef.current;
      // While the timeline plays, the moment moves on before a load is done: show the newest
      // loaded moment for the same track anyway (the next one is already on its way)
      const stillFits =
        wanted() === want || (!!a && !!atRef.current && gridKey(atRef.current.grid) === gridKey(a.grid));
      if (cancelled || !mapStyleReady(map) || !stillFits || (!now.wind && !now.waves)) return;
      data = d;
      fromTimeline = !!a;
      waveVec = waveVectors(d);
      const g = d.grid;
      const colourWaves = now.waves;
      const key = `${d.time}|${gridKey(g)}|${colourWaves ? 'waves' : 'wind'}`;
      if (key !== shownKey) {
        const width = Math.min(1024, Math.max(256, g.nx * 8));
        const img = colourWaves
          ? fieldImage(
              g,
              (lon, lat) => {
                const r = sampleWeighted(g, d.hs, lon, lat);
                return r ? [r.value, coastFade(r.weight)] : null;
              },
              WAVE_RAMP,
              width
            )
          : fieldImage(g, (lon, lat) => {
              const u = sample(g, d.u, lon, lat);
              const v = sample(g, d.v, lon, lat);
              return u == null || v == null ? null : Math.hypot(u, v);
            }, WIND_RAMP, width);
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
      const nextMode = now.wind ? 'wind' : 'waves';
      if (nextMode !== mode) {
        mode = nextMode;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      if (now.wind) {
        field = (lon, lat) => {
          if (!inside(lon, lat)) return null;
          const u = sample(g, d.u, lon, lat);
          const v = sample(g, d.v, lon, lat);
          return u == null || v == null ? null : [u, v];
        };
      } else {
        const vec = waveVec!;
        field = (lon, lat) => {
          if (!inside(lon, lat)) return null;
          const x = sampleWeighted(g, vec.x, lon, lat);
          if (!x || x.weight < CREST_MIN_SEA_WEIGHT) return null;
          const y = sample(g, vec.y, lon, lat);
          return y == null ? null : [x.value, y, sample(g, d.hs, lon, lat) ?? 1];
        };
      }
      canvas.style.display = 'block';
      resize();
      requestSeaMask();
      start();
      cbRef.current.onData?.({ time: d.time, fromTimeline });
      if (fromTimeline) shipReadout();
      else if (!overMap) cbRef.current.onReadout?.(null);
    };

    syncRef.current = () => void sync();
    shipRef.current = shipReadout;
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
      shipRef.current = null;
      stop();
      canvas.remove();
      map.off('movestart', onMoveStart);
      map.off('moveend', onMoveEnd);
      map.off('resize', onMoveEnd);
      map.off('idle', buildSeaMask);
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

  // Follow the timeline: a new three-hour slot or track loads; within one, the ship readout moves
  const atSlot = at ? `${nearestWeatherTime(at.t)}|${gridKey(at.grid)}` : '';
  const prevSlot = useRef('');
  useEffect(() => {
    if (!at) {
      if (!atRef.current) return;
      const timer = setTimeout(() => {
        atRef.current = null;
        prevSlot.current = '';
        syncRef.current?.();
      }, TIMELINE_HOLD_MS);
      return () => clearTimeout(timer);
    }
    atRef.current = at;
    if (atSlot !== prevSlot.current) {
      prevSlot.current = atSlot;
      syncRef.current?.();
    } else {
      shipRef.current?.();
    }
  }, [at, atSlot]);

  return null;
}
