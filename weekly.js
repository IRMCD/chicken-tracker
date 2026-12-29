/* The Weekly docs tab: bleed tube labels, test tube labels and the ELISA plate layout. */
import { S, rerender } from './state.js';
import { h, icon, toast, textOn, today } from './ui.js';
import { beforeFileJob } from './cloud.js';

const L = window.Logic;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function W() {
  if (!S.ui.weekly) S.ui.weekly = { date: today(), created: {}, busy: false };
  return S.ui.weekly;
}

function weekday(day) {
  const [y, m, d] = day.split('-').map(Number);
  return WEEKDAYS[new Date(y, m - 1, d).getDay()];
}

async function create(kinds) {
  const w = W();
  if (w.busy) return;
  w.busy = true;
  rerender();
  let r;
  try {
    await beforeFileJob();
    r = await window.chickenApi.createDocs(kinds, w.date);
  } catch {
    r = { ok: false, error: 'The documents could not be created.' };
  }
  w.busy = false;
  if (r.files) for (const f of r.files) w.created[f.kind] = { name: f.name, path: f.path, date: w.date };
  rerender();
  if (!r.ok) {
    if (!r.canceled) toast(r.error, { kind: 'error' });
    return;
  }
  if (r.openError) {
    toast(`Created ${r.files.length === 1 ? r.files[0].name : r.files.length + ' docs'}, but Word could not open ${r.files.length === 1 ? 'it' : 'them'}: ${r.openError}`, { kind: 'error' });
    return;
  }
  toast(r.files.length === 1 ? `Created ${r.files[0].name}. It is opening in Word.` : `Created ${r.files.length} docs for ${L.fmtMonthDay(w.date)}. They are opening in Word.`);
}

async function openDoc(file) {
  const r = await window.chickenApi.openDoc(file);
  if (!r.ok) toast(r.error || 'The file could not be opened.', { kind: 'error' });
}

async function openFolder() {
  const r = await window.chickenApi.openDocsFolder();
  if (!r.ok) toast(r.error || 'The folder could not be opened.', { kind: 'error' });
}

export function renderWeekly() {
  const w = W();
  const d = S.data;
  const counts = L.flockCounts(d);
  const valid = L.isDate(w.date);
  const day = valid ? w.date : today();

  const head = h(
    'div',
    { class: 'page-head' },
    h('h1', { class: 'page-title' }, 'Weekly docs'),
    h('button', { class: 'btn', type: 'button', onclick: openFolder, title: S.info && S.info.docsDir }, icon('folder'), 'Open folder')
  );

  if (!counts.birds) {
    return h(
      'div',
      { class: 'page weekly-page' },
      head,
      h(
        'div',
        { class: 'empty-state' },
        h('h2', {}, 'No birds on the board yet'),
        h('p', {}, 'The labels and the plate fill in from the Flock board, in site order.'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { S.ui.tab = 'flock'; rerender(); } }, 'Go to Flock')
      )
    );
  }

  const roster = L.weeklyRoster(d);
  const skipped = roster.filter((r) => r.bird && r.skip).length;
  const noNumber = d.sites.filter((s) => !L.parseSiteName(s.name).number);
  const layout = L.plateLayout(d);

  const dateInput = h('input', {
    type: 'date',
    class: 'input input-date',
    id: 'weekly-date',
    'data-key': 'weekly-date',
    value: w.date,
    required: true,
    onchange: (e) => {
      w.date = e.target.value;
      rerender();
    },
  });

  const bar = h(
    'section',
    { class: 'card weekly-bar' },
    h(
      'div',
      { class: 'weekly-date' },
      h('label', { class: 'field-label', for: 'weekly-date' }, 'Date on the docs'),
      h('div', { class: 'inline' }, dateInput, h('span', { class: 'muted weekday' }, valid ? weekday(w.date) : 'Pick a date'))
    ),
    h(
      'p',
      { class: 'weekly-summary' },
      `${counts.birds} birds at ${d.sites.length} sites. `,
      skipped === 1
        ? `1 is not bled this week: its bleed label says SKIP ${L.fmtMonthDay(day)} and its plate well stays empty.`
        : skipped
          ? `${skipped} are not bled this week: their bleed labels say SKIP ${L.fmtMonthDay(day)} and their plate wells stay empty.`
          : 'Every bird is bled this week.'
    ),
    h(
      'button',
      { class: 'btn btn-primary', type: 'button', 'data-key': 'create-all', disabled: !valid || w.busy, onclick: () => create(['bleed', 'testtube', 'plate']) },
      icon('doc'),
      w.busy ? 'Creating…' : 'Create all three'
    )
  );

  const notes = [];
  if (noNumber.length) {
    notes.push(
      h(
        'div',
        { class: 'note-bar' },
        icon('alert'),
        h('span', {}, `Start each site name with its number, like 017 Ryall, so the labels and plate can show it. Missing a number: ${noNumber.map((s) => s.name).join(', ')}.`),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { S.ui.tab = 'settings'; rerender(); } }, 'Open Settings')
      )
    );
  }
  if (layout.overflow) {
    notes.push(h('div', { class: 'note-bar' }, icon('alert'), h('span', {}, `The plate holds 96 wells, so the last ${layout.wells.length - 96} are left off. Use fewer sites or split them over two plates.`)));
  }

  return h(
    'div',
    { class: 'page weekly-page' },
    head,
    bar,
    notes,
    h('div', { class: 'weekly-grid' }, plateCard(layout, day), h('div', { class: 'weekly-side' }, bleedCard(day), tubeCard(day)))
  );
}

