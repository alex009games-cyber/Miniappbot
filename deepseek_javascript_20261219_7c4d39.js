// ==UserScript==
// @name         Tower War — Standalone CSP-Safe Tool v5
// @namespace    https://github.com/alex009games-cyber/TelegramScriptMenu
// @version      5.0.0
// @description  Автономный перехватчик /api/* для Tower War без eval/CDN: модификация пакетов, дублирование запросов, ручной API-отправитель, лог, авто-кликер.
// @author       YourName
// @match        *://towerwar.xyz/*
// @match        *://*.towerwar.xyz/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    if (window.__TW_STANDALONE_V5__) return;
    window.__TW_STANDALONE_V5__ = true;

    // ==================== КОНФИГ ====================
    const STORAGE_KEY = 'tw_v5_cfg';
    const DEFAULT_CFG = {
        zeroSpeed: false,
        priceOne: false,
        starsOne: false,
        advanceNext: false,
        resetNow: false,
        forceClanId: null,
        forceTicks: null,
        forceSeed: null,
        forceVip: false,

        duplicate: false,
        dupDelayMs: 5,
        dupKeywords: ['/spend', '/claim', '/shop', '/research', '/pass', '/double', '/inbox', '/weekly', '/finish'],

        autoRunning: false,
        autoX: 0.5,
        autoY: 0.5,
        autoInterval: 150,
        autoHold: 40,
        autoEvent: 'all',

        logLimit: 120,
    };

    function loadCfg() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return Object.assign({}, DEFAULT_CFG);
            const parsed = JSON.parse(raw) || {};
            const merged = Object.assign({}, DEFAULT_CFG, parsed);
            if (!Array.isArray(merged.dupKeywords)) merged.dupKeywords = DEFAULT_CFG.dupKeywords.slice();
            if (typeof merged.autoX !== 'number' || isNaN(merged.autoX)) merged.autoX = 0.5;
            if (typeof merged.autoY !== 'number' || isNaN(merged.autoY)) merged.autoY = 0.5;
            if (typeof merged.autoInterval !== 'number') merged.autoInterval = 150;
            if (typeof merged.autoHold !== 'number') merged.autoHold = 40;
            if (typeof merged.logLimit !== 'number') merged.logLimit = 120;
            return merged;
        } catch (_) {
            return Object.assign({}, DEFAULT_CFG);
        }
    }

    function saveCfg() {
        try {
            const toSave = Object.assign({}, CFG);
            delete toSave.autoRunning;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
        } catch (_) {}
    }

    let CFG = loadCfg();
    CFG.autoRunning = false;

    // ==================== СОСТОЯНИЕ ====================
    const apiLog = [];
    let autoTimer = null;
    let uiRoot = null;
    let uiShadow = null;
    let panelOpen = false;
    let activeTab = 'spoof';
    let fabEl = null;
    let panelEl = null;
    let toastEl = null;
    let toastTimer = null;

    const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
    const XHRProto = XMLHttpRequest.prototype;
    const nativeXhrOpen = XHRProto.open;
    const nativeXhrSend = XHRProto.send;
    const nativeXhrSetHeader = XHRProto.setRequestHeader;

    // ==================== УТИЛИТЫ ====================
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const now = () => Date.now();

    function isApiUrl(url) {
        if (!url || typeof url !== 'string') return false;
        return url.includes('/api/') ||
               url.includes('/battles') ||
               url.includes('/shop') ||
               url.includes('/research') ||
               url.includes('/rewards') ||
               url.includes('/clans') ||
               url.includes('/pass') ||
               url.includes('/inbox') ||
               url.includes('/weekly') ||
               url.includes('/spend') ||
               url.includes('/training') ||
               url.includes('/speed');
    }

    function shortUrl(u) {
        try { return u.replace(/^https?:\/\/[^/]+/, ''); }
        catch (_) { return u; }
    }

    function showToast(msg) {
        if (!uiRoot) return;
        if (!toastEl) {
            toastEl = document.createElement('div');
            Object.assign(toastEl.style, {
                position: 'fixed',
                left: '50%',
                top: '16px',
                transform: 'translateX(-50%)',
                zIndex: '2147483647',
                background: 'rgba(30, 25, 40, 0.95)',
                color: '#fff',
                padding: '8px 14px',
                borderRadius: '10px',
                fontFamily: 'system-ui, sans-serif',
                fontSize: '12px',
                boxShadow: '0 4px 14px rgba(0,0,0,.45)',
                pointerEvents: 'none',
                maxWidth: '86vw',
                textAlign: 'center',
                opacity: '0',
                transition: 'opacity 0.2s linear',
            });
            document.documentElement.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.style.opacity = '1';
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            if (toastEl) toastEl.style.opacity = '0';
        }, 2200);
    }

    // ==================== ГЛУБОКАЯ МОДИФИКАЦИЯ JSON ====================
    function mutateJsonDeep(obj, url) {
        if (!obj || typeof obj !== 'object') return false;
        let changed = false;

        for (const k of Object.keys(obj)) {
            const v = obj[k];

            if (k === 'speedUsedMs' && CFG.zeroSpeed && v !== 0) {
                obj[k] = 0;
                changed = true;
            } else if (k === 'price' && CFG.priceOne && v !== 1) {
                obj[k] = 1;
                changed = true;
            } else if (k === 'stars' && CFG.starsOne && v !== 1) {
                obj[k] = 1;
                changed = true;
            } else if (k === 'ticks' && CFG.forceTicks !== null && v !== CFG.forceTicks) {
                obj[k] = CFG.forceTicks;
                changed = true;
            } else if (k === 'seed' && CFG.forceSeed !== null && v !== CFG.forceSeed) {
                obj[k] = CFG.forceSeed;
                changed = true;
            } else if (k === 'advance' && CFG.advanceNext) {
                if (typeof v === 'number') {
                    obj[k] = v + 1;
                    changed = true;
                } else if (v !== 'next') {
                    obj[k] = 'next';
                    changed = true;
                }
            } else if (k === 'resetAt' && CFG.resetNow) {
                const t = now();
                if (v !== t) {
                    obj[k] = t;
                    changed = true;
                }
            } else if (k === 'clanId' && CFG.forceClanId !== null && v !== CFG.forceClanId) {
                obj[k] = CFG.forceClanId;
                changed = true;
            } else if (v && typeof v === 'object') {
                if (mutateJsonDeep(v, url)) changed = true;
            }
        }

        if (CFG.forceVip && obj.result && typeof obj.result === 'object') {
            if (obj.result.vip !== true || obj.result.ad !== false) {
                obj.result.vip = true;
                obj.result.ad = false;
                changed = true;
            }
        }

        return changed;
    }

    function tryMutateBody(bodyText, contentType, url) {
        if (!bodyText || typeof bodyText !== 'string') {
            return { body: bodyText, changed: false };
        }
        const ct = (contentType || '').toLowerCase();
        const trimmed = bodyText.trim();
        const looksJson = ct.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[');
        if (!looksJson) return { body: bodyText, changed: false };

        try {
            const parsed = JSON.parse(bodyText);
            const changed = mutateJsonDeep(parsed, url);
            if (!changed) return { body: bodyText, changed: false };
            return { body: JSON.stringify(parsed), changed: true };
        } catch (_) {
            return { body: bodyText, changed: false };
        }
    }

    // ==================== ЛОГ ====================
    function pushApiLog(entry) {
        apiLog.push(entry);
        if (apiLog.length > CFG.logLimit) apiLog.shift();
        if (panelOpen && activeTab === 'log') renderPanel();
    }

    // ==================== ПЕРЕХВАТ FETCH ====================
    if (nativeFetch) {
        window.fetch = async function (input, init) {
            let url = '';
            let method = 'GET';
            let headers = {};
            let body = null;
            let isRequestObj = false;

            try {
                if (typeof input === 'string') {
                    url = input;
                } else if (input && typeof input === 'object') {
                    if (input instanceof Request) {
                        isRequestObj = true;
                        url = input.url;
                        method = (input.method || 'GET').toUpperCase();
                        input.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
                        try {
                            const clone = input.clone();
                            body = await clone.text();
                        } catch (_) {}
                    } else if (input.url) {
                        url = input.url;
                    }
                }

                if (init) {
                    if (init.method) method = init.method.toUpperCase();
                    if (init.headers) {
                        if (init.headers instanceof Headers) {
                            init.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
                        } else if (Array.isArray(init.headers)) {
                            init.headers.forEach(([k, v]) => { headers[k.toLowerCase()] = v; });
                        } else {
                            Object.keys(init.headers).forEach((k) => {
                                headers[k.toLowerCase()] = init.headers[k];
                            });
                        }
                    }
                    if (init.body !== undefined && init.body !== null) {
                        if (typeof init.body === 'string') body = init.body;
                        else if (init.body instanceof URLSearchParams) body = init.body.toString();
                    }
                }
            } catch (_) {}

            let changed = false;
            let outBody = body;

            if (isApiUrl(url)) {
                const ct = headers['content-type'] || '';
                if (body) {
                    const res = tryMutateBody(body, ct, url);
                    outBody = res.body;
                    changed = res.changed;
                }

                pushApiLog({
                    ts: now(),
                    via: 'fetch',
                    method,
                    url: shortUrl(url),
                    rawUrl: url,
                    reqBody: outBody || body || '',
                    mutated: changed,
                    status: null,
                    resBody: '',
                });

                if (changed) {
                    if (init) init.body = outBody;
                    else if (isRequestObj) input = new Request(input.url, { method, headers, body: outBody });
                    else init = { method, headers, body: outBody };
                }

                if (CFG.duplicate && ['POST', 'PUT', 'PATCH'].includes(method) &&
                    CFG.dupKeywords.some((kw) => url.includes(kw))) {
                    setTimeout(() => {
                        try {
                            if (init) {
                                const cloneInit = Object.assign({}, init, { method, body: outBody });
                                nativeFetch(url, cloneInit).catch(() => {});
                            } else if (isRequestObj) {
                                nativeFetch(input.clone()).catch(() => {});
                            } else {
                                nativeFetch(url, { method, headers, body: outBody }).catch(() => {});
                            }
                            pushApiLog({
                                ts: now(),
                                via: 'fetch-dup',
                                method,
                                url: shortUrl(url),
                                rawUrl: url,
                                reqBody: outBody || body || '',
                                mutated: true,
                                status: 'DUP',
                                resBody: 'Дубликат отправлен',
                            });
                        } catch (_) {}
                    }, CFG.dupDelayMs);
                }
            }

            const response = await nativeFetch(input, init);

            if (isApiUrl(url)) {
                try {
                    const clone = response.clone();
                    clone.text().then((txt) => {
                        for (let i = apiLog.length - 1; i >= 0; i--) {
                            if (apiLog[i].rawUrl === url && apiLog[i].status === null) {
                                apiLog[i].status = response.status;
                                apiLog[i].resBody = txt;
                                break;
                            }
                        }
                        if (panelOpen && activeTab === 'log') renderPanel();
                    }).catch(() => {});
                } catch (_) {}
            }

            return response;
        };
    }

    // ==================== ПЕРЕХВАТ XHR ====================
    XHRProto.open = function (method, url) {
        this.__tw_method = (method || 'GET').toUpperCase();
        this.__tw_url = url;
        this.__tw_headers = {};
        this.__tw_changed = false;
        return nativeXhrOpen.apply(this, arguments);
    };

    XHRProto.setRequestHeader = function (k, v) {
        if (!this.__tw_headers) this.__tw_headers = {};
        this.__tw_headers[k] = { name: k, value: v };
        return nativeXhrSetHeader.apply(this, arguments);
    };

    XHRProto.send = function (body) {
        const url = this.__tw_url || '';
        const method = this.__tw_method || 'GET';
        const headersMap = this.__tw_headers || {};

        if (isApiUrl(url)) {
            let outBody = body;
            let changed = false;
            const ctEntry = Object.keys(headersMap).map((k) => headersMap[k]).find(
                (h) => h.name.toLowerCase() === 'content-type'
            );
            const ct = ctEntry ? ctEntry.value : '';

            if (typeof body === 'string' && body) {
                const res = tryMutateBody(body, ct, url);
                outBody = res.body;
                changed = res.changed;
            }

            const entry = {
                ts: now(),
                via: 'xhr',
                method,
                url: shortUrl(url),
                rawUrl: url,
                reqBody: outBody || body || '',
                mutated: changed,
                status: null,
                resBody: '',
            };
            pushApiLog(entry);

            if (changed) body = outBody;

            if (CFG.duplicate && ['POST', 'PUT', 'PATCH'].includes(method) &&
                CFG.dupKeywords.some((kw) => url.includes(kw))) {
                setTimeout(() => {
                    try {
                        const x2 = new XMLHttpRequest();
                        nativeXhrOpen.call(x2, method, url, true);
                        Object.keys(headersMap).forEach((k) => {
                            const h = headersMap[k];
                            try { nativeXhrSetHeader.call(x2, h.name, h.value); } catch (_) {}
                        });
                        x2.send(outBody || body);
                    } catch (_) {}
                }, CFG.dupDelayMs);
            }

            this.addEventListener('loadend', () => {
                try {
                    entry.status = this.status;
                    entry.resBody = this.responseText || '';
                    if (panelOpen && activeTab === 'log') renderPanel();
                } catch (_) {}
            });
        }

        return nativeXhrSend.call(this, body);
    };

    // ==================== АВТО-КЛИКЕР ====================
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

    function getPoint(rx, ry) {
        const c = getMainCanvas();
        const rect = c ? c.getBoundingClientRect() : {
            left: 0, top: 0, width: window.innerWidth, height: window.innerHeight,
        };
        const target = c || document.body || document.documentElement;
        return {
            x: rect.left + rect.width * rx,
            y: rect.top + rect.height * ry,
            target,
        };
    }

    function fireEvent(target, type, x, y, down) {
        if (!target) return;
        const mode = CFG.autoEvent;
        if (mode === 'pointer' || mode === 'all') {
            try {
                target.dispatchEvent(new PointerEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    view: window,
                    clientX: x,
                    clientY: y,
                    screenX: x,
                    screenY: y,
                    pointerId: 1,
                    pointerType: 'touch',
                    isPrimary: true,
                    button: 0,
                    buttons: down ? 1 : 0,
                }));
            } catch (_) {}
        }
        if (mode === 'mouse' || mode === 'all') {
            try {
                const mt = type === 'pointerdown' ? 'mousedown' : type === 'pointerup' ? 'mouseup' : 'mousemove';
                target.dispatchEvent(new MouseEvent(mt, {
                    bubbles: true,
                    cancelable: true,
                    composed: true,
                    view: window,
                    clientX: x,
                    clientY: y,
                    button: 0,
                    buttons: down ? 1 : 0,
                }));
            } catch (_) {}
        }
        if (mode === 'touch' || mode === 'all') {
            try {
                if (typeof TouchEvent !== 'undefined' && typeof Touch !== 'undefined') {
                    const tt = type === 'pointerdown' ? 'touchstart' : type === 'pointerup' ? 'touchend' : 'touchmove';
                    const t = new Touch({
                        identifier: 1,
                        target,
                        clientX: x,
                        clientY: y,
                        pageX: x + window.scrollX,
                        pageY: y + window.scrollY,
                    });
                    target.dispatchEvent(new TouchEvent(tt, {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        touches: tt === 'touchend' ? [] : [t],
                        targetTouches: tt === 'touchend' ? [] : [t],
                        changedTouches: [t],
                    }));
                }
            } catch (_) {}
        }
    }

    async function autoTick() {
        if (!CFG.autoRunning) return;
        const { x, y, target } = getPoint(CFG.autoX, CFG.autoY);
        fireEvent(target, 'pointerdown', x, y, true);
        if (CFG.autoHold > 0) await sleep(CFG.autoHold);
        fireEvent(target, 'pointerup', x, y, false);

        if (CFG.autoRunning) {
            autoTimer = setTimeout(autoTick, CFG.autoInterval);
        }
    }

    function startAuto() {
        if (CFG.autoRunning) return;
        CFG.autoRunning = true;
        showToast('Авто-кликер запущен');
        autoTick();
        if (panelOpen) renderPanel();
    }

    function stopAuto() {
        CFG.autoRunning = false;
        if (autoTimer) {
            clearTimeout(autoTimer);
            autoTimer = null;
        }
        showToast('Авто-кликер остановлен');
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

    function btnStyle(active, danger) {
        return {
            display: 'block',
            width: '100%',
            padding: '9px 12px',
            margin: '4px 0',
            borderRadius: '10px',
            border: '1px solid ' + (active ? '#8b6ee8' : 'rgba(255,255,255,0.12)'),
            background: danger
                ? 'rgba(179, 38, 30, 0.35)'
                : (active ? 'rgba(103, 80, 164, 0.75)' : 'rgba(255,255,255,0.06)'),
            color: '#fff',
            fontSize: '12px',
            textAlign: 'left',
            cursor: 'pointer',
            fontFamily: 'system-ui, sans-serif',
            boxSizing: 'border-box',
        };
    }

    function tabStyle(active) {
        return {
            flex: '1',
            padding: '8px 4px',
            borderRadius: '8px',
            border: 'none',
            background: active ? '#6750A4' : 'rgba(255,255,255,0.06)',
            color: '#fff',
            fontSize: '11px',
            fontWeight: active ? '600' : '400',
            cursor: 'pointer',
            fontFamily: 'system-ui, sans-serif',
        };
    }

    function createUi() {
        if (uiRoot) return;

        uiRoot = document.createElement('div');
        uiRoot.id = 'tw-v5-root';
        Object.assign(uiRoot.style, {
            position: 'fixed',
            inset: '0',
            pointerEvents: 'none',
            zIndex: '2147483000',
        });
        document.documentElement.appendChild(uiRoot);

        uiShadow = uiRoot.attachShadow({ mode: 'open' });

        fabEl = mk('button', {
            position: 'fixed',
            right: '16px',
            bottom: '20px',
            width: '54px',
            height: '54px',
            borderRadius: '16px',
            border: 'none',
            background: '#6750A4',
            color: '#fff',
            fontSize: '24px',
            boxShadow: '0 4px 14px rgba(0,0,0,.45)',
            cursor: 'pointer',
            pointerEvents: 'auto',
            zIndex: '2147483001',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
        }, '🗼', () => {
            panelOpen = !panelOpen;
            renderPanel();
        });
        uiShadow.appendChild(fabEl);
    }

    function createPanelDom() {
        panelEl = mk('div', {
            position: 'fixed',
            right: '12px',
            bottom: '84px',
            width: 'min(330px, calc(100vw - 24px))',
            maxHeight: '72vh',
            background: '#1D1B20',
            color: '#E6E0E9',
            borderRadius: '16px',
            boxShadow: '0 8px 28px rgba(0,0,0,.55)',
            border: '1px solid rgba(255,255,255,0.12)',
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
            if (panelEl) {
                panelEl.remove();
                panelEl = null;
            }
            return;
        }

        if (!panelEl) createPanelDom();
        panelEl.textContent = '';

        const header = mk('div', {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 12px',
            background: '#25232A',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            fontSize: '13px',
            fontWeight: '600',
        }, `Tower War Tool v5 · API:${apiLog.length}`);

        const closeBtn = mk('button', {
            background: 'transparent',
            border: 'none',
            color: '#fff',
            fontSize: '16px',
            cursor: 'pointer',
            padding: '2px 6px',
        }, '✕', () => {
            panelOpen = false;
            renderPanel();
        });
        header.appendChild(closeBtn);
        panelEl.appendChild(header);

        const tabs = mk('div', {
            display: 'flex',
            gap: '4px',
            padding: '8px',
            background: '#1D1B20',
        });

        const tabDefs = [
            ['spoof', 'Спуф'],
            ['log', 'Лог'],
            ['api', 'Запрос'],
            ['auto', 'Клик'],
        ];
        tabDefs.forEach(([id, label]) => {
            tabs.appendChild(mk('button', tabStyle(activeTab === id), label, () => {
                activeTab = id;
                renderPanel();
            }));
        });
        panelEl.appendChild(tabs);

        const body = mk('div', {
            padding: '8px 10px 12px',
            overflowY: 'auto',
            flex: '1',
            fontSize: '12px',
        });
        panelEl.appendChild(body);

        if (activeTab === 'spoof') renderSpoofTab(body);
        else if (activeTab === 'log') renderLogTab(body);
        else if (activeTab === 'api') renderApiTab(body);
        else if (activeTab === 'auto') renderAutoTab(body);
    }

    function addToggle(parent, label, key) {
        const active = !!CFG[key];
        parent.appendChild(mk('button', btnStyle(active), `${label}: ${active ? 'ВКЛ' : 'ВЫКЛ'}`, () => {
            CFG[key] = !CFG[key];
            saveCfg();
            renderPanel();
        }));
    }

    function renderSpoofTab(parent) {
        const bulkRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '8px' });
        bulkRow.appendChild(mk('button', Object.assign(btnStyle(true), { flex: '1', textAlign: 'center', padding: '6px 4px' }), 'Все ВКЛ', () => {
            ['zeroSpeed', 'priceOne', 'starsOne', 'advanceNext', 'resetNow', 'forceVip'].forEach((k) => CFG[k] = true);
            saveCfg();
            renderPanel();
        }));
        bulkRow.appendChild(mk('button', Object.assign(btnStyle(false, true), { flex: '1', textAlign: 'center', padding: '6px 4px' }), 'Все ВЫКЛ', () => {
            ['zeroSpeed', 'priceOne', 'starsOne', 'advanceNext', 'resetNow', 'forceVip'].forEach((k) => CFG[k] = false);
            saveCfg();
            renderPanel();
        }));
        parent.appendChild(bulkRow);

        addToggle(parent, 'speedUsedMs → 0', 'zeroSpeed');
        addToggle(parent, 'price → 1', 'priceOne');
        addToggle(parent, 'stars → 1', 'starsOne');
        addToggle(parent, 'advance → +1 / next', 'advanceNext');
        addToggle(parent, 'resetAt → now', 'resetNow');
        addToggle(parent, 'result.vip=true / ad=false', 'forceVip');

        parent.appendChild(mk('div', { marginTop: '8px', marginBottom: '4px', opacity: '0.75' }, `ticks: ${CFG.forceTicks === null ? 'выкл' : CFG.forceTicks}`));
        const ticksRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        [['выкл', null], ['50', 50], ['100', 100], ['500', 500]].forEach(([lbl, val]) => {
            ticksRow.appendChild(mk('button', Object.assign(btnStyle(CFG.forceTicks === val), {
                flex: '1', textAlign: 'center', padding: '6px 4px',
            }), lbl, () => {
                CFG.forceTicks = val;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(ticksRow);

        parent.appendChild(mk('div', { marginTop: '8px', marginBottom: '4px', opacity: '0.75' }, `seed: ${CFG.forceSeed === null ? 'выкл' : CFG.forceSeed}`));
        const seedRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        [['выкл', null], ['1', 1], ['42', 42], ['1337', 1337]].forEach(([lbl, val]) => {
            seedRow.appendChild(mk('button', Object.assign(btnStyle(CFG.forceSeed === val), {
                flex: '1', textAlign: 'center', padding: '6px 4px',
            }), lbl, () => {
                CFG.forceSeed = val;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(seedRow);

        parent.appendChild(mk('div', { marginTop: '8px', marginBottom: '4px', opacity: '0.75' }, `clanId: ${CFG.forceClanId === null ? 'выкл' : CFG.forceClanId}`));
        const clanRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        [['выкл', null], ['1', '1'], ['999', '999']].forEach(([lbl, val]) => {
            clanRow.appendChild(mk('button', Object.assign(btnStyle(CFG.forceClanId === val), {
                flex: '1', textAlign: 'center', padding: '6px 4px',
            }), lbl, () => {
                CFG.forceClanId = val;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(clanRow);

        parent.appendChild(mk('hr', { border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)', margin: '10px 0' }));
        addToggle(parent, 'Дублировать запросы (race)', 'duplicate');
        parent.appendChild(mk('div', { opacity: '0.65', fontSize: '11px', marginBottom: '6px' },
            'Дубликат отправляется для POST/PUT/PATCH с ключами key/attempt/order.'));
    }

    function renderLogTab(parent) {
        const topRow = mk('div', { display: 'flex', gap: '6px', marginBottom: '8px' });
        topRow.appendChild(mk('button', Object.assign(btnStyle(true), { flex: '1', textAlign: 'center', padding: '7px 4px' }), 'Копировать', () => {
            const txt = apiLog.map((e) => {
                return `[${new Date(e.ts).toLocaleTimeString()}] ${e.via} ${e.method} ${e.url}` +
                    `${e.mutated ? ' [MOD]' : ''} → ${e.status ?? '...'}\n` +
                    `REQ: ${String(e.reqBody || '').slice(0, 600)}\n` +
                    `RES: ${String(e.resBody || '').slice(0, 600)}`;
            }).join('\n\n') || 'Лог пуст';
            copyText(txt);
        }));
        topRow.appendChild(mk('button', Object.assign(btnStyle(false, true), { flex: '1', textAlign: 'center', padding: '7px 4px' }), 'Очистить', () => {
            apiLog.length = 0;
            renderPanel();
        }));
        parent.appendChild(topRow);

        if (!apiLog.length) {
            parent.appendChild(mk('div', { opacity: '0.6', padding: '10px 0' }, 'Запросов к /api пока не было.'));
            return;
        }

        const list = apiLog.slice(-50);
        for (let i = list.length - 1; i >= 0; i--) {
            const e = list[i];
            const box = mk('div', {
                background: 'rgba(255,255,255,0.05)',
                borderRadius: '10px',
                padding: '8px',
                marginBottom: '6px',
                border: '1px solid rgba(255,255,255,0.08)',
                wordBreak: 'break-word',
                fontSize: '11px',
            });

            box.appendChild(mk('div', { fontWeight: '600', color: e.mutated ? '#d0bcff' : '#fff' },
                `${e.method} ${e.url} ${e.mutated ? '[MOD]' : ''} → ${e.status ?? '...'}`));

            if (e.reqBody) {
                box.appendChild(mk('div', { opacity: '0.8', marginTop: '4px', maxHeight: '70px', overflow: 'hidden' },
                    'REQ: ' + String(e.reqBody).slice(0, 300)));
            }
            if (e.resBody) {
                box.appendChild(mk('div', { opacity: '0.7', marginTop: '3px', maxHeight: '70px', overflow: 'hidden' },
                    'RES: ' + String(e.resBody).slice(0, 300)));
            }
            parent.appendChild(box);
        }
    }

    function copyText(txt) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(txt).then(() => showToast('Скопировано')).catch(() => fallbackCopy(txt));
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
            showToast('Скопировано');
        } catch (_) { showToast('Не удалось скопировать'); }
    }

    let manualMethod = 'POST';
    let manualPath = '/api/';
    let manualBody = '{}';
    let manualResult = '';

    function renderApiTab(parent) {
        parent.appendChild(mk('div', { opacity: '0.75', marginBottom: '4px' }, 'Метод и путь (например /api/shop/daily):'));

        const methodRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        ['GET', 'POST', 'PUT', 'PATCH'].forEach((m) => {
            methodRow.appendChild(mk('button', Object.assign(btnStyle(manualMethod === m), {
                flex: '1', textAlign: 'center', padding: '6px 2px',
            }), m, () => {
                manualMethod = m;
                renderPanel();
            }));
        });
        parent.appendChild(methodRow);

        const pathInput = document.createElement('input');
        pathInput.type = 'text';
        pathInput.value = manualPath;
        Object.assign(pathInput.style, {
            width: '100%',
            boxSizing: 'border-box',
            padding: '8px',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.15)',
            background: '#2A2830',
            color: '#fff',
            fontSize: '12px',
            marginBottom: '6px',
            outline: 'none',
        });
        pathInput.addEventListener('input', () => { manualPath = pathInput.value; });
        parent.appendChild(pathInput);

        const bodyArea = document.createElement('textarea');
        bodyArea.value = manualBody;
        bodyArea.rows = 5;
        Object.assign(bodyArea.style, {
            width: '100%',
            boxSizing: 'border-box',
            padding: '8px',
            borderRadius: '8px',
            border: '1px solid rgba(255,255,255,0.15)',
            background: '#2A2830',
            color: '#fff',
            fontSize: '11px',
            fontFamily: 'monospace',
            marginBottom: '6px',
            outline: 'none',
            resize: 'vertical',
        });
        bodyArea.addEventListener('input', () => { manualBody = bodyArea.value; });
        parent.appendChild(bodyArea);

        parent.appendChild(mk('button', Object.assign(btnStyle(true), {
            textAlign: 'center',
            fontWeight: '600',
        }), 'Отправить запрос', async () => {
            manualResult = 'Отправка...';
            renderPanel();
            try {
                const init = {
                    method: manualMethod,
                    headers: { 'Content-Type': 'application/json' },
                };
                if (manualMethod !== 'GET' && manualMethod !== 'HEAD') {
                    init.body = manualBody || '{}';
                }
                const res = await nativeFetch(manualPath, init);
                const txt = await res.text();
                manualResult = `HTTP ${res.status}\n${txt.slice(0, 1500)}`;
            } catch (e) {
                manualResult = 'Ошибка: ' + e.message;
            }
            renderPanel();
        }));

        if (manualResult) {
            parent.appendChild(mk('pre', {
                marginTop: '8px',
                padding: '8px',
                background: 'rgba(0,0,0,0.35)',
                borderRadius: '8px',
                fontSize: '10.5px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight: '160px',
                overflowY: 'auto',
                color: '#d0bcff',
            }, manualResult));
        }
    }

    function renderAutoTab(parent) {
        parent.appendChild(mk('button', btnStyle(CFG.autoRunning), CFG.autoRunning ? '⏹ Остановить авто-кликер' : '▶️ Запустить авто-кликер', () => {
            if (CFG.autoRunning) stopAuto(); else startAuto();
        }));

        parent.appendChild(mk('div', { marginTop: '8px', marginBottom: '4px', opacity: '0.75' },
            `Точка клика: X ${Math.round(CFG.autoX * 100)}% / Y ${Math.round(CFG.autoY * 100)}%`));

        const presets = mk('div', { display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px' });
        [
            ['Центр', 0.5, 0.5],
            ['Низ-центр', 0.5, 0.85],
            ['Низ-право', 0.85, 0.85],
            ['Низ-лево', 0.15, 0.85],
            ['Верх-право', 0.85, 0.15],
        ].forEach(([lbl, x, y]) => {
            presets.appendChild(mk('button', Object.assign(btnStyle(CFG.autoX === x && CFG.autoY === y), {
                flex: '1 0 45%', textAlign: 'center', padding: '6px 4px',
            }), lbl, () => {
                CFG.autoX = x;
                CFG.autoY = y;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(presets);

        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '0.75' }, `Интервал: ${CFG.autoInterval} мс`));
        const intRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        [80, 150, 300, 500].forEach((ms) => {
            intRow.appendChild(mk('button', Object.assign(btnStyle(CFG.autoInterval === ms), {
                flex: '1', textAlign: 'center', padding: '6px 2px',
            }), String(ms), () => {
                CFG.autoInterval = ms;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(intRow);

        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '0.75' }, `Удержание: ${CFG.autoHold} мс`));
        const holdRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        [0, 40, 120, 300].forEach((ms) => {
            holdRow.appendChild(mk('button', Object.assign(btnStyle(CFG.autoHold === ms), {
                flex: '1', textAlign: 'center', padding: '6px 2px',
            }), ms === 0 ? 'тап' : String(ms), () => {
                CFG.autoHold = ms;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(holdRow);

        parent.appendChild(mk('div', { marginBottom: '4px', opacity: '0.75' }, `Тип событий: ${CFG.autoEvent}`));
        const evRow = mk('div', { display: 'flex', gap: '4px', marginBottom: '6px' });
        ['all', 'pointer', 'touch', 'mouse'].forEach((ev) => {
            evRow.appendChild(mk('button', Object.assign(btnStyle(CFG.autoEvent === ev), {
                flex: '1', textAlign: 'center', padding: '6px 2px',
            }), ev, () => {
                CFG.autoEvent = ev;
                saveCfg();
                renderPanel();
            }));
        });
        parent.appendChild(evRow);
    }

    // ==================== ХОТКЕИ ====================
    window.addEventListener('keydown', (e) => {
        if (e.key === 'F8') {
            e.preventDefault();
            CFG.autoRunning ? stopAuto() : startAuto();
        } else if (e.key === 'F9') {
            e.preventDefault();
            stopAuto();
        }
    }, true);

    // ==================== ИНИЦИАЛИЗАЦИЯ ====================
    function mountUiWhenReady() {
        if (!document.documentElement) return;
        createUi();
        renderPanel();
        showToast('TW Tool v5 загружен (CSP-safe)');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountUiWhenReady, { once: true });
    } else {
        mountUiWhenReady();
    }

    console.log('[TW v5] CSP-safe userscript активен. Сеть перехвачена.');
})();