let CHANNEL         = '';
const CIRCUMFERENCE = 2 * Math.PI * 33;

const $ = id => document.getElementById(id);

let votes          = [0, 0];
let userVotes      = {};
let userColors     = {};
let pollActive     = false;
let timerInterval  = null;
let timerLeft      = 60;
let timerTotal     = 60;
let timerPaused    = false;
let reconnectTimer = null;
let reconnectDelay = 3000;
let isConnected    = false;

const INVISIBLE_CHARS_RE = /[\u0000-\u001F\u007F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFE00-\uFE0F\u20E3]|[\u{E0000}-\u{E007F}]/gu;

let videoLabels = ['1', '2'];

const statusBadge     = $('statusBadge');
const startBtn        = $('startBtn');
const stopBtn         = $('stopBtn');
const timerArc        = $('timerArc');
const timerText       = $('timerText');
const durationSlider  = $('durationSlider');
const durationVal     = $('durationVal');
const toast           = $('toast');
const scanBadge       = $('scanBadge');
const chooseBtn1      = $('chooseBtn1');
const chooseBtn2      = $('chooseBtn2');
const undoBtn         = $('undoBtn');
const mainLayout      = $('mainLayout');
const bottomCard      = $('bottomCard');
const battleInfoRow   = $('battleInfoRow');
const roundInfoRound  = $('roundInfoRound');
const roundInfoBattle = $('roundInfoBattle');
const finalWinnerModal  = $('finalWinnerModal');
const finalWinnerName   = $('finalWinnerName');
const finalWinnerOkBtn  = $('finalWinnerOkBtn');

const tieModal      = $('tieModal');
const modalBox      = $('modalBox');
const tieAsk        = $('tieAsk');
const tieSpin       = $('tieSpin');
const tieResult     = $('tieResult');
const spinArrow     = $('spinArrow');
const spinZoneLeft  = $('spinZoneLeft');
const spinZoneRight = $('spinZoneRight');
const tieResultName = $('tieResultName');

let currentSrc = [null, null];
let songBattleTabId = null;
let finalWinnerShown  = false;
let lastWinnerKey      = null;
let winnerDismissed    = false;
let lastBattleKey       = null;
let clearedBattleKey    = null;

function keyForBattle(result) {
  const sideKey = (side) => {
    if (!side) return '';
    if (side.type === 'nocontest') return 'nocontest';
    return side.src || '';
  };
  const l = sideKey(result.left);
  const r = sideKey(result.right);
  if (!l && !r) return null;
  return l + '::' + r;
}

function showToast(msg, type = 'ok') {
  toast.textContent = msg;
  toast.className   = 'toast show ' + type;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { toast.className = 'toast'; }, 2800);
}

function setStatus(s) {
  statusBadge.className = 'status-badge ' + s;
  const labels = {
    disconnected: '● DISCONNECTED',
    connecting:   '◌ CONNECTING…',
    connected:    '● CONNECTED'
  };
  statusBadge.textContent = labels[s] || s;
}

function setScanBadge(state, text) {
  scanBadge.className   = 'scan-badge ' + state;
  scanBadge.textContent = text;
}

function setVideoLabel(index, title) {
  const labelEl = $(index === 0 ? 'label1' : 'label2');
  const display = title ? title : (index === 0 ? '1' : '2');
  labelEl.textContent = display;
  videoLabels[index]  = display;
}

function updateProgress() {
  const total = votes[0] + votes[1];
  const p1    = total === 0 ? 50 : Math.round(votes[0] / total * 100);
  const p2    = 100 - p1;
  $('prog1').style.width  = p1 + '%';
  $('prog2').style.width  = p2 + '%';
  $('pct1').textContent   = p1 + '%';
  $('pct2').textContent   = p2 + '%';
  $('votes1').textContent = votes[0];
  $('votes2').textContent = votes[1];
}

