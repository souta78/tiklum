/**
 * TikTok Live Overlay & Control Panel
 * ------------------------------------
 * Express + Socket.io server that:
 *  - Connects/disconnects to a TikTok LIVE room by username (set from the dashboard UI, no hardcoding)
 *  - Listens for chat "!play <title> - <artist>" commands, searches YouTube via yt-search,
 *    and manages a sequential music request queue
 *  - Listens for "follow" events and broadcasts alerts to the follow overlay
 *  - Automatically opens a public tunnel (localtunnel) so the app is reachable
 *    outside "localhost" - the resulting URL shows up live on the dashboard
 *
 * Pages:
 *  - "/"              dashboard / control panel (this is also where music audio actually plays,
 *                      with a volume slider, so the streamer can control it independently of OBS)
 *  - "/overlay/music"  OBS Browser Source - music widget only (visual, no audio)
 *  - "/overlay/follow" OBS Browser Source - follow alert widget only
 *
 * Run: npm install && npm start
 */

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const yts = require('yt-search');
const localtunnel = require('localtunnel');
const { patchLegacyWebcastConnection } = require('./tiktok-compat');

// tiktok-live-connector v2.x moved the flat-data compatibility class
// (WebcastPushConnection) to the "/legacy" subpath export. We use it here
// because it gives a simple flat event shape (data.uniqueId, data.comment, etc)
// instead of the newer nested protobuf-shaped data (data.user.uniqueId, ...).
const { WebcastPushConnection } = require('tiktok-live-connector/legacy');

patchLegacyWebcastConnection();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/overlay/music', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'overlay-music.html'));
});

app.get('/overlay/follow', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'overlay-follow.html'));
});

// -------------------------------------------------------------------------
// Global state
// -------------------------------------------------------------------------

/** @type {WebcastPushConnection | null} */
let tiktokConnection = null;
let currentUsername = null;
let connectionStatus = 'disconnected'; // disconnected | connecting | connected

// Public tunnel state - lets the dashboard/OBS reach this server from outside
// the local network (needed e.g. for TikTok LIVE Studio, which rejects
// localhost links). See startPublicTunnel() near the bottom of this file.
let publicUrl = null;
let tunnelStatus = 'connecting'; // connecting | ready | error | disabled

const musicQueue = []; // { id, videoId, title, channel, thumbnail, duration, requestedBy }
let nowPlaying = null; // currently playing track object, or null
let isPaused = false;
let queueIdCounter = 1;

function pushActivityLog(type, message, extra = {}) {
  io.emit('activity-log', {
    type, // 'system' | 'follow' | 'music' | 'error'
    message,
    timestamp: Date.now(),
    ...extra,
  });
}

function broadcastStatus() {
  io.emit('connection-status', {
    status: connectionStatus,
    username: currentUsername,
  });
}

function broadcastQueue() {
  io.emit('queue-update', {
    queue: musicQueue,
    nowPlaying,
    isPaused,
  });
}

// -------------------------------------------------------------------------
// Music engine
// -------------------------------------------------------------------------

async function searchTrack(query) {
  const result = await yts(query);
  const video = result.videos && result.videos.length > 0 ? result.videos[0] : null;
  return video;
}

async function handlePlayCommand(rawQuery, requestedBy) {
  const query = rawQuery.trim();
  if (!query) return;

  try {
    const video = await searchTrack(query);
    if (!video) {
      pushActivityLog('music', `Tidak ditemukan hasil untuk "${query}" (diminta oleh @${requestedBy})`);
      return;
    }

    const track = {
      id: queueIdCounter++,
      videoId: video.videoId,
      title: video.title,
      channel: video.author ? video.author.name : 'Unknown',
      thumbnail: video.thumbnail,
      duration: video.timestamp || '',
      requestedBy,
    };

    musicQueue.push(track);
    pushActivityLog('music', `@${requestedBy} menambahkan "${track.title}" ke antrean`);
    broadcastQueue();

    // Auto-start playback if nothing is currently playing
    if (!nowPlaying) {
      playNextTrack();
    }
  } catch (err) {
    console.error('[music] search error:', err.message);
    pushActivityLog('error', `Gagal mencari lagu: "${query}"`);
  }
}

