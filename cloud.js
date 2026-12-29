/* The cloud on screen: signing in, sync status, the team list, and moving a computer's data up. */
import { S, draft, setDraft, clearDraft, rerender, rerenderChrome } from './state.js';
import { h, icon, toast, confirmDialog, field } from './ui.js';
import { createCloud } from './cloud-engine.js';

const Core = window.CloudCore;
let engine = null; // cloud mode
let formEngine = null; // a computer still on its folder, while moving up or connecting
let pushTimer = null;
const birdsLoaded = new Set();

const api = () => window.chickenApi;
export const isPhone = () => S.platform === 'phone';
export const inCloud = () => S.mode === 'cloud';
export const assetBase = () => window.ASSET_BASE || '../assets/';

function config() {
  return (S.info && S.info.cloudConfig) || window.FIREBASE_CONFIG;
}

function ready() {
  const st = S.cloud;
  return !!(st && st.auth === 'signedIn' && st.team === 'ok' && st.view);
}

/** The name added to each change: the initials set in Settings, else the start of the email. */
export function byName() {
  const own = String((S.settings && S.settings.initials) || '').trim();
  if (own) return own;
  const u = S.cloud && S.cloud.user;
  return u ? u.email.split('@')[0].slice(0, 20) : '';
}

function lastEmail() {
  try {
    return localStorage.getItem('fct.lastEmail') || '';
  } catch {
    return '';
  }
}

function rememberEmail(e) {
  try {
    localStorage.setItem('fct.lastEmail', e);
  } catch {
    // not important
  }
}

function makeEngine(history) {
  return createCloud({ config: config(), trackerId: Core.TRACKER_ID, history });
}

// ---------- cloud mode ----------

/** From now on the data on screen comes from the cloud and every change goes there. */
export function startCloud() {
  const phone = isPhone();
  S.mode = 'cloud';
  const pointer = S.info && S.info.cloud;
  if (!phone && pointer && pointer.projectId && pointer.projectId !== config().projectId) {
    S.cloud = { auth: 'signedIn', team: 'error', error: `This data folder uses a different cloud project (${pointer.projectId}). Choose another data folder in Settings.` };
    return null;
  }
  engine = makeEngine(phone ? { mode: 'window' } : { mode: 'full', base: (S.data && S.data.history) || [] });
  S.cloud = engine.state();
  S.applyFn = (action) => engine.apply(action, byName());
  let lastGate = '';
  engine.onChange((st) => {
    S.cloud = st;
    if (st.view) S.data = st.view;
    if (!phone) schedulePush();
    // Redraw the page when the data or the sign in state changes; otherwise only the top bar.
    const gate = `${st.auth}|${st.team}|${st.view ? 1 : 0}|${(st.members || []).join(',')}|${(st.failed || []).length}|${st.historyMore}`;
    if (st.view || gate !== lastGate) rerender();
    else rerenderChrome();
    lastGate = gate;
  });
  engine.onNotice((kind, f) => {
    if (kind === 'failed') toast(`A change could not be saved: ${f.error}`, { kind: 'error', timeout: 15000 });
  });
  return engine;
}

function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(pushNow, 1200);
}

/** Computer: hands the latest cloud data to the folder copy (backups) and to docs and Excel. */
export async function pushNow() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  if (!engine || isPhone()) return;
  const view = engine.view();
  if (!view) return;
  try {
    await api().pushMirror({ view, mirror: engine.mirror(), deleted: engine.deletedIds() });
  } catch {
    // the next change tries again
  }
}

/** Before a weekly doc, an export or a backup: make sure the computer has what the screen shows. */
export async function beforeFileJob() {
  if (inCloud() && !isPhone()) await pushNow();
}

export async function restoreViaCloud(r) {
  if (!engine) return;
  try {
    await engine.replaceAll(r.data, r.note, byName());
    S.ui.sel = null;
    S.ui.drafts = {};
    rerender();
    toast('Backup restored for the whole team. The data from before is in the Backups folder.');
  } catch (err) {
    toast(err && err.userFacing ? err.message : 'The backup was not restored. Check the internet connection and try again.', { kind: 'error' });
  }
}

/** The team's chicken song in the cloud (phone). */
export const teamSong = {
  upload: (file) => engine.uploadSong(file, byName()),
  download: () => (engine ? engine.downloadSong() : Promise.resolve(null)),
  remove: () => engine.removeSong(byName()),
};