function generateColorFromName(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 75%, 58%)`;
}

function colorForUser(name) {
  return userColors[name] || generateColorFromName(name);
}

function cssColorToHsl(colorStr) {
  if (!colorStr) return null;
  colorStr = colorStr.trim();

  let r, g, b;
  if (colorStr[0] === '#') {
    let hex = colorStr.slice(1);
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    const n = parseInt(hex, 16);
    r = (n >> 16) & 255; g = (n >> 8) & 255; b = n & 255;
  } else {
    const rgbM = colorStr.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (rgbM) {
      r = +rgbM[1]; g = +rgbM[2]; b = +rgbM[3];
    } else {
      const hslM = colorStr.match(/hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/);
      if (hslM) return { h: +hslM[1], s: +hslM[2], l: +hslM[3] };
      return null;
    }
  }

  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s;
  const l = (max + min) / 2;
  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function shadesForColor(colorStr) {
  const hsl = cssColorToHsl(colorStr) || { h: 0, s: 0, l: 60 };
  const h = hsl.h;
  const s = Math.max(65, hsl.s);
  return {
    bg:     `hsl(${h}, ${s}%, 24%)`,
    text:   `hsl(${h}, ${s}%, 80%)`,
    border: `hsl(${h}, ${s}%, 42%)`
  };
}

function updateVoterLists() {
  const list1  = $('voterList1');
  const list2  = $('voterList2');
  const empty1 = $('voterEmpty1');
  const empty2 = $('voterEmpty2');

  const names1 = [];
  const names2 = [];
  for (const [name, opt] of Object.entries(userVotes)) {
    if (opt === 1) names1.push(name);
    else            names2.push(name);
  }

  function renderInto(listEl, emptyEl, names) {
    Array.from(listEl.children).forEach(c => { if (c !== emptyEl) c.remove(); });
    if (names.length === 0) {
      emptyEl.style.display = '';
    } else {
      emptyEl.style.display = 'none';
      names.forEach(name => {
        const chip   = document.createElement('span');
        const shades = shadesForColor(colorForUser(name));
        chip.className          = 'voter-chip';
        chip.textContent        = name;
        chip.style.color        = shades.text;
        chip.style.background   = shades.bg;
        chip.style.border       = `1px solid ${shades.border}`;
        listEl.appendChild(chip);
      });
    }
  }

  renderInto(list1, empty1, names1);
  renderInto(list2, empty2, names2);
}

const TIMER_COLOR_STOPS = [
  { r: 1.00, c: '#008B8B' },
  { r: 0.50, c: '#FFD500' },
  { r: 0.25, c: '#FF8C00' },
  { r: 0.00, c: '#E8291C' },
];

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const c = v => Math.round(v).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function lerpColor(hexA, hexB, t) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function colorForRatio(ratio) {
  ratio = Math.max(0, Math.min(1, ratio));
  for (let i = 0; i < TIMER_COLOR_STOPS.length - 1; i++) {
    const hi = TIMER_COLOR_STOPS[i];
    const lo = TIMER_COLOR_STOPS[i + 1];
    if (ratio <= hi.r && ratio >= lo.r) {
      const t = (hi.r - ratio) / (hi.r - lo.r);
      return lerpColor(hi.c, lo.c, t);
    }
  }
  return TIMER_COLOR_STOPS[TIMER_COLOR_STOPS.length - 1].c;
}

function updateTimer(secs) {
  timerText.textContent = secs;
  const ratio = secs / timerTotal;
  timerArc.style.strokeDashoffset = CIRCUMFERENCE * (1 - ratio);

  timerArc.style.stroke = colorForRatio(ratio);
}

const PUSHER_WS_URL = 'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0-rc2&flash=false';

const CHAT_EVENT_NAMES = new Set([
  'App\\Events\\ChatMessageEvent',
  'App\\Events\\ChatMessageSentEvent'
]);

let ws          = null;
let wsPingTimer = null;
let chatroomId  = null;
let immediateReconnectCount       = 0;
let immediateReconnectWindowStart = 0;

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectChat();
  }, reconnectDelay);
  reconnectDelay = Math.min(reconnectDelay * 2, 30000);
}

function teardownSocket() {
  if (ws) {
    ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
    try { ws.close(); } catch (_) {}
    ws = null;
  }
  clearInterval(wsPingTimer);
  wsPingTimer = null;
}

function onDisconnected(message) {
  const wasConnected = isConnected;
  isConnected = false;
  setStatus('disconnected');
  startBtn.disabled = true;
  teardownSocket();

  if (pollActive && !timerPaused) {
    timerPaused = true;
    clearInterval(timerInterval);
    timerInterval = null;
    showToast(message || 'Disconnected — timer paused, reconnecting…', 'err');
  } else if (wasConnected) {
    showToast(message || 'Disconnected — reconnecting…', 'err');
  }

  scheduleReconnect();
}

async function resolveChatroomId(slug) {
  const resp = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    credentials: 'include'
  });
  if (!resp.ok) throw new Error(`channel lookup failed (${resp.status})`);
  const data = await resp.json();
  const id = data && data.chatroom && data.chatroom.id;
  if (!id) throw new Error('no chatroom id in channel response');
  return id;
}

function parseChatPayload(data) {
  if (!data) return null;

  if (data.sender) {
    const username = data.sender.username;
    const text     = data.content;
    const color    = (data.sender.identity && data.sender.identity.color) || null;
    if (!username || text == null) return null;
    return { username: username.toLowerCase(), text, color };
  }

  if (data.user) {
    const username = data.user.username;
    const text     = data.message && data.message.message;
    if (!username || text == null) return null;
    return { username: username.toLowerCase(), text, color: null };
  }

  return null;
}

async function connectChat() {
  if (isConnected || ws) return;

  if (!CHANNEL) {
    setStatus('disconnected');
    showToast('No Kick channel set — open the welcome page to set one', 'err');
    return;
  }

  setStatus('connecting');

  try {
    if (!chatroomId) chatroomId = await resolveChatroomId(CHANNEL);
  } catch (err) {
    console.warn('[SongBattle] failed to resolve chatroom id', err);
    showToast(`Could not look up kick.com/${CHANNEL} — retrying…`, 'err');
    scheduleReconnect();
    return;
  }

  try {
    ws = new WebSocket(PUSHER_WS_URL);
  } catch (err) {
    console.warn('[SongBattle] failed to open websocket', err);
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
  };

  ws.onmessage = (evt) => {
    let frame;
    try { frame = JSON.parse(evt.data); } catch (_) { return; }

    if (frame.event === 'pusher:connection_established') {
      ws.send(JSON.stringify({
        event: 'pusher:subscribe',
        data: { auth: '', channel: `chatrooms.${chatroomId}.v2` }
      }));

      let activityTimeoutMs = 120000;
      try {
        const info = JSON.parse(frame.data);
        if (info && info.activity_timeout) activityTimeoutMs = info.activity_timeout * 1000;
      } catch (_) {}
      clearInterval(wsPingTimer);
      wsPingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'pusher:ping', data: {} }));
        }
      }, Math.max(15000, activityTimeoutMs / 2));
      return;
    }

    if (frame.event === 'pusher_internal:subscription_succeeded') {
      isConnected    = true;
      reconnectDelay = 3000;
      setStatus('connected');
      startBtn.disabled = false;
      showToast('Connected to kick.com chat', 'ok');

      if (timerPaused && pollActive) {
        timerPaused = false;
        timerInterval = setInterval(() => {
          timerLeft--;
          updateTimer(timerLeft);
          if (timerLeft <= 0) stopPoll(false);
        }, 1000);
        showToast('Timer resumed', 'ok');
      }
      return;
    }

    if (frame.event === 'pusher:ping') {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
      }
      return;
    }

    if (frame.event === 'pusher:error') {
      console.warn('[SongBattle] pusher error frame', frame);
      const code = frame.data && frame.data.code;

      if (typeof code === 'number' && code >= 4200 && code < 4300) {
        const now = Date.now();
        if (now - immediateReconnectWindowStart > 10000) {
          immediateReconnectWindowStart = now;
          immediateReconnectCount = 0;
        }
        immediateReconnectCount++;

        teardownSocket();
        isConnected = false;

        if (immediateReconnectCount > 5) {
          console.warn('[SongBattle] too many immediate-reconnect.');
          setStatus('disconnected');
          scheduleReconnect();
          return;
        }

        setStatus('connecting');
        connectChat();
        return;
      }

      if (typeof code === 'number' && code >= 4100 && code < 4200) {
        onDisconnected('kick.com chat asked us to reconnect — retrying…');
        return;
      }

      return;
    }

    if (CHAT_EVENT_NAMES.has(frame.event)) {
      let data;
      try { data = JSON.parse(frame.data); } catch (_) { return; }
      const parsed = parseChatPayload(data);
      if (!parsed) return;
      handleChatMessage(parsed.username, parsed.text, parsed.color);
    }
  };

  ws.onerror = (err) => {
    console.warn('[SongBattle] websocket error', err);
  };

  ws.onclose = () => {
    ws = null;
    onDisconnected('kick.com chat connection closed — reconnecting…');
  };
}

function handleChatMessage(username, text, color) {
  if (!pollActive || !text) return;

  const cleanText = text.replace(INVISIBLE_CHARS_RE, '').normalize('NFKC').trim();

  let voteType = 0;
  if (/^[!]*1[!]*$/.test(cleanText)) voteType = 1;
  else if (/^[!]*2[!]*$/.test(cleanText)) voteType = 2;
  if (!voteType) return;

  if (color) userColors[username] = color;

  const prev = userVotes[username];
  if (prev === voteType) return;
  if (prev) votes[prev - 1]--;

  votes[voteType - 1]++;
  userVotes[username] = voteType;
  updateProgress();
  updateVoterLists();
}

function startPoll() {
  votes = [0, 0]; userVotes = {}; userColors = {};
  updateProgress();
  updateVoterLists();
  pollActive   = true;
  timerPaused  = false;
  timerTotal   = parseInt(durationSlider.value, 10);
  timerLeft    = timerTotal;
  updateTimer(timerLeft);
  startBtn.style.display  = 'none';
  stopBtn.style.display   = '';
  durationSlider.disabled = true;
  $('winnerBanner').classList.remove('show');

  timerInterval = setInterval(() => {
    timerLeft--;
    updateTimer(timerLeft);
    if (timerLeft <= 0) stopPoll(false);
  }, 1000);

  showToast('Poll started! Chat types 1 or 2 to vote', 'ok');
}

function stopPoll(silent) {
  clearInterval(timerInterval);
  timerInterval = null;
  pollActive    = false;
  timerPaused   = false;
  timerLeft     = 0;
  timerText.textContent           = '0';
  timerArc.style.strokeDashoffset = CIRCUMFERENCE;
  startBtn.style.display          = '';
  stopBtn.style.display           = 'none';
  durationSlider.disabled         = false;
  if (!silent) showWinner();
}

function showWinner() {
  const total = votes[0] + votes[1];
  if (total === 0) { showToast('No votes received', 'err'); return; }

  if (votes[0] === votes[1]) {
    openTieModal();
    return;
  }

  const wi  = votes[0] > votes[1] ? 0 : 1;
  const pct = Math.round(votes[wi] / total * 100);
  $('winnerName').textContent  = videoLabels[wi];
  $('winnerVotes').textContent = `${votes[wi]} votes · ${pct}%`;
  launchConfetti(wi === 0 ? '#FF6B8B' : '#00E5A3');
  $('winnerBanner').classList.add('show');
}

function openTieModal() {
  modalBox.classList.remove('spin-mode');
  tieAsk.style.display    = '';
  tieSpin.style.display   = 'none';
  tieResult.style.display = 'none';
  tieModal.classList.add('show');
}

function closeTieModal() {
  clearTimeout(spinLandTimer);
  tieModal.classList.remove('show');
}

let spinLandTimer = null;

function runRandomizer() {
  tieAsk.style.display  = 'none';
  tieSpin.style.display = '';
  modalBox.classList.add('spin-mode');

  spinZoneLeft.textContent  = videoLabels[0];
  spinZoneRight.textContent = videoLabels[1];
  spinZoneLeft.className    = 'spin-zone side1';
  spinZoneRight.className   = 'spin-zone side2';
  spinArrow.className       = 'spin-arrow';

  spinArrow.style.transition = 'none';
  spinArrow.style.transform  = 'rotate(0deg)';
  void spinArrow.offsetWidth;

  const winner    = Math.random() < 0.5 ? 0 : 1;
  const fullSpins = 5 + Math.floor(Math.random() * 3);
  const target    = fullSpins * 360 + (winner === 1 ? 0 : 180);
  const duration  = 2400;

  requestAnimationFrame(() => {
    spinArrow.style.transition = `transform ${duration}ms cubic-bezier(0.12, 0.86, 0.22, 1)`;
    spinArrow.classList.add('spinning');
    spinArrow.style.transform = `rotate(${target}deg)`;
  });

  clearTimeout(spinLandTimer);
  spinLandTimer = setTimeout(() => {
    spinArrow.classList.add(winner === 0 ? 'win-side1' : 'win-side2');
    (winner === 0 ? spinZoneLeft : spinZoneRight).classList.add('active');
    setTimeout(() => finishRandomizer(winner), 500);
  }, duration);
}

function finishRandomizer(winner) {
  modalBox.classList.remove('spin-mode');
  tieSpin.style.display   = 'none';
  tieResult.style.display = '';
  tieResultName.textContent = videoLabels[winner];
  launchConfetti(winner === 0 ? '#FF6B8B' : '#00E5A3');

  $('winnerName').textContent  = videoLabels[winner] + ' — RANDOM PICK';
  $('winnerVotes').textContent = `${votes[winner]} votes · tie broken by randomizer`;
  $('winnerBanner').classList.add('show');
}

function launchConfetti(color) {
  const canvas = $('confetti-canvas');
  const ctx    = canvas.getContext('2d');
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;

  const pieces = Array.from({ length: 90 }, () => ({
    x: Math.random() * canvas.width, y: -20,
    vx: (Math.random() - 0.5) * 4,
    vy: Math.random() * 3 + 2,
    r: Math.random() * 6 + 3,
    c: Math.random() > 0.5 ? color : '#ffd700',
    rot: Math.random() * 360
  }));

  let frame = 0;
  (function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.rot += 3;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot * Math.PI / 180);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      ctx.restore();
    });
    if (++frame < 160) requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  })();
}

async function fetchYouTubeTitle(videoId) {
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    return data.title || null;
  } catch (_) {
    return null;
  }
}

function extractYtId(src) {
  const m = src.match(/(?:embed\/|v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function toTitleCase(str) {
  if (!str) return str;

  const minor = new Set(['a','an','the','and','but','or','for','nor','on','at','to','by','in','of','up','as','is']);
  return str.toLowerCase().split(' ').map((word, i) => {
    const clean = word.replace(/[^a-z]/gi, '');
    if (i > 0 && minor.has(clean)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

async function buildVideoEmbed(info, wrapId, placeholderId, labelIndex) {
  const wrap        = $(wrapId);
  const placeholder = $(placeholderId);

  const submitterRow    = $(labelIndex === 0 ? 'submitterRow1'    : 'submitterRow2');
  const submitterAvatar = $(labelIndex === 0 ? 'submitterAvatar1' : 'submitterAvatar2');
  const submitterName   = $(labelIndex === 0 ? 'submitterName1'   : 'submitterName2');

  function setSubmitter(name, avatarUrl) {
    if (!submitterRow) return;
    if (!name) {
      submitterRow.style.display = 'none';
      return;
    }
    submitterName.textContent = name;
    if (avatarUrl) {
      submitterAvatar.src = avatarUrl;
      submitterAvatar.style.display = '';
    } else {
      submitterAvatar.style.display = 'none';
    }
    submitterRow.style.display = 'flex';
  }

  if (!info) return;

  if (info.type === 'nocontest') {
    currentSrc[labelIndex] = null;
    wrap.querySelectorAll('iframe, img, .video-thumb-overlay').forEach(el => el.remove());
    wrap.classList.remove('spotify-sized');
    wrap.onclick       = null;
    wrap.style.cursor  = 'default';
    placeholder.style.display = 'none';
    setVideoLabel(labelIndex, 'No Contest');
    setSubmitter(null);
    return;
  }

  if (!info.src) return;

  setSubmitter(info.submittedBy, info.submitterAvatar);

  if (currentSrc[labelIndex] === info.src) return;
  currentSrc[labelIndex] = info.src;

  wrap.querySelectorAll('iframe, img, .video-thumb-overlay').forEach(el => el.remove());
  wrap.classList.remove('spotify-sized');
  placeholder.style.display = 'none';

  let title = null;
  if (info.type === 'youtube') {
    const vid = info.ytId || extractYtId(info.src);
    if (vid) {
      setVideoLabel(labelIndex, '…');
      title = await fetchYouTubeTitle(vid);
    }

    if (!title) title = info.title || null;
  } else {
    title = info.title || null;
  }
  setVideoLabel(labelIndex, toTitleCase(title));

  if (info.type === 'youtube') {
    const vid = info.ytId || extractYtId(info.src);
    if (!vid) { placeholder.style.display = ''; return; }

    const thumb = document.createElement('img');
    thumb.className = 'video-thumb';
    thumb.src       = `https://img.youtube.com/vi/${vid}/maxresdefault.jpg`;
    thumb.onerror   = () => { thumb.src = `https://img.youtube.com/vi/${vid}/hqdefault.jpg`; };
    thumb.alt       = title || 'YouTube video';

    const overlay = document.createElement('div');
    overlay.className = 'video-thumb-overlay';
    overlay.innerHTML = `
      <div class="video-play-btn">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="rgba(30,30,30,0.7)">
          <polygon points="5,3 19,12 5,21"/>
        </svg>
      </div>
      <span class="video-open-label"></span>`;

    const watchUrl = info.startSeconds
      ? `https://www.youtube.com/watch?v=${vid}&t=${info.startSeconds}s`
      : `https://www.youtube.com/watch?v=${vid}`;
    wrap.style.cursor = 'pointer';
    wrap.onclick = () => chrome.tabs.create({ url: watchUrl });

    wrap.appendChild(thumb);
    wrap.appendChild(overlay);

  } else if (info.type === 'spotify') {

    const src = info.src
      .replace('open.spotify.com/track/', 'open.spotify.com/embed/track/')
      .replace('open.spotify.com/album/', 'open.spotify.com/embed/album/')
      .replace('open.spotify.com/playlist/', 'open.spotify.com/embed/playlist/');

    wrap.classList.add('spotify-sized');

    const iframe = document.createElement('iframe');
    iframe.setAttribute('allow', 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture');
    iframe.src = src;
    wrap.appendChild(iframe);

  } else if (info.type === 'soundcloud') {

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;border:none;';
    iframe.setAttribute('allow', 'autoplay');
    iframe.src = info.src;
    wrap.appendChild(iframe);

  } else {
    placeholder.style.display = '';
  }
}