function playNextTrack() {
  if (musicQueue.length === 0) {
    nowPlaying = null;
    isPaused = false;
    io.emit('play-track', null); // tell dashboard/overlay to clear player
    broadcastQueue();
    return;
  }
  nowPlaying = musicQueue.shift();
  isPaused = false;
  io.emit('play-track', nowPlaying);
  pushActivityLog('music', `Sekarang memutar: "${nowPlaying.title}" - req by @${nowPlaying.requestedBy}`);
  broadcastQueue();
}

function skipTrack() {
  pushActivityLog('music', nowPlaying ? `Melewati "${nowPlaying.title}"` : 'Skip ditekan');
  playNextTrack();
}

function togglePause() {
  if (!nowPlaying) return;
  isPaused = !isPaused;
  io.emit('toggle-pause', { isPaused });
  broadcastQueue();
}

function removeFromQueue(trackId) {
  const idx = musicQueue.findIndex((t) => t.id === trackId);
  if (idx !== -1) {
    const [removed] = musicQueue.splice(idx, 1);
    pushActivityLog('music', `Dihapus dari antrean: "${removed.title}"`);
    broadcastQueue();
  }
}

// -------------------------------------------------------------------------
// TikTok Live connection management
// -------------------------------------------------------------------------

function parsePlayCommand(comment) {
  const match = comment.trim().match(/^!play\s+(.+)$/i);
  return match ? match[1] : null;
}

async function connectToTikTok(username) {
  if (tiktokConnection) {
    try {
      tiktokConnection.disconnect();
    } catch (e) {
      /* ignore */
    }
    tiktokConnection = null;
  }

  currentUsername = username;
  connectionStatus = 'connecting';
  broadcastStatus();
  pushActivityLog('system', `Menghubungkan ke TikTok LIVE @${username}...`);

  tiktokConnection = new WebcastPushConnection(username, {});

  try {
    await tiktokConnection.connect();
    connectionStatus = 'connected';
    broadcastStatus();
    pushActivityLog('system', `Terhubung ke LIVE @${username}`);
  } catch (err) {
    connectionStatus = 'disconnected';
    currentUsername = null;
    broadcastStatus();
    pushActivityLog('error', `Gagal terhubung ke @${username}: ${err.message}`);
    tiktokConnection = null;
    return;
  }

  // Chat / comment events -> music requests
tiktokConnection.on('chat', (data) => {
    const comment = data.content || data.comment || '';
    const uniqueId = data.uniqueId || 'unknown';

    io.emit('chat-message', {
      username: uniqueId,
      nickname: data.nickname,
      comment,
      timestamp: Date.now(),
    });

    const query = parsePlayCommand(comment);
    if (query) {
      handlePlayCommand(query, uniqueId);
    }
  });

  // Follow events -> follow alert engine
  tiktokConnection.on('follow', (data) => {
    const followData = {
      username: data.uniqueId || 'unknown',
      nickname: data.nickname || data.uniqueId,
      profilePicture:
        (data.profilePictureUrl) ||
        (data.avatarThumb && data.avatarThumb.urlList && data.avatarThumb.urlList[0]) ||
        '',
      timestamp: Date.now(),
    };
    io.emit('follow-alert', followData);
    pushActivityLog('follow', `@${followData.username} mulai mengikuti`);
  });

  tiktokConnection.on('streamEnd', () => {
    connectionStatus = 'disconnected';
    currentUsername = null;
    tiktokConnection = null;
    broadcastStatus();
    pushActivityLog('system', 'Live stream telah berakhir.');
  });

  tiktokConnection.on('disconnected', () => {
    if (connectionStatus !== 'disconnected') {
      connectionStatus = 'disconnected';
      broadcastStatus();
      pushActivityLog('system', 'Koneksi TikTok terputus.');
    }
  });
}

function disconnectFromTikTok() {
  if (tiktokConnection) {
    try {
      tiktokConnection.disconnect();
    } catch (e) {
      /* ignore */
    }
    tiktokConnection = null;
  }
  connectionStatus = 'disconnected';
  pushActivityLog('system', `Terputus dari @${currentUsername || ''}`);
  currentUsername = null;
  broadcastStatus();
}