/** Phone: a bird's older log entries are fetched when its panel opens. */
export function birdOpened(birdId) {
  if (!engine || !isPhone() || !birdId || birdsLoaded.has(birdId)) return;
  birdsLoaded.add(birdId);
  engine.loadBirdHistory(birdId).catch(() => birdsLoaded.delete(birdId));
}

export async function loadOlderHistory() {
  if (!engine) return;
  S.ui.historyLoading = true;
  rerender();
  try {
    await engine.loadOlderHistory();
  } catch {
    toast('Older entries could not be loaded. Check the signal and try again.', { kind: 'error' });
  }
  S.ui.historyLoading = false;
  rerender();
}

/** What the save indicator in the top bar says. */
export function cloudState() {
  const st = S.cloud;
  if (!st) return null;
  const n = st.pending || 0;
  if (st.auth !== 'signedIn') return { text: 'Not signed in', icon: 'cloudOff' };
  if (st.team !== 'ok') return { text: 'Not connected', icon: 'cloudOff', warn: true };
  if (n && !st.online) return { text: n === 1 ? '1 change waiting for signal' : `${n} changes waiting for signal`, icon: 'cloudOff', warn: true };
  if (n) return { text: 'Saving…' };
  if (!st.online) return { text: 'Offline', icon: 'cloudOff', warn: true };
  return { text: 'Synced', icon: 'cloud' };
}

// ---------- the screen before the data is ready ----------

export function gateView() {
  if (!inCloud() || ready()) return null;
  const st = S.cloud || {};
  if (st.auth === 'unknown' || !st.auth) return gatePage('Connecting…');
  if (st.auth !== 'signedIn') return signInPage();
  const who = st.user ? st.user.email : 'This login';
  if (st.team === 'denied') {
    return gatePage('Not on the team list', `${who} is signed in, but it is not on the team list. Ask someone on the team to add you in Settings, under Cloud and team.`, [tryAgainButton(), signOutButton()]);
  }
  if (st.team === 'missing') {
    if (isPhone()) {
      return gatePage('No team data in the cloud yet', 'Move the data up from the Windows app first: Settings, Phones and the cloud, Move the data to the cloud. This page checks again every 30 seconds.', [tryAgainButton(), signOutButton()]);
    }
    return gatePage(
      'The team data is not in the cloud',
      'This folder says the data was moved to the cloud, but the cloud has none. You can put this computer’s copy back up.',
      [h('button', { class: 'btn btn-primary', type: 'button', disabled: !!S.ui.cloudBusy, onclick: reupload }, S.ui.cloudBusy ? 'Uploading…' : 'Upload this computer’s copy'), signOutButton()]
    );
  }
  if (st.team === 'newer') return gatePage('Update the app', 'The team data was saved by a newer version of Field Chicken Tracker. Install the newer version to keep using it.', [signOutButton()]);
  if (st.team === 'error') return gatePage('Can’t reach the cloud', st.error || '', [tryAgainButton(), signOutButton()]);
  return gatePage('Loading the team data…', null, [signOutButton(true)]);
}

function gatePage(title, text, actions) {
  return h(
    'div',
    { class: 'gate' },
    h(
      'div',
      { class: 'card gate-card' },
      h('img', { class: 'gate-logo', src: assetBase() + 'icon.svg', alt: '' }),
      h('h1', { class: 'gate-title' }, title),
      text && h('p', { class: 'gate-lead' }, text),
      actions && h('div', { class: 'button-row gate-actions' }, actions)
    )
  );
}

function tryAgainButton() {
  return h('button', { class: 'btn', type: 'button', onclick: () => engine && engine.retry() }, 'Try again');
}

function signOutButton(quiet) {
  return h('button', { class: ['btn', quiet && 'btn-quiet'], type: 'button', onclick: signOut }, 'Sign out');
}

async function reupload() {
  S.ui.cloudBusy = { text: 'Uploading…', where: 'gate' };
  rerender();
  try {
    await engine.uploadAll(S.data);
    toast('This computer’s copy is in the cloud again.');
  } catch (err) {
    toast(err && err.userFacing ? err.message : 'The upload did not finish. ' + ((err && err.message) || ''), { kind: 'error' });
  }
  S.ui.cloudBusy = null;
  rerender();
}