let scanInFlight = false;

async function scanSongBattleTab() {
  if (scanInFlight) return;
  scanInFlight = true;
  setScanBadge('scanning', '◌ SCANNING…');

  try {
    const tabs = await chrome.tabs.query({ url: ['https://songbattle.io/*', 'https://*.songbattle.io/*'] });

    if (tabs.length === 0) {
      songBattleTabId    = null;
      chooseBtn1.disabled = true;
      chooseBtn2.disabled = true;
      undoBtn.disabled    = true;
      hideFinalWinnerScreen();
      setScanBadge('idle', '◌ WAITING FOR SONGBATTLE.IO');
      return;
    }

    const tab = tabs[0];
    songBattleTabId = tab.id;

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch (_) {

    }

    const result = await new Promise((resolve) => {
      chrome.tabs.sendMessage(tab.id, { type: 'GET_BATTLE_VIDEOS' }, (resp) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(resp);
      });
    });

    if (!result) {
      chooseBtn1.disabled = true;
      chooseBtn2.disabled = true;
      undoBtn.disabled    = true;
      setScanBadge('idle', '◌ NO VIDEOS DETECTED');
      return;
    }

    updateRoundInfo(result.roundInfo);
    undoBtn.disabled = !result.undoEnabled;

    if (result.isFinalWinner) {
      chooseBtn1.disabled = true;
      chooseBtn2.disabled = true;
      try {
        await showFinalWinnerScreen(result.winner);
      } catch (err) {
        console.warn('[SongBattle] showFinalWinnerScreen threw', err);
        finalWinnerModal.classList.add('show');
        finalWinnerName.textContent = (result.winner && result.winner.title) || 'Unknown Song';
      }
      setScanBadge('found', '🏆 BATTLE WINNER');
      return;
    }

    hideFinalWinnerScreen();

    if (!result.left && !result.right) {
      chooseBtn1.disabled = true;
      chooseBtn2.disabled = true;
      if (lastBattleKey) {
        clearedBattleKey = lastBattleKey;
        resetForNewRound();
        lastBattleKey = null;
      }
      setScanBadge('idle', '◌ NO VIDEOS DETECTED');
      return;
    }

    const embeds = [];
    const battleKey = keyForBattle(result);

    if (battleKey && battleKey === clearedBattleKey) {
      chooseBtn1.disabled = true;
      chooseBtn2.disabled = true;
      setScanBadge('scanning', '◌ WAITING FOR NEXT BATTLE…');
      return;
    }

    if (battleKey && lastBattleKey !== null && battleKey !== lastBattleKey) {
      resetForNewRound();
    }
    if (battleKey) {
      lastBattleKey    = battleKey;
      clearedBattleKey = null;
    }

    if (result.left)  embeds.push(buildVideoEmbed(result.left,  'videoWrap1', 'placeholder1', 0));
    if (result.right) embeds.push(buildVideoEmbed(result.right, 'videoWrap2', 'placeholder2', 1));
    await Promise.all(embeds);

    chooseBtn1.disabled = !currentSrc[0];
    chooseBtn2.disabled = !currentSrc[1];

    setScanBadge('found', '● VIDEOS LOADED');

  } catch (_) {
    setScanBadge('idle', '◌ WAITING FOR SONGBATTLE.IO');
  } finally {
    scanInFlight = false;
  }
}

