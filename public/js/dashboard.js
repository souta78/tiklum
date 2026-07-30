const socket = io();

// ---------- Elements ----------
const statusPill = document.getElementById('statusPill');
const statusText = document.getElementById('statusText');
const connectForm = document.getElementById('connectForm');
const usernameInput = document.getElementById('usernameInput');
const connectBtn = document.getElementById('connectBtn');
const disconnectBtn = document.getElementById('disconnectBtn');

const overlayUrlMusicEl = document.getElementById('overlayUrlMusic');
const overlayUrlFollowEl = document.getElementById('overlayUrlFollow');
const copyButtons = document.querySelectorAll('.btn-copy[data-copy-target]');

const tunnelBox = document.getElementById('tunnelBox');
const tunnelTitle = document.getElementById('tunnelTitle');
const tunnelDesc = document.getElementById('tunnelDesc');
const tunnelLinks = document.getElementById('tunnelLinks');
const publicUrlMusicEl = document.getElementById('publicUrlMusic');
const publicUrlFollowEl = document.getElementById('publicUrlFollow');

const nowPlayingBox = document.getElementById('nowPlayingBox');
const queueList = document.getElementById('queueList');
const queueEmptyMsg = document.getElementById('queueEmptyMsg');
const pauseBtn = document.getElementById('pauseBtn');
const skipBtn = document.getElementById('skipBtn');
const volumeSlider = document.getElementById('volumeSlider');
const volumeValue = document.getElementById('volumeValue');

const logList = document.getElementById('logList');

const simFollowInput = document.getElementById('simFollowInput');
const simFollowBtn = document.getElementById('simFollowBtn');
const simPlayInput = document.getElementById('simPlayInput');
const simPlayBtn = document.getElementById('simPlayBtn');

// Set overlay URL text to the actual host
overlayUrlMusicEl.textContent = `${window.location.origin}/overlay/music`;
overlayUrlFollowEl.textContent = `${window.location.origin}/overlay/follow`;

copyButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetEl = document.getElementById(btn.dataset.copyTarget);
    if (!targetEl) return;
    navigator.clipboard.writeText(targetEl.textContent).then(() => {
      const original = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => (btn.textContent = original), 1500);
    });
  });
});

// ---------- Public tunnel status ----------
socket.on('tunnel-status', ({ status, url }) => {
  tunnelBox.dataset.state = status;

  const titles = {
    connecting: 'Membuat link publik...',
    ready: 'Link publik aktif',
    error: 'Gagal membuat link publik, mencoba lagi...',
    disabled: 'Link publik dimatikan (DISABLE_TUNNEL=true)',
  };
  tunnelTitle.textContent = titles[status] || status;

  if (status === 'ready' && url) {
    publicUrlMusicEl.textContent = `${url}/overlay/music`;
    publicUrlFollowEl.textContent = `${url}/overlay/follow`;
    tunnelLinks.hidden = false;
    tunnelDesc.textContent = 'Dipakai kalau TikTok Live Studio / OBS di perangkat lain menolak link "localhost".';
  } else {
    tunnelLinks.hidden = true;
    if (status === 'error') {
      tunnelDesc.textContent = 'Coba lagi otomatis dalam beberapa detik. Kalau terus gagal, cek koneksi internet server.';
    } else if (status === 'disabled') {
      tunnelDesc.textContent = 'Pakai link lokal di atas, atau hapus DISABLE_TUNNEL dari environment untuk mengaktifkan lagi.';
    } else {
      tunnelDesc.textContent = 'Dipakai kalau TikTok Live Studio / OBS di perangkat lain menolak link "localhost".';
    }
  }
});

// ---------- Connection ----------
connectForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const username = usernameInput.value.trim();
  if (!username) return;
  socket.emit('connect-tiktok', { username });
});

disconnectBtn.addEventListener('click', () => {
  socket.emit('disconnect-tiktok');
});

socket.on('connection-status', ({ status, username }) => {
  statusPill.dataset.state = status;
  const labels = {
    connected: `Connected @${username}`,
    connecting: 'Connecting...',
    disconnected: 'Disconnected',
  };
  statusText.textContent = labels[status] || status;

  connectBtn.disabled = status === 'connecting' || status === 'connected';
  disconnectBtn.disabled = status !== 'connected';
  usernameInput.disabled = status === 'connecting' || status === 'connected';
  if (status === 'connected' && username) usernameInput.value = username;
});

// ---------- Audio playback (plays from THIS browser tab's speakers - not OBS, not TikTok Studio) ----------
// A hidden YouTube IFrame player provides the actual audio output. Volume is
// controlled locally with the slider below.
//
// IMPORTANT: browsers block autoplay-with-sound unless the page has had a
// real user interaction (click/tap) at some point in the session. There's no
// separate "enable audio" button - the FIRST click anywhere on this page
// (typing the username, hitting Connect, anything) silently unlocks audio.
// After that, every new track plays with sound automatically.
let ytPlayer = null;
let ytReady = false;
let pendingVideoId = null;
let pendingVolume = Number(volumeSlider.value);
let audioUnlocked = false;

function unlockAudioOnce() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  if (ytReady) {
    ytPlayer.setVolume(pendingVolume);
    ytPlayer.playVideo(); // nudge playback in case a track was cued earlier
  }
}
document.addEventListener('click', unlockAudioOnce, { once: true });
document.addEventListener('keydown', unlockAudioOnce, { once: true });

