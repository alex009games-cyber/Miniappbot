// ==UserScript==
// @name         Tower War — Full Tactical Assistant v3
// @namespace    https://github.com/alex009games-cyber/TelegramScriptMenu
// @version      3.0.0
// @description  Разведка боя, авто-свайпы, запись/повтор макроса, авто-сбор наград, профиль/экономика. Read-only перехват API.
// @author       YourName
// @match        *://towerwar.xyz/*
// @match        *://*.towerwar.xyz/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';
    if (window.__TW_ASSIST_V3__) return;
    window.__TW_ASSIST_V3__ = true;

    const STORAGE_KEY = 'tw_assist_v3';
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const now = () => Date.now();

    // ==================== СОСТОЯНИЕ ====================
    const intel = { battle: null, profile: null, session: null, social: null, speed: null, pass: null, clanMine: null };
    const apiLog = [];
    const MAX_LOG = 100;

    const bot = {
        running: false,
        timer: null,
        mode: 'tap',            // tap | swipe | macro
        points: [],             // [{x,y}] в долях canvas
        intervalMs: 260,
        holdMs: 60,
        swipeSteps: 8,
        eventType: 'all',
        stepIndex: 0,
        // запись макроса
        recording: false,
        playing: false,
        macro: [],              // [{type, x, y, t}]
        playTimer: null,
        // авто-сбор
        autoCollect: false,
        collectTimer: null,
        autoRestart: false,
        restartTimer: null,
        seenClick: new WeakSet(),
    };

    // UI
    let uiRoot = null, uiShadow = null, fabEl = null, panelEl = null;
    let panelOpen = false, activeTab = 'battle';
    let toastEl = null, toastTimer = null;
    let pickMode = false;

    const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
    const XHRProto = XMLHttpRequest.prototype;
    const nativeXhrOpen = XHRProto.open;
    const nativeXhrSend = XHRProto.send;

    // ==================== ПЕРЕХВАТ ====================
    function processResponse(url, status, text) {
        if (!url || !url.includes('/api/')) return;
        let data = null;
        try { data = JSON.parse(text); } catch (_) {}

        apiLog.push({ ts: now(), url: url.replace(/^https?:\/\/[^/]+/, ''), status, body: text ? text.slice(0, 1200) : '' });
        if (apiLog.length > MAX_LOG) apiLog.shift();

        if (data) {
            try {
                if (url.includes('/api/battles') && !url.includes('/finish') && !url.includes('/exit') && data.snapshot) {
                    intel.battle = data;
                } else if (url.includes('/api/profiles/')) {
                    intel.profile = data;
                } else if (url.includes('/api/session')) {
                    if (data.player) intel.session = data.player;
                } else if (url.includes('/api/social')) {
                    intel.social = data;
                } else if (url.endsWith('/api/speed')) {
                    intel.speed = data;
                } else if (url.endsWith('/api/pass')) {
                    intel.pass = data;
                } else if (url.includes('/api/clans?')) {
                    if (data.mine) intel.clanMine = data.mine;
                }
            } catch (_) {}
        }
        if (panelOpen) renderPanel();
    }

    if (nativeFetch) {
        window.fetch = async function (input, init) {
            const res = await nativeFetch(input, init);
            try {
                const url = typeof input === 'string' ? input : (input && input.url) || '';
                if (url.includes('/api/')) {
                    const clone = res.clone();
                    clone.text().then((txt) => processResponse(url, res.status, txt)).catch(() => {});
                }
            } catch (_) {}
            return res;
        };
    }

    XHRProto.open = function (method, url) {
        this.__twUrl = url;
        return nativeXhrOpen.apply(this, arguments);
    };
    XHRProto.send = function () {
        this.addEventListener('loadend', () => {
            try {
                if (this.__twUrl && this.__twUrl.includes('/api/')) {
                    processResponse(this.__twUrl, this.status, this.responseText || '');
                }
            } catch (_) {}
        });
        return nativeXhrSend.apply(this, arguments);
    };

    // ==================== CANVAS / ВВОД ====================
    function getMainCanvas() {
        const list = Array.from(document.querySelectorAll('canvas'));
        if (!list.length) return null;
        list.sort((a, b) => {
            const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
            return rb.width * rb.height - ra.width * ra.height;
        });
        return list[0];
    }

    function ratioToPx(rx, ry) {
        const c = getMainCanvas();
        const r = c ? c.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
        return { x: r.left + r.width * rx, y: r.top + r.height * ry, target: c || document.body };
    }

    function pxToRatio(x, y) {
        const c = getMainCanvas();
        if (!c) return { x: x / innerWidth, y: y / innerHeight };
        const r = c.getBoundingClientRect();
        return {
            x: Math.max(0.01, Math.min(0.99, (x - r.left) / r.width)),
            y: Math.max(0.01, Math.min(0.99, (y - r.top) / r.height)),
        };
    }

    function dispatch(target, type, x, y, down) {
        if (!target) return;
        const mode = bot.eventType;
        if (mode === 'pointer' || mode === 'all') {
            try {
                target.dispatchEvent(new PointerEvent(type, {
                    bubbles: true, cancelable: true, composed: true, view: window,
                    clientX: x, clientY: y, screenX: x, screenY: y,
                    pointerId: 1, pointerType: 'touch', isPrimary: true,
                    button: 0, buttons: down ? 1 : 0,
                }));
            } catch (_) {}
        }
        if (mode === 'mouse' || mode === 'all') {
            try {
                const mt = type === 'pointerdown' ? 'mousedown' : type === 'pointerup' ? 'mouseup' : 'mousemove';
                target.dispatchEvent(new MouseEvent(mt, {
                    bubbles: true, cancelable: true, composed: true, view: window,
                    clientX: x, clientY: y, button: 0, buttons: down ? 1 : 0,
                }));
            } catch (_) {}
        }
        if (mode === 'touch' || mode === 'all') {
            try {
                if (typeof TouchEvent !== 'undefined' && typeof Touch !== 'undefined') {
                    const tt = type === 'pointerdown' ? 'touchstart' : type === 'pointerup' ? 'touchend' : 'touchmove';
                    const t = new Touch({ identifier: 1, target, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY });
                    target.dispatchEvent(new TouchEvent(tt, {
                        bubbles: true, cancelable: true, composed: true,
                        touches: tt === 'touchend' ? [] : [t],
                        targetTouches: tt === 'touchend' ? [] : [t],
                        changedTouches: [t],
                    }));
                }
            } catch (_) {}
        }
    }

    async function tapPoint(p) {
        const { x, y, target } = ratioToPx(p.x, p.y);
        dispatch(target, 'pointerdown', x, y, true);
        if (bot.holdMs > 0) await sleep(bot.holdMs);
        dispatch(target, 'pointerup', x, y, false);
    }

    async function swipePoints(a, b) {
        const pa = ratioToPx(a.x, a.y);
        const pb = ratioToPx(b.x, b.y);
        dispatch(pa.target, 'pointerdown', pa.x, pa.y, true);
        const steps = Math.max(2, bot.swipeSteps);
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const x = pa.x + (pb.x - pa.x) * t;
            const y = pa.y + (pb.y - pa.y) * t;
            dispatch(pa.target, 'pointermove', x, y, true);
            await sleep(16);
        }
        await sleep(30);
        dispatch(pa.target, 'pointerup', pb.x, pb.y, false);
    }

    async function botTick() {
        if (!bot.running) return;
        if (document.visibilityState === 'hidden') {
            bot.timer = setTimeout(botTick, 500);
            return;
        }

        if (bot.mode === 'swipe' && bot.points.length >= 2) {
            const a = bot.points[bot.stepIndex % bot.points.length];
            const b = bot.points[(bot.stepIndex + 1) % bot.points.length];
            bot.stepIndex = (bot.stepIndex + 1) % bot.points.length;
            await swipePoints(a, b);
        } else if (bot.points.length) {
            const p = bot.points[bot.stepIndex % bot.points.length];
            bot.stepIndex = (bot.stepIndex + 1) % bot.points.length;
            await tapPoint(p);
        } else {
            const c = getMainCanvas();
            if (c) {
                const r = c.getBoundingClientRect();
                const x = r.left + r.width * 0.5;
                const y = r.top + r.height * 0.5;
                dispatch(c, 'pointerdown', x, y, true);
                await sleep(bot.holdMs);
                dispatch(c, 'pointerup', x, y, false);
            }
        }

        if (bot.running) bot.timer = setTimeout(botTick, Math.max(40, bot.intervalMs));
    }

    function startBot() {
        if (bot.running) return;
        bot.running = true;
        bot.stepIndex = 0;
        toast('Авто-режим запущен');
        botTick();
        if (panelOpen) renderPanel();
    }
    function stopBot() {
        bot.running = false;
        if (bot.timer) { clearTimeout(bot.timer); bot.timer = null; }
        toast('Авто-режим остановлен');
        if (panelOpen) renderPanel();
    }

    // Выбор точки на canvas
    function onPick(e) {
        if (!pickMode) return;
        const c = getMainCanvas();
        if (!c) return;
        if (!c.contains(e.target) && e.target !== c) return;
        e.preventDefault();
        e.stopPropagation();
        const p = pxToRatio(e.clientX, e.clientY);
        bot.points.push(p);
        toast(`Точка добавлена (${Math.round(p.x * 100)}%, ${Math.round(p.y * 100)}%)`);
        if (panelOpen) renderPanel();
    }
    window.addEventListener('pointerdown', onPick, true);

    // ==================== ЗАПИСЬ МАКРОСА ====================
    let recStart = 0;
    let recLastMove = 0;

    function onRecord(e) {
        if (!bot.recording || bot.playing) return;
        const c = getMainCanvas();
        if (!c) return;
        if (!c.contains(e.target) && e.target !== c) return;
        if (e.type === 'pointermove' && now() - recLastMove < 25) return;
        if (e.type === 'pointermove') recLastMove = now();
        const p = pxToRatio(e.clientX, e.clientY);
        bot.macro.push({ type: e.type, x: p.x, y: p.y, t: now() - recStart });
    }

    ['pointerdown', 'pointermove', 'pointerup'].forEach((ev) => {
        window.addEventListener(ev, onRecord, true);
    });

    function startRecord() {
        bot.macro = [];
        bot.recording = true;
        bot.playing = false;
        recStart = now();
        toast('Запись макроса…');
        if (panelOpen) renderPanel();
    }
    function stopRecord() {
        bot.recording = false;
        toast(`Запись остановлена (${bot.macro.length} событий)`);
        if (panelOpen) renderPanel();
    }

    async function playMacro() {
        if (!bot.macro.length) { toast('Макрос пуст'); return; }
        bot.playing = true;
        bot.running = false;
        const list = bot.macro.slice();
        let prevT = 0;
        for (const ev of list) {
            const wait = Math.max(0, ev.t - prevT);
            prevT = ev.t;
            if (wait > 0) await sleep(wait);
            const c = getMainCanvas();
            if (!c) break;
            const { x, y } = ratioToPx(ev.x, ev.y);
            if (ev.type === 'pointerdown') dispatch(c, 'pointerdown', x, y, true);
            else if (ev.type === 'pointermove') dispatch(c, 'pointermove', x, y, true);
            else if (ev.type === 'pointerup') dispatch(c, 'pointerup', x, y, false);
        }
        bot.playing = false;
        toast('Макрос воспроизведён');
        if (panelOpen) renderPanel();
    }

    // ==================== АВТО-СБОР НАГРАД ====================
    const SAFE_TEXTS = [
        'забрать', 'получить', 'открыть', 'claim', 'collect', 'check-in', 'отметиться',
        'daily', 'бесплатно', 'free', 'открыть бесплатно', 'забрать награду', 'получить награду',
    ];
    const BAD_TEXTS = ['купить', 'buy', 'улучшить', 'upgrade', 'прокачать', 'исследовать', 'research', 'ускорить', 'speed'];

    function isVisible(el) {
        if (!el || !el.isConnected) return false;
        try {
            const s = getComputedStyle(el);
            if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity || '1') < 0.05) return false;
            const r = el.getBoundingClientRect();
            return r.width > 6 && r.height > 6 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
        } catch (_) { return false; }
    }

    function scanAndClickSafe() {
        if (!bot.autoCollect || bot.recording || bot.playing) return;
        const candidates = Array.from(document.querySelectorAll('button, [role="button"], div, span'));
        for (const el of candidates) {
            if (!isVisible(el)) continue;
            if (el.closest('#tw-assist-root')) continue;
            if (bot.seenClick.has(el)) continue;
            const txt = (el.textContent || '').trim().toLowerCase();
            if (!txt || txt.length > 40) continue;
            if (BAD_TEXTS.some((b) => txt.includes(b))) continue;
            if (!SAFE_TEXTS.some((s) => txt.includes(s))) continue;
            const r = el.getBoundingClientRect();
            if (r.width > innerWidth * 0.9 && r.height > innerHeight * 0.9) continue;
            bot.seenClick.add(el);
            try { el.click(); } catch (_) {}
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            const c = getMainCanvas();
            if (c) {
                dispatch(c, 'pointerdown', x, y, true);
                dispatch(c, 'pointerup', x, y, false);
            }
        }
    }

    function startAutoCollect() {
        if (bot.autoCollect) return;
        bot.autoCollect = true;
        bot.collectTimer = setInterval(scanAndClickSafe, 2500);
        toast('Авто-сбор наград включён');
        if (panelOpen) renderPanel();
    }
    function stopAutoCollect() {
        bot.autoCollect = false;
        if (bot.collectTimer) { clearInterval(bot.collectTimer); bot.collectTimer = null; }
        toast('Авто-сбор наград выключен');
        if (panelOpen) renderPanel();
    }

    // ==================== АВТО-РЕСТАРТ БОЯ ====================
    const RESTART_TEXTS = ['в бой', 'далее', 'продолжить', 'next', 'battle', 'играть', 'повторить', 'снова'];
    function scanAndRestart() {
        if (!bot.autoRestart) return;
        const candidates = Array.from(document.querySelectorAll('button, [role="button"], div'));
        for (const el of candidates) {
            if (!isVisible(el)) continue;
            if (el.closest('#tw-assist-root')) continue;
            const txt = (el.textContent || '').trim().toLowerCase();
            if (!txt || txt.length > 30) continue;
            if (!RESTART_TEXTS.some((s) => txt.includes(s))) continue;
            if (BAD_TEXTS.some((b) => txt.includes(b))) continue;
            const r = el.getBoundingClientRect();
            if (r.width > innerWidth * 0.9 && r.height > innerHeight * 0.9) continue;
            if (bot.seenClick.has(el)) continue;
            bot.seenClick.add(el);
            try { el.click(); } catch (_) {}
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            const c = getMainCanvas();
            if (c) {
                dispatch(c, 'pointerdown', x, y, true);
                dispatch(c, 'pointerup', x, y, false);
            }
            break;
        }
    }
    function startAutoRestart() {
        if (bot.autoRestart) return;
        bot.autoRestart = true;
        bot.restartTimer = setInterval(scanAndRestart, 1800);
        toast('Авто-рестарт боя включён');
        if (panelOpen) renderPanel();
    }
    function stopAutoRestart() {
        bot.autoRestart = false;
        if (bot.restartTimer) { clearInterval(bot.restartTimer); bot.restartTimer = null; }
        toast('Авто-рестарт выключен');
        if (panelOpen) renderPanel();
    }

    // ==================== UI ====================
    function mk(tag, styles, text, onClick) {
        const el = document.createElement(tag);
        if (styles) Object.assign(el.style, styles);
        if (text !== undefined && text !== null) el.textContent = text;
        if (onClick) el.addEventListener('click', onClick);
        return el;
    }
    function toast(msg) {
        if (!uiShadow) return;
        if (!toastEl) {
            toastEl = mk('div', {
                position: 'fixed', left: '50%', top: '14px', transform: 'translateX(-50%)',
                zIndex: '2147483647', background: 'rgba(20,18,28,.95)', color: '#fff',
                padding: '8px 14px', borderRadius: '10px', fontSize: '12px',
                fontFamily: 'system-ui, sans-serif', boxShadow: '0 4px 14px rgba(0,0,0,.5)',
                pointerEvents: 'none', opacity: '0', transition: 'opacity .2s linear',
                maxWidth: '85vw', textAlign: 'center',
            });
            uiShadow.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.style.opacity = '1';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { if (toastEl) toastEl.style.opacity = '0'; }, 2200);
    }
    function btnStyle(active, danger) {
        return {
            flex: '1', padding: '7px 6px', borderRadius: '9px',
            border: '1px solid ' + (active ? '#00d2ff' : 'rgba(255,255,255,.14)'),
            background: danger ? 'rgba(179,38,30,.35)' : (active ? 'rgba(103,80,164,.85)' : 'rgba(255,255,255,.06)'),
            color: '#fff', fontSize: '11px', fontWeight: active ? '600' : '400',
            cursor: 'pointer', fontFamily: 'system-ui, sans-serif', textAlign: 'center',
            boxSizing: 'border-box',
        };
    }

    function createUi() {
        if (uiRoot) return;
        uiRoot = document.createElement('div');
        uiRoot.id = 'tw-assist-root';
        Object.assign(uiRoot.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483000' });
        document.documentElement.appendChild(uiRoot);
        uiShadow = uiRoot.attachShadow({ mode: 'open' });

        fabEl = mk('button', {
            position: 'fixed', right: '16px', bottom: '84px', width: '54px', height: '54px',
            borderRadius: '16px', border: 'none',
            background: 'linear-gradient(135deg, #6750A4, #00d2ff)', color: '#fff', fontSize: '23px',
            boxShadow: '0 0 18px rgba(0,210,255,.55), 0 4px 14px rgba(0,0,0,.5)',
            cursor: 'pointer', pointerEvents: 'auto', zIndex: '2147483001',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
        }, '⚔️', () => { panelOpen = !panelOpen; renderPanel(); });
        uiShadow.appendChild(fabEl);
    }

    function createPanel() {
        panelEl = mk('div', {
            position: 'fixed', right: '12px', bottom: '146px',
            width: 'min(360px, calc(100vw - 24px))', maxHeight: '76vh',
            background: 'linear-gradient(180deg, #15131c 0%, #1d1b25 100%)',
            color: '#E6E0E9', borderRadius: '16px',
            boxShadow: '0 0 24px rgba(103,80,164,.35), 0 10px 30px rgba(0,0,0,.6)',
            border: '1px solid rgba(0,210,255,.25)', display: 'flex', flexDirection: 'column',
            overflow: 'hidden', pointerEvents: 'auto', zIndex: '2147483001',
            fontFamily: 'system-ui, sans-serif',
        });
        uiShadow.appendChild(panelEl);
    }

    function renderPanel() {
        if (!uiShadow) return;
        if (!panelOpen) { if (panelEl) { panelEl.remove(); panelEl = null; } return; }
        if (!panelEl) createPanel();
        panelEl.textContent = '';

        const header = mk('div', {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 12px', background: 'rgba(103,80,164,.28)',
            borderBottom: '1px solid rgba(255,255,255,.08)',
            fontSize: '13px', fontWeight: '700', color: '#d0bcff',
        }, 'TACTICAL ASSISTANT v3');
        header.appendChild(mk('button', {
            background: 'transparent', border: 'none', color: '#fff',
            fontSize: '16px', cursor: 'pointer', padding: '2px 6px',
        }, '✕', () => { panelOpen = false; renderPanel(); }));
        panelEl.appendChild(header);

        const tabs = mk('div', { display: 'flex', gap: '4px', padding: '7px', background: '#1a1821' });
        [['battle', 'Бой'], ['auto', 'Авто'], ['profile', 'Профиль'], ['econ', 'Эконом'], ['log', 'Лог']].forEach(([id, label]) => {
            tabs.appendChild(mk('button', btnStyle(activeTab === id), label, () => { activeTab = id; renderPanel(); }));
        });
        panelEl.appendChild(tabs);

        const body = mk('div', { padding: '10px 12px 12px', overflowY: 'auto', flex: '1', fontSize: '12px' });
        panelEl.appendChild(body);

        if (activeTab === 'battle') renderBattle(body);
        else if (activeTab === 'auto') renderAuto(body);
        else if (activeTab === 'profile') renderProfile(body);
        else if (activeTab === 'econ') renderEcon(body);
        else renderLog(body);
    }

    // -------- Бой --------
    function renderBattle(parent) {
        if (!intel.battle || !intel.battle.snapshot) {
            parent.appendChild(mk('div', { opacity: '.65' }, 'Нет данных боя. Начни/продолжи бой.'));
            return;
        }
        const b = intel.battle, s = b.snapshot, lvl = s.level || {}, tank = (s.rules && s.rules.tank) || {};
        const chips = mk('div', { display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' });
        const chip = (t, c) => mk('div', {
            padding: '4px 8px', borderRadius: '8px', background: 'rgba(255,255,255,.06)',
            border: '1px solid ' + (c || 'rgba(255,255,255,.15)'), color: c || '#fff', fontSize: '11px', fontWeight: '600',
        }, t);
        chips.appendChild(chip('Stage ' + (b.stage ?? '?'), '#00d2ff'));
        chips.appendChild(chip('Seed ' + (s.seed ?? '?'), '#ffd166'));
        chips.appendChild(chip('Boost ' + ((s.rules && s.rules.boost) ?? '?') + 'x', '#ff6b6b'));
        if (lvl.suggestedPower) {
            const p = (intel.profile && intel.profile.power) || 0;
            chips.appendChild(chip(`Power ${p}/${lvl.suggestedPower}`, p >= lvl.suggestedPower ? '#a6e3a1' : '#ff6b6b'));
        }
        parent.appendChild(chips);

        const rulesBox = mk('div', {
            background: 'rgba(0,210,255,.06)', border: '1px solid rgba(0,210,255,.2)',
            borderRadius: '10px', padding: '8px', marginBottom: '10px', fontSize: '11px', lineHeight: '1.5',
        });
        rulesBox.appendChild(mk('div', { fontWeight: '700', color: '#00d2ff', marginBottom: '3px' }, 'Правила врага'));
        rulesBox.appendChild(mk('div', null,
            `Танк HP:${tank.hp ?? '?'} Урон:${tank.damage ?? '?'} Скорость:${tank.speed ?? '?'} Интервал:${tank.interval ?? '?'}\n` +
            `Enemy AI:${lvl.enemy ?? '?'} think:${lvl.think ?? '?'} enemyPower:${lvl.enemyPower ?? '?'}`
        ));
        if (s.victory) {
            rulesBox.appendChild(mk('div', { marginTop: '4px', color: '#ffd166' },
                `Victory: earlyStep ${s.victory.earlyStep} / lateStep ${s.victory.lateStep} / tenGems ${s.victory.tenGems} / fiftyGems ${s.victory.fiftyGems}`
            ));
        }
        parent.appendChild(rulesBox);

        const layout = lvl.layout || [];
        parent.appendChild(mk('div', { fontWeight: '700', color: '#d0bcff', marginBottom: '6px' }, `Карта юнитов (${layout.length})`));

        const map = mk('div', {
            position: 'relative', width: '100%', height: '200px',
            background: 'radial-gradient(circle at 50% 50%, rgba(103,80,164,.18), rgba(0,0,0,.35))',
            border: '1px solid rgba(255,255,255,.12)', borderRadius: '12px', overflow: 'hidden', marginBottom: '8px',
        });
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        layout.forEach((u) => {
            if (typeof u.x === 'number' && typeof u.y === 'number') {
                minX = Math.min(minX, u.x); maxX = Math.max(maxX, u.x);
                minY = Math.min(minY, u.y); maxY = Math.max(maxY, u.y);
            }
        });
        if (!isFinite(minX)) { minX = -200; maxX = 200; minY = -200; maxY = 200; }
        const spanX = Math.max(1, maxX - minX), spanY = Math.max(1, maxY - minY);
        layout.forEach((u) => {
            if (typeof u.x !== 'number' || typeof u.y !== 'number') return;
            const px = ((u.x - minX) / spanX) * 86 + 7;
            const py = ((u.y - minY) / spanY) * 78 + 11;
            let color = '#a6e3a1';
            if (u.team === 1) color = '#ff6b6b';
            else if (u.team === 2) color = '#ffd166';
            map.appendChild(mk('div', {
                position: 'absolute', left: px + '%', top: py + '%', transform: 'translate(-50%,-50%)',
                minWidth: '26px', height: '26px', padding: '2px 4px', borderRadius: '8px',
                background: 'rgba(20,18,24,.9)', border: '1.5px solid ' + color, color: color,
                fontSize: '9px', fontWeight: '700', display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 0 10px ' + color + '55', textAlign: 'center', lineHeight: '1', whiteSpace: 'pre',
            }, `${u.n ?? '?'}\n${(u.kind || '').slice(0, 4)}`));
        });
        parent.appendChild(map);

        const legend = mk('div', { display: 'flex', gap: '10px', fontSize: '10.5px' });
        legend.appendChild(mk('span', { color: '#a6e3a1' }, '● Твои'));
        legend.appendChild(mk('span', { color: '#ff6b6b' }, '● Враг'));
        legend.appendChild(mk('span', { color: '#ffd166' }, '● Союз/нейтр.'));
        parent.appendChild(legend);

        parent.appendChild(mk('button', btnStyle(true), 'Скопировать снапшот', () => {
            copyText(JSON.stringify(intel.battle, null, 2));
        }));
    }

    // -------- Авто --------
    function renderAuto(parent) {
        parent.appendChild(mk('button', btnStyle(bot.running), bot.running ? '⏹ Остановить авто' : '▶️ Запустить авто', () => {
            bot.running ? stopBot() : startBot();
        }));
        parent.appendChild(mk('div', { display: 'flex', gap: '4px', marginTop: '6px' }));
        ['tap', 'swipe'].forEach((m) => {
            parent.lastChild.appendChild(mk('button', btnStyle(bot.mode === m), m, () => { bot.mode = m; renderPanel(); }));
        });

        parent.appendChild(mk('button', btnStyle(pickMode), pickMode ? '✏️ Добавление точек: ВКЛ' : '✏️ Добавить точки на canvas', () => {
            pickMode = !pickMode;
            toast(pickMode ? 'Тапай по полю — точки добавятся' : 'Добавление точек выключено');
            renderPanel();
        }));

        parent.appendChild(mk('div', { marginTop: '8px', opacity: '.75' }, `Точки (${bot.points.length}):`));
        bot.points.forEach((p, i) => {
            const row = mk('div', {
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                background: 'rgba(255,255,255,.05)', borderRadius: '8px', padding: '5px 8px', marginBottom: '4px', fontSize: '11px',
            });
            row.appendChild(mk('span', null, `#${i + 1}: ${Math.round(p.x * 100)}% / ${Math.round(p.y * 100)}%`));
            row.appendChild(mk('button', {
                background: 'rgba(179,38,30,.4)', border: 'none', color: '#fff',
                borderRadius: '6px', padding: '3px 8px', fontSize: '11px', cursor: 'pointer',
            }, '✕', () => { bot.points.splice(i, 1); renderPanel(); }));
            parent.appendChild(row);
        });

        const clearRow = mk('div', { display: 'flex', gap: '6px', marginBottom: '8px' });
        clearRow.appendChild(mk('button', btnStyle(false, true), 'Очистить точки', () => { bot.points.length = 0; renderPanel(); }));
        parent.appendChild(clearRow);

        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '.75' }, `Интервал: ${bot.intervalMs} мс`));
        const intRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        [100, 180, 260, 400, 600].forEach((ms) => {
            intRow.appendChild(mk('button', btnStyle(bot.intervalMs === ms), String(ms), () => { bot.intervalMs = ms; renderPanel(); }));
        });
        parent.appendChild(intRow);

        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '.75' }, `Удержание: ${bot.holdMs} мс`));
        const holdRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        [0, 50, 120, 250].forEach((ms) => {
            holdRow.appendChild(mk('button', btnStyle(bot.holdMs === ms), ms === 0 ? 'тап' : String(ms), () => { bot.holdMs = ms; renderPanel(); }));
        });
        parent.appendChild(holdRow);

        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '.75' }, `События: ${bot.eventType}`));
        const evRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        ['all', 'pointer', 'touch', 'mouse'].forEach((ev) => {
            evRow.appendChild(mk('button', btnStyle(bot.eventType === ev), ev, () => { bot.eventType = ev; renderPanel(); }));
        });
        parent.appendChild(evRow);

        parent.appendChild(mk('hr', { border: 'none', borderTop: '1px solid rgba(255,255,255,.1)', margin: '8px 0' }));

        parent.appendChild(mk('div', { display: 'flex', gap: '6px', marginBottom: '6px' }));
        parent.lastChild.appendChild(mk('button', btnStyle(bot.recording), bot.recording ? '⏹ Стоп запись' : '⏺ Записать макрос', () => {
            bot.recording ? stopRecord() : startRecord();
        }));
        parent.lastChild.appendChild(mk('button', btnStyle(false), '▶️ Воспроизвести', () => playMacro()));
        parent.appendChild(mk('div', { opacity: '.65', fontSize: '11px', marginBottom: '6px' }, `Событий в макросе: ${bot.macro.length}`));

        parent.appendChild(mk('button', btnStyle(bot.autoCollect), `Авто-сбор наград: ${bot.autoCollect ? 'ВКЛ' : 'ВЫКЛ'}`, () => {
            bot.autoCollect ? stopAutoCollect() : startAutoCollect();
        }));
        parent.appendChild(mk('button', btnStyle(bot.autoRestart), `Авто-рестарт боя: ${bot.autoRestart ? 'ВКЛ' : 'ВЫКЛ'}`, () => {
            bot.autoRestart ? stopAutoRestart() : startAutoRestart();
        }));
    }

    // -------- Профиль --------
    function renderProfile(parent) {
        const p = intel.profile, s = intel.session;
        const box = mk('div', {
            background: 'rgba(103,80,164,.12)', border: '1px solid rgba(208,188,255,.22)',
            borderRadius: '12px', padding: '10px', marginBottom: '10px', lineHeight: '1.55',
        });
        if (p) {
            box.appendChild(mk('div', { fontWeight: '700', color: '#d0bcff', marginBottom: '4px' }, 'Профиль'));
            box.appendChild(mk('div', null,
                `Имя: ${p.name || '?'}\nStage: ${p.stage ?? '?'} · Cleared: ${p.cleared ?? '?'}\n` +
                `W/L/B: ${p.wins ?? '?'}/${p.losses ?? '?'}/${p.battles ?? '?'}\nPower: ${p.power ?? '?'}\n` +
                `Клан: ${(p.clan && p.clan.name) || 'нет'}`
            ));
        }
        if (s && s.training) {
            box.appendChild(mk('div', { marginTop: '6px', color: '#00d2ff' },
                `Тренировки → Танк:${s.training.tank ?? '?'} Ракеты:${s.training.rocket ?? '?'} Солдаты:${s.training.soldier ?? '?'}`));
        }
        if (s && s.skills) {
            box.appendChild(mk('div', { marginTop: '2px', color: '#ffd166' },
                `Скиллы → Броня:${s.skills.armor ?? '?'} Скор:${s.skills.speed ?? '?'} Рез:${s.skills.reserves ?? '?'} Огонь:${s.skills.firepower ?? '?'} Произв:${s.skills.production ?? '?'}`));
        }
        parent.appendChild(box);
    }

    // -------- Эконом --------
    function renderEcon(parent) {
        const sp = intel.speed, soc = intel.social, cm = intel.clanMine, sess = intel.session, ps = intel.pass;
        if (sess) {
            const b = mk('div', { background: 'rgba(255,209,102,.08)', border: '1px solid rgba(255,209,102,.25)', borderRadius: '10px', padding: '8px', marginBottom: '8px' });
            b.appendChild(mk('div', { fontWeight: '700', color: '#ffd166', marginBottom: '3px' }, 'Баланс'));
            b.appendChild(mk('div', null, `Coins: ${sess.coins ?? '?'} · Gems: ${sess.gems ?? '?'} · Tickets: ${(sess.pass && sess.pass.tickets) ?? '?'}`));
            parent.appendChild(b);
        }
        if (sp) {
            const b = mk('div', { background: 'rgba(0,210,255,.06)', border: '1px solid rgba(0,210,255,.2)', borderRadius: '10px', padding: '8px', marginBottom: '8px' });
            b.appendChild(mk('div', { fontWeight: '700', color: '#00d2ff', marginBottom: '3px' }, 'Ускорение'));
            b.appendChild(mk('div', null, `Осталось: ${sp.remaining ?? '?'} · Цена: ${sp.stars ?? '?'} ⭐`));
            parent.appendChild(b);
        }
        if (soc && soc.missions) {
            const b = mk('div', { background: 'rgba(166,227,161,.06)', border: '1px solid rgba(166,227,161,.2)', borderRadius: '10px', padding: '8px', marginBottom: '8px' });
            b.appendChild(mk('div', { fontWeight: '700', color: '#a6e3a1', marginBottom: '3px' }, 'Daily / Соц'));
            (soc.missions.daily || []).forEach((d) => {
                b.appendChild(mk('div', { fontSize: '11px' },
                    `${d.title || d.id}: ${d.progress ?? 0}/${d.target ?? '?'} · +${d.coins ?? 0}🪙 +${d.gems ?? 0}💎${d.paid ? ' [ОК]' : ''}`));
            });
            parent.appendChild(b);
        }
        if (cm && cm.activity && cm.activity.offers) {
            const b = mk('div', { background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.1)', borderRadius: '10px', padding: '8px' });
            b.appendChild(mk('div', { fontWeight: '700', color: '#d0bcff', marginBottom: '3px' }, 'Клан offers'));
            cm.activity.offers.forEach((o) => {
                if (!o.claimed) {
                    b.appendChild(mk('div', { fontSize: '11px' }, `${o.key}: cost ${o.cost} → +${o.coins}🪙 +${o.gems}💎`));
                }
            });
            parent.appendChild(b);
        }
    }

    // -------- Лог --------
    function renderLog(parent) {
        const row = mk('div', { display: 'flex', gap: '6px', marginBottom: '8px' });
        row.appendChild(mk('button', btnStyle(true), 'Копировать', () => {
            const txt = apiLog.map((e) => `[${new Date(e.ts).toLocaleTimeString()}] ${e.url} → ${e.status}\n${e.body}`).join('\n\n') || 'Пусто';
            copyText(txt);
        }));
        row.appendChild(mk('button', btnStyle(false, true), 'Очистить', () => { apiLog.length = 0; renderPanel(); }));
        parent.appendChild(row);
        apiLog.slice(-30).reverse().forEach((e) => {
            const box = mk('div', {
                background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)',
                borderRadius: '9px', padding: '7px', marginBottom: '5px', fontSize: '10.5px', wordBreak: 'break-word',
            });
            box.appendChild(mk('div', { fontWeight: '600', color: e.status >= 400 ? '#ff6b6b' : '#d0bcff' }, `${e.url} → ${e.status}`));
            if (e.body) box.appendChild(mk('div', { opacity: '.75', marginTop: '3px', maxHeight: '60px', overflow: 'hidden' }, e.body.slice(0, 300)));
            parent.appendChild(box);
        });
    }

    function copyText(txt) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(txt).then(() => toast('Скопировано')).catch(() => fallbackCopy(txt));
            } else fallbackCopy(txt);
        } catch (_) { fallbackCopy(txt); }
    }
    function fallbackCopy(txt) {
        try {
            const ta = document.createElement('textarea');
            ta.value = txt;
            Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
            document.documentElement.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            toast('Скопировано');
        } catch (_) { toast('Ошибка копирования'); }
    }

    // ==================== ХОТКЕИ ====================
    window.addEventListener('keydown', (e) => {
        if (e.key === 'F8') { e.preventDefault(); bot.running ? stopBot() : startBot(); }
        else if (e.key === 'F9') { e.preventDefault(); stopBot(); }
    }, true);

    // ==================== ИНИЦИАЛИЗАЦИЯ ====================
    function mount() {
        if (!document.documentElement) return;
        createUi();
        toast('Tactical Assistant v3 загружен');
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();

    console.log('[TW ASSIST v3] Готово. Кнопка ⚔️, F8 — авто, F9 — стоп.');
})();