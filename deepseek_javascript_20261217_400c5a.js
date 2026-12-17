// ==UserScript==
// @name         Fishing Place Auto-Fisher v3 (Smart + MaterialMenu)
// @namespace    https://github.com/alex009games-cyber/TelegramScriptMenu
// @version      3.0.0
// @description  Умный авто-рыболов для Fishing Place: закрытие попапов, проверка энергии, ожидание поклёвки, адаптивная подсечка и мини-игра, MaterialMenu через MENU_URL.
// @author       YourName (based on MaterialMenu by alex009games-cyber)
// @match        *://fishingplace.app/*
// @match        *://*.fishingplace.app/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

/*!
 * Fishing Place Auto-Fisher v3.0.0
 * Меню: MaterialMenu
 * Автор меню: alex009games-cyber
 * Репозиторий: https://github.com/alex009games-cyber/TelegramScriptMenu
 * Лицензия меню: MIT
 */

(function () {
    'use strict';

    // ==================== URL МЕНЮ ====================
    const MENU_URL = 'https://cdn.jsdelivr.net/gh/alex009games-cyber/TelegramScriptMenu@main/MaterialDesign/MaterialDesign.js';
    const MENU_URL_RAW = 'https://raw.githubusercontent.com/alex009games-cyber/TelegramScriptMenu/main/MaterialDesign/MaterialDesign.js';

    // ==================== КОНФИГУРАЦИЯ ====================
    const CONFIG = {
        // Точка заброса в долях от размеров canvas (0..1)
        castX: 0.50,
        castY: 0.55,
        jitter: 0.04,              // Случайный разброс точки клика (4%)
        castHoldMs: 70,            // Длительность нажатия при забросе (мс)
        biteTimeoutMs: 4500,       // Максимальное ожидание поклёвки (мс)
        bitePollMs: 160,           // Частота проверки поклёвки (мс)
        reelDurationMs: 1800,      // Длительность мини-игры (мс)
        reelMode: 'pulse',         // 'pulse' | 'hold' | 'tap' | 'adaptive'
        pulseDownMs: 90,           // Удержание в pulse-режиме
        pulseUpMs: 65,             // Отпускание в pulse-режиме
        popupWaitMs: 450,          // Пауза после закрытия попапа
        cyclePauseMs: 550,         // Пауза между циклами
        autoClosePopups: true,     // Автоматически жать Забрать/Продолжить
        autoCheckEnergy: true,     // Следить за энергией
        stopOnZeroEnergy: true,    // Останавливаться при 0 энергии
        eventMode: 'pointer',      // 'pointer' (рекомендуется для PixiJS) | 'touch' | 'mouse'
        useVision: true,           // Пытаться читать canvas для детекта поклёвки
        humanize: true,            // Случайные задержки и микропаузы
        showHud: true,             // Маленький индикатор статуса на экране
    };

    // ==================== СОСТОЯНИЕ ====================
    let isRunning = false;
    let stopRequested = false;
    let loopTimeout = null;
    let cycleCount = 0;
    let catchCount = 0;
    let currentPhase = 'Ожидание';
    let fabElement = null;
    let hudElement = null;
    let menuReady = false;
    let lastPopupClickTs = 0;
    let popupCooldownMs = 900;

    // ==================== УТИЛИТЫ ====================
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const rand = (min, max) => Math.random() * (max - min) + min;
    const randInt = (min, max) => Math.floor(rand(min, max + 1));

    function humanDelay(baseMs) {
        if (!CONFIG.humanize) return baseMs;
        return Math.max(10, baseMs + rand(-0.2, 0.25) * baseMs);
    }

    function setPhase(phase) {
        currentPhase = phase;
        updateHud();
    }

    function updateHud() {
        if (!CONFIG.showHud) return;
        if (!hudElement) {
            hudElement = document.createElement('div');
            hudElement.id = 'af-hud';
            Object.assign(hudElement.style, {
                position: 'fixed',
                left: '12px',
                bottom: '12px',
                zIndex: '2147482500',
                background: 'rgba(20, 18, 24, 0.82)',
                color: '#fff',
                fontFamily: 'system-ui, sans-serif',
                fontSize: '11px',
                lineHeight: '1.35',
                padding: '6px 10px',
                borderRadius: '10px',
                pointerEvents: 'none',
                maxWidth: '210px',
                boxShadow: '0 2px 8px rgba(0,0,0,.35)',
                whiteSpace: 'pre-line',
            });
            document.documentElement.appendChild(hudElement);
        }
        hudElement.textContent =
            `Auto-Fisher: ${isRunning ? 'ВКЛ' : 'ВЫКЛ'}\n` +
            `Фаза: ${currentPhase}\n` +
            `Циклов: ${cycleCount} | Улов: ${catchCount}`;
    }

    function removeHud() {
        if (hudElement) {
            hudElement.remove();
            hudElement = null;
        }
    }

    // ==================== ПОИСК CANVAS ====================
    function getMainCanvas() {
        const canvases = Array.from(document.querySelectorAll('canvas'));
        if (!canvases.length) return null;
        canvases.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return (rb.width * rb.height) - (ra.width * ra.height);
        });
        const c = canvases[0];
        const r = c.getBoundingClientRect();
        return (r.width > 50 && r.height > 50) ? c : null;
    }

    function getCanvasPoint(ratioX, ratioY) {
        const canvas = getMainCanvas();
        if (!canvas) {
            return {
                x: window.innerWidth * ratioX,
                y: window.innerHeight * ratioY,
                target: document.body,
            };
        }
        const rect = canvas.getBoundingClientRect();
        const jx = CONFIG.humanize ? rand(-CONFIG.jitter, CONFIG.jitter) : 0;
        const jy = CONFIG.humanize ? rand(-CONFIG.jitter, CONFIG.jitter) : 0;
        const rx = Math.min(0.98, Math.max(0.02, ratioX + jx));
        const ry = Math.min(0.98, Math.max(0.02, ratioY + jy));
        return {
            x: rect.left + rect.width * rx,
            y: rect.top + rect.height * ry,
            target: canvas,
        };
    }

    // ==================== ЭМУЛЯЦИЯ ВВОДА (ЧИСТО ПОД PIXIJS) ====================
    function createPointerEvent(type, x, y, down) {
        const init = {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: window,
            clientX: x,
            clientY: y,
            screenX: x,
            screenY: y,
            button: 0,
            buttons: down ? 1 : 0,
            pointerId: 1,
            pointerType: CONFIG.eventMode === 'touch' ? 'touch' : 'mouse',
            isPrimary: true,
            width: 1,
            height: 1,
            pressure: down ? 0.5 : 0,
        };
        try {
            return new PointerEvent(type, init);
        } catch (_) {
            return new MouseEvent(type === 'pointerdown' ? 'mousedown' : 'mouseup', init);
        }
    }

    function dispatchCleanPointer(target, type, x, y, down) {
        if (!target) return;
        try {
            target.dispatchEvent(createPointerEvent(type, x, y, down));
        } catch (_) {}
    }

    function dispatchTouch(target, type, x, y) {
        if (!target || typeof TouchEvent === 'undefined' || typeof Touch === 'undefined') return;
        try {
            const t = new Touch({
                identifier: Date.now(),
                target,
                clientX: x,
                clientY: y,
                pageX: x + window.scrollX,
                pageY: y + window.scrollY,
                radiusX: 2,
                radiusY: 2,
                force: 0.5,
            });
            target.dispatchEvent(new TouchEvent(type, {
                bubbles: true,
                cancelable: true,
                composed: true,
                touches: type === 'touchend' ? [] : [t],
                targetTouches: type === 'touchend' ? [] : [t],
                changedTouches: [t],
            }));
        } catch (_) {}
    }

    function dispatchMouse(target, type, x, y) {
        if (!target) return;
        try {
            target.dispatchEvent(new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                composed: true,
                view: window,
                clientX: x,
                clientY: y,
                button: 0,
                buttons: type === 'mouseup' ? 0 : 1,
            }));
        } catch (_) {}
    }

    function pointerDown(target, x, y) {
        if (CONFIG.eventMode === 'touch') {
            dispatchTouch(target, 'touchstart', x, y);
        } else if (CONFIG.eventMode === 'mouse') {
            dispatchMouse(target, 'mousedown', x, y);
        } else {
            dispatchCleanPointer(target, 'pointerdown', x, y, true);
        }
    }

    function pointerUp(target, x, y) {
        if (CONFIG.eventMode === 'touch') {
            dispatchTouch(target, 'touchend', x, y);
        } else if (CONFIG.eventMode === 'mouse') {
            dispatchMouse(target, 'mouseup', x, y);
        } else {
            dispatchCleanPointer(target, 'pointerup', x, y, false);
        }
    }

    function pointerMove(target, x, y) {
        if (CONFIG.eventMode === 'pointer') {
            dispatchCleanPointer(target, 'pointermove', x, y, true);
        } else if (CONFIG.eventMode === 'touch') {
            dispatchTouch(target, 'touchmove', x, y);
        } else {
            dispatchMouse(target, 'mousemove', x, y);
        }
    }

    async function tapAt(ratioX, ratioY, holdMs) {
        const { x, y, target } = getCanvasPoint(ratioX, ratioY);
        pointerDown(target, x, y);
        if (holdMs > 0) {
            const steps = 2;
            for (let i = 1; i <= steps; i++) {
                await sleep(holdMs / steps);
                if (isRunning === false && stopRequested) break;
                pointerMove(target, x + rand(-1, 1), y + rand(-1, 1));
            }
        }
        pointerUp(target, x, y);
    }

    async function tapElement(el) {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        try {
            el.click();
            pointerDown(el, x, y);
            await sleep(35);
            pointerUp(el, x, y);
            return true;
        } catch (_) {
            return false;
        }
    }

    // ==================== DOM-АНАЛИЗ (ПОПАПЫ, КНОПКИ, ЭНЕРГИЯ) ====================
    function isVisible(el) {
        if (!el || !el.isConnected) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') < 0.05) return false;
        const r = el.getBoundingClientRect();
        return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
    }

    function isOurUi(el) {
        if (!el) return false;
        return !!(el.closest('#mm-root') || el.closest('#af-hud'));
    }

    const POPUP_TEXT_RE = /^(забрать|продолжить|далее|ок|окей|хорошо|закрыть|получить|награда|отлично|супер|круто|collect|claim|continue|next|ok|close|awesome|nice|tap to continue|got it)$/i;

    function findPopupButton() {
        if (!CONFIG.autoClosePopups) return null;
        if (Date.now() - lastPopupClickTs < popupCooldownMs) return null;

        const candidates = Array.from(document.querySelectorAll(
            'button, [role="button"], a, div[class*="btn"], div[class*="button"], span[class*="btn"]'
        ));

        let best = null;
        let bestScore = -1;

        for (const el of candidates) {
            if (!isVisible(el) || isOurUi(el)) continue;
            const r = el.getBoundingClientRect();
            // Игнорируем верхнюю панель (энергия/монеты/настройки)
            if (r.top < 110) continue;
            // Игнорируем слишком мелкие/огромные области
            if (r.width > window.innerWidth * 0.92 && r.height > window.innerHeight * 0.92) continue;

            const txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
            const cls = (el.className && typeof el.className === 'string') ? el.className : '';
            let score = 0;

            if (POPUP_TEXT_RE.test(txt)) score += 50;
            else if (/забрать|продолж|получ|collect|claim|continue|close|закрыть/i.test(txt) && txt.length < 40) score += 35;

            if (/modal|popup|dialog|reward|result|catch|win|claim/i.test(cls)) score += 20;

            // Кнопка ближе к центру экрана/низу попапа вероятнее
            const cx = Math.abs((r.left + r.width / 2) - window.innerWidth / 2) / window.innerWidth;
            const cy = Math.abs((r.top + r.height / 2) - window.innerHeight * 0.58) / window.innerHeight;
            score += (1 - Math.min(1, cx + cy)) * 15;

            if (/settings|настройки|магазин|shop|profile|профиль|инвентарь|inventory|звук|sound/i.test(txt)) {
                score -= 40;
            }

            if (score > bestScore && score >= 40) {
                bestScore = score;
                best = el;
            }
        }
        return best;
    }

    function findCastButton() {
        const candidates = Array.from(document.querySelectorAll('button, [role="button"]'));
        for (const el of candidates) {
            if (!isVisible(el) || isOurUi(el)) continue;
            const txt = (el.innerText || el.textContent || '').trim();
            if (/^(забросить|заброс|ловить|cast|fish)$/i.test(txt)) return el;
        }
        return null;
    }

    function detectZeroEnergy() {
        if (!CONFIG.autoCheckEnergy) return false;

        // Ищем в верхней панели строку вида "0/30" / "0 / 30"
        const topTexts = [];
        const els = document.querySelectorAll('header, nav, div, span');
        for (const el of els) {
            if (isOurUi(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.top > 150 || r.width <= 0) continue;
            if (el.children.length > 4) continue;
            const t = (el.textContent || '').trim();
            if (!t || t.length > 40) continue;
            const m = t.match(/(\d+)\s*\/\s*(\d+)/);
            if (m) {
                topTexts.push({ cur: parseInt(m[1], 10), max: parseInt(m[2], 10), text: t });
            }
        }
        if (!topTexts.length) return false;
        // Обычно энергия — первая пара X/Y в топбаре (30/30)
        const energy = topTexts.find((x) => x.max >= 5 && x.max <= 999);
        if (!energy) return false;
        return energy.cur <= 0;
    }

    function hasBitePromptDom() {
        // Иногда поклёвка/подсечка отображается DOM-элементом или меняющимся текстом
        const re = /клю[её]т|подсекай|тяни|жми|клик|bite|hook|pull/i;
        const els = document.querySelectorAll('div, span, button');
        for (const el of els) {
            if (isOurUi(el) || !isVisible(el)) continue;
            if (el.children.length > 2) continue;
            const t = (el.textContent || '').trim();
            if (t.length > 0 && t.length < 28 && re.test(t)) return true;
        }
        return false;
    }

    // ==================== CANVAS VISION (ДЕТЕКТ ИЗМЕНЕНИЙ/ПОКЛЁВКИ) ====================
    const vision = {
        offscreen: null,
        ctx: null,
        prevData: null,
        readable: true,
        failedCount: 0,
        sample() {
            if (!CONFIG.useVision || !this.readable) return null;
            const canvas = getMainCanvas();
            if (!canvas) return null;
            try {
                if (!this.offscreen) {
                    this.offscreen = document.createElement('canvas');
                    this.offscreen.width = 48;
                    this.offscreen.height = 48;
                    this.ctx = this.offscreen.getContext('2d', { willReadFrequently: true });
                }
                const cctx = this.ctx;
                if (!cctx) return null;
                cctx.clearRect(0, 0, 48, 48);
                // Копируем центрально-нижнюю/центральную область canvas
                const sw = canvas.width;
                const sh = canvas.height;
                if (!sw || !sh) return null;
                const sx = sw * 0.25;
                const sy = sh * 0.25;
                const sW = sw * 0.50;
                const sH = sh * 0.50;
                cctx.drawImage(canvas, sx, sy, sW, sH, 0, 0, 48, 48);

                const img = cctx.getImageData(0, 0, 48, 48).data;
                let nonZero = 0;
                let sum = 0;
                let variance = 0;
                for (let i = 0; i < img.length; i += 16) {
                    const r = img[i], g = img[i + 1], b = img[i + 2], a = img[i + 3];
                    const lum = (r + g + b) * (a / 255);
                    sum += lum;
                    if (a > 10 && (r + g + b) > 15) nonZero++;
                }
                const avg = sum / (img.length / 16);
                for (let i = 0; i < img.length; i += 16) {
                    const r = img[i], g = img[i + 1], b = img[i + 2], a = img[i + 3];
                    const lum = (r + g + b) * (a / 255);
                    variance += (lum - avg) * (lum - avg);
                }
                variance /= (img.length / 16);

                // Если WebGL canvas отдаёт пустой/чёрный кадр (preserveDrawingBuffer: false)
                if (nonZero === 0) {
                    this.failedCount++;
                    if (this.failedCount > 6) {
                        this.readable = false;
                        console.warn('[Auto-Fisher] Canvas-вижн недоступен (WebGL без preserveDrawingBuffer). Работаем по таймингу/DOM.');
                    }
                    return null;
                }

                let diff = 0;
                if (this.prevData) {
                    let d = 0;
                    for (let i = 0; i < img.length; i += 16) {
                        d += Math.abs(img[i] - this.prevData[i]) +
                             Math.abs(img[i + 1] - this.prevData[i + 1]) +
                             Math.abs(img[i + 2] - this.prevData[i + 2]);
                    }
                    diff = d / (img.length / 16);
                }
                this.prevData = img.slice();
                return { avg, variance, diff, nonZero };
            } catch (e) {
                this.readable = false;
                return null;
            }
        },
        reset() {
            this.prevData = null;
        },
    };

    // ==================== ОСНОВНЫЕ ШАГИ ====================
    async function tryClosePopups() {
        const btn = findPopupButton();
        if (!btn) return false;
        setPhase('Закрытие окна награды');
        lastPopupClickTs = Date.now();
        await tapElement(btn);
        await sleep(humanDelay(CONFIG.popupWaitMs));
        return true;
    }

    async function tryCast() {
        setPhase('Заброс удочки');
        const castBtn = findCastButton();
        if (castBtn) {
            await tapElement(castBtn);
            return;
        }
        await tapAt(CONFIG.castX, CONFIG.castY, humanDelay(CONFIG.castHoldMs));
    }

    async function waitForBite() {
        setPhase('Ожидание поклёвки');
        vision.reset();
        const start = Date.now();
        let lastSample = vision.sample();
        let maxDiff = 0;

        // Базовый порог изменения пикселей для детекта всплеска/поклёвки
        const DIFF_THRESHOLD = 14;

        while (isRunning && Date.now() - start < CONFIG.biteTimeoutMs) {
            await sleep(CONFIG.bitePollMs + (CONFIG.humanize ? rand(-25, 35) : 0));
            if (!isRunning) return false;

            if (hasBitePromptDom()) {
                setPhase('Поклёвка (DOM)');
                return true;
            }

            const cur = vision.sample();
            if (cur && lastSample) {
                const d = Math.abs(cur.avg - lastSample.avg) + cur.diff * 0.7;
                if (d > maxDiff) maxDiff = d;
                if (d > DIFF_THRESHOLD) {
                    setPhase('Поклёвка (Canvas)');
                    return true;
                }
            }
            lastSample = cur;

            // Если энергия кончилась прямо во время ожидания
            if (detectZeroEnergy() && CONFIG.stopOnZeroEnergy) {
                setPhase('Энергия 0/30');
                return false;
            }
        }

        // Таймаут — всё равно пробуем подсечь, если не остановились
        setPhase('Таймаут поклёвки — подсечка');
        return true;
    }

    async function hookFish() {
        setPhase('Подсечка');
        await tapAt(CONFIG.castX, CONFIG.castY, humanDelay(65));
        await sleep(humanDelay(180));
    }

    async function playReel() {
        setPhase(`Мини-игра (${CONFIG.reelMode})`);
        const start = Date.now();
        const deadline = start + CONFIG.reelDurationMs;
        const { x, y, target } = getCanvasPoint(CONFIG.castX, CONFIG.castY);

        if (CONFIG.reelMode === 'hold') {
            pointerDown(target, x, y);
            while (isRunning && Date.now() < deadline) {
                await sleep(80);
                // Проверяем, не появился ли попап награды раньше времени
                if (findPopupButton()) break;
            }
            pointerUp(target, x, y);
            return;
        }

        if (CONFIG.reelMode === 'tap') {
            while (isRunning && Date.now() < deadline) {
                const p = getCanvasPoint(CONFIG.castX, CONFIG.castY);
                pointerDown(p.target, p.x, p.y);
                await sleep(humanDelay(35));
                pointerUp(p.target, p.x, p.y);
                if (findPopupButton()) break;
                await sleep(humanDelay(85));
            }
            return;
        }

        if (CONFIG.reelMode === 'adaptive') {
            // Адаптивный режим: если Canvas читается — меняем длительность импульса по изменению картинки
            vision.reset();
            while (isRunning && Date.now() < deadline) {
                const p = getCanvasPoint(CONFIG.castX, CONFIG.castY);
                const sampleBefore = vision.sample();
                pointerDown(p.target, p.x, p.y);
                await sleep(humanDelay(CONFIG.pulseDownMs));
                pointerUp(p.target, p.x, p.y);
                const sampleAfter = vision.sample();
                let upDelay = CONFIG.pulseUpMs;

                if (sampleBefore && sampleAfter) {
                    const delta = Math.abs(sampleAfter.avg - sampleBefore.avg) + sampleAfter.diff;
                    // Чем активнее движется цель — тем чаще пульсируем
                    if (delta > 10) upDelay = Math.max(25, CONFIG.pulseUpMs * 0.55);
                    else if (delta < 3) upDelay = Math.min(140, CONFIG.pulseUpMs * 1.6);
                }
                if (findPopupButton()) break;
                await sleep(humanDelay(upDelay));
            }
            return;
        }

        // 'pulse' (по умолчанию)
        while (isRunning && Date.now() < deadline) {
            const p = getCanvasPoint(CONFIG.castX, CONFIG.castY);
            pointerDown(p.target, p.x, p.y);
            await sleep(humanDelay(CONFIG.pulseDownMs));
            if (!isRunning) { pointerUp(p.target, p.x, p.y); break; }
            pointerUp(p.target, p.x, p.y);
            if (findPopupButton()) break;
            await sleep(humanDelay(CONFIG.pulseUpMs));
        }
    }

    async function collectReward() {
        setPhase('Сбор награды');
        await sleep(humanDelay(300));
        let closed = false;
        for (let i = 0; i < 3; i++) {
            if (await tryClosePopups()) {
                closed = true;
                catchCount++;
                break;
            }
            // Если попап не найден по кнопкам — мягкий тап в нижнюю/центральную часть
            await tapAt(0.50, 0.70, 45);
            await sleep(humanDelay(260));
        }
        if (!closed) {
            // Попробуем Escape (иногда закрывает модалки в Pixi/DOM)
            try {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
                window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
            } catch (_) {}
        }
    }

    // ==================== ГЛАВНЫЙ ЦИКЛ ====================
    async function fishingCycle() {
        if (!isRunning) return;

        // 0. Если вкладка скрыта Telegram-ом — ждём
        if (document.visibilityState === 'hidden') {
            setPhase('Пауза (вкладка скрыта)');
            await sleep(600);
            scheduleNext(150);
            return;
        }

        // 1. Закрываем возможные попапы
        if (await tryClosePopups()) {
            scheduleNext(100);
            return;
        }

        // 2. Проверяем энергию
        if (CONFIG.autoCheckEnergy && detectZeroEnergy()) {
            if (CONFIG.stopOnZeroEnergy) {
                setPhase('Стоп: энергия 0/30');
                stopBot(true);
                return;
            } else {
                setPhase('Ожидание восстановления энергии');
                await sleep(4000);
                scheduleNext(100);
                return;
            }
        }

        // 3. Заброс
        await tryCast();
        await sleep(humanDelay(300));

        // 4. Ждём поклёвку
        const shouldHook = await waitForBite();
        if (!isRunning) return;
        if (!shouldHook && CONFIG.stopOnZeroEnergy) {
            scheduleNext(200);
            return;
        }

        // 5. Подсечка
        await hookFish();

        // 6. Мини-игра
        await playReel();

        // 7. Сбор награды
        await collectReward();

        cycleCount++;
        updateHud();

        // 8. Пауза перед следующим циклом
        setPhase('Пауза между циклами');
        await sleep(humanDelay(CONFIG.cyclePauseMs));
        scheduleNext(50);
    }

    function scheduleNext(delayMs) {
        if (!isRunning) return;
        if (loopTimeout) clearTimeout(loopTimeout);
        loopTimeout = setTimeout(() => {
            fishingCycle().catch((e) => {
                console.error('[Auto-Fisher] Ошибка цикла:', e);
                if (isRunning) scheduleNext(400);
            });
        }, delayMs);
    }

    function startBot() {
        if (isRunning) return;
        isRunning = true;
        stopRequested = false;
        setPhase('Запуск...');
        console.log('[Auto-Fisher] ▶ Запущен (v3). Режим:', CONFIG.reelMode, '| Event:', CONFIG.eventMode);
        fishingCycle().catch((e) => console.error(e));
        rebuildMenu();
    }

    function stopBot(silent) {
        isRunning = false;
        stopRequested = true;
        if (loopTimeout) {
            clearTimeout(loopTimeout);
            loopTimeout = null;
        }
        setPhase('Остановлен');
        if (!silent) console.log('[Auto-Fisher] ⏹ Остановлен. Циклов:', cycleCount, 'Улов:', catchCount);
        rebuildMenu();
    }

    // ==================== ЗАГРУЗКА MaterialMenu ====================
    function loadScriptTag(url, timeoutMs) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            let done = false;
            const timer = setTimeout(() => {
                if (!done) { done = true; s.remove(); reject(new Error('Timeout: ' + url)); }
            }, timeoutMs || 5000);
            s.src = url;
            s.crossOrigin = 'anonymous';
            s.onload = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
            s.onerror = () => { if (!done) { done = true; clearTimeout(timer); s.remove(); reject(new Error('Script error: ' + url)); } };
            (document.head || document.documentElement).appendChild(s);
        });
    }

    async function loadViaFetch(url) {
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const code = await res.text();
        // Безопасный запуск в глобальном контексте
        const script = document.createElement('script');
        script.textContent = code;
        (document.head || document.documentElement).appendChild(script);
        script.remove();
    }

    async function ensureMenuLoaded() {
        if (typeof MaterialMenu !== 'undefined') {
            menuReady = true;
            return true;
        }
        const attempts = [
            () => loadScriptTag(MENU_URL, 5000),
            () => loadViaFetch(MENU_URL),
            () => loadScriptTag(MENU_URL_RAW, 5000),
            () => loadViaFetch(MENU_URL_RAW),
        ];
        for (let i = 0; i < attempts.length; i++) {
            try {
                await attempts[i]();
                if (typeof MaterialMenu !== 'undefined') {
                    menuReady = true;
                    console.log('[Auto-Fisher] MaterialMenu загружен (способ ' + (i + 1) + ').');
                    return true;
                }
            } catch (e) {
                console.warn('[Auto-Fisher] Попытка ' + (i + 1) + ' не удалась:', e.message);
            }
        }
        return false;
    }

    // ==================== ПУНКТЫ МЕНЮ ====================
    function getMenuItems() {
        return [
            {
                label: isRunning ? '⏹ Остановить бота' : '▶️ Запустить бота',
                icon: isRunning ? 'close' : 'star',
                onClick: () => {
                    if (isRunning) stopBot(false);
                    else startBot();
                },
            },
            {
                label: `Статистика: ${catchCount} улов / ${cycleCount} цикл.`,
                icon: 'info',
                onClick: () => {
                    alert(
                        `Fishing Place Auto-Fisher v3.0.0\n` +
                        `Статус: ${isRunning ? 'РАБОТАЕТ' : 'ОСТАНОВЛЕН'}\n` +
                        `Фаза: ${currentPhase}\n` +
                        `Циклов: ${cycleCount}\n` +
                        `Уловов: ${catchCount}\n` +
                        `Canvas-вижн: ${vision.readable ? 'доступен' : 'недоступен (тайминг/DOM)'}`
                    );
                },
            },
            { divider: true },
            {
                label: `Режим мини-игры: ${CONFIG.reelMode}`,
                icon: 'settings',
                children: [
                    { label: 'Пульсация (pulse)', onClick: () => { CONFIG.reelMode = 'pulse'; rebuildMenu(); } },
                    { label: 'Адаптивная (adaptive)', onClick: () => { CONFIG.reelMode = 'adaptive'; rebuildMenu(); } },
                    { label: 'Удержание (hold)', onClick: () => { CONFIG.reelMode = 'hold'; rebuildMenu(); } },
                    { label: 'Частые тапы (tap)', onClick: () => { CONFIG.reelMode = 'tap'; rebuildMenu(); } },
                ],
            },
            {
                label: `События ввода: ${CONFIG.eventMode}`,
                icon: 'settings',
                children: [
                    { label: 'Pointer (PixiJS, рекомендуется)', onClick: () => { CONFIG.eventMode = 'pointer'; rebuildMenu(); } },
                    { label: 'Touch', onClick: () => { CONFIG.eventMode = 'touch'; rebuildMenu(); } },
                    { label: 'Mouse', onClick: () => { CONFIG.eventMode = 'mouse'; rebuildMenu(); } },
                ],
            },
            {
                label: `Ожидание поклёвки: ${CONFIG.biteTimeoutMs} мс`,
                icon: 'refresh',
                children: [
                    { label: '3000 мс', onClick: () => { CONFIG.biteTimeoutMs = 3000; rebuildMenu(); } },
                    { label: '4500 мс', onClick: () => { CONFIG.biteTimeoutMs = 4500; rebuildMenu(); } },
                    { label: '6000 мс', onClick: () => { CONFIG.biteTimeoutMs = 6000; rebuildMenu(); } },
                ],
            },
            {
                label: `Мини-игра: ${CONFIG.reelDurationMs} мс`,
                icon: 'refresh',
                children: [
                    { label: '1200 мс', onClick: () => { CONFIG.reelDurationMs = 1200; rebuildMenu(); } },
                    { label: '1800 мс', onClick: () => { CONFIG.reelDurationMs = 1800; rebuildMenu(); } },
                    { label: '2600 мс', onClick: () => { CONFIG.reelDurationMs = 2600; rebuildMenu(); } },
                    { label: '3500 мс', onClick: () => { CONFIG.reelDurationMs = 3500; rebuildMenu(); } },
                ],
            },
            {
                label: `Точка заброса: Y ${Math.round(CONFIG.castY * 100)}%`,
                icon: 'settings',
                children: [
                    { label: 'Центр (50%)', onClick: () => { CONFIG.castY = 0.50; rebuildMenu(); } },
                    { label: 'Чуть ниже центра (55%)', onClick: () => { CONFIG.castY = 0.55; rebuildMenu(); } },
                    { label: 'Ниже (62%)', onClick: () => { CONFIG.castY = 0.62; rebuildMenu(); } },
                    { label: 'Нижняя треть (70%)', onClick: () => { CONFIG.castY = 0.70; rebuildMenu(); } },
                ],
            },
            {
                label: `Закрывать попапы: ${CONFIG.autoClosePopups ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.autoClosePopups = !CONFIG.autoClosePopups; rebuildMenu(); },
            },
            {
                label: `Стоп при 0 энергии: ${CONFIG.stopOnZeroEnergy ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.stopOnZeroEnergy = !CONFIG.stopOnZeroEnergy; rebuildMenu(); },
            },
            {
                label: `Canvas-вижн: ${CONFIG.useVision ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.useVision = !CONFIG.useVision; vision.readable = true; vision.failedCount = 0; rebuildMenu(); },
            },
            {
                label: `HUD статус: ${CONFIG.showHud ? 'ВКЛ' : 'ВЫКЛ'}`,
                icon: 'refresh',
                onClick: () => { CONFIG.showHud = !CONFIG.showHud; if (!CONFIG.showHud) removeHud(); else updateHud(); rebuildMenu(); },
            },
            { divider: true },
            {
                label: 'О боте',
                icon: 'info',
                onClick: () => {
                    alert(
                        'Fishing Place Auto-Fisher v3.0.0\n\n' +
                        'Умный цикл: закрытие попапов → проверка энергии → заброс → ' +
                        'детект поклёвки (DOM/Canvas) → подсечка → мини-игра → сбор награды.\n\n' +
                        'Если мини-игра идёт плохо — попробуй режимы adaptive / hold / tap и точку заброса.\n\n' +
                        'Меню: MaterialMenu by alex009games-cyber'
                    );
                },
            },
        ];
    }

    // ==================== ПЕРЕСОЗДАНИЕ МЕНЮ ====================
    function rebuildMenu() {
        if (!menuReady || typeof MaterialMenu === 'undefined') return;
        try { if (typeof MaterialMenu.close === 'function') MaterialMenu.close(); } catch (_) {}
        if (fabElement && typeof fabElement.remove === 'function') {
            fabElement.remove();
            fabElement = null;
        }
        fabElement = MaterialMenu.fab(getMenuItems(), {
            icon: '🎣',
            position: 'bottom-right',
            offset: 24,
            label: 'Меню Auto-Fisher',
        });
    }

    // ==================== РЕЗЕРВНОЕ МИНИ-МЕНЮ ====================
    let fallbackEl = null;
    function createFallbackMenu() {
        if (fallbackEl) fallbackEl.remove();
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
            zIndex: '2147483001', boxShadow: '0 4px 16px rgba(0,0,0,.5)', fontFamily: 'sans-serif',
            fontSize: '13px', maxWidth: '270px', maxHeight: '60vh', overflowY: 'auto',
        });

        function render(list, isSub) {
            panel.innerHTML = '';
            if (isSub) {
                const back = document.createElement('button');
                back.textContent = '← Назад';
                Object.assign(back.style, { background: '#2d2d2d', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px', textAlign: 'left', cursor: 'pointer' });
                back.onclick = () => render(getMenuItems(), false);
                panel.appendChild(back);
            }
            list.forEach((item) => {
                if (item.divider) {
                    const hr = document.createElement('hr');
                    hr.style.cssText = 'border:none;border-top:1px solid #444;margin:3px 0;width:100%;';
                    panel.appendChild(hr);
                    return;
                }
                const b = document.createElement('button');
                b.textContent = item.label;
                Object.assign(b.style, { background: '#2d2d2d', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 10px', textAlign: 'left', cursor: 'pointer' });
                b.onclick = () => {
                    if (item.children && item.children.length) {
                        render(item.children, true);
                    } else {
                        if (item.onClick) item.onClick();
                        render(getMenuItems(), false);
                    }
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
        fallbackEl = btn;
        fallbackEl._panel = panel;
    }

    // ==================== ГЛОБАЛЬНЫЕ ХОТКЕИ ====================
    function bindHotkeys() {
        window.addEventListener('keydown', (e) => {
            // F8 — старт/стоп, F9 — экстренный стоп
            if (e.key === 'F8') {
                e.preventDefault();
                if (isRunning) stopBot(false); else startBot();
            } else if (e.key === 'F9') {
                e.preventDefault();
                stopBot(false);
            }
        }, true);

        // При возврате вкладки/WebView — не даём таймерам уйти в разнос
        document.addEventListener('visibilitychange', () => {
            if (!isRunning) return;
            if (document.visibilityState === 'visible') {
                setPhase('Возврат во вкладку...');
            } else {
                setPhase('Вкладка скрыта');
            }
        });
    }

    // ==================== ИНИЦИАЛИЗАЦИЯ ====================
    async function init() {
        bindHotkeys();

        const loaded = await ensureMenuLoaded();
        if (loaded && typeof MaterialMenu !== 'undefined') {
            try {
                if (typeof MaterialMenu.configure === 'function') {
                    MaterialMenu.configure({ theme: 'auto', accent: '#6750A4' });
                }
            } catch (_) {}
            rebuildMenu();
        } else {
            console.warn('[Auto-Fisher] MaterialMenu недоступен. Включаю резервное меню.');
            createFallbackMenu();
        }

        updateHud();
        console.log('[Auto-Fisher] v3.0.0 готов. F8 — старт/стоп, F9 — стоп. Меню — кнопка 🎣.');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();