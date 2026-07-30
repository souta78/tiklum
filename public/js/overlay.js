const socket = io();

// ============ Music widget ============
const musicWidget = document.getElementById('musicWidget');
const mwArt = document.getElementById('mwArt');
const mwTitle = document.getElementById('mwTitle');
const mwArtist = document.getElementById('mwArtist');
const mwReq = document.getElementById('mwReq');

let ytPlayer = null;
let ytReady = false;
let pendingVideoId = null;

// YouTube IFrame API calls this global function automatically when ready
window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player('ytPlayerHost', {
    height: '1',
    width: '1',
    playerVars: {
      autoplay: 1,
      controls: 0,
      disablekb: 1,
      modestbranding: 1,
      playsinline: 1,
    },
    events: {
      onReady: () => {
        ytReady = true;
        if (pendingVideoId) {
          ytPlayer.loadVideoById(pendingVideoId);
          pendingVideoId = null;
        }
      },
      onStateChange: (event) => {
        // 0 = ended
        if (event.data === YT.PlayerState.ENDED) {
          socket.emit('track-ended');
        }
      },
    },
  });
};

function showMusicWidget(track) {
  mwArt.src = track.thumbnail;
  mwTitle.textContent = track.title;
  mwArtist.textContent = track.channel;
  mwReq.textContent = `Req by @${track.requestedBy}`;
  musicWidget.classList.add('visible');
  musicWidget.classList.remove('paused');

  if (ytReady) {
    ytPlayer.loadVideoById(track.videoId);
  } else {
    pendingVideoId = track.videoId;
  }
}

function hideMusicWidget() {
  musicWidget.classList.remove('visible');
  if (ytReady) {
    try { ytPlayer.stopVideo(); } catch (e) { /* noop */ }
  }
}

socket.on('play-track', (track) => {
  if (!track) {
    hideMusicWidget();
    return;
  }
  showMusicWidget(track);
});

socket.on('toggle-pause', ({ isPaused }) => {
  if (!ytReady) return;
  if (isPaused) {
    ytPlayer.pauseVideo();
    musicWidget.classList.add('paused');
  } else {
    ytPlayer.playVideo();
    musicWidget.classList.remove('paused');
  }
});

// In case overlay connects mid-session with a track already playing
socket.on('queue-update', ({ nowPlaying, isPaused }) => {
  if (nowPlaying && !musicWidget.classList.contains('visible')) {
    showMusicWidget(nowPlaying);
    if (isPaused) musicWidget.classList.add('paused');
  } else if (!nowPlaying) {
    hideMusicWidget();
  }
});

// ============ Follow alert (with display queue) ============
const followAlert = document.getElementById('followAlert');
const faPfp = document.getElementById('faPfp');
const faUsername = document.getElementById('faUsername');

const followQueue = [];
let showingFollow = false;

function processFollowQueue() {
  if (showingFollow || followQueue.length === 0) return;
  showingFollow = true;

  const data = followQueue.shift();
  faPfp.src = data.profilePicture || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(data.username)}`;
  faUsername.textContent = `@${data.username}`;

  requestAnimationFrame(() => {
    followAlert.classList.add('visible');
  });

  setTimeout(() => {
    followAlert.classList.remove('visible');
    setTimeout(() => {
      showingFollow = false;
      processFollowQueue();
    }, 500); // wait for fade-out transition to finish
  }, 4000);
}

socket.on('follow-alert', (data) => {
  followQueue.push(data);
  processFollowQueue();
});
