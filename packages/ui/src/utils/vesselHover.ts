/** Compact ship hover card HTML (NAIS-inspired, dark SvalMap chrome). */

import {
  HEADER_COLORS,
  headerTextColor,
  type VesselCategory,
} from './vesselCategory';
import { BASE_PATH } from './siteMode';
import { shipTypeLabel } from './shipClass';

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDeg(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  return `${v.toFixed(digits)}°`;
}

function fmtSpeed(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return `${Number(n).toFixed(1).replace('.', ',')} kn`;
}

/** Degrees + decimal minutes, e.g. 76° 21.245' N */
export function formatLatLonDm(lat: number, lon: number): string {
  const fmt = (deg: number, pos: string, neg: string) => {
    const hemi = deg >= 0 ? pos : neg;
    const a = Math.abs(deg);
    const d = Math.floor(a);
    const m = (a - d) * 60;
    return `${d}° ${m.toFixed(3)}' ${hemi}`;
  };
  return `${fmt(lat, 'N', 'S')}, ${fmt(lon, 'Ø', 'V')}`;
}

function relativeAge(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 60) return `for ${sec} s siden`;
  const min = Math.round(sec / 60);
  if (min < 60) return `for ${min} min siden`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `for ${hr} t siden`;
  const days = Math.round(hr / 24);
  return `for ${days} d siden`;
}

function sourceLabel(source: string | null | undefined): string {
  const s = String(source || '').toLowerCase();
  if (!s) return '';
  if (s.includes('aisstream')) return 'AISStream';
  if (s.includes('barents') || s.includes('bw') || s.includes('kyst')) return 'kyststasjon';
  if (s.includes('digitraffic')) return 'finsk kyststasjon';
  if (s.includes('gfw')) return 'Global Fishing Watch';
  return source as string;
}

export type VesselHoverInput = {
  mmsi?: string | null;
  name?: string | null;
  label?: string | null;
  category?: VesselCategory | string | null;
  country?: string | null;
  flag?: string | null;
  shipType?: string | null;
  heading?: number | null;
  course?: number | null;
  speed?: number | null;
  destination?: string | null;
  timestamp?: string | null;
  source?: string | null;
  lon?: number | null;
  lat?: number | null;
  sanctioned?: number | boolean | null;
  shadowfleet?: number | boolean | null;
  sanctionedMaster?: number | boolean | null;
  spoofing?: number | boolean | null;
  lastSeenOnly?: number | boolean | null;
};

function isFlagOn(v: number | boolean | string | null | undefined): boolean {
  return v === true || v === 1 || v === '1';
}

