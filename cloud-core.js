/*
 * How the tracker's data is laid out in the cloud (Google Firestore). Pure functions shared by the
 * Windows app, the phone app and the tests; nothing here talks to the network.
 *
 *   trackers/main                  the core: sites and birds, statuses, food items, team list
 *   trackers/main/food/{itemId}    { entries: [...] }  the stock log of one food item
 *   trackers/main/history/{id}     one change log entry plus serverTs (when the cloud saved it).
 *                                  An entry taken back (an undone removal) becomes { id, deleted: true }
 *                                  so computers that keep the full log notice it is gone.
 *
 * Every change is the same Logic.applyAction the folder version uses. It runs on a small slice of
 * the data (the core plus the food log or history entry that change needs) inside a cloud
 * transaction, and the difference is written back.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic'));
  else root.CloudCore = factory(root.Logic);
})(typeof self !== 'undefined' ? self : this, function (Logic) {
  'use strict';

  const TRACKER_ID = 'main';
  // Ids of recent changes kept on the core, so a change sent twice (lost reply, retry) is saved once.
  const APPLIED_KEEP = 300;
  // Fields that live on the core document only, never in the data the screens see.
  const CLOUD_ONLY = ['members', 'applied'];
  const DOC_ID = /^[A-Za-z0-9_-]{1,120}$/;

  const clone = (v) => JSON.parse(JSON.stringify(v));

  function cleanEmail(v) {
    return String(v || '').trim().toLowerCase();
  }

  function isEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail(v));
  }

  function byTime(a, b) {
    const ta = String(a.ts || '');
    const tb = String(b.ts || '');
    if (ta !== tb) return ta < tb ? -1 : 1;
    const sa = Number(a.st) || 0;
    const sb = Number(b.st) || 0;
    if (sa !== sb) return sa - sb;
    return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
  }

  function stripLocal(entry) {
    const e = Object.assign({}, entry);
    delete e.st;
    delete e.serverTs;
    return e;
  }

  /** The core document for some data: everything but the food log, the change log and the folder pointer. */
  function coreOf(data) {
    const d = clone(data);
    delete d.history;
    delete d.cloud;
    const food = d.food && typeof d.food === 'object' ? d.food : {};
    const rest = Object.assign({}, food);
    delete rest.entries;
    rest.items = Array.isArray(food.items) ? food.items : [];
    d.food = rest;
    d.schema = Logic.CLOUD_SCHEMA;
    for (const k of CLOUD_ONLY) delete d[k];
    return d;
  }

  function groupEntries(entries) {
    const m = {};
    for (const e of entries || []) (m[e.itemId] = m[e.itemId] || []).push(e);
    return m;
  }

  /** Splits one-file data into the cloud documents: { core, foodDocs: { itemId: entries }, history }. */
  function split(data) {
    const core = coreOf(data);
    const grouped = groupEntries((data.food && data.food.entries) || []);
    const foodDocs = {};
    for (const it of core.food.items) foodDocs[it.id] = grouped[it.id] || [];
    const history = (Array.isArray(data.history) ? data.history : []).map(stripLocal);
    return { core, foodDocs, history };
  }

  /**
   * Joins cloud documents back into the one-file shape the screens and Logic use.
   * history entries may carry st (when the cloud saved them, in ms); deleted entries are dropped.
   */
  function join(core, foodDocs, history) {
    if (!core || typeof core !== 'object') throw new Logic.UserError('The team data in the cloud is missing.');
    const d = clone(core);
    for (const k of CLOUD_ONLY) delete d[k];
    const food = d.food && typeof d.food === 'object' ? d.food : {};
    const items = Array.isArray(food.items) ? food.items : [];
    const entries = [];
    for (const it of items) for (const e of (foodDocs && foodDocs[it.id]) || []) entries.push(e);
    entries.sort(byTime);
    d.food = Object.assign({}, food, { items, entries });
    d.history = (history || []).filter((h) => h && !h.deleted).slice().sort(byTime);
    return Logic.normalizeData(d);
  }

  /** Which documents a change reads besides the core. */
  function needs(action) {
    const a = action || {};
    const food = [];
    const history = [];
    if (a.type === 'food.addEntry' || a.type === 'food.removeEntry') food.push(a.itemId);
    if (a.type === 'food.removeItem') food.push(a.id);
    if (a.type === 'bird.restore') history.push(a.historyId);
    for (const id of food.concat(history)) {
      if (typeof id !== 'string' || !DOC_ID.test(id)) throw new Logic.UserError('That change is missing some details. Reload and try again.');
    }
    return { food, history };
  }

  /**
   * Applies one change to the slice of cloud data it needs and works out what to write.
   * loaded: { core, food: { itemId: entries } for the docs read, history: [entries read] }.
   * Returns { already } when this change was saved before, { changed: false, info } when it
   * changes nothing, or { changed: true, info, writes }.
   */
  function plan(loaded, action, meta, changeId) {
    const core = loaded.core;
    if (!core) throw new Logic.UserError('The team data in the cloud is missing.');
    const applied = Array.isArray(core.applied) ? core.applied : [];
    if (changeId && applied.includes(changeId)) return { already: true, changed: false, info: {} };

    const loadedFood = loaded.food || {};
    const loadedHistory = (loaded.history || []).filter((h) => h && !h.deleted);
    const before = join(core, loadedFood, loadedHistory);
    const r = Logic.applyAction(before, action, Object.assign({}, meta, { idSeed: changeId }));
    if (!r.changed) return { changed: false, info: r.info };
    const after = r.data;

    const nextCore = coreOf(after);
    nextCore.members = Array.isArray(core.members) ? core.members.slice() : [];
    nextCore.applied = changeId ? applied.filter((x) => x !== changeId).concat(changeId).slice(-APPLIED_KEEP) : applied.slice();

    // Food logs: write the ones that changed, delete the ones whose item is gone.
    const beforeItems = new Set(before.food.items.map((i) => i.id));
    const afterItems = new Set(after.food.items.map((i) => i.id));
    const gb = groupEntries(before.food.entries);
    const ga = groupEntries(after.food.entries);
    const setFood = {};
    const deleteFood = [];
    const ids = new Set([...beforeItems, ...afterItems, ...Object.keys(gb), ...Object.keys(ga)]);
    for (const id of ids) {
      if (!afterItems.has(id)) {
        if (beforeItems.has(id) && DOC_ID.test(id)) deleteFood.push(id);
        continue;
      }
      const b = gb[id] || [];
      const a = ga[id] || [];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (beforeItems.has(id) && !Object.prototype.hasOwnProperty.call(loadedFood, id)) {
        // Writing a log that was never read would wipe its entries.
        throw new Error('The food log for ' + id + ' was not read before changing it.');
      }
      if (!DOC_ID.test(id)) throw new Error('Bad food item id ' + id);
      setFood[id] = a;
    }

    const bh = new Set(before.history.map((h) => h.id));
    const ah = new Set(after.history.map((h) => h.id));
    const addHistory = after.history.filter((h) => !bh.has(h.id)).map(stripLocal);
    const removeHistory = before.history.filter((h) => !ah.has(h.id)).map((h) => h.id);
    for (const h of addHistory) if (!DOC_ID.test(String(h.id))) throw new Error('Bad history id ' + h.id);

    return { changed: true, info: r.info, data: after, writes: { core: nextCore, setFood, deleteFood, addHistory, removeHistory } };
  }

  /**
   * The full change log kept by a computer: base entries plus newer ones from the cloud.
   * Deleted entries in updates take entries out.
   */
  function mergeHistory(base, updates) {
    const map = new Map();
    for (const h of base || []) if (h && h.id) map.set(h.id, h);
    for (const h of updates || []) {
      if (!h || !h.id) continue;
      if (h.deleted) map.delete(h.id);
      else map.set(h.id, Object.assign({}, map.get(h.id), h));
    }
    return Array.from(map.values()).sort(byTime);
  }

  /** The newest time the cloud saved any entry in a log, in ms (0 when none is known). */
  function newestSaved(history) {
    let m = 0;
    for (const h of history || []) if (Number(h.st) > m) m = Number(h.st);
    return m;
  }

  /**
   * Changes waiting to be sent, shown as if saved. Each { id, action, meta }. A change that no
   * longer fits (someone else changed the same thing first) is listed in failed.
   */
  function applyPending(data, pending) {
    let d = data;
    const failed = [];
    for (const p of pending || []) {
      try {
        d = Logic.applyAction(d, p.action, Object.assign({}, p.meta, { idSeed: p.id })).data;
      } catch (err) {
        failed.push({ id: p.id, error: err && err.userFacing ? err.message : 'This change could not be applied.' });
      }
    }
    return { data: d, failed };
  }

  /** Splits a list into chunks for batched writes (a batch holds at most 500 writes). */
  function chunks(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  return {
    TRACKER_ID,
    APPLIED_KEEP,
    CLOUD_ONLY,
    DOC_ID,
    cleanEmail,
    isEmail,
    coreOf,
    split,
    join,
    needs,
    plan,
    mergeHistory,
    newestSaved,
    applyPending,
    chunks,
    byTime,
  };
});
