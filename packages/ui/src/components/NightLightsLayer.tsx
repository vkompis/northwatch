'use client';

import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { useMap } from '../hooks/useMap';
import { mapStyleReady, safeGetLayer, safeGetSource } from '../utils/mapSafe';
import { TILE, nightLightsDay, nightLightsTileUrl, visibleRects } from '../utils/nightLights';

const ID = 'nightlights';
const PROTOCOL = 'nightlights';

let emptyPng: Promise<ArrayBuffer> | null = null;
/** A transparent tile for the places outside the boxes */
function transparentTile(): Promise<ArrayBuffer> {
  emptyPng ??= new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    canvas.toBlob((b) => (b ? b.arrayBuffer().then(resolve, reject) : reject(new Error('no blob'))), 'image/png');
  });
  return emptyPng;
}

/** Fetches a GIBS tile and clears everything outside the boxes */
async function clippedTile(day: string, z: number, x: number, y: number, signal: AbortSignal): Promise<ArrayBuffer> {
  const rects = visibleRects(z, x, y);
  if (!rects.length) return transparentTile();
  const res = await fetch(nightLightsTileUrl(day, z, x, y), { signal });
  // No picture for this tile (GIBS answers 400 or 404 outside its data)
  if (!res.ok) return transparentTile();
  const image = await createImageBitmap(await res.blob());
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0, TILE, TILE);
  image.close();
  const whole = rects.length === 1 && rects[0][2] >= TILE && rects[0][3] >= TILE;
  if (!whole) {
    // One fill of all the boxes: "destination-in" keeps only what each fill covers, so
    // filling them one by one would keep only where they overlap
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    for (const [rx, ry, rw, rh] of rects) ctx.rect(rx, ry, rw, rh);
    ctx.fill();
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('could not encode tile');
  return blob.arrayBuffer();
}

let protocolAdded = false;
function addProtocol() {
  if (protocolAdded) return;
  protocolAdded = true;
  // nightlights://<day>/<z>/<x>/<y>
  maplibregl.addProtocol(PROTOCOL, (params, callback) => {
    const controller = new AbortController();
    const [day, z, x, y] = params.url.replace(`${PROTOCOL}://`, '').split('/');
    clippedTile(day, Number(z), Number(x), Number(y), controller.signal)
      .then((buf) => callback(null, buf, null, null))
      .catch((e) => {
        if (e?.name !== 'AbortError') callback(e);
      });
    return { cancel: () => controller.abort() };
  });
}

/** Above the water and the seabed relief, under the traffic density, coastlines, roads and names */
function beforeId(map: maplibregl.Map): string | undefined {
  const layers = map.getStyle()?.layers || [];
  return (
    layers.find((l) => l.id.startsWith('vessel-density-')) ??
    layers.find((l) => l.id === 'water-line') ??
    layers.find((l) => l.type === 'symbol')
  )?.id;
}

/**
 * Lights at night from VIIRS on NOAA-20 (NASA GIBS, "At Sensor Radiance"), for the last full
 * day: towns, fishing fleets with lights, gas flares and lit installations. Drawn only over
 * the North Atlantic and the Arctic Ocean. In the midnight sun there is no night to see.
 */
export default function NightLightsLayer({ visible = false }: { visible?: boolean }) {
  const map = useMap();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const syncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;

    const sync = () => {
      if (cancelled || !mapStyleReady(map)) return;
      // Added the first time it is switched on, so no tile is fetched for a hidden layer
      if (!safeGetSource(map, ID) && visibleRef.current) {
        addProtocol();
        map.addSource(ID, {
          type: 'raster',
          tiles: [`${PROTOCOL}://${nightLightsDay()}/{z}/{x}/{y}`],
          tileSize: TILE,
          maxzoom: 8,
          // Nothing south of the boxes is asked for
          bounds: [-180, 54, 180, 85.0511],
          attribution:
            'Nattlys: <a href="https://www.earthdata.nasa.gov/data/tools/gibs" target="_blank" rel="noopener">NASA GIBS</a> (VIIRS, NOAA-20)',
        });
        map.addLayer({ id: ID, type: 'raster', source: ID, paint: { 'raster-opacity': 0.92 } }, beforeId(map));
      }
      if (safeGetLayer(map, ID)) map.setLayoutProperty(ID, 'visibility', visibleRef.current ? 'visible' : 'none');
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
        if (safeGetLayer(map, ID)) map.removeLayer(ID);
        if (safeGetSource(map, ID)) map.removeSource(ID);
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
