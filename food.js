/* The Food tab: what is on hand, deliveries, use, counts and the log. */
import { S, act, draft, setDraft, clearDraft, rerender } from './state.js';
import { h, icon, today, fmtShort, fmtLong, fmtStamp, field, dateInput, confirmDialog, toast } from './ui.js';

const L = window.Logic;

const STATE_TEXT = { ok: 'In stock', low: 'Low', out: 'Out' };

export function lowCount() {
  if (!S.data) return 0;
  const sum = L.foodSummary(S.data, today());
  return S.data.food.items.filter((it) => sum[it.id].state !== 'ok').length;
}

export function renderFood() {
  const d = S.data;
  const sum = L.foodSummary(d, today());
  const items = d.food.items;
  const F = S.ui.food;
  return h(
    'div',
    { class: 'page food-page' },
    h(
      'div',
      { class: 'page-head' },
      h('h1', { class: 'page-title' }, 'Food'),
      !F.adding &&
        h(
          'button',
          {
            class: 'btn btn-primary',
            type: 'button',
            'data-key': 'food-add-open',
            onclick: () => {
              F.adding = true;
              S.ui.focusKey = 'new-food-name';
              rerender();
            },
          },
          icon('plus'),
          'Add food item'
        )
    ),
    F.adding && addItemForm(),
    items.length
      ? h('div', { class: 'food-list' }, items.map((it) => foodCard(it, sum[it.id])))
      : !F.adding &&
          h(
            'div',
            { class: 'empty-state' },
            h('h2', {}, 'No food items yet'),
            h('p', {}, 'Add each kind of food you keep on hand, like layer pellets or scratch grain. Then record deliveries, use, and counts to see how much is left.')
          ),
    items.length ? foodLog(sum) : null
  );
}

/** A number field. `draftKey` holds what is typed; `focusKey` identifies the field across redraws. */
function amountInput(draftKey, value, placeholder, focusKey) {
  return h('input', {
    class: 'input input-amount',
    inputmode: 'decimal',
    autocomplete: 'off',
    'data-key': focusKey || draftKey,
    value,
    placeholder: placeholder || '',
    oninput: (e) => setDraft(draftKey, e.target.value),
  });
}

function addItemForm() {
  const F = S.ui.food;
  const close = () => {
    F.adding = false;
    clearDraft('nf:name', 'nf:unit', 'nf:low', 'nf:start');
    S.ui.focusKey = 'food-add-open';
    rerender();
  };
  return h(
    'form',
    {
      class: 'card form-card',
      onsubmit: async (e) => {
        e.preventDefault();
        await act(
          {
            type: 'food.addItem',
            name: draft('nf:name', ''),
            unit: draft('nf:unit', 'bags'),
            lowAt: draft('nf:low', ''),
            startQty: draft('nf:start', ''),
          },
          (res) => {
            if (!res.ok) return;
            F.adding = false;
            clearDraft('nf:name', 'nf:unit', 'nf:low', 'nf:start');
            S.ui.focusKey = 'food-add-open';
          }
        );
      },
      onkeydown: (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      },
    },
    h('h2', { class: 'card-title' }, 'Add a food item'),
    h(
      'div',
      { class: 'form-grid' },
      field('Name', h('input', { class: 'input', 'data-key': 'new-food-name', value: draft('nf:name', ''), maxlength: '60', placeholder: 'Layer pellets', oninput: (e) => setDraft('nf:name', e.target.value) })),
      field(
        'Counted in',
        h('input', { class: 'input', 'data-key': 'new-food-unit', value: draft('nf:unit', 'bags'), maxlength: '20', list: 'unit-options', oninput: (e) => setDraft('nf:unit', e.target.value) }),
        'For example bags, lb or buckets.'
      ),
      field('Amount on hand now', amountInput('nf:start', draft('nf:start', ''), 'Optional')),
      field('Warn when this low', amountInput('nf:low', draft('nf:low', ''), 'Optional'), 'The tab shows a warning at or below this amount.')
    ),
    h('datalist', { id: 'unit-options' }, ['bags', 'lb', 'kg', 'buckets', 'boxes'].map((u) => h('option', { value: u }))),
    h('div', { class: 'panel-actions' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Add food item'), h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'))
  );
}

