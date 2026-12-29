/*
 * Phone only: the chicken's song.
 *
 * A sound file chosen on the phone (Settings, Chicken song) is kept in the phone's own storage and
 * plays on a loop: no signal needed and no ads. The file is never uploaded anywhere.
 *
 * Without one, YouTube's own player plays 0:54 to 1:35 of the team's video on a loop under the
 * chicken. YouTube's rules want its player visible while it plays (at least 200 by 200 pixels),
 * so it shows as a small player rather than sound alone. It needs signal.
 */
import { h } from './ui.js';

const SONG = { id: 'NOJHThE0cXQ', start: 54, end: 95 };
const DB = 'fct-song';
const STORE = 'files';
const KEY = 'song';
const MAX_BYTES = 15 * 1024 * 1024;
let api = null;
let player = null;
let local = null; // { name, size, url, audio }

// ---------- a sound file kept on this phone ----------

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
  if (!f) return;
  const url = URL.createObjectURL(new Blob([f.data], { type: f.type || 'audio/mpeg' }));
  const audio = new Audio();
  audio.preload = 'auto';
  audio.loop = true;
  audio.src = url;
  local = { name: f.name, size: f.data.byteLength, url, audio };
}

/** At start up: the phone's chosen song, if it has one. */
export async function loadLocalSong() {
  try {
    useFile(await stored('readonly', (s) => s.get(KEY)));
  } catch {
    // no storage here: the YouTube player is used
  }
  return localSong();
}

export function localSong() {
  return local ? { name: local.name, size: local.size } : null;
}

/** Keeps a sound file on this phone; it plays from then on instead of the YouTube video. */
export async function chooseLocalSong(file) {
  if (!file) return { ok: false };
  const sound = (file.type && file.type.startsWith('audio/')) || /\.(mp3|m4a|aac|wav)$/i.test(file.name);
  if (!sound) return { ok: false, error: 'Choose a sound file, like an MP3.' };
  if (file.size > MAX_BYTES) return { ok: false, error: 'That file is too big. Use a sound file under 15 MB.' };
  const f = { name: file.name, type: file.type || 'audio/mpeg', data: await file.arrayBuffer() };
  try {
    await stored('readwrite', (s) => s.put(f, KEY));
  } catch {
    return { ok: false, error: 'The phone would not save the file. Check that it has free space.' };
  }
  useFile(f);
  return { ok: true };
}

export async function removeLocalSong() {
  try {
    await stored('readwrite', (s) => s.delete(KEY));
  } catch {
    // nothing kept
  }
  useFile(null);
}

// ---------- playing ----------

function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (api) return api;
  api = new Promise((resolve, reject) => {
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof before === 'function') before();
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      api = null;
      s.remove();
      reject(new Error('The song could not load.'));
    };
    document.head.append(s);
  });
  return api;
}

/** Starts the song as the chicken comes out. Called straight from the tap, so the phone lets it play. */
export function startSong(box) {
  stopSong();
  if (local) {
    local.audio.currentTime = 0;
    const p = local.audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return;
  }
  const wrap = h('div', { class: 'joy-player' });
  const frame = document.createElement('iframe');
  frame.title = 'The chicken’s song';
  frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
  // YouTube needs to know which site the player is on, or it refuses to play (error 153).
  frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  const q = new URLSearchParams({ enablejsapi: '1', playsinline: '1', autoplay: '1', start: String(SONG.start), end: String(SONG.end), rel: '0', origin: location.origin });
  frame.src = `https://www.youtube-nocookie.com/embed/${SONG.id}?${q}`;
  wrap.append(frame);
  box.append(wrap);
  loadApi().then(
    (YT) => {
      if (!frame.isConnected) return;
      player = new YT.Player(frame, {
        events: {
          onReady: (e) => e.target.playVideo(),
          onStateChange: (e) => {
            // At 1:35 the player stops; start the part again.
            if (e.data === YT.PlayerState.ENDED) {
              e.target.seekTo(SONG.start, true);
              e.target.playVideo();
            }
          },
        },
      });
      window.fctSong = player;
    },
    () => {
      if (frame.isConnected) wrap.replaceChildren(h('p', { class: 'joy-note' }, 'The song needs signal. The chicken works anywhere.'));
    }
  );
}

export function stopSong() {
  if (local) local.audio.pause();
  if (player) {
    try {
      player.destroy();
    } catch {
      // already gone
    }
  }
  player = null;
  window.fctSong = null;
}

/** For checking that the phone's own song is playing. */
window.fctLocalSong = () => (local ? { name: local.name, playing: !local.audio.paused } : null);