function clearVideoCard(labelIndex, wrapId, placeholderId) {
  const wrap        = $(wrapId);
  const placeholder = $(placeholderId);
  wrap.querySelectorAll('iframe, img, .video-thumb-overlay').forEach(el => el.remove());
  wrap.onclick      = null;
  wrap.style.cursor = 'default';
  placeholder.style.display = '';
  currentSrc[labelIndex] = null;
  setVideoLabel(labelIndex, null);

  const submitterRow = $(labelIndex === 0 ? 'submitterRow1' : 'submitterRow2');
  if (submitterRow) submitterRow.style.display = 'none';
}

function updateRoundInfo(info) {
  if (!info || (!info.round && !info.battle)) {
    battleInfoRow.style.display = 'none';
    return;
  }
  battleInfoRow.style.display = '';
  roundInfoRound.textContent  = info.round  || '';
  roundInfoBattle.textContent = info.battle || '';
}

async function showFinalWinnerScreen(info) {
  const key = info ? (info.src || info.title || 'unknown') : 'unknown';
  if (key !== lastWinnerKey) {
    lastWinnerKey     = key;
    winnerDismissed   = false;
    finalWinnerShown  = false;
  }

  if (winnerDismissed) return;

  finalWinnerModal.classList.add('show');

  if (finalWinnerShown) return;
  finalWinnerShown = true;

  let title = info && info.title ? info.title : null;
  if (info && info.type === 'youtube') {
    const vid = info.ytId || extractYtId(info.src);
    if (vid) {
      const fetched = await fetchYouTubeTitle(vid);
      if (fetched) title = fetched;
    }
  }
  finalWinnerName.textContent = title ? toTitleCase(title) : 'Unknown Song';
  launchConfetti('#ffd700');
}

