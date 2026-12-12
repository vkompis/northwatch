'use client';

import type { ReactNode } from 'react';
import { AIRCRAFT_PATH, AIRCRAFT_SYMBOL, type AreaSymbol, type DotSymbol, type LineSymbol } from '@svalmap/ui';

/** Small glyphs used as row markers — the same shapes the map draws. */
export function TriangleMarker({ color }: { color: string }) {
  return (
    <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">
      <path d="M0,-5.5 L4.2,4.6 L0,2.6 L-4.2,4.6 Z" fill={color} />
    </svg>
  );
}

export function RingMarker({ color, dashed = false }: { color: string; dashed?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">
      <circle
        r="5.2"
        fill="none"
        stroke={color}
        strokeWidth={dashed ? 1.4 : 1.6}
        strokeDasharray={dashed ? '2 2' : undefined}
      />
    </svg>
  );
}

/** Warning triangle the map draws over sanctioned (red edge) and shadow-fleet (dark edge) ships. */
export function WarningMarker({ edge }: { edge: string }) {
  return (
    <svg width="15" height="13" viewBox="0 0 255.12 225.46" aria-hidden="true">
      <path d="M238.25,208.59L127.56,16.87,16.87,208.59h221.39Z" fill="none" stroke={edge} strokeWidth="33.73" strokeLinejoin="round" />
      <path d="M228.68,203.07L127.56,27.92,26.44,203.07h202.24Z" fill="#fff" />
      <path d="M127.56 79.41v58.93M127.56 174.66v-8.86" stroke="#000" strokeWidth="17" strokeLinecap="round" />
    </svg>
  );
}

/** Map edge colours of the sanction / shadow-fleet badges (public/markers/Circles/*.svg). */
export const SANCTION_EDGE = '#dc0a14';
export const SHADOW_EDGE = '#000a14';

/** Badge the map puts over ships whose master is sanctioned (public/markers/Circles/masterbadge.svg). */
export function MasterMarker() {
  return (
    <svg width="14" height="14" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="27" fill="#fff" stroke="#e8590c" strokeWidth="7" />
      <path d="M13 30c0-7 9-12 19-12s19 5 19 12l-5 4H18z" fill="#0a1118" />
      <rect x="18" y="35.5" width="28" height="5" rx="1" fill="#0a1118" />
      <path d="M19 42h26c-3 5-8 6.5-13 6.5S22 47 19 42z" fill="#0a1118" />
    </svg>
  );
}

/** Star the map puts beside ships on the watchlist (public/markers/Circles/watchstar.svg). */
export function StarMarker() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 3.2l2.6 5.4 5.9.7-4.4 4 1.2 5.9L12 16.3l-5.3 2.9 1.2-5.9-4.4-4 5.9-.7z"
        fill="#E7A54A"
        stroke="#0a1118"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Dashed ring the map draws around ships whose AIS breaks the spoofing rules (public/markers/Circles/spoofring.svg). */
export function SpoofMarker() {
  return (
    <svg width="14" height="14" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="26" fill="none" stroke="#c026d3" strokeWidth="8" strokeDasharray="9 11.42" strokeLinecap="round" />
    </svg>
  );
}

/** Hollow ring for a research ship's last known position (public/markers/Circles/lastseenring.svg). */
export function LastSeenMarker() {
  return (
    <svg width="14" height="14" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="22" fill="none" stroke="#d946ef" strokeWidth="10" />
    </svg>
  );
}

/**
 * A dot drawn like the map draws it: fill and edge with their own opacity, the edge
 * outside the radius as in MapLibre, and an optional faint halo behind. Pass a
 * `symbol` from mapSymbols, or just a colour (and edge) for a solid dot.
 */
export function DotMarker({ color, stroke, symbol }: { color?: string; stroke?: string; symbol?: DotSymbol }) {
  const s: DotSymbol = symbol ?? { color: color ?? '#94a3b8', opacity: 1, stroke, strokeWidth: stroke ? 1.5 : 0 };
  const r = 4;
  const edge = s.stroke ? s.strokeWidth ?? 1.5 : 0;
  const halo = s.halo ? r * 1.55 : 0;
  const half = Math.ceil(Math.max(r + edge, halo) + 0.5);
  return (
    <svg width={half * 2} height={half * 2} viewBox={`${-half} ${-half} ${half * 2} ${half * 2}`} aria-hidden="true">
      {s.halo && <circle r={halo} fill={s.halo.color} fillOpacity={s.halo.opacity} />}
      <circle r={r} fill={s.color} fillOpacity={s.opacity} />
      {edge > 0 && (
        <circle r={r + edge / 2} fill="none" stroke={s.stroke} strokeWidth={edge} strokeOpacity={s.strokeOpacity ?? 1} />
      )}
    </svg>
  );
}

/** The plane the aircraft layer draws, with its dark halo */
export function PlaneMarker({ russian = false }: { russian?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="-1 -1 34 34" aria-hidden="true">
      <path
        d={AIRCRAFT_PATH}
        fill={russian ? AIRCRAFT_SYMBOL.russian : AIRCRAFT_SYMBOL.color}
        stroke={AIRCRAFT_SYMBOL.halo}
        strokeWidth="2"
      />
    </svg>
  );
}