window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player('ytPlayerHost', {
    height: '1',
    width: '1',
    playerVars: {
      controls: 0,
      disablekb: 1,
      modestbranding: 1,
      playsinline: 1,
    },
    events: {
      onReady: () => {
        ytReady = true;
        ytPlayer.setVolume(pendingVolume);
        if (pendingVideoId) {
          ytPlayer.cueVideoById(pendingVideoId);
          pendingVideoId = null;
        }
      },
      onStateChange: (event) => {
        if (event.data === YT.PlayerState.ENDED) {
          socket.emit('track-ended');
        }
      },
    },
  });
};

function playVideo(videoId) {
  if (!ytReady) {
    pendingVideoId = videoId;
    return;
  }
  if (audioUnlocked) {
    ytPlayer.loadVideoById(videoId); // page already interacted with -> plays with sound
  } else {
    ytPlayer.cueVideoById(videoId); // no interaction yet -> load silently, wait for first click
  }
}

function stopVideo() {
  if (ytReady) {
    try { ytPlayer.stopVideo(); } catch (e) { /* noop */ }
  }
}

socket.on('play-track', (track) => {
  if (!track) {
    stopVideo();
    return;
  }
  playVideo(track.videoId);
});

socket.on('toggle-pause', ({ isPaused }) => {
  if (!ytReady) return;
  if (isPaused) {
    ytPlayer.pauseVideo();
  } else {
    ytPlayer.playVideo();
  }
});

// If the dashboard connects/reconnects mid-session with a track already playing
socket.on('queue-update', ({ nowPlaying }) => {
  if (nowPlaying && ytReady && ytPlayer.getVideoData && ytPlayer.getVideoData().video_id !== nowPlaying.videoId) {
    playVideo(nowPlaying.videoId);
  }
});

volumeSlider.addEventListener('input', () => {
  const vol = Number(volumeSlider.value);
  volumeValue.textContent = `${vol}%`;
  pendingVolume = vol;
  if (ytReady) {
    ytPlayer.setVolume(vol);
  }
});
volumeValue.textContent = `${volumeSlider.value}%`;

// ---------- Music queue ----------
function renderQueue({ queue, nowPlaying, isPaused }) {
  // now playing
  if (nowPlaying) {
    nowPlayingBox.innerHTML = `
      <img class="np-thumb" src="${nowPlaying.thumbnail}" alt="" />
      <div class="np-meta">
        <div class="np-title">${escapeHtml(nowPlaying.title)}</div>
        <div class="np-sub">${escapeHtml(nowPlaying.channel)} - Req by @${escapeHtml(nowPlaying.requestedBy)} ${isPaused ? '- Paused' : ''}</div>
      </div>
    `;
  } else {
    nowPlayingBox.innerHTML = `<div class="np-empty">Tidak ada lagu diputar</div>`;
  }

  pauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
  pauseBtn.disabled = !nowPlaying;
  skipBtn.disabled = !nowPlaying;

  // queue list
  queueList.innerHTML = '';
  if (!queue || queue.length === 0) {
    queueEmptyMsg.style.display = 'block';
  } else {
    queueEmptyMsg.style.display = 'none';
    queue.forEach((track) => {
      const li = document.createElement('li');
      li.className = 'queue-item';
      li.innerHTML = `
        <img src="${track.thumbnail}" alt="" />
        <div class="qi-meta">
          <div class="qi-title">${escapeHtml(track.title)}</div>
          <div class="qi-sub">Req by @${escapeHtml(track.requestedBy)}</div>
        </div>
        <button class="qi-remove" title="Hapus" data-id="${track.id}">&times;</button>
      `;
      queueList.appendChild(li);
    });
  }
}

queueList.addEventListener('click', (e) => {
  const btn = e.target.closest('.qi-remove');
  if (!btn) return;
  socket.emit('remove-track', { id: Number(btn.dataset.id) });
});

pauseBtn.addEventListener('click', () => socket.emit('toggle-pause'));
skipBtn.addEventListener('click', () => socket.emit('skip-track'));

socket.on('queue-update', renderQueue);

// ---------- Activity log ----------
function addLogEntry({ type, message, timestamp }) {
  const emptyMsg = logList.querySelector('.log-empty');
  if (emptyMsg) emptyMsg.remove();

  const item = document.createElement('div');
  item.className = 'log-item';
  item.dataset.type = type;
  const time = new Date(timestamp).toLocaleTimeString();
  item.innerHTML = `<span class="log-msg">${escapeHtml(message)}</span><span class="log-time">${time}</span>`;
  logList.prepend(item);

  // Keep log length manageable
  while (logList.children.length > 100) {
    logList.removeChild(logList.lastChild);
  }
}

socket.on('activity-log', addLogEntry);

if (logList.children.length === 0) {
  const empty = document.createElement('div');
  empty.className = 'log-empty';
  empty.textContent = 'Belum ada aktivitas.';
  logList.appendChild(empty);
}

// ---------- Dev tools ----------
simFollowBtn.addEventListener('click', () => {
  socket.emit('simulate-follow', { username: simFollowInput.value.trim() || 'test_user' });
});

simPlayBtn.addEventListener('click', () => {
  const val = simPlayInput.value.trim();
  if (!val) return;
  socket.emit('simulate-play', { query: val, username: 'test_user' });
  simPlayInput.value = '';
});

// ---------- Utils ----------
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
