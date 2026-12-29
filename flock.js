/* The Flock board: every site, every spot, color coded by status, plus the bird drawer. */
import { S, act, draft, setDraft, clearDraft, rerender } from './state.js';
import { h, icon, textOn, toast, today, fmtShort, fmtLong, field, dateInput, statusDot } from './ui.js';

const L = window.Logic;
const EMPTY = '__empty';

// ---------- board ----------

function matches(bird) {
  const q = L.normBand(S.ui.search);
  if (q && !(bird && L.normBand(bird.band).includes(q))) return false;
  if (S.ui.focus) {
    if (S.ui.focus === EMPTY) return !bird;
    return !!bird && bird.status === S.ui.focus;
  }
  return true;
}

function filtering() {
  return !!(L.normBand(S.ui.search) || S.ui.focus);
}

export function renderFlock() {
  const d = S.data;
  const counts = L.flockCounts(d);
  const chips = d.statuses.map((st) => chip(st.id, st.label, st.color, counts.byStatus[st.id] || 0));
  chips.push(chip(EMPTY, 'Empty', null, counts.empty));

  const searchInput = h('input', {
    type: 'search',
    class: 'input input-search',
    placeholder: 'Find a band number',
    'aria-label': 'Find a band number',
    value: S.ui.search,
    spellcheck: 'false',
    autocomplete: 'off',
    'data-key': 'flock-search',
    oninput: (e) => {
      S.ui.search = e.target.value;
      updateHighlights();
    },
    onkeydown: (e) => {
      if (e.key === 'Enter') openFirstMatch();
      if (e.key === 'Escape' && S.ui.search) {
        e.stopPropagation();
        S.ui.search = '';
        e.target.value = '';
        updateHighlights();
      }
    },
  });

  return h(
    'div',
    { class: 'page flock-page' },
    h(
      'div',
      { class: 'toolbar' },
      h('div', { class: 'search' }, icon('search'), searchInput),
      h('span', { class: 'search-note', id: 'search-note', 'aria-live': 'polite' }, searchNote()),
      h('div', { class: 'legend', role: 'group', 'aria-label': 'Highlight birds by status' }, chips),
      h('button', { class: 'btn btn-quiet print-btn', type: 'button', onclick: () => window.print(), title: 'Print the board' }, icon('print'), 'Print')
    ),
    h('p', { class: 'print-title' }, `Field chickens on ${fmtLong(today())}`),
    counts.birds ? null : starterCard(),
    h('div', { class: ['sites', filtering() && 'is-filtering'] }, d.sites.map(siteCard))
  );
}

const STARTER_KEY = 'fct.starterDismissed';

/** On an empty board, offers to load the birds from the team's 10/27 bleed tube labels. */
function starterCard() {
  try {
    if (localStorage.getItem(STARTER_KEY) === '1') return null;
  } catch {
    // storage unavailable: just show the card
  }
  const F = L.STARTER_FLOCK;
  const total = F.sites.reduce((n, [, birds]) => n + birds.length, 0);
  const skips = F.sites.reduce((n, [, birds]) => n + birds.filter((b) => b.endsWith('*')).length, 0);
  return h(
    'section',
    { class: 'card starter' },
    h(
      'div',
      { class: 'starter-text' },
      h('h2', { class: 'card-title' }, 'Start with your current flock'),
      h('p', {}, `Your ${F.source} list ${total} birds across the 8 sites. Load them instead of typing each band number. The ${skips} marked SKIP are set to Skipped and the rest to Baselined; you can change any of them afterward.`)
    ),
    h(
      'div',
      { class: 'starter-actions' },
      h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          'data-key': 'starter-load',
          onclick: () =>
            act({ type: 'flock.loadStarter' }, (res) => {
              if (res.ok) toast(`Loaded ${res.result.count} birds from the ${F.source}.`);
            }),
        },
        `Load ${total} birds`
      ),
      h(
        'button',
        {
          class: 'btn btn-quiet',
          type: 'button',
          onclick: () => {
            try {
              localStorage.setItem(STARTER_KEY, '1');
            } catch {
              // not remembered; the card comes back next time the board is empty
            }
            rerender();
          },
        },
        'No thanks'
      )
    )
  );
}

