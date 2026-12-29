/*
 * Phone only: the chicken's song. YouTube's own player plays 0:54 to 1:35 of the team's video on a
 * loop, under the chicken. YouTube's rules want the player visible while it plays (at least
 * 200 by 200 pixels), so it shows as a small player rather than sound alone. It needs signal.
 */
import { h } from './ui.js';

const SONG = { id: 'NOJHThE0cXQ', start: 54, end: 95 };
let api = null;
let player = null;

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

/** Adds the player to the chicken's box and starts the song. */
export function startSong(box) {
  stopSong();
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