function weeksText(w) {
  if (w <= 0) return 'None left';
  if (w < 1) return 'Less than a week left';
  if (w < 1.5) return 'About 1 week left';
  return `About ${Math.round(w)} weeks left`;
}

function foodCard(item, s) {
  const F = S.ui.food;
  const editing = F.editing === item.id;
  const open = F.form && F.form.itemId === item.id ? F.form.kind : null;
  const facts = [];
  if (s.lastDelivery) facts.push(`Last delivery ${fmtShort(s.lastDelivery.date)}: ${L.qtyWithUnit(s.lastDelivery.qty, item.unit)}`);
  if (s.lastCount) facts.push(`Last count ${fmtShort(s.lastCount.date)}: ${L.qtyWithUnit(s.lastCount.qty, item.unit)}`);
  if (item.lowAt !== null) facts.push(`Warning at ${L.qtyWithUnit(item.lowAt, item.unit)}`);
  const estimate =
    s.perWeek !== null
      ? h('p', { class: 'food-estimate' }, `${weeksText(s.weeksLeft)}, using about ${L.qtyWithUnit(Math.round(s.perWeek * 10) / 10, item.unit)} a week`)
      : h('p', { class: 'food-estimate is-pending' }, 'Weeks left shows here after a week of records.');

  const openForm = (kind) => {
    F.form = { itemId: item.id, kind };
    F.editing = null;
    S.ui.focusKey = `entry-qty-${item.id}`;
    rerender();
  };

  return h(
    'article',
    { class: ['card', 'food-card', 'is-' + s.state], 'data-food': item.id },
    h(
      'div',
      { class: 'food-top' },
      h('div', { class: 'food-name' }, h('h2', { class: 'card-title' }, item.name), h('span', { class: ['stock-badge', 'is-' + s.state] }, STATE_TEXT[s.state])),
      h('div', { class: 'food-level', 'aria-label': `${L.qtyWithUnit(s.level, item.unit)} on hand` }, h('span', { class: 'food-number' }, L.fmtQty(s.level)), h('span', { class: 'food-unit' }, L.qtyWithUnit(s.level, item.unit).replace(/^\S+\s?/, '') || 'on hand'))
    ),
    estimate,
    facts.length ? h('ul', { class: 'food-facts' }, facts.map((f) => h('li', {}, f))) : null,
    editing
      ? editItemForm(item)
      : open
        ? entryForm(item, open, s)
        : h(
            'div',
            { class: 'food-actions' },
            h('button', { class: 'btn', type: 'button', 'data-key': `rec-received-${item.id}`, onclick: () => openForm('received') }, icon('truck'), 'Record delivery'),
            h('button', { class: 'btn', type: 'button', 'data-key': `rec-used-${item.id}`, onclick: () => openForm('used') }, icon('minus'), 'Record use'),
            h('button', { class: 'btn', type: 'button', 'data-key': `rec-count-${item.id}`, onclick: () => openForm('count') }, icon('clipboard'), 'Record count'),
            h(
              'button',
              {
                class: 'btn btn-quiet',
                type: 'button',
                'data-key': `edit-food-${item.id}`,
                onclick: () => {
                  F.editing = item.id;
                  F.form = null;
                  S.ui.focusKey = `edit-name-${item.id}`;
                  rerender();
                },
              },
              icon('pencil'),
              'Edit'
            )
          )
  );
}

