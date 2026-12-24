/**
 * FaroBot v1.24.0  (основа — 1.4.0, без турбо)
 *
 * Вставь в консоль (Eruda) на странице Faro. Появится плавающая панель:
 *   START / STOP, выбор скорости, переключатели автоматизаций, статистика, лог.
 *
 * Что умеет:
 *  - Harvest: цепочки + бомбы, ждёт анимацию фишек (нет ошибок 409)
 *  - Авто-раунды: сам заходит в новый раунд (join), можно с x2-очками
 *  - Автосессия: при 401 сам обновляет токен (через Telegram initData)
 *  - Daily, Фарм (старт/клейм станций), Задания (claim), Колесо (бесплатные спины)
 *  - Watchdog, повтор при ошибках с паузой, "не засыпать" (wake lock)
 *  - Лимиты: по ходам и по минутам
 *  - 1.24: макросы переписаны (выбор задания по числу реклам, исправления, новый редактор, расписание, импорт/экспорт); HUD на экране
 *  - 1.23: вкладка «Макросы» — цепочки шагов (перейти в раздел → открыть задание → смотреть рекламу → реклама за билеты → играть до конца билетов …)
 *  - 1.22: меню по категориям (8 вкладок, сворачиваемые группы); вкладка «Оптим.» — ускорение самого приложения;
 *          авто-«Продолжить» на экране итогов раунда; таймер раунда: бот сам готовится ко входу и заходит сразу при старте
 *  - Снеговик (Snowball Invasion): тап по снеговику, как только в кошельке есть снежок (учится по одному твоему нажатию)
 *  - Окно «Поздравляем / получить награду»: само закрывается (кнопка в окне нажимается через паузу)
 *  - Каталог рыб (по API, без открытия каталога) + топ рыбалки по точному адресу
 *  - Каталог рыб (старое описание): авто-сбор монет за открытые виды (нажимает кнопку «забрать» в карточке рыбы)
 *  - Награды по времени (timed rewards): авто-клейм бесплатных шагов подряд (платные за Stars не трогает)
 *  - Вкладка «События»: рыбалка и Harvest-событие (фаза, таймеры, билеты, место), календарь недели, топ события
 *  - Режим «без лагов на рыбалке»: панель прячется, фоновые проверки на паузе, пока открыта рыбалка
 *  - Прогноз места: на каком месте закончишь период (диапазон), какая награда светит
 *  - Защита от вылета: ошибки рекламы/сети больше не вызывают экран «Перезагрузите приложение»
 *  - Окупаемость билета: очки/монеты за билет и лучшие часы суток по твоей истории
 *  - Цель по топу: сколько не хватает, когда достигнешь, успеваешь ли; слежка за игроками (до 3)
 *  - Возврат из фона: после сворачивания/заморозки бот сам продолжает; режим «Держать в фоне» (эксперимент)
 *  - Блок рекламы: убирает рекламу всех сетей, кроме Adsgram (элементы + запросы + новые скрипты)
 *  - Авто-закрытие рекламы: нажимает только крестик, когда реклама сама его показала (Adexium, GigaPub, RichAds и др.)
 *  - Реклама за билеты (Harvest): нажимает кнопку «Watch ad», показ и зачёт делает приложение
 *  - Блок ссылок: запрещает переходы в браузер/Telegram (реклама Adsgram работает)
 *  - Топы Harvest (сутки/неделя/месяц): награды по местам, кто на каком месте и сколько очков
 *  - Умные билеты: тратит сгорающие (00:00 UTC), бережёт постоянные, ждёт пополнения
 *  - Новый интерфейс в стиле Rayfield/Tokyo: вкладки, переключатели, слайдеры, темы
 *  - Реклама: переключатель «Реклама» сам нажимает кнопку «Watch ad» в задании
 *    (откройте задание с рекламой; показ и засчитывание делает само приложение)
 *
 * Консоль: __FARO_BOT__.start() / .stop() / .status() / .speed("safe|normal|fast")
 */
