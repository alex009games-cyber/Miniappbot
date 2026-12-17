/*!
 * Fishing Place Auto-Fisher v4.0.0
 * Умный бот: MutationObserver + AudioContext-детект поклёвки, автоподбор режима мини-игры,
 * обход Shadow DOM, обработка застреваний, сохранение настроек.
 *
 * Меню: MaterialMenu by alex009games-cyber
 * Репозиторий меню: https://github.com/alex009games-cyber/TelegramScriptMenu
 */
(function () {
    'use strict';

    if (window.__AF_V4_INSTALLED__) return;
    window.__AF_V4_INSTALLED__ = true;

    // ==================== URL МЕНЮ ====================
    const MENU_URL = 'https://cdn.jsdelivr.net/gh/alex009games-cyber/TelegramScriptMenu@main/MaterialDesign/MaterialDesign.js';
    const MENU_URL_RAW = 'https://raw.githubusercontent.com/alex009games-cyber/TelegramScriptMenu/main/MaterialDesign/MaterialDesign.js';

    // ==================== КОНФИГ (сохраняется в localStorage) ====================
    const STORAGE_KEY = 'af_v4_config';
    const DEFAULT_CONFIG = {
        castPoint: { x: 0.5, y: 0.55 },
        castHoldMs: 60,
        castDelayAfter: 1500,       // ждём анимацию заброса
        biteTimeoutMs: 6000,
        bitePollMs: 120,
        reelMode: 'auto',           // auto | pulse | hold | tap | drag
        reelDurationMs: 2000,
        pulseDownMs: 90,
        pulseUpMs: 65,
        dragStepMs: 90,
        dragStepPx: 3,
        autoClosePopups: true,
        popupScanIntervalMs: 450,
        autoCheckEnergy: true,
        stopOnZeroEnergy: true,
        eventMode: 'pointer',       // pointer | touch | mouse
        humanize: true,
        jitter: 0.03,
        useAudioDetect: true,
        useMutationDetect: true,
        showHud: true,
        debugLog: true,
        profile: 'custom',
    };

    let CONFIG = Object.assign({}, DEFAULT_CONFIG, loadConfig());

    function loadConfig() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return {};
            return JSON.parse(raw) || {};
        } catch (_) { return {}; }
    }
    function saveConfig() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(CONFIG)); } catch (_) {}
    }

    // ==================== СОСТОЯНИЕ ====================
    let isRunning = false;
    let stopRequested = false;
    let loopTimeout = null;
    let cycleCount = 0;
    let catchCount = 0;
    let currentPhase = 'Ожидание';
    let phaseStartedAt = Date.now();
    let fabElement = null;
    let hudElement = null;
    let menuReady = false;
    let lastPopupClickTs = 0;
    const popupCooldownMs = 900;
    const events = []; // последние события для HUD

    // Статистика по режимам мини-игры (для auto)
    const reelStats = {
        pulse: { win: 0, lose: 0 },
        hold: { win: 0, lose: 0 },
        tap: { win: 0, lose: 0 },
        drag: { win: 0, lose: 0 },
    };

    // ==================== УТИЛИТЫ ====================
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rand = (min, max) => Math.random() * (max - min) + min;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    function humanDelay(base) {
        return CONFIG.humanize ? Math.max(5, base + rand(-0.2, 0.25) * base) : base;
    }

    function logEvent(type, msg) {
        events.push({ ts: Date.now(), type, msg });
        if (events.length > 12) events.shift();
        if (CONFIG.debugLog) console.log('[AF]', type, msg);
        updateHud();
    }

    function setPhase(phase) {
        const now = Date.now();
        if (phase === currentPhase && now - phaseStartedAt > 12000) {
            logEvent('STUCK', `Фаза "${currentPhase}" висит ${Math.round((now - phaseStartedAt)/1000)}с, сброс`);
            attemptRecover();
            return;
        }
        if (phase !== currentPhase) {
            currentPhase = phase;
            phaseStartedAt = now;
        }
        updateHud();
    }

    function updateHud() {
        if (!CONFIG.showHud) {
            if (hudElement) { hudElement.remove(); hudElement = null; }
            return;
        }
        if (!hudElement) {
            hudElement = document.createElement('div');
            hudElement.id = 'af-hud';
            Object.assign(hudElement.style, {
                position: 'fixed', left: '10px', bottom: '10px',
                zIndex: '2147482500',
                background: 'rgba(18,16,22,0.86)', color: '#fff',
                fontFamily: 'ui-monospace, Menlo, monospace',
                fontSize: '10.5px', lineHeight: '1.35',
                padding: '7px 10px', borderRadius: '10px',
                pointerEvents: 'none', maxWidth: '240px',
                boxShadow: '0 2px 8px rgba(0,0,0,.4)',
                whiteSpace: 'pre-line',
            });
            document.documentElement.appendChild(hudElement);
        }
        const last = events.slice(-4).map((e) => {
            const t = ((Date.now() - e.ts) / 1000).toFixed(1);
            return `+${t}s ${e.type}: ${e.msg}`;
        }).join('\n');
        hudElement.textContent =
            `AF v4.0 | ${isRunning ? '▶ ON' : '■ OFF'} | ${currentPhase}\n` +
            `Цикл: ${cycleCount} | Улов: ${catchCount} | Режим: ${CONFIG.reelMode}\n` +
            last;
    }

    // ==================== ПОИСК CANVAS ====================
    function getMainCanvas() {
        const cs = Array.from(document.querySelectorAll('canvas'));
        if (!cs.length) return null;
        cs.sort((a, b) => {
            const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
            return rb.width * rb.height - ra.width * ra.height;
        });
        const c = cs[0], r = c.getBoundingClientRect();
        return (r.width > 50 && r.height > 50) ? c : null;
    }

    function getCanvasPoint(rx, ry) {
        const c = getMainCanvas();
        if (!c) return { x: innerWidth * rx, y: innerHeight * ry, target: document.body };
        const r = c.getBoundingClientRect();
        const jx = CONFIG.humanize ? rand(-CONFIG.jitter, CONFIG.jitter) : 0;
        const jy = CONFIG.humanize ? rand(-CONFIG.jitter, CONFIG.jitter) : 0;
        return {
            x: r.left + r.width * clamp(rx + jx, 0.02, 0.98),
            y: r.top + r.height * clamp(ry + jy, 0.02, 0.98),
            target: c,
        };
    }

    // ==================== ЭМУЛЯЦИЯ ВВОДА ====================
    function firePointer(target, type, x, y, down) {
        if (!target) return;
        const init = {
            bubbles: true, cancelable: true, composed: true,
            view: window, clientX: x, clientY: y, screenX: x, screenY: y,
            button: 0, buttons: down ? 1 : 0,
            pointerId: 1, pointerType: CONFIG.eventMode === 'touch' ? 'touch' : 'mouse',
            isPrimary: true, width: 1, height: 1, pressure: down ? 0.5 : 0,
        };
        try {
            target.dispatchEvent(typeof PointerEvent !== 'undefined' ? new PointerEvent(type, init) : new MouseEvent(type.replace('pointer', 'mouse'), init));
        } catch (_) {}
    }
    function fireTouch(target, type, x, y) {
        if (!target || typeof TouchEvent === 'undefined') return;
        try {
            const t = new Touch({ identifier: 1, target, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY });
            target.dispatchEvent(new TouchEvent(type, {
                bubbles: true, cancelable: true, composed: true,
                touches: type === 'touchend' ? [] : [t],
                targetTouches: type === 'touchend' ? [] : [t],
                changedTouches: [t],
            }));
        } catch (_) {}
    }
    function fireMouse(target, type, x, y, down) {
        if (!target) return;
        try {
            target.dispatchEvent(new MouseEvent(type, {
                bubbles: true, cancelable: true, composed: true, view: window,
                clientX: x, clientY: y, button: 0, buttons: down ? 1 : 0,
            }));
        } catch (_) {}
    }
    function pDown(t, x, y) {
        if (CONFIG.eventMode === 'touch') fireTouch(t, 'touchstart', x, y);
        else if (CONFIG.eventMode === 'mouse') fireMouse(t, 'mousedown', x, y, true);
        else firePointer(t, 'pointerdown', x, y, true);
    }
    function pUp(t, x, y) {
        if (CONFIG.eventMode === 'touch') fireTouch(t, 'touchend', x, y);
        else if (CONFIG.eventMode === 'mouse') fireMouse(t, 'mouseup', x, y, false);
        else firePointer(t, 'pointerup', x, y, false);
    }
    function pMove(t, x, y) {
        if (CONFIG.eventMode === 'touch') fireTouch(t, 'touchmove', x, y);
        else if (CONFIG.eventMode === 'mouse') fireMouse(t, 'mousemove', x, y, false);
        else firePointer(t, 'pointermove', x, y, true);
    }

    async function tapAt(rx, ry, holdMs) {
        const { x, y, target } = getCanvasPoint(rx, ry);
        pDown(target, x, y);
        if (holdMs > 0) await sleep(humanDelay(holdMs));
        pUp(target, x, y);
    }
    async function tapElement(el) {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        try { el.click(); } catch (_) {}
        pDown(el, x, y); await sleep(30); pUp(el, x, y);
        return true;
    }

    // ==================== DOM-АНАЛИЗ (с обходом Shadow DOM) ====================
    function isVisible(el) {
        if (!el || !el.isConnected) return false;
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity || '1') < 0.05) return false;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    }
    function isOurUi(el) { return !!(el && (el.closest('#mm-root') || el.closest('#af-hud'))); }

    function walkAll(root, cb) {
        cb(root);
        if (root.shadowRoot) walkAll(root.shadowRoot, cb);
        const kids = root.children || [];
        for (let i = 0; i < kids.length; i++) walkAll(kids[i], cb);
    }
    function collectElements(selector) {
        const out = [];
        walkAll(document.body || document.documentElement, (el) => {
            try {
                if (el.matches && el.matches(selector)) out.push(el);
            } catch (_) {}
        });
        return out;
    }

    const RE_POPUP = /^(забрать|продолжить|далее|ок|окей|хорошо|закрыть|получить|награда|отлично|супер|круто|collect|claim|continue|next|ok|close|awesome|nice|got it|tap to continue)$/i;
    const RE_CAST = /^(забросить|заброс|ловить|cast|fish|бросить)$/i;
    const RE_BACK = /^(назад|отмена|закрыть|back|cancel|close)$/i;
    const RE_BITE = /клю[её]т|подсекай|тяни|жми|клик|bite|hook|pull|now!|сейчас/i;
    const RE_BAD = /settings|настройки|магазин|shop|profile|профиль|инвентарь|inventory|звук|sound|лидер|leader|рейтинг|rating/i;

    function findPopupButton() {
        if (!CONFIG.autoClosePopups) return null;
        if (Date.now() - lastPopupClickTs < popupCooldownMs) return null;
        const candidates = collectElements('button, [role="button"], a, div[class*="btn"], div[class*="button"], span[class*="btn"], span[class*="button"]');
        let best = null, bestScore = -1;
        for (const el of candidates) {
            if (!isVisible(el) || isOurUi(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.top < 100) continue; // верхняя панель (энергия)
            if (r.width > innerWidth * 0.92 && r.height > innerHeight * 0.92) continue;
            const txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
            const cls = typeof el.className === 'string' ? el.className : '';
            let score = 0;
            if (RE_POPUP.test(txt)) score += 50;
            else if (/забрать|продолж|получ|collect|claim|continue|close|закрыть/i.test(txt) && txt.length < 40) score += 35;
            if (/modal|popup|dialog|reward|result|catch|win|claim/i.test(cls)) score += 20;
            const cx = Math.abs((r.left + r.width / 2) - innerWidth / 2) / innerWidth;
            const cy = Math.abs((r.top + r.height / 2) - innerHeight * 0.58) / innerHeight;
            score += (1 - Math.min(1, cx + cy)) * 15;
            if (RE_BAD.test(txt)) score -= 40;
            if (score > bestScore && score >= 40) { bestScore = score; best = el; }
        }
        return best;
    }

    function findCastButton() {
        for (const el of collectElements('button, [role="button"]')) {
            if (!isVisible(el) || isOurUi(el)) continue;
            const txt = (el.innerText || el.textContent || '').trim();
            if (RE_CAST.test(txt)) return el;
        }
        return null;
    }

    function findBackButton() {
        for (const el of collectElements('button, [role="button"]')) {
            if (!isVisible(el) || isOurUi(el)) continue;
            const txt = (el.innerText || el.textContent || '').trim();
            if (RE_BACK.test(txt) && txt.length < 20) return el;
        }
        return null;
    }

    function detectZeroEnergy() {
        if (!CONFIG.autoCheckEnergy) return false;
        const els = collectElements('header, nav, div, span');
        for (const el of els) {
            if (isOurUi(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.top > 150 || r.width <= 0) continue;
            if (el.children.length > 6) continue;
            const t = (el.textContent || '').trim();
            if (!t || t.length > 40) continue;
            const m = t.match(/(\d+)\s*\/\s*(\d+)/);
            if (m) {
                const cur = parseInt(m[1], 10), max = parseInt(m[2], 10);
                if (max >= 5 && max <= 999 && cur <= 0) return true;
            }
        }
        return false;
    }

    // ==================== ДЕТЕКТ ПОКЛЁВКИ ====================

    // 1) DOM-текст
    function hasBitePromptDom() {
        const els = collectElements('div, span, button, p');
        for (const el of els) {
            if (isOurUi(el) || !isVisible(el)) continue;
            if (el.children.length > 2) continue;
            const t = (el.textContent || '').trim();
            if (t.length > 0 && t.length < 32 && RE_BITE.test(t)) return true;
        }
        return false;
    }

    // 2) MutationObserver — любые подозрительные изменения
    let biteObserver = null;
    let biteDetectedByMutation = false;
    function startBiteObserver() {
        biteDetectedByMutation = false;
        if (!CONFIG.useMutationDetect) return;
        if (biteObserver) biteObserver.disconnect();
        try {
            biteObserver = new MutationObserver((muts) => {
                for (const m of muts) {
                    if (m.type === 'characterData') {
                        const t = m.target.textContent || '';
                        if (t.length < 60 && RE_BITE.test(t)) {
                            biteDetectedByMutation = true;
                            return;
                        }
                    } else if (m.type === 'childList') {
                        for (const n of m.addedNodes) {
                            if (n.nodeType === 1 && isVisible(n)) {
                                const t = (n.textContent || '').trim();
                                if (t.length > 0 && t.length < 60 && RE_BITE.test(t)) {
                                    biteDetectedByMutation = true;
                                    return;
                                }
                            }
                        }
                    } else if (m.type === 'attributes') {
                        const t = (m.target.textContent || '').trim();
                        if (t.length > 0 && t.length < 60 && RE_BITE.test(t)) {
                            biteDetectedByMutation = true;
                            return;
                        }
                    }
                }
            });
            biteObserver.observe(document.body || document.documentElement, {
                childList: true, subtree: true, characterData: true,
                attributes: true, attributeFilter: ['class', 'style', 'aria-label', 'data-state', 'data-bite'],
            });
        } catch (_) {}
    }
    function stopBiteObserver() {
        if (biteObserver) { try { biteObserver.disconnect(); } catch (_) {} biteObserver = null; }
    }

    // 3) Аудио-детект: перехват AudioContext
    let audioCtxActive = false;
    function patchAudioForBiteDetection() {
        if (window.__AF_AUDIO_PATCHED__) return;
        window.__AF_AUDIO_PATCHED__ = true;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            const origCreateBufferSource = AC.prototype.createBufferSource;
            AC.prototype.createBufferSource = function () {
                const src = origCreateBufferSource.apply(this, arguments);
                try {
                    const origStart = src.start.bind(src);
                    src.start = function () {
                        audioCtxActive = true;
                        return origStart.apply(this, arguments);
                    };
                } catch (_) {}
                return src;
            };
        } catch (_) {}
    }

    // 4) Canvas-диф (работает только если WebGL отдаёт кадр)
    const vision = {
        offscreen: null, ctx: null, prev: null, readable: true, failCount: 0,
        sample() {
            if (!this.readable) return null;
            const c = getMainCanvas();
            if (!c) return null;
            try {
                if (!this.offscreen) {
                    this.offscreen = document.createElement('canvas');
                    this.offscreen.width = 40; this.offscreen.height = 40;
                    this.ctx = this.offscreen.getContext('2d', { willReadFrequently: true });
                }
                const ctx = this.ctx;
                if (!ctx) return null;
                ctx.clearRect(0, 0, 40, 40);
                ctx.drawImage(c, c.width * 0.25, c.height * 0.25, c.width * 0.5, c.height * 0.5, 0, 0, 40, 40);
                const d = ctx.getImageData(0, 0, 40, 40).data;
                let nz = 0, sum = 0;
                for (let i = 0; i < d.length; i += 16) {
                    if (d[i + 3] > 10 && (d[i] + d[i + 1] + d[i + 2]) > 15) nz++;
                    sum += d[i] + d[i + 1] + d[i + 2];
                }
                if (nz === 0) {
                    if (++this.failCount > 5) { this.readable = false; }
                    return null;
                }
                const avg = sum / (d.length / 16) / 3;
                let diff = 0;
                if (this.prev) {
                    for (let i = 0; i < d.length; i += 16) {
                        diff += Math.abs(d[i] - this.prev[i]) + Math.abs(d[i + 1] - this.prev[i + 1]) + Math.abs(d[i + 2] - this.prev[i + 2]);
                    }
                    diff /= (d.length / 16);
                }
                this.prev = d.slice();
                return { avg, diff, nz };
            } catch (_) { this.readable = false; return null; }
        },
        reset() { this.prev = null; },
    };

    // ==================== ШАГИ ЦИКЛА ====================
    async function tryClosePopups() {
        const btn = findPopupButton();
        if (!btn) return false;
        setPhase('Закрытие окна');
        lastPopupClickTs = Date.now();
        await tapElement(btn);
        await sleep(humanDelay(350));
        return true;
    }

    async function tryCast() {
        setPhase('Заброс');
        const btn = findCastButton();
        if (btn) { await tapElement(btn); return; }
        await tapAt(CONFIG.castPoint.x, CONFIG.castPoint.y, humanDelay(CONFIG.castHoldMs));
    }

    async function waitForBite() {
        setPhase('Ожидание поклёвки');
        startBiteObserver();
        vision.reset();
        const start = Date.now();
        let lastSample = vision.sample();
        let detected = null;

        while (isRunning && Date.now() - start < CONFIG.biteTimeoutMs) {
            await sleep(CONFIG.bitePollMs + (CONFIG.humanize ? rand(-20, 30) : 0));
            if (!isRunning) break;

            if (biteDetectedByMutation) { detected = 'mutation'; break; }
            if (hasBitePromptDom()) { detected = 'dom'; break; }
            if (audioCtxActive) { detected = 'audio'; break; }

            if (CONFIG.eventMode !== 'canvas-off') {
                const cur = vision.sample();
                if (cur && lastSample) {
                    const d = Math.abs(cur.avg - lastSample.avg) + cur.diff * 0.7;
                    if (d > 14) { detected = 'canvas'; break; }
                }
                lastSample = cur;
            }

            if (detectZeroEnergy() && CONFIG.stopOnZeroEnergy) {
                stopBiteObserver();
                return false;
            }
        }
        stopBiteObserver();

        if (detected) {
            logEvent('BITE', `обнаружено (${detected})`);
            return true;
        }
        // Таймаут — всё равно пробуем подсечь
        logEvent('BITE', 'таймаут, всё равно подсекаю');
        return true;
    }

    async function hookFish() {
        setPhase('Подсечка');
        await tapAt(CONFIG.castPoint.x, CONFIG.castPoint.y, humanDelay(60));
        await sleep(humanDelay(160));
    }

    function pickBestMode() {
        if (CONFIG.reelMode !== 'auto') return CONFIG.reelMode;
        // Авто: если были победы, выбираем лучший; иначе round-robin первые 3 цикла
        const modes = ['pulse', 'hold', 'tap'];
        let best = 'pulse', bestScore = -1;
        for (const m of modes) {
            const s = reelStats[m];
            const total = s.win + s.lose;
            if (total === 0) return m; // ещё не пробовали — пробуем
            const score = s.win / total + s.win * 0.5;
            if (score > bestScore) { bestScore = score; best = m; }
        }
        return best;
    }

    async function playReel() {
        const mode = pickBestMode();
        setPhase(`Мини-игра (${mode})`);
        logEvent('REEL', `режим ${mode}`);
        const deadline = Date.now() + CONFIG.reelDurationMs;
        const p = getCanvasPoint(CONFIG.castPoint.x, CONFIG.castPoint.y);
        const { x, y, target } = p;

        if (mode === 'hold') {
            pDown(target, x, y);
            while (isRunning && Date.now() < deadline) {
                await sleep(80);
                if (findPopupButton()) break;
            }
            pUp(target, x, y);
        } else if (mode === 'tap') {
            while (isRunning && Date.now() < deadline) {
                pDown(target, x, y);
                await sleep(humanDelay(30));
                pUp(target, x, y);
                if (findPopupButton()) break;
                await sleep(humanDelay(80));
            }
        } else if (mode === 'drag') {
            // Имитация движения влево-вправо по canvas
            pDown(target, x, y);
            const start = Date.now();
            const dir = 1;
            while (isRunning && Date.now() < deadline) {
                const t = (Date.now() - start) / 300;
                const offsetX = Math.sin(t) * CONFIG.dragStepPx * 15;
                pMove(target, x + offsetX, y);
                await sleep(CONFIG.dragStepMs);
                if (findPopupButton()) break;
            }
            pUp(target, x, y);
        } else {
            // pulse
            while (isRunning && Date.now() < deadline) {
                pDown(target, x, y);
                await sleep(humanDelay(CONFIG.pulseDownMs));
                if (!isRunning) { pUp(target, x, y); break; }
                pUp(target, x, y);
                if (findPopupButton()) break;
                await sleep(humanDelay(CONFIG.pulseUpMs));
            }
        }
    }

    async function collectReward(mode) {
        setPhase('Сбор награды');
        await sleep(humanDelay(280));
        let closed = false;
        for (let i = 0; i < 3; i++) {
            if (await tryClosePopups()) { closed = true; break; }
            await tapAt(0.50, 0.70, 40);
            await sleep(humanDelay(240));
        }
        if (!closed) {
            try {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
            } catch (_) {}
        }
        // Учёт статистики
        if (closed) {
            catchCount++;
            reelStats[mode] = reelStats[mode] || { win: 0, lose: 0 };
            reelStats[mode].win++;
            logEvent('CATCH', `поймано (${mode})`);
        } else {
            reelStats[mode] = reelStats[mode] || { win: 0, lose: 0 };
            reelStats[mode].lose++;
            logEvent('MISS', `не поймано (${mode})`);
        }
    }

    // ==================== ОБРАБОТКА ЗАСТРЕВАНИЯ ====================
    function attemptRecover() {
        logEvent('RECOVER', 'попытка сброса');
        try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (_) {}
        const back = findBackButton();
        if (back) { tapElement(back); }
        phaseStartedAt = Date.now();
    }

    // ==================== ГЛАВНЫЙ ЦИКЛ ====================
    async function fishingCycle() {
        if (!isRunning) return;
        if (document.visibilityState === 'hidden') {
            setPhase('Пауза (вкладка скрыта)');
            await sleep(600);
            return scheduleNext(150);
        }

        // Попап?
        if (await tryClosePopups()) return scheduleNext(100);

        // Энергия?
        if (detectZeroEnergy() && CONFIG.stopOnZeroEnergy) {
            setPhase('Стоп: 0 энергии');
            return stopBot(true);
        }

        // Заброс
        await tryCast();
        await sleep(humanDelay(400));

        // Анимация заброса
        setPhase('Анимация заброса');
        await sleep(humanDelay(CONFIG.castDelayAfter));

        // Ожидание поклёвки
        const ok = await waitForBite();
        if (!isRunning) return;
        if (!ok) return scheduleNext(200);

        // Подсечка
        await hookFish();

        // Мини-игра
        const mode = pickBestMode();
        await playReel();

        // Сбор награды
        await collectReward(mode);

        cycleCount++;
        updateHud();

        // Пауза
        setPhase('Пауза');
        await sleep(humanDelay(500));
        scheduleNext(50);
    }

    function scheduleNext(delayMs) {
        if (!isRunning) return;
        if (loopTimeout) clearTimeout(loopTimeout);
        loopTimeout = setTimeout(() => {
            fishingCycle().catch((e) => {
                console.error('[AF] Ошибка:', e);
                if (isRunning) scheduleNext(400);
            });
        }, delayMs);
    }

    function startBot() {
        if (isRunning) return;
        isRunning = true;
        stopRequested = false;
        logEvent('START', 'запуск');
        scheduleNext(0);
        rebuildMenu();
    }

    function stopBot(silent) {
        isRunning = false;
        stopRequested = true;
        if (loopTimeout) { clearTimeout(loopTimeout); loopTimeout = null; }
        if (!silent) logEvent('STOP', `циклов: ${cycleCount}, улов: ${catchCount}`);
        rebuildMenu();
    }

    // ==================== ЗАГРУЗКА MaterialMenu ====================
    function loadScriptTag(url, timeoutMs) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            let done = false;
            const timer = setTimeout(() => { if (!done) { done = true; s.remove(); reject(new Error('timeout ' + url)); } }, timeoutMs || 5000);
            s.src = url; s.crossOrigin = 'anonymous';
            s.onload = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
            s.onerror = () => { if (!done) { done = true; clearTimeout(timer); s.remove(); reject(new Error('script ' + url)); } };
            (document.head || document.documentElement).appendChild(s);
        });
    }
    async function loadViaFetch(url) {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const code = await res.text();
        const s = document.createElement('script');
        s.textContent = code;
        (document.head || document.documentElement).appendChild(s);
        s.remove();
    }
    async function ensureMenuLoaded() {
        if (typeof MaterialMenu !== 'undefined') return true;
        const attempts = [
            () => loadScriptTag(MENU_URL, 5000),
            () => loadViaFetch(MENU_URL),
            () => loadScriptTag(MENU_URL_RAW, 5000),
            () => loadViaFetch(MENU_URL_RAW),
        ];
        for (const a of attempts) {
            try {
                await a();
                if (typeof MaterialMenu !== 'undefined') return true;
            } catch (_) {}
        }
        return false;
    }

    // ==================== ПУНКТЫ МЕНЮ ====================
    function getMenuItems() {
        return [
            {
                label: isRunning ? '⏹ Остановить' : '▶️ Запустить',
                icon: isRunning ? 'close' : 'star',
                onClick: () => { isRunning ? stopBot(false) : startBot(); },
            },
            {
                label: `Статистика: ${catchCount}/${cycleCount}`,
                icon: 'info',
                onClick: () => {
                    const stats = Object.entries(reelStats)
                        .filter(([, s]) => s.win + s.lose > 0)
                        .map(([m, s]) => `${m}: ${s.win}/${s.win + s.lose}`)
                        .join('\n');
                    alert(
                        `Fishing Place AF v4.0\n` +
                        `Статус: ${isRunning ? 'РАБОТАЕТ' : 'ОСТАНОВЛЕН'}\n` +
                        `Фаза: ${currentPhase}\n` +
                        `Циклов: ${cycleCount}\n` +
                        `Улов: ${catchCount}\n` +
                        `Canvas-вижн: ${vision.readable ? 'OK' : 'недоступен'}\n` +
                        `Аудио-детект: ${audioCtxActive ? 'был активен' : 'не задействован'}\n\n` +
                        `Мини-игра:\n${stats || '(нет данных)'}`
                    );
                },
            },
            { divider: true },
            {
                label: `Режим мини-игры: ${CONFIG.reelMode}`,
                icon: 'settings',
                children: [
                    { label: 'Авто (лучший)', onClick: () => { CONFIG.reelMode = 'auto'; saveConfig(); rebuildMenu(); } },
                    { label: 'Пульсация', onClick: () => { CONFIG.reelMode = 'pulse'; saveConfig(); rebuildMenu(); } },
                    { label: 'Удержание', onClick: () => { CONFIG.reelMode = 'hold'; saveConfig(); rebuildMenu(); } },
                    { label: 'Тапы', onClick: () => { CONFIG.reelMode = 'tap'; saveConfig(); rebuildMenu(); } },
                    { label: 'Drag (движение)', onClick: () => { CONFIG.reelMode = 'drag'; saveConfig(); rebuildMenu(); } },
                ],
            },
            {
                label: `Тип событий: ${CONFIG.eventMode}`,
                icon: 'settings',
                children: [
                    { label: 'Pointer (PixiJS)', onClick: () => { CONFIG.eventMode = 'pointer'; saveConfig(); rebuildMenu(); } },
                    { label: 'Touch', onClick: () => { CONFIG.eventMode = 'touch'; saveConfig(); rebuildMenu(); } },
                    { label: 'Mouse', onClick: () => { CONFIG.eventMode = 'mouse'; saveConfig(); rebuildMenu(); } },
                ],
            },
            {
                label: `Ожидание поклёвки: ${CONFIG.biteTimeoutMs}мс`,
                icon: 'refresh',
                children: [
                    { label: '3000', onClick: () => { CONFIG.biteTimeoutMs = 3000; saveConfig(); rebuildMenu(); } },
                    { label: '6000', onClick: () => { CONFIG.biteTimeoutMs = 6000; saveConfig(); rebuildMenu(); } },
                    { label: '9000', onClick: () => { CONFIG.biteTimeoutMs = 9000; saveConfig(); rebuildMenu(); } },
                ],
            },
            {
                label: `Задержка после заброса: ${CONFIG.castDelayAfter}мс`,
                icon: 'refresh',
                children: [
                    { label: '500', onClick: () => { CONFIG.castDelayAfter = 500; saveConfig(); rebuildMenu(); } },
                    { label: '1500', onClick: () => { CONFIG.castDelayAfter = 1500; saveConfig(); rebuildMenu(); } },
                    { label: '2500', onClick: () => { CONFIG.castDelayAfter = 2500; saveConfig(); rebuildMenu(); } },
                ],
            },
            {
                label: `Мини-игра: ${CONFIG.reelDurationMs}мс`,
                icon: 'refresh',
                children: [
                    { label: '1500', onClick: () => { CONFIG.reelDurationMs = 1500; saveConfig(); rebuildMenu(); } },
                    { label: '2000', onClick: () => { CONFIG.reelDurationMs = 2000; saveConfig(); rebuildMenu(); } },
                    { label: '3000', onClick: () => { CONFIG.reelDurationMs = 3000; saveConfig(); rebuildMenu(); } },
                ],
            },
            {
                label: `Точка заброса: Y=${Math.round(CONFIG.castPoint.y * 100)}%`,
                icon: 'settings',
                children: [
                    { label: '50%', onClick: () => { CONFIG.castPoint.y = 0.50; saveConfig(); rebuildMenu(); } },
                    { label: '55%', onClick: () => { CONFIG.castPoint.y = 0.55; saveConfig(); rebuildMenu(); } },
                    { label: '62%', onClick: () => { CONFIG.castPoint.y = 0.62; saveConfig(); rebuildMenu(); } },
                    { label: '70%', onClick: () => { CONFIG.castPoint.y = 0.70; saveConfig(); rebuildMenu(); } },
                ],
            },
            {
                label: `HUD: ${CONFIG.showHud ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.showHud = !CONFIG.showHud; saveConfig(); updateHud(); rebuildMenu(); },
            },
            {
                label: `Закрывать попапы: ${CONFIG.autoClosePopups ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.autoClosePopups = !CONFIG.autoClosePopups; saveConfig(); rebuildMenu(); },
            },
            {
                label: `Стоп при 0 энергии: ${CONFIG.stopOnZeroEnergy ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.stopOnZeroEnergy = !CONFIG.stopOnZeroEnergy; saveConfig(); rebuildMenu(); },
            },
            {
                label: 'Сбросить статистику',
                icon: 'delete',
                danger: true,
                onClick: () => {
                    reelStats.pulse = { win: 0, lose: 0 };
                    reelStats.hold = { win: 0, lose: 0 };
                    reelStats.tap = { win: 0, lose: 0 };
                    reelStats.drag = { win: 0, lose: 0 };
                    cycleCount = 0; catchCount = 0;
                    events.length = 0;
                    updateHud(); rebuildMenu();
                },
            },
            {
                label: 'Сбросить настройки',
                icon: 'delete',
                danger: true,
                onClick: () => {
                    CONFIG = Object.assign({}, DEFAULT_CONFIG);
                    saveConfig();
                    rebuildMenu();
                },
            },
            { divider: true },
            {
                label: 'О боте v4',
                icon: 'info',
                onClick: () => alert(
                    'Fishing Place AF v4.0\n\n' +
                    'Умный детект поклёвки: MutationObserver + DOM + Audio + Canvas.\n' +
                    'Автоподбор режима мини-игры.\n' +
                    'Обход Shadow DOM.\n' +
                    'Обработка застреваний.\n\n' +
                    'Меню: MaterialMenu by alex009games-cyber'
                ),
            },
        ];
    }

    function rebuildMenu() {
        if (!menuReady || typeof MaterialMenu === 'undefined') return;
        try { if (typeof MaterialMenu.close === 'function') MaterialMenu.close(); } catch (_) {}
        if (fabElement && fabElement.remove) { fabElement.remove(); fabElement = null; }
        fabElement = MaterialMenu.fab(getMenuItems(), {
            icon: '🎣', position: 'bottom-right', offset: 24, label: 'AF v4',
        });
    }

    // ==================== FALLBACK МЕНЮ ====================
    let fallback = null;
    function createFallbackMenu() {
        if (fallback) fallback.remove();
        const btn = document.createElement('button');
        btn.textContent = '🎣';
        Object.assign(btn.style, {
            position: 'fixed', right: '20px', bottom: '20px', width: '56px', height: '56px',
            borderRadius: '16px', background: '#6750A4', color: '#fff', fontSize: '24px',
            border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,.4)', zIndex: '2147483001', cursor: 'pointer',
        });
        const panel = document.createElement('div');
        Object.assign(panel.style, {
            position: 'fixed', right: '20px', bottom: '86px', background: '#1D1B20', color: '#fff',
            borderRadius: '12px', padding: '8px', display: 'none', flexDirection: 'column', gap: '6px',
            zIndex: '2147483001', boxShadow: '0 4px 16px rgba(0,0,0,.5)',
            fontFamily: 'sans-serif', fontSize: '13px', maxWidth: '280px',
            maxHeight: '60vh', overflowY: 'auto',
        });
        function render(list, isSub) {
            panel.innerHTML = '';
            if (isSub) {
                const b = document.createElement('button');
                b.textContent = '← Назад';
                Object.assign(b.style, { background: '#2d2d2d', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px', textAlign: 'left', cursor: 'pointer' });
                b.onclick = () => render(getMenuItems(), false);
                panel.appendChild(b);
            }
            list.forEach((item) => {
                if (item.divider) { const h = document.createElement('hr'); h.style.cssText = 'border:none;border-top:1px solid #444;margin:3px 0;width:100%'; panel.appendChild(h); return; }
                const b = document.createElement('button');
                b.textContent = item.label;
                Object.assign(b.style, { background: '#2d2d2d', color: item.danger ? '#ff6b6b' : '#fff', border: 'none', borderRadius: '8px', padding: '8px 10px', textAlign: 'left', cursor: 'pointer' });
                b.onclick = () => {
                    if (item.children && item.children.length) render(item.children, true);
                    else { if (item.onClick) item.onClick(); render(getMenuItems(), false); }
                };
                panel.appendChild(b);
            });
        }
        btn.onclick = () => {
            if (panel.style.display === 'flex') panel.style.display = 'none';
            else { render(getMenuItems(), false); panel.style.display = 'flex'; }
        };
        document.documentElement.appendChild(panel);
        document.documentElement.appendChild(btn);
        fallback = btn;
        fallback._panel = panel;
    }

    // ==================== ХОТКЕИ ====================
    window.addEventListener('keydown', (e) => {
        if (e.key === 'F8') { e.preventDefault(); isRunning ? stopBot(false) : startBot(); }
        else if (e.key === 'F9') { e.preventDefault(); stopBot(false); }
    }, true);

    document.addEventListener('visibilitychange', () => {
        if (!isRunning) return;
        setPhase(document.visibilityState === 'visible' ? 'Возврат' : 'Скрыта');
    });

    // ==================== ИНИЦИАЛИЗАЦИЯ ====================
    async function init() {
        patchAudioForBiteDetection();
        const ok = await ensureMenuLoaded();
        if (ok) {
            try { MaterialMenu.configure && MaterialMenu.configure({ theme: 'auto', accent: '#6750A4' }); } catch (_) {}
            menuReady = true;
            rebuildMenu();
        } else {
            createFallbackMenu();
        }
        updateHud();
        console.log('[AF v4.0] Готов. F8 — старт/стоп, F9 — стоп.');
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();