function createdLine(kind) {
  const c = W().created[kind];
  if (!c) return null;
  return h(
    'p',
    { class: 'created-line' },
    icon('check', 16),
    h('span', {}, `Saved as ${c.name}`),
    h('button', { class: 'link-btn', type: 'button', onclick: () => openDoc(c.path) }, 'Open')
  );
}

function createButton(kind, label) {
  const w = W();
  return h(
    'button',
    { class: 'btn', type: 'button', 'data-key': `create-${kind}`, disabled: !L.isDate(w.date) || w.busy, onclick: () => create([kind]) },
    icon('doc'),
    label
  );
}

// ---------- plate ----------

function plateCard(layout, day) {
  const cols = Math.min(layout.cols, 12);
  const byPos = new Map(layout.wells.map((w) => [w.row + ':' + w.col, w]));
  const cells = [h('div', { class: 'plate-corner' })];
  for (let c = 0; c < cols; c++) cells.push(h('div', { class: 'plate-colhead' }, String(c + 1)));
  for (let r = 0; r < 8; r++) {
    cells.push(h('div', { class: 'plate-rowhead' }, 'ABCDEFGH'[r]));
    for (let c = 0; c < cols; c++) {
      const w = byPos.get(r + ':' + c);
      if (!w) {
        cells.push(h('div', { class: 'well well-unused' }));
        continue;
      }
      const tip = w.kind === 'control' ? `${w.well}: control` : w.kind === 'blank' ? `${w.well}: ${w.band ? 'band ' + w.band + ' is not bled this week' : 'empty spot'}` : `${w.well}: band ${w.band}`;
      cells.push(
        h(
          'div',
          {
            class: ['well', 'well-' + w.kind],
            style: w.kind === 'control' ? null : { '--c': w.color, '--fg': textOn(w.color) },
            title: tip,
            'data-well': w.well,
          },
          w.text
        )
      );
    }
  }
  const groups = L.plateKey(S.data);
  return h(
    'section',
    { class: 'card doc-card plate-card' },
    h('div', { class: 'doc-head' }, h('h2', { class: 'card-title' }, 'ELISA plate layout'), h('span', { class: 'muted' }, `ELISA PLATE LAYOUT ${L.fmtSlashDate(day)}`)),
    h('div', { class: 'plate', style: { '--cols': String(cols) }, role: 'img', 'aria-label': `Plate layout with ${layout.wells.length} wells` }, cells),
    h(
      'div',
      { class: 'plate-key' },
      groups.map((g) =>
        h(
          'div',
          { class: 'key-group' },
          h('h3', { class: 'key-heading' }, g.heading),
          h('ul', {}, g.sites.map((s) => h('li', {}, h('span', { class: 'key-swatch', style: { '--c': s.color } }), s.text)))
        )
      )
    ),
    h('p', { class: 'doc-note' }, 'Controls go in A1 to D1. Each site keeps one well per spot, filled down each column in site order. Birds that are not bled, and empty spots, show just the site number.'),
    h('div', { class: 'doc-actions' }, createButton('plate', 'Create ELISA plate layout'), createdLine('plate'))
  );
}

// ---------- labels ----------

function bleedCard(day) {
  const labels = L.bleedLabels(S.data, day);
  const pages = Math.max(1, Math.ceil(labels.length / 30));
  const sample = labels.find((l) => l.skip) || labels[0];
  return h(
    'section',
    { class: 'card doc-card' },
    h('div', { class: 'doc-head' }, h('h2', { class: 'card-title' }, 'Bleed tube labels')),
    h('p', { class: 'doc-meta' }, `${labels.length} labels on ${pages} ${pages === 1 ? 'page' : 'pages'}, 3 across. Filled down each column in site order.`),
    h(
      'div',
      { class: 'label-sample label-bleed', 'aria-label': 'Sample label' },
      h('span', { class: sample.skip ? 'is-bold' : '' }, sample.site),
      h('span', { class: sample.skip ? 'is-bold' : '' }, sample.band),
      sample.skip ? h('span', { class: 'is-bold' }, sample.skipText) : null
    ),
    h('div', { class: 'doc-actions' }, createButton('bleed', 'Create bleed tube labels'), createdLine('bleed'))
  );
}

function tubeCard(day) {
  const labels = L.testTubeLabels(S.data, day);
  const sample = labels[0];
  return h(
    'section',
    { class: 'card doc-card' },
    h('div', { class: 'doc-head' }, h('h2', { class: 'card-title' }, 'Test tube labels')),
    h('p', { class: 'doc-meta' }, `${labels.length} of 80 labels on an Avery 5167 sheet, 4 across. Filled across each row in site order.`),
    h(
      'div',
      { class: 'label-sample label-tube', 'aria-label': 'Sample label' },
      h('span', { class: 'is-under' }, 'Indian River MCD'),
      h('span', {}, h('b', {}, `Bird #: ${sample.band}`), `   Site #: ${sample.siteNumber}`),
      h('span', { class: 'is-center' }, `Date: ${sample.date}`)
    ),
    h('div', { class: 'doc-actions' }, createButton('testtube', 'Create test tube labels'), createdLine('testtube'))
  );
}