function chip(id, label, color, count) {
  const active = S.ui.focus === id;
  return h(
    'button',
    {
      type: 'button',
      class: ['chip', active && 'is-active'],
      'aria-pressed': active ? 'true' : 'false',
      title: active ? 'Show all birds' : `Highlight ${label} birds`,
      onclick: () => {
        S.ui.focus = active ? null : id;
        rerender();
      },
    },
    h('span', { class: ['chip-swatch', !color && 'is-empty'], style: color ? { '--c': color } : null }),
    h('span', { class: 'chip-label' }, label),
    h('span', { class: 'chip-count' }, String(count))
  );
}

function siteCard(site) {
  const filled = site.slots.filter(Boolean).length;
  const rows = [];
  for (let r = 0; r < site.rows; r++) {
    const tiles = [];
    for (let c = 0; c < site.cols; c++) tiles.push(tile(site, r * site.cols + c));
    rows.push(h('div', { class: 'site-row', style: { '--cols': String(site.cols) } }, h('span', { class: 'row-label' }, `Row ${r + 1}`), tiles));
  }
  return h(
    'section',
    { class: 'site', 'aria-label': site.name },
    h('header', { class: 'site-head' }, h('h2', { class: 'site-name' }, site.name), h('span', { class: 'site-count' }, `${filled} of ${site.slots.length}`)),
    rows
  );
}

function tile(site, slot) {
  const bird = site.slots[slot];
  const sel = S.ui.sel;
  const selected = !!sel && sel.siteId === site.id && sel.slot === slot;
  const spot = L.spotLabel(site, slot);
  const common = {
    type: 'button',
    'data-key': `tile:${site.id}:${slot}`,
    'data-site': site.id,
    'data-slot': String(slot),
    'aria-pressed': selected ? 'true' : 'false',
    onclick: () => select(site.id, slot),
  };
  if (!bird) {
    return h(
      'button',
      { ...common, class: ['tile', 'tile-empty', selected && 'is-selected', !matches(null) && 'is-dim'], 'aria-label': `${site.name}, ${spot}, empty. Add a bird.` },
      h('span', { class: 'tile-add' }, icon('plus', 20), 'Add bird')
    );
  }
  const st = L.statusById(S.data, bird.status);
  const color = st ? st.color : '#8A96A3';
  const label = st ? st.label : 'Unknown';
  const since = bird.statusSince ? `since ${fmtShort(bird.statusSince)}` : '';
  const sinceEl = bird.statusSince ? h('span', { class: 'tile-since' }, h('span', { class: 'since-word' }, 'since '), fmtShort(bird.statusSince)) : null;
  return h(
    'button',
    {
      ...common,
      class: ['tile', selected && 'is-selected', !matches(bird) && 'is-dim'],
      style: { '--c': color, '--fg': textOn(color) },
      'data-band': bird.band,
      'aria-label': `${site.name}, ${spot}, band ${bird.band}, ${label}${since ? ' ' + since : ''}`,
      title: bird.notes ? `Notes: ${bird.notes}` : null,
    },
    h('span', { class: 'tile-band' }, bird.band),
    h('span', { class: 'tile-status' }, label),
    sinceEl,
    bird.notes ? h('span', { class: 'tile-note', 'aria-hidden': 'true' }) : null
  );
}

/** Dims tiles that don't match the search without redrawing the board (keeps typing smooth). */
export function updateHighlights() {
  const board = document.querySelector('.sites');
  if (!board) return;
  board.classList.toggle('is-filtering', filtering());
  for (const el of board.querySelectorAll('.tile')) {
    const site = S.data.sites.find((s) => s.id === el.dataset.site);
    const bird = site ? site.slots[Number(el.dataset.slot)] : null;
    el.classList.toggle('is-dim', !matches(bird));
  }
  const note = document.getElementById('search-note');
  if (note) note.textContent = searchNote();
}

