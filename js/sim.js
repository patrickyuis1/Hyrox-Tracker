/* =====================================================================
   SIM — the two timers.
   1. Simulation mode: one big button per split. Tap it as you finish each
      run or station; the time goes into that block's log and ticks it.
      The clock survives closing the app.
   2. Rest timer between sets: counts the sets, sounds and buzzes at the end.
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
  // Either timer can hold the screen on; it's let go when neither needs it.
  const holds = new Set();
  let asking = false;
  function hold(who, on){
    if (on === holds.has(who)) return;
    if (on) holds.add(who); else holds.delete(who);
    keepAwake();
  }
  async function keepAwake(){
    if (asking) return;
    asking = true;
    try {
      if (holds.size && (!wake || wake.released) && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
      if (!holds.size && wake){ await wake.release(); wake = null; }
    } catch(e){ wake = null; }
    asking = false;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && holds.size) keepAwake(); });

  function open(date, content, opener){
    const list = splitsFor(content);
    ctx.openSheet('Simulation timer', content.title, '<div class="sim" id="simBody"></div>', opener);
    draw(date, content, list);
    clearInterval(tick);
    tick = setInterval(() => {
      const body = document.getElementById('simBody');
      if (!body || document.getElementById('sheet').hidden){ clearInterval(tick); hold('sim', false); return; }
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
        if (save({ date, startAt: now, splitAt: now, splits: [] })){ hold('sim', true); draw(date, content, list); }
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
      body.querySelector('#simClose').addEventListener('click', () => { save({}); hold('sim', false); ctx.closeSheet(); ctx.refresh(); });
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
    hold('sim', true);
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
      const cur = load(); cur.done = true; save(cur); hold('sim', false); draw(date, content, list);
    });
  }

  /* ---------------- rest timer ---------------- */
  // Sits inside the open exercise and counts its sets: tap once after each set and the next
  // rest starts. The bar above the tabs only appears when that card is scrolled out of sight.
  // The count is a working note, not training history: it has its own key, outside the
  // "hyrox" names, so it is never in a backup or in the copy sent to Island Hub.
  const REST_KEY = 'restTimer_v1', SOUND_KEY = 'restSound_v1';
  const GO_FOR = 20, AWAKE_FOR = 180;             // seconds "Go" stays up; seconds the screen stays on after it
  let plan = null, timer = null, shown = '', rang = false, holdOff = 0;

  function restState(){
    let s = null;
    try { s = JSON.parse(localStorage.getItem(ctx.nsKey(REST_KEY))); } catch(e){}
    return s && s.sets && Date.now() - s.at < 6 * 3600e3 ? s : { end: 0, sets: {} };
  }
  function putRest(s){ s.at = Date.now(); try { localStorage.setItem(ctx.nsKey(REST_KEY), JSON.stringify(s)); } catch(e){} }
  const countOf = (p, s) => (p && (s || restState()).sets[p.id]) || 0;
  const setsDone = p => !!p && p.total > 0 && countOf(p) >= p.total;
  const secsLeft = s => Math.ceil((s.end - Date.now()) / 1000);
  const phaseOf = s => { const left = secsLeft(s); return !s.end || left <= -GO_FOR ? 'idle' : left > 0 ? 'rest' : 'go'; };
  // In "2 rounds of 3" the rest after a whole round is the longer one.
  const restAfter = (p, c) => p.between && (c + 1) % p.per === 0 && c + 1 < p.total ? p.between : p.secs;
  function setName(p, c){
    return p.total > p.per ? `Round ${Math.floor(c / p.per) + 1}, set ${c % p.per + 1} of ${p.per}` : `${p.word} ${c + 1} of ${p.total}`;
  }

  function restHTML(s, inBar){
    const phase = phaseOf(s), c = countOf(plan, s), total = plan ? plan.total : 0, all = total > 0 && c >= total;
    const label = !total ? 'Rest' : all ? `All ${total} done` : setName(plan, c);
    const dots = total && !inBar ? `<span class="rest-dots" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < c ? 'is-on' : ''} ${i && i % plan.per === 0 ? 'is-round' : ''}"></i>`).join('')}</span>` : '';
    const what = !total ? 'Start rest' : plan.total > plan.per ? 'Set done' : `${plan.word} ${c + 1} done`;
    const main = plan && !all ? `<button type="button" class="rest-main" data-set-done><b>${what}</b><span>${total ? 'start ' : ''}${TimeBox.format(restAfter(plan, c))}${total ? ' rest' : ''}</span></button>` : '';
    const more = '<button type="button" data-rest-more>+30 s</button>', skip = '<button type="button" data-rest-skip>Skip</button>';
    const buttons = phase === 'rest' ? `${s.undo && plan && s.undo.id === plan.id && !inBar ? '<button type="button" data-rest-undo>Undo</button>' : ''}${more}${skip}`
      : phase === 'go' ? (main ? (inBar ? '' : more) + main : more + (inBar ? skip : ''))
      : all ? '<button type="button" data-rest-again>Count again</button>' : main;
    const hint = all && phase !== 'rest' ? '<small>Save it below</small>' : phase === 'rest' && total && !all ? '<small>next</small>' : '';
    return `<div class="rest-live is-${phase}"><span class="rest-top"><span class="rest-label"><span>${label}${hint ? ' ' + hint : ''}</span>${dots}</span>${phase === 'idle' ? '' : '<b class="rest-left" role="timer"></b>'}</span>${buttons ? `<span class="rest-btns">${buttons}</span>` : ''}</div>`;
  }
  // p = the open exercise's rest plan (see restPlan in app.js), or null
  function mountRest(p){
    if (p !== undefined) plan = p;
    const s = restState();
    if (s.end && secsLeft(s) > -AWAKE_FOR){
      if (!timer){ rang = secsLeft(s) <= 0; timer = setInterval(paint, 250); }
    } else if (timer) return stopRest();
    shown = '';
    paint();
  }
  function paint(){
    const s = restState(), left = secsLeft(s), phase = phaseOf(s);
    if (timer && left <= -AWAKE_FOR) return stopRest();
    const slot = document.getElementById('restSlot'), bar = document.getElementById('restBar');
    if (shown !== phase){
      if (shown === 'rest' && phase === 'go') holdOff = Date.now() + 700;      // a tap meant for Skip mustn't count a set
      shown = phase;
      if (slot) slot.innerHTML = plan || phase !== 'idle' ? restHTML(s) : '';
      bar.innerHTML = phase === 'idle' ? '' : restHTML(s, true);
    }
    document.querySelectorAll('.rest-left').forEach(e => { const t = left > 0 ? fmt(left) : 'Go'; if (e.textContent !== t) e.textContent = t; });
    const card = slot && slot.firstElementChild, r = card && card.getBoundingClientRect();
    bar.hidden = phase === 'idle' || (!!r && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight - 88);
    if (phase === 'go' && !rang){ rang = true; try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch(e){} }
    // The screen stays on while you rest and for a while after, so the button is there when the set ends.
    hold('rest', !!timer && (phase !== 'idle' || (!!plan && !setsDone(plan))));
    Beep.follow(s.end);
  }
  function stopRest(){
    clearInterval(timer); timer = null;
    const s = restState();
    if (s.end){ s.end = 0; delete s.undo; putRest(s); }
    shown = '';
    paint();
  }
  function startRest(secs, undo){
    const s = restState();
    s.end = Date.now() + secs * 1000;
    if (undo) s.undo = undo; else delete s.undo;
    putRest(s);
    rang = false; holdOff = Date.now() + 700;
    Beep.wake();
    mountRest();
  }
  function setCount(p, n){ const s = restState(); if (n) s.sets[p.id] = n; else delete s.sets[p.id]; putRest(s); if (ctx.onSets) ctx.onSets(); }
  document.addEventListener('click', e => {
    const hit = sel => e.target.closest && e.target.closest(sel);
    if (!hit('.rest-live button') || Date.now() < holdOff) return;             // ignores a double tap
    if (hit('[data-set-done]')){
      const c = countOf(plan), secs = restAfter(plan, c), before = restState().end;
      if (plan.total) setCount(plan, c + 1);
      return startRest(secs, plan.total ? { id: plan.id, count: c, end: before } : null);
    }
    if (hit('[data-rest-undo]')){
      const u = restState().undo;
      if (!u) return;
      setCount(plan, u.count);
      if (u.end > Date.now()){ const s = restState(); s.end = u.end; delete s.undo; putRest(s); return mountRest(); }
      return stopRest();
    }
    if (hit('[data-rest-again]')){ setCount(plan, 0); return stopRest(); }
    if (hit('[data-rest-skip]')) return stopRest();
    if (hit('[data-rest-more]')){ const s = restState(); s.end = Math.max(s.end, Date.now()) + 30000; putRest(s); rang = false; Beep.wake(); mountRest(); }
  });

  /* ---------------- the sound when a rest ends ---------------- */
  // Three short pips, then a higher double note at zero. It is made on the phone (no file) and
  // booked with the phone's audio in advance, so a slow or busy page can't make it late.
  const Beep = (function(){
    let ac = null, booked = [], bookedFor = 0, zero = 0, sleep = null;
    const on = () => { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch(e){ return true; } };
    const ready = () => !!ac && ac.state === 'running';
    function note(at, hz, secs, loud){
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = hz;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud, at + .01);
      g.gain.setValueAtTime(loud, at + secs - .05);
      g.gain.linearRampToValueAtTime(0, at + secs);
      o.connect(g); g.connect(ac.destination);
      o.start(at); o.stop(at + secs + .02);
      booked.push(o);
    }
    function chime(at){ note(at, 988, .16, .7); note(at + .18, 1319, .4, .7); }
    function cancel(){ booked.forEach(o => { try { o.stop(0); o.disconnect(); } catch(e){} }); booked = []; bookedFor = 0; }
    function book(end){
      cancel();
      const left = (end - Date.now()) / 1000;
      if (left <= .05) return;
      zero = ac.currentTime + left; bookedFor = end;
      [3, 2, 1].forEach(n => { if (left > n + .05) note(zero - n, 659, .09, .4); });
      chime(zero);
    }
    // Browsers only allow sound after a tap, so this is called from one.
    function wake(then){
      if (!on()) return;
      clearTimeout(sleep);
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!ac && AC) ac = new AC();
        if (!ac) return;
        const p = ac.state === 'running' ? null : ac.resume();
        if (p && p.then) p.then(() => then && then(), () => {}); else if (then) then();
      } catch(e){}
    }
    // Called four times a second: books, moves or cancels the sound to match the timer.
    function follow(end){
      const left = (end - Date.now()) / 1000;
      if (left > 0 && on()){
        if (ready() && (bookedFor !== end || Math.abs(zero - ac.currentTime - left) > .25)) book(end);
        return;
      }
      if (bookedFor && (!on() || end !== bookedFor)) cancel();
      if (ready() && left < -2 && !sleep) nap(0);
    }
    function nap(ms){ clearTimeout(sleep); sleep = setTimeout(() => { sleep = null; if (ac && !(restState().end > Date.now())) ac.suspend().catch(() => {}); }, ms); }
    function toggle(){
      try { localStorage.setItem(SOUND_KEY, on() ? 'off' : 'on'); } catch(e){}
      if (on()) wake(() => { chime(ac.currentTime + .05); if (!timer) nap(1500); }); else cancel();
      return on();
    }
    // The app was reloaded or a call interrupted it mid-rest: the next tap anywhere brings the sound back.
    document.addEventListener('pointerup', () => { if (timer && !ready() && restState().end > Date.now()) wake(); });
    return { on, wake, follow, toggle };
  })();

  return { init, open, running, splitsFor, startRest, stopRest, mountRest, setsDone, setCount, soundOn: Beep.on, toggleSound: Beep.toggle };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['sim'] = 'v19'; /* end hyrox v19 */
