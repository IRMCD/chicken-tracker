/* What the window knows: the data, this computer's settings, and screen state. */
import { toast } from './ui.js';

export const S = {
  data: null,
  settings: { initials: '' },
  info: null,
  platform: 'desktop', // or 'phone'
  mode: 'file', // or 'cloud'
  cloud: null, // sync state in cloud mode
  applyFn: null, // in cloud mode, changes go to the cloud engine instead of the data file
  ui: {
    tab: 'flock',
    sel: null, // { siteId, slot } of the open spot on the Flock board
    focusKey: null, // control to focus after the next render
    search: '',
    focus: null, // status id (or '__empty') to highlight on the board
    drafts: {}, // typed values that are not saved yet
    removing: null, // bird id while the remove form is open
    food: { adding: false, form: null, editing: null, logItem: 'all', logLimit: 60 },
    history: { q: '', site: 'all', kind: 'all', limit: 200 },
    pending: 0,
    savedAt: null,
    saveError: null,
  },
};

let renderFn = () => {};

export function onRender(fn) {
  renderFn = fn;
}

export function rerender() {
  renderFn();
}

export function draft(key, fallback) {
  return Object.prototype.hasOwnProperty.call(S.ui.drafts, key) ? S.ui.drafts[key] : fallback;
}

export function setDraft(key, value) {
  S.ui.drafts[key] = value;
}

export function clearDraft(...keys) {
  for (const k of keys) delete S.ui.drafts[k];
}

/**
 * Sends one change to be saved. `then(res)` runs before the screen redraws, so it can
 * adjust what is selected. Resolves to { ok, error?, result? }.
 */
export async function act(action, then) {
  S.ui.pending++;
  S.ui.saveError = null;
  rerenderChrome();
  let res;
  try {
    res = await (S.applyFn ? S.applyFn(action) : window.chickenApi.apply(action));
  } catch {
    res = { ok: false, error: 'The change could not be saved.' };
  }
  S.ui.pending--;
  if (res.data) S.data = res.data;
  if (res.ok) S.ui.savedAt = new Date();
  else {
    S.ui.saveError = res.error;
    toast(res.error, { kind: 'error' });
  }
  if (then) then(res);
  rerender();
  return res;
}

let chromeFn = () => {};

export function onChrome(fn) {
  chromeFn = fn;
}

export function rerenderChrome() {
  chromeFn();
}
