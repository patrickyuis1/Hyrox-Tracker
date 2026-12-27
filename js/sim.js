/* =====================================================================
   SIM — the two timers.
   1. Simulation mode: one big button per split. Tap it as you finish each
      run or station; the time goes into that block's log and ticks it.
      The clock survives closing the app.
   2. Rest timer between sets.
   ===================================================================== */
const SimUI = (function(){
  "use strict";
  const KEY = 'hyroxSim_v1';
  let ctx = null, tick = null, wake = null;
  function init(c){ ctx = c; }
  const esc = s => ctx.escapeHtml(s);
  const fmt = s => TimeBox.format(Math.max(0, Math.round(s)));

  const splitsFor = content => content.blocks.map((b, i) => i).filter(i => {
    const b = content.blocks[i];
    return b.log && b.log.fields.some(f => f.key === 'time');
  });
  const load = () => ctx.readObj(KEY);
  const save = v => ctx.writeObj(KEY, v);
  const running = date => load().date === date;
  const nameAt = (content, i) => { const n = ctx.occurrence(content, i); return content.blocks[i].name + (n ? ' ' + n : ''); };

  // The phone drops this by itself whenever you leave the app, so it's asked for again on the way back.
  let awake = false, asking = false;
  async function keepAwake(on){
    awake = on;
    if (asking) return;
    asking = true;
    try {
      if (on && (!wake || wake.released) && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
      if (!awake && wake){ await wake.release(); wake = null; }
    } catch(e){ wake = null; }
    asking = false;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && awake) keepAwake(true); });

  function open(date, content, opener){
    const list = splitsFor(content);
    ctx.openSheet('Simulation timer', content.title, '<div class="sim" id="simBody"></div>', opener);
    draw(date, content, list);
    clearInterval(tick);
    tick = setInterval(() => {
      const body = document.getElementById('simBody');
      if (!body || document.getElementById('sheet').hidden){ clearInterval(tick); keepAwake(false); return; }
      const st = load();
      if (st.date !== date || st.done) return;
      const now = Date.now();
      body.querySelector('#simSplit').textContent = fmt((now - st.splitAt) / 1000);
      body.querySelector('#simTotal').textContent = fmt((now - st.startAt) / 1000);
    }, 250);
  }

  function draw(date, content, list){
    const body = document.getElementById('simBody');
    const st = load();
    const mine = st.date === date ? st : null;
    const pos = mine ? mine.splits.length : 0;
    const finished = mine && mine.done;
    const undo = () => {
      const cur = load();
      if (!cur.splits || !cur.splits.length) return;
      const k = cur.splits.length - 1, idx = list[k], b = content.blocks[idx], n = ctx.occurrence(content, idx);
      const secs = cur.splits.pop(), before = (cur.prev || []).pop() || {};
      const entry = Object.assign({}, ctx.getEntryOn(b.name, date, n) || {}, { time: before.time });
      delete entry.date; delete entry.n; if (!entry.time) delete entry.time;
      ctx.putExerciseEntry(b.name, date, n, Object.keys(entry).length ? entry : null);
      if (!before.ticked && ctx.isChecked(date, idx)) ctx.toggleChecked(date, idx);
      cur.splitAt -= secs * 1000; cur.done = false;
      save(cur); ctx.refresh(); draw(date, content, list);
    };
    const doneList = mine ? `<ol class="sim-list">${mine.splits.map((s, i) => `<li><span>${esc(nameAt(content, list[i]))}</span><b>${fmt(s)}</b></li>`).join('')}</ol>` : '';
    if (!mine){
      body.innerHTML = `<p class="sim-help">Press start as you set off. Tap the big button each time you finish a run or a station. Each split runs from one tap to the next, so walking between stations is included.</p>
        <p class="sim-next">First: <b>${esc(nameAt(content, list[0]))}</b></p>
        <button type="button" class="sim-btn" id="simGo">Start</button>`;
      body.querySelector('#simGo').addEventListener('click', () => {
        const now = Date.now();
        if (save({ date, startAt: now, splitAt: now, splits: [] })){ keepAwake(true); draw(date, content, list); }
      });
      return;
    }
    if (finished){
      body.innerHTML = `<p class="sim-clock"><span>Total</span><b>${fmt(mine.splits.reduce((a, b) => a + b, 0))}</b></p>
        <p class="sim-help">${mine.splits.length} of ${list.length} splits saved to today's log. Add weights and notes on the exercises as usual.</p>
        ${doneList}
        <button type="button" class="sim-btn" id="simClose">Done</button>
        ${pos === list.length ? '<div class="sim-actions"><button type="button" class="ghost-btn" id="simUndo">Undo last tap</button></div>' : ''}`;
      if (pos === list.length) body.querySelector('#simUndo').addEventListener('click', undo);
      body.querySelector('#simClose').addEventListener('click', () => { save({}); keepAwake(false); ctx.closeSheet(); ctx.refresh(); });
      return;
    }
    const now = Date.now();
    body.innerHTML = `
      <p class="sim-clock"><span>Split ${pos + 1} of ${list.length}</span><b id="simSplit">${fmt((now - mine.splitAt) / 1000)}</b></p>
      <p class="sim-total">Total <b id="simTotal">${fmt((now - mine.startAt) / 1000)}</b></p>
      <button type="button" class="sim-btn" id="simLap"><small>Finish</small>${esc(nameAt(content, list[pos]))}</button>
      <p class="sim-next">${list[pos + 1] !== undefined ? `Next: <b>${esc(nameAt(content, list[pos + 1]))}</b>` : 'Last one.'}</p>
      <div class="sim-actions"><button type="button" class="ghost-btn" id="simUndo" ${pos ? '' : 'disabled'}>Undo last tap</button><button type="button" class="ghost-btn" id="simStop">Stop here</button></div>
      ${doneList}`;
    keepAwake(true);
    body.querySelector('#simLap').addEventListener('click', () => {
      const at = Date.now(), cur = load();
      if (cur.date !== date || cur.splits.length !== pos || at - cur.splitAt < 3000) return;     // ignores a double tap
      const secs = Math.max(1, Math.round((at - cur.splitAt) / 1000));
      const idx = list[pos], b = content.blocks[idx], n = ctx.occurrence(content, idx);
      const old = ctx.getEntryOn(b.name, date, n);
      const entry = Object.assign({}, old || {}, { time: fmt(secs) });
      delete entry.date; delete entry.n;
      if (!ctx.putExerciseEntry(b.name, date, n, entry)) return;
      const ticked = ctx.isChecked(date, idx);
      if (!ticked) ctx.toggleChecked(date, idx);
      // remember what was there before, so Undo can put it back
      cur.prev = (cur.prev || []).concat([{ time: (old && old.time) || '', ticked }]);
      cur.splits.push(secs); cur.splitAt = at;
      if (cur.splits.length >= list.length) cur.done = true;
      save(cur); ctx.refresh();
      try { if (navigator.vibrate) navigator.vibrate(60); } catch(e){}
      draw(date, content, list);
    });
    body.querySelector('#simUndo').addEventListener('click', undo);
    body.querySelector('#simStop').addEventListener('click', () => {
      if (!window.confirm('Stop the timer? The splits you have already tapped stay saved.')) return;
      const cur = load(); cur.done = true; save(cur); keepAwake(false); draw(date, content, list);
    });
  }

  /* ---------------- rest timer ---------------- */
  // Counts down inside the open exercise, right under the one you just finished. The bar
  // above the tabs only appears when that card is scrolled out of sight.
  let restTimer = null, restEnd = 0, rang = false;
  const live = cls => `<div class="rest-live ${cls || ''}"><span class="rest-label">Rest</span><b class="rest-left"></b><button type="button" data-rest-more>+30 s</button><button type="button" data-rest-skip>Skip</button></div>`;
  function idle(slot){
    const secs = +slot.getAttribute('data-secs');
    slot.innerHTML = secs ? `<button type="button" class="rest-start" data-rest="${secs}"><span>Start rest</span><b>${TimeBox.format(secs)}</b></button>` : '';
  }
  function mountRest(){
    const slot = document.getElementById('restSlot');
    if (!slot) return restTimer ? paint() : undefined;
    if (restTimer){ slot.innerHTML = live(); paint(); } else idle(slot);
  }
  function paint(){
    const left = Math.ceil((restEnd - Date.now()) / 1000), over = left <= 0;
    if (left < -20) return stopRest();
    document.querySelectorAll('.rest-left').forEach(e => { e.textContent = over ? 'Go' : fmt(left); });
    document.querySelectorAll('.rest-live').forEach(e => e.classList.toggle('is-over', over));
    const card = document.querySelector('#restSlot .rest-live'), r = card && card.getBoundingClientRect();
    document.getElementById('restBar').hidden = !!r && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight - 88;
    if (over && !rang){ rang = true; try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch(e){} }
  }
  function stopRest(){
    clearInterval(restTimer); restTimer = null;
    const bar = document.getElementById('restBar'), slot = document.getElementById('restSlot');
    bar.hidden = true; bar.innerHTML = '';
    if (slot) idle(slot);
  }
  function startRest(secs){
    clearInterval(restTimer);
    restEnd = Date.now() + secs * 1000; rang = false;
    document.getElementById('restBar').innerHTML = live();
    restTimer = setInterval(paint, 250);
    mountRest();
  }
  document.addEventListener('click', e => {
    const hit = sel => e.target.closest && e.target.closest(sel);
    const go = hit('[data-rest]');
    if (go) return startRest(+go.getAttribute('data-rest'));
    if (hit('[data-rest-skip]')) return stopRest();
    if (hit('[data-rest-more]')){ restEnd = Math.max(restEnd, Date.now()) + 30000; rang = false; paint(); }
  });

  return { init, open, running, splitsFor, startRest, stopRest, mountRest };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['sim'] = 'v15'; /* end hyrox v15 */