function entryForm(item, kind, s) {
  const F = S.ui.food;
  const k = (name) => `fe:${item.id}:${kind}:${name}`;
  const close = () => {
    F.form = null;
    clearDraft(k('qty'), k('date'), k('note'));
    S.ui.focusKey = `rec-${kind}-${item.id}`;
    rerender();
  };
  const titles = { received: 'Record a delivery', used: 'Record use', count: 'Record a count' };
  const amountLabel = { received: 'Amount delivered', used: 'Amount used', count: 'Amount on hand' };
  const saveLabel = { received: 'Save delivery', used: 'Save use', count: 'Save count' };
  const hint =
    kind === 'count'
      ? `What you counted replaces the running total (now ${L.qtyWithUnit(s.level, item.unit)}).`
      : kind === 'used'
        ? `There ${s.level === 1 ? 'is' : 'are'} ${L.qtyWithUnit(s.level, item.unit)} on hand now.`
        : null;
  return h(
    'form',
    {
      class: 'entry-form',
      onsubmit: async (e) => {
        e.preventDefault();
        await act({ type: 'food.addEntry', itemId: item.id, kind, qty: draft(k('qty'), ''), date: draft(k('date'), today()), note: draft(k('note'), '') }, (res) => {
          if (!res.ok) {
            S.ui.focusKey = `entry-qty-${item.id}`;
            return;
          }
          F.form = null;
          clearDraft(k('qty'), k('date'), k('note'));
          S.ui.focusKey = `rec-${kind}-${item.id}`;
        });
      },
      onkeydown: (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      },
    },
    h('h3', { class: 'panel-title' }, titles[kind]),
    h(
      'div',
      { class: 'entry-grid' },
      field(
        amountLabel[kind],
        h('div', { class: 'with-unit' }, amountInput(k('qty'), draft(k('qty'), ''), '', `entry-qty-${item.id}`), h('span', { class: 'unit-tag' }, item.unit || '')),
        hint
      ),
      field('Date', dateInput(`entry-date-${item.id}`, draft(k('date'), today()), (v) => setDraft(k('date'), v))),
      field('Note (optional)', h('input', { class: 'input', 'data-key': `entry-note-${item.id}`, value: draft(k('note'), ''), maxlength: '300', oninput: (e) => setDraft(k('note'), e.target.value) }))
    ),
    h('div', { class: 'panel-actions' }, h('button', { class: 'btn btn-primary', type: 'submit' }, saveLabel[kind]), h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'))
  );
}

function editItemForm(item) {
  const F = S.ui.food;
  const k = (name) => `ef:${item.id}:${name}`;
  const close = () => {
    F.editing = null;
    clearDraft(k('name'), k('unit'), k('low'));
    S.ui.focusKey = `edit-food-${item.id}`;
    rerender();
  };
  return h(
    'form',
    {
      class: 'entry-form',
      onsubmit: async (e) => {
        e.preventDefault();
        await act(
          { type: 'food.updateItem', id: item.id, name: draft(k('name'), item.name), unit: draft(k('unit'), item.unit), lowAt: draft(k('low'), item.lowAt === null ? '' : String(item.lowAt)) },
          (res) => {
            if (!res.ok) return;
            F.editing = null;
            clearDraft(k('name'), k('unit'), k('low'));
            S.ui.focusKey = `edit-food-${item.id}`;
          }
        );
      },
      onkeydown: (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      },
    },
    h('h3', { class: 'panel-title' }, `Edit ${item.name}`),
    h(
      'div',
      { class: 'entry-grid' },
      field('Name', h('input', { class: 'input', 'data-key': `edit-name-${item.id}`, value: draft(k('name'), item.name), maxlength: '60', oninput: (e) => setDraft(k('name'), e.target.value) })),
      field('Counted in', h('input', { class: 'input', 'data-key': `edit-unit-${item.id}`, value: draft(k('unit'), item.unit), maxlength: '20', list: 'unit-options-edit', oninput: (e) => setDraft(k('unit'), e.target.value) })),
      field('Warn when this low', amountInput(k('low'), draft(k('low'), item.lowAt === null ? '' : String(item.lowAt)), 'Optional'))
    ),
    h('datalist', { id: 'unit-options-edit' }, ['bags', 'lb', 'kg', 'buckets', 'boxes'].map((u) => h('option', { value: u }))),
    h(
      'div',
      { class: 'panel-actions' },
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save changes'),
      h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'),
      h(
        'button',
        {
          class: 'btn btn-danger-quiet push-right',
          type: 'button',
          onclick: async () => {
            const ok = await confirmDialog({
              title: `Delete ${item.name}?`,
              body: 'This deletes the food item and all of its deliveries, use and counts.',
              confirm: 'Delete food item',
              danger: true,
            });
            if (!ok) return;
            await act({ type: 'food.removeItem', id: item.id }, (res) => {
              if (!res.ok) return;
              F.editing = null;
              toast(`Deleted ${item.name}.`);
            });
          },
        },
        icon('trash'),
        'Delete food item'
      )
    )
  );
}

function foodLog(sum) {
  const F = S.ui.food;
  const items = new Map(S.data.food.items.map((it) => [it.id, it]));
  const all = S.data.food.entries
    .filter((e) => F.logItem === 'all' || e.itemId === F.logItem)
    .sort(L.compareEntries)
    .reverse();
  const shown = all.slice(0, F.logLimit);
  return h(
    'section',
    { class: 'log-section' },
    h(
      'div',
      { class: 'section-head' },
      h('h2', { class: 'section-title' }, 'Food log'),
      h(
        'select',
        {
          class: 'input input-select',
          'aria-label': 'Show entries for',
          'data-key': 'food-log-filter',
          onchange: (e) => {
            F.logItem = e.target.value;
            F.logLimit = 60;
            rerender();
          },
        },
        h('option', { value: 'all', selected: F.logItem === 'all' }, 'All food'),
        S.data.food.items.map((it) => h('option', { value: it.id, selected: F.logItem === it.id }, it.name))
      )
    ),
    all.length
      ? h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'table' },
            h(
              'thead',
              {},
              h(
                'tr',
                {},
                ['Date', 'Food', 'Entry', 'Amount', 'On hand after', 'Note', 'By', ''].map((t, i) => h('th', { scope: 'col', class: i === 3 || i === 4 ? 'num' : null }, t))
              )
            ),
            h(
              'tbody',
              {},
              shown.map((e) => {
                const it = items.get(e.itemId);
                return h(
                  'tr',
                  {},
                  h('td', { class: 'nowrap', title: e.ts ? `Entered ${fmtStamp(e.ts)}` : null }, fmtLong(e.date)),
                  h('td', {}, it.name),
                  h('td', {}, h('span', { class: ['entry-kind', 'is-' + e.kind] }, L.FOOD_KINDS[e.kind].label)),
                  h('td', { class: 'num' }, (e.kind === 'used' ? '−' : e.kind === 'received' ? '+' : '') + L.qtyWithUnit(e.qty, it.unit)),
                  h('td', { class: 'num' }, L.qtyWithUnit(sum[e.itemId].after[e.id], it.unit)),
                  h('td', { class: 'note-cell' }, e.note),
                  h('td', {}, e.by),
                  h(
                    'td',
                    { class: 'tools-cell' },
                    h(
                      'button',
                      {
                        class: 'icon-btn',
                        type: 'button',
                        'aria-label': 'Delete entry',
                        title: 'Delete entry',
                        onclick: async () => {
                          const ok = await confirmDialog({
                            title: 'Delete this entry?',
                            body: `${L.FOOD_KINDS[e.kind].label} of ${L.qtyWithUnit(e.qty, it.unit)} of ${it.name} on ${fmtLong(e.date)}. The amount on hand is recalculated.`,
                            confirm: 'Delete entry',
                            danger: true,
                          });
                          if (ok) act({ type: 'food.removeEntry', id: e.id, itemId: e.itemId });
                        },
                      },
                      icon('trash', 16)
                    )
                  )
                );
              })
            )
          )
        )
      : h('p', { class: 'muted' }, 'Nothing recorded yet.'),
    all.length > shown.length
      ? h(
          'button',
          {
            class: 'btn btn-quiet',
            type: 'button',
            onclick: () => {
              F.logLimit += 100;
              rerender();
            },
          },
          `Show more (${all.length - shown.length} older)`
        )
      : null
  );
}
