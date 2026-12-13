/**
 * Saves the API responses the map reads into static files for the GitHub Pages
 * copy (.github/workflows/pages.yml). Each response is written at its API path
 * without the query, so the static site can use the out dir as its API base.
 *
 *   npx tsx writeSiteSnapshot.ts <api base> <out dir>
 *
 * SNAPSHOT_COLLECT_SECONDS (default 180) is how long to let AISStream fill the
 * vessel cache before saving.
 */
import fs from 'fs';
import path from 'path';
import { dataCache, dataSource, ensureDir } from './paths';
import { findSpoofRing, ringReason } from './aisSpoofing';
import {
  mergeStoredTracks,
  STORED_TRACK_DAYS,
  storedFromApi,
  type StoredFix,
  type StoredTrack,
} from '../packages/ui/src/utils/snapshotTrack';

/** Requests the map makes on load, with the query it sends. */
const ENDPOINTS = [
  '/api/health',
  '/api/live-positions',
  '/api/gfw/events?hours=720',
  '/api/gfw/detections?hours=720',
  '/api/navwarnings?scope=all',
  '/api/gps-interference',
  '/api/incidents/live',
  '/api/petroleum/moveable',
  '/api/military-aircraft',
  '/api/weather/0',
  '/api/weather/12',
  '/api/weather/24',
  '/api/weather/48',
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<{ status: number; body: any }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  return { status: res.status, body: await res.json() };
}

async function waitForApi(base: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      /* not listening yet */
    }
    await sleep(2_000);
  }
  throw new Error(`API at ${base} did not start`);
}

/** GFW loads in the background and answers `meta.loading` until it is done. */
async function capture(url: string): Promise<{ status: number; body: any }> {
  let last = await getJson(url);
  for (let i = 0; i < 12 && last.body?.meta?.loading; i++) {
    await sleep(15_000);
    last = await getJson(url);
  }
  return last;
}

/** A track BarentsWatch answered for less than this long ago only needs the last day added */
const TRACK_TOP_UP_MS = 20 * 3600e3;
/**
 * Each answer covers the whole last day, so a ship is asked at most this often; the runs in
 * between add the live position. Keeps BarentsWatch to a few dozen questions a run.
 */
const TRACK_BW_EVERY_MS = 3 * 3600e3;
const TRACK_SHIPS_MAX = 400;

/** Ships whose track the copy keeps: Russian, military, sanctioned, shadow fleet and research */
function keepsTrack(v: any): boolean {
  return Boolean(
    v.sanctioned || v.shadowfleet || v.sanctionedMaster || v.research || v.military || String(v.mmsi).startsWith('273')
  );
}

/**
 * Spoofed fixes stay in the track, since the map shows what the ship sent; the track only gets a
 * note. A ring is found again on the stored fixes each run, so its note covers the whole ring.
 */
function withRingNote(track: StoredTrack): StoredTrack {
  const found = findSpoofRing(track.points.map((p) => ({ t: p[0] * 1000, lon: p[1], lat: p[2], speed: p[3] })));
  return found ? { ...track, spoofing: [...track.spoofing.filter((r) => r.kind !== 'ring'), ...ringReason(found)] } : track;
}

/** The ship's position in this snapshot as a track fix (not a GFW last-seen position) */
function liveFix(v: any): StoredFix | null {
  const t = Date.parse(String(v.timestamp ?? ''));
  if (v.lastSeenOnly || !Number.isFinite(t) || !Number.isFinite(v.lon) || !Number.isFinite(v.lat)) {
    return null;
  }
  const n = (x: unknown) => (x != null && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);
  return [Math.round(t / 1000), Number(v.lon.toFixed(5)), Number(v.lat.toFixed(5)), n(v.speed), n(v.course)];
}

/**
 * Saves the track of each Russian, military, flagged or research ship at api/tracks/<mmsi>
 * (packages/ui/src/utils/snapshotTrack.ts): BarentsWatch history in Norwegian
 * waters, plus the position each run sees, so ships the other feeds hear (the
 * Baltic through Digitraffic, open sea through AISStream) get a track too. The
 * last run's tracks wait in data/cache/site-tracks (kept by pages.yml), so a run
 * only asks BarentsWatch for the last day.
 */