(function () {
  "use strict";
  const VERSION = "1.24.0";
  const TAG = "[FaroBot]";

  // убрать предыдущий экземпляр
  try { if (window.__FARO_BOT__ && window.__FARO_BOT__.stop) window.__FARO_BOT__.stop(); } catch (e) {}
  try { var oldPanel = document.getElementById("faro-bot-panel"); if (oldPanel) oldPanel.remove(); } catch (e) {}

  // ---------- настройки ----------
  const SPEEDS = {
    safe:   { delayMin: 800, delayMax: 1600, thinkMin: 250, thinkMax: 700 },
    normal: { delayMin: 300, delayMax: 600,  thinkMin: 80,  thinkMax: 200 },
    fast:   { delayMin: 120, delayMax: 300,  thinkMin: 20,  thinkMax: 80 },
  };
  const SPEED_LABELS = { safe: "Медленно", normal: "Норм", fast: "Быстро" };

  const cfg = {
    enabled: false,
    speed: "fast",
    minChain: 3,
    diagonal: true,
    preferCoins: true,
    preferLong: true,
    // автоматизации (переключатели на панели)
    useBombs: true,
    autoJoin: true,
    useDouble: true,
    autoDaily: true,
    autoFarm: true,
    autoTasks: true,
    autoWheel: true,
    autoSession: true,
    wakeLock: true,
    autoAds: false,
    autoTicketAds: false,
    adStopAt: 0,
    linkGuard: true,
    blockAds: false,
    keepAlive: false,
    liteFishing: true,
    crashShield: true,
    shieldAll: false,
    autoReload: false,
    forecastOn: true,
    autoTimed: true,
    autoCatalog: true,
    autoReveal: true,
    autoSnow: false,
    hudOn: false,
    hudItems: ["tickets", "coins", "score", "round"],
    hudCompact: false,
    hudRow: false,
    hudLock: false,
    hudScale: 1,
    hudOpacity: 0.95,
    hudPos: null,
    joinLeadMs: 1200,
    fastPollMs: 250,
    autoContinue: true,
    contBotOnly: true,
    contDelay: 1,
    contSel: null,
    optEnabled: false,
    optOnlyFishing: false,
    optAnim: true,
    optBlur: true,
    optShadows: false,
    optAnalytics: true,
    optImg: true,
    optFps: false,
    fpsCap: 30,
    snowMin: 1,
    snowTap: null,
    revealDelay: 1,
    eventWatch: true,
    goal: null,
    watch: [],
    autoCloseAds: false,
    closeMinSec: 3,
    closeAdsgram: false,
    closeSel: [],
    smartTickets: true,
    keepPermanent: true,
    reserveTickets: 0,
    // лимиты (0 = без лимита)
    maxMoves: 0,
    maxMinutes: 0,
    // прочее
    autoResume: true,
    reloadOnStuck: false, // перезагружать страницу при зависании (нужен автоинжектор скрипта)
    log: true,
  };
  Object.assign(cfg, SPEEDS.fast);

  const TOGGLES = [
    ["useBombs", "Бомбы"], ["autoJoin", "Авто-раунды"], ["useDouble", "x2 очки"],
    ["autoDaily", "Daily"], ["autoFarm", "Фарм"], ["autoTasks", "Задания"],
    ["autoWheel", "Колесо"], ["autoSession", "Автосессия"], ["wakeLock", "Не засыпать"], ["autoAds", "Реклама"],
  ];
  const PERSIST = TOGGLES.map(function (t) { return t[0]; }).concat(["speed", "maxMoves", "maxMinutes", "autoResume", "reloadOnStuck", "smartTickets", "keepPermanent", "reserveTickets", "autoTicketAds", "adStopAt", "linkGuard", "blockAds", "keepAlive", "liteFishing", "crashShield", "shieldAll", "autoReload", "forecastOn", "autoTimed", "autoCatalog", "autoReveal", "revealDelay", "hudOn", "hudItems", "hudCompact", "hudRow", "hudLock", "hudScale", "hudOpacity", "hudPos", "autoSnow", "snowMin", "snowTap", "joinLeadMs", "fastPollMs", "autoContinue", "contBotOnly", "contDelay", "contSel", "optEnabled", "optOnlyFishing", "optAnim", "optBlur", "optShadows", "optAnalytics", "optImg", "optFps", "fpsCap", "eventWatch", "goal", "watch", "autoCloseAds", "closeMinSec", "closeAdsgram", "closeSel"]);

  function loadCfg() {
    try {
      var o = JSON.parse(localStorage.getItem("faroBot:cfg") || "null");
      if (o) PERSIST.forEach(function (k) { if (k in o) cfg[k] = o[k]; });
      if (SPEEDS[cfg.speed]) Object.assign(cfg, SPEEDS[cfg.speed]);
    } catch (e) {}
  }
  function saveCfg() {
    try {
      var o = {}; PERSIST.forEach(function (k) { o[k] = cfg[k]; });
      localStorage.setItem("faroBot:cfg", JSON.stringify(o));
    } catch (e) {}
  }
  loadCfg();

  // ---------- состояние ----------
  let token = null;
  let deadToken = null;
  let lastHarvest = null;
  let busy = false, stopFlag = false, timer = null;
  let lastError = "";
  let errStreak = 0, failStreak = 0;
  let waitHit = false, lastMoveAt = 0, fallMs = 600, margin = 30;
  let joinBlockedUntil = 0;
  let lastTickets = null, waitReason = "", refetchAfterBlock = false, gateActive = false, gateRefetchAt = 0;
  let lastProgress = Date.now(), stuckResets = 0;
  let refreshing = null, extraBusy = false, wakeLockObj = null;
  const extra = { daily: 0, farm: 0, tasks: 0, wheel: 0, timed: 0, catalog: 0 };
  const taskTried = {};
  const noteAt = {};
  const stats = { macroRuns: 0, analyticsBlocked: 0, continues: 0, snowThrows: 0, reveals: 0, catalogClaims: 0, shielded: 0, resumes: 0, adsBlocked: 0, adClosed: 0, adViews: 0, blocked: 0, moves: 0, bombs: 0, points: 0, best: 0, joins: 0, claims: 0, refreshes: 0, errors: 0, startedAt: 0 };

  function now() { return Date.now(); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || (now() + "-" + Math.random()); }

  function log() {
    var m = Array.prototype.slice.call(arguments).map(String).join(" ");
    if (cfg.log) console.log(TAG, m);
    uiLog(m);
  }
  function warn() {
    var m = Array.prototype.slice.call(arguments).map(String).join(" ");
    console.warn(TAG, m);
    lastError = m; stats.errors++;
    uiLog("! " + m, true);
  }
  function note(msg) { // не спамить одинаковыми сообщениями
    if (noteAt[msg] && now() - noteAt[msg] < 20000) return;
    noteAt[msg] = now(); log(msg);
  }

  // ---------- режим «без лагов на рыбалке» ----------
  // Пока открыта рыбалка (/fishing), панель скрыта, а фоновые проверки бота стоят на паузе:
  // ничего не рисуется поверх игры и не нагружает телефон. Выйди из рыбалки — панель вернётся.
  function inFishing() {
    try { return !!cfg.liteFishing && /^\/fishing(\/|$)/.test(location.pathname || ""); } catch (e) { return false; }
  }

  // ---------- защита от экрана «Перезагрузите приложение» ----------
  // В коде приложения любая необработанная ошибка (window «error») или отклонённый промис
  // («unhandledrejection») на странице — даже от рекламного SDK или сети — включает экран
  // «Перезагрузите приложение». Мы перехватываем такие события раньше приложения (capture) и
  // гасим те, что пришли не из кода самого приложения, а также сетевые сбои.
  // Обычные ошибки приложения по умолчанию не трогаем; режим «Глушить все ошибки» гасит и их.
  var shieldLast = [], crashSeenAt = 0, crashClickAt = 0;
  var NETERR = /failed to fetch|networkerror|load failed|network request failed|blocked by farobot|aborted|abort|timeout|timed out|err_|offline|socket|websocket|unexpected token|json/i;
  function fromAppCode(txt) { return /\/assets\/index-[\w-]+\.js/.test(String(txt || "")); }
  function shieldHit(kind, msg, where) {
    stats.shielded++;
    shieldLast.unshift({ t: new Date().toTimeString().slice(0, 8), kind: kind, msg: String(msg).slice(0, 160), where: String(where || "").slice(0, 100) });
    if (shieldLast.length > 12) shieldLast.pop();
    log("🛡 перехвачена ошибка (" + kind + "): " + String(msg).slice(0, 110));
  }
  try {
    window.addEventListener("error", function (ev) {
      try {
        if (!cfg.crashShield) return;
        if (!ev.message && !ev.error) return; // ошибки загрузки ресурсов не трогаем
        var st = (ev.error && ev.error.stack) || "";
        var isApp = fromAppCode(ev.filename) || fromAppCode(st);
        if (cfg.shieldAll || !isApp || NETERR.test(String(ev.message || ""))) {
          ev.stopImmediatePropagation(); ev.preventDefault();
          shieldHit("error", ev.message || (ev.error && ev.error.message) || "error", ev.filename);
        }
      } catch (e) {}
    }, true);
    window.addEventListener("unhandledrejection", function (ev) {
      try {
        if (!cfg.crashShield) return;
        var r = ev.reason, msg = String((r && r.message) || r || ""), st = (r && r.stack) || "";
        var net = NETERR.test(msg) || (r && (r.name === "AbortError" || r.name === "NetworkError"));
        if (cfg.shieldAll || net || !fromAppCode(st)) {
          ev.stopImmediatePropagation(); ev.preventDefault();
          shieldHit("promise", msg || "promise", st.split("\n")[1] || "");
        }
      } catch (e) {}
    }, true);
  } catch (e) {}

  // экран «Перезагрузите приложение» всё же появился
  setInterval(function () {
    try {
      var crash = document.querySelector(".client-crash-screen");
      if (!crash) { crashSeenAt = 0; return; }
      if (!crashSeenAt) {
        crashSeenAt = now();
        warn("приложение показало экран перезагрузки");
        notify("⚠ Приложение упало — нужна перезагрузка", "err");
        shieldLast.slice(0, 3).forEach(function (x) { log("последняя ошибка: " + x.msg); });
      }
      if (cfg.autoReload && now() - crashSeenAt > 4000 && now() - crashClickAt > 10000) {
        var b = crash.querySelector("button");
        if (b) { crashClickAt = now(); log("авто-перезагрузка приложения"); b.click(); }
      }
    } catch (e) {}
  }, 1000);

  // ---------- токен / сессия ----------
  function readStoredSession() {
    var stores = [];
    try { stores.push(localStorage); } catch (e) {}
    try { stores.push(sessionStorage); } catch (e) {}
    for (var si = 0; si < stores.length; si++) {
      try {
        var raw = stores[si].getItem("faro:session");
        if (!raw) continue;
        var obj = JSON.parse(raw);
        if (obj && typeof obj.token === "string" && obj.token.length >= 32) return obj.token;
      } catch (e) {}
    }
    return null;
  }
  function isDead(t) { return deadToken && t && (t === deadToken || ("Bearer " + t) === deadToken || t === ("Bearer " + deadToken)); }
  function ensureToken() {
    if (token && !isDead(token)) return token;
    token = null;
    var t = readStoredSession();
    if (t && !isDead(t)) { token = t; log("токен из storage"); }
    return token;
  }
  function authHeaders() {
    var t = ensureToken();
    if (!t) return null;
    return {
      Authorization: t.indexOf("Bearer ") === 0 ? t : "Bearer " + t,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Faro-Precision": "4",
    };
  }

  var _fetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    if (optWant && cfg.optAnalytics && analyticsHost(url)) { stats.analyticsBlocked++; return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } }); }
    if (cfg.blockAds && adHostBlocked(url)) { stats.adsBlocked++; throw new TypeError("blocked by FaroBot"); }
    try {
      var h = (init && init.headers) || (input && input.headers);
      if (h) {
        var auth = (typeof h.get === "function" && (h.get("Authorization") || h.get("authorization"))) || h.Authorization || h.authorization;
        if (auth && String(auth).indexOf("Bearer ") === 0 && !isDead(String(auth))) token = String(auth);
      }
    } catch (e) {}
    var res = await _fetch(input, init);
    if (/\/(?:api\/)?v1\/harvest(\?|$|\/?$)/.test(url) && !/\/moves|\/invoice|\/shop|\/ad-|\/orders|\/discovery/.test(url)) {
      try {
        var data = await res.clone().json();
        if (data && (data.entry || data.round)) {
          lastHarvest = data;
          if (data.tickets) lastTickets = data.tickets;
          if (cfg.enabled && !busy) schedule(400);
        }
      } catch (e) {}
    }
    return res;
  };

  async function refreshSession() {
    if (refreshing) return refreshing;
    refreshing = (async function () {
      var tg = window.Telegram && window.Telegram.WebApp;
      var init = tg && tg.initData;
      if (init) {
        try {
          var r = await _fetch("/api/auth/telegram", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ initData: init }),
          });
          if (r.ok) {
            var d = await r.json();
            if (d && d.token) {
              token = "Bearer " + d.token; deadToken = null;
              try { localStorage.setItem("faro:session", JSON.stringify({ token: d.token, mode: d.mode || "TELEGRAM" })); } catch (e) {}
              stats.refreshes++; log("сессия обновлена"); notify("Сессия обновлена", "ok");
              return true;
            }
          } else { warn("auth/telegram " + r.status); }
        } catch (e) { warn("auth: " + e); }
      }
      // запасной путь: пусть приложение само перелогинится
      try { window.dispatchEvent(new Event("faro:unauthorized")); } catch (e) {}
      for (var i = 0; i < 8; i++) {
        await sleep(1000);
        var t = readStoredSession();
        if (t && !isDead(t)) { token = t; stats.refreshes++; log("сессия обновлена приложением"); return true; }
      }
      warn("не удалось обновить сессию");
      return false;
    })().finally(function () { refreshing = null; });
    return refreshing;
  }

  // универсальный вызов API (с авто-обновлением сессии при 401)
  async function call(method, path, body, isRetry) {
    var h = authHeaders();
    if (!h) {
      if (cfg.autoSession && !isRetry && (await refreshSession())) return call(method, path, body, true);
      return { ok: false, status: 0, text: "no token" };
    }
    try {
      var res = await _fetch("/api" + path, {
        method: method, headers: h, cache: "no-store",
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401) {
        deadToken = h.Authorization; token = null;
        if (cfg.autoSession && !isRetry && (await refreshSession())) return call(method, path, body, true);
        return { ok: false, status: 401, text: "401" };
      }
      var text = await res.text();
      var data = null; try { data = JSON.parse(text); } catch (e) {}
      return { ok: res.ok, status: res.status, data: data, text: text };
    } catch (e) {
      return { ok: false, status: 0, text: String(e) };
    }
  }

  // ---------- логика поля ----------
  function neighbors(i, diagonal) {
    var r = Math.floor(i / 6), c = i % 6, out = [];
    for (var dr = -1; dr <= 1; dr++) {
      for (var dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        if (!diagonal && Math.abs(dr) + Math.abs(dc) !== 1) continue;
        var nr = r + dr, nc = c + dc;
        if (nr < 0 || nr > 5 || nc < 0 || nc > 5) continue;
        out.push(nr * 6 + nc);
      }
    }
    return out;
  }

  function findPaths(board, minChain, diagonal) {
    var results = [], seenKey = {};
    function keyOf(p) { return p.slice().sort(function (a, b) { return a - b; }).join(","); }
    function dfs(path, type, used) {
      if (path.length >= minChain) {
        var k = keyOf(path);
        if (!seenKey[k]) { seenKey[k] = 1; results.push({ tiles: path.slice(), type: type, len: path.length, hasCoin: type === 3 }); }
      }
      if (path.length >= 12) return;
      var nbs = neighbors(path[path.length - 1], diagonal);
      for (var i = 0; i < nbs.length; i++) {
        var ni = nbs[i];
        if (used[ni] || board[ni] !== type || board[ni] === 5) continue;
        used[ni] = 1; path.push(ni);
        dfs(path, type, used);
        path.pop(); used[ni] = 0;
      }
    }
    for (var s = 0; s < 36; s++) {
      var t = board[s];
      if (t == null || t < 0 || t === 5) continue;
      var used = new Uint8Array(36); used[s] = 1;
      dfs([s], t, used);
    }
    results.sort(function (a, b) { return b.len - a.len; });
    var filtered = [], covered = {};
    for (var ri = 0; ri < results.length; ri++) {
      var p = results[ri];
      var all = p.tiles.every(function (x) { return covered[p.type + ":" + x]; });
      if (all && p.len < 8) continue;
      filtered.push(p);
      for (var ti = 0; ti < p.tiles.length; ti++) covered[p.type + ":" + p.tiles[ti]] = 1;
      if (filtered.length >= 40) break;
    }
    return filtered;
  }

  function rank(paths) {
    return paths.slice().sort(function (a, b) {
      if (cfg.preferCoins && a.hasCoin !== b.hasCoin) return a.hasCoin ? -1 : 1;
      if (cfg.preferLong && a.len !== b.len) return b.len - a.len;
      return 0;
    });
  }

  // ---------- Harvest API ----------
  async function getState() {
    var r = await call("GET", "/v1/harvest");
    if (!r.ok || !r.data) { warn("GET harvest " + r.status); return null; }
    lastHarvest = r.data;
    if (r.data.tickets) lastTickets = r.data.tickets;
    return r.data;
  }

  var lastMoveStatus = 0, lastMoveText = "";
  async function submitMove(roundId, sequence, kind, tiles) {
    var r = await call("POST", "/v1/harvest/" + roundId + "/moves", { requestId: uuid(), sequence: sequence, kind: kind, tiles: tiles });
    lastMoveStatus = r.status; lastMoveText = String(r.text || "");
    if (!r.ok) {
      waitHit = lastMoveText.indexOf("WAIT_FOR_THE_TILES") >= 0;
      if (!waitHit) warn("move " + r.status + " " + lastMoveText.slice(0, 140));
      return null;
    }
    return r.data;
  }

  // ждём анимацию фишек (fallMilliseconds) и повторяем при "WAIT_FOR_THE_TILES"
  async function sendMove(roundId, sequence, kind, tiles) {
    for (var attempt = 0; attempt < 5; attempt++) {
      var need = lastMoveAt + fallMs + margin - now();
      if (need > 0) await sleep(need);
      waitHit = false;
      var r = await submitMove(roundId, sequence, kind, tiles);
      if (r) {
        lastMoveAt = now() + (kind === "BOMB" ? 250 : 0);
        if (margin > 30 && Math.random() < 0.1) margin -= 5;
        return r;
      }
      if (!waitHit) return null;
      margin = Math.min(margin + 40, 400);
      lastMoveAt = now() - fallMs;
    }
    return null;
  }

  // ---------- умные билеты ----------
  function msToReset() {
    var d = new Date();
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - d.getTime();
  }
  function ticketNow(t) {
    if (!t) return null;
    var free = Number(t.free) || 0, ad = Number(t.ad) || 0, perm = Number(t.purchased) || 0;
    return { free: free, ad: ad, perm: perm, exp: free + ad, total: free + ad + perm, limit: Number(t.dailyLimit) || 0 };
  }
  // null = можно играть; иначе { wait, why }
  function ticketGate(t) {
    if (!cfg.smartTickets || !t) return null;
    if (t.total <= 0) return { wait: Math.min(msToReset() + 5000, 300000), why: "билетов нет — жду пополнения (" + fmtDur(msToReset()) + ")" };
    if (cfg.keepPermanent && t.exp <= 0) return { wait: 300000, why: "остались только постоянные (" + t.perm + ") — берегу" };
    if (t.total <= cfg.reserveTickets) return { wait: 300000, why: "оставляю запас " + cfg.reserveTickets + " 🎟" };
    return null;
  }

  async function joinRound(state) {
    var helpers = [];
    if (cfg.useDouble && Number(state.doublePointsAvailable) > 0) helpers.push("DOUBLE_POINTS");
    var r = await call("POST", "/v1/harvest/" + state.round.id + "/join", helpers.length ? { helpers: helpers } : {});
    if (r.ok && r.data && r.data.entry) {
      lastHarvest = Object.assign({}, state, { entry: r.data.entry });
      stats.joins++; lastProgress = now(); failStreak = 0; waitReason = ""; gateActive = false;
      try { recFor(state.round.id); } catch (e) {}
      if (lastTickets) { var lt = Object.assign({}, lastTickets); if (Number(lt.free) > 0) lt.free = Number(lt.free) - 1; else if (Number(lt.ad) > 0) lt.ad = Number(lt.ad) - 1; else if (Number(lt.purchased) > 0) lt.purchased = Number(lt.purchased) - 1; lastTickets = lt; }
      log("вошёл в раунд" + (helpers.length ? " (x2 очки)" : ""));
      return true;
    }
    var t = String(r.text || "").toUpperCase();
    if (/TICKET|INSUFFICIENT|NOT_ENOUGH|COINS/.test(t)) {
      joinBlockedUntil = now() + 300000; refetchAfterBlock = true;
      waitReason = "нет билетов/монет — проверю через 5 мин";
      warn("нет билетов/монет для входа — пауза 5 мин");
      notify("Нет билетов — жду", "warn");
    } else {
      joinBlockedUntil = now() + 700;
      note("join " + r.status + " " + t.slice(0, 80));
    }
    lastHarvest = null;
    return false;
  }

  function schedule(ms) {
    if (timer) clearTimeout(timer);
    if (stopFlag || !cfg.enabled) return;
    timer = setTimeout(function () { playOnce().catch(function (e) { warn(e); }); }, ms);
  }

  // ---------- таймер раунда ----------
  // Из состояния игры берём round.endsAt и round.nextStartsAt, а часы сервера сверяем с нашими (discovery.serverTime).
  // Пока раунд идёт, бот знает, когда он закончится; пока ждём новый, он спит до «окна входа»
  // (joinLeadMs до старта), потом опрашивает сервер часто (fastPollMs) и заходит в тот же момент, когда раунд открылся.
  var rt = { off: 0, offAt: 0, endsAt: 0, nextStartsAt: 0, status: "", at: 0 };
  var idleDelay = 3000;
  function noteRound(round) {
    if (!round) return;
    rt.status = String(round.status || "").toUpperCase(); rt.at = now();
    var e = Date.parse(round.endsAt), n = Date.parse(round.nextStartsAt);
    if (isFinite(e)) rt.endsAt = e;
    if (isFinite(n)) rt.nextStartsAt = n;
  }
  async function syncClock() {
    var t0 = now(), r = await call("GET", "/v1/harvest/discovery"), t1 = now();
    if (r.ok && r.data) {
      var sv = Date.parse(r.data.serverTime);
      if (isFinite(sv)) { rt.off = sv - (t0 + t1) / 2; rt.offAt = t1; }
      if (r.data.round) noteRound(r.data.round);
    }
    return r.ok;
  }
  function nextPollDelay() {
    var ns = rt.nextStartsAt ? rt.nextStartsAt - rt.off : 0;
    if (ns) {
      var d = ns - now();
      if (d > cfg.joinLeadMs + 300) return Math.max(250, Math.min(15000, d - cfg.joinLeadMs));
      if (d > -20000) return Math.max(120, cfg.fastPollMs);
    }
    return 2000;
  }
  function roundTimerText() {
    if (!rt.at) return "—";
    var sn = now() + rt.off;
    if (rt.status === "OPEN" && rt.endsAt && sn < rt.endsAt) return "до конца раунда " + fmtDur(rt.endsAt - sn);
    if (rt.nextStartsAt && sn < rt.nextStartsAt) return "до следующего раунда " + fmtDur(rt.nextStartsAt - sn);
    return "раунд: " + (rt.status || "—");
  }
  setInterval(function () {
    try { if (ensureToken() && !inFishing() && ((cfg.enabled && now() - rt.offAt > 300000) || (ui.tab === "harvest" && now() - rt.at > 25000))) syncClock(); } catch (e) {}
  }, 10000);

  var BLOCKED = ["CLOSED", "ENDED", "FINISHED", "FINAL", "BREAK", "WAITING", "FULL", "CANCELLED", "PAUSED", "PREPARING"];

  async function playOnce() {
    if (busy || stopFlag || !cfg.enabled) return;
    busy = true; updateUI();
    var outcome = "idle";
    idleDelay = 3000;
    try {
      if (refetchAfterBlock && now() >= joinBlockedUntil) { refetchAfterBlock = false; lastHarvest = null; }
      if (gateRefetchAt && now() >= gateRefetchAt) { gateRefetchAt = 0; lastHarvest = null; }
      var state = lastHarvest;
      if (!state || !state.round) state = await getState();
      if (!state || !state.round) { outcome = "error"; return; }

      var round = state.round, entry = state.entry;
      var st = String(round.status || "").toUpperCase();
      if (round.config && round.config.fallMilliseconds) fallMs = round.config.fallMilliseconds;
      if (st === "FINAL" && entry) finalizeRec(round.id, entry);
      noteRound(round);
      if (state.serverTime && !rt.offAt) { var svt = Date.parse(state.serverTime); if (isFinite(svt)) rt.off = svt - now(); }
      var endMs = rt.endsAt ? rt.endsAt - rt.off : 0;
      if (entry && st === "OPEN" && endMs && now() >= endMs + 30) {
        lastHarvest = null; idleDelay = 250; outcome = "idle"; note("раунд закончился по таймеру — проверяю итоги"); return;
      }
      if (BLOCKED.indexOf(st) >= 0) {
        idleDelay = nextPollDelay();
        note("раунд: " + st + " — жду новый (" + roundTimerText() + ")");
        lastHarvest = null; outcome = "idle"; return;
      }

      if (!entry) {
        if (!cfg.autoJoin) { note("не в раунде (авто-раунды выкл)"); outcome = "idle"; return; }
        if (now() < joinBlockedUntil) { idleDelay = Math.max(200, Math.min(3000, joinBlockedUntil - now())); outcome = "idle"; return; }
        var gate = ticketGate(ticketNow(state.tickets || lastTickets));
        if (gate) {
          gateActive = true; waitReason = gate.why;
          if (!gateRefetchAt) gateRefetchAt = now() + Math.min(60000, gate.wait);
          note("🎟 " + gate.why); outcome = "idle"; return;
        }
        gateActive = false; waitReason = "";
        outcome = (await joinRound(state)) ? "moved" : "idle";
        idleDelay = 400;
        return;
      }

      var board = entry.board;
      if (!Array.isArray(board) || board.length < 36) { warn("плохой board len=" + (board && board.length)); lastHarvest = null; outcome = "error"; return; }

      var conf = round.config || {};
      if (conf.minimumChain) cfg.minChain = conf.minimumChain;
      if (typeof conf.diagonal === "boolean") cfg.diagonal = conf.diagonal;

      // бомба
      if (cfg.useBombs) {
        var bi = board.indexOf(5);
        if (bi >= 0) {
          await sleep(rand(cfg.thinkMin, cfg.thinkMax));
          var br = await sendMove(round.id, entry.sequence, "BOMB", [bi]);
          if (br) { onMoveOk(state, br, true); outcome = "moved"; return; }
          lastHarvest = null;
        }
      }

      var paths = rank(findPaths(board, cfg.minChain, cfg.diagonal));
      if (!paths.length) {
        paths = rank(findPaths(board, cfg.minChain, !cfg.diagonal));
        if (paths.length) { cfg.diagonal = !cfg.diagonal; log("diagonal=" + cfg.diagonal); }
      }
      if (!paths.length) { note("ходов нет"); lastHarvest = null; outcome = "idle"; return; }

      var result = null;
      for (var pi = 0; pi < paths.length && pi < 5; pi++) {
        var best = paths[pi];
        await sleep(rand(cfg.thinkMin, cfg.thinkMax));
        if (pi > 0) {
          var fresh = await getState();
          if (!fresh || !fresh.entry) break;
          state = fresh; entry = fresh.entry; round = fresh.round; board = entry.board;
          var ok = best.tiles.every(function (ti, idx) {
            if (board[ti] !== best.type) return false;
            return idx === 0 || neighbors(best.tiles[idx - 1], cfg.diagonal).indexOf(ti) >= 0;
          });
          if (!ok) continue;
        }
        result = await sendMove(round.id, entry.sequence, "COLLECT", best.tiles.slice());
        if (result) break;
        lastHarvest = null;
        if (/ROUND|ENDED|CLOSED|FINISH|EXPIRED/i.test(lastMoveText)) break;
      }

      if (result) { onMoveOk(state, result, false); outcome = "moved"; }
      else {
        if (endMs && now() >= endMs - 400) { lastHarvest = null; idleDelay = 250; outcome = "idle"; return; }
        failStreak++;
        outcome = failStreak >= 3 ? "idle" : "error";
        if (failStreak === 3) note("ходы не проходят — проверяю раунд");
      }
    } finally {
      busy = false; updateUI();
      if (cfg.enabled && !stopFlag) {
        if (outcome === "moved") { errStreak = 0; schedule(rand(cfg.delayMin, cfg.delayMax)); }
        else if (outcome === "idle") { schedule(idleDelay); }
        else { errStreak++; schedule(Math.min(30000, 1000 * Math.pow(2, Math.min(errStreak, 5)))); }
      }
    }
  }

  function onMoveOk(state, res, isBomb) {
    if (res.entry) lastHarvest = Object.assign({}, state, { entry: res.entry });
    else lastHarvest = null;
    var pts = Number(res.result && res.result.points) || 0;
    stats.moves++; stats.points += pts; if (pts > stats.best) stats.best = pts;
    if (isBomb) stats.bombs++;
    recordMove(state, pts, isBomb);
    failStreak = 0; errStreak = 0; lastProgress = now(); lastError = "";
    log((isBomb ? "BOMB +" : "+") + pts + "  (ходов " + stats.moves + ")");
    if (cfg.maxMoves > 0 && stats.moves >= cfg.maxMoves) { log("лимит ходов — стоп"); api.stop(); }
  }

  // ---------- доп. автоматизации ----------
  async function doDaily() {
    var r = await call("GET", "/v1/daily");
    if (!r.ok || !r.data) { extra.daily = now() + 60000; return; }
    var d = r.data;
    if (d.claimedToday || (d.policy && d.policy.config && d.policy.config.enabled === false)) { extra.daily = now() + 10 * 60000; return; }
    var c = await call("POST", "/v1/daily/claim", {});
    if (c.ok) { stats.claims++; log("daily: награда забрана"); notify("Daily забран", "ok"); extra.daily = now() + 10 * 60000; }
    else { note("daily " + c.status); extra.daily = now() + 5 * 60000; }
  }

  async function doFarm() {
    var r = await call("GET", "/v1/farming");
    if (!r.ok || !r.data) { extra.farm = now() + 30000; return; }
    var f = r.data, res = f.resources || {};
    var energy = Number(res.energy) || 0;
    var serverNow = res.serverTime ? Date.parse(res.serverTime) : now();
    var nextIn = Infinity;
    var stations = f.stations || [];
    for (var i = 0; i < stations.length; i++) {
      var st = stations[i];
      if (!st.ownedLevel || st.enabled === false) continue;
      if (st.autoFarm && st.autoFarm.active && Date.parse(st.autoFarm.expiresAt) > serverNow) continue;
      var s = st.activeSession;
      if (s) {
        var left = Date.parse(s.endsAt) - serverNow;
        if (left > 0) { nextIn = Math.min(nextIn, left); continue; }
        var c = await call("POST", "/v1/farming/sessions/" + s.id + "/claim", {});
        if (c.ok) { stats.claims++; log("фарм: забрал " + (s.rewardTokens != null ? s.rewardTokens : "") + " · " + (st.name || st.id)); notify("Фарм: награда забрана", "ok"); }
        else { note("фарм claim " + c.status); continue; }
      }
      var lv = (st.levels || []).filter(function (l) { return l.level === st.ownedLevel; })[0];
      if (!lv || energy < lv.startEnergy) continue;
      var g = await call("POST", "/v1/farming/stations/" + st.id + "/start", {});
      if (g.ok) {
        energy -= lv.startEnergy;
        var dur = g.data && g.data.result && g.data.result.durationSeconds;
        nextIn = Math.min(nextIn, (dur || 120) * 1000);
        log("фарм: старт · " + (st.name || st.id));
      } else note("фарм start " + g.status);
    }
    var wait = nextIn === Infinity ? 300000 : nextIn + 3000;
    extra.farm = now() + Math.max(15000, Math.min(wait, 600000));
  }

  async function doTasks() {
    var r = await call("GET", "/v1/tasks");
    extra.tasks = now() + 10 * 60000;
    if (!r.ok || !r.data) return;
    var items = r.data.items || [], n = 0;
    for (var i = 0; i < items.length && n < 15; i++) {
      var it = items[i];
      var pr = it.progress || {};
      var kind = pr.kind || it.kind;
      if (!it.id || it.enabled === false || pr.status === "CLAIMED") continue;
      if (kind === "WATCH_AD") continue; // просмотр рекламы не подменяем
      if (taskTried[it.id] && now() - taskTried[it.id] < 30 * 60000) continue;
      if (it.ready === false) continue;
      taskTried[it.id] = now(); n++;
      var c = await call("POST", "/v1/tasks/" + it.id + "/claim", {});
      if (c.ok) { stats.claims++; log("задание: награда забрана"); }
      await sleep(300);
    }
  }

  // награды по времени: бесплатные шаги забираются по порядку; платный шаг (Stars) — стоп
  async function doTimed() {
    var r = await call("GET", "/v1/timed-rewards");
    extra.timed = now() + 5 * 60000;
    if (!r.ok || !r.data) return;
    var cs = r.data.campaigns || [];
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (!c || !c.id || !(Date.parse(c.endsAt) > now())) continue;
      var claimed = Number(c.claimed) || 0, steps = c.steps || [], guard = 0;
      while (claimed < steps.length && guard++ < 25) {
        var st = steps[claimed];
        if (!st || st.stars !== null) { if (st) note("награды по времени: следующий шаг платный — пропускаю"); break; }
        var cl = await call("POST", "/v1/timed-rewards/" + c.id + "/steps/" + (claimed + 1) + "/claim", {});
        if (!cl.ok) { note("награды по времени: шаг " + (claimed + 1) + " — HTTP " + cl.status); break; }
        claimed++; stats.claims++;
        log("награды по времени: шаг " + claimed + "/" + steps.length + " забран" + (c.title ? " · " + c.title : ""));
        notify("🎁 Награда по времени: шаг " + claimed, "ok");
        await sleep(400);
      }
    }
  }

  async function doWheel() {
    var r = await call("GET", "/v1/lucky-wheel");
    extra.wheel = now() + 10 * 60000;
    if (!r.ok || !r.data) return;
    var eds = r.data.editions || [];
    for (var i = 0; i < eds.length; i++) {
      var ed = eds[i];
      if (!ed.enabled || !ed.spins || !(ed.spins.free > 0)) continue; // только бесплатные спины
      var sp = await call("POST", "/v1/lucky-wheel/" + ed.id + "/spin", { requestId: uuid(), revision: ed.revision });
      if (sp.ok) {
        var lbl = sp.data && sp.data.spin && sp.data.spin.reward && sp.data.spin.reward.label;
        stats.claims++; log("колесо: " + (lbl || "приз")); notify("Колесо: " + (lbl || "приз"), "ok");
        extra.wheel = now() + 3000; // ревизия изменилась — перечитаем
      } else note("колесо " + sp.status);
      break;
    }
  }

  async function runExtras() {
    if (extraBusy || !cfg.enabled) return;
    extraBusy = true;
    try {
      var t = now();
      if (cfg.autoDaily && t >= extra.daily) await doDaily();
      if (cfg.autoFarm && t >= extra.farm) await doFarm();
      if (cfg.autoTasks && t >= extra.tasks) await doTasks();
      if (cfg.autoWheel && t >= extra.wheel) await doWheel();
      if (cfg.autoTimed && t >= extra.timed) await doTimed();
    } catch (e) { warn("extras: " + e); }
    finally { extraBusy = false; }
  }

  // ---------- watchdog / wake lock ----------
  var tick = null;
  function onTick() {
    if (!cfg.enabled) return;
    if (cfg.maxMinutes > 0 && stats.startedAt && now() - stats.startedAt >= cfg.maxMinutes * 60000) {
      log("лимит времени — стоп"); api.stop(); return;
    }
    // зависание: давно не было прогресса, а бот не занят
    if (!busy && now() - lastProgress > 90000 && cfg.autoJoin) {
      stuckResets++; lastProgress = now(); lastHarvest = null;
      note("watchdog: сбрасываю состояние (" + stuckResets + ")");
      schedule(100);
      if (cfg.reloadOnStuck && stuckResets >= 5) { try { location.reload(); } catch (e) {} }
    }
    if (busy && now() - lastProgress > 120000) { busy = false; lastHarvest = null; schedule(100); }
    runExtras();
    updateUI();
  }

  async function lockScreen() {
    if (!cfg.wakeLock || wakeLockObj || !navigator.wakeLock) return;
    try { wakeLockObj = await navigator.wakeLock.request("screen"); wakeLockObj.addEventListener("release", function () { wakeLockObj = null; }); } catch (e) {}
  }
  function unlockScreen() { try { if (wakeLockObj) wakeLockObj.release(); } catch (e) {} wakeLockObj = null; }
  document.addEventListener("visibilitychange", function () { if (cfg.enabled && document.visibilityState === "visible") lockScreen(); });

  // ---------- реклама: нажимаем кнопку «Watch ad» в задании ----------
  // Ничего не отправляем на сервер сами: показ и засчитывание делает приложение.
  var adsInfo = "открой задание с рекламой";
  var adsClickedAt = 0, adsLastClick = 0, adsProgAtClick = 0, adsNoProgress = 0;
  function adsRoot() { return document.querySelector(".watch-ad-task"); }
  function adsProgress() {
    var root = adsRoot(); if (!root) return null;
    var strong = root.querySelector(".task-requirement strong") || root;
    var m = /(\d+)\s*\/\s*(\d+)/.exec(strong.textContent || "");
    return m ? { done: +m[1], total: +m[2] } : null;
  }
  function adsTick() {
    if (inFishing() || !cfg.autoAds) return;
    var root = adsRoot();
    var btn = root && root.querySelector("button.primary, button.button");
    var p = adsProgress();
    if (!root || !btn || !p) { adsInfo = "открой задание с рекламой"; return; }
    if (p.done >= p.total) { adsInfo = "готово " + p.done + "/" + p.total; cfg.autoAds = false; saveCfg(); log("реклама: " + adsInfo); notify("Реклама: " + adsInfo, "ok"); return; }
    if (document.visibilityState !== "visible") { adsInfo = "жду экран · " + p.done + "/" + p.total; return; }
    if (!wakeLockObj && cfg.wakeLock) lockScreen();
    if (adsClickedAt) {
      if (p.done > adsProgAtClick) { adsNoProgress = 0; adsClickedAt = 0; }
      else if (now() - adsClickedAt > 90000) {
        adsNoProgress++; adsClickedAt = 0;
        if (adsNoProgress >= 3) { adsInfo = "не засчитывается — стоп"; cfg.autoAds = false; saveCfg(); warn("реклама не засчитывается — выключил"); return; }
      } else { adsInfo = "идёт реклама… " + p.done + "/" + p.total; return; }
    }
    if (btn.disabled || btn.getAttribute("aria-busy") === "true") { adsInfo = "кулдаун · " + p.done + "/" + p.total; return; }
    if (now() - adsLastClick < 4000) return;
    adsLastClick = now(); adsClickedAt = now(); adsProgAtClick = p.done;
    adsInfo = "запускаю · " + p.done + "/" + p.total;
    btn.click();
  }
  setInterval(adsTick, 1000);

  // ---------- реклама за билеты (Harvest) ----------
  // Бот только нажимает кнопку «Watch ad». Показ рекламы (Adsgram) и засчитывание делает
  // само приложение: бот ничего не отправляет на сервер, не пропускает и не закрывает рекламу.
  var tAdInfo = "открой Harvest", tAdClickAt = 0, tAdSawBusy = false, tAdFails = 0, tAdLastClick = 0;
  function tAdButton() { return document.querySelector("button.harvest-ticket-ad-cta"); }
  function tAdStatus() { return document.querySelector(".harvest-ad-status"); }
  function tAdOff(msg, type) { cfg.autoTicketAds = false; saveCfg(); tAdInfo = msg; log("реклама за билеты: " + msg); notify("Реклама за билеты: " + msg, type || "warn"); }
  function tAdTick() {
    if (inFishing() || !cfg.autoTicketAds) return;
    var btn = tAdButton(), st = tAdStatus();
    if (!btn && st) {
      if (tAdClickAt && tAdSawBusy) { stats.adViews++; tAdClickAt = 0; }
      tAdOff((st.textContent || "лимит рекламы").trim()); return;
    }
    if (!btn) { tAdInfo = "открой Harvest (там кнопка рекламы)"; return; }
    if (document.visibilityState !== "visible") { tAdInfo = "жду экран"; return; }
    if (!wakeLockObj && cfg.wakeLock) lockScreen();
    var tk = ticketNow(lastTickets);
    if (cfg.adStopAt > 0 && tk && tk.total >= cfg.adStopAt) { tAdInfo = "билетов " + tk.total + " ≥ " + cfg.adStopAt + " — пауза"; return; }
    var busy = btn.disabled || btn.getAttribute("aria-busy") === "true" || /loading/.test(btn.className || "");
    if (tAdClickAt) {
      if (busy) {
        tAdSawBusy = true;
        if (now() - tAdClickAt > 120000) { tAdFails++; tAdClickAt = 0; tAdSawBusy = false; }
        else { tAdInfo = "идёт реклама / кулдаун"; return; }
      } else if (tAdSawBusy) {
        tAdClickAt = 0; tAdSawBusy = false; tAdFails = 0; stats.adViews++;
        log("реклама за билеты: просмотр засчитан (" + stats.adViews + ")");
      } else if (now() - tAdClickAt > 10000) { tAdFails++; tAdClickAt = 0; }
      else return;
      if (tAdFails >= 3) { tAdOff("реклама не запускается — выключил"); return; }
    }
    if (busy) { tAdInfo = "кулдаун"; return; }
    if (now() - tAdLastClick < 4000) return;
    tAdLastClick = now(); tAdClickAt = now(); tAdSawBusy = false;
    tAdInfo = "запускаю рекламу…";
    btn.click();
  }
  setInterval(tAdTick, 1000);

  // ---------- блок ссылок ----------
  // Запрещает уход в браузер/Telegram по ссылкам. Работают: переходы внутри приложения и Adsgram.
  var ALLOWED_HOSTS = [/(^|\.)adsgram\.ai$/i];
  var guardToastAt = 0;
  function urlBlocked(u) {
    try {
      if (!u || u === "about:blank") return false;
      var x = new URL(String(u), location.href);
      if (x.protocol === "javascript:") return false;
      if (x.origin === location.origin) return false;
      for (var i = 0; i < ALLOWED_HOSTS.length; i++) if (ALLOWED_HOSTS[i].test(x.hostname)) return false;
      return true;
    } catch (e) { return true; }
  }
  function guardHit(u) {
    stats.blocked++;
    log("🔒 ссылка заблокирована: " + String(u).slice(0, 80));
    if (now() - guardToastAt > 2000) { guardToastAt = now(); notify("🔒 Ссылка заблокирована", "warn"); }
  }
  document.addEventListener("click", function (ev) {
    if (!cfg.linkGuard) return;
    var el = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (el && urlBlocked(el.href)) { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); guardHit(el.href); }
  }, true);
  (function () {
    var _open = window.open;
    window.open = function (u) {
      if (cfg.linkGuard && urlBlocked(u)) { guardHit(u); return null; }
      return _open.apply(window, arguments);
    };
  })();
  function hookTelegramLinks() {
    try {
      var tg = window.Telegram && window.Telegram.WebApp;
      if (!tg || tg.__faroGuard) return;
      ["openLink", "openTelegramLink"].forEach(function (k) {
        var f = tg[k];
        if (typeof f !== "function") return;
        tg[k] = function (u) {
          if (cfg.linkGuard && urlBlocked(u)) { guardHit(u); return; }
          return f.apply(tg, arguments);
        };
      });
      tg.__faroGuard = true;
    } catch (e) {}
  }
  hookTelegramLinks();
  setInterval(hookTelegramLinks, 2000);

  // ---------- фон / возврат из свёрнутого состояния ----------
  // Telegram/Android замораживают и выгружают свёрнутое окно — полностью запретить это скрипт не может.
  // Что делаем: 1) при возврате сразу продолжаем работу; 2) замечаем «заморозку» по скачку времени;
  // 3) по желанию — «Держать в фоне»: тихий звук + Web Lock (эксперимент, тратит батарею).
  var bgSince = 0, lastAway = 0, lastBeat = now(), lastResumeAt = 0;
  var audioCtx = null, audioOsc = null, lockRelease = null;

  function resumeFromBackground(reason) {
    if (now() - lastResumeAt < 3000) return;
    lastResumeAt = now();
    var away = bgSince ? now() - bgSince : 0; bgSince = 0;
    if (away > 0) lastAway = away;
    if (!cfg.enabled) return;
    stats.resumes++;
    note("↩ вернулся (" + reason + (away > 5000 ? ", был в фоне " + fmtDur(away) : "") + ") — продолжаю");
    lastHarvest = null; busy = false; errStreak = 0; failStreak = 0; lastProgress = now();
    lastMoveAt = 0; joinBlockedUntil = 0; gateRefetchAt = 0; refetchAfterBlock = false;
    if (away > 60000) { token = null; ensureToken(); }
    if (cfg.wakeLock) lockScreen();
    if (cfg.keepAlive) startKeepAlive();
    extra.daily = extra.farm = extra.tasks = extra.wheel = 0;
    schedule(300);
    runExtras();
  }

  function startKeepAlive() {
    try {
      if (!audioCtx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          audioCtx = new AC();
          var g = audioCtx.createGain(); g.gain.value = 0.00001;
          audioOsc = audioCtx.createOscillator(); audioOsc.frequency.value = 20;
          audioOsc.connect(g); g.connect(audioCtx.destination); audioOsc.start();
        }
      }
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) {}
    try {
      if (navigator.locks && !lockRelease) {
        navigator.locks.request("faro-keepalive", function () { return new Promise(function (res) { lockRelease = res; }); }).catch(function () { lockRelease = null; });
      }
    } catch (e) {}
  }
  function stopKeepAlive() {
    try { if (audioOsc) audioOsc.stop(); if (audioCtx) audioCtx.close(); } catch (e) {}
    audioOsc = null; audioCtx = null;
    try { if (lockRelease) lockRelease(); } catch (e) {}
    lockRelease = null;
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") bgSince = now();
    else resumeFromBackground("экран");
  });
  try { window.addEventListener("pageshow", function () { resumeFromBackground("pageshow"); }); } catch (e) {}
  try { window.addEventListener("online", function () { resumeFromBackground("сеть"); }); } catch (e) {}
  try {
    var tgw = window.Telegram && window.Telegram.WebApp;
    if (tgw && tgw.onEvent) {
      tgw.onEvent("deactivated", function () { bgSince = now(); });
      tgw.onEvent("activated", function () { resumeFromBackground("Telegram"); });
    }
  } catch (e) {}
  // если таймеры «встали» (приложение было заморожено) — это тоже возврат
  setInterval(function () {
    var gap = now() - lastBeat; lastBeat = now();
    if (gap > 15000 && cfg.enabled) { bgSince = bgSince || (now() - gap); resumeFromBackground("пауза " + Math.round(gap / 1000) + " с"); }
  }, 2000);

  // ---------- блок рекламы (всё, кроме Adsgram) ----------
  // Убирает рекламные блоки Adexium / GigaPub / RichAds / munqu / Яндекс Рекламы, режет запросы
  // к их серверам и не даёт загрузить их скрипты заново. Adsgram не трогается.
  // SDK не подменяются и «успех» не имитируется: если реклама не загрузилась, приложение
  // само обрабатывает это как «реклама недоступна».
  var BLOCK_HOSTS = /(^|\.)(adexium\.tech|gigapub\.tech|giga\.pub|richinfo\.co|richads\.com|convers\.link|munqu\.com|an\.yandex\.ru|adfox\.ru)$/i;
  function adHostBlocked(u) {
    try {
      if (!u) return false;
      var x = new URL(String(u), location.href);
      if (/(^|\.)adsgram\.ai$/i.test(x.hostname)) return false;
      if (BLOCK_HOSTS.test(x.hostname)) return true;
      if (/(^|\.)yandex\.ru$/i.test(x.hostname) && /^\/ads(\/|$)/i.test(x.pathname)) return true;
      return false;
    } catch (e) { return false; }
  }
  var ADNODE_RE = /adexium|giga|dfg-|richads|richpartners|tg-ob|munqu|el-notification|telegram-notification/i;
  var ADNODE_SEL = '[id*="adexium" i],[class*="adexium" i],[id*="giga" i],[class*="giga" i],[id*="dfg-" i],[class*="dfg-" i],[id*="richads" i],[class*="richads" i],[id*="richpartners" i],[class*="richpartners" i],[id*="munqu" i],[class*="munqu" i],#telegram-notification-content,iframe';
  var adBlockObs = null, adBlockToastAt = 0, adBlockTimer = null;

  function isForeignAdNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest("#faro-bot-panel,#faro-bot-toasts")) return false;
    var nm = (el.id || "") + " " + (typeof el.className === "string" ? el.className : "");
    if (/adsgram/i.test(nm)) return false;
    if (el.closest && el.closest('[class*="adsgram" i],[id*="adsgram" i]')) return false;
    if (el.tagName === "IFRAME") return adHostBlocked(el.getAttribute("src"));
    return ADNODE_RE.test(nm);
  }
  function removeAdNode(el) {
    try {
      el.remove(); stats.adsBlocked++;
      log("🚫 реклама убрана: " + String(el.tagName).toLowerCase() + (el.id ? "#" + el.id : ""));
      if (now() - adBlockToastAt > 3000) { adBlockToastAt = now(); notify("🚫 Реклама убрана", "ok"); }
      var b = document.body;
      if (b && b.style && b.style.overflow === "hidden") b.style.overflow = "";
    } catch (e) {}
  }
  function sweepAds(root) {
    if (!cfg.blockAds || !root || !root.querySelectorAll) return;
    try {
      var l = root.querySelectorAll(ADNODE_SEL);
      for (var i = 0; i < l.length && i < 60; i++) if (isForeignAdNode(l[i])) removeAdNode(l[i]);
    } catch (e) {}
  }
  function startAdBlock() {
    stopAdBlock();
    sweepAds(document.documentElement || document.body);
    if (typeof MutationObserver === "function" && document.documentElement) {
      adBlockObs = new MutationObserver(function (muts) {
        if (!cfg.blockAds || inFishing()) return;
        for (var i = 0; i < muts.length; i++) {
          var a = muts[i].addedNodes;
          for (var j = 0; j < a.length; j++) {
            var n = a[j];
            if (!n || n.nodeType !== 1) continue;
            if (isForeignAdNode(n)) removeAdNode(n); else sweepAds(n);
          }
        }
      });
      adBlockObs.observe(document.documentElement, { childList: true, subtree: true });
    }
    adBlockTimer = setInterval(function () { if (!inFishing()) sweepAds(document.documentElement || document.body); }, 2000);
  }
  function stopAdBlock() {
    if (adBlockObs) { try { adBlockObs.disconnect(); } catch (e) {} adBlockObs = null; }
    if (adBlockTimer) { clearInterval(adBlockTimer); adBlockTimer = null; }
  }
  // запрет на загрузку чужих рекламных скриптов/фреймов/картинок и запросов
  (function () {
    try {
      ["HTMLScriptElement", "HTMLIFrameElement", "HTMLImageElement"].forEach(function (name) {
        var C = window[name]; if (!C) return;
        var d = Object.getOwnPropertyDescriptor(C.prototype, "src");
        if (!d || !d.set) return;
        Object.defineProperty(C.prototype, "src", {
          configurable: true, enumerable: d.enumerable, get: d.get,
          set: function (v) {
            if (blockedNet(v)) { stats.adsBlocked++; v = name === "HTMLScriptElement" ? "data:text/javascript," : "about:blank"; }
            d.set.call(this, v);
          }
        });
      });
      var _sa = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function (k, v) {
        if (String(k).toLowerCase() === "src" && /^(SCRIPT|IFRAME|IMG)$/.test(this.tagName) && blockedNet(v)) {
          stats.adsBlocked++; v = this.tagName === "SCRIPT" ? "data:text/javascript," : "about:blank";
        }
        return _sa.call(this, k, v);
      };
      var _xo = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) { this.__faroBlocked = !!blockedNet(u); return _xo.apply(this, arguments); };
      var _xs = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function () {
        if (this.__faroBlocked) { stats.adsBlocked++; var x = this; setTimeout(function () { try { x.dispatchEvent(new Event("error")); } catch (e) {} }, 0); return; }
        return _xs.apply(this, arguments);
      };
      if (navigator.sendBeacon) {
        var _sb = navigator.sendBeacon.bind(navigator);
        navigator.sendBeacon = function (u, data) { if (blockedNet(u)) { stats.adsBlocked++; return false; } return _sb(u, data); };
      }
    } catch (e) {}
  })();
  if (cfg.blockAds) startAdBlock();

  // ---------- закрытие рекламы (крестик) ----------
  // Нажимает ТОЛЬКО кнопку закрытия, и только когда реклама сама её показала (таймер вышел)
  // и прошла пауза closeMinSec. Кнопки перехода, «Close anyway» (без награды), «Continue»,
  // «Get reward» и сам баннер бот не трогает. Adsgram по умолчанию не закрывается.
  var closeInfo = "выкл", closeSeen = new WeakMap(), closeTries = new WeakMap(), closeLastClick = 0;
  var learning = false, learnDocs = new WeakSet(), learnTimer = null;
  var CLOSE_BASE = [
    'button[class*="close-btn"]', '#el-notification-close-btn', '.r_close',
    '[class*="close" i]', '[id*="close" i]', '[aria-label*="close" i]', '[aria-label*="закрыть" i]', '[data-testid*="close" i]'
  ];
  var GLYPH = /^(✕|✖|✗|×|╳|x|close|закрыть)$/i;
  var ADCTX = /adexium|giga|dfg|richads|richpartners|rp[-_]|tg-ob|munqu|yandex|ad[-_]?(overlay|banner|container|popup|modal|wrapper|frame)|notification/i;
  var ADCTX_ADSGRAM = /adsgram|sad[-_]/i;
  var EXCL_TEXT = /anyway|without reward|без награды|continue|продолжить|перейти|visit|install|открыть|open|get reward|claim|получить|play|играть|download|скачать|подписаться|subscribe/i;
  var EXCL_CLASS = /anyway|cta|action|continue|visit|install/i;
  var TIMER_RE = /(closing in|close in|закрытие через|закроется через|skip in|пропустить через|wait|ждите)\s*\d+/i;

  function adDocs() {
    var docs = [document];
    function walk(d, depth) {
      if (depth > 2) return;
      var l; try { l = d.querySelectorAll("iframe"); } catch (e) { return; }
      for (var i = 0; i < l.length && i < 20; i++) {
        try { var cd = l[i].contentDocument; if (cd && cd.documentElement) { docs.push(cd); walk(cd, depth + 1); } } catch (e) {}
      }
    }
    walk(document, 0);
    return docs;
  }
  function elName(el) { return (el.id || "") + " " + (typeof el.className === "string" ? el.className : ""); }
  function inAdContext(el) {
    var re = cfg.closeAdsgram ? new RegExp(ADCTX.source + "|" + ADCTX_ADSGRAM.source, "i") : ADCTX;
    if (!cfg.closeAdsgram && el.closest && el.closest('[class*="adsgram" i],[id*="adsgram" i]')) return false;
    var p = el, n = 0;
    while (p && n < 12) { if (re.test(elName(p))) return true; p = p.parentElement; n++; }
    try {
      var w = el.ownerDocument.defaultView;
      if (w && w.frameElement) return true; // внутри iframe (реклама SDK)
    } catch (e) {}
    return false;
  }
  function adRoot(el) {
    // самый верхний рекламный контейнер над крестиком (в нём же и текст таймера)
    var p = el.parentElement, n = 0, found = null;
    while (p && n < 8) { if (ADCTX.test(elName(p)) || ADCTX_ADSGRAM.test(elName(p))) found = p; p = p.parentElement; n++; }
    return found || el.parentElement || el.ownerDocument.body || el;
  }
  function isShown(el) {
    try {
      var w = el.ownerDocument.defaultView || window;
      var cs = w.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.1) return false;
      var r = el.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) return false;
      if (r.bottom < 0 || r.right < 0 || r.top > w.innerHeight || r.left > w.innerWidth) return false;
      if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
      var p = el.parentElement, n = 0;
      while (p && n < 6) { var c2 = w.getComputedStyle(p); if (c2.display === "none" || c2.visibility === "hidden") return false; p = p.parentElement; n++; }
      return true;
    } catch (e) { return false; }
  }
  function candidates(doc) {
    var out = [], seen = new Set();
    function add(el) { if (el && !seen.has(el)) { seen.add(el); out.push(el); } }
    CLOSE_BASE.concat(cfg.closeSel || []).forEach(function (sel) {
      try { var l = doc.querySelectorAll(sel); for (var i = 0; i < l.length && i < 30; i++) add(l[i]); } catch (e) {}
    });
    try {
      var bs = doc.querySelectorAll("button,[role=button]");
      for (var i = 0; i < bs.length && i < 80; i++) if (GLYPH.test((bs[i].textContent || "").trim())) add(bs[i]);
    } catch (e) {}
    return out;
  }
  function evalClose(el) {
    if (el.closest && el.closest("#faro-bot-panel,#faro-bot-toasts")) return { ok: false, why: "панель бота" };
    var learned = false;
    (cfg.closeSel || []).forEach(function (sel) { try { if (el.matches(sel)) learned = true; } catch (e) {} });
    if (!learned && !inAdContext(el)) return { ok: false, why: "не рекламный контекст" };
    if (!isShown(el)) { closeSeen.delete(el); return { ok: false, why: "скрыт (таймер ещё идёт)" }; }
    var label = (el.textContent || "") + " " + (el.getAttribute("aria-label") || "");
    if (EXCL_TEXT.test(label) || EXCL_CLASS.test(elName(el))) return { ok: false, why: "не крестик (кнопка действия)" };
    var root = adRoot(el), rt = root.innerText || root.textContent || "";
    if (TIMER_RE.test(rt)) return { ok: false, why: "идёт таймер" };
    var seen = closeSeen.get(el);
    if (!seen) { closeSeen.set(el, now()); return { ok: false, why: "только появился" }; }
    var wait = cfg.closeMinSec * 1000 - (now() - seen);
    if (wait > 0) return { ok: false, why: "жду " + Math.ceil(wait / 1000) + " с" };
    if ((closeTries.get(el) || 0) >= 3) return { ok: false, why: "3 попытки — пропускаю" };
    return { ok: true, why: "можно закрыть" };
  }
  function esc(x) { return (window.CSS && CSS.escape) ? CSS.escape(x) : String(x).replace(/[^a-zA-Z0-9_-]/g, "\\$&"); }
  function selOf(el) {
    var parts = [], cur = el;
    for (var d = 0; cur && cur.nodeType === 1 && d < 3; d++) {
      var t = cur.tagName.toLowerCase();
      if (cur.id && !/\d{4,}/.test(cur.id)) { parts.unshift("#" + esc(cur.id)); break; }
      var cls = (typeof cur.className === "string" ? cur.className : "").split(/\s+/).filter(function (c) {
        return c && c.length < 40 && !/\d{3,}/.test(c) && !/^(on|active|show|shown|hidden|open|visible)$/i.test(c);
      }).slice(0, 3);
      if (cls.length) t += "." + cls.map(esc).join(".");
      parts.unshift(t);
      if (cls.length || d >= 1) break;
      cur = cur.parentElement;
    }
    return parts.join(" > ");
  }
  function scanAll() {
    var res = [];
    adDocs().forEach(function (doc, di) {
      candidates(doc).forEach(function (el) {
        var r = evalClose(el);
        res.push({ sel: selOf(el), text: (el.textContent || "").trim().slice(0, 20), frame: di > 0, ok: r.ok, why: r.why });
      });
    });
    return res;
  }
  function closeTick() {
    if (inFishing()) return;
    if (!cfg.autoCloseAds) { closeInfo = "выкл"; return; }
    if (document.visibilityState !== "visible") { closeInfo = "жду экран"; return; }
    var best = null, status = "рекламы не видно";
    adDocs().forEach(function (doc) {
      candidates(doc).forEach(function (el) {
        var r = evalClose(el);
        if (r.ok) { if (!best) best = el; }
        else if (r.why !== "не рекламный контекст" && r.why !== "панель бота" && r.why !== "скрыт (таймер ещё идёт)") status = r.why;
        else if (r.why === "скрыт (таймер ещё идёт)" && status === "рекламы не видно") status = "жду таймер рекламы";
      });
    });
    if (best && now() - closeLastClick > 1500) {
      closeLastClick = now();
      closeTries.set(best, (closeTries.get(best) || 0) + 1);
      closeInfo = "закрываю…";
      try { if (typeof best.click === "function") best.click(); else best.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); } catch (e) {}
      stats.adClosed++;
      log("реклама: крестик нажат (" + selOf(best) + ")");
      return;
    }
    closeInfo = status;
  }
  setInterval(closeTick, 700);

  // обучение: нажми «Запомнить крестик», затем на крестик рекламы — бот запомнит его селектор
  function onLearn(ev) {
    if (!learning) return;
    var t = ev.target;
    if (!t || !t.closest || t.closest("#faro-bot-panel")) return;
    var el = t.closest("button,[role=button],a,svg,i,span,div") || t;
    var sel = selOf(el);
    if (!sel) return;
    cfg.closeSel = (cfg.closeSel || []).filter(function (x) { return x !== sel; });
    cfg.closeSel.push(sel);
    if (cfg.closeSel.length > 12) cfg.closeSel.shift();
    saveCfg(); stopLearn();
    notify("🎯 Крестик запомнен: " + sel, "ok");
    log("крестик запомнен: " + sel);
    updateUI();
  }
  function attachLearn() {
    adDocs().forEach(function (d) {
      if (learnDocs.has(d)) return;
      learnDocs.add(d);
      d.addEventListener("click", onLearn, true);
      d.addEventListener("touchend", onLearn, true);
    });
  }
  function stopLearn() { learning = false; if (learnTimer) clearInterval(learnTimer); learnTimer = null; }
  function startLearn() {
    learning = true; attachLearn();
    if (!learnTimer) learnTimer = setInterval(attachLearn, 400);
    setTimeout(function () { if (learning) { stopLearn(); notify("Время обучения вышло", "warn"); } }, 90000);
    notify("🎯 Теперь нажми на крестик рекламы", "info");
  }

  // ---------- GUI (в стиле Rayfield / Tokyo / Orion) ----------
  var ui = { collapsed: false, x: null, y: null, tab: "home", accent: "#7c5cff", scale: 1 };
  try { Object.assign(ui, JSON.parse(localStorage.getItem("faroBot:ui") || "{}")); } catch (e) {}
  function saveUi() { try { localStorage.setItem("faroBot:ui", JSON.stringify(ui)); } catch (e) {} }

  var ACCENTS = ["#7c5cff", "#22c55e", "#3b82f6", "#ec4899", "#f59e0b", "#06b6d4"];
  var TABS = [["home", "🏠", "Главная"], ["harvest", "🌾", "Harvest"], ["macros", "🧩", "Макросы"], ["hud", "📟", "HUD"], ["top", "🏆", "Топы"], ["events", "🎣", "События"], ["rewards", "🎁", "Награды"], ["ads", "📺", "Реклама"], ["opt", "⚡", "Оптим."], ["sys", "⚙", "Система"]];
  var TAB_MAP = { game: "harvest", tickets: "harvest", auto: "rewards", set: "sys", log: "sys" };
  var panel, winEl, bubbleEl, logListEl, splashDone = false;
  var binders = [], tabBtns = {}, tabPages = {}, logBuf = [];

  var CSS = [
    "#faro-bot-panel{position:fixed;z-index:2147483646;font:13px/1.35 -apple-system,system-ui,'Segoe UI',Roboto,sans-serif;color:#e8e8f2;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}",
    "#faro-bot-panel *{box-sizing:border-box;margin:0}",
    ".fb-win{position:relative;width:min(352px,calc(100vw - 16px));height:min(548px,78vh);display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(20,21,34,.97),rgba(11,12,20,.97));border:1px solid rgba(255,255,255,.09);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.7),0 0 40px var(--acs);overflow:hidden;animation:fbIn .28s cubic-bezier(.2,.9,.3,1.2)}",
    "@keyframes fbIn{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}",
    ".fb-title{display:flex;align-items:center;gap:8px;padding:10px 12px;background:linear-gradient(90deg,var(--acs),transparent);border-bottom:1px solid rgba(255,255,255,.07);cursor:grab;touch-action:none}",
    ".fb-logo{width:28px;height:28px;border-radius:9px;background:linear-gradient(135deg,var(--ac),var(--ac2));display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 14px var(--acs)}",
    ".fb-tt{flex:1;display:flex;align-items:baseline;gap:6px}.fb-tt b{font-size:14px;letter-spacing:.3px}",
    ".fb-ver{font-size:10px;color:#8b8fa8;padding:1px 6px;border-radius:20px;background:rgba(255,255,255,.06)}",
    ".fb-dot{width:9px;height:9px;border-radius:50%;background:#555a6e;transition:.3s}.fb-dot.on{background:#3df08a;box-shadow:0 0 10px #3df08a;animation:fbPulse 1.6s infinite}",
    "@keyframes fbPulse{50%{opacity:.45}}",
    ".fb-x{border:0;background:rgba(255,255,255,.07);color:#cfd2e6;width:28px;height:28px;border-radius:9px;font-size:15px;cursor:pointer}",
    ".fb-body{flex:1;display:flex;min-height:0}",
    ".fb-side{width:56px;padding:8px 5px;display:flex;flex-direction:column;gap:4px;border-right:1px solid rgba(255,255,255,.06);background:rgba(0,0,0,.18)}",
    ".fb-tab{border:0;background:transparent;color:#8b8fa8;border-radius:11px;padding:7px 0 5px;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:9px;cursor:pointer;transition:.2s;position:relative}",
    ".fb-tab span{font-size:17px;line-height:1}",
    ".fb-tab.on{background:var(--acs);color:#fff}.fb-tab.on:before{content:'';position:absolute;left:-5px;top:9px;bottom:9px;width:3px;border-radius:3px;background:linear-gradient(var(--ac),var(--ac2))}",
    ".fb-main{flex:1;min-width:0;overflow-y:auto;padding:10px;-webkit-overflow-scrolling:touch;user-select:none}",
    ".fb-main::-webkit-scrollbar{width:3px}.fb-main::-webkit-scrollbar-thumb{background:var(--acs);border-radius:3px}",
    ".fb-page{display:none;animation:fbFade .22s}.fb-page.on{display:block}@keyframes fbFade{from{opacity:0;transform:translateX(8px)}to{opacity:1;transform:none}}",
    ".fb-sec{font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:var(--ac);margin:12px 2px 6px}.fb-sec:first-child{margin-top:2px}",
    ".fb-card{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.07);border-radius:13px;padding:10px;margin-bottom:8px}",
    ".fb-row{display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:9px 11px;margin-bottom:6px;cursor:pointer;transition:.15s}",
    ".fb-row:active{transform:scale(.985);background:rgba(255,255,255,.075)}.fb-row.col{flex-direction:column;align-items:stretch;gap:8px;cursor:default}",
    ".fb-rl{min-width:0}.fb-rt{font-size:13px;font-weight:600}.fb-rd{font-size:10.5px;color:#8b8fa8;margin-top:1px}",
    ".fb-rtop{display:flex;justify-content:space-between}.fb-val{color:var(--ac);font-weight:700}",
    ".fb-switch{flex:none;width:40px;height:23px;border-radius:23px;background:rgba(255,255,255,.14);position:relative;transition:.25s}",
    ".fb-switch i{position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;background:#fff;transition:.25s;box-shadow:0 2px 6px rgba(0,0,0,.4)}",
    ".fb-switch.on{background:linear-gradient(90deg,var(--ac),var(--ac2));box-shadow:0 0 14px var(--acs)}.fb-switch.on i{left:20px}",
    ".fb-range{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:6px;outline:0;background:linear-gradient(90deg,var(--ac) var(--p,0%),rgba(255,255,255,.12) var(--p,0%))}",
    ".fb-range::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;border-radius:50%;background:#fff;border:3px solid var(--ac);box-shadow:0 0 12px var(--acs)}",
    ".fb-seg{display:flex;gap:4px;padding:3px;border-radius:12px;background:rgba(0,0,0,.3);margin-bottom:6px}",
    ".fb-seg button{flex:1;border:0;border-radius:9px;padding:8px 2px;background:transparent;color:#9a9eb8;font:600 12px system-ui;cursor:pointer;transition:.2s}",
    ".fb-seg button.on{background:linear-gradient(135deg,var(--ac),var(--ac2));color:#fff;box-shadow:0 4px 14px var(--acs)}",
    ".fb-go{width:100%;border:0;border-radius:14px;padding:15px;font:800 15px system-ui;letter-spacing:1.5px;color:#fff;cursor:pointer;background:linear-gradient(135deg,var(--ac),var(--ac2));box-shadow:0 8px 24px var(--acs);transition:.25s;margin-bottom:8px}",
    ".fb-go.run{background:linear-gradient(135deg,#ff4d6d,#ff8a5b);box-shadow:0 8px 24px rgba(255,77,109,.35)}.fb-go:active{transform:scale(.97)}",
    ".fb-btn{width:100%;border:1px solid rgba(255,255,255,.1);border-radius:11px;padding:10px;background:rgba(255,255,255,.06);color:#e8e8f2;font:600 12.5px system-ui;cursor:pointer;margin-bottom:6px}.fb-btn:active{background:var(--acs)}",
    ".fb-chip{display:flex;align-items:center;gap:8px;padding:8px 11px;border-radius:11px;background:rgba(0,0,0,.28);font-size:12px;margin-bottom:8px;color:#b9bdd6}",
    ".fb-chip.on{color:#8cf5b5;background:rgba(61,240,138,.09)}.fb-chip.wait{color:#ffd37a;background:rgba(255,200,80,.09)}",
    ".fb-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}",
    ".fb-stat{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:8px 10px}",
    ".fb-stat small{display:block;font-size:9.5px;color:#8b8fa8;text-transform:uppercase;letter-spacing:.8px}.fb-stat b{font-size:17px;font-weight:700}",
    ".fb-bar{height:7px;border-radius:7px;background:rgba(255,255,255,.1);overflow:hidden;margin:6px 0}.fb-bar i{display:block;height:100%;border-radius:7px;background:linear-gradient(90deg,var(--ac),var(--ac2));transition:width .5s}",
    ".fb-kv{display:flex;justify-content:space-between;font-size:12px;padding:3px 0;color:#b9bdd6}.fb-kv b{color:#fff}",
    ".fb-big{font-size:30px;font-weight:800;background:linear-gradient(90deg,var(--ac),var(--ac2));-webkit-background-clip:text;background-clip:text;color:transparent}",
    ".fb-note{font-size:11px;color:#8b8fa8;line-height:1.45;padding:2px 3px 8px}",
    ".fb-sw{display:flex;gap:8px;flex-wrap:wrap;padding:4px 0 8px}.fb-sw div{width:30px;height:30px;border-radius:10px;border:2px solid transparent;cursor:pointer}.fb-sw div.on{border-color:#fff;box-shadow:0 0 12px currentColor}",
    ".fb-log{font:10.5px/1.4 ui-monospace,Menlo,monospace}.fb-log div{padding:3px 6px;border-radius:6px;margin-bottom:2px;background:rgba(255,255,255,.035);word-break:break-word}.fb-log div.e{color:#ff9aa8;background:rgba(255,77,109,.08)}.fb-log div.g{color:#8cf5b5}",
    ".fb-lbrow{display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:10px;background:rgba(255,255,255,.04);margin-bottom:4px;border:1px solid transparent}",
    ".fb-lbrow .p{flex:none;width:30px;text-align:center;font-weight:800;color:#9a9eb8}",
    ".fb-lbrow .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}",
    ".fb-lbrow .s{flex:none;text-align:right;font-weight:700;color:#fff;font-size:12px}.fb-lbrow .s small{display:block;font-weight:500;color:#8b8fa8;font-size:9.5px}",
    ".fb-lbrow.top1 .p{color:#ffd24a}.fb-lbrow.top2 .p{color:#d5dbe8}.fb-lbrow.top3 .p{color:#e0a070}",
    ".fb-lbrow.top1{background:linear-gradient(90deg,rgba(255,210,74,.14),transparent)}.fb-lbrow.top2{background:linear-gradient(90deg,rgba(213,219,232,.1),transparent)}.fb-lbrow.top3{background:linear-gradient(90deg,rgba(224,160,112,.1),transparent)}",
    ".fb-lbrow.me{border-color:var(--ac);background:var(--acs)}",
    ".fb-rw{display:flex;justify-content:space-between;gap:8px;padding:6px 2px;border-bottom:1px solid rgba(255,255,255,.06);font-size:12px}.fb-rw:last-child{border:0}.fb-rw b{color:var(--ac);flex:none}.fb-rw span{text-align:right;color:#dfe2f4}",
    ".fb-eye{flex:none;width:26px;text-align:center;opacity:.35;cursor:pointer;font-size:14px}.fb-eye.on{opacity:1}",
    ".fb-chips{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}.fb-chipbtn{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#e8e8f2;border-radius:10px;padding:6px 9px;font:600 11px system-ui;cursor:pointer}.fb-chipbtn:active{background:var(--acs)}",
    ".fb-step{display:flex;align-items:center;gap:6px;margin-top:6px}.fb-step button{border:0;border-radius:9px;background:rgba(255,255,255,.09);color:#fff;font:700 15px system-ui;width:34px;height:34px;cursor:pointer}.fb-step span{flex:1;text-align:center;font-weight:800;font-size:15px}.fb-step button.go{width:auto;padding:0 12px;font-size:12px;background:linear-gradient(135deg,var(--ac),var(--ac2))}",
    ".fb-hours{display:flex;align-items:flex-end;gap:2px;height:64px;margin:10px 0 2px}.fb-hours div{flex:1;border-radius:3px 3px 0 0;background:rgba(255,255,255,.12);min-height:2px}.fb-hours div.best{background:linear-gradient(var(--ac2),var(--ac))}",
    ".fb-hl{display:flex;justify-content:space-between;font-size:9px;color:#8b8fa8}",
    ".fb-grp{margin-bottom:8px;border:1px solid rgba(255,255,255,.08);border-radius:14px;overflow:hidden;background:rgba(255,255,255,.02)}",
    ".fb-gh{width:100%;display:flex;align-items:center;gap:8px;padding:11px 12px;border:0;background:rgba(255,255,255,.045);color:#f0f0fa;font:700 12.5px system-ui,sans-serif;cursor:pointer;text-align:left}",
    ".fb-gh:active{background:var(--acs)}.fb-gi{font-size:15px}.fb-gt{flex:1}.fb-ga{opacity:.6;font-size:11px}",
    ".fb-gb{padding:8px 8px 4px}",
    ".fb-sub{font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--ac);margin:8px 2px 5px}.fb-gb>.fb-sub:first-child{margin-top:0}",
    ".fb-inp,.fb-sel{width:100%;padding:8px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.32);color:#fff;font:13px system-ui,sans-serif;outline:0}",
    ".fb-inp:focus,.fb-sel:focus{border-color:var(--ac)}.fb-fl{font-size:10px;color:#8b8fa8;margin:6px 2px 3px}",
    ".fb-srow{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:11px;padding:8px;margin-bottom:6px}.fb-srow b{font-size:12.5px}",
    ".fb-mini{display:flex;gap:5px;margin-top:6px;flex-wrap:wrap}",
    ".fb-chipbtn.sel{background:linear-gradient(135deg,var(--ac),var(--ac2));border-color:transparent;color:#fff}",
    ".fb-mhead{display:flex;align-items:center;justify-content:space-between;gap:8px}.fb-star{border:0;background:transparent;color:#8b8fa8;font-size:20px;cursor:pointer;line-height:1}.fb-star.on{color:#ffd24a}",
    ".fb-flow{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:6px 0}.fb-flow .st{padding:3px 7px;border-radius:8px;background:var(--acs);font-size:13px}.fb-flow .st.off{opacity:.3}.fb-flow .ar{color:#6f7390;font-size:11px}",
    ".fb-run{border-color:var(--ac)}.fb-step{display:flex;gap:8px;padding:4px 2px;font-size:12px;color:#8b8fa8}.fb-step .ic{width:14px;text-align:center;font-weight:800}.fb-step.run{color:#fff}.fb-step.run .ic{color:var(--ac2)}.fb-step.ok{color:#8cf5b5}.fb-step.fail{color:#ff9aa8}.fb-step.skip{opacity:.6}",
    ".fb-editor{margin-top:8px;border-top:1px solid rgba(255,255,255,.08);padding-top:6px}.fb-srow.off{opacity:.55}",
    ".fb-addgrid{display:grid;grid-template-columns:1fr 1fr;gap:5px}.fb-add{display:flex;align-items:center;gap:6px;text-align:left;padding:8px;border:1px dashed rgba(255,255,255,.18);border-radius:10px;background:transparent;color:#e8e8f2;cursor:pointer}.fb-add span{font-size:16px}.fb-add small{font-size:10.5px;line-height:1.25}",
    ".fb-hud{position:fixed;z-index:2147483644;display:flex;flex-direction:column;gap:3px;padding:7px 9px;border-radius:13px;background:rgba(14,15,24,.82);border:1px solid rgba(255,255,255,.14);color:#fff;font:12px/1.25 system-ui,sans-serif;box-shadow:0 8px 22px rgba(0,0,0,.45);touch-action:none;user-select:none;-webkit-user-select:none;max-width:92vw}",
    ".fb-hud .c{display:flex;align-items:center;gap:6px;white-space:nowrap}.fb-hud .i{width:16px;text-align:center}.fb-hud b{font-weight:800}.fb-hud small{color:#9a9eb8;font-size:10px}.fb-hud.row{flex-direction:row;flex-wrap:wrap;gap:10px}.fb-hud.mini{padding:5px 8px}",
    ".fb-bubble{width:50px;height:50px;border-radius:50%;background:linear-gradient(135deg,var(--ac),var(--ac2));display:none;align-items:center;justify-content:center;font-size:24px;box-shadow:0 10px 28px var(--acs);cursor:pointer;position:relative}",
    ".fb-bubble.run:after{content:'';position:absolute;inset:-4px;border-radius:50%;border:2px solid #3df08a;animation:fbRing 1.5s infinite}@keyframes fbRing{from{opacity:.9;transform:scale(.9)}to{opacity:0;transform:scale(1.35)}}",
    ".fb-splash{position:absolute;inset:0;z-index:5;background:#0b0c14;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;transition:opacity .45s}",
    ".fb-splash .fb-logo{width:60px;height:60px;font-size:30px;border-radius:18px}.fb-splash .fb-bar{width:150px}.fb-splash b{letter-spacing:3px;font-size:13px}",
    "#faro-bot-toasts{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none}",
    ".fb-toast{font:600 12.5px system-ui,sans-serif;color:#fff;padding:9px 15px;border-radius:12px;background:rgba(20,21,34,.96);border:1px solid rgba(255,255,255,.12);box-shadow:0 10px 30px rgba(0,0,0,.5);border-left:4px solid #7c5cff;animation:fbT .3s;max-width:90vw}",
    ".fb-toast.ok{border-left-color:#3df08a}.fb-toast.err{border-left-color:#ff4d6d}.fb-toast.warn{border-left-color:#ffc857}.fb-toast.out{opacity:0;transition:.3s}",
    "@keyframes fbT{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}"
  ].join("\n");

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function hexToRgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  function lighten(hex) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function f(v) { return Math.min(255, Math.round(v + (255 - v) * 0.45)); }
    return "#" + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }
  function applyAccent() {
    if (!panel) return;
    panel.style.setProperty("--ac", ui.accent);
    panel.style.setProperty("--ac2", lighten(ui.accent));
    panel.style.setProperty("--acs", hexToRgba(ui.accent, 0.2));
  }

  function notify(msg, type) {
    try {
      var host = document.getElementById("faro-bot-toasts");
      if (!host) { host = h("div"); host.id = "faro-bot-toasts"; document.body.appendChild(host); }
      var t = h("div", "fb-toast " + (type || "info"), msg);
      host.appendChild(t);
      while (host.children.length > 3) host.removeChild(host.firstChild);
      setTimeout(function () { t.classList.add("out"); setTimeout(function () { try { t.remove(); } catch (e) {} }, 320); }, 2600);
    } catch (e) {}
  }

  // --- элементы управления ---
  function mkToggle(obj, key, label, desc, onChange) {
    var row = h("div", "fb-row"), left = h("div", "fb-rl");
    left.appendChild(h("div", "fb-rt", label));
    if (desc) left.appendChild(h("div", "fb-rd", desc));
    var sw = h("div", "fb-switch"); sw.appendChild(h("i"));
    row.appendChild(left); row.appendChild(sw);
    row.addEventListener("click", function () {
      obj[key] = !obj[key];
      if (obj === cfg) saveCfg(); else saveUi();
      if (onChange) onChange(obj[key]);
      updateUI();
    });
    binders.push(function () { sw.classList.toggle("on", !!obj[key]); });
    return row;
  }
  function mkSlider(obj, key, label, min, max, step, fmt, onChange) {
    var row = h("div", "fb-row col"), top = h("div", "fb-rtop");
    var v = h("div", "fb-val");
    top.appendChild(h("div", "fb-rt", label)); top.appendChild(v);
    var inp = document.createElement("input");
    inp.type = "range"; inp.min = min; inp.max = max; inp.step = step; inp.className = "fb-range";
    function paint() {
      inp.style.setProperty("--p", ((inp.value - min) / (max - min) * 100) + "%");
      v.textContent = fmt ? fmt(+inp.value) : inp.value;
    }
    inp.addEventListener("input", function () {
      obj[key] = +inp.value;
      if (obj === cfg) saveCfg(); else saveUi();
      paint(); if (onChange) onChange(obj[key]);
    });
    row.appendChild(top); row.appendChild(inp);
    binders.push(function () { if (document.activeElement !== inp) inp.value = obj[key]; paint(); });
    return row;
  }
  function mkStat(label, fn) {
    var c = h("div", "fb-stat"), s = h("small", null, label), b = h("b", null, "0");
    c.appendChild(s); c.appendChild(b);
    binders.push(function () { b.textContent = fn(); });
    return c;
  }
  function mkKV(label, fn) {
    var r = h("div", "fb-kv"), a = h("span", null, label), b = h("b", null, "—");
    r.appendChild(a); r.appendChild(b);
    binders.push(function () { b.textContent = fn(); });
    return r;
  }
  function mkBar(fn) {
    var bar = h("div", "fb-bar"), i = h("i");
    bar.appendChild(i);
    binders.push(function () { i.style.width = Math.max(0, Math.min(100, fn())) + "%"; });
    return bar;
  }
  function mkBtn(text, fn) {
    var b = h("button", "fb-btn", text);
    b.addEventListener("click", function () { fn(); });
    return b;
  }

  // ---------- история билетов, окупаемость, цель по топу, слежка ----------
  var hist = [], histVer = 0, curRec = null, paceBuf = [], histSaveAt = 0;
  try { hist = JSON.parse(localStorage.getItem("faroBot:hist") || "[]") || []; } catch (e) { hist = []; }
  var snaps = { goal: [], watch: {} };
  try { var sv0 = JSON.parse(localStorage.getItem("faroBot:snaps") || "null"); if (sv0) snaps = { goal: sv0.goal || [], watch: sv0.watch || {} }; } catch (e) {}
  var lbCache = {}, lbBoardsCache = null, lastGoalRes = null, alertAt = {}, goalPrevStatus = null;
  var watchPrevAhead = {}, watchOut = {}, snapSaveAt = 0, trackBusy = false, trackNeedMore = false;

  function saveHist(force) {
    if (!force && now() - histSaveAt < 8000) return;
    histSaveAt = now();
    try { localStorage.setItem("faroBot:hist", JSON.stringify(hist.slice(-400))); } catch (e) {}
    histVer++;
  }
  function saveSnaps() {
    if (now() - snapSaveAt < 10000) return;
    snapSaveAt = now();
    try {
      var cut = now() - 6 * 3600000, out = { goal: snaps.goal.filter(function (x) { return x.t > cut; }), watch: {} };
      Object.keys(snaps.watch).forEach(function (k) { out.watch[k] = snaps.watch[k].filter(function (x) { return x.t > cut; }); });
      localStorage.setItem("faroBot:snaps", JSON.stringify(out));
    } catch (e) {}
  }
  function notifyOnce(key, msg, type, gap) {
    if (now() - (alertAt[key] || 0) < gap) return;
    alertAt[key] = now(); notify(msg, type); log(msg);
  }

  // одна запись = один билет (один вход в раунд)
  function recFor(roundId) {
    if (curRec && curRec.id === roundId) return curRec;
    for (var i = hist.length - 1; i >= Math.max(0, hist.length - 5); i--) if (hist[i].id === roundId) { curRec = hist[i]; return curRec; }
    curRec = { id: roundId, ts: now(), hr: new Date().getHours(), points: 0, moves: 0, bombs: 0, first: 0, last: 0, prize: null, score: null, done: false };
    hist.push(curRec); if (hist.length > 400) hist.shift();
    saveHist(true);
    return curRec;
  }
  function recordMove(state, pts, isBomb) {
    if (!state || !state.round) return;
    var r = recFor(state.round.id);
    r.points += pts; r.moves++; if (isBomb) r.bombs++;
    if (!r.first) r.first = now();
    r.last = now();
    paceBuf.push({ t: now(), p: stats.points });
    while (paceBuf.length && now() - paceBuf[0].t > 15 * 60000) paceBuf.shift();
    saveHist(false);
  }
  function finalizeRec(roundId, entry) {
    var r = null;
    for (var i = hist.length - 1; i >= Math.max(0, hist.length - 5); i--) if (hist[i].id === roundId) { r = hist[i]; break; }
    if (!r || r.done) return;
    r.done = true;
    if (entry && entry.score != null && isFinite(Number(entry.score))) r.score = Number(entry.score);
    if (entry && entry.prize != null && isFinite(Number(entry.prize))) r.prize = Number(entry.prize);
    if (curRec && curRec.id === roundId) curRec = null;
    saveHist(true);
    log("билет: раунд закончен · очков " + fmtNum(r.points) + (r.prize != null ? " · приз " + fmtNum(r.prize) : ""));
  }

  function roiStats() {
    var recs = hist.filter(function (r) { return r.moves > 0 || r.done; });
    var n = recs.length;
    if (!n) return null;
    var sumP = 0, sumM = 0, sumMs = 0, prizeN = 0, sumPrize = 0, hours = {};
    recs.forEach(function (r) {
      sumP += r.points; sumM += r.moves; sumMs += Math.max(0, (r.last || 0) - (r.first || 0));
      if (r.prize != null) { prizeN++; sumPrize += r.prize; }
      var hh = hours[r.hr] = hours[r.hr] || { n: 0, p: 0, pr: 0, prn: 0 };
      hh.n++; hh.p += r.points; if (r.prize != null) { hh.pr += r.prize; hh.prn++; }
    });
    return { n: n, avgP: sumP / n, avgM: sumM / n, avgPrize: prizeN ? sumPrize / prizeN : null, prizeN: prizeN, ppm: sumMs > 60000 ? sumP / (sumMs / 60000) : null, hours: hours };
  }
  function bestHours(r) {
    if (!r) return [];
    var minN = r.n < 8 ? 1 : 2, list = [];
    Object.keys(r.hours).forEach(function (k) {
      var x = r.hours[k]; if (x.n < minN) return;
      list.push({ hr: +k, n: x.n, avgP: x.p / x.n, avgPrize: x.prn ? x.pr / x.prn : null });
    });
    list.sort(function (a, b) { return b.avgP - a.avgP; });
    return list.slice(0, 3);
  }
  function usableTickets(t) {
    if (!t) return 0;
    var base = (cfg.smartTickets && cfg.keepPermanent) ? t.exp : t.total;
    return Math.max(0, base - (cfg.smartTickets ? cfg.reserveTickets : 0));
  }

  function myPace() {
    var b = paceBuf;
    if (cfg.enabled && b.length >= 2 && now() - b[b.length - 1].t < 180000) {
      var span = (b[b.length - 1].t - b[0].t) / 60000;
      if (span >= 1) return (b[b.length - 1].p - b[0].p) / span;
    }
    var r = roiStats();
    return r && r.ppm ? r.ppm : null;
  }
  function trendPerMin(arr, windowMs) {
    if (!arr || arr.length < 2) return null;
    var z = arr[arr.length - 1], a = null;
    for (var i = arr.length - 2; i >= 0; i--) { if (z.t - arr[i].t > windowMs) break; a = arr[i]; }
    if (!a) return null;
    var span = (z.t - a.t) / 60000;
    return span < 2 ? null : (z.s - a.s) / span;
  }

  // анализ цели: сколько не хватает, когда достигнешь, успеваешь ли
  function goalAnalysis(v) {
    var g = cfg.goal;
    if (!g || !v || v.type !== g.type) return null;
    var tgt = v.items.filter(function (i) { return Number(i.position) === g.place; })[0];
    var res = { place: g.place, type: g.type };
    var me = v.me;
    res.myPos = me && me.position != null ? Number(me.position) : null;
    res.myScore = me && me.score != null ? Number(me.score) : 0;
    if (res.myPos && res.myPos <= g.place) { res.status = "reached"; return res; }
    if (!tgt) { res.status = "unknown"; return res; }
    res.targetScore = Number(tgt.score);
    res.gap = Math.max(0, res.targetScore - res.myScore);
    res.myPace = myPace();
    res.targetPace = trendPerMin(snaps.goal, 60 * 60000) || 0;
    res.left = v.endsAt ? Date.parse(v.endsAt) - now() : null;
    var tk = ticketNow(lastTickets), r = roiStats();
    res.potential = (tk && r) ? usableTickets(tk) * r.avgP : null;
    res.ticketsShort = res.potential != null && res.potential < res.gap;
    if (res.myPace == null) { res.status = "nodata"; return res; }
    var rel = res.myPace - res.targetPace;
    var leftMin = res.left != null ? res.left / 60000 : null;
    if (leftMin != null && leftMin > 0) res.needPace = res.gap / leftMin + res.targetPace;
    if (rel <= 0) { res.status = "behind"; return res; }
    res.etaMin = res.gap / rel;
    res.status = (leftMin != null && res.etaMin > leftMin) ? "late" : "ok";
    return res;
  }
  function fmtRate(x) { return x == null ? "—" : fmtNum(Math.round(x * 10) / 10) + "/мин"; }
  function goalLine(r) {
    if (!r) return { t: "", c: "" };
    var p = "#" + r.place, extra = r.ticketsShort ? " · билетов может не хватить" : "";
    switch (r.status) {
      case "reached": return { t: "🎯 Цель " + p + " достигнута", c: " on" };
      case "ok": return { t: "🎯 " + p + ": успеваешь, ≈ через " + fmtDur(r.etaMin * 60000) + extra, c: r.ticketsShort ? " wait" : " on" };
      case "late": return { t: "⚠ " + p + ": не успеваешь (нужно " + fmtRate(r.needPace) + ", у тебя " + fmtRate(r.myPace) + ")" + extra, c: " wait" };
      case "behind": return { t: "⚠ " + p + ": цель растёт быстрее тебя" + extra, c: " wait" };
      case "nodata": return { t: "🎯 " + p + ": нет данных о темпе — запусти бота", c: "" };
      default: return { t: "🎯 " + p + ": место вне загруженного списка", c: "" };
    }
  }

  function watchAnalysis(w, v) {
    var it = v && v.type === w.type ? v.items.filter(function (i) { return i.userId === w.userId; })[0] : null;
    if (!it) return { out: true };
    var arr = snaps.watch[w.userId] || [];
    var r = { pos: Number(it.position), score: Number(it.score), pace10: trendPerMin(arr, 10 * 60000), pace60: trendPerMin(arr, 60 * 60000) };
    var me = v.me, myScore = me && me.score != null ? Number(me.score) : null;
    r.diff = myScore != null ? r.score - myScore : null;
    var wp = r.pace10 != null ? r.pace10 : r.pace60, mp = myPace();
    r.wp = wp;
    if (r.diff != null && wp != null) {
      if (r.diff > 0) { if (mp != null && mp > wp) r.catchMin = r.diff / (mp - wp); }
      else { var rel = wp - (mp || 0); if (rel > 0) r.overtakeMin = (-r.diff) / rel; }
    }
    return r;
  }

  function ingestView(v) {
    if (!v || !v.items) return;
    var t = now(), changed = false, g = cfg.goal;
    var BH = boardHist[v.type] = boardHist[v.type] || [];
    if (!BH.length || t - BH[BH.length - 1].t >= 180000) {
      var bm = {}; v.items.forEach(function (i) { if (i.userId) bm[i.userId] = Number(i.score); });
      BH.push({ t: t, m: bm }); if (BH.length > 22) BH.shift();
    }
    if (g && g.type === v.type) {
      var tgt = v.items.filter(function (i) { return Number(i.position) === g.place; })[0];
      if (tgt) { snaps.goal.push({ t: t, s: Number(tgt.score) }); if (snaps.goal.length > 150) snaps.goal.shift(); changed = true; }
    }
    (cfg.watch || []).forEach(function (w) {
      if (w.type !== v.type) return;
      var it = v.items.filter(function (i) { return i.userId === w.userId; })[0];
      var arr = snaps.watch[w.userId] = snaps.watch[w.userId] || [];
      if (it) {
        arr.push({ t: t, s: Number(it.score), p: Number(it.position) }); if (arr.length > 150) arr.shift();
        w.pos = Number(it.position); watchOut[w.userId] = false; changed = true;
      } else { watchOut[w.userId] = true; if (v.items.length < 500) trackNeedMore = true; }
    });
    if (changed) saveSnaps();
    // уведомления
    if (g && g.type === v.type) {
      var r = goalAnalysis(v); lastGoalRes = r;
      if (r) {
        var st = r.status;
        if (goalPrevStatus !== null && st !== goalPrevStatus) {
          if (st === "reached") notifyOnce("g-reached", "🎯 Цель достигнута: место #" + g.place, "ok", 60000);
          else if (st === "late" || st === "behind") notifyOnce("g-warn", "⚠ Цель #" + g.place + ": не успеваешь при текущем темпе", "warn", 300000);
          else if (st === "ok" && (goalPrevStatus === "late" || goalPrevStatus === "behind")) notifyOnce("g-ok", "✅ Цель #" + g.place + ": снова успеваешь", "ok", 300000);
        }
        goalPrevStatus = st;
      }
    }
    (cfg.watch || []).forEach(function (w) {
      if (w.type !== v.type) return;
      var a = watchAnalysis(w, v);
      if (!a || a.out || a.diff == null) return;
      var ahead = a.diff > 0, prev = watchPrevAhead[w.userId];
      if (prev !== undefined && prev !== ahead) notifyOnce("w-" + w.userId, ahead ? "👁 " + w.name + " обогнал тебя" : "👁 Ты обогнал " + w.name, ahead ? "warn" : "ok", 60000);
      watchPrevAhead[w.userId] = ahead;
    });
    if (cfg.forecastOn && v.type === lb.type) { try { lastForecast = forecastFor(v); } catch (e) {} }
    histVer++;
  }

  // фоновая загрузка топа (для цели и слежки), независимо от открытой вкладки
  async function lbSnap(type, pages) {
    try {
      if (!lbBoardsCache || now() - lbBoardsCache.at > 300000) {
        var rb = await call("GET", "/v1/leaderboards/harvest");
        if (!rb.ok || !rb.data) return null;
        lbBoardsCache = { at: now(), items: rb.data.items || [] };
      }
      var board = lbBoardsCache.items.filter(function (b) { return b.type === type; })[0];
      if (!board) return null;
      var all = [], first = null;
      for (var p = 1; p <= pages; p++) {
        var r = await call("GET", "/v1/leaderboards/" + type + "?page=" + p + (board.startsAt ? "&week=" + encodeURIComponent(board.startsAt) : ""));
        if (!r.ok || !r.data) break;
        if (p === 1) first = r.data;
        (r.data.items || []).forEach(function (i) { all.push(i); });
        if (!r.data.hasMore) break;
      }
      if (!first) return null;
      var seen = {}, items = [];
      all.forEach(function (i) { var k = Number(i.position); if (seen[k]) return; seen[k] = 1; items.push(i); });
      items.sort(function (a, b) { return Number(a.position) - Number(b.position); });
      var view = { type: type, items: items, me: first.me || null, total: first.total, endsAt: first.endsAt || board.endsAt, rewards: (first.week && first.week.rewards) || (board.week && board.week.rewards) || [] };
      lbCache[type] = view; ingestView(view);
      return view;
    } catch (e) { return null; }
  }
  async function trackTick() {
    var g = cfg.goal, ws = cfg.watch || [];
    if (inFishing()) return;
    var fcOn = cfg.forecastOn && (cfg.enabled || ui.tab === "top");
    if (trackBusy || (!g && !ws.length && !fcOn) || !ensureToken()) return;
    trackBusy = true;
    try {
      var types = {};
      if (g) types[g.type] = Math.max(types[g.type] || 1, Math.ceil(g.place / 100));
      if (fcOn) types[lb.type] = Math.max(types[lb.type] || 1, forecastPages());
      ws.forEach(function (w) { types[w.type] = Math.max(types[w.type] || 1, trackNeedMore ? 5 : Math.min(5, Math.ceil((w.pos || 100) / 100))); });
      var ks = Object.keys(types);
      for (var i = 0; i < ks.length; i++) await lbSnap(ks[i], Math.min(5, types[ks[i]]));
    } catch (e) {} finally { trackBusy = false; }
  }
  setInterval(function () { if (document.visibilityState === "visible") trackTick(); }, 60000);
  setTimeout(trackTick, 4000);

  function setGoal(type, place) {
    cfg.goal = { type: type, place: place };
    snaps.goal = []; goalPrevStatus = null; lastGoalRes = null; snapSaveAt = 0;
    saveCfg();
    lb.pages = Math.max(lb.pages, Math.min(5, Math.ceil(place / 100)));
    notify("🎯 Цель: место #" + place, "ok");
    lbLoad(true);
  }
  function clearGoal() { cfg.goal = null; snaps.goal = []; lastGoalRes = null; goalPrevStatus = null; saveCfg(); notify("Цель убрана", "ok"); renderLb(); }
  function isWatched(type, userId) { return (cfg.watch || []).some(function (w) { return w.type === type && w.userId === userId; }); }
  function toggleWatch(type, it) {
    var ws = cfg.watch || [];
    if (isWatched(type, it.userId)) cfg.watch = ws.filter(function (w) { return !(w.type === type && w.userId === it.userId); });
    else {
      if (ws.length >= 3) { notify("Можно следить максимум за 3 игроками", "warn"); return; }
      ws.push({ type: type, userId: it.userId, name: it.displayName || it.name || "игрок", pos: Number(it.position) });
      cfg.watch = ws;
      snaps.watch[it.userId] = [{ t: now(), s: Number(it.score), p: Number(it.position) }];
      notify("👁 Слежу за " + (it.displayName || "игроком"), "ok");
    }
    saveCfg(); renderLb();
  }

  // ---------- прогноз места ----------
  // Мои очки к концу периода = меньшее из двух: «темп × оставшееся время» и «билеты × очков за билет».
  // Соперники: оптимистично — замерли на текущих очках; осторожно — растут тем же темпом без пауз.
  // Реальное место обычно между этими двумя. Темп соперников считается по снимкам топа (нужно ~5 минут).
  var boardHist = {}, lastForecast = null, fcPagesAsked = 0;

  function futureDailyTickets(endsAt, limit) {
    var d = new Date(), m1 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1), end = Date.parse(endsAt);
    if (!isFinite(end) || end <= m1 || !limit) return 0;
    return (Math.floor((end - m1 - 1) / 86400000) + 1) * limit;
  }
  function ratesFor(type) {
    var H = boardHist[type] || [];
    if (H.length < 2) return null;
    var z = H[H.length - 1], a = null;
    for (var i = H.length - 2; i >= 0; i--) { if (z.t - H[i].t > 60 * 60000) break; a = H[i]; }
    if (!a) return null;
    var span = (z.t - a.t) / 60000;
    if (span < 5) return null;
    var rates = {}, known = 0;
    Object.keys(z.m).forEach(function (id) {
      if (a.m[id] != null) { rates[id] = Math.max(0, (z.m[id] - a.m[id]) / span); known++; }
    });
    return { rates: rates, known: known, span: span };
  }
  function forecastPages(v) {
    var vv = v || lbCache[lb.type];
    var pos = vv && vv.me && vv.me.position ? Number(vv.me.position) : 100;
    return Math.min(5, Math.max(1, Math.ceil(Math.min(500, pos * 1.5) / 100)));
  }
  function forecastFor(v) {
    if (!v || !v.items || !v.items.length) return null;
    var me = v.me, myScore = me && me.score != null ? Number(me.score) : 0;
    var left = v.endsAt ? Date.parse(v.endsAt) - now() : null;
    if (left == null || !isFinite(left)) return { status: "noend" };
    if (left <= 0) return { status: "ended" };
    var leftMin = left / 60000;
    var pace = myPace(), r = roiStats(), tk = ticketNow(lastTickets);
    var timeGain = pace != null ? pace * leftMin : null;
    var ticketGain = null, ticketsFuture = null;
    if (tk && r) {
      ticketsFuture = usableTickets(tk) + futureDailyTickets(v.endsAt, tk.limit);
      ticketGain = ticketsFuture * r.avgP;
    }
    var gain;
    if (timeGain == null && ticketGain == null) return { status: "nodata", myScore: myScore, leftMin: leftMin };
    if (timeGain == null) gain = ticketGain; else if (ticketGain == null) gain = timeGain; else gain = Math.min(timeGain, ticketGain);
    var P = myScore + gain;
    var rt = ratesFor(v.type);
    var cntBest = 0, cntWorst = 0, minScore = Infinity;
    v.items.forEach(function (i) {
      var isMe = me && ((i.userId && i.userId === me.userId) || Number(i.position) === Number(me.position));
      if (isMe) return;
      var sc = Number(i.score); if (sc < minScore) minScore = sc;
      if (sc > P) cntBest++;
      var rate = rt && i.userId && rt.rates[i.userId] != null ? rt.rates[i.userId] : 0;
      if (sc + rate * leftMin > P) cntWorst++;
    });
    var cap = Math.min(500, Number(v.total) || v.items.length);
    var open = v.items.length < cap && P < minScore;
    var res = {
      status: "ok", myScore: myScore, leftMin: leftMin, pace: pace, gain: gain, projected: P,
      timeGain: timeGain, ticketGain: ticketGain, ticketsFuture: ticketsFuture,
      placeBest: cntBest + 1, placeWorst: cntWorst + 1, open: open,
      ratesKnown: rt ? rt.known : 0, ratesSpan: rt ? rt.span : 0, loaded: v.items.length
    };
    var rb = (v.rewards || []).filter(function (x) { return res.placeBest >= x.from && res.placeBest <= x.to; })[0];
    var rw = (v.rewards || []).filter(function (x) { return res.placeWorst >= x.from && res.placeWorst <= x.to; })[0];
    res.rewardBest = rb ? rb.reward : null; res.rewardWorst = rw ? rw.reward : null;
    return res;
  }

  // ---------- топы Harvest ----------
  var LB_TYPES = [["HARVEST_DAILY", "Сутки"], ["HARVEST_WEEKLY", "Неделя"], ["HARVEST_MONTHLY", "Месяц"]];
  var lb = { type: "HARVEST_DAILY", boards: null, view: null, pages: 1, loading: false, err: "", at: 0 };
  var lbBodyEl, lbSegBtns = {};

  function fmtNum(x) {
    var n = Number(x);
    if (!isFinite(n)) return String(x == null ? "—" : x);
    return n.toLocaleString("ru-RU");
  }
  function rewardText(r) {
    if (!r) return "—";
    var a = r.amount != null ? fmtNum(r.amount) : "";
    switch (r.kind) {
      case "GIFT": return "🎁 " + ((r.gift && r.gift.name) || "подарок");
      case "HARVEST_TICKET": case "HARVEST_TICKETS": return "🎟 " + a + " билетов";
      case "CLASSIC_TICKET": return "🎫 Classic ×" + a;
      case "ROYAL_TICKET": return "👑 Royal ×" + a;
      case "COIN": case "COINS": return "🪙 " + a;
      case "ENERGY": return "⚡ " + a;
      case "FARO": return "◆ " + a + " FARO";
      default: return String(r.kind || "?") + (a ? " " + a : "");
    }
  }
  function rewardShort(r) {
    if (!r) return "";
    var t = rewardText(r);
    return t.length > 22 ? t.slice(0, 21) + "…" : t;
  }
  function rangeLabel(r) { return r.from === r.to ? "#" + r.from : "#" + r.from + "–" + r.to; }

  async function lbLoad(force) {
    if (lb.loading) return;
    if (!force && lb.view && lb.view.type === lb.type && now() - lb.at < 15000) { renderLb(); return; }
    lb.loading = true; lb.err = ""; renderLb();
    try {
      if (!lb.boards || force) {
        var rb = await call("GET", "/v1/leaderboards/harvest");
        if (!rb.ok || !rb.data) { lb.err = "не удалось загрузить топы (" + rb.status + ")"; return; }
        lb.boards = rb.data.items || [];
      }
      var board = lb.boards.filter(function (b) { return b.type === lb.type; })[0];
      if (!board) { lb.err = "такого топа сейчас нет"; lb.view = null; return; }
      if (!board.week) { lb.err = "топ готовится — загляни позже"; lb.view = null; return; }
      var all = {}, first = null;
      for (var p = 1; p <= lb.pages; p++) {
        var r = await call("GET", "/v1/leaderboards/" + lb.type + "?week=" + encodeURIComponent(board.startsAt) + "&page=" + p);
        if (!r.ok || !r.data) { lb.err = "ошибка загрузки (" + r.status + ")"; break; }
        if (p === 1) first = r.data;
        (r.data.items || []).forEach(function (it) { all[it.position] = it; });
        if (!r.data.hasMore) break;
      }
      if (first) {
        var items = Object.keys(all).map(function (k) { return all[k]; }).sort(function (a, b) { return a.position - b.position; });
        lb.view = {
          type: lb.type, board: board, items: items, me: first.me || null, total: first.total,
          endsAt: first.endsAt || board.endsAt, startsAt: first.startsAt || board.startsAt,
          rewards: (first.week && first.week.rewards) || (board.week && board.week.rewards) || [],
          hasMore: lb.pages * 100 < Math.min(500, Number(first.total) || 0),
        };
        lb.at = now();
        lbCache[lb.type] = lb.view; ingestView(lb.view);
      }
    } catch (e) { lb.err = String(e); }
    finally { lb.loading = false; renderLb(); }
  }

  function renderForecast(v) {
    lbBodyEl.appendChild(h("div", "fb-sec", "🔮 Прогноз места"));
    var card = h("div", "fb-card");
    var kv = function (a, b) { var r = h("div", "fb-kv"); r.appendChild(h("span", null, a)); r.appendChild(h("b", null, b)); card.appendChild(r); };
    if (!cfg.forecastOn) {
      card.appendChild(h("div", "fb-note", "Прогноз выключен — включи переключатель «Прогноз места» выше."));
      lbBodyEl.appendChild(card); return;
    }
    var need = forecastPages(v);
    if (v.items.length < need * 100 && lb.pages < need && now() - fcPagesAsked > 30000) {
      fcPagesAsked = now(); lb.pages = need; setTimeout(function () { lbLoad(true); }, 50);
    }
    var f = forecastFor(v); lastForecast = f;
    if (!f) { card.appendChild(h("div", "fb-note", "Нет данных для прогноза.")); }
    else if (f.status === "ended") { card.appendChild(h("div", "fb-note", "Период уже завершён.")); }
    else if (f.status === "noend") { card.appendChild(h("div", "fb-note", "Сервер не прислал время окончания периода.")); }
    else if (f.status === "nodata") { card.appendChild(h("div", "fb-note", "Нужны данные: сыграй пару раундов ботом — по ним бот посчитает твой темп и очки за билет.")); }
    else {
      var pl = f.placeBest === f.placeWorst ? "#" + f.placeBest : "#" + f.placeBest + "–#" + f.placeWorst;
      if (f.open) pl = "≥ #" + f.placeBest;
      card.appendChild(h("div", "fb-big", pl));
      kv("Сейчас", (v.me && v.me.position ? "#" + fmtNum(v.me.position) : "вне рейтинга") + " · " + fmtNum(Math.round(f.myScore)) + " очков");
      kv("До конца периода", fmtDur(f.leftMin * 60000));
      kv("Прогноз моих очков", "≈ " + fmtNum(Math.round(f.projected)) + " (+" + fmtNum(Math.round(f.gain)) + ")");
      kv("По темпу", f.timeGain != null ? "+" + fmtNum(Math.round(f.timeGain)) : "—");
      kv("По билетам (≈" + (f.ticketsFuture != null ? Math.round(f.ticketsFuture) : "?") + " шт.)", f.ticketGain != null ? "+" + fmtNum(Math.round(f.ticketGain)) : "—");
      kv("Если соперники замрут", "#" + f.placeBest + (f.rewardBest ? " · " + rewardShort(f.rewardBest) : " · без награды"));
      kv("Если не сбавят темп", f.ratesKnown ? "#" + f.placeWorst + (f.rewardWorst ? " · " + rewardShort(f.rewardWorst) : " · без награды") : "собираю данные…");
      kv("Темп соперников известен у", f.ratesKnown ? f.ratesKnown + " игроков (за " + Math.round(f.ratesSpan) + " мин)" : "пока нет (нужно ≈5 мин)");
      var same = (f.rewardBest && f.rewardWorst && JSON.stringify(f.rewardBest) === JSON.stringify(f.rewardWorst)) || (!f.rewardBest && !f.rewardWorst);
      if (f.ratesKnown) {
        card.appendChild(h("div", "fb-chip " + (same ? (f.rewardBest ? "on" : "") : "wait"),
          same ? (f.rewardBest ? "✅ Награда за это место вероятна в обоих сценариях" : "Награды на этих местах нет") : "⚠ Награда зависит от соперников — набирай больше"));
      }
      if (f.open) card.appendChild(h("div", "fb-note", "Твой прогноз ниже всех загруженных игроков (" + f.loaded + "): место может быть ещё ниже."));
      card.appendChild(h("div", "fb-note", "Место — это диапазон: оптимистичный вариант (соперники не играют) и осторожный (играют так же быстро, как последний час). Реальное обычно между ними. Билеты: сгорающие + дневные до конца периода, постоянные не считаются, если включено «Беречь»."));
    }
    lbBodyEl.appendChild(card);
  }
  function labelOfType(t) { for (var i = 0; i < LB_TYPES.length; i++) if (LB_TYPES[i][0] === t) return LB_TYPES[i][1]; return t; }
  function renderGoalWatch(v) {
    var kvTo = function (card, a, b) { var r = h("div", "fb-kv"); r.appendChild(h("span", null, a)); r.appendChild(h("b", null, b)); card.appendChild(r); };
    // --- цель ---
    lbBodyEl.appendChild(h("div", "fb-sec", "🎯 Цель по топу"));
    var g = cfg.goal, card = h("div", "fb-card");
    if (!g || g.type !== v.type) {
      card.appendChild(h("div", "fb-note", g ? "Сейчас цель стоит для периода «" + labelOfType(g.type) + "» (#" + g.place + ")." : "Выбери награду или место — бот посчитает, сколько не хватает и успеешь ли."));
      var chips = h("div", "fb-chips");
      (v.rewards || []).slice().sort(function (a, b) { return a.from - b.from; }).forEach(function (rw) {
        var b = h("button", "fb-chipbtn", "до #" + rw.to + " · " + rewardShort(rw.reward));
        b.addEventListener("click", function () { setGoal(v.type, rw.to); });
        chips.appendChild(b);
      });
      card.appendChild(chips);
      if (!lb.goalDraft) lb.goalDraft = v.me && v.me.position > 1 ? Number(v.me.position) - 1 : 10;
      var stp = h("div", "fb-step"), minus = h("button", null, "−"), val = h("span", null, "#" + lb.goalDraft), plus = h("button", null, "+"), go = h("button", "go", "Поставить");
      minus.addEventListener("click", function () { lb.goalDraft = Math.max(1, lb.goalDraft - 1); val.textContent = "#" + lb.goalDraft; });
      plus.addEventListener("click", function () { lb.goalDraft = Math.min(500, lb.goalDraft + 1); val.textContent = "#" + lb.goalDraft; });
      go.addEventListener("click", function () { setGoal(v.type, lb.goalDraft); });
      stp.appendChild(minus); stp.appendChild(val); stp.appendChild(plus); stp.appendChild(go);
      card.appendChild(stp);
    } else {
      var r = goalAnalysis(v); lastGoalRes = r;
      var rw = (v.rewards || []).filter(function (x) { return g.place >= x.from && g.place <= x.to; })[0];
      kvTo(card, "Цель", "#" + g.place + (rw ? " · " + rewardShort(rw.reward) : ""));
      var gl = goalLine(r);
      card.appendChild(h("div", "fb-chip" + gl.c, gl.t));
      if (r && r.status !== "reached" && r.targetScore != null) {
        kvTo(card, "Очки на месте #" + g.place, fmtNum(r.targetScore));
        kvTo(card, "Мои очки", fmtNum(r.myScore));
        kvTo(card, "Не хватает", fmtNum(r.gap));
        kvTo(card, "Мой темп", fmtRate(r.myPace));
        kvTo(card, "Темп цели", r.targetPace ? fmtRate(r.targetPace) : "собираю данные…");
        if (r.needPace != null) kvTo(card, "Нужен темп", fmtRate(r.needPace));
        if (r.left != null) kvTo(card, "До конца периода", r.left > 0 ? fmtDur(r.left) : "завершён");
        if (r.etaMin != null) kvTo(card, "Достигнешь через", fmtDur(r.etaMin * 60000));
        if (r.potential != null) kvTo(card, "Билетов хватит на", "≈ " + fmtNum(Math.round(r.potential)) + " очков");
      }
      card.appendChild(mkBtn("✕ Убрать цель", function () { clearGoal(); }));
    }
    lbBodyEl.appendChild(card);

    // --- слежка ---
    lbBodyEl.appendChild(h("div", "fb-sec", "👁 Слежка за игроками"));
    var ws = (cfg.watch || []).filter(function (w) { return w.type === v.type; });
    if (!ws.length) lbBodyEl.appendChild(h("div", "fb-note", "Нажми 👁 справа у игрока в рейтинге ниже — можно следить за тремя."));
    ws.forEach(function (w) {
      var a = watchAnalysis(w, v), c = h("div", "fb-card");
      c.appendChild(h("div", "fb-rt", w.name));
      if (a.out) {
        c.appendChild(h("div", "fb-note", "Сейчас вне загруженных мест. Бот ищет его в топ-500 каждую минуту."));
      } else {
        kvTo(c, "Место", "#" + fmtNum(a.pos));
        kvTo(c, "Очки", fmtNum(a.score));
        kvTo(c, "Рост за 10 мин", a.pace10 != null ? fmtRate(a.pace10) : "собираю данные…");
        kvTo(c, "Рост за час", a.pace60 != null ? fmtRate(a.pace60) : "—");
        if (a.diff != null) kvTo(c, "Разница с тобой", (a.diff > 0 ? "+" : "") + fmtNum(a.diff));
        var line = "";
        if (a.diff == null) line = "Тебя нет в рейтинге.";
        else if (a.wp == null) line = "Собираю данные о темпе (нужно около 2 минут).";
        else if (a.diff > 0) line = a.catchMin != null ? "Ты догонишь его через " + fmtDur(a.catchMin * 60000) : "При текущем темпе ты его не догоняешь.";
        else line = a.overtakeMin != null ? "⚠ Он обгонит тебя через " + fmtDur(a.overtakeMin * 60000) : "Он тебя не догоняет.";
        c.appendChild(h("div", "fb-chip" + (a.diff > 0 || a.overtakeMin != null ? " wait" : " on"), line));
      }
      c.appendChild(mkBtn("✕ Не следить", function () { toggleWatch(w.type, { userId: w.userId }); }));
      lbBodyEl.appendChild(c);
    });
  }

  function renderLb() {
    if (!lbBodyEl) return;
    Object.keys(lbSegBtns).forEach(function (k) { lbSegBtns[k].classList.toggle("on", k === lb.type); });
    while (lbBodyEl.firstChild) lbBodyEl.removeChild(lbBodyEl.firstChild);
    var v = lb.view;
    if (lb.loading && !v) { lbBodyEl.appendChild(h("div", "fb-note", "Загружаю…")); return; }
    if (lb.err && !v) { lbBodyEl.appendChild(h("div", "fb-chip wait", "⚠ " + lb.err)); return; }
    if (!v) return;
    if (lb.err) lbBodyEl.appendChild(h("div", "fb-chip wait", "⚠ " + lb.err));

    // моё место
    var card = h("div", "fb-card");
    var me = v.me;
    var big = h("div", "fb-big", me && me.position ? "#" + fmtNum(me.position) : "—");
    card.appendChild(big);
    var kv = function (a, b) { var r = h("div", "fb-kv"); r.appendChild(h("span", null, a)); r.appendChild(h("b", null, b)); card.appendChild(r); };
    kv("Мои очки", me && me.score != null ? fmtNum(me.score) : "не в рейтинге");
    if (me && me.reward) kv("Моя награда", rewardText(me.reward));
    kv("Участников", v.total != null ? fmtNum(v.total) : "—");
    if (v.endsAt) { var left = Date.parse(v.endsAt) - now(); kv("До конца", left > 0 ? fmtDur(left) : "завершён"); }
    // отставание от ближайшего выше
    if (me && me.position > 1) {
      var above = v.items.filter(function (i) { return i.position === me.position - 1; })[0];
      if (above && me.score != null) kv("До места #" + above.position, "+" + fmtNum(Number(above.score) - Number(me.score)));
    }
    lbBodyEl.appendChild(card);
    renderForecast(v);
    renderGoalWatch(v);

    // награды
    if (v.rewards && v.rewards.length) {
      lbBodyEl.appendChild(h("div", "fb-sec", "Награды по местам"));
      var rc = h("div", "fb-card");
      v.rewards.slice().sort(function (a, b) { return a.from - b.from; }).forEach(function (rw) {
        var row = h("div", "fb-rw"); row.appendChild(h("b", null, rangeLabel(rw))); row.appendChild(h("span", null, rewardText(rw.reward)));
        rc.appendChild(row);
      });
      lbBodyEl.appendChild(rc);
    }

    // таблица
    lbBodyEl.appendChild(h("div", "fb-sec", "Рейтинг"));
    v.items.forEach(function (it) {
      var own = me && (it.userId === me.userId || it.position === me.position);
      var row = h("div", "fb-lbrow" + (it.position <= 3 ? " top" + it.position : "") + (own ? " me" : ""));
      row.appendChild(h("div", "p", String(it.position)));
      row.appendChild(h("div", "n", (it.displayName || "—") + (own ? "  (ты)" : "")));
      var sc = h("div", "s", fmtNum(it.score));
      if (it.reward) sc.appendChild(h("small", null, rewardShort(it.reward)));
      row.appendChild(sc);
      if (!own && it.userId) {
        var eye = h("div", "fb-eye" + (isWatched(v.type, it.userId) ? " on" : ""), "👁");
        eye.addEventListener("click", function (ev) { ev.stopPropagation(); toggleWatch(v.type, it); });
        row.appendChild(eye);
      }
      lbBodyEl.appendChild(row);
    });
    if (v.hasMore && lb.pages < 5) {
      lbBodyEl.appendChild(mkBtn("Показать ещё (+100)", function () { lb.pages++; lbLoad(true); }));
    }
    lbBodyEl.appendChild(h("div", "fb-note", "Обновлено " + new Date(lb.at).toTimeString().slice(0, 8) + " · автообновление каждые 20 с"));
  }

  function pageTop() {
    var p = h("div", "fb-page");
    lbSegBtns = {};
    var seg = h("div", "fb-seg");
    LB_TYPES.forEach(function (t) {
      var b = h("button", null, t[1]);
      b.addEventListener("click", function () { lb.type = t[0]; lb.pages = 1; lb.view = null; lbLoad(true); });
      lbSegBtns[t[0]] = b; seg.appendChild(b);
    });
    p.appendChild(seg);
    p.appendChild(mkBtn("↻ Обновить", function () { lbLoad(true); }));
    p.appendChild(mkToggle(cfg, "forecastOn", "Прогноз места", "Раз в минуту собирает топ, чтобы считать темп соперников", function (v) { renderLb(); }));
    lbBodyEl = h("div");
    p.appendChild(lbBodyEl);
    return p;
  }
  setInterval(function () { if (ui.tab === "top" && !ui.collapsed && document.visibilityState === "visible" && lb.view) lbLoad(true); }, 20000);

  // ---------- каталог рыб: авто-сбор монет (по API) ----------
  // Сервер отдаёт список неполученных наград за открытые виды (GET /v1/fishing/discoveries) и
  // принимает забор по одному виду (POST …/discoveries/{вид}/claim) — ровно то, что делает кнопка
  // «Получить награду» в карточке рыбы. Открывать каталог не нужно.
  var catInfo = "ещё не проверял", catBusy = false;
  async function doCatalog() {
    if (catBusy) return;
    catBusy = true;
    try {
      var r = await call("GET", "/v1/fishing/discoveries");
      extra.catalog = now() + 10 * 60000;
      if (!r.ok || !r.data || !r.data.rewards) { catInfo = "HTTP " + r.status; return; }
      var ids = Object.keys(r.data.rewards).filter(function (k) { return Number(String(r.data.rewards[k])) > 0; });
      if (!ids.length) { catInfo = "наград нет"; return; }
      var claimed = 0, total = 0;
      for (var i = 0; i < ids.length && i < 100; i++) {
        var c = await call("POST", "/v1/fishing/discoveries/" + encodeURIComponent(ids[i]) + "/claim", {});
        if (c.ok) { claimed++; stats.claims++; stats.catalogClaims++; total += Number(c.data && c.data.amount) || 0; }
        else { note("каталог рыб: " + ids[i] + " — HTTP " + c.status); if (c.status === 429 || c.status >= 500) break; }
        await sleep(350);
      }
      catInfo = claimed ? "забрано " + claimed + " (≈" + fmtNum(total) + " монет)" : "не удалось забрать (см. Лог)";
      if (claimed) { log("каталог рыб: забрано наград — " + claimed + ", монет ≈ " + total); notify("🪙 Каталог: " + claimed + " наград, ≈" + fmtNum(total) + " монет", "ok"); }
    } catch (e) { catInfo = "ошибка"; warn("каталог: " + e); }
    finally { catBusy = false; }
  }
  setInterval(function () { if (cfg.autoCatalog && now() >= extra.catalog && ensureToken()) doCatalog(); }, 60000);
  setTimeout(function () { if (cfg.autoCatalog && ensureToken()) doCatalog(); }, 6000);

  // ---------- окно «Поздравляем» (награда получена) ----------
  // Это диалог dialog.reward-reveal с единственной кнопкой в подвале: награда уже зачислена, окно
  // просто нужно закрыть. Бот нажимает эту кнопку через revealDelay секунд (успеть увидеть награду).
  var revealSeenAt = 0, revealClickAt = 0;
  function revealTick() {
    try {
      if (!cfg.autoReveal) return;
      var d = document.querySelector("dialog.reward-reveal");
      if (!d || !d.open) { revealSeenAt = 0; return; }
      var b = d.querySelector("footer button");
      if (!b || b.disabled) return;
      if (!revealSeenAt) revealSeenAt = now();
      if (now() - revealSeenAt >= cfg.revealDelay * 1000 && now() - revealClickAt > 800) {
        revealClickAt = now(); revealSeenAt = 0;
        b.click(); stats.reveals++;
        log("окно награды закрыто");
      }
    } catch (e) {}
  }
  setInterval(revealTick, 400);

  // ---------- каталог рыб: ручной проход по карточкам (запасной вариант) ----------
  // Нужен, только если автосбор по API не сработал: открывает карточки с атрибутом data-reward-ready,
  // нажимает #claim-discovery и закрывает карточку (#close-catalog-detail).
  var catUiBusy = false, catBtn = null;
  function catOpen() { var d = document.getElementById ? document.querySelector("#catalog") : null; return d && d.open ? d : null; }
  async function runCatalogUi() {
    if (catUiBusy) return;
    var sheet = catOpen();
    if (!sheet) { notify("Открой «Каталог рыб»", "info"); return; }
    catUiBusy = true;
    var claimed = 0;
    try {
      var tiles = Array.prototype.slice.call(sheet.querySelectorAll("#catalog-list .catalog-fish[data-reward-ready]"));
      for (var i = 0; i < tiles.length && i < 100; i++) {
        var btn = tiles[i].querySelector("button") || tiles[i];
        btn.click(); await sleep(500);
        var cb = document.querySelector("#claim-discovery");
        if (cb && !cb.hidden && !cb.disabled) {
          cb.click(); claimed++; stats.claims++; stats.catalogClaims++;
          for (var w = 0; w < 12 && cb.getAttribute("aria-busy") === "true"; w++) await sleep(300);
          await sleep(300);
        }
        var cl = document.querySelector("#close-catalog-detail");
        if (cl) cl.click(); else { var dd = document.querySelector("#catalog-detail"); if (dd && dd.close) dd.close(); }
        await sleep(450);
      }
      notify(claimed ? "🪙 Каталог: забрано " + claimed : "В каталоге наград нет", claimed ? "ok" : "info");
    } catch (e) { warn("каталог (ручной): " + e); }
    finally { catUiBusy = false; }
  }
  function catUi() {
    try {
      var open = !!catOpen();
      if (open && !catBtn && document.body) {
        catBtn = document.createElement("button");
        catBtn.textContent = "🪙 Собрать награды каталога";
        catBtn.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:2147483646;border:0;border-radius:14px;padding:11px 16px;font:700 13px system-ui,sans-serif;color:#fff;background:linear-gradient(135deg,#7c5cff,#35d0ff);box-shadow:0 8px 24px rgba(0,0,0,.5)";
        catBtn.addEventListener("click", function () { runCatalogUi(); });
        document.body.appendChild(catBtn);
      }
      if (catBtn && !open) { try { catBtn.remove(); } catch (e) {} catBtn = null; }
    } catch (e) {}
  }
  setInterval(catUi, 1500);

  // ---------- снеговик: Snowball Invasion ----------
  // Количество снежков берём из GET /v1/snowball (кошелёк: snowballs, nextRefillAt). Сам бросок бот делает
  // тапом по снеговику на экране игры — точно так же, как это делаешь ты: место и тип нажатия бот запоминает
  // по одному твоему тапу («Показать снеговика»). Сервер сам ограничивает бросок кулдауном и числом
  // снежков, бот эти ограничения не обходит: если бросок не прошёл, он замедляется, а после 4 неудач выключается.
  var snow = { data: null, at: 0, info: "выкл", fails: 0, lastTapAt: 0, coolMs: 1500, busy: false, learning: false, rec: null, learnDocs: null, lastPoll: 0 };
  var SNOW_EVTS = ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup", "click"];

  async function snowRefresh() {
    var r = await call("GET", "/v1/snowball");
    snow.lastPoll = now();
    if (r.ok && r.data) { snow.data = r.data; snow.at = now(); return r.data; }
    return null;
  }
  function snowAmmo(d) { var w = d && d.wallet; return w ? (Number(w.snowballs) || 0) : 0; }
  function snowActive(d) { var e = d && d.event; return !!(e && e.phase === "active" && now() < Date.parse(e.endsAt)); }

  // --- обучение: один тап по снеговику ---
  function selFor(el) { try { return selOf(el); } catch (e) { return ""; } }
  function onSnowLearn(ev) {
    if (!snow.learning) return;
    var t = ev.target;
    if (!t || !t.closest || t.closest("#faro-bot-panel")) return;
    var pt = (ev.changedTouches && ev.changedTouches[0]) || (ev.touches && ev.touches[0]) || ev;
    if (!snow.rec) {
      var r = t.getBoundingClientRect();
      if (!r.width || !r.height) return;
      snow.rec = { sel: selFor(t), fx: (pt.clientX - r.left) / r.width, fy: (pt.clientY - r.top) / r.height, types: [ev.type], t0: now() };
      setTimeout(finishSnowLearn, 700);
    } else if (now() - snow.rec.t0 < 700 && snow.rec.types.indexOf(ev.type) < 0) snow.rec.types.push(ev.type);
  }
  function finishSnowLearn() {
    var rec = snow.rec; snow.rec = null; snow.learning = false;
    SNOW_EVTS.forEach(function (n) { try { document.removeEventListener(n, onSnowLearn, true); } catch (e) {} });
    if (!rec || !rec.sel) { notify("Не удалось запомнить — попробуй ещё раз", "warn"); return; }
    cfg.snowTap = { sel: rec.sel, fx: rec.fx, fy: rec.fy, types: SNOW_EVTS.filter(function (n) { return rec.types.indexOf(n) >= 0; }) };
    saveCfg(); log("снеговик запомнен: " + rec.sel + " (" + cfg.snowTap.types.join(",") + ")");
    notify("⛄ Снеговик запомнен", "ok"); updateUI();
  }
  function startSnowLearn() {
    snow.learning = true; snow.rec = null;
    SNOW_EVTS.forEach(function (n) { document.addEventListener(n, onSnowLearn, true); });
    notify("⛄ Теперь один раз нажми на снеговика", "info");
    setTimeout(function () { if (snow.learning && !snow.rec) { snow.learning = false; SNOW_EVTS.forEach(function (n) { try { document.removeEventListener(n, onSnowLearn, true); } catch (e) {} }); notify("Время вышло", "warn"); } }, 60000);
  }

  // --- повтор тапа ---
  async function snowTapNow() {
    var rec = cfg.snowTap;
    if (!rec) return false;
    var el = null; try { el = document.querySelector(rec.sel); } catch (e) {}
    if (!el || !isShown(el)) return false;
    var r = el.getBoundingClientRect(), x = r.left + rec.fx * r.width, y = r.top + rec.fy * r.height;
    var types = rec.types && rec.types.length ? rec.types : ["click"];
    for (var i = 0; i < types.length; i++) {
      var tp = types[i], ev = null;
      try {
        if (tp.indexOf("pointer") === 0 && typeof PointerEvent === "function")
          ev = new PointerEvent(tp, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, buttons: tp === "pointerdown" ? 1 : 0 });
        else if (tp.indexOf("touch") === 0 && typeof Touch === "function" && typeof TouchEvent === "function") {
          var tc = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
          ev = new TouchEvent(tp, { bubbles: true, cancelable: true, touches: tp === "touchend" ? [] : [tc], targetTouches: tp === "touchend" ? [] : [tc], changedTouches: [tc] });
        } else if (typeof MouseEvent === "function")
          ev = new MouseEvent(tp, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: tp === "mousedown" ? 1 : 0 });
        if (ev) el.dispatchEvent(ev);
      } catch (e) {}
      await sleep(35);
    }
    return true;
  }

  async function snowTick() {
    if (!cfg.autoSnow) { snow.info = "выкл"; return; }
    if (document.hidden) { snow.info = "жду экран"; return; }
    if (snow.busy || snow.learning) return;
    if (!cfg.snowTap) { snow.info = "покажи снеговика (кнопка ниже)"; return; }
    var d = snow.data, ammo = snowAmmo(d), active = snowActive(d);
    var w = d && d.wallet, refillAt = w && w.nextRefillAt ? Date.parse(w.nextRefillAt) : null;
    // когда обновлять данные
    var due = !d || (!active ? now() - snow.lastPoll > 30000
      : (ammo > 0 ? now() - snow.lastPoll > 3000
        : (refillAt && now() >= refillAt - 200 ? now() - snow.lastPoll > 1500 : now() - snow.lastPoll > 20000)));
    if (due) { snow.busy = true; try { await snowRefresh(); } finally { snow.busy = false; } d = snow.data; ammo = snowAmmo(d); active = snowActive(d); w = d && d.wallet; refillAt = w && w.nextRefillAt ? Date.parse(w.nextRefillAt) : null; }
    if (!d) { snow.info = "нет данных о снежках"; return; }
    if (!active) { snow.info = "событие сейчас не идёт"; return; }
    if (ammo < Math.max(1, cfg.snowMin)) { snow.info = refillAt ? "жду снежок: " + fmtDur(refillAt - now()) : "снежков нет"; return; }
    if (now() - snow.lastTapAt < snow.coolMs) { snow.info = "кулдаун…"; return; }
    snow.busy = true; snow.lastTapAt = now();
    try {
      var ok = await snowTapNow();
      if (!ok) { snow.info = "открой экран снеговика (Snowball Invasion)"; snow.lastTapAt = 0; return; }
      snow.info = "бросок…";
      var before = ammo;
      await sleep(900);
      var d2 = await snowRefresh(), after = snowAmmo(d2);
      if (after < before) { stats.snowThrows += before - after; stats.claims += 0; snow.fails = 0; snow.coolMs = Math.max(800, snow.coolMs - 100); snow.info = "бросил · осталось " + after; log("снеговик: бросок (снежков " + before + " → " + after + ")"); }
      else {
        snow.fails++; snow.coolMs = Math.min(8000, snow.coolMs + 700);
        snow.info = "бросок не засчитан (" + snow.fails + "/4)";
        if (snow.fails >= 4) { cfg.autoSnow = false; saveCfg(); notify("⛄ Бросок не проходит — авто-бросок выключен", "warn"); warn("снеговик: 4 неудачи подряд, выключил (перепроверь, что открыт экран игры и снеговик показан верно)"); snow.fails = 0; }
      }
    } catch (e) { snow.info = "ошибка"; warn("снеговик: " + e); }
    finally { snow.busy = false; }
  }
  setInterval(function () { try { snowTick(); } catch (e) {} }, 1000);

  // ---------- конец раунда: кнопка «Продолжить» ----------
  // После раунда приложение показывает экран итогов с лидерами и кнопкой «Продолжить» (она только закрывает
  // экран). Бот находит кнопку по тексту внутри экрана «Раунд завершён / Лидеры» (или по запомненному
  // селектору) и нажимает её через contDelay секунд. Окно награды (reward-reveal) не трогает.
  var contSeenAt = 0, contClickAt = 0, contTries = 0, contInfo = "ждём конец раунда";
  var CONT_BTN = /^(продолжить|continue)$/i;
  var CONT_CTX = /раунд завершён|раунд завершен|round finished|round results|итоги раунда|результаты раунда|лидеры|leaders|leaderboard/i;
  function findContinue() {
    if (cfg.contSel) {
      var lb = null; try { lb = document.querySelector(cfg.contSel); } catch (e) {}
      if (lb && isShown(lb) && !lb.disabled) return { el: lb, how: "запомненная кнопка" };
    }
    var bs; try { bs = document.querySelectorAll("button,[role=button]"); } catch (e) { return null; }
    for (var i = 0; i < bs.length && i < 160; i++) {
      var b = bs[i];
      if (!CONT_BTN.test((b.textContent || "").trim())) continue;
      if (!isShown(b) || b.disabled) continue;
      if (b.closest("#faro-bot-panel,#faro-bot-toasts,dialog.reward-reveal")) continue;
      var root = b;
      for (var k = 0; k < 10 && root.parentElement; k++) {
        root = root.parentElement;
        if (CONT_CTX.test(root.innerText || root.textContent || "")) return { el: b, how: "по тексту экрана итогов" };
      }
    }
    return null;
  }
  function contTick() {
    try {
      if (!cfg.autoContinue) { contInfo = "выкл"; return; }
      if (cfg.contBotOnly && !cfg.enabled) { contInfo = "бот остановлен"; return; }
      if (document.hidden) return;
      var f = findContinue();
      if (!f) { contSeenAt = 0; contTries = 0; contInfo = "ждём конец раунда"; return; }
      if (!contSeenAt) { contSeenAt = now(); contTries = 0; }
      var wait = cfg.contDelay * 1000 - (now() - contSeenAt);
      if (wait > 0) { contInfo = "нажму через " + Math.ceil(wait / 1000) + " с"; return; }
      if (now() - contClickAt < 1500 || contTries >= 4) return;
      contClickAt = now(); contTries++;
      f.el.click(); stats.continues++; contInfo = "нажато";
      log("конец раунда: нажата «Продолжить» (" + f.how + ")");
    } catch (e) {}
  }
  setInterval(contTick, 500);
  function startContLearn() {
    function once(ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest("button,[role=button],a") : null;
      if (!t || t.closest("#faro-bot-panel")) return;
      document.removeEventListener("click", once, true); document.removeEventListener("touchend", once, true);
      cfg.contSel = selOf(t); saveCfg(); notify("Кнопка запомнена: " + cfg.contSel, "ok"); updateUI();
    }
    document.addEventListener("click", once, true); document.addEventListener("touchend", once, true);
    notify("Нажми кнопку «Продолжить» один раз", "info");
  }
  function contDiag() {
    var n = 0;
    try {
      var bs = document.querySelectorAll("button,[role=button]");
      for (var i = 0; i < bs.length && i < 160; i++) {
        var tx = (bs[i].textContent || "").trim();
        if (!CONT_BTN.test(tx)) continue;
        n++;
        var ctx = false, root = bs[i];
        for (var k = 0; k < 10 && root.parentElement; k++) { root = root.parentElement; if (CONT_CTX.test(root.innerText || root.textContent || "")) { ctx = true; break; } }
        log("«" + tx + "» " + selOf(bs[i]) + " — " + (isShown(bs[i]) ? "видна" : "скрыта") + ", экран итогов: " + (ctx ? "да" : "нет"));
      }
    } catch (e) {}
    log("— диагностика «Продолжить»: найдено кнопок " + n + (cfg.contSel ? ", запомнена: " + cfg.contSel : "") + " —");
  }

  // ---------- оптимизация самого приложения (не бота) ----------
  // Всё это меняет только внешний вид и фоновую нагрузку страницы приложения; игровая механика не трогается.
  // Анимации не отключаются совсем (длительность 1 мс), чтобы приложение, ждущее окончания анимации, не зависло.
  var optWant = false, optStyleEl = null, optLastCss = "", optFpsActive = false, optImgTimer = null;
  var ANALYTICS_RE = /(^|\.)(cloudflareinsights\.com|googletagmanager\.com|google-analytics\.com|analytics\.google\.com|convers\.link)$/i;
  function analyticsHost(u) {
    try {
      if (!u) return false;
      var x = new URL(String(u), location.href);
      if (/^phog-[\w-]+\.tg-app-data\.buzz$/i.test(x.hostname)) return true;
      return ANALYTICS_RE.test(x.hostname);
    } catch (e) { return false; }
  }
  function blockedNet(u) { return (cfg.blockAds && adHostBlocked(u)) || (optWant && cfg.optAnalytics && analyticsHost(u)); }
  function optCss() {
    var ex = ":not(#faro-bot-panel):not(#faro-bot-panel *):not(#faro-bot-toasts):not(#faro-bot-toasts *)", r = [];
    if (cfg.optAnim) r.push("*" + ex + ",*" + ex + "::before,*" + ex + "::after{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:1ms!important;transition-delay:0s!important;scroll-behavior:auto!important}");
    if (cfg.optBlur) r.push("*" + ex + "{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}");
    if (cfg.optShadows) r.push("*" + ex + "{box-shadow:none!important;text-shadow:none!important}");
    return r.join("\n");
  }
  function optImgPass() {
    try { var l = document.querySelectorAll("img:not([decoding])"); for (var i = 0; i < l.length && i < 200; i++) l[i].setAttribute("decoding", "async"); } catch (e) {}
  }
  function applyOpt() {
    try {
      var route = /^\/fishing(\/|$)/.test(location.pathname || "");
      optWant = !!cfg.optEnabled && (!cfg.optOnlyFishing || route);
      var css = optWant ? optCss() : "";
      if (css !== optLastCss) {
        optLastCss = css;
        if (!css) { if (optStyleEl) { try { optStyleEl.remove(); } catch (e) {} optStyleEl = null; } }
        else {
          if (!optStyleEl) { optStyleEl = document.createElement("style"); optStyleEl.id = "faro-opt-css"; (document.head || document.documentElement).appendChild(optStyleEl); }
          optStyleEl.textContent = css;
        }
      }
      optFpsActive = optWant && !!cfg.optFps && cfg.fpsCap < 60;
      if (optWant && cfg.optImg) { if (!optImgTimer) optImgTimer = setInterval(optImgPass, 3000); }
      else if (optImgTimer) { clearInterval(optImgTimer); optImgTimer = null; }
    } catch (e) {}
  }
  // ограничение частоты кадров (только когда включено): кадры, пришедшие слишком рано, переносятся на следующий
  (function () {
    try {
      var _raf = window.requestAnimationFrame.bind(window), _caf = window.cancelAnimationFrame.bind(window);
      var map = {}, nid = 1000000000, frameTs = -1;
      window.requestAnimationFrame = function (cb) {
        if (!optFpsActive) return _raf(cb);
        var id = ++nid;
        var tick = function (ts) {
          var gap = 1000 / Math.max(10, cfg.fpsCap);
          if (!optFpsActive || ts === frameTs || ts - frameTs >= gap - 3) { frameTs = ts; delete map[id]; cb(ts); }
          else map[id] = _raf(tick);
        };
        map[id] = _raf(tick);
        return id;
      };
      window.cancelAnimationFrame = function (id) {
        if (id >= 1000000000) { if (map[id] != null) _caf(map[id]); delete map[id]; } else _caf(id);
      };
    } catch (e) {}
  })();
  setInterval(applyOpt, 1500);
  applyOpt();

  // ---------- макросы ----------
  // Макрос — список шагов по очереди: следующий начинается, только когда предыдущий закончился.
  var NAV_PRESETS = [["/rewards?focus=tasks", "Задания"], ["/harvest", "Harvest"], ["/", "Главная"], ["/games", "Игры"], ["/wheel", "Колесо"], ["/fishing", "Рыбалка"], ["/farm-map", "Карта фарма"], ["/leaderboard", "Лидеры"], ["/profile", "Профиль"]];
  var AD_TARGETS = [["50", "на 50 реклам"], ["10", "на 10 реклам"], ["5", "на 5 реклам"], ["3", "на 3 рекламы"], ["1", "на 1 рекламу"], ["0", "самое большое из незавершённых"], ["-1", "любое (первое)"]];
  var YESNO = [["yes", "да"], ["no", "нет"]];
  var P_TIME = function (max) { return { k: "timeoutMin", type: "number", label: "Лимит времени, мин", min: 1, max: max || 600 }; };
  var STEP_DEFS = {
    nav: { label: "Перейти в раздел", icon: "🧭", def: { route: "/harvest" }, params: [{ k: "route", type: "select", label: "Раздел", opts: NAV_PRESETS }] },
    openTask: { label: "Открыть задание с рекламой", icon: "📂", def: { target: "50", title: "" }, params: [{ k: "target", type: "select", label: "Какое задание", opts: AD_TARGETS }, { k: "title", type: "text", label: "Название содержит (необязательно)" }] },
    questAds: { label: "Досмотреть рекламу в задании", icon: "📺", def: { timeoutMin: 120, claim: "yes" }, params: [P_TIME(), { k: "claim", type: "select", label: "Забрать награду после", opts: YESNO }] },
    ticketAds: { label: "Реклама за билеты", icon: "🎟", def: { timeoutMin: 90, stopAt: 0 }, params: [P_TIME(), { k: "stopAt", type: "number", label: "Остановиться, когда билетов ≥ (0 = до лимита)", min: 0, max: 200 }] },
    harvest: { label: "Играть в Harvest до конца билетов", icon: "🌾", def: { timeoutMin: 240, keep: 0 }, params: [P_TIME(1440), { k: "keep", type: "number", label: "Оставить билетов в запасе", min: 0, max: 50 }] },
    claim: { label: "Забрать все награды", icon: "🎁", def: {}, params: [] },
    speed: { label: "Скорость Harvest", icon: "⚙", def: { mode: "fast" }, params: [{ k: "mode", type: "select", label: "Скорость", opts: [["safe", "Медленно"], ["normal", "Норм"], ["fast", "Быстро"]] }] },
    wait: { label: "Пауза", icon: "⏳", def: { sec: 10 }, params: [{ k: "sec", type: "number", label: "Секунд", min: 1, max: 3600 }] },
    waitReset: { label: "Ждать сброса билетов (00:00 UTC)", icon: "🕛", def: {}, params: [] },
    say: { label: "Уведомление", icon: "🔔", def: { text: "Этап готов" }, params: [{ k: "text", type: "text", label: "Текст" }] }
  };
  function S_(t, p) { return { t: t, p: p || JSON.parse(JSON.stringify(STEP_DEFS[t].def)) }; }
  var MAC_TEMPLATES = [
    { name: "50 реклам → билеты → Harvest", steps: [S_("openTask"), S_("questAds"), S_("nav"), S_("ticketAds"), S_("harvest")] },
    { name: "Только 50 реклам", steps: [S_("openTask"), S_("questAds")] },
    { name: "Билеты за рекламу → Harvest", steps: [S_("nav"), S_("ticketAds"), S_("harvest")] },
    { name: "Награды → Harvest", steps: [S_("claim"), S_("nav"), S_("harvest")] },
    { name: "Ежедневный круг", repeat: 0, steps: [S_("claim"), S_("openTask"), S_("questAds"), S_("nav"), S_("ticketAds"), S_("harvest"), S_("waitReset")] }
  ];
  function macId() { return "m" + now().toString(36) + Math.floor(Math.random() * 46656).toString(36); }
  function cloneMacro(t) { return JSON.parse(JSON.stringify(t)); }
  // приводим сохранённые макросы (в том числе из прошлой версии) к правильному виду
  function normMacro(m) {
    if (!m || typeof m !== "object") return null;
    var out = { id: m.id || macId(), name: String(m.name || "Макрос"), repeat: m.repeat === 0 ? 0 : Math.max(1, Number(m.repeat) || 1), onFail: m.onFail === "stop" ? "stop" : "next", fav: !!m.fav, at: m.at || "", lastDay: m.lastDay || "", last: m.last || null, steps: [] };
    (Array.isArray(m.steps) ? m.steps : []).forEach(function (st) {
      var d = st && STEP_DEFS[st.t]; if (!d) return;
      var p = Object.assign({}, d.def, st.p || {});
      if (st.t === "openTask") p.target = String(st.p && st.p.target != null ? st.p.target : "50");
      out.steps.push({ t: st.t, p: p, off: !!st.off, retries: Math.min(3, Math.max(0, Number(st.retries) || 0)) });
    });
    return out;
  }
  var macros = [];
  try { macros = (JSON.parse(localStorage.getItem("faroBot:macros") || "null") || []).map(normMacro).filter(Boolean); } catch (e) { macros = []; }
  if (!macros.length) macros = MAC_TEMPLATES.slice(0, 4).map(function (t, i) { var m = normMacro(cloneMacro(t)); m.fav = i === 0; return m; });
  function saveMacros() { try { localStorage.setItem("faroBot:macros", JSON.stringify(macros)); } catch (e) {} }

  var mac = { running: null, name: "", stepIdx: -1, total: 0, steps: [], states: [], abort: false, status: "", startedAt: 0, stepStartedAt: 0, loop: 0, log: [], ownsBot: false, prev: null, edit: null, taskId: null, taskP: null };
  function macLog(msg) { mac.log.unshift(new Date().toTimeString().slice(0, 8) + " " + msg); if (mac.log.length > 60) mac.log.pop(); log("макрос: " + msg); }
  async function macSleep(ms) { var t0 = now(); while (!mac.abort && now() - t0 < ms) await sleep(Math.max(20, Math.min(400, ms - (now() - t0)))); }
  // ожидание условия; время, пока приложение свёрнуто, в лимит не считается
  async function macUntil(cond, timeoutMs, tickMs) {
    var spent = 0, prev = now();
    while (!mac.abort) {
      var ok = false; try { ok = cond(); } catch (e) {}
      if (ok) return { ok: true };
      var t = now(); if (!document.hidden) spent += t - prev; prev = t;
      if (spent > timeoutMs) return { ok: false, timeout: true };
      await sleep(tickMs || 500);
    }
    return { ok: false, aborted: true };
  }
  function q1(sel) { try { return document.querySelector(sel); } catch (e) { return null; } }
  function qa(sel) { try { return Array.prototype.slice.call(document.querySelectorAll(sel)); } catch (e) { return []; } }

  // закрыть всё, что мешает переходу: окно награды, экран итогов раунда, окно задания
  async function macCloseScreens() {
    var rv = q1("dialog.reward-reveal");
    if (rv && rv.open) { var rb = rv.querySelector("footer button"); if (rb) { rb.click(); await macSleep(500); } }
    var cont = null; try { cont = findContinue(); } catch (e) {}
    if (cont) { cont.el.click(); await macSleep(700); }
    var ds = qa("dialog");
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i]; if (!d.open) continue;
      try { d.dispatchEvent(new Event("cancel", { cancelable: true })); } catch (e) {}
      await macSleep(450);
      if (d.open) { var x = d.querySelector('button[aria-label*="Close" i], button[aria-label*="Закрыть" i]'); if (x) { x.click(); await macSleep(450); } }
    }
  }

  // --- переход между разделами ---
  function atRoute(route) {
    try { var u = new URL(route, location.origin); return location.pathname === u.pathname && (!u.search || (location.search || "").indexOf(u.search) >= 0); } catch (e) { return false; }
  }
  async function macNav(route) {
    await macCloseScreens();
    if (atRoute(route)) return { ok: true, msg: "уже там" };
    var u = new URL(route, location.origin);
    var a = q1('a[href="' + route + '"]') || q1('a[href="' + u.pathname + '"]');
    if (a) { try { a.click(); } catch (e) {} }
    var r = a ? await macUntil(function () { return atRoute(route); }, 2500) : { ok: false };
    if (!r.ok && !mac.abort) {
      try { history.pushState(null, "", route); window.dispatchEvent(new PopStateEvent("popstate", { state: null })); } catch (e) {}
      r = await macUntil(function () { return atRoute(route); }, 3000);
    }
    if (r.ok) { await macSleep(900); return { ok: true }; }
    return { ok: false, msg: "не удалось перейти в " + route };
  }

  // --- задания ---
  function taskInfo(it) {
    var pr = it.progress || {};
    return { id: it.id, kind: pr.kind || it.kind, target: Number(pr.target != null ? pr.target : it.target) || 0, completed: Number(pr.completed != null ? pr.completed : it.completed) || 0, claimed: pr.status === "CLAIMED", enabled: it.enabled !== false, title: String(pr.title || it.title || it.name || "") };
  }
  async function loadTasks() {
    var r = await call("GET", "/v1/tasks");
    return r.ok && r.data ? (r.data.items || []).map(taskInfo) : null;
  }
  function pickAdTask(list, p) {
    var all = list.filter(function (t) { return t.kind === "WATCH_AD" && t.enabled; });
    var title = String(p.title || "").toLowerCase();
    if (title) all = all.filter(function (t) { return t.title.toLowerCase().indexOf(title) >= 0; });
    var want = Number(p.target != null ? p.target : 50);
    var sized = want > 0 ? all.filter(function (t) { return t.target === want; }) : all;
    var open = sized.filter(function (t) { return !t.claimed; });
    if (want === 0) open.sort(function (a, b) { return b.target - a.target; });
    return { task: open[0] || null, all: all, sized: sized };
  }
  // найти строку задания на странице заданий (с учётом свёрнутых групп и постраничности)
  async function findTaskRow(id) {
    var sel = '[id="reward-task-' + id + '"]';
    await macUntil(function () { return !!q1(sel) || !!q1('[id^="reward-task-"]'); }, 10000);
    qa("details").forEach(function (d) { d.open = true; });
    var row = q1(sel);
    if (row) return row;
    var groups = qa(".page-controls");
    for (var g = 0; g < groups.length && !mac.abort; g++) {
      for (var pg = 0; pg < 20; pg++) {
        var ctl = qa(".page-controls")[g]; if (!ctl) break;
        var bs = ctl.querySelectorAll("button"), next = bs.length ? bs[bs.length - 1] : null;
        if (!next || next.disabled) break;
        next.click(); await macSleep(600);
        row = q1(sel); if (row) return row;
      }
    }
    return q1(sel);
  }
  async function macOpenTask(p) {
    mac.taskId = null; mac.taskP = p;
    var list = await loadTasks();
    if (!list) return { ok: false, msg: "не получил список заданий" };
    var pick = pickAdTask(list, p);
    if (!pick.task) {
      var want = Number(p.target);
      if (want > 0 && pick.sized.length) return { ok: true, skip: true, msg: "задание на " + want + " уже выполнено и забрано" };
      var have = pick.all.filter(function (t) { return !t.claimed; }).map(function (t) { return t.target; });
      return { ok: true, skip: true, msg: (want > 0 ? "задания на " + want + " реклам нет" : "заданий с рекламой нет") + (have.length ? " (есть на: " + have.join(", ") + ")" : "") };
    }
    var nav = await macNav("/rewards?focus=tasks");
    if (!nav.ok) return nav;
    var row = await findTaskRow(pick.task.id);
    if (!row) return { ok: false, msg: "не нашёл задание «" + (pick.task.title || pick.task.target) + "» в списке" };
    row.click();
    var w = await macUntil(function () { return !!q1(".watch-ad-task") || !!q1(".task-details .claim-button"); }, 8000);
    if (!w.ok) return { ok: false, msg: "окно задания не открылось" };
    mac.taskId = pick.task.id;
    return { ok: true, msg: "открыто задание на " + pick.task.target + " реклам (" + pick.task.completed + "/" + pick.task.target + ")" };
  }
  async function taskDone(id) {
    var list = await loadTasks(); if (!list) return null;
    var t = list.filter(function (x) { return x.id === id; })[0];
    return t ? { done: t.claimed || (t.target > 0 && t.completed >= t.target), claimed: t.claimed, completed: t.completed, target: t.target } : null;
  }
  async function claimOpenTask() {
    var w = await macUntil(function () { return !!q1(".task-details .claim-button"); }, 6000);
    if (!w.ok) return false;
    var b = q1(".task-details .claim-button");
    if (b.disabled) await macUntil(function () { return !b.disabled; }, 5000);
    b.click();
    await macUntil(function () { return !q1(".task-details .claim-button"); }, 8000);
    await macSleep(800);
    return true;
  }

  async function macQuestAds(p) {
    var claim = p.claim !== "no", last = null, reopened = 0;
    if (!q1(".watch-ad-task") && !q1(".task-details .claim-button")) return { ok: true, skip: true, msg: "задание не открыто (нечего досматривать)" };
    var limitMs = (p.timeoutMin || 120) * 60000, t0 = now();
    while (!mac.abort) {
      if (q1(".task-details .claim-button")) break;
      adsClickedAt = 0; adsNoProgress = 0; adsLastClick = 0;
      cfg.autoAds = true;
      var r = await macUntil(function () {
        var pr = adsProgress(); if (pr) last = pr;
        return !cfg.autoAds || !q1(".watch-ad-task") || !!q1(".task-details .claim-button");
      }, Math.max(1000, limitMs - (now() - t0)), 800);
      cfg.autoAds = false;
      if (r.aborted) return r;
      if (r.timeout) return { ok: false, msg: "время вышло: " + (last ? last.done + "/" + last.total : adsInfo) };
      if (q1(".task-details .claim-button") || (last && last.done >= last.total) || /^готово/.test(adsInfo)) break;
      // проверяем на сервере: возможно, задание уже выполнено
      var st = mac.taskId ? await taskDone(mac.taskId) : null;
      if (st && st.done) { last = { done: st.completed, total: st.target }; break; }
      if (/не засчитывается/.test(adsInfo)) return { ok: false, msg: "реклама не засчитывается: " + (last ? last.done + "/" + last.total : "") };
      if (!q1(".watch-ad-task") && mac.taskP && reopened < 3) {   // окно закрылось — открываем снова
        reopened++; macLog("окно задания закрылось — открываю снова (" + reopened + "/3)");
        var o = await macOpenTask(mac.taskP);
        if (!o.ok || o.skip) return o;
        continue;
      }
      return { ok: false, msg: "реклама остановилась: " + adsInfo };
    }
    if (mac.abort) return { ok: false, aborted: true };
    var prog = last ? last.done + "/" + last.total : "";
    if (claim) { var c = await claimOpenTask(); return { ok: true, msg: "досмотрено " + prog + (c ? ", награда забрана" : ", кнопки награды нет") }; }
    return { ok: true, msg: "досмотрено " + prog };
  }

  async function macTicketAds(p) {
    var nav = await macNav("/harvest"); if (!nav.ok) return nav;
    var has = function () { return !!(tAdButton() || tAdStatus()); };
    var present = await macUntil(has, 6000);
    if (!present.ok) { await macCloseScreens(); await macNav("/"); await macNav("/harvest"); present = await macUntil(has, 10000); }
    if (!present.ok) return { ok: false, msg: "не вижу кнопку рекламы за билеты в Harvest" };
    if (!tAdButton() && tAdStatus()) return { ok: true, skip: true, msg: (tAdStatus().textContent || "лимит рекламы").trim() };
    var v0 = stats.adViews, stopAt = Number(p.stopAt) || 0;
    tAdClickAt = 0; tAdFails = 0; tAdLastClick = 0; tAdSawBusy = false;
    cfg.autoTicketAds = true;
    var r = await macUntil(function () {
      if (!cfg.autoTicketAds) return true;
      if (stopAt > 0) { var t = ticketNow(lastTickets); if (t && t.total >= stopAt) return true; }
      return false;
    }, (p.timeoutMin || 90) * 60000, 800);
    cfg.autoTicketAds = false;
    var views = stats.adViews - v0;
    if (r.aborted) return r;
    if (r.timeout) return { ok: false, msg: "время вышло, просмотров: " + views };
    if (/не запускается/.test(tAdInfo) && !views) return { ok: false, msg: tAdInfo };
    return { ok: true, msg: "просмотров: " + views + " · " + tAdInfo };
  }

  // --- Harvest до конца билетов ---
  function ticketsDepleted() {
    if (joinBlockedUntil - now() > 60000) return true;          // сервер отказал во входе: билетов нет
    var t = ticketNow(lastTickets); if (!t) return false;
    var inRound = !!(lastHarvest && lastHarvest.entry && lastHarvest.round && String(lastHarvest.round.status || "").toUpperCase() === "OPEN");
    return !inRound && (t.total <= 0 || !!ticketGate(t));
  }
  async function macHarvest(p) {
    var nav = await macNav("/harvest"); if (!nav.ok) return nav;
    var keep = Number(p.keep) || 0;
    if (keep > 0) { cfg.reserveTickets = keep; cfg.smartTickets = true; }
    // берём свежие данные, а не то, что осталось в памяти
    lastHarvest = null; lastTickets = null; joinBlockedUntil = 0; gateActive = false; waitReason = "";
    if (!cfg.enabled) { api.start(); mac.ownsBot = true; }
    var m0 = stats.moves, p0 = stats.points, t0 = now(), stoppedByUser = false, depletedSince = 0;
    var r = await macUntil(function () {
      if (!cfg.enabled) { stoppedByUser = true; return true; }
      if (now() - t0 < 4000 || !ticketsDepleted()) { depletedSince = 0; return false; }
      if (!depletedSince) depletedSince = now();
      return now() - depletedSince >= 2500;
    }, (p.timeoutMin || 240) * 60000, 700);
    if (mac.ownsBot) { api.stop(); mac.ownsBot = false; }
    var info = "ходов " + (stats.moves - m0) + ", очков " + fmtNum(stats.points - p0);
    if (stoppedByUser) return { ok: false, msg: "бот остановлен вручную · " + info };
    if (r.aborted) return r;
    if (r.timeout) return { ok: false, msg: "время вышло · " + info };
    return { ok: true, msg: "билеты кончились · " + info };
  }

  async function macClaim() {
    var fns = [doDaily, doFarm, doTasks, doWheel, doTimed, doCatalog], bad = 0, c0 = stats.claims;
    for (var i = 0; i < fns.length && !mac.abort; i++) { try { await fns[i](); } catch (e) { bad++; } await macSleep(300); }
    return { ok: true, msg: "забрано наград: " + (stats.claims - c0) + (bad ? " (ошибок: " + bad + ")" : "") };
  }

  async function macRunStep(step) {
    var p = step.p || {};
    switch (step.t) {
      case "nav": return macNav(p.route);
      case "openTask": return macOpenTask(p);
      case "questAds": return macQuestAds(p);
      case "ticketAds": return macTicketAds(p);
      case "harvest": return macHarvest(p);
      case "claim": return macClaim();
      case "speed": api.speed(p.mode || "fast"); return { ok: true, msg: SPEED_LABELS[p.mode] || p.mode };
      case "wait": await macSleep((Number(p.sec) || 5) * 1000); return { ok: true };
      case "waitReset": await macSleep(msToReset() + 5000); return { ok: true };
      case "say": notify("🧩 " + (p.text || ""), "info"); try { navigator.vibrate && navigator.vibrate(200); } catch (e) {} return { ok: true, msg: p.text };
      default: return { ok: false, msg: "неизвестный шаг" };
    }
  }

  // настройки, которые макрос временно меняет, возвращаются как были
  function macRestore() {
    if (mac.ownsBot) { try { api.stop(); } catch (e) {} mac.ownsBot = false; }
    if (mac.prev) { Object.assign(cfg, mac.prev); mac.prev = null; saveCfg(); }
  }
  async function runMacro(src) {
    if (mac.running) { notify("Макрос уже идёт — сначала останови", "warn"); return; }
    var m = src && normMacro(cloneMacro(src));   // копия: редактирование во время работы не ломает выполнение
    var steps = m ? m.steps.filter(function (s) { return !s.off; }) : [];
    if (!steps.length) { notify("В макросе нет включённых шагов", "warn"); return; }
    if (!ensureToken()) { notify("Нет токена — открой приложение заново", "err"); return; }
    mac.running = m.id; mac.name = m.name; mac.abort = false; mac.steps = steps; mac.total = steps.length; mac.startedAt = now(); mac.loop = 0; mac.taskId = null; mac.taskP = null;
    mac.prev = { autoAds: cfg.autoAds, autoTicketAds: cfg.autoTicketAds, reserveTickets: cfg.reserveTickets, smartTickets: cfg.smartTickets };
    cfg.autoAds = false; cfg.autoTicketAds = false;
    stats.macroRuns++;
    macLog("▶ старт «" + m.name + "»"); notify("🧩 «" + m.name + "» запущен", "ok"); lockScreen(); renderMac();
    var okCount = 0, failCount = 0, skipCount = 0;
    try {
      var reps = m.repeat === 0 ? Infinity : m.repeat;
      for (var rep = 0; rep < reps && !mac.abort; rep++) {
        mac.loop = rep + 1; mac.states = steps.map(function () { return "wait"; });
        for (var i = 0; i < steps.length && !mac.abort; i++) {
          var st = steps[i], def = STEP_DEFS[st.t];
          mac.stepIdx = i; mac.stepStartedAt = now(); mac.status = def.label; mac.states[i] = "run"; renderMac();
          macLog("шаг " + (i + 1) + "/" + steps.length + ": " + def.icon + " " + def.label);
          var res = null;
          for (var attempt = 0; attempt <= st.retries && !mac.abort; attempt++) {
            if (attempt) { macLog("  повтор " + attempt + "/" + st.retries); await macSleep(3000); }
            try { res = await macRunStep(st); } catch (e) { res = { ok: false, msg: "сбой: " + e }; }
            if (res && res.ok) break;
          }
          if (mac.abort) { mac.states[i] = "fail"; break; }
          if (res.ok) { mac.states[i] = res.skip ? "skip" : "ok"; if (res.skip) skipCount++; else okCount++; }
          else { mac.states[i] = "fail"; failCount++; }
          macLog("  → " + (res.ok ? (res.skip ? "пропущен: " : "готово: ") : "ошибка: ") + (res.msg || ""));
          if (!res.ok && m.onFail === "stop") { notify("🧩 Остановлен на шаге " + (i + 1) + ": " + (res.msg || "ошибка"), "warn"); mac.abort = true; }
        }
        if (!mac.abort && rep + 1 < reps) await macSleep(3000);
      }
    } finally {
      var summary = (mac.abort ? "остановлен" : "завершён") + " · ✓" + okCount + (skipCount ? " –" + skipCount : "") + (failCount ? " ✕" + failCount : "") + " · " + fmtDur(now() - mac.startedAt);
      macLog("■ " + summary);
      if (!mac.abort) { notify("🧩 «" + m.name + "»: " + summary, failCount ? "warn" : "ok"); try { navigator.vibrate && navigator.vibrate([150, 80, 150]); } catch (e) {} }
      var orig = macros.filter(function (x) { return x.id === m.id; })[0];
      if (orig) { orig.last = { at: now(), text: summary, fail: failCount }; saveMacros(); }
      macRestore();
      mac.running = null; mac.stepIdx = -1; mac.status = ""; mac.abort = false;
      renderMac(); updateUI();
    }
  }
  function stopMacro() { if (!mac.running) return; mac.abort = true; macLog("остановка…"); notify("Останавливаю макрос…", "info"); }
  function macLiveInfo() {
    if (!mac.running) return "";
    var st = mac.steps[mac.stepIdx]; if (!st) return "";
    if (st.t === "questAds") return adsInfo;
    if (st.t === "ticketAds") return tAdInfo + " · просмотров " + stats.adViews;
    if (st.t === "harvest") return (waitReason && gateActive ? waitReason : (busy ? "играю" : "работаю")) + " · очков " + fmtNum(stats.points);
    if (st.t === "waitReset") return "до сброса " + fmtDur(msToReset());
    return "";
  }
  // запуск по расписанию (пока приложение открыто): в течение 30 минут после заданного времени, раз в день
  setInterval(function () {
    try {
      if (mac.running || document.hidden || !ensureToken()) return;
      var d = new Date(), mins = d.getHours() * 60 + d.getMinutes(), day = d.toDateString();
      for (var i = 0; i < macros.length; i++) {
        var m = macros[i], x = /^(\d{1,2}):(\d{2})$/.exec(m.at || "");
        if (!x || m.lastDay === day) continue;
        var diff = mins - (+x[1] * 60 + +x[2]);
        if (diff >= 0 && diff < 30) { m.lastDay = day; saveMacros(); runMacro(m); break; }
      }
    } catch (e) {}
  }, 30000);

  // ---------- HUD: плашка на экране ----------
  var HUD_ITEMS = [["tickets", "🎟", "Билеты"], ["parts", "🎫", "Билеты: день·рекл·пост"], ["coins", "🪙", "Монеты"], ["energy", "🔋", "Энергия"], ["score", "🌾", "Очки раунда"], ["session", "Σ", "Очки за сессию"], ["ppm", "⚡", "Очков/мин"], ["moves", "👣", "Ходы"], ["rank", "🏆", "Место за сутки"], ["round", "⏱", "Раунд"], ["reset", "🕛", "До сброса"], ["fish", "🎣", "Билеты рыбалки"], ["snow", "⛄", "Снежки"], ["ads", "📺", "Реклама"], ["macro", "🧩", "Макрос"], ["status", "🤖", "Бот"]];
  var hudData = { coins: null, energy: null, rank: null, fish: null, score: null }, hudAt = {}, hudEl = null, hudSig = "", hudCells = {}, hudBusy = false;
  function hudDef(k) { for (var i = 0; i < HUD_ITEMS.length; i++) if (HUD_ITEMS[i][0] === k) return HUD_ITEMS[i]; return null; }
  function setHud(list) { cfg.hudItems = list; if (list.length) cfg.hudOn = true; saveCfg(); hudRender(true); hudFetch(); updateUI(); }
  function has(k) { return (cfg.hudItems || []).indexOf(k) >= 0; }

  function hudValue(k) {
    var t = ticketNow(lastTickets);
    switch (k) {
      case "tickets": return t ? fmtNum(t.total) : "—";
      case "parts": return t ? t.free + "·" + t.ad + "·" + t.perm : "—";
      case "coins": return hudData.coins != null ? fmtNum(hudData.coins) : "—";
      case "energy": return hudData.energy != null ? fmtNum(hudData.energy) : "—";
      case "score": {
        var e = lastHarvest && lastHarvest.entry;
        var sc = cfg.enabled && e && e.score != null ? e.score : (hudData.score != null ? hudData.score : (e && e.score != null ? e.score : null));
        return sc != null ? fmtNum(sc) : "—";
      }
      case "session": return fmtNum(stats.points);
      case "ppm": { var el_ = stats.startedAt ? now() - stats.startedAt : 0; return cfg.enabled && el_ > 30000 ? fmtNum(Math.round(stats.points / (el_ / 60000))) : "—"; }
      case "moves": return String(stats.moves);
      case "rank": return hudData.rank ? "#" + fmtNum(hudData.rank) : "—";
      case "round": return rt.at ? roundTimerText().replace("до конца раунда ", "▶ ").replace("до следующего раунда ", "⏭ ") : "—";
      case "reset": return fmtDur(msToReset());
      case "fish": return hudData.fish != null ? fmtNum(hudData.fish) : "—";
      case "snow": return snow.data ? String(snowAmmo(snow.data)) : "—";
      case "ads": return cfg.autoAds ? adsInfo : (cfg.autoTicketAds ? tAdInfo : String(stats.adViews));
      case "macro": return mac.running ? (mac.stepIdx + 1) + "/" + mac.total : "—";
      case "status": return cfg.enabled ? "играет" : "стоп";
      default: return "—";
    }
  }

  // данные, которых нет в памяти бота, подгружаются редко и только для выбранных пунктов
  async function hudFetch() {
    if (hudBusy || !cfg.hudOn || document.hidden || inFishing() || !ensureToken()) return;
    hudBusy = true;
    try {
      var due = function (key, ms) { if (now() - (hudAt[key] || 0) < ms) return false; hudAt[key] = now(); return true; };
      if ((has("coins") || has("energy")) && due("farm", 45000)) {
        var f = await call("GET", "/v1/farming");
        if (f.ok && f.data && f.data.resources) { hudData.coins = f.data.resources.tokens; hudData.energy = f.data.resources.energy; }
      }
      // когда бот не играет, билеты и счёт берём отдельным лёгким запросом, не трогая состояние бота
      if ((has("tickets") || has("parts") || has("score")) && !cfg.enabled && due("harv", 30000)) {
        var hv = await call("GET", "/v1/harvest");
        if (hv.ok && hv.data) { if (hv.data.tickets) lastTickets = hv.data.tickets; hudData.score = hv.data.entry && hv.data.entry.score != null ? hv.data.entry.score : null; noteRound(hv.data.round); }
      }
      if (cfg.enabled) hudData.score = null;
      if (has("round") && !cfg.enabled && now() - rt.at > 60000 && due("clock", 60000)) await syncClock();
      if (has("rank") && due("rank", 90000)) {
        var v = await lbSnap("HARVEST_DAILY", 1);
        if (v) hudData.rank = v.me && v.me.position ? v.me.position : null;
      }
      if (has("fish") && due("fish", 90000)) {
        var w = await call("GET", "/v1/fishing/wallet");
        hudData.fish = w.ok && w.data && w.data.tickets != null ? w.data.tickets : null;
      }
      if (has("snow") && due("snow", 30000)) await snowRefresh();
    } catch (e) {} finally { hudBusy = false; }
  }

  function hudPlace() {
    if (!hudEl) return;
    var p = cfg.hudPos;
    if (p) { hudEl.style.left = Math.max(0, Math.min((window.innerWidth || 400) - 40, p.x)) + "px"; hudEl.style.top = Math.max(0, Math.min((window.innerHeight || 800) - 24, p.y)) + "px"; }
    else { hudEl.style.left = "8px"; hudEl.style.top = "calc(env(safe-area-inset-top, 0px) + 64px)"; }
  }
  function hudBuild() {
    if (hudEl) { try { hudEl.remove(); } catch (e) {} hudEl = null; }
    hudCells = {};
    hudEl = h("div", "fb-hud" + (cfg.hudRow ? " row" : "") + (cfg.hudCompact ? " mini" : ""));
    hudEl.id = "faro-bot-hud";
    hudEl.style.opacity = String(cfg.hudOpacity);
    hudEl.style.transform = "scale(" + cfg.hudScale + ")";
    hudEl.style.transformOrigin = "top left";
    hudEl.style.pointerEvents = cfg.hudLock ? "none" : "auto";
    (cfg.hudItems || []).forEach(function (k) {
      var it = hudDef(k); if (!it) return;
      var c = h("div", "c"); c.appendChild(h("span", "i", it[1]));
      var v = h("b", null, "…"); c.appendChild(v);
      if (!cfg.hudCompact) c.appendChild(h("small", null, it[2]));
      hudEl.appendChild(c); hudCells[k] = v;
    });
    document.body.appendChild(hudEl); hudPlace();
    var drag = null;
    function down(ev) { if (cfg.hudLock) return; var p = ev.touches ? ev.touches[0] : ev, r = hudEl.getBoundingClientRect(); drag = { dx: p.clientX - r.left, dy: p.clientY - r.top, moved: false }; }
    function move(ev) {
      if (!drag) return;
      var p = ev.touches ? ev.touches[0] : ev; drag.moved = true;
      cfg.hudPos = { x: Math.round(p.clientX - drag.dx), y: Math.round(p.clientY - drag.dy) };
      hudPlace(); if (ev.cancelable) ev.preventDefault();
    }
    function up() { if (drag && drag.moved) saveCfg(); drag = null; }
    hudEl.addEventListener("touchstart", down, { passive: true }); hudEl.addEventListener("touchmove", move, { passive: false }); hudEl.addEventListener("touchend", up);
    hudEl.addEventListener("mousedown", down); document.addEventListener("mousemove", move); document.addEventListener("mouseup", up);
  }
  function hudRender(rebuild) {
    try {
      var show = cfg.hudOn && (cfg.hudItems || []).length && !inFishing() && document.body;
      if (!show) { if (hudEl) { try { hudEl.remove(); } catch (e) {} hudEl = null; } return; }
      var sig = [cfg.hudItems.join(), cfg.hudRow, cfg.hudCompact, cfg.hudLock, cfg.hudScale, cfg.hudOpacity].join("|");
      if (rebuild || !hudEl || sig !== hudSig || !document.body.contains(hudEl)) { hudSig = sig; hudBuild(); }
      else if (rebuild) hudPlace();
      Object.keys(hudCells).forEach(function (k) { var v = String(hudValue(k)); if (hudCells[k].textContent !== v) hudCells[k].textContent = v; });
    } catch (e) {}
  }
  setInterval(function () { hudRender(false); }, 1000);
  setInterval(function () { hudFetch(); }, 10000);
  setTimeout(function () { hudRender(true); hudFetch(); }, 1500);

  // ---------- события: рыбалка и Harvest ----------
  var EV_DAY = 86400000;
  var evs = { events: null, calAt: 0, fish: null, harv: null, err: "", dbg: [], loading: false, at: 0, lastPhase: {}, game: "fishing", top: null, topErr: "", topDbg: [], topRaw: "", topLoading: false, topWork: {}, showRaw: false };
  var evBodyEl = null, evSegBtns = {};

  // фаза события — та же логика, что в приложении
  function evPhase(e, t) {
    try {
      if (e.window) {
        var o = Date.parse(e.window.opensAt), u = Date.parse(e.window.startsAt), f = Date.parse(e.window.endsAt), h2 = Date.parse(e.window.closesAt);
        return { phase: t < o || t >= h2 ? "break" : (t < u ? "preview" : (t < f ? "active" : "results")), startsAt: u, endsAt: f, closesAt: h2 };
      }
      if (e.firstStartsAt) {
        var r = Date.parse(e.firstStartsAt), n = e.activeDays * EV_DAY, a = n + e.breakDays * EV_DAY, c = r;
        if (t >= r) { c += Math.floor((t - r) / a) * a; if (t >= c + n) c += a; }
        return { phase: t >= c ? "active" : (t >= c - EV_DAY ? "preview" : "break"), startsAt: c, endsAt: c + n };
      }
    } catch (e2) {}
    return null;
  }
  var PHASE_RU = { preview: "скоро старт", active: "идёт", results: "итоги", "break": "перерыв" };
  function evPick(type) {
    var list = (evs.events || []).filter(function (e) { return e.type === type; }), t = now(), best = null;
    list.forEach(function (e) {
      var p = evPhase(e, t); if (!p) return;
      var rank = p.phase === "active" ? 0 : p.phase === "results" ? 1 : p.phase === "preview" ? 2 : 3;
      if (!best || rank < best.rank || (rank === best.rank && p.startsAt < best.p.startsAt)) best = { e: e, p: p, rank: rank };
    });
    return best;
  }
  function evNotifyPhase(type, label, cur) {
    var prev = evs.lastPhase[type];
    if (prev && cur && prev !== cur) {
      var msg = cur === "active" ? "🎣 " + label + ": турнир начался" : cur === "results" ? "🏁 " + label + ": подведены итоги" : cur === "preview" ? label + ": скоро старт" : label + ": перерыв";
      notifyOnce("ev-" + type + cur, msg, cur === "active" || cur === "results" ? "ok" : "info", 60000);
    }
    if (cur) evs.lastPhase[type] = cur;
  }
  async function evLoad(force) {
    if (evs.loading) return;
    if (!force && now() - evs.at < 25000) { renderEv(); return; }
    evs.loading = true; evs.err = ""; evs.dbg = [];
    try {
      if (!evs.events || now() - evs.calAt > 5 * 60000 || force) {
        var rc = await call("GET", "/v1/event-calendar");
        evs.dbg.push("календарь: HTTP " + rc.status);
        if (rc.ok && rc.data) { evs.events = rc.data.events || []; evs.week = rc.data.week; evs.calAt = now(); }
        else { evs.err = "не удалось получить календарь (HTTP " + rc.status + ")"; }
      }
      var fb = evPick("fishing");
      evs.fish = fb ? { e: fb.e, p: fb.p, wallet: null, summary: null } : null;
      if (fb) {
        if (fb.p.phase === "active") {
          var w = await call("GET", "/v1/fishing/wallet"); evs.dbg.push("кошелёк: HTTP " + w.status);
          if (w.ok) evs.fish.wallet = w.data;
        } else if (fb.p.phase === "results") {
          var sm = await call("GET", "/v1/fishing/event-summary"); evs.dbg.push("итоги: HTTP " + sm.status);
          if (sm.ok) evs.fish.summary = sm.data;
        }
        evNotifyPhase("fishing", "Рыбалка", fb.p.phase);
      }
      var hb = evPick("harvest");
      evs.harv = hb ? { e: hb.e, p: hb.p, disc: null, pos: null } : null;
      var d = await call("GET", "/v1/harvest/discovery?view=map"); evs.dbg.push("harvest: HTTP " + d.status);
      if (d.ok && d.data) {
        var de = d.data.event;
        if (de) {
          var ph = de.phase || (hb && hb.p.phase);
          if (!evs.harv) evs.harv = { e: de, p: { phase: ph, startsAt: Date.parse(de.startsAt), endsAt: Date.parse(de.endsAt) }, disc: null, pos: null };
          evs.harv.disc = d.data;
          if (ph === "results" && de.id) {
            var sp = await call("GET", "/v1/event-calendar/harvest/" + encodeURIComponent(de.id) + "/standings?view=position");
            evs.dbg.push("место harvest: HTTP " + sp.status);
            if (sp.ok && sp.data) evs.harv.pos = sp.data.position;
          } else if (d.data.map && d.data.map.position) evs.harv.pos = d.data.map.position;
          evNotifyPhase("harvest", "Harvest", ph);
        }
      }
      evs.at = now();
    } catch (e) { evs.err = "сбой: " + e; }
    finally { evs.loading = false; renderEv(); }
  }
  setInterval(function () { if (cfg.eventWatch && !inFishing() && ensureToken() && document.visibilityState === "visible" && (cfg.enabled || ui.tab === "events")) evLoad(false); }, 60000);

  // топ события: точный адрес списка в доступных файлах не найден, поэтому пробуем несколько вариантов
  function evRows(data) {
    if (!data) return null;
    var arr = Array.isArray(data) ? data : (data.items || data.entries || data.standings || data.top || data.rows || data.players || data.leaders);
    return Array.isArray(arr) && arr.length ? arr : null;
  }
  async function evTopLoad() {
    if (evs.topLoading) return;
    var g = evs.game, src = g === "fishing" ? evs.fish : evs.harv;
    var id = src && src.e && src.e.id;
    evs.topLoading = true; evs.topErr = ""; evs.topDbg = []; renderEv();
    try {
      if (!id) { evs.topErr = "нет активного события (" + (g === "fishing" ? "рыбалка" : "harvest") + ")"; evs.top = null; return; }
      if (g === "fishing") {
        var rl = await call("GET", "/v1/fishing/leaderboard");
        evs.topDbg.push("/v1/fishing/leaderboard → " + rl.status);
        if (rl.ok && rl.data && Array.isArray(rl.data.items)) {
          var fd = rl.data;
          evs.topRaw = JSON.stringify(fd).slice(0, 700);
          var ownItem = fd.items.filter(function (x) { return x.own; })[0];
          evs.top = {
            game: g, at: now(), prizes: fd.prizes || [],
            rows: fd.items.map(function (x, k) { return { pos: Number(x.position != null ? x.position : k + 1), name: x.displayName || "—", score: x.points, own: !!x.own, userId: x.userId }; }).sort(function (a, b) { return a.pos - b.pos; }),
            me: fd.me || ownItem || null
          };
          return;
        }
      }
      var base = "/v1/event-calendar/" + g + "/" + encodeURIComponent(id) + "/standings";
      var cands = [base, base + "?view=top", base + "?view=standings", base + "?page=1&limit=100", base + "?limit=100"];
      if (evs.topWork[g]) cands.unshift(evs.topWork[g]);
      var seen = {}, found = null, mine = null;
      for (var i = 0; i < cands.length && !found; i++) {
        if (seen[cands[i]]) continue; seen[cands[i]] = 1;
        var r = await call("GET", cands[i]);
        evs.topDbg.push(cands[i].replace(base, "…") + " → " + r.status);
        if (!r.ok || !r.data) continue;
        var rows = evRows(r.data);
        if (rows) { found = { url: cands[i], rows: rows, data: r.data }; evs.topRaw = JSON.stringify(r.data).slice(0, 700); }
        else if (!evs.topRaw) evs.topRaw = JSON.stringify(r.data).slice(0, 700);
      }
      var rp = await call("GET", base + "?view=position");
      evs.topDbg.push("…?view=position → " + rp.status);
      if (rp.ok && rp.data) mine = rp.data;
      if (found) {
        evs.topWork[g] = found.url;
        var d = found.data;
        evs.top = {
          game: g, at: now(), total: d.total,
          rows: found.rows.map(function (x, k) {
            return { pos: Number(x.position != null ? x.position : (x.rank != null ? x.rank : k + 1)), name: x.displayName || x.name || x.username || x.firstName || ("id " + String(x.userId || x.id || "?").slice(0, 6)),
              score: x.score != null ? x.score : (x.points != null ? x.points : (x.value != null ? x.value : (x.fish != null ? x.fish : x.catches))), reward: x.reward, userId: x.userId };
          }).sort(function (a, b) { return a.pos - b.pos; }),
          me: mine || d.me || d.own || null
        };
      } else {
        evs.top = mine ? { game: g, at: now(), rows: [], me: mine } : null;
        evs.topErr = "список игроков не получен — пришли строки диагностики ниже, и я подгоню адрес";
      }
    } catch (e) { evs.topErr = "сбой: " + e; }
    finally { evs.topLoading = false; renderEv(); }
  }

  function fieldList(obj) {
    var out = [];
    if (!obj || typeof obj !== "object") return out;
    Object.keys(obj).forEach(function (k) { var v = obj[k]; if (v == null || typeof v === "object") return; out.push([k, String(v)]); });
    return out;
  }
  function evDate(ms) { try { return new Date(ms).toLocaleString("ru-RU", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch (e) { return String(ms); } }

  function renderEv() {
    if (!evBodyEl) return;
    try {
      while (evBodyEl.firstChild) evBodyEl.removeChild(evBodyEl.firstChild);
      var kv = function (card, a, b) { var r = h("div", "fb-kv"); r.appendChild(h("span", null, a)); r.appendChild(h("b", null, b)); card.appendChild(r); };
      if (evs.loading && !evs.events) evBodyEl.appendChild(h("div", "fb-chip", "⏳ Загружаю события…"));
      if (evs.err) evBodyEl.appendChild(h("div", "fb-chip wait", "⚠ " + evs.err));
      var t = now();

      evBodyEl.appendChild(h("div", "fb-sec", "🎣 Рыбалка"));
      var fc = h("div", "fb-card"), f = evs.fish;
      if (!f) fc.appendChild(h("div", "fb-note", "Событие «Рыбалка» в календаре не найдено."));
      else {
        var fp = evPhase(f.e, t) || f.p;
        fc.appendChild(h("div", "fb-big", PHASE_RU[fp.phase] || fp.phase));
        if (fp.phase === "preview") kv(fc, "До старта", fmtDur(fp.startsAt - t));
        if (fp.phase === "active") kv(fc, "До конца турнира", fmtDur(fp.endsAt - t));
        if (fp.phase === "results" && fp.closesAt) kv(fc, "Итоги закроются через", fmtDur(fp.closesAt - t));
        if (fp.phase === "break") kv(fc, "Следующий старт", evDate(fp.startsAt));
        if (f.wallet) {
          kv(fc, "Билетов", f.wallet.tickets != null ? fmtNum(f.wallet.tickets) : "—");
          fieldList(f.wallet).filter(function (x) { return x[0] !== "tickets"; }).forEach(function (x) { kv(fc, x[0], x[1]); });
        }
        if (f.summary) {
          kv(fc, "Моё место", f.summary.position != null ? "#" + fmtNum(f.summary.position) : (f.summary.outsideTop ? "вне топ-100" : "—"));
          fieldList(f.summary).filter(function (x) { return !/^(position|endsAt|outsideTop)$/.test(x[0]); }).forEach(function (x) { kv(fc, x[0], x[1]); });
        }
      }
      evBodyEl.appendChild(fc);

      evBodyEl.appendChild(h("div", "fb-sec", "🌾 Harvest-событие"));
      var hc = h("div", "fb-card"), hv = evs.harv;
      if (!hv) hc.appendChild(h("div", "fb-note", "Сейчас события Harvest нет."));
      else {
        var hp = (hv.e && (hv.e.window || hv.e.firstStartsAt)) ? (evPhase(hv.e, t) || hv.p) : hv.p;
        hc.appendChild(h("div", "fb-big", PHASE_RU[hp.phase] || hp.phase || "—"));
        if (hp.phase === "preview" && hp.startsAt) kv(hc, "До старта", fmtDur(hp.startsAt - t));
        if (hp.phase === "active" && hp.endsAt) kv(hc, "До конца", fmtDur(hp.endsAt - t));
        kv(hc, "Моё место", hv.pos ? "#" + fmtNum(hv.pos) : "—");
        if (hv.disc && hv.disc.entries && hv.disc.entries.purchased != null) kv(hc, "Купленных входов", hv.disc.entries.purchased);
      }
      evBodyEl.appendChild(hc);

      evBodyEl.appendChild(h("div", "fb-sec", "🏆 Топ события"));
      var seg = h("div", "fb-seg");
      [["fishing", "Рыбалка"], ["harvest", "Harvest"]].forEach(function (x) {
        var b = h("button", null, x[1]); if (x[0] === evs.game) b.classList.add("on");
        b.addEventListener("click", function () { evs.game = x[0]; evs.top = null; evTopLoad(); });
        seg.appendChild(b);
      });
      evBodyEl.appendChild(seg);
      evBodyEl.appendChild(mkBtn("↻ Загрузить топ", function () { evTopLoad(); }));
      if (evs.topLoading) evBodyEl.appendChild(h("div", "fb-chip", "⏳ Загружаю топ…"));
      if (evs.topErr) evBodyEl.appendChild(h("div", "fb-chip wait", "⚠ " + evs.topErr));
      var tp = evs.top;
      if (tp) {
        if (tp.me) {
          var mc = h("div", "fb-card");
          var mp = tp.me.position != null ? tp.me.position : (tp.me.rank != null ? tp.me.rank : null);
          mc.appendChild(h("div", "fb-big", mp != null ? "#" + fmtNum(mp) : "—"));
          var ms = tp.me.score != null ? tp.me.score : tp.me.points;
          if (ms != null) kv(mc, "Мои очки", fmtNum(ms));
          if (tp.total != null) kv(mc, "Участников", fmtNum(tp.total));
          evBodyEl.appendChild(mc);
        }
        if (tp.prizes && tp.prizes.length) {
          evBodyEl.appendChild(h("div", "fb-sec", "Награды по местам"));
          var pc = h("div", "fb-card");
          tp.prizes.slice().sort(function (a, b) { return a.from - b.from; }).forEach(function (pz) {
            var prow = h("div", "fb-rw"); prow.appendChild(h("b", null, rangeLabel(pz))); prow.appendChild(h("span", null, rewardText(pz.reward)));
            pc.appendChild(prow);
          });
          evBodyEl.appendChild(pc);
        }
        tp.rows.slice(0, 100).forEach(function (r) {
          var own = r.own || (tp.me && tp.me.position != null && Number(tp.me.position) === r.pos);
          var row = h("div", "fb-lbrow" + (r.pos <= 3 ? " top" + r.pos : "") + (own ? " me" : ""));
          row.appendChild(h("div", "p", String(r.pos)));
          row.appendChild(h("div", "n", r.name + (own ? "  (ты)" : "")));
          var sc = h("div", "s", fmtNum(r.score)); if (r.reward) sc.appendChild(h("small", null, rewardShort(r.reward)));
          row.appendChild(sc); evBodyEl.appendChild(row);
        });
      }
      if (evs.topDbg.length) {
        evBodyEl.appendChild(h("div", "fb-dbg", evs.topDbg.join(" · ")));
        evBodyEl.appendChild(mkBtn(evs.showRaw ? "🔧 Скрыть сырой ответ" : "🔧 Показать сырой ответ", function () { evs.showRaw = !evs.showRaw; renderEv(); }));
        if (evs.showRaw) evBodyEl.appendChild(h("div", "fb-dbg", evs.topRaw || "(пусто)"));
      }

      evBodyEl.appendChild(h("div", "fb-sec", "📅 Календарь недели"));
      var cal = h("div", "fb-card"), list = evs.events || [];
      if (!list.length) cal.appendChild(h("div", "fb-note", "Календарь пуст или не загружен."));
      list.forEach(function (e) {
        var p = evPhase(e, t), row = h("div", "fb-rw");
        var name = e.title || ({ harvest: "Harvest", fishing: "Рыбалка", wheel: "Колесо удачи", evergrow: "Evergrow" }[e.type] || e.type || "событие");
        row.appendChild(h("b", null, name));
        row.appendChild(h("span", null, p ? (PHASE_RU[p.phase] || p.phase) + " · " + evDate(p.startsAt) : "—"));
        cal.appendChild(row);
      });
      evBodyEl.appendChild(cal);
      if (evs.dbg.length) evBodyEl.appendChild(h("div", "fb-dbg", evs.dbg.join(" · ")));
      evBodyEl.appendChild(h("div", "fb-note", "Бот следит за фазами и сообщит, когда турнир начнётся или подведут итоги. В рыбалку играешь ты сам."));
    } catch (e) {
      evBodyEl.appendChild(h("div", "fb-chip wait", "⚠ ошибка отрисовки: " + e));
    }
  }
  function pageEvents() {
    var p = h("div", "fb-page");
    p.appendChild(mkBtn("↻ Обновить события", function () { evLoad(true); }));
    p.appendChild(mkToggle(cfg, "eventWatch", "Следить за событиями", "Раз в минуту проверяет фазу рыбалки и Harvest и сообщает о смене"));
    p.appendChild(h("div", "fb-sec", "⛄ Snowball Invasion"));
    var sc = h("div", "fb-card");
    sc.appendChild(mkKV("Событие", function () { var e = snow.data && snow.data.event; return e ? (PHASE_RU[e.phase] || e.phase) : "—"; }));
    sc.appendChild(mkKV("Снежков", function () { return snow.data ? snowAmmo(snow.data) : "—"; }));
    sc.appendChild(mkKV("Следующий снежок", function () { var w = snow.data && snow.data.wallet; return w && w.nextRefillAt ? fmtDur(Date.parse(w.nextRefillAt) - now()) : "—"; }));
    sc.appendChild(mkKV("Статус бота", function () { return snow.learning ? "жду твоего тапа по снеговику…" : snow.info; }));
    sc.appendChild(mkKV("Бросков за сессию", function () { return stats.snowThrows; }));
    sc.appendChild(mkKV("Снеговик запомнен", function () { return cfg.snowTap ? "да (" + cfg.snowTap.sel.slice(0, 24) + ")" : "нет"; }));
    p.appendChild(sc);
    p.appendChild(mkToggle(cfg, "autoSnow", "Авто-бросок по снеговику", "Тап, как только снежков не меньше порога. Экран игры должен быть открыт"));
    p.appendChild(mkSlider(cfg, "snowMin", "Бросать, когда снежков ≥", 1, 10, 1, function (v) { return v; }));
    p.appendChild(mkBtn("🎯 Показать снеговика (один тап)", function () { startSnowLearn(); }));
    p.appendChild(mkBtn("🔄 Обновить снежки", function () { snowRefresh().then(function () { updateUI(); }); }));
    p.appendChild(mkBtn("🧹 Забыть снеговика", function () { cfg.snowTap = null; saveCfg(); notify("Снеговик забыт", "ok"); updateUI(); }));
    p.appendChild(h("div", "fb-note", "Бот не бросает чаще, чем разрешает сервер (кулдаун и число снежков) и ничего не подделывает: он нажимает на снеговика, как ты. В событии есть рейтинги с призами, поэтому автоматизация на твоём риске."));
    evBodyEl = h("div");
    evBodyEl.appendChild(h("div", "fb-chip", "Открой вкладку или нажми «Обновить события»"));
    p.appendChild(evBodyEl);
    return p;
  }

  // --- вкладки ---
  function ticketLine() {
    var t = ticketNow(lastTickets);
    return t ? t : null;
  }
  function pageHome() {
    var p = h("div", "fb-page");
    var go = h("button", "fb-go", "START");
    go.addEventListener("click", function () { cfg.enabled ? api.stop() : api.start(); });
    binders.push(function () { go.textContent = cfg.enabled ? "■  STOP" : "▶  START"; go.classList.toggle("run", !!cfg.enabled); });
    p.appendChild(go);

    var chip = h("div", "fb-chip", "стоп");
    binders.push(function () {
      var waiting = cfg.enabled && waitReason && (gateActive || now() < joinBlockedUntil);
      chip.className = "fb-chip" + (cfg.enabled ? (waiting ? " wait" : " on") : "");
      chip.textContent = !cfg.enabled ? "■ Остановлен · токен " + (ensureToken() ? "ok" : "нет")
        : waiting ? "🎟 " + waitReason
        : (busy ? "▶ Играю…" : "▶ Работаю") + (errStreak > 1 ? " · ошибки ×" + errStreak : "");
    });
    p.appendChild(chip);
    var gchip = h("div", "fb-chip", "");
    binders.push(function () {
      var g = cfg.goal;
      if (!g || !lastGoalRes) { gchip.style.display = "none"; return; }
      var gl = goalLine(lastGoalRes);
      gchip.style.display = "flex"; gchip.className = "fb-chip" + gl.c; gchip.textContent = gl.t;
    });
    p.appendChild(gchip);
    var fchip = h("div", "fb-chip", "");
    binders.push(function () {
      var f = lastForecast;
      if (!cfg.forecastOn || !f || f.status !== "ok") { fchip.style.display = "none"; return; }
      fchip.style.display = "flex"; fchip.className = "fb-chip";
      fchip.textContent = "🔮 " + labelOfType(lb.type) + ": " + (f.placeBest === f.placeWorst ? "#" + f.placeBest : "#" + f.placeBest + "–#" + f.placeWorst) + (f.open ? "+" : "");
    });
    p.appendChild(fchip);
    var echip = h("div", "fb-chip", "");
    binders.push(function () {
      var f = evs.fish;
      if (!cfg.eventWatch || !f) { echip.style.display = "none"; return; }
      var fp = evPhase(f.e, now()) || f.p;
      if (!fp || fp.phase === "break") { echip.style.display = "none"; return; }
      echip.style.display = "flex"; echip.className = "fb-chip" + (fp.phase === "active" ? " on" : "");
      echip.textContent = "🎣 Рыбалка: " + (PHASE_RU[fp.phase] || fp.phase) + (fp.phase === "active" && f.wallet && f.wallet.tickets != null ? " · билетов " + f.wallet.tickets : "") + (fp.phase === "active" ? " · " + fmtDur(fp.endsAt - now()) : fp.phase === "preview" ? " · через " + fmtDur(fp.startsAt - now()) : "");
    });
    p.appendChild(echip);

    p.appendChild(h("div", "fb-sec", "Статистика"));
    var g = h("div", "fb-grid");
    g.appendChild(mkStat("Очки", function () { return stats.points; }));
    g.appendChild(mkStat("Очки / мин", function () { var e = stats.startedAt ? now() - stats.startedAt : 0; return e > 30000 ? Math.round(stats.points / (e / 60000)) : 0; }));
    g.appendChild(mkStat("Ходы", function () { return stats.moves; }));
    g.appendChild(mkStat("Бомбы", function () { return stats.bombs; }));
    g.appendChild(mkStat("Лучший ход", function () { return "+" + stats.best; }));
    g.appendChild(mkStat("Время", function () { return stats.startedAt && cfg.enabled ? fmtDur(now() - stats.startedAt) : "—"; }));
    p.appendChild(g);

    p.appendChild(h("div", "fb-sec", "Билеты"));
    var card = h("div", "fb-card");
    card.appendChild(mkKV("Всего", function () { var t = ticketLine(); return t ? t.total : "—"; }));
    card.appendChild(mkBar(function () { var t = ticketLine(); return t && t.limit ? t.free / t.limit * 100 : 0; }));
    card.appendChild(mkKV("Сброс (00:00 UTC) через", function () { return fmtDur(msToReset()); }));
    p.appendChild(card);

    var adc = h("div", "fb-card");
    adc.appendChild(mkKV("Реклама", function () { return cfg.autoAds ? adsInfo : "выкл"; }));
    adc.appendChild(mkBar(function () { var a = adsProgress(); return a ? a.done / a.total * 100 : 0; }));
    p.appendChild(adc);
    return p;
  }

  function pageGame() {
    var p = h("div", "fb-page");
    p.appendChild(h("div", "fb-sec", "Скорость хода"));
    var seg = h("div", "fb-seg");
    Object.keys(SPEEDS).forEach(function (k) {
      var b = h("button", null, SPEED_LABELS[k]);
      b.addEventListener("click", function () { api.speed(k); });
      binders.push(function () { b.classList.toggle("on", cfg.speed === k); });
      seg.appendChild(b);
    });
    p.appendChild(seg);
    p.appendChild(h("div", "fb-note", "Бот в любом режиме ждёт, пока упадут фишки, поэтому ошибок 409 нет."));
    p.appendChild(h("div", "fb-sec", "Игра"));
    p.appendChild(mkToggle(cfg, "useBombs", "Бомбы", "Нажимать бомбу, как только она появилась"));
    p.appendChild(mkToggle(cfg, "autoJoin", "Авто-раунды", "Сам заходит в новый раунд"));
    p.appendChild(mkToggle(cfg, "useDouble", "x2 очки", "Использовать при входе, если есть"));
    p.appendChild(h("div", "fb-sec", "Лимиты"));
    p.appendChild(mkSlider(cfg, "maxMoves", "Лимит ходов", 0, 2000, 50, function (v) { return v ? v : "∞"; }));
    p.appendChild(mkSlider(cfg, "maxMinutes", "Лимит времени", 0, 240, 5, function (v) { return v ? v + " мин" : "∞"; }));
    return p;
  }

  function pageTickets() {
    var p = h("div", "fb-page");
    var card = h("div", "fb-card");
    var big = h("div", "fb-big", "—");
    binders.push(function () { var t = ticketLine(); big.textContent = t ? t.total + " 🎟" : "— 🎟"; });
    card.appendChild(big);
    card.appendChild(mkKV("Ежедневные", function () { var t = ticketLine(); return t ? t.free + " / " + t.limit : "—"; }));
    card.appendChild(mkBar(function () { var t = ticketLine(); return t && t.limit ? t.free / t.limit * 100 : 0; }));
    card.appendChild(mkKV("Из рекламы", function () { var t = ticketLine(); return t ? t.ad : "—"; }));
    card.appendChild(mkKV("Постоянные", function () { var t = ticketLine(); return t ? t.perm : "—"; }));
    card.appendChild(mkKV("Сгорит через", function () { return fmtDur(msToReset()); }));
    p.appendChild(card);

    var chip = h("div", "fb-chip", "—");
    binders.push(function () {
      var t = ticketLine();
      var g = t ? ticketGate(t) : null;
      chip.className = "fb-chip" + (g ? " wait" : " on");
      chip.textContent = !t ? "жду данные об билетах" : g ? "🎟 " + g.why : "✅ можно играть";
    });
    p.appendChild(chip);

    p.appendChild(h("div", "fb-sec", "Умные билеты"));
    p.appendChild(mkToggle(cfg, "smartTickets", "Умные билеты", "Сначала тратит те, что сгорают в 00:00 UTC; при нуле ждёт пополнения"));
    p.appendChild(mkToggle(cfg, "keepPermanent", "Беречь постоянные", "Купленные и призовые билеты не тратятся"));
    p.appendChild(mkSlider(cfg, "reserveTickets", "Запас билетов", 0, 20, 1, function (v) { return v ? "оставлять " + v : "нет"; }));
    p.appendChild(h("div", "fb-note", "Ежедневные и рекламные билеты сгорают в 00:00 UTC, поэтому бот играет ими в первую очередь. Постоянные не сгорают, их можно не трогать."));
    p.appendChild(h("div", "fb-sec", "Окупаемость билета"));
    var rc = h("div", "fb-card");
    var rbig = h("div", "fb-big", "—");
    binders.push(function () { var r = roiStats(); rbig.textContent = r ? fmtNum(Math.round(r.avgP)) + " очков" : "нет данных"; });
    rc.appendChild(rbig);
    rc.appendChild(mkKV("Билетов в истории", function () { var r = roiStats(); return r ? r.n : 0; }));
    rc.appendChild(mkKV("Очков за билет", function () { var r = roiStats(); return r ? fmtNum(Math.round(r.avgP)) : "—"; }));
    rc.appendChild(mkKV("Монет (приз) за билет", function () { var r = roiStats(); return r && r.avgPrize != null ? fmtNum(Math.round(r.avgPrize)) + " (по " + r.prizeN + ")" : "—"; }));
    rc.appendChild(mkKV("Ходов за билет", function () { var r = roiStats(); return r ? Math.round(r.avgM) : "—"; }));
    rc.appendChild(mkKV("Очков в минуту", function () { var r = roiStats(); return r && r.ppm ? fmtNum(Math.round(r.ppm)) : "—"; }));
    rc.appendChild(mkKV("Билетов осталось на ≈", function () { var t = ticketNow(lastTickets), r = roiStats(); return t && r ? fmtNum(Math.round(usableTickets(t) * r.avgP)) + " очков" : "—"; }));
    var chart = h("div", "fb-hours"), axis = h("div", "fb-hl");
    ["0", "6", "12", "18", "23"].forEach(function (x) { axis.appendChild(h("span", null, x)); });
    var bestEl = h("div", "fb-note", "");
    var lastV = -1;
    binders.push(function () {
      if (lastV === histVer) return; lastV = histVer;
      while (chart.firstChild) chart.removeChild(chart.firstChild);
      var r = roiStats(), best = bestHours(r), bestSet = {}, max = 0;
      best.forEach(function (b) { bestSet[b.hr] = 1; });
      if (r) Object.keys(r.hours).forEach(function (k) { var a = r.hours[k].p / r.hours[k].n; if (a > max) max = a; });
      for (var hr = 0; hr < 24; hr++) {
        var x = r && r.hours[hr], bar = h("div", bestSet[hr] ? "best" : "");
        bar.style.height = x && max ? Math.max(4, Math.round(x.p / x.n / max * 100)) + "%" : "3%";
        chart.appendChild(bar);
      }
      bestEl.textContent = best.length
        ? "Лучшие часы (по твоему времени):\n" + best.map(function (b) { return String(b.hr).padStart(2, "0") + ":00 — " + fmtNum(Math.round(b.avgP)) + " очков" + (b.avgPrize != null ? ", " + fmtNum(Math.round(b.avgPrize)) + " монет" : "") + " (раундов: " + b.n + ")"; }).join("\n")
        : "Играй бота — история начнёт копиться, и тут появятся лучшие часы.";
      bestEl.style.whiteSpace = "pre-line";
    });
    rc.appendChild(chart); rc.appendChild(axis); rc.appendChild(bestEl);
    p.appendChild(rc);
    p.appendChild(h("div", "fb-note", "История копится с момента запуска этой версии: один вход в раунд = один билет. Чем больше раундов, тем точнее часы."));
    p.appendChild(mkBtn("🗑 Очистить историю билетов", function () { hist.length = 0; curRec = null; saveHist(true); notify("История очищена", "ok"); }));
    return p;
  }

  function pageAuto() {
    var p = h("div", "fb-page");
    p.appendChild(h("div", "fb-sec", "Награды"));
    p.appendChild(mkToggle(cfg, "autoDaily", "Daily", "Ежедневная награда"));
    p.appendChild(mkToggle(cfg, "autoFarm", "Фарм", "Старт станций и клейм награды"));
    p.appendChild(mkToggle(cfg, "autoTasks", "Задания", "Забирать готовые награды"));
    p.appendChild(mkToggle(cfg, "autoWheel", "Колесо", "Только бесплатные спины"));
    p.appendChild(mkToggle(cfg, "autoTimed", "Награды по времени", "Бесплатные шаги забираются по порядку; платные (Stars) — никогда"));
    p.appendChild(mkToggle(cfg, "autoCatalog", "Каталог рыб: авто-сбор монет", "Раз в 10 минут забирает награды за открытые виды — каталог открывать не нужно"));
    var kc = h("div", "fb-card");
    kc.appendChild(mkKV("Каталог", function () { return catInfo; }));
    kc.appendChild(mkKV("Забрано за сессию", function () { return stats.catalogClaims; }));
    p.appendChild(kc);
    p.appendChild(mkBtn("🪙 Проверить каталог сейчас", function () { extra.catalog = 0; doCatalog(); notify("Проверяю каталог…", "info"); }));
    p.appendChild(mkToggle(cfg, "autoReveal", "Закрывать окно «Поздравляем»", "После награды (задание, реклама) само нажимает кнопку в окне"));
    p.appendChild(mkSlider(cfg, "revealDelay", "Пауза перед закрытием окна", 0, 5, 1, function (v) { return v + " с"; }));
    p.appendChild(mkKV("Окон закрыто", function () { return stats.reveals; }));
    p.appendChild(h("div", "fb-sec", "Реклама"));
    p.appendChild(mkToggle(cfg, "autoAds", "Задание с рекламой", "Открой задание, бот нажимает «Watch ad»"));
    var adc = h("div", "fb-card");
    adc.appendChild(mkKV("Статус", function () { return cfg.autoAds ? adsInfo : "выкл"; }));
    adc.appendChild(mkBar(function () { var a = adsProgress(); return a ? a.done / a.total * 100 : 0; }));
    p.appendChild(adc);
    p.appendChild(mkToggle(cfg, "autoTicketAds", "Реклама за билеты", "Открой Harvest — бот нажимает «Watch ad», показ делает приложение"));
    p.appendChild(mkSlider(cfg, "adStopAt", "Пауза при билетах ≥", 0, 100, 5, function (v) { return v ? v : "∞"; }));
    var tc = h("div", "fb-card");
    tc.appendChild(mkKV("Статус", function () { return cfg.autoTicketAds ? tAdInfo : "выкл"; }));
    tc.appendChild(mkKV("Просмотров за сессию", function () { return stats.adViews; }));
    p.appendChild(tc);
    p.appendChild(h("div", "fb-sec", "Блок рекламы"));
    p.appendChild(mkToggle(cfg, "blockAds", "Убрать всю рекламу, кроме Adsgram", "Adexium, GigaPub, RichAds, munqu, Яндекс", function (v) { v ? startAdBlock() : stopAdBlock(); }));
    p.appendChild(mkKV("Убрано блоков и запросов", function () { return stats.adsBlocked; }));
    p.appendChild(h("div", "fb-note", "Скрипты, которые страница уже загрузила, остановить нельзя: бот убирает их блоки с экрана и режет их запросы. Награды за рекламу этих сетей станут недоступны."));
    p.appendChild(h("div", "fb-sec", "Закрытие рекламы"));
    p.appendChild(mkToggle(cfg, "autoCloseAds", "Авто-закрытие", "Нажимает только крестик, когда реклама сама его показала"));
    p.appendChild(mkSlider(cfg, "closeMinSec", "Пауза перед закрытием", 0, 30, 1, function (v) { return v + " с"; }));
    p.appendChild(mkToggle(cfg, "closeAdsgram", "Закрывать и Adsgram", "Выкл — чтобы не потерять награду за просмотр"));
    var cc = h("div", "fb-card");
    cc.appendChild(mkKV("Статус", function () { return learning ? "жду нажатия на крестик…" : closeInfo; }));
    cc.appendChild(mkKV("Закрыто", function () { return stats.adClosed; }));
    cc.appendChild(mkKV("Запомнено крестиков", function () { return (cfg.closeSel || []).length; }));
    p.appendChild(cc);
    p.appendChild(mkBtn("🎯 Запомнить крестик", function () { startLearn(); }));
    p.appendChild(mkBtn("🔍 Что видит бот", function () {
      var r = scanAll();
      log("— диагностика рекламы: найдено " + r.length + " —");
      r.forEach(function (x) { log((x.ok ? "✅ " : "· ") + x.sel + " «" + x.text + "»" + (x.frame ? " [iframe]" : "") + " — " + x.why); });
      notify("Найдено кнопок: " + r.length + " (см. Лог)", r.length ? "ok" : "warn"); showTab("log");
    }));
    p.appendChild(mkBtn("🗑 Забыть запомненные", function () { cfg.closeSel = []; saveCfg(); notify("Список очищен", "ok"); updateUI(); }));
    p.appendChild(h("div", "fb-note", "Бот не трогает кнопки «Continue», «Get reward» и «Close anyway». Если реклама не закрывается, нажми «Запомнить крестик»."));
    p.appendChild(h("div", "fb-sec", "Безопасность"));
    p.appendChild(mkToggle(cfg, "linkGuard", "Блок ссылок", "Запрещает переходы в браузер и Telegram; реклама Adsgram работает"));
    p.appendChild(mkKV("Заблокировано переходов", function () { return stats.blocked; }));
    p.appendChild(h("div", "fb-sec", "Фон и сворачивание"));
    p.appendChild(mkToggle(cfg, "keepAlive", "Держать в фоне (эксперимент)", "Тихий звук + блокировка: Telegram реже замораживает окно. Тратит батарею", function (v) { v ? startKeepAlive() : stopKeepAlive(); }));
    var bgc = h("div", "fb-card");
    bgc.appendChild(mkKV("Возвратов из фона", function () { return stats.resumes; }));
    bgc.appendChild(mkKV("Последний раз в фоне", function () { return lastAway ? fmtDur(lastAway) : "—"; }));
    p.appendChild(bgc);
    p.appendChild(h("div", "fb-note", "Если Telegram всё равно закрывает приложение: Android → Настройки → Приложения → Telegram → Батарея → «Без ограничений»; в Telegram включи «Keep-alive service»; сворачивай мини-апп кнопкой «Свернуть», а не уходи в другое приложение."));
    p.appendChild(h("div", "fb-sec", "Защита от вылета"));
    p.appendChild(mkToggle(cfg, "crashShield", "Защита от вылета", "Ошибки рекламы и сети не вызывают экран «Перезагрузите приложение»"));
    p.appendChild(mkToggle(cfg, "shieldAll", "Глушить все ошибки", "Экран перезагрузки не появится вообще, даже при настоящих ошибках приложения"));
    p.appendChild(mkToggle(cfg, "autoReload", "Авто-перезагрузка", "Если приложение всё же упало — само нажмёт «Перезагрузить». Скрипт после этого пропадёт, если его не запускает автоинжектор"));
    p.appendChild(mkKV("Перехвачено ошибок", function () { return stats.shielded; }));
    p.appendChild(mkBtn("🛡 Что перехвачено", function () {
      log("— перехваченные ошибки: " + shieldLast.length + " —");
      shieldLast.forEach(function (x) { log(x.t + " [" + x.kind + "] " + x.msg + (x.where ? " · " + x.where : "")); });
      notify("Перехвачено: " + stats.shielded + " (см. Лог)", "info"); showTab("log");
    }));
    p.appendChild(mkToggle(cfg, "liteFishing", "Без лагов на рыбалке", "Прячет панель и ставит фоновые проверки на паузу, пока открыта рыбалка"));
    p.appendChild(h("div", "fb-sec", "Система"));
    p.appendChild(mkToggle(cfg, "autoSession", "Автосессия", "Сам обновляет токен при 401"));
    p.appendChild(mkToggle(cfg, "wakeLock", "Не засыпать", "Держит экран включённым", function (v) { v ? lockScreen() : unlockScreen(); }));
    p.appendChild(mkBtn("⚡ Запустить награды сейчас", function () { api.extras(); notify("Проверяю награды…", "info"); }));
    return p;
  }

  function pageLog() {
    var p = h("div", "fb-page");
    p.appendChild(mkBtn("🗑 Очистить лог", function () { logBuf.length = 0; renderLog(); }));
    logListEl = h("div", "fb-log");
    p.appendChild(logListEl);
    return p;
  }

  function pageSet() {
    var p = h("div", "fb-page");
    p.appendChild(h("div", "fb-sec", "Цвет интерфейса"));
    var sw = h("div", "fb-sw");
    ACCENTS.forEach(function (c) {
      var d = h("div"); d.style.background = c; d.style.color = c;
      d.addEventListener("click", function () { ui.accent = c; saveUi(); applyAccent(); updateUI(); });
      binders.push(function () { d.classList.toggle("on", ui.accent === c); });
      sw.appendChild(d);
    });
    p.appendChild(sw);
    p.appendChild(mkSlider(ui, "scale", "Размер окна", 0.8, 1.3, 0.05, function (v) { return Math.round(v * 100) + "%"; }, function () { layout(); }));
    p.appendChild(h("div", "fb-sec", "Поведение"));
    p.appendChild(mkToggle(cfg, "autoResume", "Автопродолжение", "Если скрипт вставили заново — продолжить"));
    p.appendChild(mkToggle(cfg, "reloadOnStuck", "Перезагрузка при зависании", "Нужен автоинжектор скрипта"));
    p.appendChild(h("div", "fb-sec", "Данные"));
    p.appendChild(mkBtn("↺ Сбросить статистику", function () { stats.moves = stats.bombs = stats.points = stats.best = stats.joins = stats.claims = 0; stats.startedAt = cfg.enabled ? now() : 0; notify("Статистика сброшена", "ok"); updateUI(); }));
    p.appendChild(mkBtn("⚠ Сбросить все настройки", function () { try { localStorage.removeItem("faroBot:cfg"); localStorage.removeItem("faroBot:ui"); } catch (e) {} notify("Сброшено — вставь скрипт заново", "warn"); }));
    p.appendChild(h("div", "fb-note", "FaroBot v" + VERSION + " · интерфейс в стиле Rayfield / Tokyo"));
    return p;
  }

  // --- группы (сворачиваемые разделы) ---
  var logGrp = null;
  function mkGroup(title, icon, build, open) {
    var wrap = h("div", "fb-grp"), head = h("button", "fb-gh"), body = h("div", "fb-gb");
    head.appendChild(h("span", "fb-gi", icon)); head.appendChild(h("span", "fb-gt", title));
    var arr = h("span", "fb-ga", "▾"); head.appendChild(arr);
    var key = "grp:" + title;
    var isOpen = ui.groups && key in ui.groups ? !!ui.groups[key] : !!open;
    function apply() { body.style.display = isOpen ? "block" : "none"; arr.textContent = isOpen ? "▾" : "▸"; }
    var api2 = {
      el: wrap, onOpen: null,
      open: function () { isOpen = true; ui.groups = ui.groups || {}; ui.groups[key] = true; saveUi(); apply(); if (api2.onOpen) api2.onOpen(); }
    };
    head.addEventListener("click", function () {
      isOpen = !isOpen; ui.groups = ui.groups || {}; ui.groups[key] = isOpen; saveUi(); apply();
      if (isOpen && api2.onOpen) api2.onOpen();
    });
    build(body); apply();
    wrap.appendChild(head); wrap.appendChild(body);
    return api2;
  }
  // раздел страницы → список «заголовок + узлы»
  function splitSections(pg) {
    var out = [], curr = { title: "", nodes: [] };
    out.push(curr);
    Array.prototype.slice.call(pg.children).forEach(function (n) {
      if (n.className === "fb-sec") { curr = { title: n.textContent, nodes: [] }; out.push(curr); }
      else curr.nodes.push(n);
    });
    return out;
  }
  function secNodes(list, title) {
    for (var i = 0; i < list.length; i++) if (list[i].title === title) return list[i].nodes;
    return [];
  }
  function gp(title, icon, parts, open) {
    return mkGroup(title, icon, function (body) {
      parts.forEach(function (pt) {
        if (pt[0]) body.appendChild(h("div", "fb-sub", pt[0]));
        pt[1].forEach(function (n) { body.appendChild(n); });
      });
    }, open).el;
  }

  function buildRoundGroup(b) {
    var c = h("div", "fb-card");
    c.appendChild(mkKV("Статус раунда", function () { return rt.status || "—"; }));
    c.appendChild(mkKV("Таймер", function () { return roundTimerText(); }));
    c.appendChild(mkKV("Сдвиг часов сервера", function () { return rt.offAt ? Math.round(rt.off) + " мс" : "—"; }));
    b.appendChild(c);
    b.appendChild(h("div", "fb-sub", "Вход в новый раунд"));
    b.appendChild(mkSlider(cfg, "joinLeadMs", "Быстрый режим за … до старта", 0, 3000, 100, function (v) { return v + " мс"; }));
    b.appendChild(mkSlider(cfg, "fastPollMs", "Опрос в быстром режиме", 100, 1000, 50, function (v) { return v + " мс"; }));
    b.appendChild(h("div", "fb-note", "Бот ориентируется на таймер раунда: пока ждёт, спит, за указанное время до старта начинает часто опрашивать сервер и заходит в раунд сразу, как он открылся."));
    b.appendChild(h("div", "fb-sub", "Конец раунда"));
    b.appendChild(mkToggle(cfg, "autoContinue", "Авто-«Продолжить»", "Нажимает кнопку на экране итогов с лидерами"));
    b.appendChild(mkToggle(cfg, "contBotOnly", "Только когда бот запущен", "Выключи — и экран итогов будет закрываться и при ручной игре"));
    b.appendChild(mkSlider(cfg, "contDelay", "Пауза перед нажатием", 0, 10, 1, function (v) { return v + " с"; }));
    var cc = h("div", "fb-card");
    cc.appendChild(mkKV("Статус", function () { return contInfo; }));
    cc.appendChild(mkKV("Нажато за сессию", function () { return stats.continues; }));
    cc.appendChild(mkKV("Кнопка запомнена", function () { return cfg.contSel ? "да" : "нет (ищу по тексту)"; }));
    b.appendChild(cc);
    b.appendChild(mkBtn("🎯 Запомнить кнопку «Продолжить»", function () { startContLearn(); }));
    b.appendChild(mkBtn("🔍 Что видит бот на экране итогов", function () { contDiag(); notify("Диагностика — в Логе", "info"); showTab("log"); }));
    b.appendChild(mkBtn("🧹 Забыть запомненную кнопку", function () { cfg.contSel = null; saveCfg(); notify("Кнопка забыта", "ok"); updateUI(); }));
  }

  // ---------- вкладка «Макросы» ----------
  var macBodyEl = null, macLiveEl = null, macBarEl = null, macConfirm = null;
  var STATE_ICON = { wait: "○", run: "▶", ok: "✓", skip: "–", fail: "✕" };
  function optLabel(opts, v) { for (var i = 0; i < opts.length; i++) if (String(opts[i][0]) === String(v)) return opts[i][1]; return String(v); }
  function stepSummary(st) {
    var p = st.p || {};
    if (st.t === "openTask") return optLabel(AD_TARGETS, p.target) + (p.title ? " · «" + p.title + "»" : "");
    if (st.t === "nav") return optLabel(NAV_PRESETS, p.route);
    if (st.t === "questAds") return p.claim === "no" ? "награду не забирать" : "и забрать награду";
    if (st.t === "ticketAds") return p.stopAt > 0 ? "до " + p.stopAt + " билетов" : "до дневного лимита";
    if (st.t === "harvest") return p.keep > 0 ? "оставить " + p.keep + " 🎟" : "пока есть билеты";
    if (st.t === "speed") return SPEED_LABELS[p.mode] || p.mode;
    if (st.t === "wait") return p.sec + " с";
    if (st.t === "say") return p.text || "";
    return "";
  }
  function chipBtn(text, fn, on) {
    var b = h("button", "fb-chipbtn" + (on ? " sel" : ""), text);
    b.addEventListener("click", function (e) { if (e && e.stopPropagation) e.stopPropagation(); fn(); });
    return b;
  }
  function miniRow(list) { var r = h("div", "fb-mini"); list.forEach(function (b) { r.appendChild(b); }); return r; }
  function macField(label, inp) { var w = h("div"); w.appendChild(h("div", "fb-fl", label)); w.appendChild(inp); return w; }
  function macInput(type, value, onChange) {
    var i = h("input", "fb-inp"); i.type = type; i.value = value;
    i.addEventListener("change", function () { onChange(i.value); });
    return i;
  }
  function macSelect(opts, value, onChange) {
    var s = h("select", "fb-sel");
    opts.forEach(function (o) { var op = h("option", null, o[1]); op.value = o[0]; s.appendChild(op); });
    s.value = value;
    s.addEventListener("change", function () { onChange(s.value); });
    return s;
  }
  function renderRunCard() {
    var c = h("div", "fb-card fb-run");
    c.appendChild(h("div", "fb-rt", "▶ " + mac.name + (mac.loop > 1 ? " · круг " + mac.loop : "")));
    var bar = h("div", "fb-bar"); macBarEl = h("i"); bar.appendChild(macBarEl); c.appendChild(bar);
    mac.steps.forEach(function (st, i) {
      var state = mac.states[i] || "wait", d = STEP_DEFS[st.t];
      var row = h("div", "fb-step " + state);
      row.appendChild(h("span", "ic", STATE_ICON[state]));
      row.appendChild(h("span", "tx", d.icon + " " + d.label + " — " + stepSummary(st)));
      c.appendChild(row);
    });
    macLiveEl = h("div", "fb-note", macLiveInfo()); c.appendChild(macLiveEl);
    var stop = h("button", "fb-go run", "■ ОСТАНОВИТЬ");
    stop.addEventListener("click", function () { stopMacro(); });
    c.appendChild(stop);
    return c;
  }
  function renderMacroCard(m) {
    var card = h("div", "fb-card"), run = mac.running === m.id;
    var head = h("div", "fb-mhead");
    head.appendChild(h("div", "fb-rt", (run ? "▶ " : "") + m.name));
    var fav = h("button", "fb-star" + (m.fav ? " on" : ""), m.fav ? "★" : "☆");
    fav.addEventListener("click", function () { m.fav = !m.fav; saveMacros(); renderMac(); updateUI(); });
    head.appendChild(fav); card.appendChild(head);
    var flow = h("div", "fb-flow");
    m.steps.forEach(function (st, i) {
      if (i) flow.appendChild(h("span", "ar", "→"));
      flow.appendChild(h("span", "st" + (st.off ? " off" : ""), STEP_DEFS[st.t].icon + (st.t === "openTask" && st.p.target > 0 ? " " + st.p.target : "")));
    });
    if (!m.steps.length) flow.appendChild(h("span", "ar", "нет шагов — нажми «Править»"));
    card.appendChild(flow);
    var info = [m.repeat === 0 ? "повтор ∞" : "повторов " + m.repeat];
    if (m.at) info.push("⏰ " + m.at);
    if (m.last) info.push("прошлый: " + m.last.text);
    card.appendChild(h("div", "fb-note", info.join(" · ")));
    card.appendChild(miniRow([
      run ? chipBtn("■ Стоп", function () { stopMacro(); }, true) : chipBtn("▶ Запустить", function () { runMacro(m); }, true),
      chipBtn(mac.edit === m.id ? "✓ Готово" : "✎ Править", function () { mac.edit = mac.edit === m.id ? null : m.id; saveMacros(); renderMac(); }),
      chipBtn("⧉", function () { var c = cloneMacro(m); c.id = macId(); c.name = m.name + " (копия)"; c.at = ""; macros.push(c); saveMacros(); renderMac(); }),
      chipBtn("📋", function () { exportMacro(m); }),
      chipBtn(macConfirm === m.id ? "Точно удалить?" : "🗑", function () {
        if (mac.running === m.id) { notify("Сначала останови макрос", "warn"); return; }
        if (macConfirm !== m.id) { macConfirm = m.id; renderMac(); setTimeout(function () { if (macConfirm === m.id) { macConfirm = null; renderMac(); } }, 3000); return; }
        macros = macros.filter(function (x) { return x.id !== m.id; }); macConfirm = null; saveMacros(); renderMac(); updateUI();
      })
    ]));
    if (mac.edit === m.id) card.appendChild(renderEditor(m));
    return card;
  }
  function renderEditor(m) {
    var box = h("div", "fb-editor");
    box.appendChild(macField("Название", macInput("text", m.name, function (v) { m.name = v || "Макрос"; saveMacros(); renderMac(); updateUI(); })));
    box.appendChild(macField("Повторов (0 = бесконечно)", macInput("number", String(m.repeat), function (v) { m.repeat = Math.max(0, parseInt(v, 10) || 0); saveMacros(); renderMac(); })));
    box.appendChild(macField("Запускать каждый день в (пусто = вручную; приложение должно быть открыто)", macInput("time", m.at || "", function (v) { m.at = v; m.lastDay = ""; saveMacros(); renderMac(); })));
    box.appendChild(miniRow([chipBtn("При ошибке шага: " + (m.onFail === "stop" ? "остановить" : "идти дальше"), function () { m.onFail = m.onFail === "stop" ? "next" : "stop"; saveMacros(); renderMac(); })]));
    box.appendChild(h("div", "fb-sub", "Шаги по порядку"));
    m.steps.forEach(function (st, i) {
      var d = STEP_DEFS[st.t], row = h("div", "fb-srow" + (st.off ? " off" : ""));
      row.appendChild(h("b", null, (i + 1) + ". " + d.icon + " " + d.label));
      row.appendChild(h("div", "fb-note", stepSummary(st)));
      function move(to) { if (to < 0 || to >= m.steps.length) return; var t = m.steps[to]; m.steps[to] = m.steps[i]; m.steps[i] = t; saveMacros(); renderMac(); }
      row.appendChild(miniRow([
        chipBtn(st.off ? "○ выключен" : "● включён", function () { st.off = !st.off; saveMacros(); renderMac(); }, !st.off),
        chipBtn("▲", function () { move(i - 1); }), chipBtn("▼", function () { move(i + 1); }),
        chipBtn("⧉", function () { m.steps.splice(i + 1, 0, cloneMacro(st)); saveMacros(); renderMac(); }),
        chipBtn("✕", function () { m.steps.splice(i, 1); saveMacros(); renderMac(); })
      ]));
      d.params.forEach(function (pd) {
        var ctl;
        var set = function (v) { st.p[pd.k] = pd.type === "number" ? Math.max(pd.min != null ? pd.min : 0, Math.min(pd.max != null ? pd.max : 1e9, Number(v) || 0)) : v; saveMacros(); renderMac(); };
        if (pd.type === "select") ctl = macSelect(pd.opts, String(st.p[pd.k]), set);
        else ctl = macInput(pd.type === "number" ? "number" : "text", st.p[pd.k] != null ? String(st.p[pd.k]) : "", set);
        row.appendChild(macField(pd.label, ctl));
      });
      row.appendChild(macField("Если шаг не удался — повторить", macSelect([["0", "не повторять"], ["1", "1 раз"], ["2", "2 раза"], ["3", "3 раза"]], String(st.retries || 0), function (v) { st.retries = Number(v) || 0; saveMacros(); })));
      box.appendChild(row);
    });
    box.appendChild(h("div", "fb-sub", "Добавить шаг"));
    var grid = h("div", "fb-addgrid");
    Object.keys(STEP_DEFS).forEach(function (k) {
      var d = STEP_DEFS[k], b = h("button", "fb-add");
      b.appendChild(h("span", null, d.icon)); b.appendChild(h("small", null, d.label));
      b.addEventListener("click", function () { m.steps.push(S_(k)); m.steps[m.steps.length - 1].retries = 0; saveMacros(); renderMac(); });
      grid.appendChild(b);
    });
    box.appendChild(grid);
    return box;
  }
  var macIoEl = null;
  function exportMacro(m) {
    var c = cloneMacro(m); delete c.id; delete c.last; delete c.lastDay;
    var txt = JSON.stringify(c);
    if (macIoEl) macIoEl.value = txt;
    try { navigator.clipboard.writeText(txt).then(function () { notify("Макрос скопирован в буфер", "ok"); }, function () { notify("Текст макроса — в поле импорта внизу", "info"); }); }
    catch (e) { notify("Текст макроса — в поле импорта внизу", "info"); }
  }
  function importMacro(txt) {
    try {
      var o = JSON.parse(txt), m = normMacro(o);
      if (!m || !m.steps.length) throw new Error("empty");
      m.id = macId(); macros.push(m); saveMacros(); renderMac(); notify("Макрос «" + m.name + "» добавлен", "ok");
    } catch (e) { notify("Это не похоже на макрос", "warn"); }
  }
  function renderMac() {
    if (!macBodyEl) return;
    try {
      macLiveEl = null; macBarEl = null;
      while (macBodyEl.firstChild) macBodyEl.removeChild(macBodyEl.firstChild);
      if (mac.running) macBodyEl.appendChild(renderRunCard());
      macros.forEach(function (m) { macBodyEl.appendChild(renderMacroCard(m)); });
      macBodyEl.appendChild(h("div", "fb-sec", "Добавить макрос"));
      var t = [chipBtn("＋ Пустой", function () { var m = normMacro({ name: "Новый макрос", steps: [] }); macros.push(m); mac.edit = m.id; saveMacros(); renderMac(); }, true)];
      MAC_TEMPLATES.forEach(function (tp) { t.push(chipBtn("＋ " + tp.name, function () { var m = normMacro(cloneMacro(tp)); m.id = macId(); macros.push(m); saveMacros(); renderMac(); notify("Добавлен: " + tp.name, "ok"); })); });
      macBodyEl.appendChild(miniRow(t));
      var imp = h("textarea", "fb-inp"); imp.rows = 2; imp.placeholder = "Вставь текст макроса"; macIoEl = imp;
      macBodyEl.appendChild(macField("Импорт / экспорт", imp));
      macBodyEl.appendChild(miniRow([chipBtn("⬇ Импортировать", function () { importMacro(imp.value); })]));
      if (mac.log.length) {
        macBodyEl.appendChild(h("div", "fb-sec", "Журнал"));
        var lg = h("div", "fb-log");
        mac.log.slice(0, 18).forEach(function (l) { lg.appendChild(h("div", /ошибка/.test(l) ? "e" : (/готово/.test(l) ? "g" : ""), l)); });
        macBodyEl.appendChild(lg);
      }
    } catch (e) { macBodyEl.appendChild(h("div", "fb-chip wait", "⚠ ошибка отрисовки: " + e)); }
  }
  function pageMacros() {
    var p = h("div", "fb-page");
    macBodyEl = h("div");
    p.appendChild(macBodyEl);
    binders.push(function () {
      if (!mac.running) return;
      if (macLiveEl) macLiveEl.textContent = macLiveInfo() + " · шаг идёт " + fmtDur(now() - mac.stepStartedAt);
      if (macBarEl) macBarEl.style.width = Math.round((mac.stepIdx / Math.max(1, mac.total)) * 100) + "%";
    });
    renderMac();
    return p;
  }

  // ---------- настройки HUD ----------
  function pageHud() {
    var p = h("div", "fb-page");
    p.appendChild(mkToggle(cfg, "hudOn", "Показывать HUD на экране", "Маленькая плашка поверх приложения; перетаскивается пальцем", function () { hudRender(true); hudFetch(); }));
    p.appendChild(mkToggle(cfg, "hudCompact", "Компактный вид", "Только значки и числа", function () { hudRender(true); }));
    p.appendChild(mkToggle(cfg, "hudRow", "В одну строку", "Горизонтально вместо столбика", function () { hudRender(true); }));
    p.appendChild(mkToggle(cfg, "hudLock", "Закрепить на месте", "HUD не двигается и не мешает нажатиям", function () { hudRender(true); }));
    p.appendChild(mkSlider(cfg, "hudScale", "Размер", 0.7, 1.6, 0.1, function (v) { return Math.round(v * 100) + "%"; }, function () { hudRender(true); }));
    p.appendChild(mkSlider(cfg, "hudOpacity", "Непрозрачность", 0.35, 1, 0.05, function (v) { return Math.round(v * 100) + "%"; }, function () { hudRender(true); }));
    p.appendChild(miniRow([
      chipBtn("Минимум", function () { setHud(["tickets", "score"]); }),
      chipBtn("Игрок", function () { setHud(["tickets", "score", "ppm", "rank", "round"]); }),
      chipBtn("Кошелёк", function () { setHud(["tickets", "coins", "energy", "fish"]); }),
      chipBtn("Всё", function () { setHud(HUD_ITEMS.map(function (x) { return x[0]; })); }),
      chipBtn("Вернуть на место", function () { cfg.hudPos = null; saveCfg(); hudRender(true); })
    ]));
    p.appendChild(h("div", "fb-sec", "Что показывать"));
    var box = h("div", "fb-chips");
    HUD_ITEMS.forEach(function (it) {
      var b = chipBtn(it[1] + " " + it[2], function () {
        var l = (cfg.hudItems || []).slice(), i = l.indexOf(it[0]);
        if (i >= 0) l.splice(i, 1); else l.push(it[0]);
        setHud(l);
      });
      binders.push(function () { b.classList.toggle("sel", (cfg.hudItems || []).indexOf(it[0]) >= 0); });
      box.appendChild(b);
    });
    p.appendChild(box);
    p.appendChild(h("div", "fb-sec", "Порядок (нажми, чтобы поднять выше)"));
    var ord = h("div", "fb-chips"), sig = "";
    binders.push(function () {
      var s = (cfg.hudItems || []).join(); if (s === sig) return; sig = s;
      while (ord.firstChild) ord.removeChild(ord.firstChild);
      (cfg.hudItems || []).forEach(function (k, i) {
        var it = hudDef(k); if (!it) return;
        ord.appendChild(chipBtn((i + 1) + ". " + it[1] + " " + it[2] + (i ? " ↑" : ""), function () { if (!i) return; var l = cfg.hudItems.slice(); l[i] = l[i - 1]; l[i - 1] = k; setHud(l); }));
      });
    });
    p.appendChild(ord);
    p.appendChild(h("div", "fb-note", "Монеты и энергия берутся из фарма, место — из топа за сутки; такие значения обновляются раз в 30–90 секунд."));
    return p;
  }

  function pageOpt() {
    var p = h("div", "fb-page");
    p.appendChild(mkGroup("Режим экономии", "⚡", function (b) {
      b.appendChild(mkToggle(cfg, "optEnabled", "Оптимизация приложения", "Ускоряет интерфейс Faro. Бот и игровая механика не затрагиваются", function () { applyOpt(); }));
      b.appendChild(mkToggle(cfg, "optOnlyFishing", "Только на рыбалке", "Работает, пока открыта рыбалка; в других разделах всё как обычно", function () { applyOpt(); }));
      b.appendChild(h("div", "fb-sub", "Пресеты"));
      [["Лёгкий", { optEnabled: true, optAnim: true, optBlur: true, optShadows: false, optAnalytics: false, optImg: true, optFps: false }],
       ["Максимальный", { optEnabled: true, optAnim: true, optBlur: true, optShadows: true, optAnalytics: true, optImg: true, optFps: true, fpsCap: 30 }],
       ["Выключить всё", { optEnabled: false }]].forEach(function (pr) {
        b.appendChild(mkBtn(pr[0], function () { Object.assign(cfg, pr[1]); saveCfg(); applyOpt(); updateUI(); notify("Оптимизация: " + pr[0], "ok"); }));
      });
    }, true).el);
    p.appendChild(mkGroup("Что упрощать", "🎛", function (b) {
      b.appendChild(mkToggle(cfg, "optAnim", "Упростить анимации", "Длительность 1 мс вместо отключения: приложение не зависнет в ожидании анимации", function () { applyOpt(); }));
      b.appendChild(mkToggle(cfg, "optBlur", "Убрать размытие", "backdrop-filter у окон и панелей — самая тяжёлая часть интерфейса", function () { applyOpt(); }));
      b.appendChild(mkToggle(cfg, "optShadows", "Убрать тени", "Меняет внешний вид, нагрузку снижает слабо", function () { applyOpt(); }));
      b.appendChild(mkToggle(cfg, "optAnalytics", "Блокировать аналитику", "PostHog, Cloudflare Insights, Google Tag Manager: меньше запросов и фоновой работы", function () { applyOpt(); }));
      b.appendChild(mkToggle(cfg, "optImg", "Картинки без задержек", "Асинхронная декодировка изображений", function () { applyOpt(); }));
      b.appendChild(mkToggle(cfg, "optFps", "Ограничить частоту кадров", "Меньше нагрузка на телефон. Анимации станут менее плавными", function () { applyOpt(); }));
      b.appendChild(mkSlider(cfg, "fpsCap", "Лимит кадров/с", 15, 60, 5, function (v) { return v >= 60 ? "без лимита" : v + " к/с"; }, function () { applyOpt(); }));
    }, true).el);
    p.appendChild(mkGroup("Состояние", "📊", function (b) {
      var c = h("div", "fb-card");
      c.appendChild(mkKV("Режим сейчас", function () { return optWant ? "включён" : "выключен"; }));
      c.appendChild(mkKV("Запросов аналитики заблокировано", function () { return stats.analyticsBlocked; }));
      c.appendChild(mkKV("Ограничение кадров", function () { return optFpsActive ? cfg.fpsCap + " к/с" : "нет"; }));
      b.appendChild(c);
      b.appendChild(h("div", "fb-note", "Чтобы вернуть обычный вид, выключи оптимизацию: стили снимаются сразу. Если что-то в приложении выглядит странно, начни с «Упростить анимации»."));
    }, false).el);
    return p;
  }

  function showTab(id) {
    var wantLog = id === "log";
    id = TAB_MAP[id] || id;
    if (!tabPages[id]) id = "home";
    ui.tab = id; saveUi();
    Object.keys(tabPages).forEach(function (k) {
      tabPages[k].classList.toggle("on", k === id);
      tabBtns[k].classList.toggle("on", k === id);
    });
    if (wantLog && logGrp) { logGrp.open(); try { logGrp.el.scrollIntoView(); } catch (e) {} }
    if (id === "sys") renderLog();
    if (id === "top") lbLoad(false);
    if (id === "events") { evLoad(true); snowRefresh(); }
    if (id === "harvest" && ensureToken() && now() - rt.at > 25000) syncClock();
    updateUI();
  }
  function renderLog() {
    if (!logListEl) return;
    while (logListEl.firstChild) logListEl.removeChild(logListEl.firstChild);
    logBuf.forEach(function (l) {
      var d = h("div", l.err ? "e" : (l.ok ? "g" : ""), l.t + "  " + l.msg);
      logListEl.appendChild(d);
    });
  }
  function uiLog(msg, isErr) {
    var l = { t: new Date().toTimeString().slice(0, 8), msg: msg, err: !!isErr, ok: /^(daily|фарм|задание|колесо|BOMB|вошёл)/.test(msg) };
    logBuf.unshift(l);
    if (logBuf.length > 80) logBuf.pop();
    if (ui.tab === "sys" && logListEl) renderLog();
  }

  // --- сборка окна ---
  function buildUI() {
    var old = document.getElementById("faro-bot-css"); if (old) old.remove();
    var st = document.createElement("style"); st.id = "faro-bot-css"; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

    binders = []; tabBtns = {}; tabPages = {};
    panel = h("div"); panel.id = "faro-bot-panel";
    winEl = h("div", "fb-win");

    var tb = h("div", "fb-title");
    tb.appendChild(h("div", "fb-logo", "🌾"));
    var tt = h("div", "fb-tt"); tt.appendChild(h("b", null, "FaroBot")); tt.appendChild(h("span", "fb-ver", "v" + VERSION));
    tb.appendChild(tt);
    var dot = h("div", "fb-dot"); binders.push(function () { dot.classList.toggle("on", !!cfg.enabled); });
    tb.appendChild(dot);
    var mn = h("button", "fb-x", "–");
    mn.addEventListener("click", function (e) { e.stopPropagation(); ui.collapsed = true; saveUi(); layout(); });
    tb.appendChild(mn);
    winEl.appendChild(tb);

    var body = h("div", "fb-body"), side = h("div", "fb-side"), main = h("div", "fb-main");
    var gm = splitSections(pageGame()), tk = splitSections(pageTickets()), au = splitSections(pageAuto()), st2 = splitSections(pageSet());
    var logPage = pageLog();
    var pages = {};

    // Главная: как была + быстрые настройки и таймер
    pages.home = pageHome();
    var tchip = h("div", "fb-chip", "");
    binders.push(function () {
      if (!cfg.enabled || !rt.at) { tchip.style.display = "none"; return; }
      tchip.style.display = "flex"; tchip.className = "fb-chip"; tchip.textContent = "⏱ " + roundTimerText();
    });
    pages.home.insertBefore(tchip, pages.home.children[2] || null);
    var mchip = h("div", "fb-chip", "");
    binders.push(function () {
      if (!mac.running) { mchip.style.display = "none"; return; }
      mchip.style.display = "flex"; mchip.className = "fb-chip on";
      mchip.textContent = "🧩 «" + mac.name + "» · шаг " + (mac.stepIdx + 1) + "/" + mac.total + " · " + mac.status;
    });
    pages.home.insertBefore(mchip, pages.home.children[2] || null);
    var favBox = h("div", "fb-mini"), favSig = "";
    binders.push(function () {
      var fav = macros.filter(function (m) { return m.fav; });
      var sig = fav.map(function (m) { return m.id + m.name; }).join() + "|" + (mac.running || "");
      if (sig === favSig) return; favSig = sig;
      while (favBox.firstChild) favBox.removeChild(favBox.firstChild);
      fav.forEach(function (m) {
        favBox.appendChild(mac.running === m.id ? chipBtn("■ Стоп «" + m.name + "»", function () { stopMacro(); }, true) : chipBtn("▶ " + m.name, function () { runMacro(m); }, true));
      });
    });
    pages.home.insertBefore(favBox, pages.home.children[3] || null);
    pages.home.appendChild(mkGroup("Быстрые настройки", "⚡", function (b) {
      b.appendChild(mkToggle(cfg, "useBombs", "Бомбы", "Нажимать бомбу, как только она появилась"));
      b.appendChild(mkToggle(cfg, "autoJoin", "Авто-раунды", "Сам заходит в новый раунд"));
      b.appendChild(mkToggle(cfg, "useDouble", "x2 очки", "Использовать при входе, если есть"));
      b.appendChild(mkToggle(cfg, "autoContinue", "Авто-«Продолжить»", "Закрывает экран итогов раунда"));
      b.appendChild(mkToggle(cfg, "smartTickets", "Умные билеты", "Сначала тратит те, что сгорают в 00:00 UTC"));
      b.appendChild(mkToggle(cfg, "optEnabled", "Оптимизация приложения", "Подробнее — на вкладке «Оптим.»", function () { applyOpt(); }));
    }, true).el);

    // Harvest
    var ph = h("div", "fb-page");
    ph.appendChild(gp("Игра", "🌾", [["Скорость хода", secNodes(gm, "Скорость хода")], ["Игра", secNodes(gm, "Игра")], ["Лимиты", secNodes(gm, "Лимиты")]], true));
    ph.appendChild(mkGroup("Раунд и таймер", "⏱", buildRoundGroup, true).el);
    ph.appendChild(gp("Билеты", "🎟", [[null, secNodes(tk, "")], ["Умные билеты", secNodes(tk, "Умные билеты")]], false));
    ph.appendChild(gp("Окупаемость билета", "📈", [[null, secNodes(tk, "Окупаемость билета")]], false));
    pages.harvest = ph;

    pages.macros = pageMacros();
    pages.hud = pageHud();
    pages.top = pageTop();
    pages.events = pageEvents();

    // Награды
    var rn = secNodes(au, "Награды"), sysNodes = secNodes(au, "Система"), runBtn = sysNodes.pop();
    var pr = h("div", "fb-page");
    pr.appendChild(gp("Автоклейм", "🎁", [[null, rn.slice(0, 5).concat(runBtn ? [runBtn] : [])]], true));
    pr.appendChild(gp("Каталог рыб", "🐟", [[null, rn.slice(5, 8)]], false));
    pr.appendChild(gp("Окно «Поздравляем»", "🎉", [[null, rn.slice(8)]], false));
    pages.rewards = pr;

    // Реклама
    var pa = h("div", "fb-page");
    pa.appendChild(gp("Реклама за просмотр", "📺", [[null, secNodes(au, "Реклама")]], true));
    pa.appendChild(gp("Закрытие рекламы", "✖", [[null, secNodes(au, "Закрытие рекламы")]], false));
    pa.appendChild(gp("Блок рекламы", "🚫", [[null, secNodes(au, "Блок рекламы")]], false));
    pa.appendChild(gp("Безопасность ссылок", "🔒", [[null, secNodes(au, "Безопасность")]], false));
    pages.ads = pa;

    pages.opt = pageOpt();

    // Система
    var shieldNodes = secNodes(au, "Защита от вылета"), liteNode = shieldNodes.pop();
    var ps = h("div", "fb-page");
    ps.appendChild(gp("Система", "⚙", [[null, (liteNode ? [liteNode] : []).concat(sysNodes)]], true));
    ps.appendChild(gp("Фон и сворачивание", "🌙", [[null, secNodes(au, "Фон и сворачивание")]], false));
    ps.appendChild(gp("Защита от вылета", "🛡", [[null, shieldNodes]], false));
    ps.appendChild(gp("Внешний вид", "🎨", [[null, secNodes(st2, "Цвет интерфейса")]], false));
    ps.appendChild(gp("Поведение", "🧭", [[null, secNodes(st2, "Поведение")]], false));
    ps.appendChild(gp("Данные", "💾", [[null, secNodes(st2, "Данные")]], false));
    logGrp = mkGroup("Лог", "📜", function (b) { Array.prototype.slice.call(logPage.children).forEach(function (n) { b.appendChild(n); }); }, false);
    logGrp.onOpen = function () { renderLog(); };
    ps.appendChild(logGrp.el);
    pages.sys = ps;

    TABS.forEach(function (t) {
      var b = h("button", "fb-tab"); b.appendChild(h("span", null, t[1])); b.appendChild(document.createTextNode(t[2]));
      b.addEventListener("click", function () { showTab(t[0]); });
      side.appendChild(b); tabBtns[t[0]] = b;
      var pg = pages[t[0]]; main.appendChild(pg); tabPages[t[0]] = pg;
    });
    body.appendChild(side); body.appendChild(main); winEl.appendChild(body);

    if (!splashDone) {
      var sp = h("div", "fb-splash");
      sp.appendChild(h("div", "fb-logo", "🌾")); sp.appendChild(h("b", null, "FARO BOT"));
      var bar = h("div", "fb-bar"), bi = h("i"); bi.style.width = "0%"; bar.appendChild(bi); sp.appendChild(bar);
      winEl.appendChild(sp);
      setTimeout(function () { bi.style.width = "100%"; }, 40);
      setTimeout(function () { sp.style.opacity = "0"; setTimeout(function () { try { sp.remove(); } catch (e) {} }, 450); }, 950);
      splashDone = true;
    }

    bubbleEl = h("div", "fb-bubble", "🌾");
    panel.appendChild(bubbleEl); panel.appendChild(winEl);
    document.body.appendChild(panel);
    applyAccent();

    // перетаскивание за заголовок и за иконку
    var drag = null, moved = false;
    function down(ev) { var p = ev.touches ? ev.touches[0] : ev; var r = panel.getBoundingClientRect(); drag = { dx: p.clientX - r.left, dy: p.clientY - r.top }; moved = false; }
    function move(ev) {
      if (!drag) return;
      var p = ev.touches ? ev.touches[0] : ev; moved = true;
      ui.x = Math.max(0, Math.min(window.innerWidth - 56, p.clientX - drag.dx));
      ui.y = Math.max(0, Math.min(window.innerHeight - 56, p.clientY - drag.dy));
      layout(); if (ev.cancelable) ev.preventDefault();
    }
    function up() { if (drag && moved) saveUi(); drag = null; }
    tb.addEventListener("touchstart", down, { passive: true }); tb.addEventListener("mousedown", down);
    bubbleEl.addEventListener("touchstart", down, { passive: true }); bubbleEl.addEventListener("mousedown", down);
    document.addEventListener("touchmove", move, { passive: false }); document.addEventListener("mousemove", move);
    document.addEventListener("touchend", up); document.addEventListener("mouseup", up);
    bubbleEl.addEventListener("click", function () { if (moved) return; ui.collapsed = false; saveUi(); layout(); });

    showTab(ui.tab);
    layout();
  }

  function layout() {
    if (!panel) return;
    if (ui.x == null) { panel.style.right = "8px"; panel.style.bottom = "80px"; panel.style.left = ""; panel.style.top = ""; }
    else { panel.style.left = ui.x + "px"; panel.style.top = ui.y + "px"; panel.style.right = ""; panel.style.bottom = ""; }
    winEl.style.display = ui.collapsed ? "none" : "flex";
    bubbleEl.style.display = ui.collapsed ? "flex" : "none";
    winEl.style.zoom = ui.scale || 1;
  }

  function ensureUI() {
    if (!document.body) return;
    if (panel && document.body.contains(panel)) return;
    buildUI();
  }

  function fmtDur(ms) {
    ms = Math.max(0, ms);
    var s = Math.floor(ms / 1000), hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); s = s % 60;
    return (hh ? hh + "ч " : "") + (hh || m ? m + "м " : "") + s + "с";
  }

  function updateUI() {
    try {
      if (inFishing()) { if (panel) panel.style.display = "none"; return; }
      if (panel && panel.style.display === "none") panel.style.display = "";
      ensureUI();
      if (!panel) return;
      for (var i = 0; i < binders.length; i++) binders[i]();
      if (bubbleEl) bubbleEl.classList.toggle("run", !!cfg.enabled);
    } catch (e) {}
  }

  // ---------- публичный API ----------
  var api = {
    version: VERSION,
    cfg: cfg,
    stats: stats,
    start: function () {
      ensureUI();
      stopFlag = false; cfg.enabled = true;
      stats.moves = 0; stats.bombs = 0; stats.points = 0; stats.best = 0; stats.startedAt = now(); paceBuf = [];
      failStreak = 0; errStreak = 0; lastProgress = now(); stuckResets = 0;
      joinBlockedUntil = 0; refetchAfterBlock = false; gateActive = false; gateRefetchAt = 0; waitReason = "";
      extra.daily = extra.farm = extra.tasks = extra.wheel = 0;
      try { localStorage.setItem("faroBot:run", "1"); } catch (e) {}
      ensureToken(); lockScreen(); if (cfg.keepAlive) startKeepAlive();
      syncClock();
      if (!tick) tick = setInterval(onTick, 15000);
      log("START v" + VERSION + " · скорость: " + cfg.speed); notify("FaroBot запущен", "ok");
      updateUI();
      schedule(200);
      runExtras();
      return "started";
    },
    stop: function () {
      stopFlag = true; cfg.enabled = false;
      if (timer) clearTimeout(timer); timer = null;
      busy = false;
      try { localStorage.setItem("faroBot:run", "0"); } catch (e) {}
      unlockScreen(); stopKeepAlive();
      log("STOP"); notify("FaroBot остановлен", "warn");
      updateUI();
      return "stopped";
    },
    status: function () {
      return {
        version: VERSION, enabled: cfg.enabled, busy: busy, speed: cfg.speed, hasToken: !!ensureToken(),
        round: lastHarvest && lastHarvest.round && lastHarvest.round.status,
        score: lastHarvest && lastHarvest.entry && lastHarvest.entry.score,
        ads: { on: cfg.autoAds, info: adsInfo, progress: adsProgress() },
        stats: stats, margin: margin, fallMs: fallMs, lastError: lastError,
      };
    },
    speed: function (mode) {
      if (!SPEEDS[mode]) return "safe | normal | fast";
      cfg.speed = mode; Object.assign(cfg, SPEEDS[mode]); saveCfg(); updateUI();
      return mode;
    },
    set: function (opts) { Object.assign(cfg, opts); saveCfg(); updateUI(); return cfg; },
    extras: function () { extra.daily = extra.farm = extra.tasks = extra.wheel = 0; var was = cfg.enabled; cfg.enabled = true; return runExtras().then(function () { cfg.enabled = was; }); },
    refreshSession: refreshSession,
    scanAds: function () { return scanAll(); },
    roi: function () { return roiStats(); },
    history: function () { return hist.slice(); },
    forecast: function () { return forecastFor(lbCache[lb.type] || lb.view); },
    events: function () { return evs; },
    catalog: function () { extra.catalog = 0; return doCatalog(); },
    hud: function () { return { on: cfg.hudOn, items: cfg.hudItems, data: hudData }; },
    macro: {
      list: function () { return macros.map(function (m) { return { id: m.id, name: m.name, steps: m.steps.length }; }); },
      run: function (idOrName) { var m = macros.filter(function (x) { return x.id === idOrName || x.name === idOrName; })[0]; return m ? runMacro(m) : Promise.resolve("not found"); },
      stop: stopMacro, state: function () { return mac; }
    },
    timer: function () { return { rt: rt, text: roundTimerText(), idleDelay: idleDelay, nextPoll: nextPollDelay() }; },
    opt: function () { return { want: optWant, css: optLastCss, fpsActive: optFpsActive }; },
    snow: function () { return { data: snow.data, info: snow.info, cool: snow.coolMs, tap: cfg.snowTap }; },
    revealTick: function () { return revealTick(); },
    claimTimed: function () { extra.timed = 0; return doTimed(); },
    blockAds: function (on) { cfg.blockAds = !!on; saveCfg(); if (on) startAdBlock(); else stopAdBlock(); updateUI(); return cfg.blockAds; },
    show: function () { ui.collapsed = false; saveUi(); layout(); },
    hide: function () { ui.collapsed = true; saveUi(); layout(); },
  };

  window.__FARO_BOT__ = api;
  ensureUI();
  setInterval(updateUI, 1000);
  console.log("%c" + TAG + " v" + VERSION + " готов — панель справа, START на ней", "color:#6f6;font-weight:bold");

  // автопродолжение, если скрипт запущен заново (после перезагрузки страницы)
  try {
    if (cfg.autoResume && localStorage.getItem("faroBot:run") === "1") {
      setTimeout(function () { if (!cfg.enabled) { log("автопродолжение"); api.start(); } }, 2500);
    }
  } catch (e) {}
})();
