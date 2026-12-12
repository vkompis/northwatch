/**
 * A one-page intelligence note on a ship, built from what the dossier knows and opened in a
 * new tab to edit, print or save as PDF. It sets out the findings, leaves the assessment to the
 * analyst (with a confidence level and the usual probability words), lists every source with
 * a note on how far to trust it and a link to archive it in the Wayback Machine, and ends with
 * what the data cannot tell. Everything from outside is escaped.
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

const wayback = (url: string) => ({
  save: `https://web.archive.org/save/${url}`,
  copies: `https://web.archive.org/web/*/${url}`,
});

/** How far to trust each kind of source, in plain words */
const TRUST = {
  officialList: 'Offisiell kilde. Pålitelig for at oppføringen finnes; treff bare på MMSI må kontrolleres.',
  gur: 'Myndighet i en part i krigen. Godt dokumentert, men ikke nøytral.',
  opensanctions: 'Samler offisielle lister. Pålitelig, men kan ligge litt etter kildene.',
  fleetleaks: 'Åpen kilde, ikke offisiell. Bruk som støtte, ikke alene.',
  ais: 'Sendt av skipet selv. Kan slås av eller forfalskes.',
  gfw: 'Forskningsorganisasjon. Utledet fra AIS og registre; koblingene er beregnet, ikke bekreftet.',
  lookup: 'Kommersiell AIS-tjeneste. Nyttig for å sammenligne, ikke en uavhengig kilde.',
  imagery: 'Satellittbilde. Uavhengig av AIS, men et skip er bare noen piksler i Sentinel-2.',
};

/** `archive`: a page worth keeping a copy of (a list entry, a ship page), not an app or a front page */
type Source = { name: string; gives: string; trust: string; when: string; url: string | null; archive?: boolean };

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

  // Findings: facts only, the assessment is the analyst's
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
    sources.push({ name: `AIS via ${feed}`, gives: 'Posisjon, fart, kurs og oppgitte data', trust: TRUST.ais, when: utc(v.timestamp), url });
  }
  for (const l of listings) {
    const trust =
      l.source === 'GUR' ? TRUST.gur : l.source === 'OpenSanctions' ? TRUST.opensanctions : l.kind === 'fleetleaks' ? TRUST.fleetleaks : TRUST.officialList;
    sources.push({
      name: `${l.source}: ${l.title}`,
      gives: [l.programmes?.join(', '), l.since ? `oppført ${day(l.since)}` : '', l.matchedBy?.length ? `treff på ${l.matchedBy.join(' og ').toUpperCase()}` : '']
        .filter(Boolean)
        .join(' · '),
      trust,
      when: '–',
      url: l.url,
      archive: true,
    });
  }
  if (ident) {
    sources.push({
      name: 'Global Fishing Watch, skipsidentitet',
      gives: 'Navn, flagg og eiere over tid',
      trust: TRUST.gfw,
      when: utc(ident.fetchedAt),
      url: 'https://globalfishingwatch.org/map',
    });
  }
  const imoOk = !!v.imo && /^\d{7}$/.test(v.imo);
  sources.push({
    name: 'VesselFinder',
    gives: 'Bilde, data og posisjonshistorikk',
    trust: TRUST.lookup,
    when: '–',
    url: `https://www.vesselfinder.com/vessels/details/${imoOk ? v.imo : v.mmsi}`,
    archive: true,
  });
  if (hasPos) {
    sources.push({ name: 'Copernicus Browser (Sentinel-2)', gives: 'Satellittbilde av posisjonen', trust: TRUST.imagery, when: day(v.timestamp), url: imageryUrl });
  }

  const sourceRows = sources
    .map((s, i) => {
      const links = !s.url
        ? '–'
        : s.archive
          ? `<a href="${esc(s.url)}">Åpne</a> · <a href="${esc(wayback(s.url).save)}">Arkiver</a> · <a href="${esc(wayback(s.url).copies)}">Arkiverte kopier</a>`
          : `<a href="${esc(s.url)}">Åpne</a>`;
      return `<tr><td>${i + 1}</td><td><b>${esc(s.name)}</b><div class="muted">${esc(s.gives)}</div></td><td>${esc(s.trust)}</td><td>${esc(s.when)}</td><td class="links">${links}</td></tr>`;
    })
    .join('');

  const flagIcon = `${location.origin}${BASE_PATH}/flag-icons/${esc(v.flag || 'xx')}.svg`;
  const trackLine = trackSummary(track);

  return `<!DOCTYPE html>
<html lang="nb">
<head>
<meta charset="utf-8">
<title>Etterretningsnotat – ${esc(name)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font: 13px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #0f172a; margin: 0; background: #e2e8f0; }
  .page { max-width: 820px; margin: 24px auto; background: #fff; padding: 36px 44px; box-shadow: 0 2px 12px rgba(15,23,42,.15); }
  .bar { position: sticky; top: 0; background: #0f172a; color: #e2e8f0; padding: 10px 16px; display: flex; gap: 12px; align-items: center; justify-content: center; font-size: 13px; z-index: 1; }
  .bar button { background: #38bdf8; color: #0f172a; border: 0; border-radius: 6px; padding: 6px 14px; font-weight: 600; cursor: pointer; }
  .marking { text-align: center; font-size: 11px; font-weight: 700; letter-spacing: .12em; color: #475569; }
  .kicker { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #64748b; margin-top: 14px; }
  h1 { font-size: 24px; margin: 2px 0 2px; display: flex; align-items: center; gap: 10px; }
  h1 img { width: 26px; height: 18px; border: 1px solid #cbd5e1; border-radius: 2px; }
  .sub { color: #475569; }
  .meta { font-size: 11.5px; color: #64748b; margin-top: 6px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; }
  h2 { font-size: 14px; margin: 22px 0 6px; text-transform: uppercase; letter-spacing: .05em; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
  h3 { font-size: 12.5px; margin: 12px 0 4px; }
  ul.findings { margin: 4px 0; padding-left: 20px; }
  ul.findings li { margin: 3px 0; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0; font-size: 12px; }
  th, td { text-align: left; vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #e2e8f0; }
  th { font-size: 11px; color: #475569; font-weight: 600; background: #f8fafc; }
  dl { display: grid; grid-template-columns: 130px 1fr; gap: 3px 12px; margin: 4px 0; }
  dt { color: #64748b; }
  dd { margin: 0; }
  .muted { color: #64748b; font-size: 11.5px; }
  .assess { border: 1px dashed #94a3b8; border-radius: 6px; padding: 10px 12px; min-height: 90px; outline: none; }
  .assess:empty::before { content: attr(data-placeholder); color: #94a3b8; }
  .scale { font-size: 11px; color: #64748b; margin-top: 6px; }
  .links { white-space: nowrap; font-size: 11.5px; }
  a { color: #0369a1; }
  select { font: inherit; padding: 2px 6px; }
  .foot { margin-top: 26px; font-size: 11px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 8px; }
  @media print {
    body { background: #fff; }
    .bar { display: none; }
    .page { margin: 0; box-shadow: none; padding: 0; max-width: none; }
    .assess { border-color: #cbd5e1; }
    .assess:empty { display: none; }
    a { color: #0f172a; text-decoration: none; }
    .links { display: none; }
    @page { size: A4; margin: 16mm 14mm; }
  }
</style>
</head>
<body>
<div class="bar">Skriv vurderingen din i feltet under, og lagre som PDF. <button onclick="window.print()">Skriv ut / lagre som PDF</button></div>
<div class="page">
  <div class="marking">ÅPEN · KUN ÅPNE KILDER</div>
  <div class="kicker">Etterretningsnotat · Fartøy</div>
  <h1><img src="${flagIcon}" alt="" onerror="this.style.display='none'">${esc(name)}</h1>
  <div class="sub">${esc(shipTypeLabel(v.shipType) || 'Type ikke oppgitt')} · ${esc(v.country || country(v.flag))} · MMSI ${esc(v.mmsi)}${v.imo ? ` · IMO ${esc(v.imo)}` : ''}</div>
  <div class="meta">Laget ${esc(utc(now))} med NorthWatch · <a href="${esc(mapUrl)}">Åpne skipet i kartet</a></div>

  <h2>Hovedfunn</h2>
  <ul class="findings">${findings.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>

  <h2>Vurdering</h2>
  <div>Grad av sikkerhet:
    <select aria-label="Grad av sikkerhet">
      <option>Ikke vurdert</option><option>Lav</option><option>Moderat</option><option>Høy</option>
    </select>
  </div>
  <div class="assess" contenteditable="true" data-placeholder="Hva betyr funnene? Hvilke andre forklaringer finnes, og hva skal til for å avkrefte dem? Hva bør undersøkes videre?">${esc(note)}</div>
  <div class="scale">Sannsynlighetsord: svært usannsynlig (under 10 %) · usannsynlig (10–40 %) · like sannsynlig som ikke (40–60 %) · sannsynlig (60–90 %) · svært sannsynlig (over 90 %).</div>

  <h2>Identitet og siste posisjon</h2>
  <dl>${facts.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('')}</dl>
  ${trackLine ? `<p class="muted">Spor i kartet: ${esc(trackLine)}</p>` : ''}

  ${
    ident
      ? `<h2>Navn og flagg over tid</h2>${identityRows(ident)}<p class="muted">Fra Global Fishing Watch. Flagget på AIS følger MMSI-nummeret; koblingen mellom identitetene er beregnet av GFW.</p>`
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
  <table><thead><tr><th>#</th><th>Kilde</th><th>Vurdering av kilden</th><th>Tidspunkt</th><th class="links">Lenker</th></tr></thead><tbody>${sourceRows}</tbody></table>
  <p class="muted">«Arkiver» lagrer en kopi i Wayback Machine, så kilden kan vises senere selv om den endres.</p>

  <h2>Begrensninger</h2>
  <ul class="findings">
    <li>AIS sendes av skipet selv og kan slås av eller forfalskes. At et skip ikke vises, betyr ikke at det ikke er der.</li>
    <li>Et listetreff bare på MMSI kan skyldes at nummeret er gjenbrukt av et annet skip.</li>
    <li>Kartet bygger på åpne kilder med ulik forsinkelse. Kontroller kildene før du bygger videre på funnene.</li>
  </ul>

  <div class="foot">Laget med NorthWatch fra åpne kilder ${esc(utc(now))}. Noen kilder (Global Fishing Watch, OpenSanctions) kan bare brukes ikke-kommersielt.</div>
</div>
</body>
</html>`;
}

/** Opens the note in a new tab; the tab can be edited, printed and saved as PDF */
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
  // Pop-ups blocked: download the note instead
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = `notat-${input.vessel.mmsi}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
