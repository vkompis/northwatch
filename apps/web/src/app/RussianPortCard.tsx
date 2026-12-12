'use client';

import { useEffect, useState } from 'react';
import {
  RUSSIAN_PORT_COLOURS,
  RUSSIAN_PORT_KIND_LABEL,
  copernicusDayUrl,
  latestImageDay,
  zoomForMetresPerPixel,
  SENTINEL1_LAYER_ID,
  type Imagery,
  type RussianPort,
} from '@svalmap/ui';

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** undefined: still looking; null: none in the last 60 days; 'error': the catalogue did not answer */
type Found = string | null | undefined | 'error';

const LINK_TEXT: Record<Imagery, string> = {
  'sentinel-1': 'Siste radarbilde (Sentinel-1)',
  'sentinel-2': 'Siste skyfrie bilde (Sentinel-2)',
};
const NONE_TEXT: Record<Imagery, string> = {
  'sentinel-1': 'Ingen radarbilder siste 60 dager',
  'sentinel-2': 'Ingen skyfrie bilder siste 60 dager',
};

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Google Maps satellite view at the port, as close as the Copernicus links */
function googleMapsUrl(port: RussianPort): string {
  const params = new URLSearchParams({
    api: '1',
    map_action: 'map',
    center: `${port.lat.toFixed(5)},${port.lon.toFixed(5)}`,
    zoom: String(portZoom(port)),
    basemap: 'satellite',
  });
  return `https://www.google.com/maps/@?${params}`;
}

/** Google Earth on the web, looking straight down from about 4 km (airfields and Varandey: higher) */
function googleEarthUrl(port: RussianPort): string {
  const distance = port.zoom == null ? 4000 : port.zoom < 12 ? 40000 : port.zoom < 13 ? 12000 : 4000;
  return `https://earth.google.com/web/@${port.lat.toFixed(5)},${port.lon.toFixed(5)},0a,${distance}d,35y,0h,0t,0r`;
}

/** Close enough that Copernicus Browser's scale bar reads about 300 m */
const portZoom = (port: RussianPort) => port.zoom ?? zoomForMetresPerPixel(port.lat);

/** Copernicus Browser at the port without a date, for when the catalogue did not answer */
function anyDayUrl(kind: Imagery, port: RussianPort): string {
  const params = new URLSearchParams({
    zoom: String(portZoom(port)),
    lat: port.lat.toFixed(5),
    lng: port.lon.toFixed(5),
    themeId: 'DEFAULT-THEME',
    datasetId: kind === 'sentinel-1' ? 'S1_CDAS_IW_VVVH' : 'S2_L2A_CDAS',
    layerId: kind === 'sentinel-1' ? SENTINEL1_LAYER_ID : '1_TRUE_COLOR',
  });
  return `https://browser.dataspace.copernicus.eu/?${params}`;
}

/**
 * Card for a Russian port: what it is, and links to the newest Sentinel-1 radar and clear
 * Sentinel-2 image of it, looked up in the Copernicus catalogue when the card opens.
 */
export default function RussianPortCard({ port }: { port: RussianPort }) {
  const [found, setFound] = useState<Record<Imagery, Found>>({ 'sentinel-1': undefined, 'sentinel-2': undefined });

  useEffect(() => {
    setFound({ 'sentinel-1': undefined, 'sentinel-2': undefined });
    const controller = new AbortController();
    for (const kind of ['sentinel-1', 'sentinel-2'] as const) {
      latestImageDay(kind, port.lon, port.lat, { signal: controller.signal })
        .then((day) => setFound((f) => ({ ...f, [kind]: day })))
        .catch((e) => {
          if (e?.name !== 'AbortError') setFound((f) => ({ ...f, [kind]: 'error' }));
        });
    }
    return () => controller.abort();
  }, [port]);

  const link = (kind: Imagery) => {
    const day = found[kind];
    if (day === undefined) return <div className="row muted">Søker etter siste {kind === 'sentinel-1' ? 'radarbilde' : 'optiske bilde'}…</div>;
    if (day === null) return <div className="row muted">{NONE_TEXT[kind]}</div>;
    if (day === 'error') {
      return (
        <a className="panel-link" href={anyDayUrl(kind, port)} {...ext}>
          {kind === 'sentinel-1' ? 'Sentinel-1-radarbilder' : 'Sentinel-2-bilder'} av havnen ↗
        </a>
      );
    }
    return (
      <a className="panel-link" href={copernicusDayUrl(kind, port.lon, port.lat, day, portZoom(port))} {...ext}>
        {LINK_TEXT[kind]} · {dayLabel(day)} ↗
      </a>
    );
  };

  return (
    <>
      <div
        className="head"
        data-kicker={
          port.kind === 'air'
            ? 'Russisk militærflyplass'
            : port.kind === 'army'
              ? 'Russisk hærbase'
              : port.yard
                ? 'Russisk verft'
                : port.kind === 'naval'
                  ? 'Russisk marinebase'
                  : 'Russisk havn'
        }
        style={{ ['--kind' as string]: RUSSIAN_PORT_COLOURS[port.kind] } as React.CSSProperties}
      >
        {port.name}
        <div className="country" style={{ marginTop: 6 }}>
          {RUSSIAN_PORT_KIND_LABEL[port.kind]} · {port.sea ?? port.region}
        </div>
        {port.occupied && (
          <div className="country" style={{ marginTop: 6 }}>
            I Ukraina, okkupert av Russland
          </div>
        )}
      </div>
      <div className="body">
        <div className="row">{port.note}</div>
        <div className="row">
          <span className="k">Posisjon:</span>
          <span className="v">
            {port.lat.toFixed(3)}° N, {port.lon.toFixed(3)}° Ø
          </span>
        </div>
        <div className="port-images">
          {link('sentinel-1')}
          {link('sentinel-2')}
          <a className="panel-link" href={googleMapsUrl(port)} {...ext}>
            Google Maps, satellitt ↗
          </a>
          <a className="panel-link" href={googleEarthUrl(port)} {...ext}>
            Google Earth ↗
          </a>
          {port.webcam && (
            <a className="panel-link" href={port.webcam.url} {...ext}>
              {port.webcam.label} ↗
            </a>
          )}
        </div>
        <div className="row muted">
          Bilder: Copernicus Sentinel (ESA), Google{port.webcam ? `, ${port.webcam.source}` : ''}. Posisjoner: Wikidata og OpenStreetMap.
        </div>
      </div>
    </>
  );
}
