'use client';

import PointFeedLayer from './PointFeedLayer';
import { RADIATION_URL, radiationCollection } from '../utils/radiation';
import { RADIATION_SYMBOLS } from '../utils/mapSymbols';
import { feedCard, utcWhen } from '../utils/feedCard';

const LEVEL_LABEL: Record<string, string> = { normal: 'Normal', raised: 'Forhøyet', high: 'Høy' };

const byLevel = (key: 'color' | 'opacity' | 'stroke' | 'strokeWidth') => [
  'match',
  ['get', 'level'],
  'high',
  RADIATION_SYMBOLS.high[key],
  'raised',
  RADIATION_SYMBOLS.raised[key],
  RADIATION_SYMBOLS.normal[key],
];

function card(p: any): string {
  const dose = Number(p.dose);
  return feedCard({
    symbol: RADIATION_SYMBOLS[p.level as keyof typeof RADIATION_SYMBOLS] ?? RADIATION_SYMBOLS.normal,
    title: String(p.name || 'Målestasjon'),
    meta: 'Strålingsmåler · STUK, Finland',
    stats: [
      ['Doserate', Number.isFinite(dose) ? `${dose.toFixed(3).replace('.', ',')} µSv/t` : '–'],
      ['Nivå', LEVEL_LABEL[p.level] ?? '–'],
    ],
    rows: [['Målt', `${utcWhen(p.time)} (snitt 10 min)`]],
    note: 'Normalt 0,05–0,3 µSv/t. STUK varsler fra 0,4 µSv/t; regn og snøsmelting kan gi korte topper.',
  });
}

/**
 * The latest gamma dose rate at STUK's stations in Finland, among them those in Lapland close
 * to the Kola Peninsula (utils/radiation.ts). Green is background, yellow over STUK's alarm
 * level, red over 1 µSv/h. Fetched again every ten minutes while on.
 */
export default function RadiationLayer({ visible = false, onData }: { visible?: boolean; onData?: (n: number) => void }) {
  return (
    <PointFeedLayer
      id="radiation"
      visible={visible}
      load={async (signal) => radiationCollection(await (await fetch(RADIATION_URL, { signal })).text())}
      sortKey={['get', 'dose']}
      paint={{
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.5, 8, 6],
        'circle-color': byLevel('color'),
        'circle-opacity': byLevel('opacity'),
        'circle-stroke-color': byLevel('stroke'),
        'circle-stroke-width': byLevel('strokeWidth'),
      }}
      card={card}
      attribution='Stråling: <a href="https://www.stuk.fi/" target="_blank" rel="noopener">STUK</a> via <a href="https://en.ilmatieteenlaitos.fi/open-data" target="_blank" rel="noopener">FMI åpne data</a> (CC BY 4.0)'
      refreshMs={10 * 60_000}
      onData={onData}
    />
  );
}