function searchMatches() {
  const q = L.normBand(S.ui.search);
  const out = [];
  if (!q) return out;
  for (const site of S.data.sites) {
    site.slots.forEach((b, i) => {
      if (b && L.normBand(b.band).includes(q)) out.push({ site, slot: i, bird: b, exact: L.normBand(b.band) === q });
    });
  }
  return out;
}

function searchNote() {
  if (!L.normBand(S.ui.search)) return '';
  const n = searchMatches().length;
  if (!n) return 'No bird with that band number';
  return n === 1 ? '1 match. Press Enter to open it.' : `${n} matches`;
}

function openFirstMatch() {
  const list = searchMatches();
  const pick = list.find((m) => m.exact) || list[0];
  if (pick) select(pick.site.id, pick.slot);
}

/**
 * Leaving a spot: notes being typed are saved (by blurring the field), and band numbers
 * typed but never saved are dropped so they don't reappear the next time.
 */
function leaveSpot() {
  const active = document.activeElement;
  if (active && active.dataset && active.dataset.key === 'bird-notes') active.blur();
  for (const k of Object.keys(S.ui.drafts)) {
    if (k.startsWith('add:band:') || k.startsWith('add:notes:') || k.startsWith('band:') || k.startsWith('remove:')) delete S.ui.drafts[k];
  }
  S.ui.removing = null;
}

export function select(siteId, slot) {
  const same = S.ui.sel && S.ui.sel.siteId === siteId && S.ui.sel.slot === slot;
  if (!same) leaveSpot();
  S.ui.sel = { siteId, slot };
  const site = S.data.sites.find((s) => s.id === siteId);
  S.ui.focusKey = site && !site.slots[slot] ? 'add-band' : null;
  rerender();
}

export function closeDrawer() {
  if (!S.ui.sel) return false;
  const key = `tile:${S.ui.sel.siteId}:${S.ui.sel.slot}`;
  leaveSpot();
  S.ui.sel = null;
  S.ui.focusKey = key;
  rerender();
  return true;
}

// ---------- drawer ----------

export function renderDrawer(el) {
  const sel = S.ui.tab === 'flock' ? S.ui.sel : null;
  const site = sel ? S.data.sites.find((s) => s.id === sel.siteId) : null;
  if (!site || sel.slot >= site.slots.length) {
    if (S.ui.tab === 'flock') S.ui.sel = null;
    el.hidden = true;
    el.replaceChildren();
    document.body.classList.remove('drawer-open');
    return;
  }
  const bird = site.slots[sel.slot];
  el.hidden = false;
  document.body.classList.add('drawer-open');
  const st = bird ? L.statusById(S.data, bird.status) : null;
  el.replaceChildren(
    h(
      'div',
      { class: ['drawer-head', bird && 'has-bird'], style: bird ? { '--c': st ? st.color : '#8A96A3', '--fg': textOn(st ? st.color : '#8A96A3') } : null },
      h('div', { class: 'drawer-heading' }, h('h2', { class: 'drawer-title' }, bird ? `Band ${bird.band}` : 'Empty spot'), h('p', { class: 'drawer-sub' }, `${site.name}, ${L.spotLabel(site, sel.slot).toLowerCase()}`)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: closeDrawer }, icon('x', 20))
    ),
    h('div', { class: 'drawer-body' }, bird ? birdPanel(site, sel.slot, bird) : addPanel(site, sel.slot))
  );
}

function statusPicker(current, onPick, name) {
  return h(
    'div',
    { class: 'status-grid', role: 'group', 'aria-label': name },
    S.data.statuses.map((st) => {
      const on = st.id === current;
      return h(
        'button',
        {
          type: 'button',
          class: ['status-btn', on && 'is-on'],
          style: { '--c': st.color, '--fg': textOn(st.color) },
          'aria-pressed': on ? 'true' : 'false',
          'data-status': st.id,
          onclick: () => onPick(st.id),
        },
        h('span', { class: 'status-swatch' }),
        st.label,
        on ? icon('check', 16) : null
      );
    })
  );
}

