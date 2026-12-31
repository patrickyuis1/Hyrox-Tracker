/* =====================================================================
   WATCH — turns workouts from the watch into ticks and numbers.
   The watch knows a run from a gym session, but not which planned session
   it was. Where only one answer makes sense it files the workout itself,
   with Undo; otherwise it suggests one and nothing is saved until you say so.
   It only ever fills what's empty: a number you typed, or a day you've
   started ticking, is left as it is. Everything it wrote is remembered, so
   Undo takes out exactly that and nothing else.
   Workouts still waiting are kept outside the "hyrox" names, so they never
   go into a backup file. The ones you've matched are part of your history,
   so they do.
   ===================================================================== */
const WatchUI = (function(){
  "use strict";
  const INBOX = 'watchInbox_v1', DONE = 'hyroxWatch_v1';
  const NEAR = 2;                  // a gym day can be done up to this many days outside its own week
  const LEFT_ON = 9.5;             // minutes per km: slower than any run here, so the watch was probably left going
  const GYM_AT_LEAST = 20 * 60;    // seconds: anything shorter isn't a whole session
  const CLOSE_KM = 0.2, SAME = 0.1; // how far off the plan's distance, or your own typed figure, still counts as the same run
  let ctx = null, picks = {}, open = {}, showing = [];

  /* ---------------- what's kept ---------------- */
  function done(){ const v = ctx.readObj(DONE); if (!Store.isObj(v.links)) v.links = {}; return v; }
  const good = w => Store.isObj(w) && typeof w.id === 'string' && !isNaN(new Date(w.start)) && w.secs > 0;
  function inbox(){
    let list = [];
    try { list = JSON.parse(Store.raw(ctx.nsKey(INBOX))) || []; } catch(e){}
    if (!Array.isArray(list)) return [];
    const seen = done().links;
    return list.filter(good).filter(w => !seen[w.id] && ctx.known(dayOf(w))).sort((a, b) => a.start < b.start ? -1 : 1);
  }
  const dayOf = w => ctx.toISO(new Date(w.start));
  const isRun = w => /RUNNING/.test(w.type);

  // What the hub has, for the linked profile. It replaces what was waiting; anything already matched is left out by inbox().
  function arrived(pid, list){
    const k = `${INBOX}::${pid}`, v = JSON.stringify(list.filter(good));
    if (Store.raw(k) !== v){
      try { localStorage.setItem(k, v); } catch(e){ return; }        // full storage: it's fetched again later, so no need to say so
      const el = document.getElementById('watchCard');
      if (el && k === ctx.nsKey(INBOX)) draw(el);
    }
    if (k === ctx.nsKey(INBOX)) file();                              // every look, in case one was waiting for a quiet moment
  }

  /* ---------------- which session was it? ---------------- */
  const runBlocks = c => c.blocks.map((b, i) => i).filter(i => ctx.isRunLog(c.blocks[i]));
  // The numbers only go in when the whole session is one run. With several parts, the watch can't say which is which.
  function runSlot(c){
    const own = runBlocks(c), all = c.blocks.reduce((s, b) => s + (b.km || 0), 0);
    return c.sessionType === 'run' && own.length === 1 && Math.abs((c.blocks[own[0]].km || 0) - all) < 0.01 ? own[0] : -1;
  }
  const gap = (a, b) => Math.round((ctx.fromISO(b) - ctx.fromISO(a)) / 86400000);
  function linkedDays(){ return new Set(Object.values(done().links).flatMap(l => l.days || [])); }
  function choices(w){
    const day = dayOf(w), run = isRun(w), taken = linkedDays();
    const week = ctx.weekDates(day);
    const near = [...new Set([...week, ...(run ? [] : [-NEAR, -1, 1, NEAR].map(n => ctx.addDays(day, n)))])].filter(ctx.known).sort();
    return near.map(d => ({ d, c: ctx.getContentFor(d) }))
      .filter(({ d, c }) => run ? c.sessionType === 'run' : c.sessionType === 'gym' || (c.sessionType === 'race' && d === day))
      .filter(({ d }) => !ctx.isHoliday(d) || d === day)
      .map(o => Object.assign(o, { done: ctx.isDayComplete(o.d), taken: taken.has(o.d), away: gap(day, o.d) }));
  }
  function guess(w){
    const list = choices(w).filter(o => !o.taken);
    const cost = o => {
      let n = Math.abs(o.away) + (o.away < 0 ? 0.3 : 0) + (o.done && o.away ? 6 : 0);     // the same day first, then what's still to do
      if (isRun(w)){
        const km = o.c.blocks.reduce((s, b) => s + (b.km || 0), 0);
        n += km && w.km ? Math.abs(w.km - km) / km * 4 : 1;
      }
      return n;
    };
    const best = list.sort((a, b) => cost(a) - cost(b))[0];
    return best && cost(best) < 6 ? best.d : '';
  }

  /* ---------------- words ---------------- */
  const esc = s => ctx.escapeHtml(s);
  const km = n => `${Math.round(n * 100) / 100} km`;
  const clock = s => TimeBox.format(Math.round(s));
  const when = d => ctx.fromISO(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const nameOf = w => !isRun(w) ? 'Gym session' : /TREADMILL/.test(w.type) ? 'Treadmill run' : 'Run';
  const leftOn = w => isRun(w) && w.km > 0 && w.secs / 60 / w.km > LEFT_ON;
  function figures(w){ return [isRun(w) && w.km ? km(w.km) : '', clock(w.secs), w.hr ? `${w.hr} bpm average` : ''].filter(Boolean).join(' · '); }

  /* ---------------- what saving would write ---------------- */
  function runEntry(w){
    const e = {};
    if (w.km >= 0.1 && w.km <= 60) e.distance = String(Math.round(w.km * 100) / 100);
    if (!leftOn(w)){
      e.mins = String(Math.round(w.secs / 60 * 100) / 100);
      if (w.hr >= 40 && w.hr <= 220) e.hr = String(w.hr);
      if (w.hr && w.z2 >= 0) e.z2 = String(w.z2);
    }
    e.surface = /TREADMILL/.test(w.type) ? 'treadmill' : 'road';
    return e;
  }
  const FIELDS = ['distance', 'mins', 'hr', 'z2'];
  const typedIn = e => !!e && FIELDS.some(k => e[k]);
  // What the watch can add beside numbers you typed yourself. Nothing if yours look like a different run.
  const differs = (a, b) => !!a && !!b && Math.abs(ctx.toNumber(a) - ctx.toNumber(b)) / ctx.toNumber(b) > SAME;
  function blanks(old, e){
    if (differs(old.distance, e.distance) || differs(old.mins, e.mins)) return null;
    const add = {};
    Object.keys(e).forEach(k => { if (old[k] === undefined || old[k] === '') add[k] = e[k]; });
    return FIELDS.some(k => add[k]) ? add : null;
  }
  function effect(w, to){
    if (to === 'extra') return 'Adds it to this week\'s running.';
    if (to === 'skip') return 'Leaves it out. Nothing changes.';
    const days = [].concat(to).filter(Boolean);
    if (!days.length) return 'Choose what you did.';
    const c = ctx.getContentFor(days[0]), slot = isRun(w) ? runSlot(c) : -1;
    if (isRun(w)){
      if (slot < 0) return 'Ticks the session. It has several parts, so add those distances yourself.';
      const old = ctx.getEntryOn(c.blocks[slot].name, days[0], ctx.occurrence(c, slot));
      if (typedIn(old)) return blanks(old, runEntry(w)) ? 'Your numbers stay. The watch fills the boxes you left empty.' : 'You\'ve already logged this one, so your numbers stay.';
      if (leftOn(w)) return `Fills in ${km(w.km)}. ${clock(w.secs)} looks like the watch was left running, so add the time yourself.`;
      const reps = c.blocks[slot].log.fields.some(f => f.key === 'time') ? ' Add your average for the fast part yourself.' : '';
      return `Fills in distance, time${w.hr ? `, heart rate and ${w.z2} min in Zone 2` : ''}.${reps}`;
    }
    if (days.length === 1 && c.sessionType === 'race') return 'Shows the time and heart rate on your race. Your result stays yours to fill in.';
    if (days.every(d => ctx.isDayComplete(d))) return 'Already ticked. Adds the time and heart rate.';
    return `Ticks ${days.length === 1 ? 'that session' : `those ${days.length} sessions`}. Weights stay blank until you add them.`;
  }

  /* ---------------- the card on Plan ---------------- */
  function draw(el){
    const list = inbox();
    el.hidden = !list.length;
    if (!list.length){ el.innerHTML = ''; return; }
    const days = [...new Set(list.map(dayOf))];
    el.innerHTML = `<span class="wa-icon" aria-hidden="true">${ICON}</span><div><b>${list.length} workout${list.length === 1 ? '' : 's'} from your watch</b><span>${days.slice(-3).map(when).join(', ')}</span></div><button type="button" class="hub-btn" id="waOpen">Match</button>`;
    el.querySelector('#waOpen').addEventListener('click', e => show(e.currentTarget));
  }
  const ICON = '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="4"/><path d="M9 6l.6-3h4.8L15 6M9 18l.6 3h4.8l.6-3M12 9.5V12l1.8 1.2"/></svg>';

  /* ---------------- matching ---------------- */
  function show(opener){
    picks = {}; open = {};
    const used = new Set();
    showing = inbox();                // one that arrives while this is open waits for next time
    showing.forEach(w => {
      const g = guess(w), mine = g && !used.has(g) ? g : '';
      if (mine) used.add(mine);
      picks[w.id] = isRun(w) ? (mine || 'extra') : (mine ? [mine] : []);
      open[w.id] = !isRun(w) || !mine;
    });
    ctx.openSheet('From your watch', 'Check each one, then save', '<div id="waBody"></div>', opener);
    body();
  }
  function option(w, value, on, title, sub, type){
    return `<button type="button" class="wa-opt type-${type} ${on ? 'is-on' : ''}" role="${isRun(w) ? 'radio' : 'checkbox'}" aria-checked="${on}" data-w="${esc(w.id)}" data-to="${value}"><i aria-hidden="true">${on ? '✓' : ''}</i><span><b>${esc(title)}</b><small>${esc(sub)}</small></span></button>`;
  }
  function card(w){
    const p = picks[w.id], run = isRun(w), on = v => run ? p === v : p === v || (Array.isArray(p) && p.includes(v));
    const list = choices(w), type = c => c.sessionType;
    const sub = o => `${when(o.d)}${o.done ? ' · already ticked' : ''}`;
    const shown = open[w.id] ? list : list.filter(o => on(o.d));
    const others = open[w.id] ? [run ? option(w, 'extra', on('extra'), 'An extra run', 'Not in the plan', 'rest') : '', option(w, 'skip', on('skip'), run ? 'Leave it out' : 'Something else', run ? 'Not training' : 'Not one of these', 'rest')].join('') : '';
    return `<section class="wa-card" aria-label="${esc(nameOf(w))}">
      <h3>${esc(nameOf(w))}</h3><p class="wa-fig">${esc(figures(w))}</p>
      ${open[w.id] ? `<p class="wa-ask">${run ? 'Which run was it?' : 'What did you do? Pick one or more.'}</p>` : ''}
      <div class="wa-opts" role="${run ? 'radiogroup' : 'group'}">${shown.map(o => option(w, o.d, on(o.d), o.c.title, sub(o), type(o.c))).join('')}${others}</div>
      <p class="wa-eff" role="status">${esc(effect(w, p))}${open[w.id] ? '' : ` <button type="button" class="wa-change" data-change="${esc(w.id)}">Change</button>`}</p></section>`;
  }
  function body(){
    const el = document.getElementById('waBody');
    if (!el) return;
    const list = showing;
    let day = '';
    el.innerHTML = list.map(w => { const d = dayOf(w), head = d === day ? '' : `<h2 class="wa-day">${when(d)}</h2>`; day = d; return head + card(w); }).join('')
      + '<button type="button" class="hub-btn wa-save" id="waSave">Save</button>';
    const ready = list.every(w => picks[w.id] && picks[w.id].length);
    el.querySelector('#waSave').disabled = !ready;
    el.querySelectorAll('[data-change]').forEach(b => b.addEventListener('click', () => { open[b.getAttribute('data-change')] = true; body(); }));
    el.querySelectorAll('[data-to]').forEach(b => b.addEventListener('click', () => {
      const id = b.getAttribute('data-w'), to = b.getAttribute('data-to'), w = list.find(x => x.id === id);
      if (isRun(w) || to === 'skip') picks[id] = to;
      else { const now = Array.isArray(picks[id]) ? picks[id] : []; picks[id] = now.includes(to) ? now.filter(x => x !== to) : [...now, to].sort(); }
      body();
      const again = document.querySelector(`#waBody [data-w="${CSS.escape(id)}"][data-to="${to}"]`);
      if (again) again.focus({ preventScroll: true });
    }));
    el.querySelector('#waSave').addEventListener('click', save);
  }

  /* ---------------- saving, and taking it back ---------------- */
  function put(w, to){
    const link = { start: w.start, type: w.type, secs: w.secs, km: w.km || 0, hr: w.hr || 0, hrMax: w.hrMax || 0, z2: w.z2 || 0, days: [], ticks: {}, logs: [] };
    if (to === 'skip') return { skip: true, start: w.start };
    if (to === 'extra'){
      const e = runEntry(w), id = 'w' + w.id;
      if (!ctx.addRun({ id, date: dayOf(w), surface: e.surface, km: w.km, mins: ctx.toNumber(e.mins) || 0, hr: ctx.toNumber(e.hr) || 0, z2: e.z2 === undefined ? null : +e.z2 })) return null;
      link.run = id;
      return link;
    }
    for (const d of [].concat(to)){
      const c = ctx.getContentFor(d);
      link.days.push(d);
      if (c.sessionType === 'race') continue;                     // a race has its own finish time and splits
      const slot = isRun(w) ? runSlot(c) : -1;
      if (slot >= 0){
        const name = c.blocks[slot].name, n = ctx.occurrence(c, slot), old = ctx.getEntryOn(name, d, n);
        const e = runEntry(w);
        if (!typedIn(old)){ if (!ctx.putExerciseEntry(name, d, n, e)) return null; link.logs.push({ name, d, n, e }); }
        else {
          const add = blanks(old, e);
          if (add){ if (!ctx.putExerciseEntry(name, d, n, Object.assign({}, old, add))) return null; link.logs.push({ name, d, n, e: add, blanks: true }); }
        }
      }
      const idxs = ctx.checkable(c);
      // a day you've started ticking yourself says what you did better than the watch can
      if (!ctx.ownSession(d) && !idxs.some(i => ctx.isChecked(d, i))){
        for (const i of idxs) if (!ctx.toggleChecked(d, i)) return null;
        link.ticks[d] = idxs;
      }
    }
    return link;
  }
  function takeOut(link){
    (link.logs || []).forEach(l => {
      const now = ctx.getEntryOn(l.name, l.d, l.n);
      if (now && l.blanks){                                      // your own entry stays; only what was added comes out
        const mine = Object.assign({}, now);
        Object.keys(l.e).forEach(k => { if (String(mine[k]) === String(l.e[k])) delete mine[k]; });
        ctx.putExerciseEntry(l.name, l.d, l.n, mine);
      } else if (now && Object.keys(l.e).every(k => String(now[k]) === String(l.e[k])) && FIELDS.every(k => !now[k] || l.e[k])) ctx.putExerciseEntry(l.name, l.d, l.n, null);
    });
    Object.entries(link.ticks || {}).forEach(([d, idxs]) => idxs.forEach(i => { if (ctx.isChecked(d, i)) ctx.toggleChecked(d, i); }));
    if (link.run) ctx.removeRun(link.run);
  }
  // Anything you take back is left for you to match: it's never filed by itself a second time.
  function forget(ids){
    const v = done();
    if (!Store.isObj(v.ask)) v.ask = {};
    ids.forEach(id => { if (v.links[id]){ takeOut(v.links[id]); v.ask[id] = 1; } delete v.links[id]; });
    ctx.writeObj(DONE, v); ctx.refresh();
  }
  // Writes each one down, stopping at the first that can't be kept.
  function record(list, to, auto){
    const ids = [], days = new Set();
    for (const w of list){
      const link = put(w, to(w));
      if (!link) break;                                          // storage is full, and the app has already said so
      if (auto) link.auto = true;
      const v = done();
      v.links[w.id] = link;
      if (!ctx.writeObj(DONE, v)){ takeOut(link); break; }
      ids.push(w.id); (link.days || []).forEach(d => days.add(d));
    }
    return { ids, days: [...days].sort() };
  }
  function save(){
    const seen = done().links, got = record(showing.filter(w => !seen[w.id]), w => picks[w.id]);
    ctx.closeSheet(); ctx.refresh();
    if (got.ids.length) ctx.toast(got.days.length ? `Saved to ${got.days.map(when).join(' and ')}.` : 'Saved.', { ms: 12000, action: 'Undo', run: () => forget(got.ids) });
  }

  /* ---------------- the ones with only one answer ---------------- */
  // The day's own session, or null if there's any doubt: then it waits on the card for you.
  function sure(w, list){
    const d = dayOf(w), run = isRun(w);
    if ((done().ask || {})[w.id] || ctx.isHoliday(d) || ctx.ownSession(d) || linkedDays().has(d)) return null;
    if (list.filter(o => dayOf(o) === d && isRun(o) === run).length !== 1) return null;   // two that day: which was which?
    const c = ctx.getContentFor(d);
    if (!run) return c.sessionType === 'gym' && w.secs >= GYM_AT_LEAST ? [d] : null;
    const slot = c.sessionType === 'run' ? runSlot(c) : -1;
    if (slot < 0 || !w.km || leftOn(w)) return null;
    const planned = c.blocks[slot].km;
    if (!planned || Math.abs(w.km - planned) / planned > CLOSE_KM) return null;
    const old = ctx.getEntryOn(c.blocks[slot].name, d, ctx.occurrence(c, slot)), e = runEntry(w);
    if (old && (differs(old.distance, e.distance) || differs(old.mins, e.mins))) return null;
    // added by hand with "+ Add a run": filing it too would count the distance twice
    if (ctx.runsOn(d).some(r => !differs(r.km, w.km))) return null;
    return d;
  }
  // Never while a panel is open or something is being typed: it waits for the next look.
  function file(){
    if (ctx.busy()) return;
    ctx.flush();
    const list = inbox(), answers = new Map();
    list.forEach(w => { const to = sure(w, list); if (to) answers.set(w.id, to); });
    if (!answers.size) return;
    const got = record(list.filter(w => answers.has(w.id)), w => answers.get(w.id), true);
    if (!got.ids.length) return;
    ctx.refresh();
    const what = got.ids.length === 1 ? `Filed your ${isRun(list.find(w => w.id === got.ids[0])) ? 'run' : 'gym session'} from ${when(got.days[0])}.`
      : `Filed ${got.ids.length} workouts from your watch.`;
    ctx.toast(what, { ms: 15000, action: 'Undo', run: () => forget(got.ids) });
  }

  /* ---------------- on the day itself ---------------- */
  function lineHTML(d){
    const mine = Object.entries(done().links).filter(([, l]) => (l.days || []).includes(d));
    return mine.map(([id, l]) => `<div class="wa-line"><span class="wa-icon" aria-hidden="true">${ICON}</span><span>${esc(figures(l))}${l.auto ? '<small>Filed by itself. Undo to match it yourself.</small>' : ''}${dayOf(l) === d ? '' : `<small>Done ${when(dayOf(l))}${l.days.length > 1 ? `, with ${l.days.length - 1} other session${l.days.length > 2 ? 's' : ''}` : ''}</small>`}</span><button type="button" data-unlink="${esc(id)}">Undo</button></div>`).join('');
  }
  function wireLine(root){
    root.querySelectorAll('[data-unlink]').forEach(b => b.addEventListener('click', () => {
      if (window.confirm('Take this workout out? The ticks and numbers it added go too. Anything you typed stays.')) forget([b.getAttribute('data-unlink')]);
    }));
  }
  // When two sessions swap days, what the watch added goes with them.
  function swapDays(a, b){
    const v = done(), sw = d => d === a ? b : d === b ? a : d;
    if (!Object.keys(v.links).length) return;
    Object.values(v.links).forEach(l => {
      if (l.days) l.days = l.days.map(sw);
      if (l.logs) l.logs.forEach(x => { x.d = sw(x.d); });
      if (l.ticks) l.ticks = Object.fromEntries(Object.entries(l.ticks).map(([d, i]) => [sw(d), i]));
    });
    ctx.writeObj(DONE, v);
  }

  return { init: c => { ctx = c; }, draw, lineHTML, wireLine, swapDays, arrived, file, INBOX };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['watch'] = 'v19'; /* end hyrox v19 */
