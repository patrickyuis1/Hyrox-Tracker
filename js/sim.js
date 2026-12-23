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

  async function keepAwake(on){
    try {
      if (on && !wake && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
      else if (!on && wake){ await wake.release(); wake = null; }
    } catch(e){ wake = null; }
  }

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
        <button type="button" class="sim-btn" id="simClose">Done</button>`;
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
      if (!ctx.isChecked(date, idx)) ctx.toggleChecked(date, idx);
      // remember what was there before, so Undo can put it back
      cur.prev = (cur.prev || []).concat([{ time: (old && old.time) || '', ticked: true }]);
      cur.splits.push(secs); cur.splitAt = at;
      if (cur.splits.length >= list.length) cur.done = true;
      save(cur); ctx.refresh();
      try { if (navigator.vibrate) navigator.vibrate(60); } catch(e){}
      draw(date, content, list);
    });
    body.querySelector('#simUndo').addEventListener('click', () => {
      const cur = load();
      if (!cur.splits.length) return;
      const k = cur.splits.length - 1, idx = list[k], b = content.blocks[idx], n = ctx.occurrence(content, idx);
      const secs = cur.splits.pop(), before = (cur.prev || []).pop() || {};
      const entry = Object.assign({}, ctx.getEntryOn(b.name, date, n) || {}, { time: before.time });
      delete entry.date; delete entry.n; if (!entry.time) delete entry.time;
      ctx.putExerciseEntry(b.name, date, n, Object.keys(entry).length ? entry : null);
      if (ctx.isChecked(date, idx)) ctx.toggleChecked(date, idx);
      cur.splitAt -= secs * 1000; cur.done = false;
      save(cur); ctx.refresh(); draw(date, content, list);
    });
    body.querySelector('#simStop').addEventListener('click', () => {
      if (!window.confirm('Stop the timer? The splits you have already tapped stay saved.')) return;
      const cur = load(); cur.done = true; save(cur); keepAwake(false); draw(date, content, list);
    });
  }

  /* ---------------- rest timer ---------------- */
  let restTimer = null, restEnd = 0;
  function stopRest(){
    clearInterval(restTimer); restTimer = null;
    const el = document.getElementById('restBar');
    el.hidden = true; el.innerHTML = '';
  }
  function startRest(secs){
    stopRest();
    restEnd = Date.now() + secs * 1000;
    const el = document.getElementById('restBar');
    el.innerHTML = `<span class="rest-label">Rest</span><b id="restLeft"></b><button type="button" id="restMore">+30 s</button><button type="button" id="restSkip">Skip</button>`;
    el.hidden = false;
    el.classList.remove('is-over');
    const draw = () => {
      const left = Math.ceil((restEnd - Date.now()) / 1000);
      if (left > 0){ el.querySelector('#restLeft').textContent = fmt(left); return; }
      if (!el.classList.contains('is-over')){
        el.classList.add('is-over');
        el.querySelector('#restLeft').textContent = 'Go';
        try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch(e){}
      }
      if (left < -20) stopRest();
    };
    draw();
    restTimer = setInterval(draw, 250);
    el.querySelector('#restSkip').addEventListener('click', stopRest);
    el.querySelector('#restMore').addEventListener('click', () => { restEnd = Math.max(restEnd, Date.now()) + 30000; el.classList.remove('is-over'); draw(); });
  }

  return { init, open, running, splitsFor, startRest, stopRest };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['sim'] = 'v10'; /* end hyrox v10 */