function addPanel(site, slot) {
  const keyBand = `add:band:${site.id}:${slot}`;
  const keyNotes = `add:notes:${site.id}:${slot}`;
  const status = L.statusById(S.data, draft('add:status', '')) ? draft('add:status', '') : L.defaultStatusId(S.data);
  const date = draft('add:date', today());

  const submit = async () => {
    // Read what is typed now, not what was there when the panel was drawn.
    const action = { type: 'bird.add', siteId: site.id, slot, band: draft(keyBand, ''), status, date: draft('add:date', today()), notes: draft(keyNotes, '') };
    await act(action, (res) => {
      if (!res.ok) {
        S.ui.focusKey = 'add-band';
        return;
      }
      clearDraft(keyBand, keyNotes);
      const next = L.nextEmptySpot(S.data, site.id, slot);
      if (next) {
        S.ui.sel = next;
        S.ui.focusKey = 'add-band';
      } else {
        S.ui.sel = { siteId: site.id, slot };
        toast('Every spot now has a bird.');
      }
    });
  };

  const bandInput = h('input', {
    class: 'input input-band',
    id: 'add-band',
    'data-key': 'add-band',
    value: draft(keyBand, ''),
    maxlength: String(L.MAX_BAND),
    autocomplete: 'off',
    spellcheck: 'false',
    oninput: (e) => setDraft(keyBand, e.target.value),
  });

  return h(
    'form',
    {
      class: 'panel',
      onsubmit: (e) => {
        e.preventDefault();
        submit();
      },
    },
    h('h3', { class: 'panel-title' }, 'Add a bird'),
    field('Band number', bandInput),
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'field-label' }, 'Status'),
      statusPicker(status, (id) => {
        setDraft('add:status', id);
        S.ui.focusKey = 'add-band';
        rerender();
      }, 'Status for the new bird')
    ),
    field('Date placed', dateInput('add-date', date, (v) => setDraft('add:date', v))),
    field(
      'Notes (optional)',
      h('textarea', { class: 'input input-notes', rows: '2', 'data-key': 'add-notes', value: draft(keyNotes, ''), maxlength: String(L.MAX_NOTES), oninput: (e) => setDraft(keyNotes, e.target.value) })
    ),
    h('div', { class: 'panel-actions' }, h('button', { class: 'btn btn-primary', type: 'submit', 'data-key': 'add-submit' }, icon('plus'), 'Add bird')),
    h('p', { class: 'hint' }, 'Press Enter to add this bird and move to the next empty spot.')
  );
}