function signInPage() {
  const email = draft('cl-email', lastEmail());
  const working = !!(S.ui.cloudBusy && S.ui.cloudBusy.where === 'signin');
  const err = S.ui.cloudError && S.ui.cloudError.where === 'signin' ? S.ui.cloudError.message : null;
  return h(
    'div',
    { class: 'gate' },
    h(
      'div',
      { class: 'card gate-card' },
      h('img', { class: 'gate-logo', src: assetBase() + 'icon.svg', alt: '' }),
      h('h1', { class: 'gate-title' }, 'Sign in'),
      h(
        'p',
        { class: 'gate-lead' },
        isPhone()
          ? 'Use the email and password set up for you by someone on the team.'
          : 'The data in this folder is kept in the cloud, so the phones and other computers stay in sync. Sign in to use it.'
      ),
      h(
        'form',
        {
          class: 'gate-form',
          onsubmit: async (e) => {
            e.preventDefault();
            if (working) return;
            const mail = Core.cleanEmail(draft('cl-email', lastEmail()));
            if (!Core.isEmail(mail)) return fail('Enter your email address.', 'signin');
            busy('Signing in…', 'signin');
            const r = await engine.signIn(mail, draft('cl-pw', ''));
            if (!r.ok) return fail(r.error, 'signin');
            S.ui.cloudBusy = null;
            rememberEmail(mail);
            clearDraft('cl-pw');
            rerender();
          },
        },
        field('Email', h('input', { class: 'input', type: 'email', name: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', 'data-key': 'cl-email', value: email, oninput: (e) => setDraft('cl-email', e.target.value) })),
        field('Password', h('input', { class: 'input', type: 'password', name: 'password', autocomplete: 'current-password', 'data-key': 'cl-pw', value: draft('cl-pw', ''), oninput: (e) => setDraft('cl-pw', e.target.value) })),
        err ? h('p', { class: 'form-error', role: 'alert' }, err) : null,
        h(
          'div',
          { class: 'button-row' },
          h('button', { class: 'btn btn-primary', type: 'submit', disabled: working }, working ? 'Signing in…' : 'Sign in'),
          h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => forgotPassword(draft('cl-email', lastEmail())) }, 'Forgot password?')
        )
      ),
      isPhone() ? installHint() : null,
      isPhone()
        ? null
        : h(
            'p',
            { class: 'hint gate-folder' },
            'Data folder: ',
            (S.info && S.info.dataDir) || '',
            ' ',
            h('button', { class: 'link-btn', type: 'button', onclick: () => api().chooseDataFolder().then((r) => r.ok && api().reload()) }, 'Use a different folder')
          )
    )
  );
}

async function forgotPassword(email) {
  const eng = engine || formEngine;
  if (!eng) return;
  const r = await eng.resetPassword(email);
  if (r.ok) toast(`If ${Core.cleanEmail(email)} has a login, an email with a link to choose a new password is on its way. Check the junk folder too.`, { timeout: 12000 });
  else toast(r.error, { kind: 'error' });
}

async function signOut() {
  if (!engine) return;
  const n = engine.pendingCount();
  if (n) {
    const ok = await confirmDialog({
      title: 'Sign out?',
      body: `${n === 1 ? '1 change has' : n + ' changes have'} not reached the cloud yet. ${n === 1 ? 'It is' : 'They are'} kept on this device and sent the next time anyone signs in here.`,
      confirm: 'Sign out',
    });
    if (!ok) return;
  }
  await engine.signOut();
  S.ui.sel = null;
  rerender();
}

function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function standalone() {
  return navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
}

/** Phone in Safari: how to put the app on the Home Screen. */
export function installHint() {
  if (!isPhone() || standalone()) return null;
  return h(
    'div',
    { class: 'install-hint' },
    icon('phone'),
    h(
      'p',
      {},
      h('strong', {}, 'Put it on your Home Screen: '),
      isIos() ? ['tap the Share button ', icon('share', 16), ' at the bottom of Safari, then Add to Home Screen.'] : 'open the browser menu, then Add to Home screen (or Install app).'
    )
  );
}

// ---------- Settings: cloud mode ----------

function section(title, lead, ...body) {
  return h('section', { class: 'card set-section', id: 'cloud-section' }, h('h2', { class: 'card-title' }, title), lead && h('p', { class: 'set-lead' }, lead), body);
}

export function cloudSettings() {
  if (inCloud()) return cloudSection();
  if (isPhone()) return null;
  return moveSection();
}

function cloudSection() {
  const st = S.cloud || {};
  const me = st.user ? st.user.email : '';
  const state = cloudState() || { text: '' };
  const members = (st.members || []).slice().sort();
  return section(
    'Cloud and team',
    null,
    h('h3', { class: 'set-sub' }, 'Signed in'),
    h('p', { class: 'cloud-who' }, icon('user'), h('strong', {}, me || 'Not signed in'), h('span', { class: ['cloud-pill', state.warn && 'is-warn'] }, state.icon ? icon(state.icon, 16) : null, state.text)),
    st.lastSyncAt ? h('p', { class: 'hint' }, `Last change sent ${new Date(st.lastSyncAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.`) : null,
    h(
      'div',
      { class: 'button-row' },
      h('button', { class: 'btn', type: 'button', onclick: () => toggleForm('password') }, 'Change password'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: signOut }, 'Sign out')
    ),
    S.ui.cloudForm === 'password' ? passwordForm() : null,
    failedList(),
    h('h3', { class: 'set-sub' }, 'Team list'),
    h('p', { class: 'set-lead' }, 'Only these logins can see or change the data, on the phone app or on a computer.'),
    h(
      'ul',
      { class: 'team-list' },
      members.map((m) =>
        h(
          'li',
          { class: 'team-row' },
          h('span', { class: 'team-email' }, m, m === me ? h('span', { class: 'muted' }, ' (you)') : null),
          members.length > 1 ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => removePerson(m, m === me) }, 'Remove') : null
        )
      )
    ),
    addPersonForm(),
    isPhone() ? installHint() : null
  );
}

