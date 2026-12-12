/**
 * A short report on a ship for the user's own use, built from what the dossier knows and opened
 * in a new tab to print or save as PDF: the main findings, identity and last position, names and
 * flags over time, list entries and the sources with links (and a Wayback Machine link to keep a
 * copy of list entries and ship pages). Everything from outside is escaped.
 */
import type { SpoofReason, VesselFeatureProps, VesselTrack } from '@svalmap/ui';
import { BASE_PATH, formatLatLonDm, navStatusLabel, shipTypeLabel } from '@svalmap/ui';
import type { IdentityState, VesselIdentity } from './VesselDossier';

type Listing = {
  kind: 'sanction' | 'shadow' | 'gur' | 'master' | 'fleetleaks';
  source: string;
  title: string;
  programmes: string[];
  listedName: string | null;
  listedImo: string | null;
  since: string | null;
  url: string | null;
  matchedBy: ('imo' | 'mmsi')[];
};

export type VesselReportInput = {
  vessel: VesselFeatureProps;
  sanctions: any | null;
  identity: IdentityState;
  spoofing: SpoofReason[];
  track: VesselTrack | null;
  note: string;
  /** Satellite image search for the ship's position and day */
  imageryUrl: string;
};

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const utc = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '–';
};

const day = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t)
    ? new Date(t).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : '–';
};

const monthYear = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('nb-NO', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '?';

const country = (iso2: string | null | undefined) => {
  if (!iso2) return 'ukjent';
  try {
    return new Intl.DisplayNames(['nb'], { type: 'region' }).of(iso2.toUpperCase()) || iso2.toUpperCase();
  } catch {
    return iso2.toUpperCase();
  }
};

const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const comma = (n: number, d = 1) => n.toFixed(d).replace('.', ',');

function ago(iso: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return '';
  const h = (Date.now() - t) / 3600e3;
  if (h < 1) return 'under en time';
  if (h < 48) return `${Math.round(h)} timer`;
  return `${Math.round(h / 24)} dager`;
}

const wayback = (url: string) => ({ save: `https://web.archive.org/save/${url}` });

/** `archive`: a page worth keeping a copy of (a list entry, a ship page), not an app or a front page */
type Source = { name: string; gives: string; when: string; url: string | null; archive?: boolean };

function authority(l: Listing): string {
  const t = `${l.source} ${l.title}`;
  if (/OFAC|\bUSA?\b|United States/i.test(t)) return 'USA';
  if (/\bUK\b|OFSI|United Kingdom|Storbritannia/i.test(t)) return 'Storbritannia';
  if (/\bEU\b|European|DMA/i.test(t)) return 'EU';
  if (/Canada/i.test(t)) return 'Canada';
  if (/Australia/i.test(t)) return 'Australia';
  if (/Switzerland|SECO|Sveits/i.test(t)) return 'Sveits';
  if (/Japan/i.test(t)) return 'Japan';
  if (/New Zealand/i.test(t)) return 'New Zealand';
  if (/Ukrain/i.test(t)) return 'Ukraina';
  return l.source;
}

const FEEDS: Record<string, [string, string]> = {
  aisstream: ['AISStream', 'https://aisstream.io/'],
  barentswatch: ['BarentsWatch (Kystverket)', 'https://www.barentswatch.no/ais/'],
  bw: ['BarentsWatch (Kystverket)', 'https://www.barentswatch.no/ais/'],
  digitraffic: ['Digitraffic (finske kyststasjoner)', 'https://www.digitraffic.fi/en/marine-traffic/'],
};

function trackSummary(track: VesselTrack | null): string | null {
  const pts = track?.points || [];
  if (pts.length < 2) return null;
  const ms = (t: number) => (t < 1e12 ? t * 1000 : t);
  let nm = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const rad = Math.PI / 180;
    const h =
      Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
    nm += (2 * 6371 * Math.asin(Math.sqrt(h))) / 1.852;
  }
  const first = new Date(ms(pts[0].t)).toISOString();
  const last = new Date(ms(pts[pts.length - 1].t)).toISOString();
  return `${pts.length} posisjoner fra ${utc(first)} til ${utc(last)}, omtrent ${Math.round(nm)} nautiske mil.`;
}