function birdPanel(site, slot, bird) {
  const keyBand = `band:${bird.id}`;
  const keyNotes = `notes:${bird.id}`;
  const st = L.statusById(S.data, bird.status);
  const base = { siteId: site.id, slot, birdId: bird.id };
  const changeDate = draft('status:date', today());

  // Band number
  const bandInput = h('input', {
    class: 'input input-band',
    id: 'bird-band',
    'data-key': 'bird-band',
    value: draft(keyBand, bird.band),
    maxlength: String(L.MAX_BAND),
    autocomplete: 'off',
    spellcheck: 'false',
    oninput: (e) => {
      setDraft(keyBand, e.target.value);
      saveBtn.disabled = e.target.value.trim() === bird.band;
    },
    onkeydown: (e) => {
      if (e.key === 'Escape' && e.target.value !== bird.band) {
        e.stopPropagation();
        clearDraft(keyBand);
        e.target.value = bird.band;
        saveBtn.disabled = true;
      }
    },
  });
  const saveBtn = h('button', { class: 'btn', type: 'submit', 'data-key': 'save-band', disabled: draft(keyBand, bird.band).trim() === bird.band }, 'Save');
  const bandForm = h(
    'form',
    {
      class: 'field',
      onsubmit: async (e) => {
        e.preventDefault();
        await act({ type: 'bird.setBand', ...base, band: draft(keyBand, bird.band) }, (res) => {
          if (res.ok) {
            clearDraft(keyBand);
            toast('Band number saved.');
          } else S.ui.focusKey = 'bird-band';
        });
      },
    },
    h('label', { class: 'field-label', for: 'bird-band' }, 'Band number'),
    h('div', { class: 'inline' }, bandInput, saveBtn)
  );

  // Status
  const pick = (id) => {
    if (id === bird.status) return;
    act({ type: 'bird.setStatus', ...base, status: id, date: draft('status:date', today()) });
  };
  const useToday = h(
    'button',
    {
      class: 'link-btn',
      type: 'button',
      hidden: changeDate === today(),
      onclick: () => {
        clearDraft('status:date');
        rerender();
      },
    },
    'Use today'
  );
  const statusBlock = h(
    'div',
    { class: 'field' },
    h('span', { class: 'field-label' }, 'Status'),
    statusPicker(bird.status, pick, 'Status'),
    h('p', { class: 'status-since' }, statusDot(st), bird.statusSince ? ` since ${fmtLong(bird.statusSince)}` : ''),
    h(
      'div',
      { class: 'change-date' },
      h('label', { for: 'status-date' }, 'Date for status changes'),
      dateInput(
        'status-date',
        changeDate,
        (v) => {
          setDraft('status:date', v || today());
          useToday.hidden = !v || v === today();
        },
        { id: 'status-date' }
      ),
      useToday
    )
  );

  // Notes save when you click away
  const notes = h('textarea', {
    class: 'input input-notes',
    id: 'bird-notes',
    rows: '3',
    'data-key': 'bird-notes',
    value: draft(keyNotes, bird.notes),
    maxlength: String(L.MAX_NOTES),
    placeholder: 'Anything the team should know about this bird',
    oninput: (e) => setDraft(keyNotes, e.target.value),
    onblur: () => saveNotes(),
    onkeydown: (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        saveNotes();
      }
    },
  });
  const saveNotes = () => {
    const value = draft(keyNotes, bird.notes);
    if (value.trim() === bird.notes.trim()) {
      clearDraft(keyNotes);
      return;
    }
    act({ type: 'bird.setNotes', ...base, notes: value }, (res) => {
      if (res.ok) clearDraft(keyNotes);
    });
  };

  return h(
    'div',
    { class: 'panel' },
    bandForm,
    statusBlock,
    field('Notes', notes, 'Saved when you click away.'),
    h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Placed'), h('dd', {}, bird.placed ? fmtLong(bird.placed) : 'Not recorded'))),
    h('div', { class: 'drawer-section' }, h('h3', { class: 'panel-title' }, 'History'), birdHistory(bird)),
    S.ui.removing === bird.id
      ? removeForm(site, slot, bird)
      : h(
          'div',
          { class: 'panel-foot' },
          h(
            'button',
            {
              class: 'btn btn-danger-quiet',
              type: 'button',
              'data-key': 'remove-open',
              onclick: () => {
                S.ui.removing = bird.id;
                S.ui.focusKey = 'remove-reason-0';
                rerender();
              },
            },
            icon('trash'),
            'Remove bird'
          )
        )
  );
}

function birdHistory(bird) {
  const list = S.data.history
    .filter((e) => e.birdId === bird.id)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.ts < b.ts ? 1 : -1));
  if (!list.length) return h('p', { class: 'muted' }, 'No changes yet.');
  const shown = list.slice(0, 8);
  return h(
    'div',
    {},
    h(
      'ol',
      { class: 'mini-history' },
      shown.map((e) =>
        h(
          'li',
          {},
          h('span', { class: 'mh-date' }, fmtShort(e.date)),
          h('span', { class: 'mh-text' }, describe(e)),
          e.by ? h('span', { class: 'mh-by' }, e.by) : null
        )
      )
    ),
    h(
      'button',
      {
        class: 'link-btn',
        type: 'button',
        onclick: () => {
          S.ui.tab = 'history';
          S.ui.history.q = bird.band;
          S.ui.history.kind = 'all';
          S.ui.history.site = 'all';
          rerender();
        },
      },
      list.length > shown.length ? `See all ${list.length} changes in History` : 'Open in History'
    )
  );
}

