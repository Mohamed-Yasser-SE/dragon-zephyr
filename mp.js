/* Last Dragon — Multiplayer Module (PeerJS / WebRTC)
 * © 2026 Mohamed Yasser Ali
 *
 * Organized in 3 clear stages:
 *   Stage 1: PeerJS connection, Lobby (create/join, duration, name, device, dragon photo), state sync & dragon cloning
 *   Stage 2: Combat sync (projectiles, HP = 4 hits / 25% each), enemy arrow markers, 10s respawn, side scoreboard
 *   Stage 3: Smaller arena (radius 320 + boundary wall + minimap dots), authoritative timer, final podium rankings
 */
(() => {
  'use strict';

  /* Relay (TURN) for networks that block direct links, such as mobile data. These two values are
   * public by design (every player's browser needs them); they only spend the free Metered quota. */
  const TURN = { username: 'e0a7652557cce0df26a1f449', credential: 'auWBeFvV6/fPokoe' };
  const ICE = window.__ice = {
    iceServers: [
      { urls: ['stun:stun.relay.metered.ca:80', 'stun:stun.l.google.com:19302'] },
      ...['turn:global.relay.metered.ca:80', 'turn:global.relay.metered.ca:80?transport=tcp',
        'turn:global.relay.metered.ca:443', 'turns:global.relay.metered.ca:443?transport=tcp'].map(urls => ({ urls, ...TURN })),
    ],
    sdpSemantics: 'unified-plan',
  };

  // ===== Constants =====
  const ARENA_R = 320;          // Much smaller than open world (5200x5200 => ~1/66th area)
  const ARENA_MAX_Y = 260;      // Comfort ceiling inside arena
  const MAX_HP = 4;             // 4 hits to KO => each hit takes 1/4 (25%) HP
  const RESPAWN_SEC = 10;       // 10-second respawn countdown
  const HIT_RADIUS = 9.5;       // Forgiving aerial hit sphere around dragon center
  const SYNC_INTERVAL = 0.065;  // ~15 Hz state updates
  const PEER_PREFIX = 'dz-room-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const DURATIONS = [3, 7, 10, 15, 25];
  const TIMES = ["شروق", "نهار", "غروب", "ليل"];
  const SPEEDS = [0.5, 1, 1.5, 2];

  // ===== State =====
  const MP = {
    mode: 'ffa',          // which game is being played (see modes.js)
    active: false,        // Inside a room (lobby or playing)
    playing: false,       // Match actively running
    ended: false,         // Match finished (showing podium)
    lockDragon: false,    // Blocks switching dragon via UI or keys 1-5
    _allowPick: false,    // Internal bypass when initializing chosen room dragon
    isHost: false,
    roomCode: '',
    durationMin: 10,
    timeLeft: 600,
    timeIdx: 1,
    gameSpeed: 1,
    peer: null,
    myId: '',
    myName: localStorage.getItem('dz_name') || '',
    myMob: false,
    myDragon: 0,
    myHp: MAX_HP,
    dead: false,
    respawnLeft: 0,
    respawnEnd: 0,
    respawnReqAcc: 0,
    hbTimer: null,
    invuln: 0,
    hitFlash: 0,
    hostConn: null,       // Guest -> Host DataConnection
    conns: new Map(),     // Host: peerId -> DataConnection
    banned: new Set(),    // Host: accounts kicked from this room
    players: new Map(),   // All players: id -> {id, name, dragon, hp, score, dead, resp, host, x,y,z,yaw,pitch,roll,mode,speed,flap,lastSeen}
    remotes: new Map(),   // Remote 3D visuals: id -> {root, mixer, act, w, winged, curPos, targetPos, curQuat, targetQuat, targetMode, targetSpeed, targetFlap, dragonIdx, marker}
    remoteProjs: [],      // Tracked enemy projectiles for hit detection & visual cleanup
    arenaMesh: null,
    syncAcc: 0,
    hostTickAcc: 0,
    shotCache: new Map(), // dragonIdx -> dataURL
    ui: {},
    peerPromise: null,
    pendingTimers: [],
  };

  window.__mp = MP;

  // ===== Styles =====
  const css = document.createElement('style');
  css.textContent = `
    #mp-modal{position:fixed;inset:0;z-index:1100;overflow:auto;background:linear-gradient(#0b1428ee,#1b3158f5);color:#fff;direction:rtl;text-align:center;padding:20px 14px;font-family:system-ui,sans-serif;display:none}
    #mp-modal>div{max-width:740px;margin:auto}
    #mp-modal h2{margin:8px 0 12px;color:#ffd590;font-size:clamp(22px,5vw,32px)}
    #mp-modal p{margin:8px 0;opacity:.92}
    #mp-modal button{font:inherit;color:#fff;background:#31538c;border:2px solid #ffffff33;border-radius:12px;padding:10px 18px;margin:5px;cursor:pointer}
    #mp-modal button.on{border-color:#ffc24a;background:#4869a6}
    #mp-modal button.primary{background:#c4621d;border-color:#ffd590;font-weight:700;padding:12px 26px}
    #mp-modal button:disabled{opacity:.45;cursor:not-allowed}
    #mp-modal input{font:inherit;color:#fff;background:#07101ecc;border:2px solid #ffffff44;border-radius:12px;padding:10px 14px;width:min(280px,90%);text-align:center;margin:6px auto;display:block;outline:none}
    #mp-modal input:focus{border-color:#ffc24a}
    #mp-modal .dg{display:inline-flex;flex-direction:column;align-items:center;vertical-align:top;width:170px;padding:8px}
    #mp-modal .dg img{display:block;width:146px;height:96px;border-radius:8px;margin-bottom:6px;object-fit:cover;background:#1a2b4a}
    #mp-code-box{display:inline-flex;align-items:center;gap:10px;background:#07101ecc;border:2px dashed #ffc24a;border-radius:14px;padding:10px 18px;margin:10px auto;font-size:clamp(22px,5vw,30px);letter-spacing:4px;font-weight:800;color:#ffe29a;direction:ltr}
    #mp-lobby-list{max-width:460px;margin:12px auto;background:#07101e99;border:1px solid #ffffff22;border-radius:14px;padding:10px 14px;text-align:right}
    .mp-lrow{display:flex;align-items:center;justify-content:space-between;padding:6px 4px;border-bottom:1px solid #ffffff16;font-size:15px}
    .mp-lrow:last-child{border-bottom:none}
    .mp-err{color:#ff8a80;font-size:14px;min-height:20px;margin:6px 0}
    .mp-hint{font-size:12px;opacity:.72}
    .mp-lock-tag{display:inline-block;background:#c4621d44;border:1px solid #ffc24a88;color:#ffd590;font-size:12px;border-radius:20px;padding:3px 10px;margin-top:4px}

    /* In-game HUD additions */
    #mp-hp-wrap{display:none;margin-top:4px}
    #mp-hp-wrap .bar{height:9px;margin:3px 0 6px}
    #mp-hp-bar{background:linear-gradient(90deg,#ef4444,#22c55e)}
    #mp-hp-text{font-size:11px;opacity:.9}

    /* Side scoreboard */
    #mp-board{position:fixed;top:max(98px,calc(env(safe-area-inset-top) + 88px));right:max(10px,env(safe-area-inset-right));width:clamp(146px,26vw,210px);background:#07101ec9;border:1px solid #ffd59055;border-radius:12px;padding:7px 9px;font-size:12px;direction:rtl;z-index:20;pointer-events:none;display:none;box-shadow:0 4px 14px #0007}
    #mp-board .mp-bhead{display:flex;justify-content:space-between;align-items:center;color:#ffd590;font-weight:700;padding-bottom:4px;margin-bottom:4px;border-bottom:1px solid #ffffff22;font-size:12px}
    #mp-timer{font-variant-numeric:tabular-nums;background:#c4621d66;padding:1px 7px;border-radius:10px;color:#fff;direction:ltr}
    .mp-brow{display:flex;justify-content:space-between;align-items:center;gap:4px;padding:3px 2px;border-radius:6px}
    .mp-brow.me{background:#ffc24a24}
    .mp-brow.dead{opacity:.5}
    .mp-bname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;text-align:right}
    .mp-bhp{font-size:9px;letter-spacing:1px;color:#4ade80;direction:ltr}
    .mp-bscore{font-weight:800;color:#ffe29a;min-width:18px;text-align:left}
    .mob #mp-board{top:max(82px,calc(env(safe-area-inset-top) + 76px));width:clamp(124px,24vw,165px);font-size:11px;padding:5px 7px}

    /* Enemy floating arrows & labels */
    #mp-markers{position:fixed;inset:0;pointer-events:none;z-index:10;overflow:hidden;display:none}
    .mp-mk{position:fixed;transform:translate(-50%,-100%);text-align:center;pointer-events:none;will-change:transform}
    .mp-mk-name{font-size:11px;font-weight:700;color:#fff;text-shadow:0 1px 4px #000,0 0 2px #000;white-space:nowrap;background:#0006;padding:1px 6px;border-radius:8px;display:inline-block}
    .mp-mk-hp{width:44px;height:4px;background:#000a;border-radius:3px;margin:2px auto 1px;overflow:hidden;display:flex;gap:1px}
    .mp-mk-hp i{flex:1;height:100%;background:#ef4444;opacity:.25}
    .mp-mk-hp i.on{opacity:1}
    .mp-mk-arrow{color:#ff3b30;font-size:16px;line-height:1;text-shadow:0 0 5px #000,0 1px 3px #000;animation:mpBob 1s ease-in-out infinite}
    .mp-mk-dist{font-size:10px;color:#ffd590;text-shadow:0 1px 3px #000}
    @keyframes mpBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}

    /* Hit flash & respawn overlay */
    #mp-flash{position:fixed;inset:0;background:radial-gradient(circle,transparent 35%,#ff1f1fcc 100%);opacity:0;pointer-events:none;z-index:25;transition:opacity .15s}
    #mp-respawn{position:fixed;inset:0;background:#070d1cb8;z-index:30;display:none;flex-direction:column;align-items:center;justify-content:center;color:#fff;direction:rtl;text-align:center;pointer-events:none}
    #mp-respawn h2{font-size:clamp(26px,6vw,40px);color:#ff6b6b;margin:0 0 8px}
    #mp-respawn .cnt{font-size:clamp(46px,12vw,76px);font-weight:800;color:#ffd590;line-height:1.1}
    #mp-killfeed{position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:22;pointer-events:none;text-align:center;font-size:13px;display:flex;flex-direction:column;gap:4px}
    .mp-kf{background:#07101ecc;border:1px solid #ffd59055;padding:4px 12px;border-radius:20px;text-shadow:0 1px 3px #000}

    /* Final podium modal */
    #mp-podium{position:fixed;inset:0;z-index:1200;overflow:auto;background:linear-gradient(#0b1428f5,#1b3158f8);color:#fff;direction:rtl;text-align:center;padding:24px 14px;font-family:system-ui,sans-serif;display:none;align-items:center;justify-content:center}
    #mp-podium>div{max-width:600px;width:100%;margin:auto}
    #mp-podium h2{color:#ffd590;font-size:clamp(26px,6vw,38px);margin:0 0 14px}
    .mp-podium-top{display:flex;align-items:flex-end;justify-content:center;gap:10px;margin:16px 0 18px;flex-wrap:wrap}
    .mp-pod{background:#07101ecc;border:2px solid #ffffff33;border-radius:16px;padding:12px 14px;min-width:130px;flex:1;max-width:170px}
    .mp-pod.p1{border-color:#ffd700;box-shadow:0 0 22px #ffd70044;transform:translateY(-10px)}
    .mp-pod.p2{border-color:#cbd5e1}
    .mp-pod.p3{border-color:#cd7f32}
    .mp-pod .medal{font-size:32px}
    .mp-pod .pname{font-size:16px;font-weight:700;margin:4px 0;word-break:break-word}
    .mp-pod .pscore{font-size:20px;font-weight:800;color:#ffe29a}
    .mp-pod-rest{background:#07101e99;border:1px solid #ffffff22;border-radius:12px;padding:8px 12px;margin:10px auto;max-width:440px}
    #mp-podium button{font:inherit;color:#fff;background:#31538c;border:2px solid #ffffff33;border-radius:12px;padding:11px 22px;margin:6px;cursor:pointer}
    #mp-podium button.primary{background:#c4621d;border-color:#ffd590;font-weight:700}

    /* Host environment controls (weather/time + game speed) */
    #mp-host-btn{position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);background:#07101ecc;border:1px solid #ffd59088;border-radius:20px;padding:4px 12px;font-size:12px;color:#ffd590;z-index:24;cursor:pointer;display:none}
    .mob #mp-host-btn{top:max(34px,calc(env(safe-area-inset-top) + 28px));font-size:11px;padding:3px 10px}
    #mp-host-panel{position:fixed;top:max(42px,calc(env(safe-area-inset-top) + 36px));left:50%;transform:translateX(-50%);background:#07101ef0;border:1px solid #ffd59077;border-radius:14px;padding:10px 12px;z-index:28;display:none;direction:rtl;text-align:center;min-width:230px;box-shadow:0 8px 24px #000a}
    .mob #mp-host-panel{top:max(62px,calc(env(safe-area-inset-top) + 56px))}
    #mp-host-panel .mp-hrow{margin:4px 0}
    #mp-host-panel .mp-hlabel{font-size:11px;color:#ffd590;margin-bottom:3px;font-weight:700}
    #mp-host-panel button{font:inherit;font-size:12px;color:#fff;background:#263f6e;border:1px solid #ffffff33;border-radius:10px;padding:4px 9px;margin:2px;cursor:pointer}
    #mp-host-panel button.on{background:#c4621d;border-color:#ffd590;font-weight:700}
    .mp-lobby-env{max-width:460px;margin:10px auto;background:#07101e99;border:1px solid #ffd59033;border-radius:14px;padding:10px 12px}
    .mp-lobby-env button{padding:6px 12px;font-size:13px;margin:3px}
    .mp-rdy{font-size:12px;font-weight:700;padding:2px 8px;border-radius:12px}
    .mp-rdy.ok{background:#16a34a44;color:#86efac;border:1px solid #4ade8066}
    .mp-rdy.wait{background:#f59e0b33;color:#fde68a;border:1px solid #fbbf2455}
    #mp-modal button.mp-kick{font-size:12px;padding:2px 10px;margin:0 8px 0 0;background:#5a1620;border-color:#ff8a8a88}
    #mp-ready-btn.is-ready{background:#16a34a;border-color:#86efac}

    /* Compact room code badge while playing */
    #mp-badge{position:fixed;bottom:max(26px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:#07101eaa;border:1px solid #ffd59044;border-radius:20px;padding:2px 10px;font-size:11px;color:#ffd590;z-index:18;display:none;direction:ltr;cursor:pointer}
    .mob #mp-badge{bottom:auto;top:max(8px,env(safe-area-inset-top));font-size:10px}
  `;
  document.head.appendChild(css);

  // ===== DOM Elements =====
  const el = (tag, id, html) => {
    const d = document.createElement(tag);
    if (id) d.id = id;
    if (html) d.innerHTML = html;
    return d;
  };

  function ensureUI() {
    if (MP.ui.ready) return;
    const modal = el('div', 'mp-modal');
    const board = el('div', 'mp-board',
      `<div class="mp-bhead"><span id="mp-pcount">0 لاعبين</span><span id="mp-timer">10:00</span></div><div id="mp-brows"></div>`
    );
    const markers = el('div', 'mp-markers');
    const flash = el('div', 'mp-flash');
    const respawn = el('div', 'mp-respawn',
      `<h2>💀 اتقتلت!</h2><p>هترجع للّعب تاني بعد</p><div class="cnt" id="mp-rcnt">${RESPAWN_SEC}</div>`
    );
    const killfeed = el('div', 'mp-killfeed');
    const podium = el('div', 'mp-podium');
    const badge = el('div', 'mp-badge');
    badge.title = 'اضغط لنسخ كود الغرفة';
    badge.onclick = () => copyCode(MP.roomCode);

    const hostBtn = el('button', 'mp-host-btn', '⚙️ تحكم القائد');
    const hostPanel = el('div', 'mp-host-panel', `
      <div class="mp-hrow">
        <div class="mp-hlabel">🌤️ الطقس / الوقت</div>
        <div id="mp-hp-times">${TIMES.map((t, i) => `<button data-t="${i}">${t}</button>`).join('')}</div>
      </div>
      <div class="mp-hrow">
        <div class="mp-hlabel">⏩ سرعة اللعبة</div>
        <div id="mp-hp-speeds">${SPEEDS.map(s => `<button data-s="${s}">${s}x</button>`).join('')}</div>
      </div>
    `);
    hostBtn.onclick = () => {
      const open = hostPanel.style.display === 'block';
      hostPanel.style.display = open ? 'none' : 'block';
      if (!open) syncEnvButtons();
    };
    hostPanel.querySelectorAll('#mp-hp-times button').forEach(b => {
      b.onclick = () => MP.setEnvFromHost(Number(b.dataset.t), MP.gameSpeed);
    });
    hostPanel.querySelectorAll('#mp-hp-speeds button').forEach(b => {
      b.onclick = () => MP.setEnvFromHost(MP.timeIdx, Number(b.dataset.s));
    });
    document.body.append(modal, board, markers, flash, respawn, killfeed, podium, badge, hostBtn, hostPanel);

    // Inject HP bar into existing #hud
    const hud = document.getElementById('hud');
    if (hud) {
      const hpWrap = el('div', 'mp-hp-wrap',
        `الصحة <span id="mp-hp-text">${MAX_HP}/${MAX_HP}</span><div class="bar"><i id="mp-hp-bar"></i></div>`
      );
      hud.prepend(hpWrap);
      MP.ui.hpWrap = hpWrap;
      MP.ui.hpBar = hpWrap.querySelector('#mp-hp-bar');
      MP.ui.hpText = hpWrap.querySelector('#mp-hp-text');
    }

    Object.assign(MP.ui, { modal, board, markers, flash, respawn, killfeed, podium, badge, hostBtn, hostPanel, ready: true });
  }

  // ===== Helpers =====
  const G = () => window.__g;
  const myUid = () => window.__friends?.code || (MP.uid ||= 'x' + Math.random().toString(36).slice(2, 12));
  const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const genCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.random() * CODE_CHARS.length | 0]).join('');
  const fmtTime = s => {
    const t = Math.max(0, Math.ceil(s));
    const m = Math.floor(t / 60), sec = t % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };
  function toast(msg, ms = 3200) {
    ensureUI();
    const d = el('div', '', esc(msg));
    d.className = 'mp-kf';
    MP.ui.killfeed.appendChild(d);
    if (MP.ui.killfeed.children.length > 3) MP.ui.killfeed.firstChild.remove();
    setTimeout(() => d.remove(), ms);
  }
  async function copyCode(code) {
    try { await navigator.clipboard.writeText(code); toast(`اتنسخ الكود: ${code} ✅`); }
    catch { prompt('انسخ كود الغرفة ده وابعته لصحابك:', code); }
  }
  function getDragonShot(i) {
    if (MP.shotCache.has(i)) return MP.shotCache.get(i);
    try {
      const url = (window.__gShot || G().shot)(i);
      MP.shotCache.set(i, url);
      return url;
    } catch { return ''; }
  }
  function loadPeerJS() {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (MP.peerPromise) return MP.peerPromise;
    const urls = [
      'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
      'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'
    ];
    MP.peerPromise = new Promise((resolve, reject) => {
      let idx = 0;
      const tryNext = () => {
        if (window.Peer) return resolve(window.Peer);
        if (idx >= urls.length) {
          MP.peerPromise = null;
          return reject(new Error('تعذّر تحميل مكتبة الاتصال PeerJS — تأكد إن عندك إنترنت.'));
        }
        const s = document.createElement('script');
        s.src = urls[idx++];
        s.async = true;
        s.onload = () => window.Peer ? resolve(window.Peer) : tryNext();
        s.onerror = () => tryNext();
        document.head.appendChild(s);
      };
      tryNext();
    });
    return MP.peerPromise;
  }

  // ===== STAGE 1: Modal Flows (Create / Join / Device / Dragon / Lobby) =====
  MP.openCreate = function () {
    ensureUI();
    showSetup(true);
  };
  MP.openJoin = function () {
    ensureUI();
    showSetup(false);
  };

  function showModal(html) {
    const m = MP.ui.modal;
    m.innerHTML = `<div>${html}</div>`;
    m.style.display = 'block';
    m.scrollTop = 0;
    return m;
  }
  function hideModal() {
    if (MP.ui.modal) MP.ui.modal.style.display = 'none';
  }

  function showSetup(isHost) {
    const durHtml = isHost ? `
      <p><strong>مدة الجيم:</strong></p>
      <div id="mp-durs">${DURATIONS.map(d => `<button data-d="${d}" class="${MP.durationMin === d ? 'on' : ''}">${d} دقيقة</button>`).join('')}</div>
    ` : `
      <p><strong>كود الغرفة:</strong></p>
      <input id="mp-in-code" maxlength="10" placeholder="مثال: AB4K9P" value="${esc(MP.roomCode)}" style="direction:ltr;text-transform:uppercase;letter-spacing:3px">
    `;
    const m = showModal(`
      <h2>${isHost ? '➕ إنشاء غرفة جديدة' : '🚪 دخول غرفة'}</h2>
      <p><strong>اسمك في اللعبة:</strong></p>
      <input id="mp-in-name" maxlength="18" placeholder="اكتب اسمك هنا" value="${esc(MP.myName || window.__acc?.me?.name || '')}">
      ${durHtml}
      <p><strong>بتلعب على إيه؟</strong></p>
      <div>
        <button id="mp-dev-m" class="${MP.myMob ? 'on' : ''}">📱 موبايل</button>
        <button id="mp-dev-c" class="${!MP.myMob ? 'on' : ''}">💻 كمبيوتر</button>
      </div>
      <div class="mp-err" id="mp-err"></div>
      <p>
        <button class="primary" id="mp-next">التالي: اختيار التنين ⬅</button>
        <button id="mp-cancel">رجوع</button>
      </p>
    `);

    if (isHost) {
      m.querySelectorAll('#mp-durs button').forEach(b => {
        b.onclick = () => {
          MP.durationMin = Number(b.dataset.d);
          m.querySelectorAll('#mp-durs button').forEach(x => x.classList.toggle('on', x === b));
        };
      });
    }
    const devM = m.querySelector('#mp-dev-m'), devC = m.querySelector('#mp-dev-c');
    devM.onclick = () => { MP.myMob = true; devM.classList.add('on'); devC.classList.remove('on'); };
    devC.onclick = () => { MP.myMob = false; devC.classList.add('on'); devM.classList.remove('on'); };
    m.querySelector('#mp-cancel').onclick = hideModal;

    m.querySelector('#mp-next').onclick = () => {
      const name = (m.querySelector('#mp-in-name').value || '').trim();
      const err = m.querySelector('#mp-err');
      if (!name) { err.textContent = 'اكتب اسمك الأول عشان صحابك يعرفوك.'; return; }
      MP.myName = name.slice(0, 18);
      localStorage.setItem('dz_name', MP.myName);
      if (!isHost) {
        const code = (m.querySelector('#mp-in-code').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length < 4) { err.textContent = 'اكتب كود الغرفة اللي صاحبك بعتهولك.'; return; }
        MP.roomCode = code;
      }
      showDragonPick(isHost);
    };
  }

  function showDragonPick(isHost) {
    const ur = G().ur;
    const m = showModal(`
      <h2>🐉 اختار تنينك للغرفة</h2>
      <p class="mp-lock-tag">🔒 مش هتقدر تغيّر التنين بعد دخول الغرفة</p>
      <div id="mp-dgrid">${ur.map((d, i) => `
        <button class="dg${i === MP.myDragon ? ' on' : ''}" data-i="${i}">
          <span></span>${esc(d.name)}<br><small>${esc(d.desc)}</small>
        </button>`).join('')}</div>
      <div class="mp-err" id="mp-err"></div>
      <p>
        <button class="primary" id="mp-go">${isHost ? '🚀 أنشئ الغرفة' : '🚪 ادخل الغرفة'}</button>
        <button id="mp-back">⬅ رجوع</button>
      </p>
    `);

    m.querySelectorAll('.dg').forEach((btn, i) => {
      btn.onclick = () => {
        MP.myDragon = i;
        m.querySelectorAll('.dg').forEach((x, j) => x.classList.toggle('on', i === j));
      };
      const url = getDragonShot(i);
      if (url) {
        const im = new Image();
        im.src = url;
        btn.firstChild.replaceWith(im);
      }
    });

    m.querySelector('#mp-back').onclick = () => showSetup(isHost);
    m.querySelector('#mp-go').onclick = async () => {
      const btn = m.querySelector('#mp-go');
      const err = m.querySelector('#mp-err');
      btn.disabled = true;
      err.textContent = 'جاري الاتصال بالسيرفر...';
      try {
        await loadPeerJS();
        if (isHost) await startHost();
        else await startGuest();
      } catch (e) {
        err.textContent = e?.message || 'حصلت مشكلة في الاتصال، جرب تاني.';
        btn.disabled = false;
      }
    };
  }

  // ===== PeerJS Host =====
  function startHost() {
    return new Promise((resolve, reject) => {
      cleanupPeerOnly();
      MP.isHost = true;
      MP.banned.clear();
      MP.active = true;
      MP.playing = false;
      MP.ended = false;
      MP.roomCode = genCode();
      MP.timeLeft = MP.durationMin * 60;
      const peer = new window.Peer(PEER_PREFIX + MP.roomCode, { debug: 1, config: ICE });
      MP.peer = peer;
      let settled = false;

      const failTimer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error('الاتصال أخد وقت طويل. جرب تاني.')); }
      }, 20000);

      peer.on('open', id => {
        clearTimeout(failTimer);
        if (settled) return;
        settled = true;
        MP.myId = id;
        MP.players.clear();
        MP.players.set(id, {
          id, name: MP.myName, dragon: MP.myDragon,
          hp: MAX_HP, score: 0, dead: false, resp: 0, host: true, ready: true,
          x: 0, y: 12, z: 40, yaw: 0, pitch: 0, roll: 0, mode: 'ground', speed: 0, flap: 0,
        });
        showLobby();
        resolve();
      });

      peer.on('connection', conn => setupHostConn(conn));

      peer.on('error', err => {
        clearTimeout(failTimer);
        if (err.type === 'unavailable-id' && !settled) {
          // Retry with a fresh code
          MP.roomCode = genCode();
          settled = true;
          startHost().then(resolve, reject);
          return;
        }
        if (!settled) { settled = true; reject(new Error('مقدرش يعمل الغرفة: ' + (err.message || err.type))); }
        else toast('مشكلة اتصال: ' + (err.message || err.type));
      });
    });
  }

  function setupHostConn(conn) {
    conn.on('open', () => {
      MP.conns.set(conn.peer, conn);
    });
    conn.on('data', msg => onHostReceive(conn, msg));
    conn.on('close', () => dropGuest(conn.peer, 'خرج من الغرفة'));
    conn.on('error', () => {});
  }

  /* the one way a guest leaves the room: left, lost, kicked or joined again */
  function dropGuest(id, why) {
    const conn = MP.conns.get(id), p = MP.players.get(id);
    MP.conns.delete(id);
    const had = MP.players.delete(id);
    if (conn) setTimeout(() => { try { conn.close(); } catch {} }, 400);
    if (!had) return;
    removeRemote(id);
    broadcast({ t: 'leave', id });
    window.__modes?.left(id);
    if (why && p) toast(`${p.name} ${why}`);
    if (!MP.playing && !MP.ended) renderLobbyList();
    renderScoreboard();
  }

  function kick(id) {
    const p = MP.players.get(id);
    if (!MP.isHost || MP.playing || !p || p.host) return;
    if (p.uid) MP.banned.add(p.uid);
    safeSend(MP.conns.get(id), { t: 'kicked' });
    dropGuest(id, 'اتطرد من الغرفة');
  }

  /* every 2 s each side says it is still here; a silent one is removed */
  let lastBeat = Date.now();
  setInterval(() => {
    const now = Date.now(), slept = now - lastBeat > 6000;
    lastBeat = now;
    if (!MP.active) return;
    if (!MP.isHost) { sendToHost({ t: 'hb' }); return; }
    broadcast({ t: 'hb' });
    for (const p of [...MP.players.values()]) {
      if (p.host) continue;
      if (slept) p.seenAt = now;                    /* I was the one asleep */
      else if (now - (p.seenAt || now) > 15000) dropGuest(p.id, 'الاتصال بيه اتقطع');
    }
  }, 2000);
  addEventListener('pagehide', () => { if (MP.active) leaveRoom(); });

  function onHostReceive(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    const id = conn.peer;

    const seen = MP.players.get(id);
    if (seen) seen.seenAt = Date.now();
    if (msg.t === 'bye') { dropGuest(id, 'خرج من الغرفة'); return; }

    if (msg.t === 'join') {
      const uid = String(msg.uid || '').slice(0, 24);
      if (uid && MP.banned.has(uid)) { safeSend(conn, { t: 'kicked' }); setTimeout(() => { try { conn.close(); } catch {} }, 400); return; }
      if (uid) for (const other of [...MP.players.values()]) if (other.uid === uid && other.id !== id && !other.host) dropGuest(other.id);
      const p = {
        uid, seenAt: Date.now(),
        id,
        name: String(msg.name || 'لاعب').slice(0, 18),
        dragon: Math.max(0, Math.min(G().ur.length - 1, Number(msg.dragon) || 0)),
        hp: MAX_HP, score: 0, dead: false, resp: 0, host: false, ready: false,
        x: (Math.random() - 0.5) * 60, y: 18, z: (Math.random() - 0.5) * 60,
        yaw: 0, pitch: 0, roll: 0, mode: 'fly', speed: 20, flap: 0,
      };
      MP.players.set(id, p);
      window.__modes?.joined(id);
      // Send welcome snapshot to new guest
      safeSend(conn, {
        t: 'welcome',
        mode: MP.mode,
        ms: window.__modes?.state,
        roomCode: MP.roomCode,
        durationMin: MP.durationMin,
        timeLeft: MP.timeLeft,
        playing: MP.playing,
        ended: MP.ended,
        timeIdx: MP.timeIdx,
        gameSpeed: MP.gameSpeed,
        players: [...MP.players.values()],
      });
      broadcast({ t: 'joined', p }, id);
      toast(`${p.name} دخل الغرفة! 🐉`);
      if (!MP.playing && !MP.ended) renderLobbyList();
      renderScoreboard();
      return;
    }

    const p = MP.players.get(id);
    if (!p) return;

    if (msg.t === 'mev') { window.__modes?.event(id, msg); return; }
    if (msg.t === 'ready') {
      p.ready = !!msg.ready;
      broadcast({ t: 'ready', id, ready: p.ready });
      if (!MP.playing && !MP.ended) renderLobbyList();
      return;
    }
    if (msg.t === 'state') {
      p.x = msg.x; p.y = msg.y; p.z = msg.z;
      p.yaw = msg.yaw; p.pitch = msg.pitch; p.roll = msg.roll;
      p.mode = msg.mode; p.speed = msg.speed; p.flap = msg.flap;
      p.lastSeen = performance.now();
      broadcast({ t: 'state', id, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, pitch: msg.pitch, roll: msg.roll, mode: msg.mode, speed: msg.speed, flap: msg.flap }, id);
    } else if (msg.t === 'fire') {
      // Relay projectile to everyone else & spawn locally for host
      const pkt = { t: 'fire', owner: id, p: msg.p, v: msg.v, power: msg.power, shot: msg.shot, hot: msg.hot, red: msg.red, k: msg.k };
      broadcast(pkt, id);
      if (MP.playing) spawnRemoteProjectile(pkt);
    } else if (msg.t === 'hit') {
      // Attacker reports a hit on a victim -> Host validates authoritatively
      if (MP.playing && !MP.ended) applyDamage(msg.victim, msg.attacker || id);
    } else if (msg.t === 'respawn_req') {
      if (p.dead && Date.now() >= (p.respEnd || 0) - 1000) {
        p.dead = false; p.hp = MAX_HP; p.resp = 0; p.respEnd = 0;
        broadcast({ t: 'respawn', id, hp: MAX_HP });
        renderScoreboard();
      } else if (!p.dead) {
        // Guest may have missed the respawn packet — resend directly
        safeSend(conn, { t: 'respawn', id, hp: p.hp || MAX_HP });
      }
    }
  }

  // ===== PeerJS Guest =====
  function startGuest() {
    return new Promise((resolve, reject) => {
      cleanupPeerOnly();
      MP.isHost = false;
      MP.active = true;
      MP.playing = false;
      MP.ended = false;
      const peer = new window.Peer({ debug: 1, config: ICE });
      MP.peer = peer;
      let settled = false;

      const failTimer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error('مفيش رد من الغرفة. اتأكد من الكود والإنترنت.')); }
      }, 25000);

      peer.on('open', id => {
        MP.myId = id;
        const conn = peer.connect(PEER_PREFIX + MP.roomCode, { reliable: true });
        MP.hostConn = conn;
        conn.on('open', () => {
          safeSend(conn, { t: 'join', name: MP.myName, dragon: MP.myDragon, uid: myUid() });
        });
        conn.on('data', msg => {
          if (msg?.t === 'welcome' && !settled) {
            clearTimeout(failTimer);
            settled = true;
            onGuestReceive(msg);
            resolve();
            return;
          }
          onGuestReceive(msg);
        });
        conn.on('close', () => {
          if (MP.active && MP.hostConn === conn) lostRoom('الغرفة اتقفلت أو الاتصال اتقطع.');
        });
        conn.on('error', err => {
          clearTimeout(failTimer);
          if (!settled) { settled = true; reject(new Error('مقدرش يتصل بالغرفة: ' + (err.message || err.type))); }
        });
      });

      peer.on('error', err => {
        clearTimeout(failTimer);
        if (!settled) {
          settled = true;
          const m = err.type === 'peer-unavailable' ? 'مفيش غرفة بالكود ده. راجع الكود وجرب تاني.' : ('خطأ اتصال: ' + (err.message || err.type));
          reject(new Error(m));
        }
      });
    });
  }

  function onGuestReceive(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'welcome') {
      MP.roomCode = msg.roomCode;
      MP.durationMin = msg.durationMin;
      MP.timeLeft = msg.timeLeft;
      MP.playing = !!msg.playing;
      MP.ended = !!msg.ended;
      if (typeof msg.timeIdx === "number") applyTime(msg.timeIdx);
      if (typeof msg.gameSpeed === "number") MP.gameSpeed = msg.gameSpeed;
      MP.players.clear();
      for (const p of msg.players) MP.players.set(p.id, p);
      MP.mode = msg.mode || 'ffa';
      if (window.__modes) window.__modes.state = msg.ms;
      if (MP.playing) enterGameArena();
      else if (MP.ended) showPodium();
      else showLobby();
      return;
    }
    if (msg.t === 'kicked') { lostRoom('صاحب الغرفة طلّعك منها.'); return; }
    if (msg.t === 'closed') { lostRoom('صاحب الغرفة قفلها.'); return; }
    if (msg.t === 'joined') {
      MP.players.set(msg.p.id, msg.p);
      toast(`${msg.p.name} دخل الغرفة! 🐉`);
      if (!MP.playing && !MP.ended) renderLobbyList();
      renderScoreboard();
    } else if (msg.t === 'leave') {
      MP.players.delete(msg.id);
      removeRemote(msg.id);
      if (!MP.playing && !MP.ended) renderLobbyList();
      renderScoreboard();
    } else if (msg.t === 'm') {
      window.__modes?.apply(msg);
    } else if (msg.t === 'say') {
      toast(msg.text);
    } else if (msg.t === 'start') {
      window.__modes?.clear();
      MP.mode = msg.mode || 'ffa';
      if (window.__modes) window.__modes.state = msg.ms;
      MP.timeLeft = msg.timeLeft;
      MP.durationMin = msg.durationMin;
      if (typeof msg.timeIdx === "number") applyTime(msg.timeIdx);
      if (typeof msg.gameSpeed === "number") MP.gameSpeed = msg.gameSpeed;
      for (const p of msg.players) MP.players.set(p.id, p);
      MP.ended = false;
      MP.ui.podium.style.display = 'none';
      enterGameArena();
    } else if (msg.t === 'state') {
      const p = MP.players.get(msg.id);
      if (p) {
        p.x = msg.x; p.y = msg.y; p.z = msg.z;
        p.yaw = msg.yaw; p.pitch = msg.pitch; p.roll = msg.roll;
        p.mode = msg.mode; p.speed = msg.speed; p.flap = msg.flap;
      }
    } else if (msg.t === 'fire') {
      if (MP.playing && msg.owner !== MP.myId) spawnRemoteProjectile(msg);
    } else if (msg.t === 'dmg') {
      const v = MP.players.get(msg.victim);
      if (v) v.hp = msg.hp;
      if (msg.victim === MP.myId) {
        MP.myHp = msg.hp;
        MP.hitFlash = 0.4;
        updateHpHUD();
        if (msg.hp > 0) G().hc?.('اتضربت! ⚠️');
      }
      renderScoreboard();
    } else if (msg.t === 'kill') {
      const v = MP.players.get(msg.victim);
      const a = MP.players.get(msg.attacker);
      if (v) { v.dead = true; v.hp = 0; v.resp = RESPAWN_SEC; }
      if (a) a.score = msg.score;
      toast(`🔥 ${a?.name || (msg.attacker === 'boss' ? 'الوحش' : 'لاعب')} أسقط ${v?.name || 'لاعب'}!`);
      if (msg.victim === MP.myId) startLocalDeath();
      renderScoreboard();
    } else if (msg.t === 'respawn') {
      const p = MP.players.get(msg.id);
      if (p) { p.dead = false; p.hp = msg.hp; p.resp = 0; }
      if (msg.id === MP.myId) finishLocalRespawn();
      renderScoreboard();
    } else if (msg.t === 'ready') {
      const p = MP.players.get(msg.id);
      if (p) p.ready = !!msg.ready;
      if (!MP.playing && !MP.ended) renderLobbyList();
    } else if (msg.t === 'lobby') {
      MP.playing = false;
      MP.ended = false;
      MP.dead = false;
      MP.ui.podium.style.display = 'none';
      MP.ui.respawn.style.display = 'none';
      MP.ui.board.style.display = 'none';
      MP.ui.markers.style.display = 'none';
      if (MP.ui.hpWrap) MP.ui.hpWrap.style.display = 'none';
      window.__modes?.reset();
      if (typeof msg.durationMin === 'number') MP.durationMin = msg.durationMin;
      if (typeof msg.timeIdx === 'number') applyTime(msg.timeIdx);
      if (typeof msg.gameSpeed === 'number') MP.gameSpeed = msg.gameSpeed;
      MP.players.clear();
      for (const p of msg.players) MP.players.set(p.id, p);
      showLobby();
    } else if (msg.t === 'env') {
      if (typeof msg.timeIdx === 'number' && msg.timeIdx !== MP.timeIdx) {
        applyTime(msg.timeIdx);
        toast(`🌤️ القائد غيّر الوقت إلى: ${TIMES[msg.timeIdx] || ''}`);
      }
      if (typeof msg.durationMin === 'number' && msg.durationMin !== MP.durationMin) {
        MP.durationMin = msg.durationMin;
        const dm = document.getElementById('mp-lb-durtxt'); if (dm) dm.textContent = MP.durationMin;
      }
      if (typeof msg.gameSpeed === 'number' && msg.gameSpeed !== MP.gameSpeed) {
        MP.gameSpeed = msg.gameSpeed;
        toast(`⏩ القائد غيّر سرعة اللعبة إلى: ${msg.gameSpeed}x`);
      }
      syncEnvButtons();
    } else if (msg.t === 'tick') {
      MP.timeLeft = msg.timeLeft;
      const tEl = document.getElementById('mp-timer');
      if (tEl) tEl.textContent = fmtTime(MP.timeLeft);
    } else if (msg.t === 'end') {
      for (const s of msg.players) {
        const p = MP.players.get(s.id);
        if (p) p.score = s.score;
      }
      MP.playing = false;
      MP.ended = true;
      MP.timeLeft = 0;
      MP.result = msg.result || '';
      showPodium();
    }
  }

  /* removed while on the menu or lobby: stay there. Removed mid-match: back to the main menu. */
  function lostRoom(text) {
    const midGame = MP.playing || MP.ended;
    leaveRoom();
    alert(text);
    if (midGame) location.reload();
  }

  function safeSend(conn, data) {
    try { if (conn && conn.open) conn.send(data); } catch {}
  }
  function broadcast(data, exceptId = null) {
    if (!MP.isHost) return;
    for (const [id, conn] of MP.conns) {
      if (id !== exceptId) safeSend(conn, data);
    }
  }
  function sendToHost(data) {
    if (MP.isHost) return;
    safeSend(MP.hostConn, data);
  }

  // ===== Lobby UI =====
  function showLobby() {
    const me = MP.players.get(MP.myId);
    const myReady = !!me?.ready;
    showModal(`
      <h2>🏟️ غرفة اللعب — جاهزين</h2>
      <p>ابعت الكود ده لصحابك عشان يدخلوا:</p>
      <div>
        <span id="mp-code-box">${esc(MP.roomCode)}</span>
        <button id="mp-copy">📋 نسخ الكود</button>
      </div>
      <p class="mp-hint">مدة المباراة: <strong id="mp-lb-durtxt">${MP.durationMin}</strong> دقيقة · كل ضربة تنقص ربع الصحة (4 ضربات) · العودة بعد 10 ثواني</p>
      ${MP.isHost ? `<div class="mp-lobby-env">
        <div style="font-size:13px;color:#ffd590;font-weight:700">⏱️ مدة المباراة</div>
        <div id="mp-lb-durs">${DURATIONS.map(d => `<button data-d="${d}" class="${MP.durationMin === d ? 'on' : ''}">${d} د</button>`).join('')}</div>
        <div style="font-size:13px;color:#ffd590;font-weight:700;margin-top:6px">🌤️ الطقس / الوقت</div>
        <div id="mp-lb-times">${TIMES.map((t, i) => `<button data-t="${i}" class="${MP.timeIdx === i ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div style="font-size:13px;color:#ffd590;font-weight:700;margin-top:6px">⏩ سرعة اللعبة</div>
        <div id="mp-lb-speeds">${SPEEDS.map(s => `<button data-s="${s}" class="${MP.gameSpeed === s ? 'on' : ''}">${s}x</button>`).join('')}</div>
      </div>` : `<p class="mp-hint">الوقت الحالي: <strong>${TIMES[MP.timeIdx] || 'نهار'}</strong> · سرعة اللعبة: <strong>${MP.gameSpeed}x</strong></p>`}
      ${window.__modes?.lobbyHtml() || ''}
      <div id="mp-lobby-list"></div>
      <p id="mp-ready-hint" class="mp-hint"></p>
      <p>
        ${MP.isHost
          ? '<button class="primary" id="mp-start-btn">🔥 ابدأ المباراة</button>'
          : `<button class="primary${myReady ? ' is-ready' : ''}" id="mp-ready-btn">${myReady ? '✅ أنا جاهز (اضغط للإلغاء)' : '✋ جاهز للّعب'}</button>`}
        <button id="mp-friends">👥 ${MP.isHost ? 'اعزم أصحابك' : 'أصحابي'}</button>
        <button id="mp-leave">خروج</button>
      </p>
    `);
    window.__modes?.bindLobby(MP.ui.modal);
    MP.ui.modal.querySelector('#mp-copy').onclick = () => copyCode(MP.roomCode);
    MP.ui.modal.querySelector('#mp-leave').onclick = leaveRoom;
    MP.ui.modal.querySelector('#mp-friends').onclick = () => window.__friends?.open();
    const sb = MP.ui.modal.querySelector('#mp-start-btn');
    if (sb) sb.onclick = hostStartMatch;
    const rb = MP.ui.modal.querySelector('#mp-ready-btn');
    if (rb) rb.onclick = () => {
      const m = MP.players.get(MP.myId);
      const next = !(m && m.ready);
      if (m) m.ready = next;
      rb.classList.toggle('is-ready', next);
      rb.textContent = next ? '✅ أنا جاهز (اضغط للإلغاء)' : '✋ جاهز للّعب';
      sendToHost({ t: 'ready', ready: next });
      renderLobbyList();
    };
    MP.ui.modal.querySelectorAll('#mp-lb-durs button').forEach(b => {
      b.onclick = () => {
        MP.durationMin = Number(b.dataset.d);
        MP.timeLeft = MP.durationMin * 60;
        MP.ui.modal.querySelectorAll('#mp-lb-durs button').forEach(x => x.classList.toggle('on', x === b));
        const dm = document.getElementById('mp-lb-durtxt'); if (dm) dm.textContent = MP.durationMin;
        broadcast({ t: 'env', timeIdx: MP.timeIdx, gameSpeed: MP.gameSpeed, durationMin: MP.durationMin });
      };
    });
    MP.ui.modal.querySelectorAll('#mp-lb-times button').forEach(b => {
      b.onclick = () => { MP.setEnvFromHost(Number(b.dataset.t), MP.gameSpeed); syncEnvButtons(); };
    });
    MP.ui.modal.querySelectorAll('#mp-lb-speeds button').forEach(b => {
      b.onclick = () => { MP.setEnvFromHost(MP.timeIdx, Number(b.dataset.s)); syncEnvButtons(); };
    });
    renderLobbyList();
  }

  function renderLobbyList() {
    const box = document.getElementById('mp-lobby-list');
    if (!box) return;
    const ur = G().ur;
    const list = [...MP.players.values()];
    const guests = list.filter(p => !p.host);
    const readyGuests = guests.filter(p => p.ready);
    const allReady = guests.every(p => p.ready);

    box.innerHTML = `<div style="color:#ffd590;font-weight:700;margin-bottom:6px">اللاعبين الموجودين (${list.length})</div>` +
      list.map(p => {
        const badge = p.host
          ? '<span class="mp-rdy ok">👑 القائد</span>'
          : (p.ready ? '<span class="mp-rdy ok">✅ جاهز</span>' : '<span class="mp-rdy wait">⏳ مستني</span>');
        return `<div class="mp-lrow">
          <span>${window.__modes?.tag(p) || ''}${esc(p.name)}${p.id === MP.myId ? ' <small>(أنت)</small>' : ''} <small style="opacity:.7">· ${esc(ur[p.dragon]?.name || '')}</small></span>
          <span>${badge}${MP.isHost && !p.host ? `<button class="mp-kick" data-kick="${esc(p.id)}">طرد ✕</button>` : ''}</span>
        </div>`;
      }).join('');
    box.querySelectorAll('[data-kick]').forEach(b => { b.onclick = () => kick(b.dataset.kick); });

    const sb = document.getElementById('mp-start-btn');
    const hint = document.getElementById('mp-ready-hint');
    if (MP.isHost && sb) {
      sb.disabled = !allReady;
      if (hint) {
        hint.textContent = guests.length === 0
          ? 'تقدر تبدأ دلوقتي أو تستنى صحابك يدخلوا بالكود.'
          : (allReady ? 'كل اللاعبين جاهزين! تقدر تبدأ دلوقتي 🔥' : `في انتظار جاهزية اللاعبين (${readyGuests.length}/${guests.length})...`);
      }
    } else if (hint) {
      hint.textContent = allReady && guests.length > 0
        ? 'الكل جاهز — في انتظار القائد يبدأ المباراة...'
        : 'اضغط "جاهز للّعب" عشان القائد يقدر يبدأ.';
    }
  }

  function hostStartMatch() {
    if (!MP.isHost) return;
    const guests = [...MP.players.values()].filter(p => !p.host);
    if (!guests.every(p => p.ready)) {
      toast('لازم كل اللاعبين يضغطوا جاهز الأول!');
      return;
    }
    const missing = window.__modes?.canStart();
    if (missing) { toast(missing); return; }
    MP.timeLeft = MP.durationMin * 60;
    MP.ended = false;
    for (const p of MP.players.values()) {
      p.hp = MAX_HP; p.score = 0; p.dead = false; p.resp = 0; p.respEnd = 0;
    }
    window.__modes?.reset();
    window.__modes?.hostStart();
    broadcast({
      t: 'start',
      mode: MP.mode,
      ms: window.__modes?.state,
      durationMin: MP.durationMin,
      timeLeft: MP.timeLeft,
      timeIdx: MP.timeIdx,
      gameSpeed: MP.gameSpeed,
      players: [...MP.players.values()],
    });
    enterGameArena();
  }

  // ===== Enter Arena (Lock dragon + start game + smaller arena wall) =====
  function enterGameArena() {
    hideModal();
    if (MP.ui.podium) MP.ui.podium.style.display = 'none';
    const home = document.getElementById('home');
    if (home) home.remove();

    MP.playing = true;
    MP.ended = false;
    MP.lockDragon = true;
    MP.myHp = MAX_HP;
    MP.dead = false;
    MP.respawnLeft = 0;
    MP.invuln = 2.5;

    // Force-select player's chosen dragon using internal bypass, then lock permanently
    MP._allowPick = true;
    G().selectDragon(MP.myDragon);
    MP._allowPick = false;

    // Start game in chosen device mode (mobile / desktop)
    const startBtn = document.getElementById(MP.myMob ? 'gom' : 'go');
    if (startBtn) startBtn.click();

    // Hide dragon switcher buttons completely while in a room
    const dbtn = document.getElementById('dbtn');
    if (dbtn) dbtn.style.setProperty('display', 'none', 'important');
    const pick = document.getElementById('pick');
    if (pick) pick.style.display = 'none';

    // Place player at a random spawn point inside the small arena
    respawnPosition();

    // Build visible 3D arena wall
    ensureArenaWall();
    const size = window.__modes?.arena();
    if (size) MP.arenaMesh.scale.set(size.r / ARENA_R, size.top / ARENA_MAX_Y, size.r / ARENA_R);

    // Show room HUD elements
    if (MP.ui.hpWrap) MP.ui.hpWrap.style.display = 'block';
    MP.ui.board.style.display = 'block';
    MP.ui.markers.style.display = 'block';
    MP.ui.respawn.style.display = 'none';
    MP.ui.badge.textContent = `ROOM: ${MP.roomCode}`;
    MP.ui.badge.style.display = 'block';
    if (MP.ui.hostBtn) MP.ui.hostBtn.style.display = 'none';
    if (MP.ui.hostPanel) MP.ui.hostPanel.style.display = 'none';
    const tbtn = document.getElementById('tbtn');
    if (tbtn) tbtn.style.display = 'none';
    applyTime(MP.timeIdx);
    syncEnvButtons();

    if (MP.hbTimer) clearInterval(MP.hbTimer);
    MP.hbTimer = setInterval(() => {
      if (!MP.active || !MP.playing || !MP.isHost || MP.ended) return;
      const now = Date.now();
      for (const p of MP.players.values()) {
        if (p.dead && p.respEnd && now >= p.respEnd) {
          p.dead = false; p.hp = MAX_HP; p.resp = 0; p.respEnd = 0;
          broadcast({ t: 'respawn', id: p.id, hp: MAX_HP });
          if (p.id === MP.myId) finishLocalRespawn();
          renderScoreboard();
        }
      }
    }, 350);

    updateHpHUD();
    renderScoreboard();
    toast(`دخلت الغرفة ${MP.roomCode}! جاهز للقتال 🔥`);
  }

  function respawnPosition() {
    const g = G();
    const S = g.S;
    const ang = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * (ARENA_R * 0.65);
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const gy = Math.max(g.ground(x, z), 0);
    S.p.set(x, gy + 36, z);
    S.yaw = Math.atan2(-x, -z); // Face center of arena
    S.pitch = 0;
    S.roll = 0;
    S.mode = 'fly';
    S.speed = 24;
    S.vy = 0;
    S.stam = 1;
    S.charging = false;
    const at = window.__modes?.spawn();
    if (at) { S.p.set(at.x, at.y, at.z); S.yaw = at.yaw; }
    g.root.visible = true;
  }

  // ===== STAGE 3: Smaller Arena 3D Wall =====
  function ensureArenaWall() {
    if (MP.arenaMesh) { MP.arenaMesh.visible = true; return; }
    const g = G();
    const geo = new g.Cylinder(ARENA_R, ARENA_R, ARENA_MAX_Y + 80, 64, 1, true);
    const mat = new g.MeshBasicMaterial({
      color: new g.Color(0xffb347),
      transparent: true,
      opacity: 0.11,
      side: g.DoubleSide,
      depthWrite: false,
      blending: g.AdditiveBlending,
    });
    const wall = new g.Mesh(geo, mat);
    wall.position.set(0, (ARENA_MAX_Y - 20) / 2, 0);
    g.scene.add(wall);
    MP.arenaMesh = wall;
  }

  // ===== Remote Dragon Cloning & Animation =====
  async function createRemoteVisual(p) {
    if (MP.remotes.has(p.id)) return MP.remotes.get(p.id);
    const g = G();
    const ur = g.ur;
    const dDef = ur[p.dragon] || ur[0];
    const holder = {
      id: p.id, dragonIdx: p.dragon, loading: true,
      root: null, mixer: null, act: null, w: null, winged: false,
      curPos: g.Vec3(p.x || 0, p.y || 20, p.z || 0),
      targetPos: g.Vec3(p.x || 0, p.y || 20, p.z || 0),
      curYaw: p.yaw || 0, targetYaw: p.yaw || 0,
      targetPitch: p.pitch || 0, targetRoll: p.roll || 0,
      targetMode: p.mode || 'fly', targetSpeed: p.speed || 0,
      marker: null,
    };

    // Create 2D floating enemy marker (red arrow + name + HP bar)
    const mk = document.createElement('div');
    mk.className = 'mp-mk';
    mk.innerHTML = `<div class="mp-mk-name">${esc(p.name)}</div><div class="mp-mk-hp">${'<i></i>'.repeat(MAX_HP)}</div><div class="mp-mk-arrow">▼</div><div class="mp-mk-dist"></div>`;
    MP.ui.markers.appendChild(mk);
    holder.marker = mk;
    MP.remotes.set(p.id, holder);

    try {
      const b64 = window.MODELS[dDef.model || dDef.key];
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const loader = new g.GLTFLoader();
      const gltf = await loader.parseAsync(arr.buffer, '');
      if (!MP.remotes.has(p.id)) return null; // Left while loading

      gltf.scene.rotation.y = Math.PI;
      gltf.scene.scale.setScalar(dDef.size);
      gltf.scene.traverse(obj => {
        if (obj.isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
          if (dDef.skin) {
            for (const m of [].concat(obj.material)) g.skinFn(m, dDef.skin);
          }
        }
      });

      const root = new g.Group();
      gltf.scene.position.set(0, -g.yn, 0.8);
      root.add(gltf.scene);
      root.position.copy(holder.curPos);
      g.scene.add(root);

      const mixer = new g.Mixer(gltf.scene);
      const act = {};
      for (const name of ['Idle', 'Walk', 'Fly']) {
        const clip = gltf.animations.find(a => a.name === name);
        if (clip) {
          act[name] = mixer.clipAction(clip);
          act[name].enabled = true;
          act[name].paused = false;
          act[name].timeScale = 1;
          act[name].reset().play();
          act[name].setEffectiveWeight(name === 'Fly' ? 1 : 0);
        }
      }
      holder.root = root;
      holder.mixer = mixer;
      holder.act = act;
      holder.w = { Idle: 0, Walk: 0, Fly: 1 };
      holder.loading = false;
    } catch (e) {
      console.warn('Failed to clone remote dragon:', e);
      holder.loading = false;
    }
    return holder;
  }

  function removeRemote(id) {
    const r = MP.remotes.get(id);
    if (!r) return;
    if (r.root) G().scene.remove(r.root);
    if (r.marker) r.marker.remove();
    MP.remotes.delete(id);
  }

  // ===== STAGE 2: Combat, Projectiles, Damage, Respawn & Scoreboard =====
  MP.onLocalFire = function (pos, dir, power, shot, hot, red, k) {
    if (!MP.playing || MP.dead || MP.ended) return;
    const pkt = {
      t: 'fire',
      owner: MP.myId,
      p: [pos.x, pos.y, pos.z],
      v: [dir.x * (105 + G().S.speed), dir.y * (105 + G().S.speed), dir.z * (105 + G().S.speed)],
      power, shot,
      hot: [hot.r, hot.g, hot.b],
      red: [red.r, red.g, red.b],
      k,
    };
    if (MP.isHost) broadcast(pkt);
    else sendToHost(pkt);
  };

  /* used by fx.js when a fire breath touches an enemy */
  MP.hit = function (id) {
    if (!MP.playing || MP.dead || MP.ended) return;
    if (MP.isHost) applyDamage(id, MP.myId);
    else sendToHost({ t: 'hit', victim: id, attacker: MP.myId });
  };

  function spawnRemoteProjectile(pkt) {
    if (pkt.shot === 'breath') { window.__fx?.remoteBreath(pkt.owner); return; }
    const g = G();
    const pos = g.Vec3(pkt.p[0], pkt.p[1], pkt.p[2]);
    const vel = g.Vec3(pkt.v[0], pkt.v[1], pkt.v[2]);
    const hot = new g.Color(pkt.hot[0], pkt.hot[1], pkt.hot[2]);
    const red = new g.Color(pkt.red[0], pkt.red[1], pkt.red[2]);
    // Simple glowing sphere/orb matching element color for crisp performance
    const mesh = new g.Mesh(
      g.makeOrbGeo(),
      new g.MeshBasicMaterial({ color: hot, transparent: true, opacity: 0.9, blending: g.AdditiveBlending, depthWrite: false })
    );
    mesh.scale.setScalar(1.2 + pkt.power * 2.2);
    mesh.position.copy(pos);
    g.scene.add(mesh);
    MP.remoteProjs.push({ owner: pkt.owner, p: pos, v: vel, life: 3.0, power: pkt.power, shot: pkt.shot, hot, red, k: pkt.k, mesh });
  }

  function applyDamage(victimId, attackerId) {
    if (!MP.isHost) return;
    const v = MP.players.get(victimId);
    const a = MP.players.get(attackerId);
    if (!MP.playing || MP.ended || (victimId !== 'boss' && (!v || v.dead))) return;
    if (window.__modes?.damage(victimId, attackerId) || !v) return;

    v.hp = Math.max(0, v.hp - 1);
    if (v.hp === 0) {
      v.dead = true;
      v.resp = RESPAWN_SEC;
      v.respEnd = Date.now() + RESPAWN_SEC * 1000;
      if (a && a.id !== v.id && !window.__modes?.ownScore()) a.score += 1;
      window.__modes?.killed(victimId);
      const newScore = a ? a.score : 0;
      broadcast({ t: 'kill', victim: victimId, attacker: attackerId, score: newScore });
      toast(`🔥 ${a?.name || (attackerId === 'boss' ? 'الوحش' : 'لاعب')} أسقط ${v.name}!`);
      if (victimId === MP.myId) startLocalDeath();
    } else {
      broadcast({ t: 'dmg', victim: victimId, hp: v.hp, attacker: attackerId });
      if (victimId === MP.myId) {
        MP.myHp = v.hp;
        MP.hitFlash = 0.4;
        updateHpHUD();
        G().hc?.('اتضربت! ⚠️');
      }
    }
    renderScoreboard();
  }

  function startLocalDeath() {
    const g = G();
    MP.dead = true;
    MP.myHp = 0;
    MP.respawnLeft = RESPAWN_SEC;
    MP.respawnEnd = Date.now() + RESPAWN_SEC * 1000;
    MP.respawnReqAcc = 0;
    MP.hitFlash = 0.6;
    g.root.visible = false;
    g.S.charging = false;
    g.S.charge = 0;
    g.S.speed = 0;
    g.S.vy = 0;
    if (g.K) for (const k in g.K) g.K[k] = false;
    MP.ui.respawn.style.display = 'flex';
    const cnt = document.getElementById('mp-rcnt');
    if (cnt) cnt.textContent = RESPAWN_SEC;
    updateHpHUD();
  }

  function finishLocalRespawn() {
    MP.dead = false;
    MP.myHp = MAX_HP;
    MP.respawnLeft = 0;
    MP.respawnEnd = 0;
    MP.respawnReqAcc = 0;
    MP.invuln = 2.5;
    MP.ui.respawn.style.display = 'none';
    respawnPosition();
    updateHpHUD();
    G().hc?.('رجعت للمعركة! 🔥');
  }

  function updateHpHUD() {
    if (!MP.ui.hpBar) return;
    const pct = Math.max(0, Math.min(1, MP.myHp / MAX_HP)) * 100;
    MP.ui.hpBar.style.width = pct + '%';
    MP.ui.hpText.textContent = `${MP.myHp}/${MAX_HP}`;
  }

  function renderScoreboard() {
    if (!MP.playing && !MP.ended) return;
    const list = [...MP.players.values()].sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name));
    const cnt = document.getElementById('mp-pcount');
    const rows = document.getElementById('mp-brows');
    const tEl = document.getElementById('mp-timer');
    if (cnt) cnt.textContent = `${list.length} لاعبين`;
    if (tEl) tEl.textContent = fmtTime(MP.timeLeft);
    if (rows) {
      rows.innerHTML = list.map(p => {
        const hpDots = p.dead ? '💀' : ('●'.repeat(p.hp) + '○'.repeat(Math.max(0, MAX_HP - p.hp)));
        return `<div class="mp-brow${p.id === MP.myId ? ' me' : ''}${p.dead ? ' dead' : ''}">
          <span class="mp-bname">${window.__modes?.tag(p) || ''}${p.host ? '👑 ' : ''}${esc(p.name)}</span>
          <span class="mp-bhp">${hpDots}</span>
          <span class="mp-bscore">${p.score}</span>
        </div>`;
      }).join('');
    }
  }

  // ===== STAGE 3: Podium / Final Rankings =====
  function hostReturnToLobby() {
    if (!MP.isHost) return;
    MP.playing = false;
    MP.ended = false;
    MP.dead = false;
    window.__modes?.reset();
    MP.timeLeft = MP.durationMin * 60;
    for (const p of MP.players.values()) {
      p.hp = MAX_HP; p.score = 0; p.dead = false; p.resp = 0; p.respEnd = 0;
      p.ready = !!p.host;
    }
    MP.ui.podium.style.display = 'none';
    MP.ui.respawn.style.display = 'none';
    MP.ui.board.style.display = 'none';
    MP.ui.markers.style.display = 'none';
    if (MP.ui.hpWrap) MP.ui.hpWrap.style.display = 'none';
    broadcast({
      t: 'lobby',
      durationMin: MP.durationMin,
      timeIdx: MP.timeIdx,
      gameSpeed: MP.gameSpeed,
      players: [...MP.players.values()],
    });
    showLobby();
  }

  function showPodium() {
    const list = [...MP.players.values()].sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name));
    const top = [list[0], list[1], list[2]];
    const medals = ['🥇 المركز الأول', '🥈 المركز الثاني', '🥉 المركز الثالث'];
    const classes = ['p1', 'p2', 'p3'];

    const podHtml = top.map((p, i) => p ? `
      <div class="mp-pod ${classes[i]}">
        <div class="medal">${medals[i].split(' ')[0]}</div>
        <div style="font-size:12px;opacity:.85">${medals[i].slice(2)}</div>
        <div class="pname">${esc(p.name)}</div>
        <div class="pscore">${p.score} نقطة</div>
      </div>` : '').join('');

    const restHtml = list.length > 3 ? `
      <div class="mp-pod-rest">${list.slice(3).map((p, i) =>
        `<div class="mp-lrow"><span>${i + 4}. ${esc(p.name)}</span><strong>${p.score} نقطة</strong></div>`
      ).join('')}</div>` : '';

    MP.ui.podium.innerHTML = `<div>
      <h2>${esc(MP.result || '🏆 انتهى الوقت — الترتيب النهائي')}</h2>
      <div class="mp-podium-top">${podHtml}</div>
      ${restHtml}
      <p>
        ${MP.isHost ? '<button class="primary" id="mp-again">🔁 العب تاني</button>' : '<span class="mp-hint">صاحب الغرفة يقدر يبدأ جولة جديدة.</span>'}
        <button id="mp-home-btn">🏠 رجوع للرئيسية</button>
      </p>
    </div>`;
    MP.ui.podium.style.display = 'flex';
    MP.ui.respawn.style.display = 'none';

    const again = MP.ui.podium.querySelector('#mp-again');
    if (again) again.onclick = hostReturnToLobby;
    MP.ui.podium.querySelector('#mp-home-btn').onclick = () => { leaveRoom(); location.reload(); };
  }

  // ===== Per-frame Tick (called from game loop Np) =====
  MP.tick = function (dt) {
    if (!MP.active || !MP.playing) return;
    const g = G();
    const S = g.S;

    // Hit flash fade
    if (MP.hitFlash > 0) {
      MP.hitFlash = Math.max(0, MP.hitFlash - dt);
      MP.ui.flash.style.opacity = String(Math.min(1, MP.hitFlash * 2));
    }

    if (MP.invuln > 0) MP.invuln = Math.max(0, MP.invuln - dt);

    // Local death respawn countdown (wall-clock so background tabs never stall it)
    if (MP.dead) {
      G().S.charging = false;
      G().S.charge = 0;
      G().S.speed = 0;
      G().S.vy = 0;
      MP.respawnLeft = Math.max(0, (MP.respawnEnd - Date.now()) / 1000);
      const cnt = document.getElementById('mp-rcnt');
      if (cnt) cnt.textContent = Math.max(0, Math.ceil(MP.respawnLeft));
      if (MP.respawnLeft <= 0) {
        if (MP.isHost) {
          const me = MP.players.get(MP.myId);
          if (me) { me.dead = false; me.hp = MAX_HP; me.resp = 0; me.respEnd = 0; }
          broadcast({ t: 'respawn', id: MP.myId, hp: MAX_HP });
          finishLocalRespawn();
          renderScoreboard();
        } else {
          MP.respawnReqAcc += dt;
          if (MP.respawnReqAcc >= 0.45) {
            MP.respawnReqAcc = 0;
            sendToHost({ t: 'respawn_req' });
          }
          // Failsafe: if host didn't reply within 2s after timer reached 0, revive locally anyway
          if (Date.now() > MP.respawnEnd + 2000) {
            const me = MP.players.get(MP.myId);
            if (me) { me.dead = false; me.hp = MAX_HP; me.resp = 0; me.respEnd = 0; }
            finishLocalRespawn();
            renderScoreboard();
          }
        }
      }
    }

    // Keep player inside the small arena (radius ARENA_R)
    const dist = Math.hypot(S.p.x, S.p.z);
    const { r: radius, top } = window.__modes?.arena() || { r: ARENA_R, top: ARENA_MAX_Y };
    if (dist > radius - 4) {
      const s = (radius - 4) / dist;
      S.p.x *= s;
      S.p.z *= s;
      // Gently turn toward center when bumping edge
      if (S.mode === 'fly') S.speed = Math.max(S.speed * 0.92, 12);
    }
    if (S.p.y > top && !MP.dead) {
      S.p.y = top;
      S.vy = Math.min(S.vy, 0);
    }

    window.__modes?.tick(dt);
    if (!MP.playing) return;

    // Broadcast own state at ~15 Hz (skip movement spam while dead)
    MP.syncAcc += dt;
    if (!MP.dead && MP.syncAcc >= SYNC_INTERVAL) {
      MP.syncAcc = 0;
      const pkt = {
        t: 'state',
        id: MP.myId,
        x: +S.p.x.toFixed(2), y: +S.p.y.toFixed(2), z: +S.p.z.toFixed(2),
        yaw: +S.yaw.toFixed(3), pitch: +S.pitch.toFixed(3), roll: +S.roll.toFixed(3),
        mode: S.mode, speed: +S.speed.toFixed(1), flap: +S.flap.toFixed(2),
      };
      const me = MP.players.get(MP.myId);
      if (me) Object.assign(me, pkt);
      if (MP.isHost) broadcast(pkt);
      else sendToHost(pkt);
    }

    // Host authoritative timer & respawn safety
    if (MP.isHost && !MP.ended) {
      MP.timeLeft = Math.max(0, MP.timeLeft - dt);
      const now = Date.now();
      for (const p of MP.players.values()) {
        if (p.dead && p.respEnd) {
          p.resp = Math.max(0, (p.respEnd - now) / 1000);
          if (now >= p.respEnd) {
            p.dead = false; p.hp = MAX_HP; p.resp = 0; p.respEnd = 0;
            broadcast({ t: 'respawn', id: p.id, hp: MAX_HP });
            if (p.id === MP.myId) finishLocalRespawn();
            renderScoreboard();
          }
        }
      }
      MP.hostTickAcc += dt;
      if (MP.hostTickAcc >= 0.5) {
        MP.hostTickAcc = 0;
        const tEl = document.getElementById('mp-timer');
        if (tEl) tEl.textContent = fmtTime(MP.timeLeft);
        broadcast({ t: 'tick', timeLeft: MP.timeLeft });
        if (MP.timeLeft <= 0) finishMatch();
      }
    }

    // Update remote dragons & floating enemy arrows
    updateRemotes(dt);

    // Update hit detection: OUR local projectiles hitting remote enemies
    checkLocalHits();

    // Update enemy visual projectiles
    updateRemoteProjectiles(dt);

    // Minimap overlay is invoked directly after Kv() via MP.drawMap()
  };

  function finishMatch() {
    if (!MP.isHost || !MP.playing) return;
    MP.playing = false;
    MP.ended = true;
    MP.result = window.__modes?.winner() || '';
    broadcast({ t: 'end', result: MP.result, players: [...MP.players.values()].map(p => ({ id: p.id, score: p.score })) });
    showPodium();
  }

  function updateRemotes(dt) {
    const g = G();
    const cam = g.cam;
    const W = innerWidth, H = innerHeight;
    const projV = g.Vec3();

    for (const [id, p] of MP.players) {
      if (id === MP.myId) continue;
      if (!MP.remotes.has(id)) createRemoteVisual(p);
      const r = MP.remotes.get(id);
      if (!r) continue;

      r.targetPos.set(p.x || 0, p.y || 20, p.z || 0);
      r.targetYaw = p.yaw || 0;
      r.targetPitch = p.pitch || 0;
      r.targetRoll = p.roll || 0;

      // Smooth interpolation
      const lerp = 1 - Math.exp(-dt * 12);
      r.curPos.lerp(r.targetPos, lerp);
      let dy = r.targetYaw - r.curYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      r.curYaw += dy * lerp;

      if (r.root) {
        r.root.visible = !p.dead;
        r.root.position.copy(r.curPos);
        r.root.rotation.order = 'YXZ';
        r.root.rotation.y = r.curYaw;
        r.root.rotation.x = r.targetPitch;
        r.root.rotation.z = r.targetRoll;
      }

      if (r.mixer && !p.dead) {
        const spd = p.speed || 0;
        const movingGround = Math.abs(spd) > 0.6 || Math.abs(dy) > 0.015;
        const isSwim = p.mode === 'swim';
        const isFly = p.mode === 'fly' || p.mode === 'takeoff' || p.mode === 'climb';
        const anim = isFly ? 'Fly' : (isSwim || movingGround ? 'Walk' : 'Idle');
        for (const k of ['Idle', 'Walk', 'Fly']) {
          if (!r.act[k]) continue;
          r.act[k].enabled = true;
          r.act[k].paused = false;
          const rate = (k === 'Fly' || anim === 'Fly') ? 6 : 8;
          r.w[k] += ((k === anim ? 1 : 0) - r.w[k]) * (1 - Math.exp(-dt * rate));
          r.act[k].setEffectiveWeight(r.w[k]);
        }
        if (r.act.Idle) r.act.Idle.timeScale = 1;
        if (r.act.Walk) {
          const walkV = G().ur[r.dragonIdx]?.m?.walkV || 8;
          r.act.Walk.timeScale = isSwim
            ? 0.55 + Math.abs(spd) * 0.09
            : (Math.abs(spd) > 0.6 ? Math.max(-2.6, Math.min(2.6, spd / walkV)) : 0.7);
        }
        if (r.act.Fly) {
          r.act.Fly.timeScale = anim === 'Fly' ? 0.9 + Math.min(1.1, Math.abs(spd) / 45) : 0;
        }
        r.mixer.update(dt);
      }

      // Project floating enemy marker (red arrow + name + HP)
      const mk = r.marker;
      if (mk) {
        if (p.dead) { mk.style.display = 'none'; continue; }
        projV.set(r.curPos.x, r.curPos.y + 8.5, r.curPos.z);
        const dist = projV.distanceTo(g.S.p);
        projV.project(cam);
        if (projV.z < -1 || projV.z > 1) { mk.style.display = 'none'; continue; }
        const sx = (projV.x * 0.5 + 0.5) * W;
        const sy = (-projV.y * 0.5 + 0.5) * H;
        if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) {
          mk.style.display = 'none'; continue;
        }
        mk.style.display = 'block';
        mk.style.left = sx + 'px';
        mk.style.top = sy + 'px';
        const segs = mk.querySelectorAll('.mp-mk-hp i');
        segs.forEach((s, i) => s.classList.toggle('on', i < p.hp));
        const dEl = mk.querySelector('.mp-mk-dist');
        if (dEl) dEl.textContent = `${Math.round(dist)}م`;
      }
    }
  }

  function checkLocalHits() {
    const g = G();
    const projs = g.projectiles;
    if (!projs || !projs.length) return;

    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      if (pr._mpHit) continue;
      for (const [id, p] of MP.players) {
        if (id === MP.myId || p.dead) continue;
        const r = MP.remotes.get(id);
        const tx = r ? r.curPos.x : p.x;
        const ty = r ? r.curPos.y : p.y;
        const tz = r ? r.curPos.z : p.z;
        const d = Math.hypot(pr.p.x - tx, pr.p.y - ty, pr.p.z - tz);
        if (d < HIT_RADIUS) {
          pr._mpHit = true;
          pr.life = -1; // Triggers native explosion & removal
          if (MP.isHost) applyDamage(id, MP.myId);
          else sendToHost({ t: 'hit', victim: id, attacker: MP.myId });
          break;
        }
      }
    }
  }

  function updateRemoteProjectiles(dt) {
    const g = G();
    for (let i = MP.remoteProjs.length - 1; i >= 0; i--) {
      const rp = MP.remoteProjs[i];
      rp.life -= dt;
      rp.p.addScaledVector(rp.v, dt);
      rp.mesh.position.copy(rp.p);
      const hitGround = rp.p.y < Math.max(g.ground(rp.p.x, rp.p.z), 0);
      const hitMe = !MP.dead && MP.invuln <= 0 && rp.p.distanceTo(g.S.p) < HIT_RADIUS;
      if (hitGround || hitMe || rp.life <= 0) {
        try { g.explode(rp); } catch {}
        g.scene.remove(rp.mesh);
        rp.mesh.material?.dispose();
        MP.remoteProjs.splice(i, 1);
      }
    }
  }

  MP.drawMap = drawMinimapOverlay;
  function drawMinimapOverlay() {
    if (!MP.active || !MP.playing) return;
    const g = G();
    const map = g.map, ctx = g.mapCtx;
    if (!map || !ctx || map.hidden) return;
    const i = map.width, e = 1600, t = i / e;
    const cx = i / 2 + (0 - g.S.p.x) * t;
    const cz = i / 2 + (0 - g.S.p.z) * t;
    ctx.save();
    // Arena boundary ring
    ctx.strokeStyle = '#ffd590cc';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(cx, cz, (window.__modes?.arena().r || ARENA_R) * t, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Enemy dots
    for (const [id, p] of MP.players) {
      if (id === MP.myId || p.dead) continue;
      const px = i / 2 + (p.x - g.S.p.x) * t;
      const pz = i / 2 + (p.z - g.S.p.z) * t;
      ctx.fillStyle = '#ff3b30';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, pz, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function cleanupPeerOnly() {
    if (MP.hbTimer) { clearInterval(MP.hbTimer); MP.hbTimer = null; }
    if (MP.peer) {
      const old = MP.peer; MP.peer = null;
      if (MP.isHost) broadcast({ t: 'closed' }); else sendToHost({ t: 'bye' });
      setTimeout(() => { try { old.destroy(); } catch {} }, 300);   /* let the goodbye leave first */
    }
    MP.conns.clear();
    MP.hostConn = null;
  }

  function leaveRoom() {
    cleanupPeerOnly();
    window.__modes?.clear();
    MP.mode = 'ffa';
    MP.result = '';
    for (const id of [...MP.remotes.keys()]) removeRemote(id);
    for (const rp of MP.remoteProjs) { G().scene.remove(rp.mesh); rp.mesh.material?.dispose(); }
    MP.remoteProjs.length = 0;
    MP.players.clear();
    MP.active = false;
    MP.playing = false;
    MP.ended = false;
    MP.lockDragon = false;
    if (MP.arenaMesh) MP.arenaMesh.visible = false;
    if (MP.ui.hpWrap) MP.ui.hpWrap.style.display = 'none';
    if (MP.ui.board) MP.ui.board.style.display = 'none';
    if (MP.ui.markers) MP.ui.markers.style.display = 'none';
    if (MP.ui.respawn) MP.ui.respawn.style.display = 'none';
    if (MP.ui.podium) MP.ui.podium.style.display = 'none';
    if (MP.ui.badge) MP.ui.badge.style.display = 'none';
    if (MP.ui.hostBtn) MP.ui.hostBtn.style.display = 'none';
    if (MP.ui.hostPanel) MP.ui.hostPanel.style.display = 'none';
    const tbtn = document.getElementById('tbtn'); if (tbtn) tbtn.style.display = '';
    MP.gameSpeed = 1;
    hideModal();
  }

  function applyTime(idx) {
    const i = Math.max(0, Math.min(TIMES.length - 1, Number(idx) || 0));
    MP.timeIdx = i;
    try { G().setTime?.(i); } catch {}
  }

  function syncEnvButtons() {
    document.querySelectorAll('#mp-hp-times button, #mp-lb-times button').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.t) === MP.timeIdx);
    });
    document.querySelectorAll('#mp-hp-speeds button, #mp-lb-speeds button').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.s) === MP.gameSpeed);
    });
  }

  MP.setEnvFromHost = function (timeIdx, gameSpeed) {
    if (!MP.active || !MP.isHost) return;
    const tChanged = typeof timeIdx === 'number' && timeIdx !== MP.timeIdx;
    const sChanged = typeof gameSpeed === 'number' && gameSpeed !== MP.gameSpeed;
    if (typeof timeIdx === 'number') applyTime(timeIdx);
    if (typeof gameSpeed === 'number' && SPEEDS.includes(gameSpeed)) MP.gameSpeed = gameSpeed;
    syncEnvButtons();
    broadcast({ t: 'env', timeIdx: MP.timeIdx, gameSpeed: MP.gameSpeed });
    if (tChanged) toast(`🌤️ غيّرت الوقت إلى: ${TIMES[MP.timeIdx]}`);
    if (sChanged) toast(`⏩ غيّرت سرعة اللعبة إلى: ${MP.gameSpeed}x`);
  };

  MP.leaveRoom = leaveRoom;
  MP.api = {
    broadcast, sendToHost, esc, spawn: spawnRemoteProjectile, damage: applyDamage, finish: finishMatch, board: renderScoreboard,
    say: text => { toast(text); broadcast({ t: 'say', text }); },
    list: renderLobbyList,
    lobby: () => { if (!MP.playing && !MP.ended && MP.ui.modal?.style.display === 'block') showLobby(); },
  };
  MP.loadPeer = loadPeerJS;
  MP.joinCode = code => { ensureUI(); MP.roomCode = code; showSetup(false); };
  MP.unban = uid => MP.banned.delete(uid);
})();
