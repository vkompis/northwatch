'use client';

import { useEffect, useState } from 'react';
import type { SpoofReason, VesselFeatureProps, VesselTrack } from '@svalmap/ui';
import { openVesselReport } from './vesselReport';
import {
  BASE_PATH,
  HEADER_COLORS,
  SNAPSHOT_MODE,
  formatLatLonDm,
  isRussianResearchVessel,
  loadImagingSatellites,
  navStatusLabel,
  MIN_MOVING_KN,
  nextPasses,
  SAT_FAMILY,
  type SatellitePass,
  type ShipMotion,
  shipTypeLabel,
} from '@svalmap/ui';
import { MasterMarker, SANCTION_EDGE, SHADOW_EDGE, SpoofMarker, TriangleMarker, WarningMarker } from './LayerRow';

const FEED_NAMES: Record<string, string> = {
  aisstream: 'AISStream',
  barentswatch: 'BarentsWatch',
  bw: 'BarentsWatch',
  digitraffic: 'Digitraffic (finske kyststasjoner)',
};

/** "aisstream+digitraffic" → "AISStream + Digitraffic (…)" */
function sourceLabel(source: string | null | undefined): string {
  if (!source) return 'søk (ikke i sanntidsdata)';
  if (source === 'gfw') return 'Global Fishing Watch (siste kjente posisjon)';
  return source
    .split('+')
    .map((p) => FEED_NAMES[p] || p)
    .join(' + ');
}

function ago(iso: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return '';
  const min = Math.round((Date.now() - t) / 60_000);
  if (min < 1) return 'nå nettopp';
  if (min < 60) return `for ${min} min siden`;
  const h = Math.round(min / 60);
  return h < 48 ? `for ${h} t siden` : `for ${Math.round(h / 24)} d siden`;
}

function utc(iso: string | null): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** One entry on a sanctions / GUR list, as /api/sanctions/lookup returns it. */
type Listing = {
  kind: 'sanction' | 'shadow' | 'gur' | 'master' | 'fleetleaks';
  source: string;
  title: string;
  programmes: string[];
  detail: string | null;
  listedName: string | null;
  listedImo: string | null;
  listedMmsi: string | null;
  since: string | null;
  url: string | null;
  urlLabel: string | null;
  matchedBy: ('imo' | 'mmsi')[];
};

const sameName = (a: string, b: string) =>
  a.toUpperCase().replace(/[^A-Z0-9]/g, '') === b.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Matched on MMSI only, but listed under another IMO or name: the MMSI may have been reused. */
function mmsiOnlyMismatch(l: Listing, v: VesselFeatureProps): boolean {
  if (l.matchedBy.includes('imo')) return false;
  if (l.listedImo && v.imo && l.listedImo !== v.imo) return true;
  return !!(l.listedName && v.name && !sameName(l.listedName, v.name));
}

/** Live evidence (on the ship's map record) and what its track showed, newest first, once each. */
function spoofReasons(v: VesselFeatureProps, fromTrack: SpoofReason[] | undefined): SpoofReason[] {
  let live: SpoofReason[] = [];
  try {
    live = v.spoofingWhy ? JSON.parse(v.spoofingWhy) : [];
  } catch {
    /* ignore */
  }
  const shape = (r: SpoofReason) => `${r.kind}:${r.text.replace(/\d+/g, '#')}`;
  const out: SpoofReason[] = [];
  for (const r of [...live, ...(fromTrack || [])]) if (!out.some((o) => shape(o) === shape(r))) out.push(r);
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function ListingMarker({ kind }: { kind: Listing['kind'] }) {
  if (kind === 'sanction') return <WarningMarker edge={SANCTION_EDGE} />;
  if (kind === 'shadow') return <WarningMarker edge={SHADOW_EDGE} />;
  if (kind === 'master') return <MasterMarker />;
  if (kind === 'fleetleaks') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--sv-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12.5l2.7 2.7L16.5 9.5" />
      </svg>
    );
  }
  return <TriangleMarker color="var(--sv-muted)" />;
}

const externalLink = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** /api/gfw/vessel-last-seen */
type GfwLastSeen = {
  lastSeen?: { label: string; time: string; lon: number; lat: number; sentinel1Url: string } | null;
  lastTransmission?: string | null;
  error?: string;
};

