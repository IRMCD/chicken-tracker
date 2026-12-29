/* The History tab: every change, newest first, with filters. */
import { S, rerender } from './state.js';
import { h, icon, fmtLong, fmtStamp } from './ui.js';
import { describe } from './flock.js';
import { exportExcel } from './actions.js';
import { inCloud, isPhone, loadOlderHistory } from './cloud.js';

const L = window.Logic;

const KINDS = [
  { id: 'all', label: 'All changes', match: () => true },
  { id: 'status', label: 'Status changes', match: (k) => k === 'status' },
  { id: 'birds', label: 'Birds added or removed', match: (k) => k === 'added' || k === 'removed' },
  { id: 'band', label: 'Band number changes', match: (k) => k === 'band' },
  { id: 'notes', label: 'Notes', match: (k) => k === 'notes' },
  { id: 'food', label: 'Food', match: (k) => k === 'food' },
  { id: 'other', label: 'Sites and data', match: (k) => k === 'site' || k === 'data' },
];

/** Birds whose band number matches, now or before a band change, so a search shows each one's whole story. */
function matchingBirds(q) {
  const ids = new Set();
  const hit = (v) => v && String(v).toLowerCase().includes(q);
  for (const e of S.data.history) {
    if (e.birdId && (hit(e.band) || (e.kind === 'band' && (hit(e.from) || hit(e.to))))) ids.add(e.birdId);
  }
  for (const site of S.data.sites) for (const b of site.slots) if (b && hit(b.band)) ids.add(b.id);
  return ids;
}

function filtered() {
  const H = S.ui.history;
  const kind = KINDS.find((k) => k.id === H.kind) || KINDS[0];
  const q = H.q.trim().toLowerCase();
  const birds = q ? matchingBirds(q) : null;
  return S.data.history
    .filter((e) => kind.match(e.kind))
    .filter((e) => H.site === 'all' || e.siteId === H.site)
    .filter((e) => {
      if (!q) return true;
      if (e.birdId && birds.has(e.birdId)) return true;
      return [e.band, e.siteName, e.itemName, e.text, e.by, e.reason].some((v) => v && String(v).toLowerCase().includes(q));
    })
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
}

export function renderHistory() {
  const H = S.ui.history;
  const rows = filtered();
  const shown = rows.slice(0, H.limit);
  const siteNames = new Map(S.data.sites.map((s) => [s.id, s.name]));
  return h(
    'div',
    { class: 'page history-page' },
    h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, 'History'), h('button', { class: 'btn', type: 'button', onclick: exportExcel }, icon('sheet'), 'Export to Excel')),
    h(
      'div',
      { class: 'filters' },
      h(
        'div',
        { class: 'search' },
        icon('search'),
        h('input', {
          type: 'search',
          class: 'input input-search',
          placeholder: 'Search band number, site, note or initials',
          'aria-label': 'Search the history',
          'data-key': 'history-q',
          value: H.q,
          spellcheck: 'false',
          oninput: (e) => {
            H.q = e.target.value;
            H.limit = 200;
            rerender();
          },
        })
      ),
      h(
        'select',
        {
          class: 'input input-select',
          'aria-label': 'Site',
          'data-key': 'history-site',
          onchange: (e) => {
            H.site = e.target.value;
            H.limit = 200;
            rerender();
          },
        },
        h('option', { value: 'all', selected: H.site === 'all' }, 'All sites'),
        S.data.sites.map((s) => h('option', { value: s.id, selected: H.site === s.id }, s.name))
      ),
      h(
        'select',
        {
          class: 'input input-select',
          'aria-label': 'Type of change',
          'data-key': 'history-kind',
          onchange: (e) => {
            H.kind = e.target.value;
            H.limit = 200;
            rerender();
          },
        },
        KINDS.map((k) => h('option', { value: k.id, selected: H.kind === k.id }, k.label))
      ),
      h('span', { class: 'muted filter-count' }, rows.length === 1 ? '1 change' : `${rows.length.toLocaleString('en-US')} changes`)
    ),
    rows.length
      ? h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'table history-table' },
            h('thead', {}, h('tr', {}, ['Date', 'Site', 'Spot', 'Band', 'Change', 'By'].map((t) => h('th', { scope: 'col' }, t)))),
            h(
              'tbody',
              {},
              shown.map((e) =>
                h(
                  'tr',
                  {},
                  h('td', { class: 'nowrap', title: e.ts ? `Entered ${fmtStamp(e.ts)}` : null }, fmtLong(e.date)),
                  h('td', {}, e.siteName || (e.siteId && siteNames.get(e.siteId)) || (e.itemName ? 'Food' : '')),
                  h('td', { class: 'nowrap' }, e.spot || ''),
                  h('td', { class: 'band-cell' }, e.band || ''),
                  h('td', { class: 'change-cell' }, describe(e)),
                  h('td', {}, e.by || '')
                )
              )
            )
          )
        )
      : h('div', { class: 'empty-state' }, h('h2', {}, S.data.history.length ? 'No changes match' : 'No changes yet'), h('p', {}, S.data.history.length ? 'Try a different search or filter.' : 'Changes to birds, food and sites show up here.')),
    rows.length > shown.length
      ? h(
          'button',
          {
            class: 'btn btn-quiet',
            type: 'button',
            onclick: () => {
              H.limit += 500;
              rerender();
            },
          },
          `Show more (${(rows.length - shown.length).toLocaleString('en-US')} older)`
        )
      : inCloud() && isPhone() && S.cloud && S.cloud.historyMore
        ? h('button', { class: 'btn btn-quiet', type: 'button', disabled: !!S.ui.historyLoading, onclick: loadOlderHistory }, S.ui.historyLoading ? 'Loading…' : 'Load older changes')
        : null
  );
}
