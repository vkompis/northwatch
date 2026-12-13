'use client';

import React, { useEffect, useState } from 'react';
import axios from 'axios';

export type LiveIncident = {
  id: string;
  type: 'proximity' | 'loiter' | 'infra' | 'spoofing';
  title: string;
  message: string;
  mmsi: string[];
  lon: number;
  lat: number;
  distanceNm?: number;
  speed?: number;
  /** Lingering over infrastructure: minutes so far */
  minutes?: number;
};

type Props = {
  apiBase: string;
  enabled: boolean;
  onFocus?: (incident: LiveIncident) => void;
  className?: string;
};

export default function LiveIncidentsPanel({
  apiBase,
  enabled,
  onFocus,
  className = '',
}: Props) {
  const [items, setItems] = useState<LiveIncident[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      return;
    }
    let cancelled = false;
    async function load() {
      try {
        const { data } = await axios.get(`${apiBase}/api/incidents/live`, {
          timeout: 20000,
        });
        if (!cancelled) {
          setItems(Array.isArray(data?.incidents) ? data.incidents : []);
          setError(null);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Kunne ikke laste');
      }
    }
    load();
    const t = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [apiBase, enabled]);

  if (!enabled) return null;

  const list = (shown: LiveIncident[]) => (
    <ul className="watchlist-list">
      {shown.map((inc) => (
        <li key={inc.id}>
          <button type="button" className="watchlist-open" onClick={() => onFocus?.(inc)}>
            <span className="vs-name">{inc.title}</span>
            <span className="vs-meta">{inc.message}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  const infra = items.filter((i) => i.type === 'infra');
  const spoofing = items.filter((i) => i.type === 'spoofing');
  const stops = items.filter((i) => i.type === 'loiter' || i.type === 'proximity');

  return (
    <div className={`live-incidents ${className}`.trim()}>
      {error && <div className="item hint warn">{error}</div>}
      {!error && (
        <>
          <div className="live-incidents-head">Over kabler og rør</div>
          <div className="item hint">
            Alle skip under 2 kn i 30 min innen 500 m fra en kabel eller rørledning i norske
            farvann (utenom havner)
          </div>
          {infra.length ? list(infra) : <div className="item hint">Ingen nå</div>}
          {spoofing.length > 0 && (
            <>
              <div className="live-incidents-head">Forfalsket GPS</div>
              {list(spoofing)}
            </>
          )}
          <div className="live-incidents-head">Stopp og møter til sjøs</div>
          <div className="item hint">
            Skip av interesse som ligger stille eller er tett inntil et annet skip, hvor som helst
            til sjøs. Møter nærmere land enn 5 km er utelatt, for der ligger skip ofte og venter på
            å komme inn til havn. Dette har ikke noe med kabler å gjøre.
          </div>
          {stops.length ? list(stops.slice(0, 12)) : <div className="item hint">Ingen nå</div>}
        </>
      )}
    </div>
  );
}