function toggleForm(name) {
  S.ui.cloudForm = S.ui.cloudForm === name ? null : name;
  S.ui.cloudError = null;
  rerender();
}

function failedList() {
  const list = (S.cloud && S.cloud.failed) || [];
  if (!list.length) return null;
  return h(
    'div',
    { class: 'notice notice-warn' },
    h('p', {}, h('strong', {}, 'Not saved: '), 'someone changed the same thing first, so these changes from this device did not fit.'),
    h('ul', {}, list.slice(0, 5).map((f) => h('li', {}, f.error)))
  );
}

function passwordForm() {
  return h(
    'form',
    {
      class: 'cloud-form',
      onsubmit: async (e) => {
        e.preventDefault();
        const next = draft('pw-new', '');
        if (next.length < 6) return fail('Use a new password of at least 6 characters.');
        if (next !== draft('pw-again', '')) return fail('The two new passwords are not the same.');
        busy('Changing the password…');
        const r = await engine.changePassword(draft('pw-old', ''), next);
        S.ui.cloudBusy = null;
        if (!r.ok) return fail(r.error);
        clearDraft('pw-old', 'pw-new', 'pw-again');
        S.ui.cloudForm = null;
        rerender();
        toast('Password changed. Use the new one next time you sign in.');
      },
    },
    field('Current password', h('input', { class: 'input', type: 'password', autocomplete: 'current-password', 'data-key': 'pw-old', value: draft('pw-old', ''), oninput: (e) => setDraft('pw-old', e.target.value) })),
    field('New password', h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'data-key': 'pw-new', value: draft('pw-new', ''), oninput: (e) => setDraft('pw-new', e.target.value) }), 'At least 6 characters.'),
    field('New password again', h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'data-key': 'pw-again', value: draft('pw-again', ''), oninput: (e) => setDraft('pw-again', e.target.value) })),
    formFooter('Change password')
  );
}

