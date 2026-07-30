const socket = io();

const musicWidget = document.getElementById('musicWidget');
const mwArt = document.getElementById('mwArt');
const mwTitle = document.getElementById('mwTitle');
const mwArtist = document.getElementById('mwArtist');
const mwReq = document.getElementById('mwReq');

// This overlay is display-only. Audio playback and volume control happen on
// the dashboard page ("/"), which sends the same "play-track" / "toggle-pause"
// events over the socket so this widget can stay in sync visually.

function showTrack(track) {
  mwArt.src = track.thumbnail;
  mwTitle.textContent = track.title;
  mwArtist.textContent = track.channel;
  mwReq.textContent = `Req by @${track.requestedBy}`;
  musicWidget.classList.add('visible');
  musicWidget.classList.remove('paused');
}

function hideWidget() {
  musicWidget.classList.remove('visible');
}

socket.on('play-track', (track) => {
  if (!track) {
    hideWidget();
    return;
  }
  showTrack(track);
});

socket.on('toggle-pause', ({ isPaused }) => {
  musicWidget.classList.toggle('paused', isPaused);
});

// Sync state when the overlay (re)connects mid-session
socket.on('queue-update', ({ nowPlaying, isPaused }) => {
  if (nowPlaying) {
    showTrack(nowPlaying);
    musicWidget.classList.toggle('paused', isPaused);
  } else {
    hideWidget();
  }
});