/** EMODnet's own density colours (its VesselDensity style), from under 1 to over 20 hours */
export const DENSITY_COLOURS = ['#20998f', '#00db00', '#ffff00', '#eda113', '#dd3a1b', '#9b1800'];

export function DensityMarker() {
  return (
    <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
      <defs>
        <linearGradient id="density-ramp" x1="0" x2="1" y1="0" y2="0">
          {DENSITY_COLOURS.map((c, i) => (
            <stop key={c} offset={i / (DENSITY_COLOURS.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <rect x="0.5" y="1" width="15" height="8" rx="1.5" fill="url(#density-ramp)" />
    </svg>
  );
}

/** A patch of night sky with a few lights, for the night-lights picture */
export function NightLightsMarker() {
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
      <rect x="0.5" y="0.5" width="13" height="11" rx="1.5" fill="#050505" stroke="#475569" strokeWidth="1" />
      <circle cx="4" cy="4" r="1.1" fill="#fde68a" />
      <circle cx="9.5" cy="3.2" r="0.7" fill="#fef3c7" />
      <circle cx="7" cy="7.5" r="1.4" fill="#fbbf24" />
      <circle cx="11" cy="8.6" r="0.7" fill="#fde68a" />
    </svg>
  );
}

/** A colour ramp, like the wind and wave colours on the map */
export function RampMarker({ ramp }: { ramp: [number, [number, number, number]][] }) {
  const id = `ramp-${ramp.length}-${ramp[ramp.length - 1][1].join('-')}`;
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
          {ramp.map(([, c], i) => (
            <stop key={i} offset={i / (ramp.length - 1)} stopColor={`rgb(${c.join(',')})`} />
          ))}
        </linearGradient>
      </defs>
      <rect x="0.5" y="2" width="13" height="8" rx="1.5" fill={`url(#${id})`} />
      <path d="M2 5.2c2-1.4 4 1.4 6 0s3.5-1 4.5 0M2 8c2-1.4 4 1.4 6 0s3.5-1 4.5 0" stroke="#fff" strokeOpacity="0.85" strokeWidth="0.9" fill="none" />
    </svg>
  );
}

/** A satellite's imaged strip with its dashed ground track and the satellite on it */
export function SatelliteMarker({ color }: { color: string }) {
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
      <rect x="0.5" y="2.5" width="13" height="7" fill={color} fillOpacity="0.18" stroke={color} strokeOpacity="0.5" strokeWidth="0.8" />
      <path d="M0.5 6h13" stroke={color} strokeWidth="1.3" strokeDasharray="2 1.6" />
      <circle cx="7" cy="6" r="2.4" fill={color} stroke="#0f172a" strokeWidth="1" />
    </svg>
  );
}

/** A faint area with a solid outline, like the warning and interference areas on the map */
export function AreaMarker({ color, symbol, dashed = false }: { color?: string; symbol?: AreaSymbol; dashed?: boolean }) {
  const s: AreaSymbol = symbol ?? { fill: color ?? '#94a3b8', fillOpacity: 0.25, line: color ?? '#94a3b8' };
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="12"
        height="10"
        rx="1.5"
        fill={s.fill}
        fillOpacity={s.fillOpacity}
        stroke={s.line}
        strokeWidth="1.5"
        strokeDasharray={dashed ? '3 2' : undefined}
      />
    </svg>
  );
}

/** A line drawn like the map draws it; `symbol.colors` gives one short piece per colour */
export function LineMarker({ color, dashed = false, symbol }: { color?: string; dashed?: boolean; symbol?: LineSymbol }) {
  const s: LineSymbol = symbol ?? { color: color ?? '#94a3b8', width: 1.6, opacity: 1, dash: dashed ? [2.5, 1.9] : undefined };
  const width = Math.min(Math.max(s.width, 1.2), 3);
  const dash = s.dash?.map((d) => d * width).join(' ');
  const colours = s.colors?.length ? s.colors : [s.color];
  const step = 14 / colours.length;
  return (
    <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
      {colours.map((c, i) => (
        <path
          key={c + i}
          d={`M${1 + i * step} 5h${step}`}
          stroke={c}
          strokeWidth={width}
          strokeOpacity={s.opacity}
          strokeDasharray={dash}
        />
      ))}
    </svg>
  );
}

/**
 * One layer per line: marker, what it is, where it comes from, how many, on/off.
 * The checkbox is a real input (styled as a switch) so keyboard and screen readers work.
 */
export default function LayerRow({
  label,
  sub,
  count,
  marker,
  checked,
  onChange,
}: {
  label: string;
  sub?: string;
  count?: number | string | null;
  marker?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="layer-row">
      <span className="layer-marker" aria-hidden>
        {marker}
      </span>
      <span className="layer-label">
        {label}
        {sub && <span className="layer-sub">{sub}</span>}
      </span>
      {count != null && count !== '' && (
        <span className="layer-count">
          {typeof count === 'number' ? count.toLocaleString('nb-NO') : count}
        </span>
      )}
      <input
        type="checkbox"
        role="switch"
        className="layer-switch"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