function addPersonForm() {
  return h(
    'form',
    {
      class: 'cloud-form add-person',
      onsubmit: async (e) => {
        e.preventDefault();
        const email = Core.cleanEmail(draft('ap-email', ''));
        const pw = draft('ap-pw', '');
        if (!Core.isEmail(email)) return fail('Enter their email address.', 'add');
        if (pw && pw.length < 6) return fail('Use a starting password of at least 6 characters, or leave it empty if they already have a login.', 'add');
        busy('Adding…', 'add');
        try {
          const r = await engine.addPerson(email, pw);
          S.ui.cloudBusy = null;
          clearDraft('ap-email', 'ap-pw');
          rerender();
          toast(
            r.created
              ? `Added ${email}. Tell them their starting password in person; they can change it in Settings.`
              : `Added ${email} to the team list. They already had a login, so they use their own password (or Forgot password).`,
            { timeout: 12000 }
          );
        } catch (err) {
          fail(err && err.userFacing ? err.message : 'They were not added. ' + ((err && err.message) || ''), 'add');
        }
      },
    },
    h('h3', { class: 'set-sub' }, 'Add a person'),
    h(
      'div',
      { class: 'form-grid' },
      field('Their email', h('input', { class: 'input', type: 'email', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'data-key': 'ap-email', value: draft('ap-email', ''), oninput: (e) => setDraft('ap-email', e.target.value) })),
      field(
        'Starting password',
        h('input', { class: 'input', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', 'data-key': 'ap-pw', value: draft('ap-pw', ''), oninput: (e) => setDraft('ap-pw', e.target.value) }),
        'At least 6 characters. Leave empty if they already have a login.'
      )
    ),
    formFooter('Add to the team', 'add')
  );
}

async function removePerson(email, isMe) {
  const ok = await confirmDialog({
    title: `Remove ${email}?`,
    body: isMe ? 'You will lose access to the data on this device right away.' : 'They will no longer be able to see or change the data. Their changes stay in the history.',
    confirm: 'Remove',
    danger: true,
  });
  if (!ok) return;
  try {
    await engine.removePerson(email);
    toast(`Removed ${email} from the team list.`);
  } catch (err) {
    toast(err && err.userFacing ? err.message : 'They were not removed. ' + ((err && err.message) || ''), { kind: 'error' });
  }
}

function busy(text, where = 'main') {
  S.ui.cloudBusy = { text, where };
  S.ui.cloudError = null;
  rerender();
}

function fail(message, where = 'main') {
  S.ui.cloudBusy = null;
  S.ui.cloudError = { message, where };
  rerender();
  return false;
}

function formFooter(label, where = 'main') {
  const b = S.ui.cloudBusy && S.ui.cloudBusy.where === where ? S.ui.cloudBusy : null;
  const err = S.ui.cloudError && S.ui.cloudError.where === where ? S.ui.cloudError.message : null;
  return [
    err ? h('p', { class: 'form-error', role: 'alert' }, err) : null,
    h('div', { class: 'button-row' }, h('button', { class: 'btn btn-primary', type: 'submit', disabled: !!S.ui.cloudBusy }, b ? b.text : label)),
  ];
}

// ---------- Settings: a computer still on its folder ----------

function moveSection() {
  const form = S.ui.cloudForm;
  return section(
    'Phones and the cloud',
    'Keep the data in the district’s free Google Firebase project so the phone app and every computer stay in sync, even out at the sites. Everyone signs in with an email and password, and only the people on the team list can see the data.',
    h(
      'div',
      { class: 'button-row' },
      h('button', { class: ['btn', form === 'move' ? 'btn-primary' : null], type: 'button', onclick: () => toggleForm('move') }, icon('cloud'), 'Move the data to the cloud'),
      h('button', { class: ['btn', form === 'connect' ? 'btn-primary' : null], type: 'button', onclick: () => toggleForm('connect') }, 'Connect to the team’s cloud data')
    ),
    form === 'move' ? moveForm() : null,
    form === 'connect' ? connectForm() : null,
    form ? null : h('p', { class: 'hint' }, 'Move: the first time, from the computer whose data the team uses. Connect: on a computer that keeps its own folder, once the data is in the cloud. Computers that share this folder switch over by themselves.')
  );
}

function credentialFields(prefix, newLogin) {
  return [
    field('Your email', h('input', { class: 'input', type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', 'data-key': prefix + '-email', value: draft(prefix + '-email', lastEmail()), oninput: (e) => setDraft(prefix + '-email', e.target.value) })),
    field(
      newLogin ? 'Choose a password' : 'Your password',
      h('input', { class: 'input', type: 'password', autocomplete: newLogin ? 'new-password' : 'current-password', 'data-key': prefix + '-pw', value: draft(prefix + '-pw', ''), oninput: (e) => setDraft(prefix + '-pw', e.target.value) }),
      newLogin ? 'At least 6 characters. You use it to sign in on your phone too.' : null
    ),
  ];
}

function moveForm() {
  const have = !!draft('mv-have', false);
  return h(
    'form',
    { class: 'cloud-form', onsubmit: (e) => (e.preventDefault(), moveUp()) },
    h('p', { class: 'set-lead' }, 'Uploads everything here: the flock, food, statuses and the full history. You go on the team list first, then you add the others. A copy of the data stays in this folder and keeps being updated.'),
    h('div', { class: 'form-grid' }, credentialFields('mv', !have)),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: have, onchange: (e) => (setDraft('mv-have', e.target.checked), rerender()) }), ' I already have a login'),
    formFooter('Move the data to the cloud')
  );
}

function connectForm() {
  return h(
    'form',
    { class: 'cloud-form', onsubmit: (e) => (e.preventDefault(), connect()) },
    h('p', { class: 'set-lead' }, 'This computer then uses the team’s cloud data instead of its own. Its data as it is now is kept in the Backups folder.'),
    h('div', { class: 'form-grid' }, credentialFields('cn', false)),
    formFooter('Connect')
  );
}

function getFormEngine() {
  if (!formEngine) formEngine = makeEngine({ mode: 'full', base: [] });
  return formEngine;
}

/** Waits for the cloud to say whether there is team data and whether this login is on its list. */
function teamAnswer(eng, ms = 25000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      const t = eng.state().team;
      if (['ok', 'missing', 'denied', 'newer', 'error'].includes(t) && (t !== 'ok' || eng.view())) return resolve(t);
      if (Date.now() - start > ms) return resolve('timeout');
      setTimeout(tick, 150);
    };
    tick();
  });
}

