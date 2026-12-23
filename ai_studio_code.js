(() => {
  if (window.__ckBotStop) window.__ckBotStop();

  // Настройка: максимальный случайный сдвиг влево/вправо в пикселях
  const MAX_PX_OFFSET = 4;

  let enabled = true;
  let activeSpinRef = null;
  let scheduled = false;
  let timerId = null;
  let mo = null;
  let sample1 = null;

  // Мини-панель в шапке
  const ui = document.createElement('div');
  ui.style.cssText = 'position:fixed;top:12px;right:68px;z-index:999999;background:rgba(20,20,20,0.92);color:#fff;border:1px solid #2ecc71;border-radius:10px;padding:4px 8px;font:11px/1.25 system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.5);user-select:none;touch-action:manipulation;';
  ui.innerHTML = '<div style="display:flex;align-items:center;gap:8px"><span id="ckb-btn" style="cursor:pointer;font-weight:700;color:#2ecc71">BOT: ON</span><span id="ckb-x" style="cursor:pointer;opacity:.6;padding:0 2px">✕</span></div><div id="ckb-info" style="font-size:10px;color:#aaa;margin-top:2px">Жду раунд...</div>';
  document.body.appendChild(ui);

  const btn = ui.querySelector('#ckb-btn');
  const info = ui.querySelector('#ckb-info');
  btn.onclick = (e) => {
    e.stopPropagation();
    enabled = !enabled;
    btn.textContent = enabled ? 'BOT: ON' : 'BOT: OFF';
    btn.style.color = enabled ? '#2ecc71' : '#e74c3c';
    ui.style.borderColor = enabled ? '#2ecc71' : '#e74c3c';
    if (!enabled) { clearTimeout(timerId); scheduled = false; mcHandler = null; }
  };
  ui.querySelector('#ckb-x').onclick = (e) => { e.stopPropagation(); window.__ckBotStop(); };

  const mc = new MessageChannel();
  let mcHandler = null;
  mc.port1.onmessage = () => { if (mcHandler) mcHandler(); };

  function getGreenHalfDeg(dial) {
    try {
      const path = dial.querySelector('.ck-zb');
      if (!path) return 2.0;
      const m = path.getAttribute('d').match(/^M\s*([-\d.]+)\s+([-\d.]+)/);
      if (!m) return 2.0;
      const dx = Math.abs(parseFloat(m[1]) - 100);
      const dy = 100 - parseFloat(m[2]);
      return Math.atan2(dx, dy) * (180 / Math.PI);
    } catch { return 2.0; }
  }

  function getHandDeg(dial) {
    const h = dial.querySelector('.ck-hand');
    if (!h) return null;
    const m = (h.style.transform || '').match(/rotate\(([-\d.]+)deg\)/);
    return m ? parseFloat(m[1]) : null;
  }

  function pickOffset(dial, zb) {
    const rect = dial.getBoundingClientRect();
    const isV2 = !dial.classList.contains('ck-dial--img');
    const radiusPx = (rect.width / 2) * (isV2 ? 0.96 : 0.70);
    const maxDegByPx = (MAX_PX_OFFSET / Math.max(40, radiusPx)) * (180 / Math.PI);
    const safeMaxDeg = Math.min(maxDegByPx, zb * 0.72);
    const minDeg = safeMaxDeg * 0.25;
    const deg = (minDeg + Math.random() * (safeMaxDeg - minDeg)) * (Math.random() < 0.5 ? -1 : 1);
    const px = (deg * Math.PI / 180) * radiusPx;
    return { deg, px };
  }

  function fireTap(dial) {
    dial.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0
    }));
  }

  function scheduleHit(dial, tHit, off, zb) {
    scheduled = true;
    const sign = off.px >= 0 ? '+' : '';
    info.textContent = `Цель: ${sign}${off.px.toFixed(1)}px (зелён ±${zb.toFixed(1)}°)`;

    const check = () => {
      if (!enabled || !dial.isConnected || !dial.classList.contains('ck-dial--live')) {
        scheduled = false;
        mcHandler = null;
        return;
      }
      const rem = tHit - performance.now();
      if (rem > 22) {
        timerId = setTimeout(check, rem - 16);
      } else if (rem > 0.35) {
        mcHandler = check;
        mc.port2.postMessage(null);
      } else {
        mcHandler = null;
        scheduled = false;
        fireTap(dial);
        info.textContent = `Клик: ${sign}${off.px.toFixed(1)}px (${off.deg.toFixed(2)}°)`;
      }
    };
    check();
  }

  let rafId = 0;
  function tick(now) {
    rafId = requestAnimationFrame(tick);
    if (!enabled) return;

    const dial = document.querySelector('.ck-dial.ck-dial--live');
    if (!dial) {
      activeSpinRef = null;
      scheduled = false;
      sample1 = null;
      if (mo) { mo.disconnect(); mo = null; }
      return;
    }
    if (scheduled) return;

    // Основной режим (если переменные игры глобальны)
    if (typeof CK_SPIN !== 'undefined' && CK_SPIN) {
      if (activeSpinRef === CK_SPIN) return;
      activeSpinRef = CK_SPIN;
      const zb = getGreenHalfDeg(dial);
      const off = pickOffset(dial, zb);
      const cur = CK_SPIN.a0 + ((now - CK_SPIN.t0) / CK_SPIN.turn) * 360;
      const curMod = ((cur % 360) + 360) % 360;
      const tgtMod = ((off.deg % 360) + 360) % 360;
      let delta = (tgtMod - curMod + 360) % 360;
      if (delta < 8) delta += 360;
      const tHit = CK_SPIN.t0 + (((cur + delta) - CK_SPIN.a0) / 360) * CK_SPIN.turn;
      scheduleHit(dial, tHit, off, zb);
      return;
    }

    // Резервный режим (если переменные в замыкании): точный замер по MutationObserver на стрелке
    if (!mo) {
      const hand = dial.querySelector('.ck-hand');
      if (!hand) return;
      mo = new MutationObserver(() => {
        if (!enabled || scheduled || !dial.classList.contains('ck-dial--live')) return;
        const t = performance.now();
        const deg = getHandDeg(dial);
        if (deg === null) return;
        if (!sample1) { sample1 = { t, a: deg }; return; }
        const dt = t - sample1.t;
        if (dt < 80) return;
        const da = (deg - sample1.a + 360) % 360;
        if (da <= 1 || da > 180) { sample1 = { t, a: deg }; return; }

        const degPerMs = da / dt;
        const zb = getGreenHalfDeg(dial);
        const off = pickOffset(dial, zb);
        const tgtMod = ((off.deg % 360) + 360) % 360;
        let delta = (tgtMod - deg + 360) % 360;
        if (delta < 12) delta += 360;
        sample1 = null;
        mo.disconnect();
        mo = null;
        scheduleHit(dial, t + delta / degPerMs, off, zb);
      });
      mo.observe(hand, { attributes: true, attributeFilter: ['style'] });
    }
  }

  rafId = requestAnimationFrame(tick);

  window.__ckBotStop = () => {
    cancelAnimationFrame(rafId);
    clearTimeout(timerId);
    if (mo) mo.disconnect();
    mcHandler = null;
    ui.remove();
    delete window.__ckBotStop;
  };
})();