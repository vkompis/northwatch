'use client';

import type { SpoofReason, VesselFeatureProps } from '@svalmap/ui';

type Spoofed = { mmsi: string; name: string; why: SpoofReason | null };

/** Ships the spoofing checks flagged, each with its newest finding, newest first */
export function spoofedShips(vessels: VesselFeatureProps[]): Spoofed[] {
  const out: Spoofed[] = [];
  for (const v of vessels) {
    if (!v.spoofing) continue;
    let reasons: SpoofReason[] = [];
    try {
      reasons = v.spoofingWhy ? JSON.parse(v.spoofingWhy) : [];
    } catch {
      /* ignore */
    }
    const why = reasons.reduce<SpoofReason | null>(
      (best, r) => (!best || Date.parse(r.at) > Date.parse(best.at) ? r : best),
      null
    );
    out.push({ mmsi: v.mmsi, name: v.name || `MMSI ${v.mmsi}`, why });
  }
  const at = (s: Spoofed) => (s.why ? Date.parse(s.why.at) || 0 : 0);
  return out.sort((a, b) => at(b) - at(a));
}

function ago(iso: string): string {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(min)) return '';
  if (min < 1) return 'nå nettopp';
  if (min < 60) return `for ${min} min siden`;
  const h = Math.round(min / 60);
  return h < 48 ? `for ${h} t siden` : `for ${Math.round(h / 24)} d siden`;
}

/** The list under the Aktivitet switch that shows only ships with possible AIS spoofing */
export default function SpoofedShipsPanel({
  ships,
  onOpen,
}: {
  ships: Spoofed[];
  onOpen: (mmsi: string) => void;
}) {
  return (
    <div className="live-incidents">
      <div className="item hint">
        Kartet viser bare disse skipene så lenge bryteren er på. Slå den av for å få tilbake skipene
        du viste før.
      </div>
      {ships.length ? (
        <ul className="watchlist-list">
          {ships.map((s) => (
            <li key={s.mmsi}>
              <button type="button" className="watchlist-open" onClick={() => onOpen(s.mmsi)}>
                <span className="vs-name">{s.name}</span>
                {s.why && (
                  <span className="vs-meta">
                    {s.why.text} · {ago(s.why.at)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="item hint">Ingen nå</div>
      )}
    </div>
  );
}
