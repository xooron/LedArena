
(function () {
  'use strict';
  const USERS_KEY = 'ledokol_users';
  const SESSION_KEY = 'ledokol_session';
  const DM_KEY = 'ledokol_dm';
  const REPORTS_KEY = 'ledokol_reports';
  const $ = (id) => document.getElementById(id);

  const MIN = 60 * 1000;
  const NICK_COOLDOWN = 30 * 24 * 60 * MIN;
  const LOBBY_SECONDS = 180;
  const CONFIRM_SECONDS = 15;
  const LEVELS = [0, 500, 800, 1100, 1400, 1700, 2000, 2300, 2600, 2900];
  const START_ELO = 300;
  const RING_LEN = 201.06;
  const MODES = {
    2: { total: 4,  title: '2 на 2', desc: 'Напарники' },
    5: { total: 10, title: '5 на 5', desc: 'Матчмейкинг' }
  };
  const BOT_NAMES = ['Viper', 'Ghost_77', 'Kira', 'Rex', 'Moon', 'Atlas', 'Blaze', 'Quill', 'Nyx', 'Echo', 'Frost', 'Zed', 'Ash', 'Onyx'];
  const MAPS = ['Dust II', 'Sandstone', 'Province', 'Hanami', 'Rust'];
  const REPORT_REASONS = ['Читерство', 'Оскорбления или спам', 'Мошенничество', 'Другое'];

  // ----- Утилиты -----
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtLeft(ms) {
    const s = Math.ceil(ms / 1000);
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }
  function fmt(ms) {
    const s = Math.floor(ms / 1000);
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }
  function svgIcon(id, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', cls || 'ic');
    svg.setAttribute('viewBox', '0 0 24 24');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + id);
    svg.appendChild(use);
    return svg;
  }
  function makeEmpty(text) {
    const d = document.createElement('div');
    d.className = 'empty';
    d.textContent = text;
    return d;
  }
  function genId() { return String(10000000 + Math.floor(Math.random() * 89999999)); }
  function readImage(file, size, quality, cb, errCb) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const w = img.width, h = img.height;
        const scale = Math.min(1, size / Math.max(w, h));
        c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cb(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = errCb;
      img.src = reader.result;
    };
    reader.onerror = errCb;
    reader.readAsDataURL(file);
  }
  function fillAvatar(el, avatar, letter) {
    el.textContent = '';
    if (avatar) {
      const img = document.createElement('img');
      img.src = avatar;
      img.alt = '';
      el.appendChild(img);
    } else {
      el.textContent = letter;
    }
  }

  // ----- Хранилище (только в браузере этого устройства) -----
  function loadJSON(key, def) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v == null ? def : v;
    } catch (e) { return def; }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function loadUsers() {
    const u = loadJSON(USERS_KEY, {});
    return u && typeof u === 'object' ? u : {};
  }
  function patchUser(id, patch) {
    const u = loadUsers();
    if (!u[id]) return false;
    Object.assign(u[id], patch);
    return saveJSON(USERS_KEY, u);
  }
  function getSession() {
    try { return localStorage.getItem(SESSION_KEY); } catch (e) { return null; }
  }
  function setSession(id) {
    try {
      if (id) localStorage.setItem(SESSION_KEY, id);
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }


  // ===== SUPABASE =====
  const SUPABASE_URL = 'https://jakgptlgzuzgtdmxiwko.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_lMpCoyJv4cAiiub3QKtcLg_w9kG_PxT';
  const sb = (window.supabase && SUPABASE_URL.indexOf('ВАШ') === -1)
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
  const CL = { seen: {}, seenRef: 0, sentInv: {}, invShown: new Set(), reqSeen: new Set(), dm: {}, uid: null, lobbies: [], members: {}, msgs: {}, reqIn: [], reqOut: [], sig: '' };
  const ERR_RU = {
    'not enough coins': 'Недостаточно монет', 'already owned': 'Уже куплено', 'not owned': 'Сначала купите это в магазине',
    'forbidden': 'Нет прав администратора', 'player not found': 'Игрок не найден', 'already friends': 'Вы уже друзья',
    'already in lobby': 'Вы уже состоите в лобби', 'lobby full': 'Лобби заполнено', 'wrong password': 'Неверный пароль',
    'lobby not found': 'Лобби не найдено', 'not owner': 'Только создатель может удалить лобби', 'not in lobby': 'Вы не в этом лобби',
    'no color credits': 'Нет смен цвета. Купите в магазине', 'icon too big': 'Картинка слишком большая', 'self': 'Нельзя добавить себя',
    'no request': 'Заявка не найдена', 'invites disabled': 'Игрок отключил приглашения в лобби', 'already in party': 'Вы или игрок уже в лобби', 'not friends': 'Это не ваш друг', 'already searching': 'Поиск уже идёт', 'party busy': 'Напарник занят', 'not captain': 'Только капитан может это сделать', 'bad phase': 'Матч ещё не начался', 'not in match': 'Вы не в этом матче', 'not logged in': 'Войдите в аккаунт', 'row-level security': 'Нет доступа'
  };
  function cloudErr(e) {
    const m = (e && e.message) || '';
    for (const k in ERR_RU) if (m.indexOf(k) !== -1) return ERR_RU[k];
    return m || 'Ошибка сервера';
  }
  function authEmail(id) {
    let h = '';
    new TextEncoder().encode(id).forEach(b => { h += b.toString(16).padStart(2, '0'); });
    return 'u' + h + '@ledarena.app';
  }
  function rowToLocal(r) {
    return {
      _cloud: true, acceptInvites: r.accept_party_invites !== false, elo: r.elo | 0, matchesPlayed: r.matches_played | 0, nick: r.nick, avatar: r.avatar || null, banner: r.banner || null, prefix: r.prefix || null,
      verified: !!r.verified, snow: !!r.snow, nickChangedAt: r.nick_changed_at ? Date.parse(r.nick_changed_at) : 0,
      coins: r.coins | 0, frame: r.frame || null,
      owned: { frames: r.owned_frames || [], hideId: !!r.owned_hide_id, icon: !!r.owned_icon },
      hideId: !!r.hide_id, nickColor: r.nick_color || null, colorCredits: r.color_credits | 0, nickIcon: r.nick_icon || null
    };
  }
  function cacheRows(rows) {
    const u = loadUsers();
    rows.forEach(r => {
      if (!r || !r.id) return;
      const cur = u[r.id] || freshAccount();
      const loc = rowToLocal(r);
      loc.stats = Object.assign({}, freshAccount().stats, cur.stats || {}, { matches: loc.matchesPlayed });
      u[r.id] = Object.assign(cur, loc);
      delete u[r.id].password;
    });
    saveJSON(USERS_KEY, u);
  }
  async function fetchProfiles(ids, onlyMissing) {
    if (!sb) return;
    const u = loadUsers();
    ids = Array.from(new Set(ids)).filter(id => id && (!onlyMissing || !(u[id] && u[id]._cloud)));
    if (!ids.length) return;
    const r = await sb.from('profiles').select('*').in('id', ids);
    if (r.data) cacheRows(r.data);
  }
  async function syncMe() {
    const r = await sb.rpc('my_profile');
    if (r.error || !r.data || !r.data.id) return null;
    CL.uid = r.data.user_id;
    cacheRows([r.data]);
    return r.data.id;
  }
  function cloudUpdate(dbPatch) {
    if (!sb || !CL.uid) return;
    sb.from('profiles').update(dbPatch).eq('user_id', CL.uid)
      .then(r => { if (r.error) showToast(cloudErr(r.error), true); });
  }
  function patchUserCloud(id, patch, dbPatch) {
    const ok = patchUser(id, patch);
    cloudUpdate(dbPatch);
    return ok;
  }
  async function rpcProfile(fn, args) {
    const r = await sb.rpc(fn, args);
    if (r.error) { shMsgSay(cloudErr(r.error), true); return null; }
    cacheRows([r.data]);
    return r.data;
  }
  async function findPlayerCloud(q) {
    let r = await sb.from('profiles').select('*').eq('id', q).maybeSingle();
    if (r.data) return r.data;
    const esc = q.replace(/[\\%_]/g, '\\$&');
    r = await sb.from('profiles').select('*').ilike('nick', esc).limit(1);
    return (r.data && r.data[0]) || null;
  }
  async function refreshSocial() {
    if (!sb || !currentId) return;
    const [f, r] = await Promise.all([
      sb.from('friends').select('b').eq('a', currentId),
      sb.from('friend_requests').select('from_id,to_id')
    ]);
    if (f.error || r.error) return;
    const friends = f.data.map(x => x.b);
    CL.reqIn = r.data.filter(x => x.to_id === currentId).map(x => x.from_id);
    CL.reqOut = r.data.filter(x => x.from_id === currentId).map(x => x.to_id);
    await fetchProfiles(friends.concat(CL.reqIn, CL.reqOut), true);
    const sr = await sb.from('profiles').select('id,last_seen,elo').in('id', friends.concat([currentId]));
    if (!sr.error && sr.data) {
      const seen = {}; let ref = 0; const uu = loadUsers();
      sr.data.forEach(x => {
        const t = Date.parse(x.last_seen) || 0;
        seen[x.id] = t; if (t > ref) ref = t;
        if (x.id !== currentId && uu[x.id]) uu[x.id].elo = x.elo;
      });
      CL.seen = seen; CL.seenRef = ref; saveJSON(USERS_KEY, uu);
    }
    CL.reqIn.forEach(id => {
      if (CL.reqSeen.has(id)) return;
      CL.reqSeen.add(id);
      const f = getProfile(id);
      showToast((f ? f.nick : 'Игрок') + ' хочет добавить вас в друзья', false);
    });
    patchUser(currentId, { friends: friends });
    refreshFriendsCount();
  }
  async function refreshLobbies() {
    if (!sb) return;
    const [l, m] = await Promise.all([
      sb.from('lobbies').select('id,owner_id,name,max_players,has_password,created_at').order('created_at', { ascending: false }),
      sb.from('lobby_members').select('lobby_id,player_id')
    ]);
    if (l.error || m.error) return;
    const mem = {};
    m.data.forEach(x => { (mem[x.lobby_id] = mem[x.lobby_id] || []).push(x.player_id); });
    await fetchProfiles(l.data.map(x => x.owner_id).concat(m.data.map(x => x.player_id)), true);
    CL.lobbies = l.data.map(x => {
      const o = getProfile(x.owner_id);
      return { id: x.id, name: x.name, owner: x.owner_id, ownerNick: o ? o.nick : 'Игрок', max: x.max_players,
        password: x.has_password ? true : null, members: mem[x.id] || [], createdAt: Date.parse(x.created_at) };
    });
  }
  async function refreshRoomMsgs() {
    if (!sb || !roomId) return;
    const rid = roomId;
    const arr = CL.msgs[rid] || [];
    const last = arr.length ? arr[arr.length - 1].id : 0;
    let q = sb.from('lobby_messages').select('id,player_id,body,photo').eq('lobby_id', rid);
    q = last ? q.gt('id', last).order('id', { ascending: true }) : q.order('id', { ascending: false }).limit(60);
    const r = await q;
    if (r.error) return;
    const rows = last ? r.data : r.data.slice().reverse();
    await fetchProfiles(rows.map(x => x.player_id), true);
    CL.msgs[rid] = arr.concat(rows.map(x => {
      const p = getProfile(x.player_id);
      return { id: x.id, uid: x.player_id, nick: p ? p.nick : 'Игрок', text: x.body, img: x.photo };
    })).slice(-60);
  }
  async function pollCloud() {
    if (!sb || !currentId) return;
    await refreshSocial();
    await refreshParty();
    if (!$('friendsPage').classList.contains('hidden')) renderFriends();
    const lobbyOpen = !$('lobbyPage').classList.contains('hidden');
    if (!lobbyOpen && !roomId) return;
    await refreshLobbies();
    if (roomId) await refreshRoomMsgs();
    const sig = JSON.stringify([CL.lobbies, (CL.msgs[roomId] || []).map(m => m.id)]);
    if (sig === CL.sig) return;
    CL.sig = sig;
    if (roomId) renderRoom(); else renderLobbyList();
  }
  function afterLogin() { if (sb) sb.rpc('ping').then(() => {}); refreshSocial(); refreshParty(); refreshLobbies(); }

  function freshAccount() {
    return {
      elo: START_ELO, avatar: null, nickChangedAt: 0, blockedUntil: 0, warns: 0,
      stats: { rating: 0, kills: 0, deaths: 0, damage: 0, matches: 0 },
      history: [], maps: [], friends: [], invites: [], party: null
    };
  }

  // Старые демо-данные из прошлых версий
  function stripDemo(u) {
    if (u.stats && u.stats.kills === 412 && u.stats.deaths === 330) {
      Object.assign(u, { stats: freshAccount().stats, history: [], maps: [] });
    }
    return u;
  }

  function getProfile(id) {
    const raw = loadUsers()[id];
    if (!raw) return null;
    const u = stripDemo(raw);
    const f = freshAccount();
    return {
      id: id,
      nick: typeof u.nick === 'string' && u.nick ? u.nick : id,
      elo: typeof u.elo === 'number' ? Math.max(0, u.elo) : f.elo,
      avatar: typeof u.avatar === 'string' ? u.avatar : null,
      nickChangedAt: typeof u.nickChangedAt === 'number' ? u.nickChangedAt : 0,
      blockedUntil: typeof u.blockedUntil === 'number' ? u.blockedUntil : 0,
      warns: typeof u.warns === 'number' ? u.warns : 0,
      stats: Object.assign({}, f.stats, u.stats || {}),
      history: Array.isArray(u.history) ? u.history : [],
      maps: Array.isArray(u.maps) ? u.maps : [],
      friends: Array.isArray(u.friends) ? u.friends : [],
      invites: Array.isArray(u.invites) ? u.invites : [],
      party: typeof u.party === 'string' ? u.party : null,
      banner: typeof u.banner === 'string' ? u.banner : null,
      snow: !!u.snow,
      verified: !!u.verified,
      prefix: typeof u.prefix === 'string' ? u.prefix : null,
      coins: Number.isFinite(u.coins) ? Math.max(0, Math.floor(u.coins)) : 0,
      frame: typeof u.frame === 'string' ? u.frame : null,
      owned: { frames: Array.isArray(u.owned && u.owned.frames) ? u.owned.frames : [], hideId: !!(u.owned && u.owned.hideId), icon: !!(u.owned && u.owned.icon) },
      nickColor: typeof u.nickColor === 'string' ? u.nickColor : null,
      colorCredits: Number.isFinite(u.colorCredits) ? Math.max(0, Math.floor(u.colorCredits)) : 0,
      hideId: !!u.hideId,
      nickIcon: u.nickIcon && typeof u.nickIcon === 'object' ? u.nickIcon : null
    };
  }

  function findAccountByQuery(q) {
    const users = loadUsers();
    const needle = q.trim().toLowerCase();
    if (!needle) return null;
    if (users[q.trim()]) return q.trim();
    for (const id of Object.keys(users)) {
      const nick = typeof users[id].nick === 'string' ? users[id].nick : id;
      if (nick.toLowerCase() === needle) return id;
    }
    return null;
  }

  // ----- Уровни -----
  function levelInfo(elo) {
    let lvl = 1;
    for (let i = 0; i < LEVELS.length; i++) if (elo >= LEVELS[i]) lvl = i + 1;
    if (lvl >= LEVELS.length) return { lvl: LEVELS.length, pct: 100, need: 0, max: true };
    const start = LEVELS[lvl - 1], next = LEVELS[lvl];
    const pct = Math.max(0, Math.min(100, (elo - start) / (next - start) * 100));
    return { lvl: lvl, pct: pct, need: Math.max(0, next - elo), max: false };
  }

  function countUp(el, to, decimals, duration) {
    const start = performance.now(), dur = duration || 900;
    function step(now) {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = (to * eased).toFixed(decimals || 0);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // Общий рендер профиля: используется и в своём профиле, и в профиле игрока
  const OWN_IDS = { ring: 'lvlRing', num: 'lvlNum', elo: 'eloVal', fill: 'lvlFill', cap: 'lvlCap',
    rating: 'stRating', kd: 'stKd', avg: 'stAvg', hist: 'histList', maps: 'mapList' };
  const USER_IDS = { ring: 'uRing', num: 'uLvlNum', elo: 'uElo', fill: 'uFill', cap: 'uCap',
    rating: 'uRating', kd: 'uKd', avg: 'uAvg', hist: 'uHist', maps: 'uMaps' };

  function renderPrefix(el, prefix) {
    el.textContent = prefix || '';
    el.classList.toggle('hidden', !prefix);
  }

  // Цвет шкалы уровня: 1–3 зелёный, 4–6 оранжевый, 7–10 красный
  function levelColor(lvl) {
    if (lvl <= 3) return '#3ddc84';
    if (lvl <= 6) return '#7fd8ff';
    return '#ff4d4d';
  }

  function renderProfileBlock(p, ids) {
    const L = levelInfo(p.elo);
    $(ids.num).textContent = L.lvl;
    countUp($(ids.elo), p.elo, 0, 1000);
    $(ids.cap).textContent = L.max ? 'Максимальный уровень' : 'До уровня ' + (L.lvl + 1) + ': ' + L.need + ' elo';
    const fill = $(ids.fill);
    fill.style.width = '0%';
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = L.pct + '%'; }));
    const ring = $(ids.ring);
    ring.style.stroke = levelColor(L.lvl);
    ring.style.strokeDashoffset = String(RING_LEN);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ring.style.strokeDashoffset = String(RING_LEN * (1 - L.pct / 100));
    }));

    const s = p.stats;
    const kd = s.deaths > 0 ? s.kills / s.deaths : s.kills;
    const avg = s.matches > 0 ? Math.round(s.damage / s.matches) : 0;
    countUp($(ids.rating), s.rating, 0, 1000);
    countUp($(ids.kd), kd, 2, 1000);
    countUp($(ids.avg), avg, 0, 1000);

    const hist = $(ids.hist);
    hist.textContent = '';
    if (!p.history.length) {
      hist.appendChild(makeEmpty('Пока нет матчей'));
    } else {
      p.history.forEach(m => {
        const row = document.createElement('div');
        row.className = 'match' + (m.win ? '' : ' loss');
        const main = document.createElement('div');
        main.className = 'm-main';
        const map = document.createElement('div');
        map.className = 'm-map';
        map.textContent = m.map;
        const meta = document.createElement('div');
        meta.className = 'm-meta';
        meta.textContent = (m.win ? 'Победа' : 'Поражение') + (m.pending ? ' · на проверке' : ' · K/D ' + m.kills + '/' + m.deaths);
        main.appendChild(map);
        main.appendChild(meta);
        const right = document.createElement('div');
        right.className = 'm-right';
        const score = document.createElement('div');
        score.className = 'm-score';
        score.textContent = m.score;
        const delta = document.createElement('div');
        delta.className = 'm-delta ' + (m.delta >= 0 ? 'pos' : 'neg');
        delta.textContent = (m.delta >= 0 ? '+' : '') + m.delta + ' elo';
        right.appendChild(score);
        right.appendChild(delta);
        row.appendChild(main);
        row.appendChild(right);
        hist.appendChild(row);
      });
    }

    const maps = $(ids.maps);
    maps.textContent = '';
    if (!p.maps.length) {
      maps.appendChild(makeEmpty('Карты появятся после первых матчей'));
    } else {
      const sorted = p.maps.slice().sort((a, b) => b.games - a.games);
      const max = sorted[0].games || 1;
      const total = sorted.reduce((sum, m) => sum + m.games, 0) || 1;
      sorted.forEach(m => {
        const row = document.createElement('div');
        row.className = 'map-row';
        const head = document.createElement('div');
        head.className = 'map-head';
        const name = document.createElement('span');
        name.textContent = m.name;
        const cnt = document.createElement('small');
        cnt.textContent = m.games + ' игр · ' + Math.round(m.games / total * 100) + '%';
        head.appendChild(name);
        head.appendChild(cnt);
        const bar = document.createElement('div');
        bar.className = 'mbar';
        const fillBar = document.createElement('i');
        bar.appendChild(fillBar);
        row.appendChild(head);
        row.appendChild(bar);
        maps.appendChild(row);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          fillBar.style.width = (m.games / max * 100) + '%';
        }));
      });
    }
  }

  // ===== БАННЕР И СНЕГ =====
  function renderBanner(el, banner) {
    if (!el) return;
    if (banner) {
      el.style.backgroundImage = 'url("' + banner + '")';
      el.classList.remove('hidden');
    } else {
      el.style.backgroundImage = '';
      el.classList.add('hidden');
    }
  }

  const SNOW = { ctx: null, flakes: [], raf: null, last: 0, t: 0, on: false, w: 0, h: 0, stopTimer: null };

  function newFlake(anywhere) {
    return {
      bx: Math.random() * SNOW.w,
      x: 0,
      y: anywhere ? Math.random() * SNOW.h : -10,
      r: 0.8 + Math.random() * 2.2,
      vy: 25 + Math.random() * 45,
      amp: 6 + Math.random() * 16,
      sp: 0.5 + Math.random() * 0.9,
      ph: Math.random() * Math.PI * 2,
      a: 0.35 + Math.random() * 0.55
    };
  }

  function snowResize() {
    const c = $('snowCanvas');
    const w = window.innerWidth, h = window.innerHeight;
    c.width = w; c.height = h;
    SNOW.w = w; SNOW.h = h;
    const n = Math.max(40, Math.min(130, Math.round(w * h / 9000)));
    SNOW.flakes = [];
    for (let i = 0; i < n; i++) SNOW.flakes.push(newFlake(true));
  }

  function snowFrame(now) {
    if (!SNOW.ctx) return;
    const dt = Math.min(0.05, (now - SNOW.last) / 1000);
    SNOW.last = now;
    SNOW.t += dt;
    const ctx = SNOW.ctx;
    ctx.clearRect(0, 0, SNOW.w, SNOW.h);
    ctx.fillStyle = '#ffffff';
    SNOW.flakes.forEach(f => {
      f.y += f.vy * dt;
      f.x = f.bx + Math.sin(SNOW.t * f.sp + f.ph) * f.amp;
      if (f.y > SNOW.h + 5) Object.assign(f, newFlake(false));
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    SNOW.raf = requestAnimationFrame(snowFrame);
  }

  function snowStart() {
    const c = $('snowCanvas');
    if (!SNOW.ctx) SNOW.ctx = c.getContext('2d');
    clearTimeout(SNOW.stopTimer); SNOW.stopTimer = null;
    if (SNOW.on) return;
    SNOW.on = true;
    snowResize();
    c.classList.remove('hidden');
    c.style.opacity = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => { c.style.opacity = '1'; }));
    SNOW.last = performance.now();
    if (!SNOW.raf) SNOW.raf = requestAnimationFrame(snowFrame);
  }

  // Плавно гасим снег, затем останавливаем анимацию
  function snowStop() {
    if (!SNOW.on) return;
    SNOW.on = false;
    const c = $('snowCanvas');
    c.style.opacity = '0';
    SNOW.stopTimer = setTimeout(() => {
      if (SNOW.on) return;
      cancelAnimationFrame(SNOW.raf);
      SNOW.raf = null;
      if (SNOW.ctx) SNOW.ctx.clearRect(0, 0, SNOW.w, SNOW.h);
      c.classList.add('hidden');
    }, 1450);
  }

  function applySnow(on) { if (on) snowStart(); else snowStop(); }

  let currentId = null;
  let playMode = 2;
  let authMode = 'login';

  const auth = $('auth'), app = $('app');
  const form = $('authForm'), uid = $('uid'), nickInput = $('nick'), pwd = $('pwd'), pwd2 = $('pwd2');
  const authTitle = $('authTitle'), authBtn = $('authBtn'), toggle = $('toggleMode');
  const nickWrap = $('nickWrap'), confirmWrap = $('confirmWrap');
  const errBox = $('authError'), authCard = $('authCard');

  function updateHeader() {
    const p = currentId && getProfile(currentId);
    if (!p) return;
    fillAvatar($('avatar'), p.avatar, p.nick.charAt(0).toUpperCase());
    $('coinVal').textContent = Number(p.coins || 0).toLocaleString('ru-RU');
  }

  // ----- Вход / регистрация -----
  function fail(msg) {
    errBox.textContent = msg;
    authCard.classList.remove('shake');
    void authCard.offsetWidth;
    authCard.classList.add('shake');
  }

  function setAuthMode(m) {
    authMode = m;
    errBox.textContent = '';
    const reg = m === 'register';
    authTitle.textContent = reg ? 'Новый игрок' : 'С возвращением';
    authBtn.textContent = reg ? 'СОЗДАТЬ АККАУНТ' : 'В АРЕНУ';
    toggle.textContent = reg ? 'Уже в арене? Войти' : 'Ещё нет аккаунта? Создать';
    nickWrap.classList.toggle('hidden', !reg);
    confirmWrap.classList.toggle('hidden', !reg);
    pwd.setAttribute('autocomplete', reg ? 'new-password' : 'current-password');
  }

  toggle.addEventListener('click', () => {
    pwd2.value = '';
    setAuthMode(authMode === 'login' ? 'register' : 'login');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = uid.value.trim();
    const password = pwd.value;
    errBox.textContent = '';
    if (!sb) return fail('Supabase не настроен: впишите SUPABASE_URL и SUPABASE_KEY в index.html');
    if (!id) return fail('Введите ID');
    if (!password) return fail('Введите пароль');
    authBtn.disabled = true;
    try {
      if (authMode === 'register') {
        if (id.length < 3) return fail('ID должен быть не короче 3 символов');
        if (id.length > 24) return fail('ID не длиннее 24 символов');
        if (password.length < 6) return fail('Пароль должен быть не короче 6 символов');
        if (password !== pwd2.value) return fail('Пароли не совпадают');
        const nick = nickInput.value.trim().slice(0, 20) || id.slice(0, 20);
        if (nick.length < 3) return fail('Ник: от 3 до 20 символов');
        const r = await sb.auth.signUp({ email: authEmail(id), password: password, options: { data: { player_id: id, nick: nick } } });
        if (r.error) return fail(/database|registered|exists/i.test(r.error.message) ? 'Такой ID уже занят' : cloudErr(r.error));
        if (!r.data.session) return fail('В Supabase отключите Confirm email (Authentication → Providers → Email)');
      } else {
        const r = await sb.auth.signInWithPassword({ email: authEmail(id), password: password });
        if (r.error) return fail('Неверный ID или пароль');
      }
      const pid = await syncMe();
      if (!pid) return fail('Профиль не найден в базе');
      setSession(pid);
      openApp(pid);
      afterLogin();
      form.reset();
      setAuthMode(authMode);
    } catch (err) {
      fail('Нет связи с сервером');
    } finally {
      authBtn.disabled = false;
    }
  });

  // ----- Приложение -----
  function openApp(id) {
    currentId = id;
    auth.classList.add('hidden');
    app.classList.remove('hidden');
    updateHeader();
    applySnow(!!getProfile(id).snow);
    showTab('play');
  }

  function showTab(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    const scr = document.getElementById('scr-' + name);
    if (scr) scr.classList.add('active');
    const btn = document.querySelector('nav button[data-tab="' + name + '"]');
    if (btn) btn.classList.add('active');
    document.querySelector('main').scrollTop = 0;
    if (name === 'play') { renderParty(); refreshBlock(); }
    if (name === 'play') refreshFriendsCount();
    if (name === 'shop') renderShop();
    if (name === 'leaders') loadLeaders();
    if (name === 'profile') { renderProfile(); refreshFriendsCount(); }
  }


  // ===== ЛИДЕРЫ =====
  const LD = { busy: false, avatars: {} };
  function ldAvatar(id, nick, avatarKey) {
    const av = mkEl('div', 'ld-av');
    av.dataset.pid = id;
    fillAvatar(av, LD.avatars[id] || null, (nick || '?').charAt(0).toUpperCase());
    return av;
  }
  function ldFmt(n) { return Number(n || 0).toLocaleString('ru-RU'); }
  function ldOpen(id, nick) { if (id !== currentId) openUserPage(id, nick, false); }

  function ldPodium(row, place) {
    const d = mkEl('div', 'ld-p p' + place);
    const w = mkEl('div', 'ld-avw');
    if (place === 1) w.appendChild(svgIcon('i-crown', 'ld-crown'));
    w.appendChild(ldAvatar(row.id, row.nick));
    w.appendChild(mkEl('div', 'ld-medal', String(place)));
    d.appendChild(w);
    const n = mkEl('div', 'ld-pn', row.nick);
    if (row.nick_color) n.style.color = row.nick_color;
    d.appendChild(n);
    const e = mkEl('div', 'ld-pe', ldFmt(row.elo));
    e.appendChild(mkEl('small', '', 'elo'));
    d.appendChild(e);
    d.addEventListener('click', () => ldOpen(row.id, row.nick));
    return d;
  }

  function ldRow(row, place, cls) {
    const r = mkEl('div', 'ld-row' + (cls ? ' ' + cls : '') + (row.id === currentId ? ' me' : ''));
    r.appendChild(ldAvatar(row.id, row.nick));
    const n = mkEl('div', 'ld-nick', row.nick + (row.id === currentId ? ' (вы)' : ''));
    if (row.nick_color) n.style.color = row.nick_color;
    r.appendChild(n);
    const e = mkEl('div', 'ld-elo', ldFmt(row.elo));
    e.appendChild(mkEl('small', '', 'elo'));
    r.appendChild(e);
    r.appendChild(mkEl('div', 'ld-rank', place));
    r.addEventListener('click', () => ldOpen(row.id, row.nick));
    return r;
  }

  async function loadLeaders() {
    const box = $('ldBody');
    if (!box || !sb || !currentId || LD.busy) return;
    LD.busy = true;
    try {
      const r = await sb.from('profiles').select('id,nick,elo,nick_color')
        .order('elo', { ascending: false }).order('created_at', { ascending: true }).limit(200);
      if (r.error) { box.textContent = ''; box.appendChild(makeEmpty('Не удалось загрузить рейтинг')); return; }
      const rows = r.data;
      const me = getProfile(currentId);
      const idx = rows.findIndex(x => x.id === currentId);
      let myPlace;
      if (idx !== -1) myPlace = idx + 1;
      else {
        const c = await sb.from('profiles').select('id', { count: 'exact', head: true }).gt('elo', me.elo);
        myPlace = (c.count || 0) + 1;
      }
      box.textContent = '';
      if (!rows.length) { box.appendChild(makeEmpty('Пока нет игроков')); return; }
      const pod = mkEl('div', 'ld-pod');
      rows.slice(0, 3).forEach((row, i) => pod.appendChild(ldPodium(row, i + 1)));
      box.appendChild(pod);
      rows.slice(3).forEach((row, i) => box.appendChild(ldRow(row, i + 4)));
      const meRow = idx !== -1 ? rows[idx] : { id: currentId, nick: me.nick, elo: me.elo, nick_color: me.nickColor };
      box.appendChild(ldRow(meRow, myPlace, 'ld-me'));
      loadLeaderAvatars(rows.map(x => x.id).concat(idx === -1 ? [currentId] : []));
    } catch (e) {
    } finally {
      LD.busy = false;
    }
  }

  async function loadLeaderAvatars(ids) {
    const todo = ids.filter(id => !(id in LD.avatars));
    for (let i = 0; i < todo.length; i += 25) {
      const chunk = todo.slice(i, i + 25);
      const r = await sb.from('profiles').select('id,avatar').in('id', chunk);
      if (r.error) return;
      r.data.forEach(x => {
        LD.avatars[x.id] = x.avatar || '';
        if (!x.avatar) return;
        document.querySelectorAll('#ldBody .ld-av[data-pid="' + x.id.replace(/"/g, '') + '"]').forEach(el => {
          fillAvatar(el, x.avatar, '');
        });
      });
    }
  }
  setInterval(() => { if ($('scr-leaders').classList.contains('active')) loadLeaders(); }, 20000);

  // ===== БЛОКИРОВКИ И НАКАЗАНИЯ =====
  function blockedRemaining() {
    const p = currentId && getProfile(currentId);
    if (!p) return 0;
    const rem = p.blockedUntil - Date.now();
    return rem > 0 ? rem : 0;
  }

  function refreshBlock() {
    const rem = blockedRemaining();
    if (rem > 0) {
      $('blockBox').classList.remove('hidden');
      $('blockTime').textContent = fmtLeft(rem);
      $('searchBtn').disabled = true;
    } else {
      $('blockBox').classList.add('hidden');
      $('searchBtn').disabled = false;
    }
  }

  function penalize(n) {
    if (!sb) return;
    sb.rpc('apply_penalty', { p_amount: n }).then(r => {
      if (!r.error && r.data) { cacheRows([r.data]); updateHeader(); if (currentId) renderProfile(); }
    });
  }
  function applyNoAcceptPenalty() {
    const p = getProfile(currentId);
    if (p.warns < 1) {
      patchUser(currentId, { warns: 1 });
      return 'Вы не приняли матч вовремя. Предупреждение 1 из 2. При следующем отказе: блокировка 10 минут и -40 elo.';
    }
    patchUser(currentId, { warns: 0, blockedUntil: Date.now() + 10 * MIN });
    penalize(40);
    return 'Повторный отказ от матча: блокировка 10 минут и -40 elo.';
  }

  function applyLeavePenalty() {
    const p = getProfile(currentId);
    patchUser(currentId, { blockedUntil: Date.now() + 15 * MIN });
  }

  function setNotice(text, bad) {
    const n = $('playNotice');
    n.textContent = text;
    n.className = 'notice' + (bad ? ' bad' : '');
    n.classList.remove('hidden');
  }
  function clearNotice() { $('playNotice').classList.add('hidden'); }

  // ===== ЛОББИ (ДРУЗЬЯ) =====
  $('partyLeave').addEventListener('click', async () => {
    await sb.rpc('party_leave');
    if (M.state === 'searching') { clearMatchTimers(); setPlayState('idle'); }
    await refreshParty();
  });

  // ===== ИГРАТЬ: режимы, поиск, подтверждение =====
  const M = {
    state: 'idle', tick: null, found: null, confirmTick: null, others: [],
    accepted: [], left: 0, startedAt: 0,
    phase: '', players: [], teamA: [], teamB: [], map: '', messages: [], chatTab: 'all',
    lobbyLeft: 0, lobbyTick: null, botCapTimer: null, botFinishTimer: null, isCaptain: false,
    photo: null, result: null, dmWith: null, reportTarget: null, reportReason: null, reportNick: ''
  };

  function clearMatchTimers() {
    clearInterval(M.tick); M.tick = null;
    clearTimeout(M.found); M.found = null;
    clearInterval(M.confirmTick); M.confirmTick = null;
    M.others.forEach(clearTimeout);
    M.others = [];
  }

  function clearLobbyTimers() {
    clearInterval(M.lobbyTick); M.lobbyTick = null;
    clearTimeout(M.botCapTimer); M.botCapTimer = null;
    clearTimeout(M.botFinishTimer); M.botFinishTimer = null;
  }

  function setPlayState(st) {
    M.state = st;
    const busy = st !== 'idle';
    $('heroIdle').classList.toggle('hidden', busy);
    $('heroSearch').classList.toggle('hidden', !busy);
    document.querySelectorAll('.mode-btn').forEach(b => { b.disabled = busy; });
    $('searchSub').textContent = 'Поиск игроков · ' + MODES[playMode].title;
  }

  function selectMode(m) {
    if (M.state !== 'idle') return;
    playMode = m;
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.mode) === m));
    $('modeDesc').textContent = MODES[m].desc;
  }
  document.querySelectorAll('.mode-btn').forEach(b =>
    b.addEventListener('click', () => selectMode(Number(b.dataset.mode))));

  function startSearchUi() {
    if (M.state !== 'idle') return;
    clearNotice();
    setPlayState('searching');
    M.startedAt = Date.now();
    $('timer').textContent = '00:00';
    clearInterval(M.tick);
    M.tick = setInterval(() => { $('timer').textContent = fmt(Date.now() - M.startedAt); }, 250);
  }

  async function startSearch() {
    if (M.state !== 'idle' || blockedRemaining() > 0 || !sb) return;
    const r = await sb.rpc('queue_join', { p_mode: playMode });
    if (r.error) return setNotice(cloudErr(r.error), true);
    startSearchUi();
  }

  async function cancelSearch() {
    if (sb) await sb.rpc('queue_leave');
    clearMatchTimers();
    setPlayState('idle');
  }

  $('searchBtn').addEventListener('click', startSearch);
  $('cancelBtn').addEventListener('click', cancelSearch);

  // ----- Окно подтверждения -----
  function buildGrid(total) {
    const grid = $('sqGrid');
    grid.textContent = '';
    grid.style.gridTemplateColumns = total === 4 ? 'repeat(2, 56px)' : 'repeat(5, 1fr)';
    grid.style.justifyContent = 'center';
    grid.style.maxWidth = total === 4 ? '136px' : '100%';
    for (let i = 0; i < total; i++) {
      const sq = document.createElement('div');
      sq.className = 'sq' + (i === 0 ? ' me' : '');
      sq.appendChild(svgIcon('i-user', 'ic'));
      grid.appendChild(sq);
    }
  }

  function updateSquares() {
    const total = M.accepted.length;
    const squares = $('sqGrid').children;
    let n = 0;
    for (let i = 0; i < total; i++) {
      if (M.accepted[i]) n++;
      squares[i].classList.toggle('on', !!M.accepted[i]);
    }
    const count = $('mCount');
    count.textContent = '';
    const b = document.createElement('b');
    b.textContent = n;
    count.append('Приняли ', b, ' из ' + total);
  }

  function updateRing() {
    const frac = Math.max(0, M.left) / CONFIRM_SECONDS;
    $('ringFg').style.strokeDashoffset = String(163.4 * (1 - frac));
    $('ringNum').textContent = Math.max(0, M.left);
  }

  function setConfirmView(view) {
    const st = $('mStatus');
    st.className = 'm-status';
    if (view === 'confirm') {
      st.textContent = 'Подтвердите участие, пока не истёк таймер';
      $('acceptBtn').disabled = false;
      $('acceptBtn').textContent = 'ПРИНЯТЬ';
      $('declineBtn').disabled = false;
      $('mActions').classList.remove('hidden');
    } else {
      st.classList.add('good');
      st.textContent = 'Все игроки готовы. Открываем матч…';
      $('mActions').classList.add('hidden');
    }
  }

  function endMatchLocal() {
    clearMatchTimers();
    clearLobbyTimers();
    M.matchId = null; M.mState = null; M.opening = false; M.pageOpen = false; M.finishing = false;
    M.phase = ''; M.msgLast = 0; M.messages = [];
    $('matchOverlay').classList.add('hidden');
    closeMatchPage();
    setPlayState('idle');
  }

  function orderedPlayers(ms) {
    const me = ms.players.find(p => p.id === currentId);
    return [me].concat(ms.players.filter(p => p.id !== currentId));
  }

  function showConfirm(ms) {
    clearMatchTimers();
    playMode = ms.mode;
    const list = orderedPlayers(ms);
    M.accepted = list.map(p => !!p.accepted);
    M.left = ms.left;
    $('mSub').textContent = MODES[ms.mode].title + ' · ' + list.length + ' игроков';
    buildGrid(list.length);
    updateSquares();
    updateRing();
    setConfirmView('confirm');
    if (M.accepted[0]) {
      $('acceptBtn').disabled = true;
      $('acceptBtn').textContent = 'ОЖИДАНИЕ...';
      $('declineBtn').disabled = true;
    }
    setPlayState('confirm');
    $('matchOverlay').classList.remove('hidden');
    M.confirmTick = setInterval(() => {
      M.left = Math.max(0, M.left - 1);
      updateRing();
    }, 1000);
  }

  function updateConfirm(ms) {
    M.accepted = orderedPlayers(ms).map(p => !!p.accepted);
    M.left = ms.left;
    updateSquares();
    updateRing();
  }

  async function refreshMatchMsgs() {
    if (!sb || !M.matchId || !M.pageOpen) return;
    const r = await sb.rpc('match_msgs', { p_match: M.matchId, p_after: M.msgLast || 0 });
    if (r.error || !r.data || !r.data.length) return;
    r.data.forEach(m => {
      M.msgLast = Math.max(M.msgLast || 0, m.id);
      const p = getProfile(m.from);
      M.messages.push({ from: p ? p.nick : 'Игрок', team: !!m.to_team, mine: m.from === currentId, text: m.text });
    });
    renderChat();
  }

  async function syncMatch() {
    if (!M.matchId) return;
    const r = await sb.rpc('match_state', { p_match: M.matchId });
    if (r.error || !r.data) { endMatchLocal(); return; }
    const ms = r.data;
    const first = !M.mState;
    await fetchProfiles(ms.players.map(p => p.id), !first);
    M.mState = ms;
    const mine = ms.players.find(p => p.id === currentId);
    if (!mine) { endMatchLocal(); return; }

    if (ms.phase === 'confirm') {
      if (M.state !== 'confirm') showConfirm(ms); else updateConfirm(ms);
    } else if (ms.phase === 'lobby' || ms.phase === 'playing') {
      if (!M.opening) {
        M.opening = true;
        const wasConfirm = M.state === 'confirm';
        clearMatchTimers();
        if (wasConfirm) {
          M.accepted = M.accepted.map(() => true);
          updateSquares();
          setConfirmView('ready');
        }
        setPlayState('inmatch');
        setTimeout(() => {
          if (!M.matchId) return;
          $('matchOverlay').classList.add('hidden');
          openMatchPage(M.mState);
        }, wasConfirm ? 1200 : 0);
      } else if (M.pageOpen) {
        if (ms.phase === 'playing' && M.phase === 'lobby') { M.mState = ms; enterPlayingUi(); }
        if (M.phase === 'lobby') { M.lobbyLeft = ms.left; renderTimer(); }
        await refreshMatchMsgs();
      }
    } else if (ms.phase === 'done') {
      if (M.finishing) return;
      M.finishing = true;
      const win = mine.team === ms.winner;
      applyMatchResult(win, M.photo, mine.delta || 0);
      endMatchLocal();
      syncMe().then(() => { updateHeader(); renderProfile(); });
    } else {
      const prev = M.state;
      endMatchLocal();
      if (prev === 'confirm') {
        const msg = mine.accepted ? 'Не все игроки приняли матч. Поиск отменён.' : applyNoAcceptPenalty();
        setNotice(msg, !mine.accepted);
      } else {
        setNotice('Матч отменён: игрок вышел или время ожидания истекло.', true);
      }
      refreshBlock();
      syncMe().then(() => { updateHeader(); renderProfile(); });
    }
  }

  async function matchPoll() {
    if (!sb || !currentId || M.polling) return;
    M.polling = true;
    try {
      if (M.matchId) { await syncMatch(); return; }
      const r = await sb.rpc('queue_status');
      if (r.error || !r.data) return;
      const st = r.data;
      if (st.state === 'searching') {
        if (M.state === 'idle') { selectMode(st.mode); startSearchUi(); }
      } else if (st.state === 'match') {
        M.matchId = st.match; M.mState = null; M.opening = false; M.pageOpen = false; M.finishing = false;
        clearMatchTimers();
        await syncMatch();
      } else if (M.state === 'searching') {
        clearMatchTimers();
        setPlayState('idle');
      }
    } catch (e) {
    } finally {
      M.polling = false;
    }
  }
  setInterval(matchPoll, 2000);

  $('acceptBtn').addEventListener('click', async () => {
    if (!M.matchId) return;
    const r = await sb.rpc('match_accept', { p_match: M.matchId });
    if (r.error) return setNotice(cloudErr(r.error), true);
    M.accepted[0] = true;
    updateSquares();
    $('acceptBtn').disabled = true;
    $('acceptBtn').textContent = 'ОЖИДАНИЕ...';
    $('declineBtn').disabled = true;
  });
  $('declineBtn').addEventListener('click', async () => {
    if (M.matchId) await sb.rpc('match_decline', { p_match: M.matchId });
    const msg = applyNoAcceptPenalty();
    endMatchLocal();
    setNotice(msg, true);
    refreshBlock();
  });

  // ===== СТРАНИЦА МАТЧА =====
  function genBot(used) {
    let nick = pick(BOT_NAMES);
    let n = 1;
    while (used.indexOf(nick) !== -1) { nick = pick(BOT_NAMES) + (n++); }
    used.push(nick);
    return { id: genId(), nick: nick, elo: Math.floor(Math.random() * 290) * 10, avatar: null, bot: true };
  }

  function enterPlayingUi() {
    M.phase = 'playing';
    clearLobbyTimers();
    $('captainOverlay').classList.add('hidden');
    $('openCaptainBtn').classList.add('hidden');
    renderTimer();
    if (M.isCaptain) {
      $('mpStatus').textContent = 'Матч начался. Как капитан, после игры прикрепите фото итогов и завершите матч.';
      $('resultCard').classList.remove('hidden');
    } else {
      $('mpStatus').textContent = 'Матч начался. Капитан завершит матч и прикрепит итоги.';
    }
  }

  function openMatchPage(ms) {
    M.pageOpen = true;
    const players = ms.players.map(pl => {
      const p = getProfile(pl.id);
      return { id: pl.id, nick: p ? p.nick : 'Игрок', elo: p ? p.elo : 0, avatar: p ? p.avatar : null,
        me: pl.id === currentId, cap: !!pl.cap, invited: true, bot: false, team: pl.team };
    });
    M.teamA = players.filter(p => p.team === 0);
    M.teamB = players.filter(p => p.team === 1);
    M.players = players;
    M.isCaptain = players.some(p => p.me && p.cap);
    M.map = ms.map;
    M.phase = ms.phase;
    M.lobbyLeft = ms.left;
    M.photo = null;
    M.result = null;
    M.chatTab = 'all';
    M.messages = [];
    M.msgLast = 0;

    $('mpMode').textContent = MODES[ms.mode].title + ' · ' + players.length + ' игроков';
    $('mapName').textContent = M.map;
    $('resultCard').classList.add('hidden');
    $('photoBox').classList.add('hidden');
    $('resultFile').value = '';
    document.querySelectorAll('.res-btn').forEach(b => b.classList.remove('on'));
    $('finishBtn').disabled = true;
    $('resultMsg').textContent = '';
    $('chatInput').value = '';
    document.querySelectorAll('.ctab').forEach(b => b.classList.toggle('active', b.dataset.chat === 'all'));

    renderTeams();
    renderChat();
    $('matchPage').classList.remove('hidden');
    renderLobbyUI();

    clearLobbyTimers();
    M.lobbyTick = setInterval(() => {
      if (M.phase !== 'lobby') return;
      M.lobbyLeft = Math.max(0, M.lobbyLeft - 1);
      renderTimer();
    }, 1000);

    if (ms.phase === 'playing') {
      enterPlayingUi();
    } else if (M.isCaptain) {
      renderCaptainList();
      $('captainOverlay').classList.remove('hidden');
    } else {
      $('mpStatus').textContent = 'Ожидайте, капитан начнёт матч';
    }
    refreshMatchMsgs();
  }

  function closeMatchPage() {
    clearLobbyTimers();
    $('matchPage').classList.add('hidden');
    $('captainOverlay').classList.add('hidden');
    $('leaveOverlay').classList.add('hidden');
    $('userPage').classList.add('hidden');
    $('reportOverlay').classList.add('hidden');
    $('dmOverlay').classList.add('hidden');
  }

  function renderTimer() {
    const el = $('mpTimer');
    el.textContent = '';
    if (M.phase === 'lobby') {
      el.append('До отмены матча ');
      const b = document.createElement('b');
      b.textContent = fmtLeft(M.lobbyLeft * 1000);
      el.appendChild(b);
    } else if (M.phase === 'playing') {
      el.textContent = 'Матч идёт';
    }
  }

  function renderLobbyUI() {
    renderTimer();
    $('openCaptainBtn').classList.toggle('hidden', !(M.isCaptain && M.phase === 'lobby'));
    if (M.phase === 'lobby') {
      $('mpStatus').textContent = M.isCaptain
        ? 'Вы капитан: пригласите всех игроков в лобби'
        : 'Ожидайте, капитан пригласит игроков и начнёт матч';
    }
  }

  function renderTeams() {
    renderTeam('listA', M.teamA);
    renderTeam('listB', M.teamB);
  }

  function renderTeam(listId, team) {
    const list = $(listId);
    list.textContent = '';
    team.forEach(pl => {
      const row = document.createElement('div');
      row.className = 'pl' + (pl.me ? ' me' : '');

      const av = document.createElement('div');
      av.className = 'pl-av';
      fillAvatar(av, pl.avatar, pl.nick.charAt(0).toUpperCase());

      const info = document.createElement('div');
      info.className = 'pl-info';
      const name = document.createElement('b');
      if (pl.cap) name.appendChild(svgIcon('i-crown', 'cap'));
      const nickSpan = document.createElement('span');
      nickSpan.textContent = pl.nick + (pl.me ? ' (вы)' : '');
      name.appendChild(nickSpan);
      const sub = document.createElement('small');
      sub.textContent = (pl.cap ? 'Капитан · ' : '') + pl.elo + ' elo';
      info.appendChild(name);
      info.appendChild(sub);

      const lvl = document.createElement('div');
      lvl.className = 'lvl-badge';
      lvl.textContent = 'Ур. ' + levelInfo(pl.elo).lvl;

      row.appendChild(av);
      row.appendChild(info);
      row.appendChild(lvl);
      if (!pl.me) row.addEventListener('click', () => openUserPage(pl.id, pl.nick, !!pl.bot));
      list.appendChild(row);
    });
  }

  // Окно капитана
  function renderCaptainList() {
    const list = $('capList');
    list.textContent = '';
    const others = M.players.filter(p => !p.me);
    others.forEach(p => {
      const row = document.createElement('div');
      row.className = 'inv-row';
      const info = document.createElement('div');
      info.className = 'inv-info';
      const b = document.createElement('b');
      b.textContent = p.nick;
      const small = document.createElement('small');
      small.textContent = 'ID: ' + p.id;
      info.appendChild(b);
      info.appendChild(small);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = p.invited ? 'В лобби' : 'Пригласить';
      btn.disabled = !!p.invited;
      btn.addEventListener('click', () => {
        p.invited = true;
        renderCaptainList();
      });
      row.appendChild(info);
      row.appendChild(btn);
      list.appendChild(row);
    });
    const invitedCount = others.filter(p => p.invited).length;
    $('capCount').textContent = 'Приглашено ' + invitedCount + ' из ' + others.length;
    $('capStartBtn').disabled = invitedCount < others.length;
  }

  $('capHideBtn').addEventListener('click', () => $('captainOverlay').classList.add('hidden'));
  $('openCaptainBtn').addEventListener('click', () => {
    renderCaptainList();
    $('captainOverlay').classList.remove('hidden');
  });
  $('capStartBtn').addEventListener('click', () => startMatch());

  // Старт матча. Результат прикрепляет только капитан.
  async function startMatch() {
    if (M.phase !== 'lobby' || !M.matchId) return;
    const r = await sb.rpc('match_start', { p_match: M.matchId });
    if (r.error) return setNotice(cloudErr(r.error), true);
    await syncMatch();
  }

  function cancelLobby() {
    clearLobbyTimers();
    M.phase = '';
    closeMatchPage();
    setPlayState('idle');
    setNotice('Матч отменён: капитан не начал матч в течение 3 минут.', true);
    refreshBlock();
    const me = getProfile(currentId);
    if (me && me.party) {
      patchUser(currentId, { party: null });
      renderParty();
    }
  }

  // Итоги: фото и результат (только капитан)
  $('photoBtn').addEventListener('click', () => $('resultFile').click());
  $('resultFile').addEventListener('change', function () {
    const file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    const msg = $('resultMsg');
    if (!file.type.startsWith('image/')) {
      msg.className = 'pmsg bad';
      msg.textContent = 'Выберите изображение';
      return;
    }
    readImage(file, 720, 0.75, (data) => {
      M.photo = data;
      $('photoPreview').src = data;
      $('photoBox').classList.remove('hidden');
      msg.className = 'pmsg';
      msg.textContent = '';
      updateFinishBtn();
    }, () => {
      msg.className = 'pmsg bad';
      msg.textContent = 'Не удалось открыть изображение';
    });
  });

  document.querySelectorAll('.res-btn').forEach(b => b.addEventListener('click', () => {
    M.result = b.dataset.res;
    document.querySelectorAll('.res-btn').forEach(x => x.classList.toggle('on', x === b));
    updateFinishBtn();
  }));

  function updateFinishBtn() {
    $('finishBtn').disabled = !(M.isCaptain && M.photo && M.result && M.phase === 'playing');
  }

  // Начисление очков: победа +50…+80, поражение -60…-100
  function applyMatchResult(win, photo, delta) {
    clearLobbyTimers();
    const p = getProfile(currentId);
    const map = M.map;
    const stats = Object.assign({}, p.stats, { matches: p.stats.matches + 1 });
    const maps = p.maps.slice();
    const idx = maps.findIndex(m => m.name === map);
    if (idx === -1) maps.push({ name: map, games: 1 });
    else maps[idx] = { name: map, games: maps[idx].games + 1 };
    const history = [{ map: map, win: win, score: '—', kills: null, deaths: null, delta: delta,
      photo: photo, pending: true, at: Date.now() }].concat(p.history);
    patchUser(currentId, {
      stats: stats,
      maps: maps,
      history: history
    });
    M.phase = '';
    M.photo = null;
    M.result = null;
    closeMatchPage();
    setPlayState('idle');
    setNotice('Матч завершён. Результат отправлен на проверку: ' + (delta > 0 ? '+' : '') + delta + ' elo.', !win);
    renderParty();
    refreshBlock();
    updateHeader();
  }

  $('finishBtn').addEventListener('click', async () => {
    if (!M.isCaptain || !M.photo || !M.result || M.phase !== 'playing') return;
    const r = await sb.rpc('match_finish', { p_match: M.matchId, p_win: M.result === 'win' });
    if (r.error) { $('resultMsg').className = 'pmsg bad'; $('resultMsg').textContent = cloudErr(r.error); return; }
    await syncMatch();
  });

  // Выход с матча
  $('leaveBtn').addEventListener('click', () => $('leaveOverlay').classList.remove('hidden'));
  $('stayBtn').addEventListener('click', () => $('leaveOverlay').classList.add('hidden'));
  $('leaveConfirmBtn').addEventListener('click', async () => {
    if (M.matchId) await sb.rpc('match_leave', { p_match: M.matchId });
    applyLeavePenalty();
    endMatchLocal();
    setNotice('Вы вышли с матча. Блокировка 15 минут и -60 elo.', true);
    refreshBlock();
    syncMe().then(() => { updateHeader(); renderProfile(); });
  });

  // Чат матча
  function renderChat() {
    const list = $('chatList');
    list.textContent = '';
    const shown = M.messages.filter(m => M.chatTab === 'all' || m.team);
    if (!shown.length) {
      const empty = document.createElement('div');
      empty.className = 'chat-empty';
      empty.textContent = M.chatTab === 'team' ? 'В командном чате пока пусто' : 'Сообщений пока нет';
      list.appendChild(empty);
      return;
    }
    shown.forEach(m => {
      const d = document.createElement('div');
      d.className = 'msg' + (m.mine ? ' mine' : '');
      const from = document.createElement('b');
      from.textContent = m.from;
      const text = document.createElement('span');
      text.textContent = m.text;
      d.appendChild(from);
      d.appendChild(text);
      list.appendChild(d);
    });
    list.scrollTop = list.scrollHeight;
  }

  document.querySelectorAll('.ctab').forEach(b => b.addEventListener('click', () => {
    M.chatTab = b.dataset.chat;
    document.querySelectorAll('.ctab').forEach(x => x.classList.toggle('active', x === b));
    renderChat();
  }));

  $('chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text || !M.matchId) return;
    $('chatInput').value = '';
    const r = await sb.rpc('match_send', { p_match: M.matchId, p_body: text.slice(0, 200), p_team: M.chatTab === 'team' });
    if (r.error) return showToast(cloudErr(r.error), true);
    await refreshMatchMsgs();
  });


  // ===== ЛОББИ =====
  const LOBBIES_KEY = 'ledokol_lobbies';
  const LOBBY_CHAT_KEY = 'ledokol_lobby_chat';
  // Тестовые лобби: пока нет сервера, видны всем на этом устройстве как примеры
  const DEMO_LOBBIES = [
    { id: 'demo-1', name: 'Тренировка 2 на 2', ownerNick: 'Тестовый игрок', max: 4, password: null, demoCount: 2, demo: true },
    { id: 'demo-2', name: 'Ранги после работы', ownerNick: 'Тестовый игрок 2', max: 10, password: '1234', demoCount: 7, demo: true },
    { id: 'demo-3', name: '5 на 5 без правил', ownerNick: 'Тестовый игрок 3', max: 10, password: null, demoCount: 4, demo: true }
  ];
  let lbFilter = 'all';
  let lbOpenType = 'open';
  let pendingLobbyId = null;
  let roomId = null;
  let micStream = null, micCtx = null, micRaf = null;

  function mkEl(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function lbSay(el, text, bad) {
    el.textContent = text || '';
    el.className = 'pmsg' + (bad ? ' bad' : ' good');
  }
  function userLobbies() { return CL.lobbies; }
  function saveLobbies() { return true; }
  function allLobbies() { return CL.lobbies; }
  function findLobby(id) { return allLobbies().find(l => l.id === id) || null; }
  function lobbyCount(l) { return l.demo ? l.demoCount : (l.members || []).length; }
  function isMember(l) { return !l.demo && !!currentId && (l.members || []).indexOf(currentId) !== -1; }

  function openLobbyList() {
    $('lobbyPage').classList.remove('hidden');
    renderLobbyList();
    refreshLobbies().then(renderLobbyList);
  }

  function renderLobbyList() {
    const list = $('lbList');
    list.textContent = '';
    const q = $('lbSearch').value.trim().toLowerCase();
    const items = allLobbies().filter(l => {
      if (q && l.name.toLowerCase().indexOf(q) === -1) return false;
      if (lbFilter === 'open' && l.password) return false;
      if (lbFilter === 'closed' && !l.password) return false;
      return true;
    });
    $('lbCount').textContent = 'Доступно лобби: ' + items.length;
    if (!items.length) {
      list.appendChild(mkEl('div', 'empty', q ? 'Ничего не найдено по запросу' : 'Лобби пока нет. Создайте первое!'));
      return;
    }
    items.forEach(l => {
      const row = mkEl('div', 'lb-row');
      const info = mkEl('div', 'lb-info');
      const nameRow = mkEl('div', 'lb-name');
      nameRow.appendChild(mkEl('b', '', l.name));
      if (l.demo) nameRow.appendChild(mkEl('span', 'lb-tag', 'демо'));
      if (!l.demo && l.owner === currentId) nameRow.appendChild(mkEl('span', 'lb-tag mine', 'моё'));
      info.appendChild(nameRow);
      info.appendChild(mkEl('small', '', 'Создатель: ' + l.ownerNick + ' · ' + lobbyCount(l) + '/' + l.max));
      const full = !isMember(l) && lobbyCount(l) >= l.max;
      const badge = mkEl('span', 'lb-badge' + (full ? ' full' : (l.password ? ' lock' : '')), full ? 'Заполнено' : (l.password ? 'С паролем' : 'Открыто'));
      const btn = mkEl('button', 'btn-small lb-join' + (full ? ' full' : ''), full ? 'Переполнено' : 'Войти');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (full) {
          row.classList.remove('shake');
          void row.offsetWidth;
          row.classList.add('shake');
          return lbSay($('lbMsg'), 'Лобби переполнено: свободных мест нет', true);
        }
        joinLobby(l.id);
      });
      row.appendChild(info);
      row.appendChild(badge);
      row.appendChild(btn);
      list.appendChild(row);
    });
  }

  function joinLobby(id) {
    const l = findLobby(id);
    if (!l) return lbSay($('lbMsg'), 'Лобби не найдено', true);
    if (!isMember(l) && lobbyCount(l) >= l.max) return lbSay($('lbMsg'), 'Лобби заполнено', true);
    if (!isMember(l) && l.password) {
      pendingLobbyId = id;
      $('lbJoinName').textContent = l.name;
      $('lbJoinPass').value = '';
      lbSay($('lbJoinMsg'), '');
      $('lbPassOverlay').classList.remove('hidden');
      setTimeout(() => $('lbJoinPass').focus(), 50);
      return;
    }
    doJoin(id, null);
  }

  async function doJoin(id, pass) {
    const r = await sb.rpc('join_lobby', { p_lobby: id, p_password: pass });
    if (r.error) {
      const el = $('lbPassOverlay').classList.contains('hidden') ? $('lbMsg') : $('lbJoinMsg');
      return lbSay(el, cloudErr(r.error), true);
    }
    pendingLobbyId = null;
    await refreshLobbies();
    enterRoom(id);
  }

  function enterRoom(id) {
    const l = findLobby(id);
    if (!l) return;
    roomId = id;
    delete CL.msgs[id];
    CL.sig = '';
    $('lbPassOverlay').classList.add('hidden');
    $('lobbyPage').classList.add('hidden');
    $('lbSheet').classList.remove('open');
    $('lbRoom').classList.remove('hidden');
    renderRoom();
    refreshRoomMsgs().then(renderRoomChat);
  }

  function leaveRoom() {
    stopMic();
    $('lbSheet').classList.remove('open');
    const l = findLobby(roomId);
    if (l && isMember(l) && l.owner !== currentId) {
      sb.rpc('leave_lobby', { p_lobby: roomId }).then(() => refreshLobbies().then(() => {
        if (!roomId) renderLobbyList();
      }));
    }
    roomId = null;
    $('lbRoom').classList.add('hidden');
    $('lobbyPage').classList.remove('hidden');
    renderLobbyList();
  }

  const LB_COLORS = ['#7fd8ff', '#bfeeff', '#4fb8ea', '#9fe4ff', '#2a86c0', '#d6f3ff', '#6fc8f2', '#e6f8ff', '#3fa6dc', '#a8e6ff'];
  function lbTile(opts) {
    const t = mkEl('div', 'lb-tile' + (opts.me ? ' me' : ''));
    const av = mkEl('div', 'lb-tav');
    if (opts.avatar) {
      const img = document.createElement('img'); img.src = opts.avatar; img.alt = ''; av.appendChild(img);
    } else {
      av.textContent = (opts.nick || '?').charAt(0).toUpperCase();
      av.style.color = opts.color || '#bfeeff';
    }
    t.appendChild(av);
    const body = mkEl('div', 'lb-tbody');
    const nick = mkEl('div', 'lb-tnick');
    if (opts.prefix) nick.appendChild(mkEl('span', 'prefix', opts.prefix));
    const nm = mkEl('span', 'lb-nm');
    nm.appendChild(mkEl('span', '', opts.nick));
    if (opts.verified && opts.verifySrc) {
      const v = document.createElement('img'); v.className = 'vbadge'; v.src = opts.verifySrc; v.alt = 'Проверен'; nm.appendChild(v);
    }
    nick.appendChild(nm);
    body.appendChild(nick);
    body.appendChild(mkEl('div', 'lb-role' + (opts.owner ? ' owner' : ''), (opts.owner ? '★ ' : '') + opts.role));
    t.appendChild(body);
    if (opts.id && !opts.me) { t.style.cursor = 'pointer'; t.addEventListener('click', () => openUserPage(opts.id, opts.nick, false)); }
    return t;
  }
  function renderRoom() {
    const l = findLobby(roomId);
    if (!l) { leaveRoom(); return; }
    $('lbRoomName').textContent = l.name;
    $('lbHeroName').textContent = l.name;
    const pills = $('lbRoomInfo');
    pills.textContent = '';
    pills.appendChild(mkEl('span', 'lb-pill ' + (l.password ? 'lock' : 'acc'), l.password ? 'С паролем' : 'Открыто'));
    pills.appendChild(mkEl('span', 'lb-pill cnt', lobbyCount(l) + '/' + l.max + ' игроков'));
    pills.appendChild(mkEl('span', 'lb-pill', l.demo ? 'Тестовое' : (l.owner === currentId ? 'Вы создатель' : 'Создатель: ' + l.ownerNick)));
    const mem = $('lbMembers');
    mem.textContent = '';
    const verifySrc = $('pVerify') ? $('pVerify').getAttribute('src') : '';
    const count = lobbyCount(l);
    if (l.demo) {
      for (let i = 0; i < count; i++) {
        const owner = i === 0;
        mem.appendChild(lbTile({
          nick: owner ? l.ownerNick : 'Игрок ' + (i + 1), color: LB_COLORS[i % LB_COLORS.length],
          role: owner ? 'Создатель' : 'В лобби', owner: owner
        }));
      }
    } else {
      (l.members || []).forEach(uid => {
        const p = getProfile(uid);
        mem.appendChild(lbTile({
          id: uid, nick: p ? p.nick : 'Игрок', avatar: p ? p.avatar : null, prefix: p ? p.prefix : null,
          verified: p ? p.verified : false, verifySrc: verifySrc,
          me: uid === currentId, owner: uid === l.owner,
          role: uid === l.owner ? 'Создатель' : (uid === currentId ? 'Это вы' : 'В лобби')
        }));
      });
    }
    for (let i = count; i < l.max; i++) {
      const f = mkEl('div', 'lb-tile free');
      f.appendChild(mkEl('div', 'lb-tav', '+'));
      f.appendChild(mkEl('div', 'lb-ph', 'Свободно'));
      mem.appendChild(f);
    }
    $('lbCapFill').style.width = Math.round(count / l.max * 100) + '%';
    const del = $('lbDelete');
    del.classList.toggle('hidden', !!l.demo || l.owner !== currentId);
    del.textContent = 'УДАЛИТЬ ЛОББИ';
    delete del.dataset.armed;
    renderRoomChat();
  }

  function roomMsgs() { return CL.msgs[roomId] || []; }
  function renderRoomChat() {
    const box = $('lbChat');
    box.textContent = '';
    const msgs = roomMsgs();
    if (!msgs.length) box.appendChild(mkEl('div', 'empty', 'Сообщений пока нет'));
    msgs.forEach(m => {
      const b = mkEl('div', 'msg' + (m.uid === currentId ? ' mine' : ''));
      b.appendChild(mkEl('b', '', m.uid === currentId ? 'Вы' : m.nick));
      if (m.text) b.appendChild(mkEl('div', '', m.text));
      if (m.img) {
        const im = document.createElement('img');
        im.className = 'lb-img';
        im.alt = 'фото';
        im.src = m.img;
        b.appendChild(im);
      }
      box.appendChild(b);
    });
    box.scrollTop = box.scrollHeight;
  }
  function pushRoomMsg(msg) {
    const all = loadJSON(LOBBY_CHAT_KEY, {}) || {};
    const prev = Array.isArray(all[roomId]) ? all[roomId] : [];
    all[roomId] = prev.concat([msg]).slice(-60);
    return saveJSON(LOBBY_CHAT_KEY, all);
  }

  async function sendLobbyMsg(body, photo) {
    const r = await sb.rpc('send_lobby_message', { p_lobby: roomId, p_body: body, p_photo: photo });
    if (r.error) { lbSay($('lbRoomMsg'), cloudErr(r.error), true); return false; }
    await refreshRoomMsgs();
    renderRoomChat();
    return true;
  }
  $('lbChatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('lbChatInput').value.trim().slice(0, 300);
    if (!text || !currentId || !roomId) return;
    $('lbChatInput').value = '';
    if (!(await sendLobbyMsg(text, null))) $('lbChatInput').value = text;
  });

  $('lbPhoto').addEventListener('change', () => {
    const f = $('lbPhoto').files[0];
    $('lbPhoto').value = '';
    if (!f || !currentId || !roomId) return;
    const attempt = (size, q) => readImage(f, size, q, (dataUrl) => {
      if (dataUrl.length > 118000 && size > 200) return attempt(Math.round(size * 0.7), q * 0.9);
      sendLobbyMsg(null, dataUrl);
    }, () => lbSay($('lbRoomMsg'), 'Не удалось открыть фото', true));
    attempt(700, 0.7);
  });

  // Микрофон: локальный уровень сигнала. Передача голоса другим игрокам требует сервера.
  function setMicUi(on, text) {
    $('lbMicBtn').classList.toggle('on', on);
    $('lbMicBtn').title = on ? 'Микрофон включён' : 'Микрофон';
    $('lbMicStatus').textContent = text;
    $('lbMeter').classList.toggle('on', on);
  }
  async function toggleMic() {
    if (micStream) { stopMic(); setMicUi(false, 'Микрофон выключен'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return setMicUi(false, 'Микрофон недоступен в этом браузере');
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      micStream = null;
      return setMicUi(false, 'Нет доступа к микрофону. Разрешите его в настройках браузера');
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      micCtx = new AC();
      const src = micCtx.createMediaStreamSource(micStream);
      const an = micCtx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      const data = new Uint8Array(an.frequencyBinCount);
      const bars = $('lbMeter').querySelectorAll('i');
      const loop = () => {
        an.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const level = Math.min(1, sum / data.length / 90);
        bars.forEach((b, i) => {
          const h = 0.18 + level * (0.6 + 0.4 * Math.sin(i * 1.3 + Date.now() / 120));
          b.style.height = Math.round(Math.max(0.12, Math.min(1, h)) * 100) + '%';
        });
        micRaf = requestAnimationFrame(loop);
      };
      loop();
      setMicUi(true, 'Микрофон включён. Пока слышно только вам: передача игрокам появится с сервером');
    } catch (e) {
      setMicUi(true, 'Микрофон включён (индикатор недоступен)');
    }
  }
  function stopMic() {
    if (micRaf) { cancelAnimationFrame(micRaf); micRaf = null; }
    if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
    if (micCtx) { try { micCtx.close(); } catch (e) {} micCtx = null; }
    $('lbMeter').querySelectorAll('i').forEach(b => { b.style.height = '12%'; });
    setMicUi(false, 'Микрофон выключен');
  }

  // Создание лобби
  function setLbType(t) {
    lbOpenType = t;
    $('lbTypeOpen').classList.toggle('active', t === 'open');
    $('lbTypeClosed').classList.toggle('active', t === 'closed');
    $('lbPassWrap').classList.toggle('hidden', t !== 'closed');
  }
  $('lobbyEntry').addEventListener('click', openLobbyList);
  $('lbBack').addEventListener('click', () => $('lobbyPage').classList.add('hidden'));
  $('lbSearch').addEventListener('input', renderLobbyList);
  document.querySelectorAll('#lobbyPage .ctab').forEach(b => b.addEventListener('click', () => {
    lbFilter = b.dataset.f;
    document.querySelectorAll('#lobbyPage .ctab').forEach(x => x.classList.toggle('active', x === b));
    renderLobbyList();
  }));
  $('lbCreateBtn').addEventListener('click', () => {
    if (userLobbies().some(l => isMember(l))) {
      return lbSay($('lbMsg'), 'Вы уже состоите в лобби. Выйдите или удалите его, чтобы создать новое', true);
    }
    $('lbName').value = '';
    $('lbPass').value = '';
    $('lbMax').value = '4';
    syncLbMax();
    setLbType('open');
    lbSay($('lbCreateMsg'), '');
    $('lbCreateOverlay').classList.remove('hidden');
  });
  function syncLbMax() {
    const n = parseInt($('lbMax').value, 10) || 4;
    $('lbMaxVal').textContent = n + (n >= 5 && n <= 20 ? ' игроков' : ' игрока');
    $('lbMax').style.setProperty('--v', ((n - 2) / 8 * 100) + '%');
  }
  $('lbMax').addEventListener('input', syncLbMax);
  syncLbMax();
  $('lbTypeOpen').addEventListener('click', () => setLbType('open'));
  $('lbTypeClosed').addEventListener('click', () => setLbType('closed'));
  $('lbCreateCancel').addEventListener('click', () => $('lbCreateOverlay').classList.add('hidden'));
  $('lbCreateSave').addEventListener('click', async () => {
    const name = $('lbName').value.trim();
    const max = Math.min(10, Math.max(2, parseInt($('lbMax').value, 10) || 4));
    const pass = $('lbPass').value;
    const p = currentId && getProfile(currentId);
    if (!p) return;
    if (name.length < 3) return lbSay($('lbCreateMsg'), 'Название: от 3 символов', true);
    if (lbOpenType === 'closed' && (pass.length < 4 || pass.length > 12)) {
      return lbSay($('lbCreateMsg'), 'Пароль: от 4 до 12 символов', true);
    }
    const r = await sb.rpc('create_lobby', {
      p_name: name.slice(0, 24), p_max: max, p_open: true, p_password: lbOpenType === 'closed' ? pass : null
    });
    if (r.error) return lbSay($('lbCreateMsg'), cloudErr(r.error), true);
    await refreshLobbies();
    $('lbCreateOverlay').classList.add('hidden');
    enterRoom(r.data);
  });

  // Вход в закрытое лобби
  $('lbJoinCancel').addEventListener('click', () => {
    pendingLobbyId = null;
    $('lbPassOverlay').classList.add('hidden');
  });
  $('lbJoinOk').addEventListener('click', () => {
    if (!pendingLobbyId) return;
    doJoin(pendingLobbyId, $('lbJoinPass').value);
  });

  // Комната
  $('lbRoomBack').addEventListener('click', leaveRoom);
  $('lbChatBtn').addEventListener('click', () => $('lbSheet').classList.toggle('open'));
  $('lbChatClose').addEventListener('click', () => $('lbSheet').classList.remove('open'));
  $('lbMicBtn').addEventListener('click', toggleMic);
  $('lbDelete').addEventListener('click', async () => {
    const l = findLobby(roomId);
    if (!l || l.owner !== currentId) return;
    const btn = $('lbDelete');
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1';
      btn.textContent = 'НАЖМИТЕ ЕЩЁ РАЗ, ЧТОБЫ УДАЛИТЬ';
      return;
    }
    const r = await sb.rpc('delete_lobby', { p_lobby: roomId });
    if (r.error) return lbSay($('lbRoomMsg'), cloudErr(r.error), true);
    stopMic();
    delete CL.msgs[roomId];
    roomId = null;
    $('lbRoom').classList.add('hidden');
    $('lobbyPage').classList.remove('hidden');
    await refreshLobbies();
    renderLobbyList();
    lbSay($('lbMsg'), 'Лобби удалено', false);
  });

  function closeLobbyRoom() {
    stopMic();
    $('lbSheet').classList.remove('open');
    roomId = null;
    pendingLobbyId = null;
    ['lobbyPage', 'lbRoom', 'lbCreateOverlay', 'lbPassOverlay', 'friendsPage'].forEach(id => $(id).classList.add('hidden'));
  }


  // ===== ДРУЗЬЯ СО СТРАНИЦЫ ПРОФИЛЯ =====
  function refreshFriendsCount() {
    const u = currentId ? (loadUsers()[currentId] || {}) : {};
    $('playFriendsCount').textContent = (u.friends || []).length;
  }
  $('playFriendsEntry').addEventListener('click', () => {
    $('friendsPage').classList.remove('hidden');
    renderFriends();
  });
  $('frBack').addEventListener('click', () => {
    $('friendsPage').classList.add('hidden');
    refreshFriendsCount();
  });

  // ===== МАГАЗИН =====
  let toastT = null;
  function showToast(text, bad) {
    const t = $('toast');
    t.textContent = text;
    t.classList.toggle('bad', !!bad);
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2400);
  }
  // Статусы из разных мест выводятся уведомлением, а не строкой под уровнем
  [['avatarMsg', false], ['setMsg', true], ['shMsg', true], ['setNickMsg', true], ['shopMsg', true]].forEach(([id, clear]) => {
    const el = $(id);
    if (!el) return;
    new MutationObserver(() => {
      const tx = el.textContent;
      if (!tx) return;
      showToast(tx, el.classList.contains('bad'));
      if (clear) el.textContent = '';
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const FRAMES = [
    { id: 'steel', name: 'Сталь', price: 150, rar: 'common', desc: 'Тёмный металл с серебряным ободом' },
    { id: 'storm', name: 'Грозовая', price: 220, rar: 'rare', desc: 'Серебряный металл с голубыми разрядами' }
  ];
  const RAR_NAMES = { common: 'Обычная', rare: 'Редкая', epic: 'Эпическая', legend: 'Легендарная' };
  const NICK_COLORS = [
    { c: '#ff4d4d', n: 'Красный' }, { c: '#ff9f43', n: 'Оранжевый' }, { c: '#ffd166', n: 'Золотой' },
    { c: '#3ddc84', n: 'Зелёный' }, { c: '#7fd8ff', n: 'Ледяной' }, { c: '#b58cff', n: 'Фиолетовый' },
    { c: '#ff7ad9', n: 'Розовый' }, { c: '#ffffff', n: 'Белый' }
  ];
  const SHOP_ITEMS = FRAMES.map(f => ({ kind: 'frame', id: f.id, name: 'Рамка «' + f.name + '»', desc: f.desc, price: f.price, rar: f.rar }))
    .concat([
      { kind: 'color', id: 'color', name: 'Смена цвета ника', desc: 'Одна покупка = одна смена цвета', price: 250 },
      { kind: 'hideid', id: 'hideid', name: 'Скрытие ID', desc: 'ID не показывается в профиле', price: 100 },
      { kind: 'icon', id: 'icon', name: 'Значок у ника', desc: 'Эмодзи или картинка рядом с ником', price: 450 }
    ]);

  function fmtCoins(n) { return Number(n || 0).toLocaleString('ru-RU'); }
  function showNoCoins(name, price, have) {
    $('coinPopTxt').textContent = '«' + name + '» стоит ' + fmtCoins(price) + ' монет, у вас ' + fmtCoins(have) + '. Не хватает ' + fmtCoins(price - have) + '.';
    $('coinPop').classList.remove('hidden');
  }
  $('coinPopOk').addEventListener('click', () => $('coinPop').classList.add('hidden'));
  $('coinPop').addEventListener('click', e => { if (e.target === $('coinPop')) $('coinPop').classList.add('hidden'); });
  // Тестовая выдача: 10000 монет каждому аккаунту, один раз
  try {
    if (false) {
      const uu = loadUsers();
      Object.keys(uu).forEach(id => { uu[id].coins = (Number.isFinite(uu[id].coins) ? uu[id].coins : 0) + 10000; });
      saveJSON(USERS_KEY, uu);
      localStorage.setItem('led_test_grant_10k', '1');
    }
  } catch (err) {}
  function ensureDeco(w) {
    if (w && !w.querySelector('.av-deco')) { const d = document.createElement('i'); d.className = 'av-deco'; w.insertBefore(d, w.firstChild); }
  }
  document.querySelectorAll('.av-frame').forEach(ensureDeco);
  let shopTab = 'frames';
  let setShopTab = 'frame';
  function catOf(it) { return it.kind === 'frame' ? 'frames' : (it.kind === 'hideid' ? 'privacy' : 'nick'); }
  document.querySelectorAll('#shopTabs .shop-tab').forEach(b => b.addEventListener('click', () => {
    shopTab = b.dataset.st;
    renderShop();
  }));
  function shMsgSay(text, bad) { lbSay($('shMsg'), text, bad); }

  function applyFrame(el, id) {
    if (!el) return;
    ensureDeco(el);
    if (id) el.setAttribute('data-frame', id); else el.removeAttribute('data-frame');
  }
  function applyNickStyle(nickEl, icoEl, p) {
    const c = p && p.nickColor;
    nickEl.style.color = c || '';
    nickEl.style.textShadow = c ? '0 0 12px ' + c + '66' : '';
    icoEl.textContent = '';
    const ic = p && p.nickIcon;
    if (!ic) return;
    if (ic.type === 'img') {
      const im = document.createElement('img');
      im.className = 'nico'; im.src = ic.value; im.alt = '';
      icoEl.appendChild(im);
    } else {
      icoEl.appendChild(mkEl('span', 'nico-em', ic.value));
    }
  }

  function isOwnedItem(p, it) {
    if (!p) return false;
    if (it.kind === 'frame') return p.owned.frames.indexOf(it.id) !== -1;
    if (it.kind === 'hideid') return p.owned.hideId;
    if (it.kind === 'icon') return p.owned.icon;
    return false;
  }

  async function buyShopItem(it) {
    const p = getProfile(currentId);
    if (!p) return;
    const msg = $('shopMsg');
    if (isOwnedItem(p, it)) return;
    if (p.coins < it.price) {
      showNoCoins(it.name, it.price, p.coins);
      return;
    }
    const r = await sb.rpc('buy_item', { p_kind: it.kind, p_id: it.id });
    if (r.error) return lbSay(msg, cloudErr(r.error), true);
    cacheRows([r.data]);
    lbSay(msg, 'Куплено: ' + it.name, false);
    updateHeader();
    renderProfile();
    renderShop();
  }

  function renderShop() {
    const p = currentId && getProfile(currentId);
    const bal = p ? p.coins : 0;
    const letter = p ? p.nick.charAt(0).toUpperCase() : 'A';
    const grid = $('shopGrid');
    grid.textContent = '';
    document.querySelectorAll('#shopTabs .shop-tab').forEach(b => b.classList.toggle('on', b.dataset.st === shopTab));
    const frOwn = p ? p.owned.frames.length : 0;
    const nickOwn = p ? (p.owned.icon ? 1 : 0) + (p.colorCredits > 0 ? 1 : 0) : 0;
    const privOwn = p && p.owned.hideId ? 1 : 0;
    $('stn-frames').textContent = frOwn + '/' + FRAMES.length;
    $('stn-nick').textContent = nickOwn + '/2';
    $('stn-privacy').textContent = privOwn + '/1';
    $('shopTabDesc').textContent = { frames: 'Рамки ставятся поверх аватарки в профиле', nick: 'Цвет ника и значок рядом с ником', privacy: 'Скрывайте свой ID от других игроков' }[shopTab];
    SHOP_ITEMS.filter(it => catOf(it) === shopTab).forEach(it => {
      const owned = isOwnedItem(p, it);
      const card = mkEl('div', 'shop-item' + (it.rar ? ' rar-' + it.rar : ''));
      const pv = mkEl('div', 'shop-prev');
      if (it.kind === 'frame') {
        const av = mkEl('div', 'av-frame');
        av.setAttribute('data-frame', it.id);
        ensureDeco(av);
        av.appendChild(mkEl('div', 'psq', letter));
        pv.appendChild(av);
      } else if (it.kind === 'color') {
        pv.appendChild(mkEl('div', 'shop-nick-demo', p ? p.nick : 'Ник'));
      } else if (it.kind === 'hideid') {
        pv.appendChild(mkEl('div', 'shop-hid', '•••••••'));
      } else {
        pv.appendChild(mkEl('div', 'shop-emo', '🔥'));
      }
      card.appendChild(pv);
      if (it.rar) card.appendChild(mkEl('div', 'rar rar-' + it.rar, RAR_NAMES[it.rar]));
      card.appendChild(mkEl('div', 'shop-name', it.name));
      card.appendChild(mkEl('div', 'shop-desc', it.desc));
      const price = mkEl('div', 'shop-price');
      const cs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      cs.setAttribute('class', 'ic'); cs.setAttribute('viewBox', '0 0 24 24');
      const cu = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      cu.setAttribute('href', '#i-coin'); cs.appendChild(cu);
      price.appendChild(cs);
      price.appendChild(mkEl('span', '', fmtCoins(it.price)));
      card.appendChild(price);
      const done = owned && it.kind !== 'color';
      const buy = mkEl('button', 'btn-small shop-buy', done ? 'КУПЛЕНО' : 'КУПИТЬ');
      buy.type = 'button';
      if (done) buy.classList.add('no');
      buy.addEventListener('click', () => {
        if (done) { lbSay($('shopMsg'), 'Уже куплено', false); return; }
        buyShopItem(it);
      });
      card.appendChild(buy);
      grid.appendChild(card);
    });
  }

  function renderSettingsShop() {
    const p = currentId && getProfile(currentId);
    if (!p) return;
    const fr = $('shFrames');
    fr.textContent = '';
    FRAMES.forEach(f => {
      const has = p.owned.frames.indexOf(f.id) !== -1;
      const on = p.frame === f.id;
      const chip = mkEl('button', 'sh-frame' + (on ? ' on' : '') + (has ? '' : ' lock'));
      chip.type = 'button';
      const av = mkEl('div', 'av-frame sh-mini');
      av.setAttribute('data-frame', f.id);
      ensureDeco(av);
      av.appendChild(mkEl('div', 'psq', p.nick.charAt(0).toUpperCase()));
      chip.appendChild(av);
      chip.appendChild(mkEl('span', 'sh-fname', f.name));
      chip.appendChild(mkEl('span', 'sh-fstate', has ? (on ? 'НАДЕТА' : 'ЕСТЬ') : 'В МАГАЗИНЕ'));
      chip.addEventListener('click', async () => {
        if (!has) { shMsgSay('Рамка «' + f.name + '» покупается в магазине', true); return; }
        const off = getProfile(currentId).frame === f.id;
        if (!(await rpcProfile('set_frame', { p_frame: off ? null : f.id }))) return;
        renderProfile();
        renderSettingsShop();
        shMsgSay(off ? 'Рамка снята' : 'Рамка «' + f.name + '» надета', false);
      });
      fr.appendChild(chip);
    });

    $('shCred').textContent = 'смен: ' + p.colorCredits;
    const sw = $('shSwatches');
    sw.textContent = '';
    NICK_COLORS.forEach(c => {
      const b = mkEl('button', 'sh-sw-b' + (p.nickColor === c.c ? ' on' : ''));
      b.type = 'button';
      b.style.background = c.c;
      b.title = c.n;
      b.addEventListener('click', async () => {
        const cur = getProfile(currentId);
        if (cur.nickColor === c.c) return;
        if (cur.colorCredits <= 0) { shMsgSay('Нет смен цвета. Купите в магазине за 250 монет', true); return; }
        if (!(await rpcProfile('set_nick_color', { p_color: c.c }))) return;
        renderProfile();
        renderSettingsShop();
        shMsgSay('Цвет ника: ' + c.n + '. Осталось смен: ' + getProfile(currentId).colorCredits, false);
      });
      sw.appendChild(b);
    });
    const reset = mkEl('button', 'sh-sw-b sh-reset', '×');
    reset.type = 'button';
    reset.title = 'Обычный цвет (без смены)';
    reset.addEventListener('click', async () => {
      if (!getProfile(currentId).nickColor) return;
      if (!(await rpcProfile('set_nick_color', { p_color: null }))) return;
      renderProfile();
      renderSettingsShop();
      shMsgSay('Цвет ника сброшен', false);
    });
    sw.appendChild(reset);

    const hid = $('shHideId');
    hid.checked = !!p.hideId;
    hid.disabled = !p.owned.hideId;
    $('shIconBox').classList.toggle('lock', !p.owned.icon);
    document.querySelectorAll('#setShopSec [data-sst]').forEach(b => b.classList.toggle('on', b.dataset.sst === setShopTab));
    $('shPanelFrame').classList.toggle('hidden', setShopTab !== 'frame');
    $('shPanelNick').classList.toggle('hidden', setShopTab !== 'nick');
    $('shPanelPriv').classList.toggle('hidden', setShopTab !== 'priv');
    $('shFrameEmpty').classList.toggle('hidden', p.owned.frames.length > 0);
    $('shHideNote').textContent = p.owned.hideId ? '' : 'Скрытие ID покупается в магазине за 100 монет.';
  }
  document.querySelectorAll('#setShopSec [data-sst]').forEach(b => b.addEventListener('click', () => {
    setShopTab = b.dataset.sst;
    renderSettingsShop();
  }));

  $('shHideId').addEventListener('change', async function () {
    const on = this.checked;
    const cur = getProfile(currentId);
    if (!cur.owned.hideId) {
      this.checked = false;
      shMsgSay('Скрытие ID покупается в магазине за 100 монет', true);
      return;
    }
    if (!(await rpcProfile('set_hide_id', { p_on: on }))) { this.checked = !on; return; }
    renderProfile();
    shMsgSay(on ? 'ID скрыт в профиле' : 'ID снова виден в профиле', false);
  });

  function requireIcon() {
    const cur = getProfile(currentId);
    if (!cur.owned.icon) { shMsgSay('Значок покупается в магазине за 450 монет', true); return false; }
    return true;
  }
  async function setIcon(icon, okText) {
    if (!(await rpcProfile('set_nick_icon', { p_icon: icon }))) return;
    renderProfile();
    shMsgSay(okText, false);
  }
  $('shEmojiBtn').addEventListener('click', () => {
    if (!requireIcon()) return;
    const v = $('shEmoji').value.trim();
    if (!v) { shMsgSay('Введите эмодзи', true); return; }
    if (Array.from(v).length > 8) { shMsgSay('Слишком длинно: вставьте одно эмодзи', true); return; }
    $('shEmoji').value = '';
    setIcon({ type: 'emoji', value: v }, 'Значок установлен');
  });
  $('shImgBtn').addEventListener('click', () => { if (requireIcon()) $('shImgFile').click(); });
  $('shImgFile').addEventListener('change', function () {
    const file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { shMsgSay('Нужна картинка', true); return; }
    readImage(file, 64, 0.85, function (url) {
      setIcon({ type: 'img', value: url }, 'Картинка установлена');
    }, function () { shMsgSay('Не удалось открыть картинку', true); });
  });
  $('shIconClear').addEventListener('click', () => {
    if (!requireIcon()) return;
    setIcon(null, 'Значок убран');
  });

  // Админ: выдать / снять монеты
  $('admCoinBtn').addEventListener('click', async () => {
    if (!adminTarget) return setAdminMsg('Сначала найдите игрока', true);
    const d = parseInt($('admCoinDelta').value, 10);
    if (isNaN(d) || d === 0) return setAdminMsg('Введите число, например 500 или -100', true);
    const r = await sb.rpc('admin_grant_coins', { p_target: adminTarget, p_delta: d });
    if (r.error) return setAdminMsg(cloudErr(r.error), true);
    cacheRows([r.data]);
    $('admCoinDelta').value = '';
    setAdminMsg((d > 0 ? 'Монеты выданы: +' : 'Монеты сняты: ') + Math.abs(d) + '. Теперь: ' + fmtCoins(r.data.coins), false);
    renderAdminCard();
    if (adminTarget === currentId) { renderProfile(); updateHeader(); }
  });

  // ===== ПОЛНЫЙ ПРОФИЛЬ ДРУГОГО ИГРОКА =====
  let viewing = null; // { id, bot, nick }

  function setFriendBtn(id, mine) {
    const b = $('uFriend');
    let st = '0', tx = 'В друзья';
    if (mine.friends.indexOf(id) !== -1) { st = '1'; tx = 'Удалить из друзей'; }
    else if (CL.reqIn.indexOf(id) !== -1) { st = '2'; tx = 'Принять заявку'; }
    else if (CL.reqOut.indexOf(id) !== -1) { st = '3'; tx = 'Заявка отправлена'; }
    b.dataset.friend = st;
    b.textContent = tx;
  }
  function openUserPage(id, nick, isBot) {
    viewing = { id: id, bot: !!isBot, nick: nick };
    const p = isBot ? null : getProfile(id);
    if (!isBot && !p) { fetchProfiles([id]).then(() => { if (getProfile(id)) openUserPage(id, nick, false); }); return; }

    if (isBot) {
      fillAvatar($('uAv'), null, nick.charAt(0).toUpperCase());
      $('uNick').textContent = nick;
      $('uVerify').classList.add('hidden');
      renderPrefix($('uPrefix'), null);
      $('uId').textContent = id;
      applyFrame($('uFrame'), null);
      applyNickStyle($('uNick'), $('uIco'), null);
      $('uContent').classList.add('hidden');
      $('uNote').classList.remove('hidden');
      $('uActions').querySelector('#uFriend').classList.add('hidden');
    } else {
      fillAvatar($('uAv'), p.avatar, p.nick.charAt(0).toUpperCase());
      $('uNick').textContent = p.nick;
      $('uVerify').classList.toggle('hidden', !p.verified);
      renderPrefix($('uPrefix'), p.prefix);
      $('uId').textContent = p.hideId ? 'скрыт' : p.id;
      applyFrame($('uFrame'), p.frame);
      applyNickStyle($('uNick'), $('uIco'), p);
      $('uContent').classList.remove('hidden');
      $('uNote').classList.add('hidden');
      $('uFriend').classList.remove('hidden');
      const mine = getProfile(currentId);
      setFriendBtn(p.id, mine);
      renderBanner($('uBanner'), p.banner);
      renderProfileBlock(p, USER_IDS);
    }
    $('userPage').classList.remove('hidden');
  }

  $('uClose').addEventListener('click', () => $('userPage').classList.add('hidden'));

  $('uFriend').addEventListener('click', async () => {
    if (!viewing || viewing.bot) return;
    const id = viewing.id;
    const st = $('uFriend').dataset.friend;
    if (st === '3') return;
    let r;
    if (st === '1') r = await sb.rpc('remove_friend', { p_other: id });
    else if (st === '2') r = await sb.rpc('accept_friend', { p_from: id });
    else r = await sb.rpc('send_friend_request', { p_target: id });
    if (r.error) return showToast(cloudErr(r.error), true);
    await refreshSocial();
    setFriendBtn(id, getProfile(currentId));
    renderFriends();
  });

  $('uReport').addEventListener('click', () => {
    if (!viewing) return;
    openReport(viewing.id, viewing.nick);
  });

  // ===== ЖАЛОБЫ =====
  function openReport(targetId, nick) {
    M.reportTarget = targetId;
    M.reportReason = null;
    $('repTarget').textContent = 'Жалоба на ' + nick + ' (ID: ' + targetId + ')';
    $('repMsg').textContent = '';
    const list = $('repList');
    list.textContent = '';
    REPORT_REASONS.forEach(r => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rep-btn';
      b.textContent = r;
      b.addEventListener('click', () => {
        M.reportReason = r;
        list.querySelectorAll('.rep-btn').forEach(x => x.classList.toggle('on', x === b));
      });
      list.appendChild(b);
    });
    $('reportOverlay').classList.remove('hidden');
  }

  $('repCancel').addEventListener('click', () => $('reportOverlay').classList.add('hidden'));
  $('repSend').addEventListener('click', () => {
    const msg = $('repMsg');
    if (!M.reportReason) {
      msg.className = 'pmsg bad';
      msg.textContent = 'Выберите причину';
      return;
    }
    const reports = loadJSON(REPORTS_KEY, []);
    reports.push({ by: currentId, target: M.reportTarget, reason: M.reportReason, at: Date.now() });
    saveJSON(REPORTS_KEY, reports);
    if (sb) sb.rpc('submit_report', { p_target: M.reportTarget, p_reason: M.reportReason }).then(() => {});
    msg.className = 'pmsg good';
    msg.textContent = 'Жалоба отправлена. Спасибо!';
    setTimeout(() => $('reportOverlay').classList.add('hidden'), 1200);
  });

  // ===== ДРУЗЬЯ =====
  async function removeFriend(id) {
    const r = await sb.rpc('remove_friend', { p_other: id });
    if (r.error) return setAddMsg(cloudErr(r.error), true);
    await refreshSocial();
  }
  async function acceptReq(id) {
    const r = await sb.rpc('accept_friend', { p_from: id });
    if (r.error) setAddMsg(cloudErr(r.error), true);
    await refreshSocial();
    renderFriends();
  }
  async function declineReq(id) {
    await sb.rpc('decline_friend', { p_from: id });
    await refreshSocial();
    renderFriends();
  }

  function setAddMsg(text, bad) {
    const m = $('addMsg');
    m.className = 'pmsg ' + (bad ? 'bad' : 'good');
    m.textContent = text;
  }

  $('addBtn').addEventListener('click', async () => {
    const q = $('addInput').value.trim();
    if (!q) return setAddMsg('Введите ID или ник', true);
    const row = await findPlayerCloud(q);
    if (!row) return setAddMsg('Игрок не найден', true);
    const id = row.id;
    if (id === currentId) return setAddMsg('Нельзя добавить самого себя', true);
    const me = getProfile(currentId);
    if (me.friends.indexOf(id) !== -1) return setAddMsg('Этот игрок уже в друзьях', true);
    cacheRows([row]);
    const incoming = CL.reqIn.indexOf(id) !== -1;
    const r = incoming ? await sb.rpc('accept_friend', { p_from: id }) : await sb.rpc('send_friend_request', { p_target: id });
    if (r.error) return setAddMsg(cloudErr(r.error), true);
    $('addInput').value = '';
    setAddMsg(incoming ? 'Игрок добавлен в друзья' : 'Заявка отправлена', false);
    await refreshSocial();
    renderFriends();
  });

  // ===== ДРУЗЬЯ =====
  const FX = { tab: 'friends', q: '', sig: '' };
  function isOnline(id) { const s = CL.seen[id]; return !!s && (CL.seenRef - s) < 90000; }
  function seenText(id) {
    const s = CL.seen[id];
    if (!s) return 'Не в сети';
    const m = Math.floor((CL.seenRef - s) / 60000);
    if (m < 1) return 'Был(а) только что';
    if (m < 60) return 'Был(а) ' + m + ' мин назад';
    const h = Math.floor(m / 60);
    if (h < 24) return 'Был(а) ' + h + ' ч назад';
    return 'Был(а) ' + Math.floor(h / 24) + ' дн. назад';
  }
  function fxAv(p, online) {
    const w = mkEl('div', 'fx-avw');
    const av = mkEl('div', 'fx-av');
    fillAvatar(av, p ? p.avatar : null, p ? p.nick.charAt(0).toUpperCase() : '?');
    w.appendChild(av);
    if (online !== undefined) w.appendChild(mkEl('i', 'fx-dot' + (online ? ' on' : '')));
    return w;
  }
  function fxName(p) {
    const n = mkEl('div', 'fx-name');
    if (p.prefix) n.appendChild(mkEl('span', 'prefix', p.prefix));
    const nm = mkEl('span', 'nm', p.nick);
    if (p.nickColor) nm.style.color = p.nickColor;
    n.appendChild(nm);
    if (p.verified && $('pVerify')) {
      const v = document.createElement('img'); v.className = 'vbadge'; v.src = $('pVerify').getAttribute('src'); v.alt = ''; n.appendChild(v);
    }
    return n;
  }
  function fxBtn(text, cls, fn, disabled) {
    const b = mkEl('button', 'fx-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    if (disabled) b.disabled = true;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }
  function fxInfo(p, subText, subOn) {
    const info = mkEl('div', 'fx-info');
    info.appendChild(fxName(p));
    const L = levelInfo(p.elo).lvl;
    const meta = mkEl('div', 'fx-meta');
    const lv = mkEl('span', 'fx-lvl', 'Ур. ' + L);
    lv.style.color = levelColor(L); lv.style.borderColor = levelColor(L);
    meta.appendChild(lv);
    meta.appendChild(mkEl('span', '', p.elo + ' elo'));
    info.appendChild(meta);
    if (subText) info.appendChild(mkEl('div', 'fx-st' + (subOn ? ' on' : ''), subText));
    info.addEventListener('click', () => openUserPage(p.id, p.nick, false));
    return info;
  }
  function fxFriendCard(f, me) {
    const on = isOnline(f.id);
    const card = mkEl('div', 'fx-card' + (on ? ' on' : ''));
    const top = mkEl('div', 'fx-top');
    const av = fxAv(f, on);
    av.addEventListener('click', () => openUserPage(f.id, f.nick, false));
    top.appendChild(av);
    top.appendChild(fxInfo(f, on ? 'В сети' : seenText(f.id), on));
    card.appendChild(top);
    const acts = mkEl('div', 'fx-acts');
    acts.appendChild(fxBtn('Написать', '', () => openDM(f.id)));
    const inParty = me.party === f.id;
    const sent = CL.sentInv[f.id] && Date.now() - CL.sentInv[f.id] < 30000;
    acts.appendChild(fxBtn(inParty ? 'В лобби' : (sent ? 'Отправлено' : 'В лобби +'), 'pri', () => inviteFriend(f.id), inParty || sent || !!me.party));
    acts.appendChild(fxBtn('✕', 'del', async () => {
      if (!confirm('Удалить ' + f.nick + ' из друзей?')) return;
      await removeFriend(f.id);
      renderFriends();
    }));
    card.appendChild(acts);
    return card;
  }
  function fxPersonCard(id, subText, buttons) {
    const p = getProfile(id);
    const card = mkEl('div', 'fx-card');
    const top = mkEl('div', 'fx-top');
    top.appendChild(fxAv(p));
    if (p) top.appendChild(fxInfo(p, subText, false));
    else top.appendChild(mkEl('div', 'fx-info', 'Игрок'));
    card.appendChild(top);
    if (buttons.length) {
      const acts = mkEl('div', 'fx-acts');
      buttons.forEach(b => acts.appendChild(b));
      card.appendChild(acts);
    }
    return card;
  }

  function renderFriends() {
    if (!currentId) return;
    const me = getProfile(currentId);
    $('pFriends').textContent = String(me.friends.length);
    const reqCount = CL.reqIn.length + me.invites.length;
    const online = me.friends.filter(isOnline);
    const sig = JSON.stringify([FX.tab, FX.q, me.friends, online, CL.reqIn, CL.reqOut, me.invites.map(i => i.from), me.party,
      Object.keys(CL.sentInv).map(k => CL.sentInv[k] && Date.now() - CL.sentInv[k] < 30000 ? k : ''),
      me.friends.map(id => { const f = getProfile(id); return f ? [f.nick, f.elo, !!f.avatar] : 0; })]);
    if (sig === FX.sig) return;
    FX.sig = sig;

    const tabs = $('fxTabs');
    tabs.textContent = '';
    [['friends', 'Друзья', me.friends.length], ['requests', 'Заявки', reqCount]].forEach(t => {
      const b = mkEl('button', 'fx-tab' + (FX.tab === t[0] ? ' on' : ''));
      b.type = 'button';
      b.appendChild(mkEl('span', '', t[1]));
      b.appendChild(mkEl('i', 'fx-cnt' + (t[0] === 'requests' && t[2] ? ' hot' : ''), String(t[2])));
      b.addEventListener('click', () => { FX.tab = t[0]; renderFriends(); });
      tabs.appendChild(b);
    });
    $('fxSearchWrap').classList.toggle('hidden', FX.tab !== 'friends' || !me.friends.length);

    const body = $('fxBody');
    body.textContent = '';
    if (FX.tab === 'friends') {
      if (!me.friends.length) {
        const e = mkEl('div', 'fx-empty');
        e.appendChild(mkEl('b', '', 'Пока нет друзей'));
        e.appendChild(mkEl('div', '', 'Найдите игрока по ID или нику и отправьте заявку'));
        const b = mkEl('button', 'btn-small', 'Добавить друга');
        b.type = 'button';
        b.addEventListener('click', () => $('addInput').focus());
        e.appendChild(b);
        body.appendChild(e);
        return;
      }
      const q = FX.q.trim().toLowerCase();
      const list = me.friends.map(id => getProfile(id)).filter(Boolean)
        .filter(f => !q || f.nick.toLowerCase().indexOf(q) !== -1 || f.id.toLowerCase().indexOf(q) !== -1)
        .sort((x, y) => (isOnline(y.id) - isOnline(x.id)) || x.nick.localeCompare(y.nick));
      const sum = mkEl('div', 'fx-sum');
      sum.append('В сети: ');
      sum.appendChild(mkEl('b', '', String(online.length)));
      sum.append(' из ' + me.friends.length);
      body.appendChild(sum);
      if (!list.length) body.appendChild(makeEmpty('Никого не найдено'));
      list.forEach(f => body.appendChild(fxFriendCard(f, me)));
      return;
    }

    if (!CL.reqIn.length && !me.invites.length && !CL.reqOut.length) {
      const e = mkEl('div', 'fx-empty');
      e.appendChild(mkEl('b', '', 'Пока тихо'));
      e.appendChild(mkEl('div', '', 'Здесь появятся заявки в друзья и приглашения в лобби'));
      body.appendChild(e);
      return;
    }
    if (me.invites.length) {
      body.appendChild(mkEl('div', 'fx-sec', 'Приглашения в лобби'));
      me.invites.forEach(i => body.appendChild(fxPersonCard(i.from, 'Приглашает вас в лобби', [
        fxBtn('Принять', 'ok', () => acceptInvite(i.from)),
        fxBtn('Отклонить', '', () => declineInvite(i.from))
      ])));
    }
    if (CL.reqIn.length) {
      body.appendChild(mkEl('div', 'fx-sec', 'Заявки в друзья'));
      CL.reqIn.forEach(id => body.appendChild(fxPersonCard(id, 'Хочет добавить вас в друзья', [
        fxBtn('Принять', 'ok', () => acceptReq(id)),
        fxBtn('Отклонить', '', () => declineReq(id))
      ])));
    }
    if (CL.reqOut.length) {
      body.appendChild(mkEl('div', 'fx-sec', 'Отправленные заявки'));
      CL.reqOut.forEach(id => body.appendChild(fxPersonCard(id, 'Ожидает ответа', [])));
    }
  }
  $('fxSearch').addEventListener('input', function () { FX.q = this.value; renderFriends(); });
  $('playFriendsEntry').addEventListener('click', () => { FX.sig = ''; });

  // ----- Выбор друга для приглашения в лобби -----
  function openInvitePicker() {
    const me = getProfile(currentId);
    let ov = $('fxPick');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'fxPick';
      ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.add('hidden'); });
      document.body.appendChild(ov);
    }
    ov.classList.remove('hidden');
    ov.textContent = '';
    const sheet = mkEl('div', 'sheet');
    sheet.appendChild(mkEl('h3', '', 'Пригласить в лобби'));
    const list = me.friends.map(id => getProfile(id)).filter(Boolean)
      .sort((x, y) => (isOnline(y.id) - isOnline(x.id)) || x.nick.localeCompare(y.nick));
    if (!list.length) {
      const e = mkEl('div', 'fx-empty');
      e.appendChild(mkEl('b', '', 'Нет друзей'));
      e.appendChild(mkEl('div', '', 'Сначала добавьте друзей'));
      sheet.appendChild(e);
    }
    list.forEach(f => {
      const on = isOnline(f.id);
      const card = mkEl('div', 'fx-card' + (on ? ' on' : ''));
      const top = mkEl('div', 'fx-top');
      top.appendChild(fxAv(f, on));
      top.appendChild(fxInfo(f, on ? 'В сети' : seenText(f.id), on));
      const sent = CL.sentInv[f.id] && Date.now() - CL.sentInv[f.id] < 30000;
      const b = fxBtn(sent ? 'Отправлено' : 'Позвать', 'pri', async () => {
        await inviteFriend(f.id);
        ov.classList.add('hidden');
      }, sent);
      b.style.flex = '0 0 auto'; b.style.padding = '10px 14px';
      top.appendChild(b);
      card.appendChild(top);
      sheet.appendChild(card);
    });
    const close = fxBtn('Закрыть', '', () => ov.classList.add('hidden'));
    close.style.width = '100%'; close.style.marginTop = '4px';
    sheet.appendChild(close);
    ov.appendChild(sheet);
  }

  // ----- Карточка лобби на экране «Играть» -----
  function renderParty() {
    const p = currentId && getProfile(currentId);
    if (!p) return;
    const partner = p.party ? getProfile(p.party) : null;
    const meSlot = $('pcMe');
    meSlot.textContent = '';
    meSlot.appendChild(fxAv(p, true));
    meSlot.appendChild(mkEl('b', '', p.nick));
    meSlot.appendChild(mkEl('small', '', 'Вы'));
    const ps = $('pcP');
    ps.textContent = '';
    ps.classList.toggle('empty', !partner);
    if (partner) {
      ps.appendChild(fxAv(partner, isOnline(partner.id)));
      ps.appendChild(mkEl('b', '', partner.nick));
      ps.appendChild(mkEl('small', '', partner.elo + ' elo'));
    } else {
      ps.appendChild(mkEl('div', 'plus', '+'));
      ps.appendChild(mkEl('b', '', 'Пригласить'));
      ps.appendChild(mkEl('small', '', 'друга в лобби'));
    }
    $('pcCount').textContent = (partner ? 2 : 1) + '/2';
    $('partyCard').classList.toggle('full', !!partner);
    $('pcHint').textContent = partner ? 'Вы ищете матч вместе и попадёте в одну команду' : 'Позовите друга, чтобы играть в паре';
    $('partyLeave').classList.toggle('hidden', !partner);
  }
  $('pcP').addEventListener('click', () => {
    const p = getProfile(currentId);
    if (p && p.party) { const f = getProfile(p.party); if (f) openUserPage(f.id, f.nick, false); }
    else openInvitePicker();
  });

  // ----- Уведомления о приглашениях -----
  function fxPopupClose(id) {
    const el = document.querySelector('#fxPop [data-from="' + String(id).replace(/"/g, '') + '"]');
    if (!el) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }
  function fxPopup(fromId) {
    const f = getProfile(fromId);
    let box = $('fxPop');
    if (!box) { box = document.createElement('div'); box.id = 'fxPop'; document.body.appendChild(box); }
    const pop = mkEl('div', 'fx-pop');
    pop.dataset.from = fromId;
    const row = mkEl('div', 'row');
    row.appendChild(fxAv(f));
    const t = mkEl('div', '');
    t.appendChild(mkEl('div', 'tt', 'ПРИГЛАШЕНИЕ В ЛОББИ'));
    t.appendChild(mkEl('div', 'tx', (f ? f.nick : 'Игрок') + ' зовёт вас играть'));
    row.appendChild(t);
    pop.appendChild(row);
    const acts = mkEl('div', 'fx-acts');
    acts.style.marginTop = '0';
    acts.appendChild(fxBtn('Принять', 'ok', async () => { fxPopupClose(fromId); await acceptInvite(fromId); }));
    acts.appendChild(fxBtn('Отклонить', '', async () => { fxPopupClose(fromId); await declineInvite(fromId); }));
    pop.appendChild(acts);
    box.appendChild(pop);
    setTimeout(() => fxPopupClose(fromId), 25000);
    try { if (navigator.vibrate) navigator.vibrate(80); } catch (e) {}
  }

  async function refreshParty() {
    if (!sb || !currentId) return;
    const r = await sb.rpc('party_state');
    if (r.error || !r.data) return;
    const inv = r.data.invites || [];
    const partner = r.data.partner || null;
    await fetchProfiles(inv.concat(partner ? [partner] : []), true);
    patchUser(currentId, { party: partner, invites: inv.map(id => ({ from: id, mode: playMode, at: Date.now() })) });
    const allow = getProfile(currentId).acceptInvites !== false;
    inv.forEach(id => {
      if (!allow || CL.invShown.has(id)) return;
      CL.invShown.add(id);
      fxPopup(id);
    });
    Array.from(CL.invShown).forEach(id => {
      if (inv.indexOf(id) === -1) { CL.invShown.delete(id); fxPopupClose(id); }
    });
    renderParty();
  }

  async function inviteFriend(fid) {
    const me = getProfile(currentId);
    if (me.party) return setAddMsg('Вы уже в лобби', true);
    const r = await sb.rpc('party_invite', { p_to: fid });
    if (r.error) return showToast(cloudErr(r.error), true);
    CL.sentInv[fid] = Date.now();
    setTimeout(() => { FX.sig = ''; if (!$('friendsPage').classList.contains('hidden')) renderFriends(); }, 30500);
    FX.sig = '';
    showToast('Приглашение отправлено', false);
    if (!$('friendsPage').classList.contains('hidden')) renderFriends();
  }

  async function acceptInvite(fromId) {
    const r = await sb.rpc('party_accept', { p_from: fromId });
    if (r.error) showToast(cloudErr(r.error), true);
    else { const f = getProfile(fromId); showToast('Вы в лобби с ' + (f ? f.nick : 'другом'), false); }
    await refreshParty();
    renderFriends();
  }

  async function declineInvite(fromId) {
    await sb.rpc('party_decline', { p_from: fromId });
    await refreshParty();
    renderFriends();
  }

  // ----- Личный чат с другом -----
  function dmKey(a, b) { return [a, b].sort().join('|'); }

  async function refreshDM() {
    if (!sb || !M.dmWith) return;
    const fid = M.dmWith;
    const arr = CL.dm[fid] || [];
    const last = arr.length ? arr[arr.length - 1].id : 0;
    const r = await sb.rpc('dm_fetch', { p_with: fid, p_after: last });
    if (r.error || !r.data || !r.data.length) return;
    CL.dm[fid] = arr.concat(r.data);
    if (M.dmWith === fid) renderDM();
  }

  function openDM(fid) {
    const f = getProfile(fid);
    if (!f) return;
    M.dmWith = fid;
    $('dmTitle').textContent = 'Чат с ' + f.nick;
    renderDM();
    $('dmOverlay').classList.remove('hidden');
    refreshDM();
  }

  function renderDM() {
    const list = $('dmList');
    list.textContent = '';
    const msgs = CL.dm[M.dmWith] || [];
    if (!msgs.length) {
      const e = document.createElement('div');
      e.className = 'chat-empty';
      e.textContent = 'Сообщений пока нет';
      list.appendChild(e);
      return;
    }
    msgs.forEach(m => {
      const d = document.createElement('div');
      d.className = 'msg' + (m.from === currentId ? ' mine' : '');
      const from = document.createElement('b');
      const sender = getProfile(m.from);
      from.textContent = sender ? sender.nick : m.from;
      const text = document.createElement('span');
      text.textContent = m.text;
      d.appendChild(from); d.appendChild(text);
      list.appendChild(d);
    });
    list.scrollTop = list.scrollHeight;
  }

  $('dmForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('dmInput').value.trim();
    if (!text || !M.dmWith) return;
    $('dmInput').value = '';
    const r = await sb.rpc('send_dm', { p_to: M.dmWith, p_body: text.slice(0, 200) });
    if (r.error) return showToast(cloudErr(r.error), true);
    await refreshDM();
  });
  $('dmClose').addEventListener('click', () => $('dmOverlay').classList.add('hidden'));
  setInterval(() => { if (!$('dmOverlay').classList.contains('hidden')) refreshDM().catch(() => {}); }, 2500);

  // ===== СВОЙ ПРОФИЛЬ =====
  function renderProfile() {
    if (!currentId) return;
    const p = getProfile(currentId);
    fillAvatar($('psq'), p.avatar, p.nick.charAt(0).toUpperCase());
    renderBanner($('pBanner'), p.banner);
    updateHeader();
    $('pID').textContent = currentId;
    $('pID2').textContent = currentId;
    $('pNick').textContent = p.nick;
    applyNickStyle($('pNick'), $('pIco'), p);
    applyFrame($('pFrame'), p.frame);
    $('pIdHide').classList.toggle('hidden', !p.hideId);
    $('pVerify').classList.toggle('hidden', !p.verified);
    renderPrefix($('pPrefix'), p.prefix);
    $('pWarns').textContent = p.warns + '/1';
    $('pFriends').textContent = String(p.friends.length);

    renderProfileBlock(p, OWN_IDS);
  }

  // Смена аватарки: нажатие на аватарку в профиле
  $('psq').addEventListener('click', () => $('avatarFile').click());
  $('avatarFile').addEventListener('change', function () {
    const file = this.files && this.files[0];
    this.value = '';
    if (!file || !currentId) return;
    const msg = $('avatarMsg');
    if (!file.type.startsWith('image/')) {
      msg.className = 'pmsg bad';
      msg.textContent = 'Выберите изображение';
      return;
    }
    readImage(file, 512, 0.9, (data) => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const s = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        const avUrl = c.toDataURL('image/jpeg', 0.85);
        if (!patchUserCloud(currentId, { avatar: avUrl }, { avatar: avUrl })) {
          msg.className = 'pmsg bad';
          msg.textContent = 'Не удалось сохранить аватарку';
          return;
        }
        msg.className = 'pmsg good';
        msg.textContent = 'Аватарка обновлена';
        renderProfile();
      };
      img.src = data;
    }, () => {
      msg.className = 'pmsg bad';
      msg.textContent = 'Не удалось открыть изображение';
    });
  });

  $('gearBtn').addEventListener('click', openSettings);

  // ===== НАСТРОЙКИ ПРОФИЛЯ =====
  function setSetMsg(text, bad) {
    const m = $('setMsg');
    m.className = 'pmsg ' + (bad ? 'bad' : 'good');
    m.textContent = text;
  }

  function fillNickState(p) {
    const left = p.nickChangedAt ? NICK_COOLDOWN - (Date.now() - p.nickChangedAt) : 0;
    $('setNickSave').disabled = left > 0;
    const msg = $('setNickMsg');
    msg.className = 'pmsg';
    msg.textContent = left > 0
      ? 'Осталось ' + Math.ceil(left / (24 * 60 * MIN)) + ' дн.'
      : '';
  }

  function openSettings() {
    const p = currentId && getProfile(currentId);
    if (!p) return;
    $('setNick').value = p.nick;
    $('setSnow').checked = !!p.snow;
    $('setInvites').checked = p.acceptInvites !== false;
    renderSettingsShop();
    $('setMsg').textContent = '';
    fillNickState(p);
    $('settingsOverlay').classList.remove('hidden');
  }

  $('setClose').addEventListener('click', () => $('settingsOverlay').classList.add('hidden'));

  $('setNickSave').addEventListener('click', () => {
    const p = getProfile(currentId);
    const value = $('setNick').value.trim();
    const msg = $('setNickMsg');
    msg.className = 'pmsg bad';
    if (value.length < 3 || value.length > 20) { msg.textContent = 'Имя должно быть от 3 до 20 символов'; return; }
    if (value === p.nick) { msg.textContent = 'Это уже ваше имя'; return; }
    if (!patchUserCloud(currentId, { nick: value, nickChangedAt: Date.now() }, { nick: value, nick_changed_at: new Date().toISOString() })) { msg.textContent = 'Не удалось сохранить имя'; return; }
    fillNickState(getProfile(currentId));
    msg.className = 'pmsg good';
    msg.textContent = 'Имя изменено. Следующая смена будет доступна через 30 дней.';
    updateHeader();
    renderProfile();
  });

  // Смена аватарки из настроек: передаём файл в общий обработчик профиля
  $('setAvatarBtn').addEventListener('click', () => $('setAvatarFile').click());
  $('setAvatarFile').addEventListener('change', function () {
    const file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    const dt = new DataTransfer();
    dt.items.add(file);
    $('avatarFile').files = dt.files;
    $('avatarFile').dispatchEvent(new Event('change'));
  });

  $('setSnow').addEventListener('change', function () {
    patchUserCloud(currentId, { snow: this.checked }, { snow: this.checked });
    applySnow(this.checked);
  });

  $('setInvites').addEventListener('change', function () {
    patchUserCloud(currentId, { acceptInvites: this.checked }, { accept_party_invites: this.checked });
    if (!this.checked) { CL.invShown.forEach(id => fxPopupClose(id)); }
    showToast(this.checked ? 'Приглашения в лобби включены' : 'Приглашения в лобби выключены', false);
  });

  $('setBannerBtn').addEventListener('click', () => $('setBannerFile').click());

  $('setBannerFile').addEventListener('change', function () {
    const file = this.files && this.files[0];
    this.value = '';
    if (!file || !currentId) return;
    if (!file.type.startsWith('image/')) { setSetMsg('Выберите изображение', true); return; }
    readImage(file, 800, 0.8, (data) => {
      if (!patchUserCloud(currentId, { banner: data }, { banner: data })) {
        setSetMsg('Не хватило места для баннера. Выберите картинку поменьше', true);
        return;
      }
      setSetMsg('Баннер обновлён', false);
      renderProfile();
    }, () => setSetMsg('Не удалось открыть изображение', true));
  });

  $('setBannerClear').addEventListener('click', () => {
    if (!currentId) return;
    patchUserCloud(currentId, { banner: null }, { banner: null });
    setSetMsg('Баннер убран', false);
    renderProfile();
  });

  window.addEventListener('resize', () => { if (SNOW.on) snowResize(); });

  // ===== АДМИН-ПАНЕЛЬ =====
  const ADMIN_PASSWORD = 'led';
  let adminOK = false;
  let adminTarget = null;
  let profTaps = 0, profTapTimer = null;

  // 10 нажатий на «Профиль» подряд (пауза не больше 3 секунд) открывают админ-панель
  document.querySelector('nav button[data-tab="profile"]').addEventListener('click', () => {
    profTaps++;
    clearTimeout(profTapTimer);
    profTapTimer = setTimeout(() => { profTaps = 0; }, 3000);
    if (profTaps >= 10) {
      profTaps = 0;
      clearTimeout(profTapTimer);
      openAdmin();
    }
  });

  function setAdminMsg(text, bad) {
    const m = $('adminMsg');
    m.className = 'pmsg ' + (bad ? 'bad' : 'good');
    m.textContent = text;
  }

  async function checkAdmin() {
    if (adminOK) return true;
    if (!sb) return false;
    const r = await sb.rpc('is_admin');
    adminOK = !r.error && r.data === true;
    return adminOK;
  }
  async function openAdmin() {
    $('adminPage').classList.remove('hidden');
    $('adminLoginMsg').textContent = '';
    setAdminMsg('', false);
    if (await checkAdmin()) {
      $('adminLogin').classList.add('hidden');
      $('adminPanel').classList.remove('hidden');
    } else {
      $('adminPanel').classList.add('hidden');
      $('adminLogin').classList.remove('hidden');
      $('adminPwd').value = '';
      $('adminLoginMsg').className = 'pmsg bad';
      $('adminLoginMsg').textContent = 'Доступ только для администраторов (user_id должен быть в таблице admins)';
    }
  }

  $('adminClose').addEventListener('click', () => $('adminPage').classList.add('hidden'));

  $('adminLoginBtn').addEventListener('click', () => openAdmin());

  function renderAdminCard() {
    const p = adminTarget && getProfile(adminTarget);
    if (!p) { $('adminCard').classList.add('hidden'); return; }
    $('adminCard').classList.remove('hidden');
    $('admId').textContent = p.id;
    $('admNick').textContent = p.nick;
    $('admVerify').classList.toggle('hidden', !p.verified);
    $('admElo').textContent = p.elo;
    $('admVerifyBtn').textContent = p.verified ? 'УБРАТЬ ГАЛОЧКУ' : 'ВЫДАТЬ ГАЛОЧКУ';
    renderPrefix($('admPrefix'), p.prefix);
    $('admPrefixBtn').textContent = p.prefix ? 'УБРАТЬ ПРЕФИКС' : 'ВЫДАТЬ ПРЕФИКС YT';
  }

  $('adminFind').addEventListener('click', async () => {
    const id = $('adminId').value.trim();
    if (!id) { setAdminMsg('Введите ID игрока', true); adminTarget = null; renderAdminCard(); return; }
    const row = await findPlayerCloud(id);
    if (!row) { setAdminMsg('Игрок с таким ID не найден', true); adminTarget = null; renderAdminCard(); return; }
    cacheRows([row]);
    adminTarget = row.id;
    setAdminMsg('', false);
    renderAdminCard();
  });

  $('admEloBtn').addEventListener('click', async () => {
    if (!adminTarget) return setAdminMsg('Сначала найдите игрока', true);
    const delta = parseInt($('admEloDelta').value, 10);
    if (isNaN(delta) || delta === 0) return setAdminMsg('Введите число, например 50 или -30', true);
    const r = await sb.rpc('admin_set_elo', { p_target: adminTarget, p_delta: delta });
    if (r.error) return setAdminMsg(cloudErr(r.error), true);
    cacheRows([r.data]);
    $('admEloDelta').value = '';
    setAdminMsg('Elo ' + (delta > 0 ? 'выдано: +' : 'снято: ') + delta + '. Теперь: ' + r.data.elo, false);
    renderAdminCard();
    if (adminTarget === currentId) renderProfile();
  });

  $('admVerifyBtn').addEventListener('click', async () => {
    if (!adminTarget) return setAdminMsg('Сначала найдите игрока', true);
    const next = !getProfile(adminTarget).verified;
    const r = await sb.rpc('admin_set_verified', { p_target: adminTarget, p_value: next });
    if (r.error) return setAdminMsg(cloudErr(r.error), true);
    cacheRows([r.data]);
    setAdminMsg(next ? 'Галочка выдана' : 'Галочка убрана', false);
    renderAdminCard();
    if (adminTarget === currentId) renderProfile();
  });

  $('admPrefixBtn').addEventListener('click', async () => {
    if (!adminTarget) return setAdminMsg('Сначала найдите игрока', true);
    const next = getProfile(adminTarget).prefix ? null : 'YT';
    const r = await sb.rpc('admin_set_prefix', { p_target: adminTarget, p_prefix: next });
    if (r.error) return setAdminMsg(cloudErr(r.error), true);
    cacheRows([r.data]);
    setAdminMsg(next ? 'Префикс YT выдан' : 'Префикс убран', false);
    renderAdminCard();
    if (adminTarget === currentId) renderProfile();
  });

  // ----- Навигация -----
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('avatar').addEventListener('click', () => showTab('profile'));

  $('logoutBtn').addEventListener('click', () => {
    clearMatchTimers();
    clearLobbyTimers();
    closeMatchPage();
    setPlayState('idle');
    clearNotice();
    if (sb) sb.rpc('queue_leave').then(() => {});
    endMatchLocal();
    applySnow(false);
    closeLobbyRoom();
    adminOK = false;
    if (sb) setTimeout(() => sb.auth.signOut(), 300);
    CL.uid = null; CL.dm = {}; CL.seen = {}; CL.sentInv = {}; CL.reqSeen = new Set(); CL.invShown = new Set(); FX.sig = ''; document.querySelectorAll('#fxPop .fx-pop').forEach(e => e.remove()); CL.reqIn = []; CL.reqOut = []; CL.lobbies = []; CL.msgs = {};
    setSession(null);
    currentId = null;
    form.reset();
    errBox.textContent = '';
    app.classList.add('hidden');
    auth.classList.remove('hidden');
    setAuthMode('login');
  });

  setInterval(() => { if (currentId) refreshBlock(); }, 1000);

  // ----- Старт -----
  setAuthMode('login');
  setInterval(() => { pollCloud().catch(() => {}); }, 4000);
  setInterval(() => { if (sb && currentId) sb.rpc('ping').then(() => {}); }, 30000);
  (async () => {
    if (!sb) { errBox.textContent = 'Supabase не настроен: впишите SUPABASE_URL и SUPABASE_KEY в index.html'; return; }
    try {
      const r = await sb.auth.getSession();
      if (r.data.session) {
        const pid = await syncMe();
        if (pid) { setSession(pid); openApp(pid); afterLogin(); return; }
      }
    } catch (e) {}
    setSession(null);
  })();
})();
