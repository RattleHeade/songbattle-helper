(function () {

  if (window.__songContentInstalled) return;
  window.__songContentInstalled = true;

  function extractYtId(src) {
    const m = src.match(/(?:embed\/|v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function extractStartSeconds(src) {
    try {
      const u = new URL(src);
      const raw = u.searchParams.get('start') || u.searchParams.get('t');
      if (!raw) return null;
      const n = parseInt(raw, 10);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch (_) {
      return null;
    }
  }

  function detectWinnerScreen() {
    const container = document.querySelector('.contestantcontrols-container');
    if (!container) {
      return null;
    }

    const h1 = container.querySelector('h1');
    if (!h1 || !/winner/i.test(h1.textContent)) {
      return null;
    }

    const iframe = container.querySelector('.player-frame-container iframe');
    if (!iframe || !iframe.src) {
      console.warn(
        '[SongBattle] found the Winner heading but no iframe matched '
      );
      return null;
    }

    const playerContainer = iframe.closest('[songbattle-title]');
    const attrTitle = playerContainer ? playerContainer.getAttribute('songbattle-title') : null;

    let submittedBy = null;
    const nameEls = container.querySelectorAll('.player-name-container .player-name');
    for (const el of nameEls) {
      const m = el.textContent.trim().match(/^submitted by\s+(.+)$/i);
      if (m) { submittedBy = m[1].trim(); break; }
    }

    const src = iframe.src;
    const isYoutube = src.includes('youtube.com') || src.includes('youtu.be') || src.includes('youtube-nocookie.com');

    const info = {
      type: isYoutube ? 'youtube' : 'other',
      src,
      ytId: isYoutube ? extractYtId(src) : null,
      title: attrTitle || getTitleNearIframe(iframe) || null,
      submittedBy
    };
    return info;
  }

  function getSongbattleTitle(iframe) {
    const el = iframe.closest('[songbattle-title]');
    return el ? el.getAttribute('songbattle-title').trim() || null : null;
  }

  function getTitleNearIframe(iframe) {
    let el = iframe.parentElement;
    for (let i = 0; i < 3; i++) {
      if (!el) break;

      const candidates = el.querySelectorAll(
        '[class*="title"], [class*="track"], [class*="song"], [class*="name"]'
      );
      for (const candidate of candidates) {
        const text = candidate.textContent.trim();
        if (text.length > 2 && text !== text.toUpperCase() && !/^submitted by/i.test(text)) {
          return text;
        }
      }
      el = el.parentElement;
    }
    return null;
  }

  function getAllSubmitters() {
    const out = [];
    const nameEls = document.querySelectorAll('.player-name-container .player-name');
    nameEls.forEach(nameEl => {
      const container = nameEl.closest('.player-name-container');
      if (!isVisible(nameEl) || (container && !isVisible(container))) return;

      const m = nameEl.textContent.trim().match(/^submitted by\s+(.+)$/i);
      if (!m) return;
      const imgEl = container ? container.querySelector('.player-name-image-container img, .userimage-image') : null;
      out.push({ name: m[1].trim(), avatar: imgEl ? imgEl.src : null });
    });
    return out;
  }

  function makeInfo(type, iframe) {
    const src   = iframe.src;
    const title = getSongbattleTitle(iframe) || getTitleNearIframe(iframe);
    const info  = { type, src, title: title || null };

    if (type === 'youtube') {
      const vid = extractYtId(src);
      info.ytId = vid || null;
      info.startSeconds = extractStartSeconds(src);
    }
    return info;
  }

  function detectFrames() {
    const iframes = Array.from(document.querySelectorAll('iframe'));

    const ytFrames = iframes.filter(f =>
      f.src && (f.src.includes('youtube.com') || f.src.includes('youtu.be') || f.src.includes('youtube-nocookie.com'))
    );
    if (ytFrames.length >= 2) {
      return { left: ytFrames[0], leftType: 'youtube', right: ytFrames[1], rightType: 'youtube', isFinalWinner: false };
    }

    const spotifyFrames = iframes.filter(f => f.src && f.src.includes('open.spotify.com'));
    if (spotifyFrames.length >= 2) {
      return { left: spotifyFrames[0], leftType: 'spotify', right: spotifyFrames[1], rightType: 'spotify', isFinalWinner: false };
    }
    if (spotifyFrames.length === 1 && ytFrames.length >= 1) {
      const yt = ytFrames[0];
      const sp = spotifyFrames[0];
      const pos = yt.compareDocumentPosition(sp);
      const ytComesFirst = !!(pos & Node.DOCUMENT_POSITION_FOLLOWING);
      return ytComesFirst
          ? { left: yt, leftType: 'youtube', right: sp, rightType: 'spotify', isFinalWinner: false }
          : { left: sp, leftType: 'spotify', right: yt, rightType: 'youtube', isFinalWinner: false };
    }

    const scFrames = iframes.filter(f => f.src && f.src.includes('soundcloud.com'));
    if (scFrames.length >= 2) {
      return { left: scFrames[0], leftType: 'soundcloud', right: scFrames[1], rightType: 'soundcloud', isFinalWinner: false };
    }

    const singleFrame = ytFrames[0] || spotifyFrames[0] || scFrames[0];
    const singleType  = ytFrames[0] ? 'youtube' : (spotifyFrames[0] ? 'spotify' : (scFrames[0] ? 'soundcloud' : null));

    if (!singleFrame) {
      return { left: null, leftType: null, right: null, rightType: null, isFinalWinner: false };
    }

    const noContestEl = document.querySelector('.nocontest-container');
    if (noContestEl) {
      const pos = singleFrame.compareDocumentPosition(noContestEl);
      const frameComesFirst = !!(pos & Node.DOCUMENT_POSITION_FOLLOWING);
      return frameComesFirst
        ? { left: singleFrame, leftType: singleType, right: null, rightType: 'nocontest', isFinalWinner: false }
        : { left: null, leftType: 'nocontest', right: singleFrame, rightType: singleType, isFinalWinner: false };
    }

    return { left: null, leftType: null, right: null, rightType: null, isFinalWinner: false };
  }

  function getRoundInfo() {
    const el = document.querySelector('.gamehostplay-roundlabel');
    if (!el) return null;
    const lines = Array.from(el.querySelectorAll('h4'))
      .map(h => h.textContent.trim())
      .filter(Boolean);
    if (lines.length === 0) return null;
    return { round: lines[0] || null, battle: lines[1] || null };
  }

  function findChooseButton(iframe) {
    if (!iframe) return null;
    const container = iframe.closest('.contestantcontrols-container') || iframe.parentElement;
    if (!container) return null;
    const buttons = Array.from(container.querySelectorAll('button')).filter(b => {
      const text = (b.textContent || '').trim().toLowerCase();
      const cls  = b.className || '';
      return text.includes('choose song') || cls.includes('contestantcontrols-button');
    });
    return buttons.find(isVisible) || buttons[0] || null;
  }

  function isVisible(el) {
    if (!el) return false;
    return el.getClientRects().length > 0;
  }

  function findUndoButton() {
    const svgs = Array.from(document.querySelectorAll('svg.fa-backward-step'));
    const candidates = svgs.map(svg => svg.closest('button')).filter(Boolean);

    const visible = candidates.find(isVisible);
    return visible || candidates[0] || null;
  }

  function isButtonDisabled(btn) {
    return !!(
      btn.disabled ||
      btn.hasAttribute('disabled') ||
      btn.classList.contains('Mui-disabled') ||
      btn.getAttribute('aria-disabled') === 'true'
    );
  }

  function getUndoEnabled() {
    const btn = findUndoButton();
    return !!btn && !isButtonDisabled(btn);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'GET_BATTLE_VIDEOS') {
      const winner = detectWinnerScreen();
      if (winner) {
        sendResponse({ left: null, right: null, roundInfo: getRoundInfo(), isFinalWinner: true, winner, undoEnabled: getUndoEnabled() });
        return;
      }

      const frames = detectFrames();
      const result = { left: null, right: null, roundInfo: getRoundInfo(), isFinalWinner: false, winner: null, undoEnabled: getUndoEnabled() };

      if (frames.leftType === 'nocontest') result.left = { type: 'nocontest' };
      else if (frames.left)                result.left = makeInfo(frames.leftType, frames.left);

      if (frames.rightType === 'nocontest') result.right = { type: 'nocontest' };
      else if (frames.right)                result.right = makeInfo(frames.rightType, frames.right);

      const submitters = getAllSubmitters();
      const sidesWithVideo = [];
      if (result.left  && result.left.type  !== 'nocontest') sidesWithVideo.push('left');
      if (result.right && result.right.type !== 'nocontest') sidesWithVideo.push('right');
      sidesWithVideo.forEach((side, idx) => {
        const s = submitters[idx];
        if (!s) return;
        result[side].submittedBy     = s.name;
        result[side].submitterAvatar = s.avatar;
      });

      sendResponse(result);
      return;
    }

    if (msg.type === 'CLICK_UNDO') {
      const btn = findUndoButton();
      if (!btn) {
        sendResponse({ ok: false, reason: 'undo button not found' });
        return;
      }
      if (isButtonDisabled(btn)) {
        sendResponse({ ok: false, reason: 'undo button disabled' });
        return;
      }
      btn.click();
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'CHOOSE_SONG') {
      const frames = detectFrames();
      const iframe = msg.side === 'left' ? frames.left : frames.right;
      if (!iframe) {
        sendResponse({ ok: false, reason: 'video not detected for that side' });
        return;
      }
      const btn = findChooseButton(iframe);
      if (!btn) {
        sendResponse({ ok: false, reason: 'choose song button not found' });
        return;
      }
      btn.click();
      sendResponse({ ok: true });
      return;
    }
  });
})();