function hideFinalWinnerScreen() {
  finalWinnerShown = false;
  finalWinnerModal.classList.remove('show');
}

function dismissFinalWinnerScreen() {
  winnerDismissed = true;
  hideFinalWinnerScreen();
}

finalWinnerOkBtn.addEventListener('click', dismissFinalWinnerScreen);

function resetForNewRound() {
  clearInterval(timerInterval);
  timerInterval = null;
  pollActive    = false;
  timerPaused   = false;

  timerTotal = parseInt(durationSlider.value, 10);
  timerLeft  = timerTotal;
  updateTimer(timerLeft);

  startBtn.style.display  = '';
  stopBtn.style.display   = 'none';
  durationSlider.disabled = false;

  $('winnerBanner').classList.remove('show');

  votes      = [0, 0];
  userVotes  = {};
  userColors = {};
  updateProgress();
  updateVoterLists();

  clearVideoCard(0, 'videoWrap1', 'placeholder1');
  clearVideoCard(1, 'videoWrap2', 'placeholder2');
  chooseBtn1.disabled = true;
  chooseBtn2.disabled = true;
}

async function chooseSong(side) {
  const btn = side === 'left' ? chooseBtn1 : chooseBtn2;

  if (!songBattleTabId) {
    showToast('No songbattle.io tab found', 'err');
    return;
  }

  btn.disabled = true;
  try {
    const resp = await new Promise((resolve) => {
      chrome.tabs.sendMessage(songBattleTabId, { type: 'CHOOSE_SONG', side }, (r) => {
        if (chrome.runtime.lastError) resolve({ ok: false, reason: chrome.runtime.lastError.message });
        else resolve(r);
      });
    });

    if (resp && resp.ok) {
      showToast(`Chose "${videoLabels[side === 'left' ? 0 : 1]}" on songbattle.io`, 'ok');
      if (lastBattleKey) clearedBattleKey = lastBattleKey;
      lastBattleKey = null;
      resetForNewRound();
    } else {
      showToast('Could not find the Choose Song button on songbattle.io', 'err');
    }
  } finally {
    btn.disabled = !currentSrc[side === 'left' ? 0 : 1];
  }
}

