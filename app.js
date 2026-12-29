/* Starts the window, switches tabs and redraws after every change. */
import { S, onRender, onChrome, rerender } from './state.js';
import { h, icon, toast, fmtTime } from './ui.js';
import { renderFlock, renderDrawer, closeDrawer } from './flock.js';
import { renderFood, lowCount } from './food.js';
import { renderHistory } from './history.js';
import { renderSettings } from './settings.js';
import { renderWeekly } from './weekly.js';
import { gateView, startCloud, cloudState, inCloud, isPhone, birdOpened, assetBase } from './cloud.js';
import { startSong, stopSong, loadLocalSong, syncSong } from './joy-song.js';

const VIEWS = { flock: renderFlock, weekly: renderWeekly, food: renderFood, history: renderHistory, settings: renderSettings };
let lastTab = null;

function selKey() {
  return S.ui.tab === 'flock' && S.ui.sel ? `${S.ui.sel.siteId}:${S.ui.sel.slot}` : '';
}

function render() {
  const gate = gateView();
  if (!S.data && !gate) return;
  const view = document.getElementById('view');
  const drawer = document.getElementById('drawer');

  // Remember focus and scroll so a redraw doesn't interrupt typing.
  let focusKey = S.ui.focusKey;
  let selection = null;
  const active = document.activeElement;
  if (!focusKey && active && active !== document.body && active.dataset && active.dataset.key) {
    focusKey = active.dataset.key;
    try {
      if (typeof active.selectionStart === 'number') selection = [active.selectionStart, active.selectionEnd];
    } catch {
      selection = null;
    }
  }
  S.ui.focusKey = null;
  const sameTab = lastTab === S.ui.tab;
  const viewScroll = view.scrollTop;
  const oldBody = drawer.querySelector('.drawer-body');
  const drawerScroll = oldBody ? oldBody.scrollTop : 0;
  const sameDrawer = drawer.dataset.for === selKey();

  if (isPhone() && S.ui.tab === 'weekly') S.ui.tab = 'flock';
  view.replaceChildren(gate || VIEWS[S.ui.tab]());
  view.scrollTop = sameTab && !gate ? viewScroll : 0;
  lastTab = gate ? null : S.ui.tab;
  document.body.classList.toggle('is-gated', !!gate);

  if (gate) {
    drawer.hidden = true;
    drawer.replaceChildren();
  } else {
    if (isPhone()) syncSong(S.data, () => S.ui.tab === 'settings' && render());
    renderDrawer(drawer);
    if (isPhone() && S.ui.sel) {
      const site = S.data.sites.find((s) => s.id === S.ui.sel.siteId);
      const bird = site && site.slots[S.ui.sel.slot];
      if (bird) birdOpened(bird.id);
    }
  }
  drawer.dataset.for = selKey();
  const newBody = drawer.querySelector('.drawer-body');
  if (newBody && sameDrawer) newBody.scrollTop = drawerScroll;

  renderChrome();

  if (focusKey) {
    const el = document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (selection) {
        try {
          el.setSelectionRange(selection[0], selection[1]);
        } catch {
          // not a text field
        }
      }
      el.scrollIntoView({ block: 'nearest' });
    }
  }
}

function renderChrome() {
  for (const b of document.querySelectorAll('.tab')) {
    const on = b.dataset.tab === S.ui.tab;
    b.classList.toggle('is-active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  const badge = document.getElementById('food-badge');
  const low = S.data ? lowCount() : 0;
  badge.hidden = !low;
  badge.textContent = String(low);
  badge.title = low === 1 ? '1 food item is low or out' : `${low} food items are low or out`;

  const ss = document.getElementById('savestate');
  const cs = inCloud() ? cloudState() : null;
  if (cs) {
    ss.classList.toggle('is-error', !!cs.warn);
    ss.replaceChildren(cs.icon ? icon(cs.icon, 16) : '', cs.text);
    return;
  }
  ss.classList.toggle('is-error', !!S.ui.saveError && !S.ui.pending);
  if (S.ui.pending) ss.replaceChildren('Saving…');
  else if (S.ui.saveError) ss.replaceChildren(icon('alert', 16), 'Last change not saved');
  else if (S.ui.savedAt) ss.replaceChildren(icon('check', 16), `Saved ${fmtTime(S.ui.savedAt)}`);
  else ss.replaceChildren(icon('check', 16), 'All changes saved');
}

function setTab(tab) {
  if (!VIEWS[tab] || S.ui.tab === tab) return;
  S.ui.tab = tab;
  rerender();
}

function showWarnings(list) {
  const banner = document.getElementById('banner');
  if (!list || !list.length) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  banner.replaceChildren(
    icon('alert'),
    h('span', { class: 'banner-text' }, list.join(' ')),
    h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => (banner.hidden = true) }, 'Dismiss')
  );
}

let lastExternalToast = 0;

/**
 * The "To make your day better" button shows the dancing chicken: in the bottom right corner on a
 * computer, and big in the middle of the screen with its song on the phone.
 */
function setupJoy() {
  const btn = document.getElementById('joy-btn');
  const box = document.getElementById('joy');
  const show = (on) => {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (isPhone()) stopSong();
    box.replaceChildren();
    if (on) {
      // A fresh address each time so the animation starts from the beginning.
      box.append(h('img', { src: `${assetBase()}day-better.gif?play=${Date.now()}`, alt: 'A cartoon chicken spinning around a pole', width: '107', height: '114' }));
      if (isPhone()) {
        startSong(box, S.data);
        box.append(h('p', { class: 'joy-note' }, 'Tap the chicken to put it away.'));
      }
    }
    box.hidden = !on;
    document.body.classList.toggle('joy-on', on);
  };
  btn.addEventListener('click', () => show(box.hidden));
  box.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('.joy-player')) return; // using the song's player
    show(false);
    btn.focus();
  });
}

async function init() {
  onRender(render);
  onChrome(renderChrome);
  setupJoy();

  for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => setTab(b.dataset.tab));

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && S.ui.tab === 'flock' && closeDrawer()) e.preventDefault();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      S.ui.tab = 'flock';
      S.ui.focusKey = 'flock-search';
      rerender();
    }
  });

  const r = await window.chickenApi.init();
  if (!r.ok) {
    document.getElementById('view').replaceChildren(h('div', { class: 'page' }, h('div', { class: 'empty-state' }, h('h2', {}, 'The data could not be loaded'), h('p', {}, r.error || ''))));
    return;
  }
  S.data = r.data;
  S.settings = r.settings;
  S.info = r.info;
  S.platform = r.info.platform || 'desktop';
  if (S.platform === 'phone' || r.info.cloud) startCloud();
  if (S.platform === 'phone') loadLocalSong().then(() => render());

  window.chickenApi.onDataChanged(({ data, source }) => {
    if (inCloud()) return; // the cloud is the source; the folder copy only follows it
    if (data && data.cloud) {
      // Another computer moved the shared folder's data to the cloud.
      toast('The data was moved to the cloud. Sign in to keep working.', { timeout: 8000 });
      window.chickenApi.reload();
      return;
    }
    S.data = data;
    if (source === 'external' && Date.now() - lastExternalToast > 15000) {
      lastExternalToast = Date.now();
      toast('Updated with changes from another computer.');
    }
    rerender();
  });
  window.chickenApi.onWarning((msg) => toast(msg, { kind: 'error' }));

  showWarnings(S.info.warnings);
  render();
  for (const note of S.info.notices || []) toast(note, { timeout: 8000 });
}

init();
