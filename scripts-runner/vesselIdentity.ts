/**
 * A ship's names, flags and owners over time, from Global Fishing Watch's vessel identity
 * dataset: what the ship itself sent on AIS, what the registries GFW reads hold, and the
 * owners those registries name. Frequent flag and name changes are a well known sign of the
 * shadow fleet, so the dossier shows them as a timeline with warnings.
 *
 * Owners that do not look like companies are shown without a name: registries also name
 * private owners of small fishing boats, and the map has no reason to publish them.
 */
import { iso2FromIso3 } from '../packages/ui/src/utils/iso3';

export type IdentityPeriod = {
  name: string | null;
  /** ISO 3166 alpha-2, lower case */
  flag: string | null;
  mmsi: string | null;
  imo: string | null;
  callsign: string | null;
  from: string | null;
  to: string | null;
};

export type OwnerPeriod = {
  /** Null when the owner does not look like a company */
  name: string | null;
  flag: string | null;
  from: string | null;
  to: string | null;
};

export type VesselIdentity = {
  mmsi: string;
  imo: string | null;
  /** What the ship sent on AIS, oldest first */
  ais: IdentityPeriod[];
  /** What the registries hold, oldest first */
  registry: IdentityPeriod[];
  owners: OwnerPeriod[];
  /** Plain-language warnings, most serious first */
  warnings: string[];
  fetchedAt: string;
};

/** A few stray messages under an identity are noise, not the ship */
const MIN_MESSAGES = 20;
const YEAR_MS = 365.25 * 24 * 3600e3;
/** Window for the flag-hopping and renaming warnings */
const RECENT_YEARS = 3;

export function isoTime(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  // GFW writes both "2012-05-25 15:16:29 UTC" and "2021-08-06T10:49:26Z"
  const s = String(raw).trim().replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d(:\d\d)?)\s*UTC$/, '$1T$2Z');
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

const clean = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s && s.toUpperCase() !== 'NULL' ? s : null;
};
const validImo = (v: unknown) => {
  const s = String(v ?? '').replace(/\D/g, '');
  return /^\d{7}$/.test(s) && s !== '0000000' ? s : null;
};

/** Legal forms and words that mark a company, in the languages the registries use */
const COMPANY =
  /\b(LTD|LIMITED|LLC|L\.L\.C|INC|CORP|CORPORATION|CO|COMPANY|S\.?A|S\.?A\.?S|AS|ASA|AB|OY|OYJ|A\/S|APS|GMBH|KG|BV|B\.V|NV|N\.V|PLC|LLP|LP|PTE|BHD|SDN|SRL|S\.R\.L|SPA|S\.P\.A|KFT|DOO|D\.O\.O|FZE|FZCO|FZC|DMCC|OOO|OAO|ZAO|PAO|AO|JSC|PJSC|OJSC|CJSC|SHIPPING|SHIP|SHIPS|MARITIME|MARINE|NAVIGATION|TANKERS?|TRADING|HOLDINGS?|GROUP|ENTERPRISES?|FLEET|OCEAN|LINES?|MANAGEMENT|SERVICES?|FISHING|FISHERIES|FISHERY|KOLKHOZ|ARTEL|FUND|BANK|LEASING|INVEST|INVESTMENTS?|GOVERNMENT|MINISTRY|STATE|AGENCY|AUTHORITY|NAVY|PORT|UNIVERSITY|INSTITUTE|ACADEMY|SOCIETY|ASSOCIATION|COOPERATIVE|PARTNERS|INTERNATIONAL|GLOBAL|ENERGY|OIL|GAS|PETROLEUM|LOGISTICS|TRANSPORT|SEA|SEAS|SEAWAYS|STAR|EXPRESS|OVERSEAS)\b|ООО|ОАО|ЗАО|ПАО|\bАО\b|ФГУП|ФГБУ/i;

export function looksLikeCompany(name: string): boolean {
  return COMPANY.test(name);
}

function periodOf(r: any): IdentityPeriod | null {
  const name = clean(r?.shipname);
  const mmsi = clean(r?.ssvid);
  if (!name && !mmsi) return null;
  return {
    name,
    flag: iso2FromIso3(r?.flag),
    mmsi,
    imo: validImo(r?.imo),
    callsign: clean(r?.callsign),
    from: isoTime(r?.transmissionDateFrom),
    to: isoTime(r?.transmissionDateTo),
  };
}

const byFrom = (a: { from: string | null }, b: { from: string | null }) =>
  (a.from ? Date.parse(a.from) : 0) - (b.from ? Date.parse(b.from) : 0);

/** Joins a period to the one before when the ship kept its name, flag and MMSI */
function merged(periods: IdentityPeriod[]): IdentityPeriod[] {
  const out: IdentityPeriod[] = [];
  for (const p of [...periods].sort(byFrom)) {
    const last = out[out.length - 1];
    if (last && last.name === p.name && last.flag === p.flag && last.mmsi === p.mmsi) {
      if (p.to && (!last.to || Date.parse(p.to) > Date.parse(last.to))) last.to = p.to;
      last.imo ||= p.imo;
      last.callsign ||= p.callsign;
      continue;
    }
    out.push({ ...p });
  }
  return out;
}

const normName = (s: string) => s.toUpperCase().replace(/[^A-Z0-9\u0400-\u04FF]/g, '');