/** A short description of a history entry, with status colors where it helps. */
export function describe(e) {
  const statusOf = (id, label) => statusDot(L.statusById(S.data, id), label);
  if (e.kind === 'status') return [statusOf(e.from, e.fromLabel), ' to ', statusOf(e.to, e.toLabel)];
  if (e.kind === 'added') return ['Added as ', statusOf(e.to, e.toLabel)];
  if (e.kind === 'band') return `Band number ${e.from} changed to ${e.to}`;
  if (e.kind === 'notes') return e.text;
  if (e.kind === 'removed') return `Removed: ${e.reason}${e.note ? ', ' + e.note : ''}`;
  return e.text || '';
}

function removeForm(site, slot, bird) {
  const reason = draft('remove:reason', L.REMOVE_REASONS[0]);
  const note = draft('remove:note', '');
  const date = draft('remove:date', today());
  const cancel = () => {
    S.ui.removing = null;
    clearDraft('remove:reason', 'remove:note', 'remove:date');
    S.ui.focusKey = 'remove-open';
    rerender();
  };
  return h(
    'form',
    {
      class: 'remove-box',
      onsubmit: async (e) => {
        e.preventDefault();
        const band = bird.band;
        const action = {
          type: 'bird.remove',
          siteId: site.id,
          slot,
          birdId: bird.id,
          reason: draft('remove:reason', L.REMOVE_REASONS[0]),
          note: draft('remove:note', ''),
          date: draft('remove:date', today()),
        };
        await act(action, (res) => {
          if (!res.ok) return;
          S.ui.removing = null;
          clearDraft('remove:reason', 'remove:note', 'remove:date');
          S.ui.focusKey = 'add-band';
          const historyId = res.result.historyId;
          toast(`Removed bird ${band} from ${site.name}.`, {
            action: 'Undo',
            actionIcon: 'undo',
            timeout: 12000,
            onAction: () =>
              act({ type: 'bird.restore', historyId }, (r) => {
                if (r.ok) {
                  S.ui.tab = 'flock';
                  S.ui.sel = { siteId: r.result.siteId, slot: r.result.slot };
                  toast(`Bird ${band} is back.`);
                }
              }),
          });
        });
      },
      onkeydown: (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancel();
        }
      },
    },
    h('h3', { class: 'panel-title' }, `Remove bird ${bird.band}`),
    h('p', { class: 'muted' }, 'The spot becomes empty so you can add a replacement. This bird stays in the history.'),
    h(
      'fieldset',
      { class: 'field reason-set' },
      h('legend', { class: 'field-label' }, 'Reason'),
      h(
        'div',
        { class: 'reason-grid' },
        L.REMOVE_REASONS.map((r, i) =>
          h(
            'label',
            { class: ['reason', r === reason && 'is-on'] },
            h('input', {
              type: 'radio',
              name: 'remove-reason',
              value: r,
              checked: r === reason,
              'data-key': `remove-reason-${i}`,
              onchange: () => {
                setDraft('remove:reason', r);
                S.ui.focusKey = `remove-reason-${i}`;
                rerender();
              },
            }),
            r
          )
        )
      )
    ),
    field('Note (optional)', h('input', { class: 'input', value: note, maxlength: '300', 'data-key': 'remove-note', oninput: (e) => setDraft('remove:note', e.target.value) })),
    field('Date', dateInput('remove-date', date, (v) => setDraft('remove:date', v))),
    h('div', { class: 'panel-actions' }, h('button', { class: 'btn btn-danger', type: 'submit' }, icon('trash'), 'Remove bird'), h('button', { class: 'btn', type: 'button', onclick: cancel }, 'Cancel'))
  );
}