async function signInForForm(eng, email, pw, create) {
  if (eng.state().user && eng.state().user.email === email && !create) return { ok: true };
  if (eng.state().user) await eng.signOut();
  if (!create) return eng.signIn(email, pw);
  const r = await eng.createAccount(email, pw);
  if (!r.ok && r.code === 'auth/email-already-in-use') {
    return { ok: false, error: 'There is already a login for that email. Tick “I already have a login” and use its password.' };
  }
  return r;
}

async function moveUp() {
  const email = Core.cleanEmail(draft('mv-email', lastEmail()));
  const pw = draft('mv-pw', '');
  const have = !!draft('mv-have', false);
  if (!Core.isEmail(email)) return fail('Enter your email address.');
  if (pw.length < 6) return fail(have ? 'Enter your password.' : 'Choose a password of at least 6 characters.');
  const eng = getFormEngine();
  busy('Signing in…');
  const r = await signInForForm(eng, email, pw, !have);
  if (!r.ok) return fail(r.error);
  busy('Checking the cloud…');
  const team = await teamAnswer(eng);
  if (team === 'ok' || team === 'denied') return fail('The team already has data in the cloud. Use “Connect to the team’s cloud data” instead.');
  if (team !== 'missing') return fail(eng.state().error || 'The cloud did not answer. Check the internet connection and try again.');
  const n = (S.data.history || []).length;
  busy(`Uploading ${n.toLocaleString('en-US')} history entries…`);
  try {
    await eng.uploadAll(S.data);
  } catch (err) {
    return fail(err && err.userFacing ? err.message : 'The upload did not finish. ' + ((err && err.message) || ''));
  }
  busy('Saving the cloud details in the data folder…');
  const a = await api().attachCloud({ projectId: config().projectId, trackerId: Core.TRACKER_ID, movedBy: email }, S.data);
  if (!a.ok) return fail(a.error || 'The data folder could not be updated.');
  rememberEmail(email);
  clearDraft('mv-pw');
  await eng.close();
  api().reload();
  return true;
}

async function connect() {
  const email = Core.cleanEmail(draft('cn-email', lastEmail()));
  const pw = draft('cn-pw', '');
  if (!Core.isEmail(email)) return fail('Enter your email address.');
  if (!pw) return fail('Enter your password.');
  const eng = getFormEngine();
  busy('Signing in…');
  const r = await signInForForm(eng, email, pw, false);
  if (!r.ok) return fail(r.error);
  busy('Checking the cloud…');
  const team = await teamAnswer(eng);
  if (team === 'missing') return fail('There is no team data in the cloud yet. Use “Move the data to the cloud” on the computer whose data the team uses.');
  if (team === 'denied') return fail(`${email} is not on the team list. Ask someone on the team to add you first.`);
  if (team !== 'ok') return fail(eng.state().error || 'The cloud did not answer. Check the internet connection and try again.');
  const ok = await confirmDialog({
    title: 'Use the team’s cloud data on this computer?',
    body: 'This computer’s own data is replaced by the team’s data. Its data as it is now is kept in the Backups folder.',
    confirm: 'Use the cloud data',
  });
  if (!ok) {
    S.ui.cloudBusy = null;
    rerender();
    return false;
  }
  busy('Saving the cloud details in the data folder…');
  const data = eng.mirror() || eng.view();
  const a = await api().attachCloud({ projectId: config().projectId, trackerId: Core.TRACKER_ID, movedBy: email }, Object.assign({}, data, { history: [] }));
  if (!a.ok) return fail(a.error || 'The data folder could not be updated.');
  rememberEmail(email);
  clearDraft('cn-pw');
  await eng.close();
  api().reload();
  return true;
}
