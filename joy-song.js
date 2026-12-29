/*
 * Phone only: the chicken's song.
 *
 * The team's sound file is kept in the team's cloud data, where only people on the team list can
 * get it (Settings, Chicken song). Each phone downloads it by itself, keeps a copy, and plays it on
 * a loop when the chicken comes out, with or without signal.
 */
import { h } from './ui.js';
import { teamSong } from './cloud.js';

const DB = 'fct-song';
const STORE = 'files';
const KEY = 'song';
let local = null; // { name, version, size, url, audio }
let fetching = null;
let lastTry = 0;

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function stored(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function useFile(f) {
  if (local) {
    local.audio.pause();
    URL.revokeObjectURL(local.url);
  }
  local = null;
  if (!f || !f.data) return;
  const url = URL.createObjectURL(new Blob([f.data], { type: f.type || 'audio/mpeg' }));
  const audio = new Audio();
  audio.preload = 'auto';
  audio.loop = true;
  audio.src = url;
  local = { name: f.name, version: f.version || '', size: f.data.byteLength, url, audio };
}

/** At start up: the copy this phone already has. */
export async function loadLocalSong() {
  try {
    useFile(await stored('readonly', (s) => s.get(KEY)));
  } catch {
    // no storage: the song is fetched again when needed
  }
}

export function localSong() {
  return local ? { name: local.name, version: local.version, size: local.size } : null;
}

export function songDownloading() {
  return !!fetching;
}

/** Keeps this phone's copy in step with the team's song. Called whenever the data changes. */
export function syncSong(data, onDone) {
  const want = data && data.song;
  if (!want) {
    if (local) {
      useFile(null);
      stored('readwrite', (s) => s.delete(KEY)).catch(() => {});
    }
    return;
  }
  if ((local && local.version === want.version) || fetching === want.version) return;
  if (Date.now() - lastTry < 15000 && fetching === null && lastTry) return; // no signal last time: wait a bit
  fetching = want.version;
  lastTry = Date.now();
  teamSong
    .download()
    .then(async (f) => {
      if (!f || f.version !== want.version) return;
      const rec = { name: f.name, type: f.type, version: f.version, data: f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength) };
      await stored('readwrite', (s) => s.put(rec, KEY)).catch(() => {});
      useFile(rec);
      lastTry = 0;
    })
    .catch(() => {})
    .finally(() => {
      fetching = null;
      if (onDone) onDone();
    });
}

/** Starts the song as the chicken comes out. Called straight from the tap, so the phone lets it play. */
export function startSong(box, data) {
  stopSong();
  if (local) {
    local.audio.currentTime = 0;
    const p = local.audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return;
  }
  if (data && data.song) box.append(h('p', { class: 'joy-note' }, 'The song is still downloading to this phone.'));
}

export function stopSong() {
  if (local) local.audio.pause();
}

/** For checking that the song is here and playing. */
window.fctLocalSong = () => (local ? { name: local.name, version: local.version, playing: !local.audio.paused } : null);
