'use client';

import PointFeedLayer from './PointFeedLayer';
import { seismicCollection, seismicKindLabel, seismicUrl, SEISMIC_DAYS } from '../utils/seismic';
import { SEISMIC_SYMBOLS } from '../utils/mapSymbols';
import { feedCard, utcWhen } from '../utils/feedCard';

const byKind = (key: 'color' | 'opacity' | 'stroke' | 'strokeWidth') => [
  'match',
  ['get', 'kind'],
  'explosion',
  SEISMIC_SYMBOLS.explosion[key],
  'other',
  SEISMIC_SYMBOLS.other[key],
  SEISMIC_SYMBOLS.earthquake[key],
];

const titleCase = (s: unknown) => String(s ?? '').toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

function card(p: any, pinned: boolean): string {
  const sym = SEISMIC_SYMBOLS[p.kind as keyof typeof SEISMIC_SYMBOLS] ?? SEISMIC_SYMBOLS.earthquake;
  const mag = p.mag == null ? '' : Number(p.mag).toFixed(1).replace('.', ',');
  return feedCard({
    symbol: sym,
    title: mag ? `M ${mag} · ${seismicKindLabel(p.evtype)}` : seismicKindLabel(p.evtype),
    meta: titleCase(p.region),
    stats: [
      ['Styrke', mag ? `${mag}${p.magType ? ` ${p.magType}` : ''}` : '–'],
      ['Dybde', p.depthKm == null ? '–' : `${Math.round(Number(p.depthKm))} km`],
    ],
    rows: [
      ['Tid', utcWhen(p.time)],
      ['Kilde', p.agency ? `${p.agency} via EMSC` : 'EMSC'],
    ],
    link: pinned && p.id
      ? { href: `https://www.seismicportal.eu/eventdetails.html?unid=${encodeURIComponent(p.id)}`, text: 'Se hendelsen hos EMSC ↗' }
      : undefined,
  });
}

/**
 * Earthquakes and explosions the last 30 days in the North Atlantic and the Arctic Ocean, from
 * EMSC (utils/seismic.ts). Explosions stand out in white; larger events are drawn larger.
 */
export default function SeismicLayer({ visible = false, onData }: { visible?: boolean; onData?: (n: number) => void }) {
  return (
    <PointFeedLayer
      id="seismic"
      visible={visible}
      load={async (signal) => seismicCollection(await (await fetch(seismicUrl(), { signal })).json())}
      sortKey={['coalesce', ['get', 'mag'], 0]}
      paint={{
        'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'mag'], 1], 1, 3, 3, 6, 5, 12, 7, 20],
        'circle-color': byKind('color'),
        'circle-opacity': byKind('opacity'),
        'circle-stroke-color': byKind('stroke'),
        'circle-stroke-width': byKind('strokeWidth'),
      }}
      card={card}
      attribution={`Jordskjelv: <a href="https://www.emsc-csem.org/" target="_blank" rel="noopener">EMSC</a>, siste ${SEISMIC_DAYS} dager`}
      refreshMs={15 * 60_000}
      onData={onData}
    />
  );
}