export function buildVesselHoverHtml(p: VesselHoverInput): string {
  const cat = (p.category as VesselCategory) || 'rest';
  const accent = HEADER_COLORS[cat] || HEADER_COLORS.rest;
  const titleColor = headerTextColor(cat in HEADER_COLORS ? cat : 'rest');
  const name = p.name || p.label || (p.mmsi ? `MMSI ${p.mmsi}` : 'Ukjent fartøy');
  const flag = (p.flag || 'xx').toLowerCase();
  const country = p.country || 'Ukjent';
  const type =
    p.shipType && String(p.shipType).toLowerCase() !== 'not available'
      ? shipTypeLabel(p.shipType)
      : null;
  const heading =
    p.heading != null && Number(p.heading) !== 511 ? Number(p.heading) : null;
  const course = p.course != null ? Number(p.course) : null;
  const dest = p.destination || null;
  const lon = p.lon != null ? Number(p.lon) : null;
  const lat = p.lat != null ? Number(p.lat) : null;
  const pos =
    lon != null && lat != null && Number.isFinite(lon) && Number.isFinite(lat)
      ? formatLatLonDm(lat, lon)
      : null;
  const when = p.timestamp
    ? new Date(p.timestamp).toLocaleString('nb-NO', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;
  const age = relativeAge(p.timestamp || null);
  const via = sourceLabel(p.source);
  const updatedBits = [age, via ? `fra ${via}` : ''].filter(Boolean).join(' · ');
  const sanctioned = isFlagOn(p.sanctioned);
  const shadow = isFlagOn(p.shadowfleet);
  const master = !sanctioned && isFlagOn(p.sanctionedMaster);
  const spoofing = isFlagOn(p.spoofing);
  const lastSeenOnly = isFlagOn(p.lastSeenOnly);

  const markerBg =
    cat === 'rest' ? 'rgba(15,23,42,0.9)' : accent;

  const badges =
    (sanctioned
      ? `<div class="ssh-badge ssh-badge-sanction">` +
        `<img src="${BASE_PATH}/markers/Circles/Sanksjon.svg" alt="" width="14" height="11" />` +
        `<span>Sanksjonert fartøy</span></div>`
      : '') +
    (shadow
      ? `<div class="ssh-badge ssh-badge-shadow">` +
        `<img src="${BASE_PATH}/markers/Circles/shadowtriangle.svg" alt="" width="14" height="11" />` +
        `<span>Russisk skyggeflåte</span></div>`
      : '') +
    (master
      ? `<div class="ssh-badge ssh-badge-master">` +
        `<img src="${BASE_PATH}/markers/Circles/masterbadge.svg" alt="" width="13" height="13" />` +
        `<span>Sanksjonert kaptein</span></div>`
      : '') +
    (spoofing
      ? `<div class="ssh-badge ssh-badge-spoof">` +
        `<img src="${BASE_PATH}/markers/Circles/spoofring.svg" alt="" width="13" height="13" />` +
        `<span>Mulig AIS-forfalskning</span></div>`
      : '') +
    (lastSeenOnly
      ? `<div class="ssh-badge ssh-badge-lastseen">` +
        `<img src="${BASE_PATH}/markers/Circles/lastseenring.svg" alt="" width="13" height="13" />` +
        `<span>Siste kjente posisjon</span></div>`
      : '');

  return (
    `<div class="svalmap-ship-hover">` +
    `<div class="ssh-head">` +
    `<span class="ssh-marker" style="background:${esc(markerBg)};color:${esc(titleColor)}">◆</span>` +
    `<div class="ssh-title">` +
    `<div class="ssh-name">${esc(name)}</div>` +
    `<div class="ssh-flagline">` +
    `<img class="ssh-flag" src="${BASE_PATH}/flag-icons/${esc(flag)}.svg" alt="" width="14" height="10" />` +
    `<span>${esc(country)}</span>` +
    `</div>` +
    `<div class="ssh-meta">` +
    (type ? `<span>${esc(type)}</span>` : '') +
    (type && p.mmsi ? `<span class="ssh-sep">·</span>` : '') +
    (p.mmsi ? `<span class="ssh-mmsi">${esc(p.mmsi)}</span>` : '') +
    `</div>` +
    (badges ? `<div class="ssh-badges">${badges}</div>` : '') +
    `</div></div>` +
    `<div class="ssh-stats">` +
    `<div class="ssh-stat"><span class="ssh-k">Retning</span><span class="ssh-v">${esc(fmtDeg(heading, 0))}</span></div>` +
    `<div class="ssh-stat"><span class="ssh-k">Kurs</span><span class="ssh-v">${esc(fmtDeg(course, 0))}</span></div>` +
    `<div class="ssh-stat"><span class="ssh-k">Fart</span><span class="ssh-v">${esc(fmtSpeed(p.speed))}</span></div>` +
    `</div>` +
    `<div class="ssh-body">` +
    (dest
      ? `<div class="ssh-row"><span class="ssh-k">Destinasjon</span><span class="ssh-v">${esc(dest)}</span></div>`
      : '') +
    (pos
      ? `<div class="ssh-row"><span class="ssh-k">Posisjon</span><span class="ssh-v">${esc(pos)}</span></div>`
      : '') +
    (when
      ? `<div class="ssh-row"><span class="ssh-k">Oppdatert</span><span class="ssh-v">${esc(when)}${
          updatedBits ? `<span class="ssh-age">${esc(updatedBits)}</span>` : ''
        }</span></div>`
      : '') +
    `</div></div>`
  );
}