chooseBtn1.addEventListener('click', () => chooseSong('left'));
chooseBtn2.addEventListener('click', () => chooseSong('right'));

async function clickUndo() {
  if (!songBattleTabId) {
    showToast('No songbattle.io tab found', 'err');
    return;
  }

  undoBtn.disabled = true;
  try {
    const resp = await new Promise((resolve) => {
      chrome.tabs.sendMessage(songBattleTabId, { type: 'CLICK_UNDO' }, (r) => {
        if (chrome.runtime.lastError) resolve({ ok: false, reason: chrome.runtime.lastError.message });
        else resolve(r);
      });
    });

    if (resp && resp.ok) {
      showToast('Undid last choice on songbattle.io', 'ok');
      lastBattleKey = null;
      resetForNewRound();
    } else {
      showToast('Could not undo on songbattle.io', 'err');
    }
  } finally {
  }
}

undoBtn.addEventListener('click', clickUndo);

$('welcomeBtn').addEventListener('click', () => {
  window.location.href = 'notes.html';
});

startBtn.addEventListener('click', startPoll);
stopBtn.addEventListener('click',  () => stopPoll(false));

durationSlider.addEventListener('input', () => {
  durationVal.textContent = durationSlider.value + 's';

  if (!pollActive) {
    timerTotal = parseInt(durationSlider.value, 10);
    timerLeft  = timerTotal;
    updateTimer(timerLeft);
  }
});

$('tieYesBtn').addEventListener('click', runRandomizer);
$('tieNoBtn').addEventListener('click', closeTieModal);
$('tieCloseBtn').addEventListener('click', closeTieModal);

tieModal.addEventListener('click', (e) => {
  if (e.target === tieModal && tieSpin.style.display === 'none') closeTieModal();
});

updateProgress();
updateTimer(60);
timerArc.style.strokeDasharray  = CIRCUMFERENCE;
timerArc.style.strokeDashoffset = 0;

async function initApp() {
  const { kickChannel } = await chrome.storage.local.get('kickChannel');
  CHANNEL = (kickChannel || '').trim();
  connectChat();
}
initApp();

const SCAN_FAST_MS = 1000;
const SCAN_SLOW_MS = 2000;
let scanTimer = null;

async function scanLoop() {
  await scanSongBattleTab();
  const bothLoaded = !!currentSrc[0] && !!currentSrc[1];
  clearTimeout(scanTimer);
  scanTimer = setTimeout(scanLoop, bothLoaded ? SCAN_SLOW_MS : SCAN_FAST_MS);
}
scanLoop();