async function writeTracks(base: string, outDir: string, vessels: any[]): Promise<Map<string, StoredTrack['spoofing']>> {
  const cacheDir = dataCache('site-tracks');
  const outTracks = path.join(outDir, 'api/tracks');
  ensureDir(cacheDir);
  ensureDir(outTracks);
  const now = Date.now();
  const queue = vessels.filter(keepsTrack).slice(0, TRACK_SHIPS_MAX);
  const ships = queue.length;
  let published = 0;
  let failed = 0;
  let firstError = '';
  const spoofing = new Map<string, StoredTrack['spoofing']>();

  async function worker() {
    for (let v = queue.shift(); v; v = queue.shift()) {
      const cached = path.join(cacheDir, `${v.mmsi}.json`);
      let prev: StoredTrack | null = null;
      try {
        prev = JSON.parse(fs.readFileSync(cached, 'utf8'));
      } catch {
        /* first time this ship is saved */
      }
      const topUp = prev && now - Date.parse(prev.updated) < TRACK_TOP_UP_MS;
      const q = new URLSearchParams({ mmsi: v.mmsi, days: String(topUp ? 1 : STORED_TRACK_DAYS), interval: '15' });
      // BarentsWatch only knows Norwegian waters. The first 14 days show whether a ship now in the
      // Baltic was off Norway lately; after that, ask only while BarentsWatch hears the ship.
      const askedLately = !!prev && now - Date.parse(prev.updated) < TRACK_BW_EVERY_MS;
      const askBw =
        !prev || !(Date.parse(prev.updated) > 0) || (!askedLately && /barentswatch|\bbw\b/.test(String(v.source)));
      let fetched: StoredTrack | null = null;
      if (askBw) {
        try {
          const { status, body } = await getJson(`${base}/api/tracks24h?${q}`);
          if (status !== 200) throw new Error(`${status} ${body?.error || ''}`.trim());
          fetched = storedFromApi(v.mmsi, body, now);
        } catch (e: any) {
          failed++;
          firstError ||= e?.message || String(e);
        }
      }
      const fix = liveFix(v);
      const next: StoredTrack = fetched || {
        mmsi: v.mmsi,
        intervalMin: prev?.intervalMin || 15,
        updated: prev?.updated || new Date(0).toISOString(),
        spoofing: [],
        points: [],
      };
      if (fix) next.points.push(fix);
      // What the spoofing checks found live stays with the track as a note, next to the fixes
      next.spoofing.push(...(Array.isArray(v.spoofing) ? v.spoofing : []).filter((r: any) => r?.kind && r?.text && r?.at));
      const track = withRingNote(mergeStoredTracks(prev, next, now));
      if (track.spoofing.length) spoofing.set(v.mmsi, track.spoofing);
      fs.writeFileSync(cached, JSON.stringify(track));
      // One position is not a track yet
      if (track.points.length >= 2) {
        fs.writeFileSync(path.join(outTracks, v.mmsi), JSON.stringify(track));
        published++;
      }
    }
  }
  await Promise.all([1, 2, 3].map(worker));

  // A ship gone from the map keeps its track until its last position is 14 days old. One with
  // no position yet stays a day, so BarentsWatch is not asked again each run.
  for (const name of fs.readdirSync(cacheDir)) {
    const file = path.join(cacheDir, name);
    try {
      const { points, updated } = JSON.parse(fs.readFileSync(file, 'utf8'));
      const last = points?.[points.length - 1]?.[0];
      if (last * 1000 > now - STORED_TRACK_DAYS * 24 * 3600e3) continue;
      if (!points?.length && now - Date.parse(updated) < 24 * 3600e3) continue;
    } catch {
      /* unreadable: drop it */
    }
    fs.rmSync(file, { force: true });
  }
  console.log(
    `[snapshot] tracks for ${published} of ${ships} tracked ships` +
      (failed ? `; ${failed} fetches failed (first: ${firstError})` : '')
  );
  return spoofing;
}

/** As long as the live checks keep a finding (aisSpoofing.ts) */
const TRACK_SPOOF_MARK_MS = 6 * 3600e3;