// -------------------------------------------------------------------------
// Socket.io events (dashboard + overlay clients)
// -------------------------------------------------------------------------

io.on('connection', (socket) => {
  // Sync current state to newly connected client (dashboard or overlay)
  socket.emit('connection-status', { status: connectionStatus, username: currentUsername });
  socket.emit('queue-update', { queue: musicQueue, nowPlaying, isPaused });
  socket.emit('tunnel-status', { status: tunnelStatus, url: publicUrl });

  socket.on('connect-tiktok', async ({ username }) => {
    if (!username || typeof username !== 'string') return;
    const clean = username.replace('@', '').trim();
    if (!clean) return;
    await connectToTikTok(clean);
  });

  socket.on('disconnect-tiktok', () => {
    disconnectFromTikTok();
  });

  socket.on('skip-track', () => skipTrack());
  socket.on('toggle-pause', () => togglePause());
  socket.on('remove-track', ({ id }) => removeFromQueue(id));

  // Dashboard reports that the current track finished playing (audio plays on the dashboard)
  socket.on('track-ended', () => {
    playNextTrack();
  });

  // Manual test trigger (useful for design/dev without a live TikTok session)
  socket.on('simulate-follow', ({ username }) => {
    const followData = {
      username: username || 'test_user',
      nickname: username || 'test_user',
      profilePicture: `https://api.dicebear.com/7.x/thumbs/svg?seed=${username || 'test'}`,
      timestamp: Date.now(),
    };
    io.emit('follow-alert', followData);
    pushActivityLog('follow', `@${followData.username} mulai mengikuti (simulasi)`);
  });

  socket.on('simulate-play', ({ query, username }) => {
    handlePlayCommand(query || 'lofi hip hop', username || 'test_user');
  });
});

// -------------------------------------------------------------------------
// Public tunnel (localtunnel) - gives this server a public, random URL
// (e.g. https://xxxx.loca.lt) so it can be used outside the local network,
// such as in TikTok LIVE Studio settings that reject "localhost" links.
// The resulting URL is pushed live to the dashboard over Socket.io - no
// manual copy-pasting from a separate terminal needed.
// -------------------------------------------------------------------------

async function startPublicTunnel() {
  if (process.env.DISABLE_TUNNEL === 'true') {
    tunnelStatus = 'disabled';
    io.emit('tunnel-status', { status: tunnelStatus, url: null });
    return;
  }

  tunnelStatus = 'connecting';
  io.emit('tunnel-status', { status: tunnelStatus, url: null });

  try {
    const tunnel = await localtunnel({ port: PORT });
    publicUrl = tunnel.url;
    tunnelStatus = 'ready';
    io.emit('tunnel-status', { status: tunnelStatus, url: publicUrl });
    pushActivityLog('system', `Link publik aktif: ${publicUrl}`);
    console.log(`  Public URL     : ${publicUrl}`);

    tunnel.on('close', () => {
      publicUrl = null;
      tunnelStatus = 'error';
      io.emit('tunnel-status', { status: tunnelStatus, url: null });
      pushActivityLog('error', 'Link publik terputus, mencoba menyambung ulang...');
      setTimeout(startPublicTunnel, 5000);
    });

    tunnel.on('error', () => {
      publicUrl = null;
      tunnelStatus = 'error';
      io.emit('tunnel-status', { status: tunnelStatus, url: null });
    });
  } catch (err) {
    publicUrl = null;
    tunnelStatus = 'error';
    io.emit('tunnel-status', { status: tunnelStatus, url: null });
    pushActivityLog('error', `Gagal membuat link publik: ${err.message}`);
    console.error('[tunnel] error:', err.message);
    setTimeout(startPublicTunnel, 10000);
  }
}

server.listen(PORT, () => {
  console.log(`\nTikTok Live Overlay & Control Panel`);
  console.log(`  Dashboard      : http://localhost:${PORT}`);
  console.log(`  Overlay Music  : http://localhost:${PORT}/overlay/music`);
  console.log(`  Overlay Follow : http://localhost:${PORT}/overlay/follow`);
  startPublicTunnel();
});