function identityRows(identity: VesselIdentity): string {
  const rows = [...identity.ais]
    .reverse()
    .map(
      (p) =>
        `<tr><td>${esc(monthYear(p.from))} – ${esc(monthYear(p.to))}</td><td><b>${esc(p.name)}</b></td><td>${esc(country(p.flag))}</td><td>${esc(p.mmsi ?? '–')}</td></tr>`
    )
    .join('');
  const owners = [...identity.owners]
    .reverse()
    .map(
      (o) =>
        `<tr><td>${esc(monthYear(o.from))} – ${esc(monthYear(o.to))}</td><td>${o.name ? esc(o.name) : '<i>Privat eier (navn ikke vist)</i>'}</td><td>${esc(country(o.flag))}</td></tr>`
    )
    .join('');
  return (
    (rows
      ? `<table><thead><tr><th>Periode</th><th>Navn på AIS</th><th>Flagg</th><th>MMSI</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="muted">Global Fishing Watch kjenner ikke skipet.</p>') +
    (owners
      ? `<h3>Eiere i skipsregistrene</h3><table><thead><tr><th>Periode</th><th>Eier</th><th>Land</th></tr></thead><tbody>${owners}</tbody></table>`
      : '')
  );
}

export function buildVesselReport(input: VesselReportInput, mapUrl: string): string {
  const { vessel: v, sanctions, identity, spoofing, track, note, imageryUrl } = input;
  const now = new Date().toISOString();
  const listings: Listing[] = Array.isArray(sanctions?.listings) ? sanctions.listings : [];
  const sanctionLists = listings.filter((l) => l.kind === 'sanction');
  const shadow = !!v.shadowfleet || listings.some((l) => l.kind === 'shadow');
  const master = listings.some((l) => l.kind === 'master') || !!v.sanctionedMaster;
  const fleetleaks = listings.some((l) => l.kind === 'fleetleaks');
  const ident = identity && !('error' in identity) ? identity : null;
  const hasPos = v.lat != null && v.lon != null && Number.isFinite(v.lat) && Number.isFinite(v.lon);
  const name = v.name || `MMSI ${v.mmsi}`;

  // Findings: facts only
  const findings: string[] = [];
  if (sanctionLists.length) {
    const who = [...new Set(sanctionLists.map(authority))];
    const mmsiOnly = sanctionLists.every((l) => !l.matchedBy?.includes('imo'));
    findings.push(
      `Står på sanksjonslister fra ${who.join(', ')}${mmsiOnly ? ', men treffet gjelder bare MMSI-nummeret, som kan være gjenbrukt' : ''}.`
    );
  } else if (v.sanctioned) {
    findings.push('Er merket som sanksjonert i kartets lister.');
  }
  if (shadow) findings.push('Er oppført i ukrainsk etterretnings (GUR) oversikt over skyggeflåten.');
  if (master) findings.push('Kapteinen står på GURs liste over sanksjonerte kapteiner.');
  if (fleetleaks) findings.push('FleetLeaks oppgir skipet som del av den russiske skyggeflåten.');
  for (const w of ident?.warnings || []) findings.push(w);
  if (spoofing.length) findings.push(`Tegn på AIS-forfalskning: ${spoofing[0].text}`);
  if (v.lastSeenOnly) {
    findings.push('Er ikke hørt på AIS; posisjonen er siste kjente fra Global Fishing Watch.');
  } else if (v.timestamp) {
    findings.push(
      `Siste AIS-signal for ${ago(v.timestamp)} siden (${utc(v.timestamp)})${hasPos ? `, ved ${formatLatLonDm(v.lat as number, v.lon as number)}` : ''}.`
    );
  }
  if (!sanctionLists.length && !shadow && !master && !ident?.warnings.length && !spoofing.length) {
    findings.unshift('Ingen treff på sanksjonslistene og ingen tegn på identitetsbytte eller AIS-forfalskning i dataene.');
  }

  const speed = num(v.speed);
  const course = num(v.course);
  const facts: [string, string][] = [
    ['Navn', v.name || '–'],
    ['MMSI', v.mmsi],
    ['IMO', v.imo || '–'],
    ['Type', shipTypeLabel(v.shipType) || 'Ikke oppgitt'],
    ['Flagg (AIS)', v.country || country(v.flag)],
    ['Destinasjon', v.destination || '–'],
    ['ETA', v.eta || '–'],
    ['Status', v.status != null && v.status !== '' ? navStatusLabel(v.status) : '–'],
    ['Posisjon', hasPos ? `${formatLatLonDm(v.lat as number, v.lon as number)} (${(v.lat as number).toFixed(5)}, ${(v.lon as number).toFixed(5)})` : '–'],
    ['Fart og kurs', `${speed != null ? `${comma(speed)} kn` : '–'} · ${course != null ? `${comma(course)}°` : '–'}`],
    ['Siste signal', v.lastSeenOnly ? 'Ikke hørt på AIS' : utc(v.timestamp)],
  ];

  const sources: Source[] = [];
  const feeds = String(v.source || '')
    .split('+')
    .map((f) => FEEDS[f])
    .filter(Boolean);
  for (const [feed, url] of feeds) {
    sources.push({ name: `AIS via ${feed}`, gives: 'Posisjon, fart, kurs og oppgitte data', when: utc(v.timestamp), url });
  }
  for (const l of listings) {
    sources.push({
      name: `${l.source}: ${l.title}`,
      gives: [l.programmes?.join(', '), l.since ? `oppført ${day(l.since)}` : '', l.matchedBy?.length ? `treff på ${l.matchedBy.join(' og ').toUpperCase()}` : '']
        .filter(Boolean)
        .join(' · '),
      when: '–',
      url: l.url,
      archive: true,
    });
  }
  if (ident) {
    sources.push({
      name: 'Global Fishing Watch, skipsidentitet',
      gives: 'Navn, flagg og eiere over tid',
      when: utc(ident.fetchedAt),
      url: 'https://globalfishingwatch.org/map',
    });
  }
  const imoOk = !!v.imo && /^\d{7}$/.test(v.imo);
  sources.push({
    name: 'VesselFinder',
    gives: 'Bilde, data og posisjonshistorikk',
    when: '–',
    url: `https://www.vesselfinder.com/vessels/details/${imoOk ? v.imo : v.mmsi}`,
    archive: true,
  });
  if (hasPos) {
    sources.push({ name: 'Copernicus Browser (Sentinel-2)', gives: 'Satellittbilde av posisjonen', when: day(v.timestamp), url: imageryUrl });
  }

  const sourceRows = sources
    .map((s, i) => {
      const links = !s.url
        ? '–'
        : s.archive
          ? `<a href="${esc(s.url)}">Åpne</a> · <a href="${esc(wayback(s.url).save)}">Arkiver</a>`
          : `<a href="${esc(s.url)}">Åpne</a>`;
      return `<tr><td>${i + 1}</td><td><b>${esc(s.name)}</b><div class="muted">${esc(s.gives)}</div></td><td>${esc(s.when)}</td><td class="links">${links}</td></tr>`;
    })
    .join('');

  const flagIcon = `${location.origin}${BASE_PATH}/flag-icons/${esc(v.flag || 'xx')}.svg`;
  const trackLine = trackSummary(track);

  return `<!DOCTYPE html>
<html lang="nb">
<head>
<meta charset="utf-8">
<title>Rapport – ${esc(name)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font: 13px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #0f172a; margin: 0; background: #e2e8f0; }
  .page { max-width: 820px; margin: 24px auto; background: #fff; padding: 36px 44px; box-shadow: 0 2px 12px rgba(15,23,42,.15); }
  .bar { position: sticky; top: 0; background: #0f172a; color: #e2e8f0; padding: 10px 16px; display: flex; gap: 12px; align-items: center; justify-content: center; font-size: 13px; z-index: 1; }
  .bar button { background: #38bdf8; color: #0f172a; border: 0; border-radius: 6px; padding: 6px 14px; font-weight: 600; cursor: pointer; }
  .kicker { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #64748b; margin-top: 14px; }
  h1 { font-size: 24px; margin: 2px 0 2px; display: flex; align-items: center; gap: 10px; }
  h1 img { width: 26px; height: 18px; border: 1px solid #cbd5e1; border-radius: 2px; }
  .sub { color: #475569; }
  .meta { font-size: 11.5px; color: #64748b; margin-top: 6px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; }
  h2 { font-size: 14px; margin: 22px 0 6px; text-transform: uppercase; letter-spacing: .05em; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
  h3 { font-size: 12.5px; margin: 12px 0 4px; }
  ul.findings { margin: 4px 0; padding-left: 20px; }
  ul.findings li { margin: 3px 0; }
  .note { white-space: pre-wrap; margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0; font-size: 12px; }
  th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #e2e8f0; }
  th { font-size: 11px; color: #475569; font-weight: 600; background: #f8fafc; }
  dl { display: grid; grid-template-columns: 130px 1fr; gap: 3px 12px; margin: 4px 0; }
  dt { color: #64748b; }
  dd { margin: 0; }
  .muted { color: #64748b; font-size: 11.5px; }
  .links { white-space: nowrap; font-size: 11.5px; }
  a { color: #0369a1; }
  @media print {
    body { background: #fff; }
    .bar { display: none; }
    .page { margin: 0; box-shadow: none; padding: 0; max-width: none; }
    a { color: #0f172a; text-decoration: none; }
    .links { display: none; }
    @page { size: A4; margin: 16mm 14mm; }
  }
</style>
</head>
<body>
<div class="bar"><button onclick="window.print()">Skriv ut / lagre som PDF</button></div>
<div class="page">
  <div class="kicker">Skipsrapport</div>
  <h1><img src="${flagIcon}" alt="" onerror="this.style.display='none'">${esc(name)}</h1>
  <div class="sub">${esc(shipTypeLabel(v.shipType) || 'Type ikke oppgitt')} · ${esc(v.country || country(v.flag))} · MMSI ${esc(v.mmsi)}${v.imo ? ` · IMO ${esc(v.imo)}` : ''}</div>
  <div class="meta">Laget ${esc(utc(now))} med NorthWatch · <a href="${esc(mapUrl)}">Åpne skipet i kartet</a></div>

  <h2>Hovedfunn</h2>
  <ul class="findings">${findings.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>

  ${note.trim() ? `<h2>Mine notater</h2><p class="note">${esc(note.trim())}</p>` : ''}

  <h2>Identitet og siste posisjon</h2>
  <dl>${facts.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('')}</dl>
  ${trackLine ? `<p class="muted">Spor i kartet: ${esc(trackLine)}</p>` : ''}

  ${
    ident
      ? `<h2>Navn og flagg over tid</h2>${identityRows(ident)}`
      : ''
  }

  ${
    listings.length
      ? `<h2>Lister</h2><table><thead><tr><th>Liste</th><th>Program</th><th>Oppført som</th><th>Treff på</th></tr></thead><tbody>${listings
          .map(
            (l) =>
              `<tr><td>${esc(l.source)}<div class="muted">${esc(l.title)}</div></td><td>${esc(l.programmes?.join(', ') || '–')}${l.since ? `<div class="muted">siden ${esc(day(l.since))}</div>` : ''}</td><td>${esc(l.listedName || '–')}${l.listedImo ? `<div class="muted">IMO ${esc(l.listedImo)}</div>` : ''}</td><td>${esc((l.matchedBy || []).join(', ').toUpperCase() || '–')}</td></tr>`
          )
          .join('')}</tbody></table>`
      : ''
  }

  ${
    spoofing.length
      ? `<h2>Tegn på AIS-forfalskning</h2><ul class="findings">${spoofing.map((r) => `<li>${esc(r.text)} <span class="muted">(${esc(utc(r.at))})</span></li>`).join('')}</ul>`
      : ''
  }

  <h2>Kilder</h2>
  <table><thead><tr><th>#</th><th>Kilde</th><th>Tidspunkt</th><th class="links">Lenker</th></tr></thead><tbody>${sourceRows}</tbody></table>
</div>
</body>
</html>`;
}

/** Opens the report in a new tab, to print or save as PDF */
export function openVesselReport(input: VesselReportInput): void {
  const mapUrl = `${location.origin}${location.pathname}?mmsi=${encodeURIComponent(input.vessel.mmsi)}`;
  const html = buildVesselReport(input, mapUrl);
  const tab = window.open('', '_blank');
  if (tab) {
    tab.document.open();
    tab.document.write(html);
    tab.document.close();
    return;
  }
  // Pop-ups blocked: download the report instead
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = `rapport-${input.vessel.mmsi}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