/** /api/vessel-identity (scripts-runner/vesselIdentity.ts) */
export type IdentityPeriod = {
  name: string | null;
  flag: string | null;
  mmsi: string | null;
  imo: string | null;
  from: string | null;
  to: string | null;
};
export type VesselIdentity = {
  imo: string | null;
  ais: IdentityPeriod[];
  registry: IdentityPeriod[];
  owners: { name: string | null; flag: string | null; from: string | null; to: string | null }[];
  warnings: string[];
  fetchedAt: string;
};
/** undefined while loading; null when there is none for this ship */
export type IdentityState = VesselIdentity | { error: string } | null | undefined;

export function countryName(iso2: string | null): string {
  if (!iso2) return 'ukjent flagg';
  try {
    return new Intl.DisplayNames(['nb'], { type: 'region' }).of(iso2.toUpperCase()) || iso2.toUpperCase();
  } catch {
    return iso2.toUpperCase();
  }
}

const monthYear = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('nb-NO', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '?';

/** "mars 2024 – nå", or with an end month when the identity is no longer in use */
export function periodText(from: string | null, to: string | null): string {
  const current = to && Date.now() - Date.parse(to) < 30 * 24 * 3600e3;
  return `${monthYear(from)} – ${current ? 'nå' : monthYear(to)}`;
}

function FlagIcon({ flag }: { flag: string | null }) {
  return (
    <img
      className="identity-flag"
      src={`${BASE_PATH}/flag-icons/${flag || 'xx'}.svg`}
      alt=""
      width={16}
      height={11}
      onError={(e) => {
        (e.target as HTMLImageElement).style.visibility = 'hidden';
      }}
    />
  );
}

/** Names and flags the ship has used, newest first, with warnings for flag hopping */
function IdentitySection({ data }: { data: IdentityState }) {
  const [all, setAll] = useState(false);
  const SHOWN = 5;
  if (data === undefined) {
    return (
      <>
        <h3 className="dossier-h">Navn og flagg over tid</h3>
        <p className="dossier-note">Henter historikken fra Global Fishing Watch…</p>
      </>
    );
  }
  if (data === null || 'error' in data) {
    return (
      <>
        <h3 className="dossier-h">Navn og flagg over tid</h3>
        <p className="dossier-note">
          {data === null
            ? SNAPSHOT_MODE
              ? 'Historikken hentes bare for russiske, sanksjonerte, militære og forskningsskip.'
              : 'Global Fishing Watch er ikke satt opp.'
            : 'Fikk ikke kontakt med Global Fishing Watch.'}
        </p>
      </>
    );
  }
  const periods = [...data.ais].reverse();
  const owners = [...data.owners].reverse();
  return (
    <>
      <h3 className="dossier-h">Navn og flagg over tid</h3>
      {data.warnings.map((w) => (
        <div key={w} className="listing-warn identity-warn">
          {w}
        </div>
      ))}
      {periods.length === 0 ? (
        <p className="dossier-note">Global Fishing Watch kjenner ikke skipet.</p>
      ) : (
        <ol className="identity-list">
          {(all ? periods : periods.slice(0, SHOWN)).map((p) => (
            <li key={`${p.mmsi}-${p.name}-${p.from}`}>
              <FlagIcon flag={p.flag} />
              <div>
                <div className="identity-name">{p.name}</div>
                <div className="identity-meta">
                  {countryName(p.flag)}
                  {p.mmsi && ` · MMSI ${p.mmsi}`} · {periodText(p.from, p.to)}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {periods.length > SHOWN && (
        <button type="button" className="identity-more" onClick={() => setAll(!all)}>
          {all ? 'Vis færre' : `Vis alle ${periods.length}`}
        </button>
      )}
      {owners.length > 0 && (
        <>
          <div className="identity-sub">Eiere i skipsregistrene</div>
          <ol className="identity-list">
            {owners.slice(0, SHOWN).map((o, i) => (
              <li key={`${o.name}-${o.from}-${i}`}>
                <FlagIcon flag={o.flag} />
                <div>
                  <div className={o.name ? 'identity-name' : 'identity-name missing'}>
                    {o.name || 'Privat eier (navn ikke vist)'}
                  </div>
                  <div className="identity-meta">
                    {countryName(o.flag)} · {periodText(o.from, o.to)}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="dossier-note">
        Det skipet selv har sendt på AIS{data.registry.length ? ', og skipsregistrene' : ''}, slik{' '}
        <a href="https://globalfishingwatch.org" {...externalLink}>
          Global Fishing Watch
        </a>{' '}
        kobler dem til skipet{data.imo ? ` (IMO ${data.imo})` : ''}. Flagget på AIS følger MMSI-nummeret.
      </p>
    </>
  );
}

function passWhen(iso: string): string {
  const d = new Date(iso);
  const dayPart = d.toLocaleDateString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const h = (d.getTime() - Date.now()) / 3600e3;
  return `${dayPart} ${d.toISOString().slice(11, 16)} UTC · om ${h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.round(h)} t`}`;
}

function latLonShort(lat: number, lon: number): string {
  const f = (v: number) => Math.abs(v).toFixed(2).replace('.', ',');
  return `${f(lat)}° ${lat >= 0 ? 'N' : 'S'} ${f(lon)}° ${lon >= 0 ? 'Ø' : 'V'}`;
}

/** Dead reckoning only from a fresh signal with a real course and speed (AIS sends 360° and 102.3 kn for "unknown") */
const MAX_RECKON_AGE_MS = 24 * 3600e3;

function shipMotion(course: number | null, speed: number | null, timestamp: string | null | undefined): ShipMotion | null {
  const at = timestamp ? Date.parse(timestamp) : NaN;
  if (course == null || speed == null || Number.isNaN(at)) return null;
  if (course < 0 || course >= 360 || speed < MIN_MOVING_KN || speed > 50) return null;
  if (Date.now() - at > MAX_RECKON_AGE_MS) return null;
  return { courseDeg: course, speedKn: speed, at: new Date(at) };
}

/**
 * The next times a free imaging satellite passes over the ship: where it will be if it keeps its
 * course and speed, or where it lies when it is still
 */
function SatellitePassesSection({
  lon,
  lat,
  course,
  speed,
  timestamp,
}: {
  lon: number;
  lat: number;
  course: number | null;
  speed: number | null;
  timestamp: string | null | undefined;
}) {
  const [passes, setPasses] = useState<SatellitePass[] | null | 'error'>(null);
  // Rounded so small AIS jitter does not redo the sums
  const courseKey = course == null ? null : Math.round(course);
  const speedKey = speed == null ? null : Math.round(speed * 10) / 10;
  const motion = shipMotion(courseKey, speedKey, timestamp);
  const motionKey = motion ? `${motion.courseDeg}/${motion.speedKn}/${motion.at.getTime()}` : '';
  useEffect(() => {
    let cancelled = false;
    setPasses(null);
    loadImagingSatellites()
      .then((sats) => {
        if (!cancelled) setPasses(nextPasses(sats, lon, lat, new Date(), 48, 30, motion));
      })
      .catch(() => {
        if (!cancelled) setPasses('error');
      });
    return () => {
      cancelled = true;
    };
    // motion is rebuilt each render; motionKey carries what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lon, lat, motionKey]);
  return (
    <>
      <h3 className="dossier-h">Neste mulige satellittbilder</h3>
      {passes === null ? (
        <p className="dossier-note">Regner ut banene…</p>
      ) : passes === 'error' ? (
        <p className="dossier-note">Fikk ikke hentet satellittbanene fra CelesTrak.</p>
      ) : passes.length === 0 ? (
        <p className="dossier-note">Ingen passeringer de neste 48 timene.</p>
      ) : (
        <ul className="sat-passes">
          {passes.slice(0, 3).map((p) => (
            <li key={`${p.name}-${p.time}`}>
              <span className="sat-swatch" style={{ background: SAT_FAMILY[p.family].color }} />
              <span>
                <b>{p.name}</b> · {SAT_FAMILY[p.family].kind === 'radar' ? 'radar' : 'optisk'}
                <br />
                <span className="sat-when">{passWhen(p.time)}</span>
                {motion && (
                  <>
                    <br />
                    <span className="sat-when">Skipet da ved {latLonShort(p.lat, p.lon)}</span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="dossier-note">
        {motion
          ? `Om skipet holder ${String(motion.speedKn).replace('.', ',')} kn og kurs ${motion.courseDeg}° fra siste signal.`
          : 'Der skipet ligger nå.'}
      </p>
    </>
  );
}

function span(ms: number): string {
  const h = Math.round(ms / 3600e3);
  if (h < 48) return `${Math.max(h, 1)} t`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d} dager` : `${Math.round(d / 30.44)} måneder`;
}

/** How GFW's dated position stands against the ship's latest AIS fix. */
function againstAis(gfwTime: string, aisTime: string | null): { older: boolean; text: string } {
  const gfw = Date.parse(gfwTime);
  const ais = aisTime ? Date.parse(aisTime) : NaN;
  if (!Number.isFinite(ais)) {
    return { older: false, text: 'Det finnes ingen AIS-posisjon, så dette er den nyeste posisjonen vi har for skipet.' };
  }
  return gfw < ais
    ? { older: true, text: `${span(ais - gfw)} eldre enn AIS-posisjonen over, så AIS-posisjonen gjelder.` }
    : { older: false, text: `${span(gfw - ais)} nyere enn AIS-posisjonen over.` };
}

/*
 * List entries, one block per kind of list. A sanctioned ship can have a dozen entries
 * (OpenSanctions has one per programme), so each block shows a line per programme or list,
 * merges repeats, and gives the shared "listed as / matched on" line once.
 */
type ListGroupId = 'sanction' | 'gur' | 'master' | 'fleetleaks';
const LIST_GROUP: Record<Listing['kind'], ListGroupId> = {
  sanction: 'sanction',
  shadow: 'gur',
  gur: 'gur',
  master: 'master',
  fleetleaks: 'fleetleaks',
};
const LIST_GROUP_LABEL: Record<ListGroupId, string> = {
  sanction: 'Sanksjoner',
  gur: 'GUR (Ukraina)',
  master: 'Sanksjonert kaptein',
  fleetleaks: 'FleetLeaks',
};
const LIST_GROUP_ORDER: ListGroupId[] = ['sanction', 'gur', 'master', 'fleetleaks'];

/** Who imposed a sanction, from the programme name: "UK FCDO" → "UK", "EU Sanctions Map" → "EU" */
function authorityOf(label: string): string {
  const m = label.match(/^(EU|UK|US|UN|Canada|Australia|New Zealand|Switzerland|Japan|Norway|Ukraine)\b/i);
  if (m) return m[1].length <= 2 ? m[1].toUpperCase() : m[1];
  return /^(Older|Eldre) lokal/i.test(label) ? 'lokal liste' : label.split(' ')[0];
}

/** One line in a block: what the list calls it, minus what the block heading already says */
function rowLabel(l: Listing): string {
  if (l.kind === 'sanction' && l.source === 'OpenSanctions' && l.programmes.length) return l.programmes.join(' · ');
  if (l.kind === 'master') return 'GURs kapteinliste';
  const title = l.source === 'GUR' ? l.title.replace(/^GUR · | · GUR$/g, '') : l.title;
  return [title, ...l.programmes].join(' · ');
}

const normName = (s: string | null) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function ListingGroups({
  listings,
  vessel,
  sanctioned,
}: {
  listings: Listing[];
  vessel: VesselFeatureProps;
  sanctioned: boolean;
}) {
  const groups = LIST_GROUP_ORDER.map((id) => ({ id, entries: listings.filter((l) => LIST_GROUP[l.kind] === id) })).filter(
    (g) => g.entries.length > 0
  );
  const [shown, setShown] = useState<ListGroupId | 'all'>('all');
  const visible = groups.filter((g) => shown === 'all' || g.id === shown);

  // "Listed as … · IMO … · matched on …" for one block: the name most entries give
  const metaOf = (entries: Listing[]) => {
    const counts = new Map<string, number>();
    for (const l of entries) if (l.listedName) counts.set(normName(l.listedName), (counts.get(normName(l.listedName)) || 0) + 1);
    const key = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const name = entries.find((l) => normName(l.listedName) === key)?.listedName || null;
    const imo = entries.find((l) => l.listedImo)?.listedImo || null;
    const matchedBy = [...new Set(entries.flatMap((l) => l.matchedBy))].sort();
    const text = [name && `Listet som ${name}`, imo && `IMO ${imo}`, `treff på ${matchedBy.map((m) => m.toUpperCase()).join(' + ')}`]
      .filter(Boolean)
      .join(' · ');
    return { key, text, same: `${key}|${imo}|${matchedBy.join('+')}` };
  };
  // Said once for the whole list when every block would say the same
  const sharedMeta = new Set(groups.map((g) => metaOf(g.entries).same)).size === 1 ? metaOf(groups[0].entries).text : null;

  return (
    <>
      {groups.length > 1 && (
        <div className="listing-filter" role="group" aria-label="Vis lister">
          {(['all', ...groups.map((g) => g.id)] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={shown === id ? 'on' : ''}
              aria-pressed={shown === id}
              onClick={() => setShown(id)}
            >
              {id === 'all' ? 'Alle' : LIST_GROUP_LABEL[id]}
            </button>
          ))}
        </div>
      )}
      {sharedMeta && <div className="listing-meta listing-shared">{sharedMeta}</div>}
      <ul className="dossier-listings">
        {visible.map(({ id, entries }) => {
          // Entries listed under another name than most say so on their own line
          const meta = metaOf(entries);
          const commonKey = meta.key;

          const rows: { label: string; since: string | null; aside: string | null; url: string | null; urlLabel: string | null; n: number }[] = [];
          for (const l of entries) {
            const label = rowLabel(l);
            const aside =
              [
                l.listedName && normName(l.listedName) !== commonKey && `listet som ${l.listedName}`,
                l.listedMmsi && `MMSI ${l.listedMmsi}`,
              ]
                .filter(Boolean)
                .join(', ') || null;
            const same = rows.find((r) => r.label === label && r.aside === aside);
            if (same) same.n += 1;
            else rows.push({ label, since: l.since, aside, url: l.url, urlLabel: l.urlLabel, n: 1 });
          }
          const details = [...new Set(entries.map((l) => l.detail).filter((d): d is string => !!d))];
          const authorities =
            id === 'sanction' ? [...new Set(entries.map((l) => authorityOf(rowLabel(l))))].join(', ') : null;
          const marker = entries.some((l) => l.kind === 'shadow') ? 'shadow' : entries[0].kind;

          return (
            <li key={id} className={`dossier-listing ${id}`}>
              <span className="listing-marker">
                <ListingMarker kind={marker} />
              </span>
              <div>
                <div className="listing-title">
                  {LIST_GROUP_LABEL[id]}
                  {authorities && <span className="listing-sub"> · {authorities}</span>}
                </div>
                <ul className="listing-rows">
                  {rows.map((r, i) => (
                    <li key={i}>
                      <span>
                        {r.label}
                        {r.n > 1 && (id === 'master' ? ` · ${r.n} kapteiner` : ` (${r.n} oppføringer)`)}
                        {r.since && <span className="listing-aside"> · siden {r.since}</span>}
                        {r.aside && <span className="listing-aside"> · {r.aside}</span>}
                      </span>
                      {r.url && (
                        <a className="listing-link" href={r.url} {...externalLink}>
                          {r.urlLabel || 'Åpne oppføringen'} ↗
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
                {details.map((d) => (
                  <div key={d} className="listing-detail">
                    {id === 'master' ? `Kaptein: ${d}` : d}
                  </div>
                ))}
                {!sharedMeta && <div className="listing-meta">{meta.text}</div>}
                {id === 'fleetleaks' && !sanctioned && entries.some((l) => !mmsiOnlyMismatch(l, vessel)) && (
                  <div className="listing-warn">
                    FleetLeaks oppgir skipet som sanksjonert, men det står ikke på listene NorthWatch
                    bruker. Sjekk den offisielle listen FleetLeaks viser til.
                  </div>
                )}
                {entries.some((l) => mmsiOnlyMismatch(l, vessel)) && (
                  <div className="listing-warn">
                    Listet under et annet navn eller IMO-nummer, så MMSI-nummeret kan være gjenbrukt.
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function GfwLastSeenSection({ data, aisTime }: { data: GfwLastSeen | null; aisTime: string | null }) {
  const seen = data?.lastSeen;
  const compared = seen ? againstAis(seen.time, aisTime) : null;
  const heardLater =
    seen && data?.lastTransmission && Date.parse(data.lastTransmission) - Date.parse(seen.time) > 24 * 3600e3
      ? utc(data.lastTransmission)
      : null;
  return (
    <>
      <h3 className="dossier-h">Sist sett av Global Fishing Watch</h3>
      {!data ? (
        <p className="dossier-note">Sjekker Global Fishing Watch…</p>
      ) : data.error ? (
        <p className="dossier-note">Fikk ikke kontakt med Global Fishing Watch.</p>
      ) : !seen ? (
        <p className="dossier-note">
          Global Fishing Watch har ingen datert posisjon for skipet.
          {data.lastTransmission && ` Siste AIS-signal: ${utc(data.lastTransmission)}.`}
        </p>
      ) : (
        <div className="dossier-lastseen">
          <div className="lastseen-where">
            {utc(seen.time)} · {formatLatLonDm(seen.lat, seen.lon)}
          </div>
          <div className="lastseen-kind">
            {seen.label} · {ago(seen.time)}
          </div>
          {compared && <div className={compared.older ? 'listing-warn' : 'lastseen-compare'}>{compared.text}</div>}
          {heardLater && (
            <div className="listing-warn">
              Global Fishing Watch mottok AIS uten posisjon fra skipet {heardLater}, så det kan ha
              flyttet seg siden.
            </div>
          )}
          <a className="dossier-link" href={seen.sentinel1Url} {...externalLink}>
            Sentinel-1-radar for stedet og dagen ↗
          </a>
        </div>
      )}
      {data && !data.error && (
        <p className="dossier-note">
          Gir bare posisjoner ved havnebesøk, kadreiing/lav fart til sjøs, møter og AIS-brudd, og ligger noen dager etter.{' '}
          <a href="https://globalfishingwatch.org" {...externalLink}>
            Powered by Global Fishing Watch
          </a>
          .
        </p>
      )}
    </>
  );
}

/**
 * Copernicus Browser on Sentinel-2 true colour, at the ship's position on the day of its
 * last fix — the place to start looking for an image of it. Sentinel-2 is optical: in the
 * polar night and under cloud, switch the browser to Sentinel-1 radar.
 */
function copernicusUrl(v: VesselFeatureProps): string {
  const base = 'https://browser.dataspace.copernicus.eu/';
  const day = (v.timestamp && !Number.isNaN(Date.parse(v.timestamp)) ? new Date(v.timestamp) : new Date())
    .toISOString()
    .slice(0, 10);
  const params = new URLSearchParams({
    zoom: '12',
    themeId: 'DEFAULT-THEME',
    datasetId: 'S2_L2A_CDAS',
    layerId: '1_TRUE_COLOR',
    fromTime: `${day}T00:00:00.000Z`,
    toTime: `${day}T23:59:59.999Z`,
    dateMode: 'SINGLE',
    cloudCoverage: '30',
  });
  if (v.lat != null && v.lon != null && Number.isFinite(v.lat) && Number.isFinite(v.lon)) {
    params.set('lat', v.lat.toFixed(5));
    params.set('lng', v.lon.toFixed(5));
  }
  return `${base}?${params}`;
}

/** Right-hand dossier for a selected vessel: identity, risk, live facts, reach, sources, note. */
export default function VesselDossier({
  vessel: v,
  sanctions,
  gfwLastSeen,
  identity,
  note,
  onNoteChange,
  watched,
  onWatch,
  onAreaAlert,
  onExport,
  trackSpoofing,
  track,
}: {
  vessel: VesselFeatureProps;
  sanctions: any | null;
  gfwLastSeen: GfwLastSeen | null;
  identity: IdentityState;
  note: string;
  onNoteChange: (text: string) => void;
  watched: boolean;
  onWatch: () => void;
  /** Left out where area alerts are unavailable (the static snapshot) */
  onAreaAlert?: () => void;
  onExport: () => void;
  /** Spoofing evidence in the ship's loaded track */
  trackSpoofing?: SpoofReason[];
  /** The ship's loaded track, for the report */
  track?: VesselTrack | null;
}) {
  const sanctioned = !!v.sanctioned || sanctions?.sanctioned === true;
  const shadow = !!v.shadowfleet || sanctions?.shadowfleet === true;
  const listings: Listing[] = Array.isArray(sanctions?.listings) ? sanctions.listings : [];
  const sanctionListings = listings.filter((l) => l.kind === 'sanction');
  const master = !sanctioned && (!!v.sanctionedMaster || listings.some((l) => l.kind === 'master'));
  const spoofing = spoofReasons(v, trackSpoofing);
  // Badge names the programme; a match that rests on a reused-looking MMSI says so
  const sanctionBadge = sanctionListings.length
    ? sanctionListings.every((l) => mmsiOnlyMismatch(l, v))
      ? 'Sanksjonstreff bare på MMSI'
      : `Sanksjonert · ${sanctionListings[0].programmes[0] || sanctionListings[0].title}`
    : 'Sanksjonert · listetreff';
  const imoOk = !!v.imo && /^\d{7}$/.test(v.imo);
  // Straight to the ship's own entry when it is listed; otherwise the list searched for it
  const gurEntry = listings.find((l) => l.source === 'GUR' && l.url && l.kind !== 'master');
  const gurUrl =
    gurEntry?.url ||
    `https://war-sanctions.gur.gov.ua/en/transport/ships?f%5Bsearch%5D=${encodeURIComponent(imoOk ? v.imo! : v.name || v.mmsi)}`;
  const lookups: [string, string][] = [
    ['VesselFinder', `https://www.vesselfinder.com/vessels/details/${imoOk ? v.imo : v.mmsi}`],
    ['MarineTraffic', `https://www.marinetraffic.com/en/ais/details/ships/${imoOk ? `imo:${v.imo}` : `mmsi:${v.mmsi}`}`],
    [listings.some((l) => l.source === 'OpenSanctions') ? 'OpenSanctions-oppføring' : 'Søk i OpenSanctions', sanctions?.opensanctionsUrl || `https://www.opensanctions.org/search/?q=${imoOk ? `IMO${v.imo}` : v.mmsi}`],
    ['EU-listede skip (DMA)', sanctions?.euListUrl || 'https://www.dma.dk/growth-and-framework-conditions/maritime-sanctions/general-information/eu-vessel-designations'],
    [gurEntry ? 'GUR-oppføring' : 'Søk i GUR War & Sanctions', gurUrl],
    ['Satellittbilder (Copernicus)', copernicusUrl(v)],
  ];
  const speed = num(v.speed);
  const course = num(v.course);
  const heading = num(v.heading);
  const hasPos = v.lon != null && v.lat != null && Number.isFinite(v.lon) && Number.isFinite(v.lat);
  const latestSignal = utc(v.timestamp);

  const facts: [string, string | null][] = [
    ['MMSI', v.mmsi],
    ['IMO', v.imo],
    ['Fart', speed != null ? `${speed.toFixed(1).replace('.', ',')} kn` : null],
    ['Kurs', course != null ? `${course.toFixed(1).replace('.', ',')}°` : null],
    ['Retning', heading != null && heading !== 511 ? `${Math.round(heading)}°` : null],
    ['Status', v.status != null && v.status !== '' ? navStatusLabel(v.status) : null],
    ['Destinasjon', v.destination],
    ['ETA', v.eta],
    ['Posisjon', hasPos ? formatLatLonDm(v.lat as number, v.lon as number) : null],
    ['Siste signal', v.lastSeenOnly ? 'Ikke hørt på AIS' : latestSignal ? `${ago(v.timestamp)} · ${latestSignal}` : null],
  ];

  return (
    <div className="dossier">
      <div className="dossier-kicker">Fartøy</div>
      <h2 className="dossier-name">{v.name || `MMSI ${v.mmsi}`}</h2>
      <div className="dossier-sub">
        <TriangleMarker color={HEADER_COLORS[v.category] || HEADER_COLORS.rest} />
        <img
          src={`${BASE_PATH}/flag-icons/${v.flag || 'xx'}.svg`}
          alt=""
          width={18}
          height={12}
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
        <span>
          {shipTypeLabel(v.shipType) || 'Type ikke oppgitt'} · {v.country || 'Ukjent flagg'}
        </span>
      </div>

      {(sanctioned || shadow || master || spoofing.length > 0 || v.category === 'research' || v.category === 'military') && (
        <div className="dossier-badges">
          {sanctioned && (
            <span className="dossier-badge sanction">
              <WarningMarker edge={SANCTION_EDGE} />
              {sanctionBadge}
            </span>
          )}
          {master && (
            <span className="dossier-badge master">
              <MasterMarker />
              Sanksjonert kaptein
            </span>
          )}
          {spoofing.length > 0 && (
            <span className="dossier-badge spoof">
              <SpoofMarker />
              Mulig AIS-forfalskning
            </span>
          )}
          {shadow && (
            <span className="dossier-badge shadow">
              <WarningMarker edge={SHADOW_EDGE} />
              Skyggeflåten · GUR-listen
            </span>
          )}
          {v.category === 'research' && (
            <span className="dossier-badge">
              <TriangleMarker color={HEADER_COLORS.research} />
              Russisk forskningsfartøy
            </span>
          )}
          {v.category === 'military' && (
            <span className="dossier-badge">
              <TriangleMarker color={HEADER_COLORS.military} />
              Militær / myndighet
            </span>
          )}
        </div>
      )}

      {spoofing.length > 0 && (
        <div className="dossier-spoof">
          <ul>
            {spoofing.map((r) => (
              <li key={`${r.kind}-${r.text}`}>
                {r.text}
                <span className="spoof-when">
                  {utc(r.at)} · {ago(r.at)}
                </span>
              </li>
            ))}
          </ul>
          <p>
            AIS-signalet kan være forfalsket eller GPS-en forstyrret, så posisjonen kan være feil.
          </p>
          {/* AIS is VHF radio: a coastal station only hears ships within some 40–60 nm */}
          {String(v.source || '').includes('digitraffic') && (
            <p>
              Meldingen ble fanget opp av finske kyststasjoner (Digitraffic), som bare når Finskebukta
              og den nordlige delen av Østersjøen. Skipet er derfor trolig der.
            </p>
          )}
        </div>
      )}

      <dl className="dossier-facts">
        {facts.map(([k, val]) => (
          <div key={k} className={k === 'Posisjon' || k === 'Siste signal' ? 'wide' : undefined}>
            <dt>{k}</dt>
            <dd className={val ? undefined : 'missing'}>{val || 'Ikke oppgitt'}</dd>
          </div>
        ))}
      </dl>

      {isRussianResearchVessel(v.mmsi) && !SNAPSHOT_MODE && (
        <GfwLastSeenSection data={gfwLastSeen} aisTime={v.lastSeenOnly ? null : v.timestamp} />
      )}

      <IdentitySection key={`identity-${v.mmsi}`} data={identity} />

      {hasPos && !v.lastSeenOnly && (
        <SatellitePassesSection
          lon={Number((v.lon as number).toFixed(3))}
          lat={Number((v.lat as number).toFixed(3))}
          course={course}
          speed={speed}
          timestamp={v.timestamp}
        />
      )}

      <h3 className="dossier-h">Lister</h3>
      {SNAPSHOT_MODE && !sanctions ? (
        <p className="dossier-note">Ikke på noen av listene.</p>
      ) : !sanctions ? (
        <p className="dossier-note">Sjekker listene…</p>
      ) : listings.length === 0 ? (
        <p className="dossier-note">Ikke på EU-, OpenSanctions-, GUR- eller FleetLeaks-listene.</p>
      ) : (
        <ListingGroups key={v.mmsi} listings={listings} vessel={v} sanctioned={sanctioned} />
      )}

      <h3 className="dossier-h">Slå opp</h3>
      <div className="dossier-lookups">
        {lookups.map(([label, href]) => (
          <a key={label} href={href} {...externalLink}>
            {label} ↗
          </a>
        ))}
      </div>
      <p className="dossier-note">
        Posisjon fra {sourceLabel(v.source)}
      </p>

      <label className="dossier-notefield">
        <span className="dossier-h">Notat</span>
        <textarea rows={3} value={note} onChange={(e) => onNoteChange(e.target.value)} />
      </label>

      <div className="dossier-actions">
        <button type="button" className="primary" onClick={onWatch} aria-pressed={watched}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill={watched ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" />
          </svg>
          {watched ? 'På overvåkingslisten' : 'Overvåk'}
        </button>
        {onAreaAlert && (
          <button type="button" onClick={onAreaAlert}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 7l9-3 6 8-5 8-10-3z" />
            </svg>
            Områdevarsel
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            openVesselReport({
              vessel: v,
              sanctions,
              identity,
              spoofing,
              track: track ?? null,
              note,
              imageryUrl: copernicusUrl(v),
            })
          }
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M7 3h7l5 5v13H7z" />
            <path d="M14 3v5h5M10 13h6M10 17h6" />
          </svg>
          Lag rapport
        </button>
        <button type="button" onClick={onExport}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
          </svg>
          Last ned posisjon og spor
        </button>
      </div>
    </div>
  );
}