/** The values in order, each with when it began; spelling variants of a name count as one */
function sequence(periods: IdentityPeriod[], key: 'flag' | 'name'): { value: string; from: string | null }[] {
  const out: { value: string; from: string | null }[] = [];
  for (const p of periods) {
    const value = p[key];
    if (!value) continue;
    const last = out[out.length - 1];
    if (last && (key === 'name' ? normName(last.value) === normName(value) : last.value === value)) continue;
    out.push({ value, from: p.from });
  }
  return out;
}

/** Changes (every value after the first) that began after `since`, as indexes into the sequence */
function recentChanges(seq: { from: string | null }[], since: number): number[] {
  return seq.map((c, i) => i).filter((i) => i > 0 && !!seq[i].from && Date.parse(seq[i].from!) >= since);
}

export const flagName = (iso2: string) => {
  try {
    return new Intl.DisplayNames(['nb'], { type: 'region' }).of(iso2.toUpperCase()) || iso2.toUpperCase();
  } catch {
    return iso2.toUpperCase();
  }
};

const monthYear = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';

function warningsFor(ais: IdentityPeriod[], registry: IdentityPeriod[], nowMs: number): string[] {
  const out: string[] = [];
  const since = nowMs - RECENT_YEARS * YEAR_MS;

  const flags = sequence(ais, 'flag');
  const flagChanges = recentChanges(flags, since);
  if (flagChanges.length >= 2) {
    const chain = flags.slice(flagChanges[0] - 1).map((f) => flagName(f.value));
    out.push(`Har byttet flagg ${flagChanges.length} ganger de siste ${RECENT_YEARS} årene: ${chain.join(' → ')}.`);
  } else if (flagChanges.length === 1) {
    const i = flagChanges[0];
    out.push(`Byttet flagg fra ${flagName(flags[i - 1].value)} til ${flagName(flags[i].value)} i ${monthYear(flags[i].from)}.`);
  }

  const names = sequence(ais, 'name');
  const nameChanges = recentChanges(names, since);
  if (nameChanges.length >= 2) {
    const chain = names.slice(nameChanges[0] - 1).map((n) => n.value);
    out.push(`Har skiftet navn ${nameChanges.length} ganger de siste ${RECENT_YEARS} årene: ${chain.join(' → ')}.`);
  }

  // The newest registry record against what the ship sends now
  const lastAis = ais[ais.length - 1];
  const lastReg = [...registry].reverse().find((r) => r.flag);
  if (
    lastAis?.flag &&
    lastReg?.flag &&
    lastAis.flag !== lastReg.flag &&
    lastReg.to &&
    nowMs - Date.parse(lastReg.to) < YEAR_MS
  ) {
    out.push(
      `AIS-flagget (${flagName(lastAis.flag)}) er et annet enn flagget i registeret (${flagName(lastReg.flag)}). Det kan være et nytt flagg registeret ikke har fått med seg, eller et falskt flagg.`
    );
  }
  return out;
}

/**
 * The identity history for the ship with this MMSI (and IMO, when known) from a GFW vessel
 * search. Only entries GFW itself links to the MMSI or IMO are used.
 */
export function vesselIdentityFrom(
  entries: any[],
  q: { mmsi: string; imo?: string | null },
  nowMs = Date.now()
): VesselIdentity {
  const imo = validImo(q.imo);
  const mine = (r: any) => String(r?.ssvid ?? '') === q.mmsi || (!!imo && validImo(r?.imo) === imo);
  const ownEntries = (entries || []).filter(
    (e) => (e?.selfReportedInfo || []).some(mine) || (e?.registryInfo || []).some(mine)
  );

  const ais: IdentityPeriod[] = [];
  const registry: IdentityPeriod[] = [];
  const owners: OwnerPeriod[] = [];
  const seenOwner = new Set<string>();
  for (const e of ownEntries) {
    for (const r of e.selfReportedInfo || []) {
      const p = periodOf(r);
      if (!p || !p.name) continue;
      if (Number(r.messagesCounter ?? MIN_MESSAGES) < MIN_MESSAGES) continue;
      ais.push(p);
    }
    for (const r of e.registryInfo || []) {
      const p = periodOf(r);
      if (p) registry.push(p);
    }
    for (const o of e.registryOwners || []) {
      const raw = clean(o?.name);
      const owner: OwnerPeriod = {
        name: raw && looksLikeCompany(raw) ? raw : null,
        flag: iso2FromIso3(o?.flag),
        from: isoTime(o?.dateFrom),
        to: isoTime(o?.dateTo),
      };
      const key = `${raw}|${owner.from}|${owner.to}`;
      if ((raw || owner.flag) && !seenOwner.has(key)) {
        seenOwner.add(key);
        owners.push(owner);
      }
    }
  }
  const aisMerged = merged(ais);
  const registryMerged = merged(registry);
  return {
    mmsi: q.mmsi,
    imo: imo || aisMerged.find((p) => p.imo)?.imo || registryMerged.find((p) => p.imo)?.imo || null,
    ais: aisMerged,
    registry: registryMerged,
    owners: owners.sort(byFrom),
    warnings: warningsFor(aisMerged, registryMerged, nowMs),
    fetchedAt: new Date(nowMs).toISOString(),
  };
}
