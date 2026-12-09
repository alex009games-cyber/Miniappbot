/**
 * FaroFast v1.0 — ОТДЕЛЬНЫЙ пробный бот только для Harvest.
 * Основной скрипт (__FARO_BOT__) не трогает: свои панель, настройки и ключи хранилища.
 * Если основной бот включён — этот не запустится (чтобы два бота не играли одновременно).
 *
 * Чем отличается от основного:
 *  1. Очки считаются по настоящей формуле игры (из настроек раунда): L×очки_за_фишку + (L−мин)×бонус,
 *     ×множитель монет для монетных цепочек, ×множитель раунда. Выбирается цепочка с максимумом очков.
 *  2. Цепочки до 20 фишек (поиск с лимитом времени), а не до 12.
 *  3. Пауза между ходами считается от МОМЕНТА ОТПРАВКИ прошлого хода, а не от прихода ответа;
 *     следующий ход выбирается, пока фишки падают. Запас сам подстраивается под ошибки 409.
 *  4. Счётчики: очков за ход, мс на ход, ходов и очков за раунд, сравнение со средним основного бота.
 *
 * Консоль: __FARO_FAST__.start() / .stop() / .status()
 */
(function () {
  "use strict";
  var VERSION = "1.0";
  try { if (window.__FARO_FAST__) window.__FARO_FAST__.stop(); } catch (e) {}
  try { var oldP = document.getElementById("faro-fast-panel"); if (oldP) oldP.remove(); } catch (e) {}

  var _fetch = window.fetch.bind(window);
  var cfg = { useDouble: true, keepPermanent: true, maxLen: 20, budget: 15000 };
  try { var sc = JSON.parse(localStorage.getItem("faroFast:cfg") || "null"); if (sc) Object.keys(sc).forEach(function (k) { if (k in cfg) cfg[k] = sc[k]; }); } catch (e) {}
  function saveCfg() { try { localStorage.setItem("faroFast:cfg", JSON.stringify(cfg)); } catch (e) {} }

  var BLOCKED = ["CLOSED", "ENDED", "FINISHED", "FINAL", "BREAK", "WAITING", "FULL", "CANCELLED", "PAUSED", "PREPARING"];

  var running = false, loopId = 0;
  var token = null, deadToken = null, refreshing = null;
  var S = null;                         // последнее состояние {round, entry, tickets, ...}
  var margin = 40, okStreak = 0, wait409 = 0;
  var lastSentAt = 0, prevSentAt = 0, fallMs = 600, bombPts = 200;
  var info = "стоп", errStreak = 0, joinBlockedUntil = 0;
  var stats = { moves: 0, points: 0, bombs: 0, errors: 0, startedAt: 0, msSum: 0, msN: 0, joins: 0 };
  var cur = null;                       // запись текущего раунда
  var rounds = [];
  try { rounds = JSON.parse(localStorage.getItem("faroFast:rounds") || "[]") || []; } catch (e) { rounds = []; }

  function now() { return Date.now(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || (now() + "-" + Math.random()); }
  function num(x, d) { var n = Number(x); return isFinite(n) ? n : d; }
  function log() { try { console.log("[FaroFast]", Array.prototype.slice.call(arguments).join(" ")); } catch (e) {} }

  // ---------- токен ----------
  function readToken() {
    var stores = [];
    try { stores.push(localStorage); } catch (e) {}
    try { stores.push(sessionStorage); } catch (e) {}
    for (var i = 0; i < stores.length; i++) {
      try {
        var raw = stores[i].getItem("faro:session"), o = raw && JSON.parse(raw);
        if (o && typeof o.token === "string" && o.token.length >= 32 && o.token !== deadToken) return o.token;
      } catch (e) {}
    }
    return null;
  }
  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async function () {
      try {
        var tg = window.Telegram && window.Telegram.WebApp, init = tg && tg.initData;
        if (init) {
          var r = await _fetch("/api/auth/telegram", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ initData: init }) });
          if (r.ok) {
            var d = await r.json();
            if (d && d.token) {
              token = d.token; deadToken = null;
              try { localStorage.setItem("faro:session", JSON.stringify({ token: d.token, mode: d.mode || "TELEGRAM" })); } catch (e) {}
              log("сессия обновлена"); return true;
            }
          }
        }
        try { window.dispatchEvent(new Event("faro:unauthorized")); } catch (e) {}
        for (var i = 0; i < 8; i++) { await sleep(1000); var t = readToken(); if (t) { token = t; return true; } }
      } catch (e) {}
      return false;
    })().finally(function () { refreshing = null; });
    return refreshing;
  }
  async function api(method, path, body, retry) {
    var t = token || readToken();
    if (!t) { if (!retry && (await refresh())) return api(method, path, body, true); return { ok: false, status: 0, text: "no token" }; }
    token = t;
    try {
      var res = await _fetch("/api" + path, {
        method: method, cache: "no-store",
        headers: { Authorization: "Bearer " + t, "Content-Type": "application/json", Accept: "application/json", "X-Faro-Precision": "4" },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      if (res.status === 401) { deadToken = t; token = null; if (!retry && (await refresh())) return api(method, path, body, true); return { ok: false, status: 401, text: "401" }; }
      var text = await res.text(), data = null; try { data = JSON.parse(text); } catch (e) {}
      return { ok: res.ok, status: res.status, data: data, text: text };
    } catch (e) { return { ok: false, status: 0, text: String(e) }; }
  }

  // ---------- выбор хода ----------
  var NB_D = null, NB_S = null;
  function buildNb(diag) {
    var out = [];
    for (var i = 0; i < 36; i++) {
      var r = Math.floor(i / 6), c = i % 6, l = [];
      for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        if (!diag && Math.abs(dr) + Math.abs(dc) !== 1) continue;
        var nr = r + dr, nc = c + dc;
        if (nr < 0 || nr > 5 || nc < 0 || nc > 5) continue;
        l.push(nr * 6 + nc);
      }
      out.push(l);
    }
    return out;
  }
  function chainValue(L, type, conf, mult) {
    var min = num(conf.minimumChain, 3);
    if (L < min) return 0;
    var tp = num(conf.tilePoints, 5), cb = num(conf.comboBonus, 3), cm = num(conf.coinMultiplier, 2);
    return (L * tp + (L - min) * cb) * (type === 3 ? cm : 1) * mult;
  }
  function bestPath(board, conf, mult, opts) {
    opts = opts || {};
    var maxLen = opts.maxLen || cfg.maxLen, budget = opts.budget || cfg.budget;
    var min = num(conf.minimumChain, 3), diag = conf.diagonal !== false;
    if (diag) { NB_D = NB_D || buildNb(true); } else { NB_S = NB_S || buildNb(false); }
    var NB = diag ? NB_D : NB_S, best = null;
    for (var c = 0; c < 5; c++) {
      var tiles = [];
      for (var i = 0; i < 36; i++) if (board[i] === c) tiles.push(i);
      if (tiles.length < min) continue;
      var cap = Math.min(tiles.length, maxLen);
      var ceiling = chainValue(cap, c, conf, mult);
      if (best && ceiling <= best.pts) continue;
      var nodes = 0, used = new Uint8Array(36), path = [];
      var dfs = function (c2) {
        if (nodes++ > budget) return;
        var L = path.length;
        if (L >= min) {
          var v = chainValue(L, c2, conf, mult);
          if (!best || v > best.pts) best = { tiles: path.slice(), pts: v, type: c2 };
        }
        if (L >= maxLen) return;
        if (best && best.type === c2 && best.tiles.length >= cap) return;
        var nb = NB[path[L - 1]];
        for (var k = 0; k < nb.length; k++) {
          var n = nb[k];
          if (used[n] || board[n] !== c2) continue;
          used[n] = 1; path.push(n);
          dfs(c2);
          path.pop(); used[n] = 0;
          if (nodes > budget) return;
        }
      };
      for (var s = 0; s < tiles.length && nodes <= budget; s++) {
        used[tiles[s]] = 1; path.push(tiles[s]);
        dfs(c);
        path.pop(); used[tiles[s]] = 0;
        if (best && best.type === c && best.tiles.length >= cap) break;
      }
    }
    return best;
  }
  function decide(st) {
    var conf = st.round.config || {}, board = st.entry.board, mult = num(st.entry.scoreMultiplier, 1);
    var bi = board.indexOf(5), best = bestPath(board, conf, mult);
    if (bi >= 0 && bombPts >= (best ? best.pts : 0)) return { kind: "BOMB", tiles: [bi], pts: bombPts };
    if (best) return { kind: "COLLECT", tiles: best.tiles, pts: best.pts };
    if (bi >= 0) return { kind: "BOMB", tiles: [bi], pts: bombPts };
    return null;
  }

  // ---------- учёт раундов ----------
  function saveRounds() { try { localStorage.setItem("faroFast:rounds", JSON.stringify(rounds.slice(-40))); } catch (e) {} }
  function recFor(id) {
    if (cur && cur.id === id) return cur;
    cur = { id: id, ts: now(), points: 0, moves: 0, bombs: 0, first: 0, last: 0 };
    rounds.push(cur); if (rounds.length > 40) rounds.shift(); saveRounds();
    return cur;
  }
  function mainAvg() {
    try {
      var h = JSON.parse(localStorage.getItem("faroBot:hist") || "[]").filter(function (r) { return r.moves > 0 || r.done; }).slice(-10);
      if (!h.length) return null;
      return h.reduce(function (a, r) { return a + (r.score != null && r.done ? r.score : r.points); }, 0) / h.length;
    } catch (e) { return null; }
  }
  function myAvg() {
    var r = rounds.filter(function (x) { return x.moves > 0; }).slice(-10);
    if (!r.length) return null;
    return r.reduce(function (a, x) { return a + x.points; }, 0) / r.length;
  }
  function mainRunning() {
    try { return !!(window.__FARO_BOT__ && window.__FARO_BOT__.cfg && window.__FARO_BOT__.cfg.enabled); } catch (e) { return false; }
  }

  // ---------- цикл ----------
  async function getState() {
    var r = await api("GET", "/v1/harvest");
    if (!r.ok || !r.data) { stats.errors++; info = "GET harvest: HTTP " + r.status; return null; }
    return r.data;
  }
  function ticketsOk(t) {
    if (!t) return true;
    var free = num(t.free, 0), ad = num(t.ad, 0), perm = num(t.purchased, 0), exp = free + ad;
    if (free + ad + perm <= 0) return false;
    if (cfg.keepPermanent && exp <= 0) return false;
    return true;
  }
  async function step(myLoop) {
    if (mainRunning()) { info = "основной бот включён — стоп"; stop(true); return; }
    if (!S || !S.round) { S = await getState(); if (!S) { await sleep(2000); return; } }
    var round = S.round, st = String(round.status || "").toUpperCase();
    if (round.config && round.config.fallMilliseconds) fallMs = num(round.config.fallMilliseconds, 600);

    if (BLOCKED.indexOf(st) >= 0) {
      if (st === "FINAL" && S.entry && cur && cur.id === round.id) {
        cur.score = num(S.entry.score, cur.points); cur.prize = S.entry.prize != null ? num(S.entry.prize, null) : null; saveRounds(); cur = null;
      }
      info = "жду новый раунд (" + st + ")"; S = null; await sleep(1500); return;
    }
    if (!S.entry) {
      if (now() < joinBlockedUntil) { info = "жду билеты…"; await sleep(1500); return; }
      if (!ticketsOk(S.tickets)) { info = "нет подходящих билетов — жду"; joinBlockedUntil = now() + 60000; S = null; return; }
      var helpers = (cfg.useDouble && num(S.doublePointsAvailable, 0) > 0) ? ["DOUBLE_POINTS"] : [];
      var j = await api("POST", "/v1/harvest/" + round.id + "/join", helpers.length ? { helpers: helpers } : {});
      if (j.ok && j.data && j.data.entry) { S = Object.assign({}, S, { entry: j.data.entry }); stats.joins++; lastSentAt = 0; info = "вошёл в раунд"; return; }
      var tx = String(j.text || "").toUpperCase();
      joinBlockedUntil = now() + (/TICKET|INSUFFICIENT|NOT_ENOUGH|COINS/.test(tx) ? 300000 : 3000);
      info = "вход: HTTP " + j.status; S = null; await sleep(1000); return;
    }
    var board = S.entry.board;
    if (!Array.isArray(board) || board.length < 36) { S = null; await sleep(1000); return; }

    var d = decide(S);
    if (!d) { info = "ходов нет"; S = null; await sleep(1500); return; }

    // ждём окончания падения фишек: отсчёт от момента ОТПРАВКИ прошлого хода
    var need = lastSentAt + fallMs + margin - now();
    if (need > 0) await sleep(need);
    if (!running || myLoop !== loopId) return;

    var rec = null;
    for (var attempt = 0; attempt < 6; attempt++) {
      var sentAt = now();
      var r = await api("POST", "/v1/harvest/" + round.id + "/moves", { requestId: uuid(), sequence: S.entry.sequence, kind: d.kind, tiles: d.tiles });
      if (r.ok && r.data) {
        var points = num(r.data.result && r.data.result.points, 0);
        if (prevSentAt) { stats.msSum += sentAt - prevSentAt; stats.msN++; }
        prevSentAt = sentAt; lastSentAt = sentAt + (d.kind === "BOMB" ? 250 : 0);
        okStreak++; if (okStreak >= 15 && margin > 10) { margin -= 5; okStreak = 0; }
        stats.moves++; stats.points += points; if (d.kind === "BOMB") { stats.bombs++; bombPts = points || bombPts; }
        rec = recFor(round.id); rec.points += points; rec.moves++; if (d.kind === "BOMB") rec.bombs++; if (!rec.first) rec.first = now(); rec.last = now();
        if (rec.moves % 5 === 0) saveRounds();
        S = r.data.entry ? Object.assign({}, S, { entry: r.data.entry }) : null;
        errStreak = 0; info = "играю";
        return;
      }
      if (/WAIT_FOR_THE_TILES/.test(r.text || "")) { margin = Math.min(margin + 30, 400); okStreak = 0; wait409++; await sleep(60); continue; }
      stats.errors++; errStreak++; info = "ход: HTTP " + r.status; S = null;
      await sleep(Math.min(8000, 500 * errStreak));
      return;
    }
  }
  async function loop(myLoop) {
    while (running && myLoop === loopId) {
      try { await step(myLoop); }
      catch (e) { stats.errors++; info = "сбой: " + e; S = null; await sleep(1500); }
    }
  }

  // ---------- панель ----------
  var panel = null, el = {};
  function h(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function fmt(x) { x = Number(x); return isFinite(x) ? Math.round(x).toLocaleString("ru-RU") : "—"; }
  function buildPanel() {
    if (panel && document.body && document.body.contains(panel)) return;
    if (!document.body) return;
    panel = h("div", "position:fixed;left:8px;bottom:90px;z-index:2147483645;width:230px;padding:10px;border-radius:14px;background:rgba(14,15,24,.96);border:1px solid rgba(255,255,255,.12);color:#e8e8f2;font:12px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.6)");
    panel.id = "faro-fast-panel";
    var head = h("div", "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px");
    head.appendChild(h("b", "font-size:13px", "FaroFast " + VERSION + " (проба)"));
    var min = h("button", "border:0;border-radius:8px;background:rgba(255,255,255,.1);color:#fff;padding:2px 9px", "–");
    head.appendChild(min); panel.appendChild(head);
    var body = h("div"); panel.appendChild(body);
    min.addEventListener("click", function () { body.style.display = body.style.display === "none" ? "block" : "none"; });
    el.status = h("div", "margin-bottom:4px;color:#8cf5b5", "стоп");
    el.m1 = h("div", "color:#b9bdd6"); el.m2 = h("div", "color:#b9bdd6"); el.m3 = h("div", "color:#b9bdd6;margin-bottom:6px"); el.cmp = h("div", "margin-bottom:6px;color:#ffd37a");
    [el.status, el.m1, el.m2, el.m3, el.cmp].forEach(function (x) { body.appendChild(x); });
    var row = h("div", "display:flex;gap:6px;margin-bottom:6px");
    el.go = h("button", "flex:1;border:0;border-radius:10px;padding:10px;font:700 13px system-ui;color:#fff;background:#2a8", "START");
    el.go.addEventListener("click", function () { running ? stop() : start(); });
    row.appendChild(el.go); body.appendChild(row);
    function tog(label, key) {
      var b = h("button", "width:100%;text-align:left;border:0;border-radius:9px;padding:7px 9px;margin-bottom:4px;color:#fff;font:12px system-ui", "");
      b.addEventListener("click", function () { cfg[key] = !cfg[key]; saveCfg(); render(); });
      b._upd = function () { b.textContent = (cfg[key] ? "● " : "○ ") + label; b.style.background = cfg[key] ? "#2a6a4a" : "#3a3a3a"; };
      body.appendChild(b); return b;
    }
    el.t1 = tog("x2 очки при входе", "useDouble"); el.t2 = tog("Беречь постоянные билеты", "keepPermanent");
    document.body.appendChild(panel); render();
  }
  function render() {
    try {
      buildPanel(); if (!panel) return;
      panel.style.display = /^\/fishing(\/|$)/.test(location.pathname || "") ? "none" : "block";
      el.status.textContent = (running ? "▶ " : "■ ") + info;
      var ppm = stats.startedAt && now() - stats.startedAt > 30000 ? stats.points / ((now() - stats.startedAt) / 60000) : 0;
      el.m1.textContent = "Ходов " + stats.moves + " · очки " + fmt(stats.points) + " · бомб " + stats.bombs;
      el.m2.textContent = "Очков/ход " + (stats.moves ? (stats.points / stats.moves).toFixed(1) : "—") + " · мс/ход " + (stats.msN ? Math.round(stats.msSum / stats.msN) : "—") + " · " + fmt(ppm) + "/мин";
      el.m3.textContent = "Запас " + margin + " мс · ошибок 409: " + wait409 + " · падение " + fallMs + " мс";
      var a = myAvg(), b = mainAvg();
      el.cmp.textContent = "Среднее за раунд (10): проба " + (a != null ? fmt(a) : "—") + " · основной " + (b != null ? fmt(b) : "—");
      el.go.textContent = running ? "■ STOP" : "▶ START"; el.go.style.background = running ? "#844" : "#2a8";
      el.t1._upd(); el.t2._upd();
    } catch (e) {}
  }
  setInterval(render, 1000);

  function start() {
    if (running) return "already";
    if (mainRunning()) { info = "сначала останови основной бот"; render(); return "main-running"; }
    running = true; stats.startedAt = now(); stats.moves = stats.points = stats.bombs = stats.errors = 0; stats.msSum = stats.msN = 0; wait409 = 0;
    prevSentAt = 0; lastSentAt = 0; S = null; info = "запускаю…"; joinBlockedUntil = 0;
    loopId++; loop(loopId); render(); return "started";
  }
  function stop(silent) { running = false; loopId++; if (!silent) info = "стоп"; render(); return "stopped"; }

  window.__FARO_FAST__ = {
    version: VERSION, cfg: cfg, start: start, stop: stop,
    status: function () { return { running: running, info: info, margin: margin, wait409: wait409, stats: stats, myAvg: myAvg(), mainAvg: mainAvg() }; },
    _bestPath: bestPath, _chainValue: chainValue
  };
  buildPanel();
  console.log("[FaroFast] v" + VERSION + " готов (проба). Останови основной бот и нажми START.");
})();