/**
 * Marks the ships whose track found spoofing lately, as the live checks would have. A run only
 * hears a few minutes of AIS, too little to see a ring the track shows plainly.
 */
function markTrackSpoofing(vessels: any[], found: Map<string, StoredTrack['spoofing']>, now = Date.now()): number {
  const shape = (r: { kind: string; text: string }) => `${r.kind}:${String(r.text).replace(/\d+/g, '#')}`;
  let marked = 0;
  for (const v of vessels) {
    const live: any[] = Array.isArray(v.spoofing) ? v.spoofing : [];
    const add = (found.get(v.mmsi) || []).filter(
      (r) => now - Date.parse(r.at) <= TRACK_SPOOF_MARK_MS && !live.some((l) => shape(l) === shape(r))
    );
    if (!add.length) continue;
    if (!live.length) marked++;
    v.spoofing = [...live, ...add];
  }
  return marked;
}

/** A ship's names and flags change seldom: ask GFW again after a week */
const IDENTITY_MAX_AGE_MS = 7 * 24 * 3600e3;
/** New questions to GFW per run; the rest wait for the next runs */
const IDENTITY_FETCHES_PER_RUN = 40;
/** A ship gone from the map keeps its history this long */
const IDENTITY_KEEP_MS = 30 * 24 * 3600e3;

/**
 * Saves each tracked ship's names, flags and owners over time at api/vessel-identity/<mmsi>
 * (vesselIdentity.ts). The answers wait in data/cache/site-identity (kept by pages.yml), so
 * GFW is only asked about new ships and those last asked a week ago, a few dozen a run.
 */
async function writeIdentities(base: string, outDir: string, vessels: any[]): Promise<void> {
  const cacheDir = dataCache('site-identity');
  const out = path.join(outDir, 'api/vessel-identity');
  ensureDir(cacheDir);
  ensureDir(out);
  const now = Date.now();
  // Flagged ships first, so they get their history in the first runs
  const ships = vessels
    .filter(keepsTrack)
    .sort((a, b) => Number(!!(b.sanctioned || b.shadowfleet)) - Number(!!(a.sanctioned || a.shadowfleet)));
  let fetched = 0;
  let failed = 0;
  let published = 0;
  let firstError = '';
  for (const v of ships) {
    const cached = path.join(cacheDir, `${v.mmsi}.json`);
    let body: any = null;
    try {
      body = JSON.parse(fs.readFileSync(cached, 'utf8'));
    } catch {
      /* not asked yet */
    }
    const stale = !body || now - Date.parse(body.fetchedAt) > IDENTITY_MAX_AGE_MS;
    if (stale && fetched + failed < IDENTITY_FETCHES_PER_RUN) {
      const q = new URLSearchParams({ mmsi: v.mmsi, ...(v.imo ? { imo: v.imo } : {}) });
      try {
        const r = await getJson(`${base}/api/vessel-identity?${q}`);
        if (r.status !== 200) throw new Error(`${r.status} ${r.body?.error || ''}`.trim());
        body = r.body;
        fs.writeFileSync(cached, JSON.stringify(body));
        fetched++;
      } catch (e: any) {
        failed++;
        firstError ||= e?.message || String(e);
      }
    }
    if (body?.ais) {
      fs.writeFileSync(path.join(out, v.mmsi), JSON.stringify(body));
      published++;
    }
  }
  for (const name of fs.readdirSync(cacheDir)) {
    const file = path.join(cacheDir, name);
    if (now - fs.statSync(file).mtimeMs > IDENTITY_KEEP_MS) fs.rmSync(file, { force: true });
  }
  console.log(
    `[snapshot] identity history for ${published} of ${ships.length} tracked ships, ${fetched} new from GFW` +
      (failed ? `; ${failed} failed (first: ${firstError})` : '')
  );
}

/** Where this site is published, to fall back on its last copy: SITE_URL, else GitHub Pages' address */
function publishedSnapshot(): string | null {
  const site = process.env.SITE_URL;
  if (site) return `${site.replace(/\/$/, '')}/snapshot`;
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || '').split('/');
  return owner && repo ? `https://${owner.toLowerCase()}.github.io/${repo}/snapshot` : null;
}

/** A published forecast older than this is not kept when a new one cannot be had */
const WEATHER_KEEP_MS = 12 * 3600e3;

