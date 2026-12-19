// ==UserScript==
// @name         Tower War — Tactical Pro Assistant (CSP-Safe)
// @namespace    https://github.com/alex009games-cyber/TelegramScriptMenu
// @version      2.0.0
// @description  Разведчик боя (seed/rules/layout), авто-боец по точкам, профиль, экономика и API-лог. Без eval и внешних CDN.
// @author       YourName
// @match        *://towerwar.xyz/*
// @match        *://*.towerwar.xyz/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    if (window.__TW_PRO_ASSISTANT__) return;
    window.__TW_PRO_ASSISTANT__ = true;

    // ==================== СОСТОЯНИЕ ====================
    const intel = {
        battle: null,
        profile: null,
        session: null,
        social: null,
        speed: null,
        pass: null,
        clanMine: null,
    };

    const apiLog = [];
    const MAX_LOG = 80;

    // Авто-боец
    const bot = {
        running: false,
        timer: null,
        points: [],          // [{x:0.5, y:0.5}]
        intervalMs: 220,
        holdMs: 60,
        loop: true,
        eventType: 'all',    // pointer | touch | mouse | all
        stepIndex: 0,
    };

    // UI
    let uiRoot = null;
    let uiShadow = null;
    let fabEl = null;
    let panelEl = null;
    let panelOpen = false;
    let activeTab = 'battle';
    let toastEl = null;
    let toastTimer = null;
    let pickMode = false;    // режим добавления точки на canvas

    // Нативные методы
    const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
    const XHRProto = XMLHttpRequest.prototype;
    const nativeXhrOpen = XHRProto.open;
    const nativeXhrSend = XHRProto.send;

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const now = () => Date.now();

    // ==================== ПЕРЕХВАТ (READ-ONLY) ====================
    function processResponse(url, status, text) {
        if (!url || typeof url !== 'string') return;
        if (!url.includes('/api/')) return;

        let data = null;
        try { data = JSON.parse(text); } catch (_) {}

        // Лог
        apiLog.push({
            ts: now(),
            url: url.replace(/^https?:\/\/[^/]+/, ''),
            status,
            body: text ? text.slice(0, 1500) : '',
        });
        if (apiLog.length > MAX_LOG) apiLog.shift();

        if (!data) {
            if (panelOpen && activeTab === 'log') renderPanel();
            return;
        }

        try {
            if (url.includes('/api/battles') && !url.includes('/finish') && !url.includes('/exit')) {
                if (data.snapshot) {
                    intel.battle = data;
                    if (panelOpen) renderPanel();
                }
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

    // ==================== УТИЛИТЫ UI ====================
    function mk(tag, styles, text, onClick) {
        const el = document.createElement(tag);
        if (styles) Object.assign(el.style, styles);
        if (text !== undefined && text !== null) el.textContent = text;
        if (onClick) el.addEventListener('click', onClick);
        return el;
    }

    function showToast(msg) {
        if (!uiShadow) return;
        if (!toastEl) {
            toastEl = mk('div', {
                position: 'fixed',
                left: '50%',
                top: '14px',
                transform: 'translateX(-50%)',
                zIndex: '2147483647',
                background: 'rgba(20, 18, 28, 0.95)',
                color: '#fff',
                padding: '8px 14px',
                borderRadius: '10px',
                fontSize: '12px',
                fontFamily: 'system-ui, sans-serif',
                boxShadow: '0 4px 14px rgba(0,0,0,.5)',
                pointerEvents: 'none',
                opacity: '0',
                transition: 'opacity .2s linear',
                maxWidth: '85vw',
                textAlign: 'center',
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
            flex: '1',
            padding: '7px 6px',
            borderRadius: '9px',
            border: '1px solid ' + (active ? '#00d2ff' : 'rgba(255,255,255,.14)'),
            background: danger ? 'rgba(179,38,30,.35)' : (active ? 'rgba(103,80,164,.85)' : 'rgba(255,255,255,.06)'),
            color: '#fff',
            fontSize: '11px',
            fontWeight: active ? '600' : '400',
            cursor: 'pointer',
            fontFamily: 'system-ui, sans-serif',
            textAlign: 'center',
            boxSizing: 'border-box',
        };
    }

    // ==================== CANVAS И КООРДИНАТЫ ====================
    function getMainCanvas() {
        const list = Array.from(document.querySelectorAll('canvas'));
        if (!list.length) return null;
        list.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return rb.width * rb.height - ra.width * ra.height;
        });
        return list[0];
    }

    function pointFromRatio(rx, ry) {
        const c = getMainCanvas();
        const rect = c ? c.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
        return {
            x: rect.left + rect.width * rx,
            y: rect.top + rect.height * ry,
            target: c || document.body,
        };
    }

    function dispatchEvents(target, type, x, y, down) {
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
                    const t = new Touch({
                        identifier: 1, target,
                        clientX: x, clientY: y,
                        pageX: x + window.scrollX, pageY: y + window.scrollY,
                    });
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

    async function botTick() {
        if (!bot.running) return;
        if (document.visibilityState === 'hidden') {
            bot.timer = setTimeout(botTick, 500);
            return;
        }

        const pts = bot.points.length ? bot.points : [{ x: 0.5, y: 0.5 }];
        const p = pts[bot.stepIndex % pts.length];
        bot.stepIndex = (bot.stepIndex + 1) % pts.length;

        const { x, y, target } = pointFromRatio(p.x, p.y);
        dispatchEvents(target, 'pointerdown', x, y, true);
        if (bot.holdMs > 0) await sleep(bot.holdMs);
        dispatchEvents(target, 'pointerup', x, y, false);

        if (bot.running) {
            bot.timer = setTimeout(botTick, Math.max(40, bot.intervalMs));
        }
    }

    function startBot() {
        if (bot.running) return;
        bot.running = true;
        bot.stepIndex = 0;
        showToast('Авто-боец запущен');
        botTick();
        if (panelOpen) renderPanel();
    }

    function stopBot() {
        bot.running = false;
        if (bot.timer) {
            clearTimeout(bot.timer);
            bot.timer = null;
        }
        showToast('Авто-боец остановлен');
        if (panelOpen) renderPanel();
    }

    // Режим выбора точки по тапу на canvas
    function onCanvasPick(e) {
        if (!pickMode) return;
        e.preventDefault();
        e.stopPropagation();

        const c = getMainCanvas();
        if (!c) return;
        const rect = c.getBoundingClientRect();
        const rx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
        const ry = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
        bot.points.push({ x: rx, y: ry });
        showToast(`Точка добавлена (${Math.round(rx * 100)}%, ${Math.round(ry * 100)}%)`);
        if (panelOpen) renderPanel();
    }

    window.addEventListener('pointerdown', onCanvasPick, true);

    // ==================== UI ====================
    function createUi() {
        if (uiRoot) return;
        uiRoot = document.createElement('div');
        uiRoot.id = 'tw-pro-assist-root';
        Object.assign(uiRoot.style, {
            position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483000',
        });
        document.documentElement.appendChild(uiRoot);
        uiShadow = uiRoot.attachShadow({ mode: 'open' });

        fabEl = mk('button', {
            position: 'fixed',
            right: '16px',
            bottom: '84px',
            width: '54px',
            height: '54px',
            borderRadius: '16px',
            border: 'none',
            background: 'linear-gradient(135deg, #6750A4, #00d2ff)',
            color: '#fff',
            fontSize: '23px',
            boxShadow: '0 0 18px rgba(0,210,255,.55), 0 4px 14px rgba(0,0,0,.5)',
            cursor: 'pointer',
            pointerEvents: 'auto',
            zIndex: '2147483001',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
        }, '⚔️', () => {
            panelOpen = !panelOpen;
            renderPanel();
        });
        uiShadow.appendChild(fabEl);
    }

    function createPanel() {
        panelEl = mk('div', {
            position: 'fixed',
            right: '12px',
            bottom: '146px',
            width: 'min(350px, calc(100vw - 24px))',
            maxHeight: '74vh',
            background: 'linear-gradient(180deg, #15131c 0%, #1d1b25 100%)',
            color: '#E6E0E9',
            borderRadius: '16px',
            boxShadow: '0 0 24px rgba(103,80,164,.35), 0 10px 30px rgba(0,0,0,.6)',
            border: '1px solid rgba(0,210,255,.25)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            pointerEvents: 'auto',
            zIndex: '2147483001',
            fontFamily: 'system-ui, sans-serif',
        });
        uiShadow.appendChild(panelEl);
    }

    function renderPanel() {
        if (!uiShadow) return;
        if (!panelOpen) {
            if (panelEl) { panelEl.remove(); panelEl = null; }
            return;
        }
        if (!panelEl) createPanel();
        panelEl.textContent = '';

        const header = mk('div', {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 12px',
            background: 'rgba(103,80,164,.28)',
            borderBottom: '1px solid rgba(255,255,255,.08)',
            fontSize: '13px', fontWeight: '700', color: '#d0bcff',
        }, 'TACTICAL ASSISTANT');

        header.appendChild(mk('button', {
            background: 'transparent', border: 'none', color: '#fff',
            fontSize: '16px', cursor: 'pointer', padding: '2px 6px',
        }, '✕', () => { panelOpen = false; renderPanel(); }));
        panelEl.appendChild(header);

        const tabs = mk('div', { display: 'flex', gap: '4px', padding: '7px', background: '#1a1821' });
        [
            ['battle', 'Бой'],
            ['bot', 'Авто'],
            ['profile', 'Профиль'],
            ['log', 'Лог'],
        ].forEach(([id, label]) => {
            tabs.appendChild(mk('button', btnStyle(activeTab === id), label, () => {
                activeTab = id;
                renderPanel();
            }));
        });
        panelEl.appendChild(tabs);

        const body = mk('div', { padding: '10px 12px 12px', overflowY: 'auto', flex: '1', fontSize: '12px' });
        panelEl.appendChild(body);

        if (activeTab === 'battle') renderBattle(body);
        else if (activeTab === 'bot') renderBot(body);
        else if (activeTab === 'profile') renderProfile(body);
        else renderLog(body);
    }

    // -------- Бой --------
    function renderBattle(parent) {
        if (!intel.battle || !intel.battle.snapshot) {
            parent.appendChild(mk('div', { opacity: '.65' }, 'Нет данных боя. Начни/продолжи бой.'));
            return;
        }
        const b = intel.battle;
        const s = b.snapshot;
        const level = s.level || {};
        const tank = (s.rules && s.rules.tank) || {};

        const chips = mk('div', { display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' });
        function chip(t, c) {
            return mk('div', {
                padding: '4px 8px', borderRadius: '8px',
                background: 'rgba(255,255,255,.06)',
                border: '1px solid ' + (c || 'rgba(255,255,255,.15)'),
                color: c || '#fff', fontSize: '11px', fontWeight: '600',
            }, t);
        }
        chips.appendChild(chip('Stage ' + (b.stage ?? '?'), '#00d2ff'));
        chips.appendChild(chip('Seed ' + (s.seed ?? '?'), '#ffd166'));
        chips.appendChild(chip('Boost ' + ((s.rules && s.rules.boost) ?? '?') + 'x', '#ff6b6b'));
        parent.appendChild(chips);

        const rulesBox = mk('div', {
            background: 'rgba(0,210,255,.06)',
            border: '1px solid rgba(0,210,255,.2)',
            borderRadius: '10px', padding: '8px', marginBottom: '10px',
            fontSize: '11px', lineHeight: '1.5',
        });
        rulesBox.appendChild(mk('div', { fontWeight: '700', color: '#00d2ff', marginBottom: '3px' }, 'Правила врага'));
        rulesBox.appendChild(mk('div', null,
            `HP: ${tank.hp ?? '?'} · Урон: ${tank.damage ?? '?'} · Скорость: ${tank.speed ?? '?'}\n` +
            `Интервал: ${tank.interval ?? '?'} · Impact: ${tank.impact ?? '?'}\n` +
            `AI enemy: ${level.enemy ?? '?'} · think: ${level.think ?? '?'}`
        ));
        parent.appendChild(rulesBox);

        const layout = level.layout || [];
        parent.appendChild(mk('div', { fontWeight: '700', color: '#d0bcff', marginBottom: '6px' },
            `Карта юнитов (${layout.length})`));

        const map = mk('div', {
            position: 'relative', width: '100%', height: '200px',
            background: 'radial-gradient(circle at 50% 50%, rgba(103,80,164,.18), rgba(0,0,0,.35))',
            border: '1px solid rgba(255,255,255,.12)',
            borderRadius: '12px', overflow: 'hidden', marginBottom: '8px',
        });

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        layout.forEach((u) => {
            if (typeof u.x === 'number' && typeof u.y === 'number') {
                minX = Math.min(minX, u.x); maxX = Math.max(maxX, u.x);
                minY = Math.min(minY, u.y); maxY = Math.max(maxY, u.y);
            }
        });
        if (!isFinite(minX)) { minX = -200; maxX = 200; minY = -200; maxY = 200; }
        const spanX = Math.max(1, maxX - minX);
        const spanY = Math.max(1, maxY - minY);

        layout.forEach((u) => {
            if (typeof u.x !== 'number' || typeof u.y !== 'number') return;
            const px = ((u.x - minX) / spanX) * 86 + 7;
            const py = ((u.y - minY) / spanY) * 78 + 11;

            let color = '#a6e3a1';
            if (u.team === 1) color = '#ff6b6b';
            else if (u.team === 2) color = '#ffd166';

            map.appendChild(mk('div', {
                position: 'absolute',
                left: px + '%', top: py + '%',
                transform: 'translate(-50%, -50%)',
                minWidth: '26px', height: '26px', padding: '2px 4px',
                borderRadius: '8px',
                background: 'rgba(20,18,24,.9)',
                border: '1.5px solid ' + color,
                color: color, fontSize: '9px', fontWeight: '700',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 0 10px ' + color + '55',
                textAlign: 'center', lineHeight: '1',
                whiteSpace: 'pre',
            }, `${u.n ?? '?'}\n${(u.kind || '').slice(0, 4)}`));
        });
        parent.appendChild(map);

        const legend = mk('div', { display: 'flex', gap: '10px', fontSize: '10.5px' });
        legend.appendChild(mk('span', { color: '#a6e3a1' }, '● Твои'));
        legend.appendChild(mk('span', { color: '#ff6b6b' }, '● Враг'));
        legend.appendChild(mk('span', { color: '#ffd166' }, '● Союз/нейтр.'));
        parent.appendChild(legend);
    }

    // -------- Авто-боец --------
    function renderBot(parent) {
        parent.appendChild(mk('button', btnStyle(bot.running), bot.running ? '⏹ Остановить' : '▶️ Запустить авто-бой', () => {
            if (bot.running) stopBot(); else startBot();
        }));

        parent.appendChild(mk('button', btnStyle(pickMode), pickMode ? '✏️ Выбор точек: ВКЛ (тапни по полю)' : '✏️ Добавить точки на поле', () => {
            pickMode = !pickMode;
            showToast(pickMode ? 'Тапни по полю, чтобы добавить точку' : 'Режим выбора точек выключен');
            renderPanel();
        }));

        // Список точек
        parent.appendChild(mk('div', { marginTop: '10px', marginBottom: '4px', opacity: '.75' },
            `Точки (${bot.points.length}):`));

        if (!bot.points.length) {
            parent.appendChild(mk('div', { opacity: '.6', fontSize: '11px', marginBottom: '6px' },
                'Пока пусто — будет кликать в центр (50/50).'));
        } else {
            bot.points.forEach((p, idx) => {
                const row = mk('div', {
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '5px 8px', marginBottom: '4px',
                    background: 'rgba(255,255,255,.05)', borderRadius: '8px', fontSize: '11px',
                });
                row.appendChild(mk('span', null, `#${idx + 1}: ${Math.round(p.x * 100)}% / ${Math.round(p.y * 100)}%`));
                row.appendChild(mk('button', {
                    background: 'rgba(179,38,30,.4)', border: 'none', color: '#fff',
                    borderRadius: '6px', padding: '3px 8px', fontSize: '11px', cursor: 'pointer',
                }, '✕', () => {
                    bot.points.splice(idx, 1);
                    renderPanel();
                }));
                parent.appendChild(row);
            });
        }

        const clearRow = mk('div', { display: 'flex', gap: '6px', marginBottom: '8px' });
        clearRow.appendChild(mk('button', btnStyle(false, true), 'Очистить точки', () => {
            bot.points.length = 0;
            renderPanel();
        }));
        parent.appendChild(clearRow);

        // Интервал
        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '.75' }, `Интервал: ${bot.intervalMs} мс`));
        const intRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        [100, 180, 260, 400, 600].forEach((ms) => {
            intRow.appendChild(mk('button', btnStyle(bot.intervalMs === ms), String(ms), () => {
                bot.intervalMs = ms;
                renderPanel();
            }));
        });
        parent.appendChild(intRow);

        // Удержание
        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '.75' }, `Удержание: ${bot.holdMs} мс`));
        const holdRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        [0, 50, 120, 250].forEach((ms) => {
            holdRow.appendChild(mk('button', btnStyle(bot.holdMs === ms), ms === 0 ? 'тап' : String(ms), () => {
                bot.holdMs = ms;
                renderPanel();
            }));
        });
        parent.appendChild(holdRow);

        // Тип события
        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '.75' }, `События: ${bot.eventType}`));
        const evRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        ['all', 'pointer', 'touch', 'mouse'].forEach((ev) => {
            evRow.appendChild(mk('button', btnStyle(bot.eventType === ev), ev, () => {
                bot.eventType = ev;
                renderPanel();
            }));
        });
        parent.appendChild(evRow);
    }

    // -------- Профиль --------
    function renderProfile(parent) {
        const p = intel.profile;
        const s = intel.session;
        const sp = intel.speed;
        const soc = intel.social;

        const box = mk('div', {
            background: 'rgba(103,80,164,.12)',
            border: '1px solid rgba(208,188,255,.22)',
            borderRadius: '12px', padding: '10px', marginBottom: '10px', lineHeight: '1.55',
        });

        if (p) {
            box.appendChild(mk('div', { fontWeight: '700', color: '#d0bcff', marginBottom: '4px' }, 'Профиль'));
            box.appendChild(mk('div', null,
                `Имя: ${p.name || '?'}\n` +
                `Stage: ${p.stage ?? '?'} · Cleared: ${p.cleared ?? '?'}\n` +
                `W/L/B: ${p.wins ?? '?'}/${p.losses ?? '?'}/${p.battles ?? '?'}\n` +
                `Power: ${p.power ?? '?'}\n` +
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

        if (sp) {
            const b2 = mk('div', {
                background: 'rgba(255,209,102,.08)',
                border: '1px solid rgba(255,209,102,.25)',
                borderRadius: '10px', padding: '8px', marginBottom: '8px',
            });
            b2.appendChild(mk('div', { fontWeight: '700', color: '#ffd166', marginBottom: '3px' }, 'Ускорение'));
            b2.appendChild(mk('div', null, `Осталось: ${sp.remaining ?? '?'} · Цена: ${sp.stars ?? '?'} ⭐`));
            parent.appendChild(b2);
        }

        if (soc && soc.missions) {
            const b3 = mk('div', {
                background: 'rgba(0,210,255,.06)',
                border: '1px solid rgba(0,210,255,.2)',
                borderRadius: '10px', padding: '8px',
            });
            b3.appendChild(mk('div', { fontWeight: '700', color: '#00d2ff', marginBottom: '4px' }, 'Daily / Соц'));
            (soc.missions.daily || []).forEach((d) => {
                b3.appendChild(mk('div', { fontSize: '11px' },
                    `${d.title || d.id}: ${d.progress ?? 0}/${d.target ?? '?'} · +${d.coins ?? 0}🪙 +${d.gems ?? 0}💎` +
                    (d.paid ? ' [ОК]' : '')
                ));
            });
            parent.appendChild(b3);
        }
    }

    // -------- Лог --------
    function renderLog(parent) {
        const row = mk('div', { display: 'flex', gap: '6px', marginBottom: '8px' });
        row.appendChild(mk('button', btnStyle(true), 'Копировать', () => {
            const txt = apiLog.map((e) =>
                `[${new Date(e.ts).toLocaleTimeString()}] ${e.url} → ${e.status}\n${e.body}`
            ).join('\n\n') || 'Пусто';
            copyText(txt);
        }));
        row.appendChild(mk('button', btnStyle(false, true), 'Очистить', () => {
            apiLog.length = 0;
            renderPanel();
        }));
        parent.appendChild(row);

        if (!apiLog.length) {
            parent.appendChild(mk('div', { opacity: '.6' }, 'Лог пуст.'));
            return;
        }

        apiLog.slice(-30).reverse().forEach((e) => {
            const box = mk('div', {
                background: 'rgba(255,255,255,.04)',
                border: '1px solid rgba(255,255,255,.08)',
                borderRadius: '9px', padding: '7px', marginBottom: '5px',
                fontSize: '10.5px', wordBreak: 'break-word',
            });
            box.appendChild(mk('div', { fontWeight: '600', color: e.status >= 400 ? '#ff6b6b' : '#d0bcff' },
                `${e.url} → ${e.status}`));
            if (e.body) {
                box.appendChild(mk('div', { opacity: '.75', marginTop: '3px', maxHeight: '60px', overflow: 'hidden' },
                    e.body.slice(0, 300)));
            }
            parent.appendChild(box);
        });
    }

    function copyText(txt) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(txt).then(() => showToast('Скопировано')).catch(() => fallbackCopy(txt));
            } else {
                fallbackCopy(txt);
            }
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
            showToast('Скопировано');
        } catch (_) { showToast('Ошибка копирования'); }
    }

    // ==================== ХОТКЕИ ====================
    window.addEventListener('keydown', (e) => {
        if (e.key === 'F8') {
            e.preventDefault();
            bot.running ? stopBot() : startBot();
        } else if (e.key === 'F9') {
            e.preventDefault();
            stopBot();
        }
    }, true);

    // ==================== ИНИЦИАЛИЗАЦИЯ ====================
    function mount() {
        if (!document.documentElement) return;
        createUi();
        showToast('Tactical Assistant загружен');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mount, { once: true });
    } else {
        mount();
    }

    console.log('[TW ASSISTANT] Готово. Кнопка ⚔️, F8 — авто-бой, F9 — стоп.');
})();