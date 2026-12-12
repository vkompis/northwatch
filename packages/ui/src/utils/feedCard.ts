import type { DotSymbol } from './mapSymbols';

export const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "11. des. 01:04 UTC" */
export function utcWhen(iso: unknown): string {
  const t = Date.parse(String(iso ?? ''));
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const day = d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${day} ${d.toISOString().slice(11, 16)} UTC`;
}

/** The dot the layer draws, for the card's head */
function swatch(s: DotSymbol): string {
  const edge = s.stroke ? s.strokeWidth ?? 1.5 : 0;
  return (
    `<svg class="feed-swatch" width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true">` +
    `<circle r="5.5" fill="${s.color}" fill-opacity="${s.opacity}" />` +
    (edge ? `<circle r="${5.5 + edge / 2}" fill="none" stroke="${s.stroke}" stroke-width="${edge}" />` : '') +
    `</svg>`
  );
}

/** A hover card in the frame of the ship card (vesselHover.ts); all text is escaped */
export function feedCard(c: {
  symbol: DotSymbol;
  title: string;
  meta?: string;
  stats: [string, string][];
  rows: [string, string][];
  note?: string;
  link?: { href: string; text: string };
}): string {
  return (
    `<div class="svalmap-ship-hover feed-hover">` +
    `<div class="ssh-head">${swatch(c.symbol)}` +
    `<div class="ssh-title"><div class="ssh-name">${esc(c.title)}</div>` +
    (c.meta ? `<div class="ssh-meta">${esc(c.meta)}</div>` : '') +
    `</div></div>` +
    `<div class="ssh-stats">` +
    c.stats.map(([k, v]) => `<div class="ssh-stat"><span class="ssh-k">${esc(k)}</span><span class="ssh-v">${esc(v)}</span></div>`).join('') +
    `</div>` +
    `<div class="ssh-body">` +
    c.rows
      .filter(([, v]) => v)
      .map(([k, v]) => `<div class="ssh-row"><span class="ssh-k">${esc(k)}</span><span class="ssh-v">${esc(v)}</span></div>`)
      .join('') +
    (c.note ? `<div class="feed-note">${esc(c.note)}</div>` : '') +
    (c.link
      ? `<a class="air-link" href="${esc(c.link.href)}" target="_blank" rel="noopener noreferrer">${esc(c.link.text)}</a>`
      : '') +
    `</div></div>`
  );
}