/**
 * When the weather server is down for a moment the build would publish an error, and the map
 * would have no wind or waves until the next run. Keep the forecast the site already has instead.
 */
async function lastPublishedWeather(endpoint: string): Promise<any | null> {
  const site = publishedSnapshot();
  if (!site) return null;
  try {
    const { status, body } = await getJson(`${site}${endpoint}`);
    const valid = Date.parse(body?.time);
    if (status !== 200 || !Array.isArray(body?.u) || !(Date.now() - valid < WEATHER_KEEP_MS)) return null;
    return body;
  } catch {
    return null;
  }
}

async function main() {
  const [base, outDir] = process.argv.slice(2);
  if (!base || !outDir) throw new Error('usage: writeSiteSnapshot.ts <api base> <out dir>');
  const collectMs = Number(process.env.SNAPSHOT_COLLECT_SECONDS || 180) * 1000;

  await waitForApi(base);
  // Start the slow upstream loads (GFW scans) while AISStream collects
  await Promise.allSettled(ENDPOINTS.map((p) => getJson(`${base}${p}`)));
  console.log(`[snapshot] collecting AIS for ${collectMs / 1000}s`);
  await sleep(collectMs);

  let vessels: any[] = [];
  for (const endpoint of ENDPOINTS) {
    let { status, body } = await capture(`${base}${endpoint}`);
    if (endpoint.startsWith('/api/weather/') && !(status === 200 && Array.isArray(body?.u))) {
      const kept = await lastPublishedWeather(endpoint);
      if (kept) {
        console.log(`[snapshot] ${endpoint} -> ${status} ${body?.error || ''}; keeping the published forecast for ${kept.time}`);
        ({ status, body } = { status: 200, body: kept });
      }
    }
    const file = path.join(outDir, endpoint.split('?')[0]);
    ensureDir(path.dirname(file));
    fs.writeFileSync(file, JSON.stringify(body));
    const size = Array.isArray(body) ? `${body.length} items` : `${JSON.stringify(body).length} bytes`;
    console.log(`[snapshot] ${endpoint} -> ${status}, ${size}`);
    if (endpoint === '/api/live-positions') {
      // Research ships drawn at their last GFW position are there without any AIS feed
      if (!(Array.isArray(body) && body.some((v) => !v.lastSeenOnly))) {
        // Keep the last good site instead of publishing an empty map
        throw new Error('no live AIS positions; check the AIS secrets');
      }
      vessels = body;
    }
  }

  // The dossier's list entries (with links straight to each ship's GUR / OpenSanctions
  // page) for every flagged ship, keyed by MMSI; the live API looks them up per click
  const lookups: Record<string, any> = {};
  for (const v of vessels.filter((v) => v.sanctioned || v.shadowfleet || v.sanctionedMaster)) {
    const q = new URLSearchParams({ mmsi: v.mmsi, ...(v.imo ? { imo: v.imo } : {}) });
    const { body } = await getJson(`${base}/api/sanctions/lookup?${q}`);
    // GUR's captain list names people; keep the entry and its link, not the name
    for (const l of body?.listings || []) if (l.kind === 'master') l.detail = null;
    lookups[v.mmsi] = body;
  }
  ensureDir(path.join(outDir, 'api/sanctions'));
  fs.writeFileSync(path.join(outDir, 'api/sanctions/lookups'), JSON.stringify(lookups));
  console.log(`[snapshot] list entries for ${Object.keys(lookups).length} flagged ships`);

  const trackSpoofing = await writeTracks(base, outDir, vessels);
  const marked = markTrackSpoofing(vessels, trackSpoofing);
  if (marked) {
    fs.writeFileSync(path.join(outDir, 'api/live-positions'), JSON.stringify(vessels));
    console.log(`[snapshot] ${marked} more ships marked for spoofing their track showed`);
  }
  await writeIdentities(base, outDir, vessels);

  fs.cpSync(dataSource('overlays'), path.join(outDir, 'overlays'), { recursive: true });
  console.log('[snapshot] copied overlays');
}

main().catch((e) => {
  console.error('[snapshot] failed:', e?.message || e);
  process.exit(1);
});
