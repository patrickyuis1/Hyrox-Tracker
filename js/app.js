/* =====================================================================
   HYROX DAILY — app logic
   No build step, no backend. Progress (and day-swap arrangements) are
   stored in the browser via localStorage — private to this device/browser.
   The program itself lives in program-data.js as plain, editable data.
   ===================================================================== */

(function(){
  "use strict";

  const STORAGE_KEY = 'hyroxProgress_v1';
  const RACE_TIME_KEY = 'hyroxRaceTimes_v1';
  const DAYORDER_KEY = 'hyroxDayOrder_v1';
  const EXLOG_KEY = 'hyroxExerciseLog_v1';
  const HOLIDAY_KEY = 'hyroxHoliday_v1';
  const PROFILES_KEY = 'hyroxProfiles_v1';
  const ACTIVE_PROFILE_KEY = 'hyroxActiveProfile_v1';
  const OWN_KEY = 'hyroxOwn_v1';
  const RUNS_KEY = 'hyroxRunLog_v1';
  const ORDER_SIG_KEY = 'hyroxOrderSig_v1';
  const MOVES_KEY = 'hyroxMoves_v1';        // simulations moved to another week
  const BACKUP_KEY = 'hyroxLastBackup_v1';
  const BACKUP_SNOOZE_KEY = 'hyroxBackupSnooze_v1';
  // Race weeks are fixed to the real race date, so swapping is switched off for them.
  const RACES = PROGRAM.races || [{ id: 'race1', label: 'Race 1', date: PROGRAM.race1 }, { id: 'race2', label: 'Race 2', date: PROGRAM.race2 }];
  const LOCKED_WEEKS = PROGRAM.weeks.filter(w => w.days.some(d => RACES.some(r => r.date === d.date))).map(w => w.weekNum);

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  /* ---------------- profiles (device-local — each browser has its own list) ---------------- */
  function loadProfiles(){
    const list = Store.readList(PROFILES_KEY).filter(p => Store.isObj(p) && typeof p.id === 'string');
    list.forEach(p => { p.name = String(p.name || 'Me'); });
    if (list.length) return list;
    // The profile list is missing or damaged but there is training data here:
    // rebuild the list from it rather than showing an empty screen.
    const ids = [...new Set(Store.keys().filter(k => /^hyrox(Progress|ExerciseLog)_v1::/.test(k)).map(k => k.split('::')[1]))];
    if (!ids.length) return [];
    const found = ids.map((id, i) => ({ id, name: ids.length === 1 ? 'My profile' : 'Profile ' + (i + 1) }));
    saveProfiles(found);
    return found;
  }
  function saveProfiles(list){ return Store.writeJSON(PROFILES_KEY, list); }
  function getActiveProfileId(){
    try { return localStorage.getItem(ACTIVE_PROFILE_KEY); } catch(e){ return null; }
  }
  function setActiveProfileId(id){
    if (id) Store.write(ACTIVE_PROFILE_KEY, id); else Store.remove(ACTIVE_PROFILE_KEY);
  }
  function createProfile(name){
    const id = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,7);
    const list = loadProfiles();
    list.push({ id, name, createdAt: new Date().toISOString() });
    saveProfiles(list);
    return id;
  }
  function deleteProfile(id){
    saveProfiles(loadProfiles().filter(p => p.id !== id));
    [STORAGE_KEY, RACE_TIME_KEY, DAYORDER_KEY, EXLOG_KEY, HOLIDAY_KEY, OWN_KEY, RUNS_KEY, ORDER_SIG_KEY, MOVES_KEY, 'hyroxFuelSettings_v1', 'hyroxCoachDismiss_v1', 'hyroxSim_v1', 'restTimer_v1', 'hyroxWatch_v1', 'watchInbox_v1'].forEach(base => Store.remove(nsKey(base, id)));
    if (getActiveProfileId() === id) setActiveProfileId(null);
  }
  function avatarColor(name){
    const palette = ['#2DD4BF', '#FF6B35', '#8B93FF', '#F472B6', '#4ADE80', '#FBBF24'];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    return palette[hash % palette.length];
  }
  // Namespaces a storage base-key to the active (or given) profile, so every
  // profile's progress/swaps/race-times live in completely separate keys.
  function nsKey(base, profileId){
    const pid = profileId || getActiveProfileId();
    return pid ? `${base}::${pid}` : base;
  }

  /* ---------------- date helpers (local time, no UTC drift) ---------------- */
  function pad(n){ return String(n).padStart(2,'0'); }
  function toISO(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
  function fromISO(s){ const [y,m,dd] = s.split('-').map(Number); return new Date(y, m-1, dd); }
  function todayISO(){ return toISO(new Date()); }
  function addDays(iso, n){ const d = fromISO(iso); d.setDate(d.getDate()+n); return toISO(d); }
  function fmtLong(iso){ return fromISO(iso).toLocaleDateString('en-GB', {weekday:'long', day:'numeric', month:'long'}); }
  function fmtShort(iso){ return fromISO(iso).toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'}); }

  /* ---------------- flatten PROGRAM for lookups ---------------- */
  const DAY_INDEX = {};      // date -> { week, day }  ("day" = the fixed calendar slot: dayName etc.)
  const FLAT_DATES = [];     // ordered list of every date in the plan
  PROGRAM.weeks.forEach(w => {
    w.days.forEach(d => {
      DAY_INDEX[d.date] = { week: w, day: d };
      FLAT_DATES.push(d.date);
    });
  });
  const PROGRAM_START = PROGRAM.startDate;
  const PROGRAM_END = FLAT_DATES[FLAT_DATES.length - 1];

  function clampISO(iso){
    if (iso < PROGRAM_START) return PROGRAM_START;
    if (iso > PROGRAM_END) return PROGRAM_END;
    return iso;
  }
  function weekOf(dateStr){ return DAY_INDEX[dateStr].week; }
  function posInWeek(dateStr){
    const week = weekOf(dateStr);
    return week.days.findIndex(d => d.date === dateStr);
  }
  function weekAllowsSwap(week){ return !LOCKED_WEEKS.includes(week.weekNum); }

  /* ---------------- persistence: progress ---------------- */
  function loadProgress(){ return Store.readObj(nsKey(STORAGE_KEY)); }
  function saveProgress(p){ return Store.writeJSON(nsKey(STORAGE_KEY), p); }
  function isChecked(date, idx){
    const p = loadProgress();
    return !!(p[date] && p[date][idx]);
  }
  function toggleChecked(date, idx){
    const p = loadProgress();
    if (!Store.isObj(p[date])) p[date] = {};
    p[date][idx] = !p[date][idx];
    return saveProgress(p);
  }
  function loadRaceTimes(){ return Store.readObj(nsKey(RACE_TIME_KEY)); }
  function saveRaceTime(date, val){
    const t = loadRaceTimes();
    if (val) t[date] = val; else delete t[date];
    return Store.writeJSON(nsKey(RACE_TIME_KEY), t);
  }

  /* ---------------- persistence: day-swap arrangement ---------------- */
  // Per week (keyed by that week's Monday date): a permutation of [0..6].
  // perm[i] = which ORIGINAL day-index's content is shown on calendar position i.
  function loadDayOrder(){ return Store.readObj(nsKey(DAYORDER_KEY)); }
  function validOrder(o){ return Array.isArray(o) && o.length === 7 && [0,1,2,3,4,5,6].every(i => o.includes(i)); }
  function getWeekOrder(weekStartDate){
    const o = loadDayOrder()[weekStartDate];
    return validOrder(o) ? o : [0,1,2,3,4,5,6];
  }
  // Remembers which version of the week a move was made on (see dropStaleMoves).
  function weekSig(week){ return week.days.map(d => `${d.sessionType}:${d.title}:${d.blocks.length}`).join('|'); }
  function setWeekOrder(weekStartDate, perm){
    const o = loadDayOrder(), sigs = Store.readObj(nsKey(ORDER_SIG_KEY));
    o[weekStartDate] = perm;
    sigs[weekStartDate] = weekSig(PROGRAM.weeks.find(w => w.days[0].date === weekStartDate));
    Store.writeJSON(nsKey(ORDER_SIG_KEY), sigs);
    return Store.writeJSON(nsKey(DAYORDER_KEY), o);
  }
  // A plan update can change what's in a week you've already rearranged. Moves
  // made on the old version are dropped, so a key session can't land on the
  // wrong day. Weeks with anything ticked or logged, and all past weeks, are left alone.
  function dropStaleMoves(){
    const o = loadDayOrder(), sigs = Store.readObj(nsKey(ORDER_SIG_KEY)), prog = loadProgress(), log = loadExerciseLog(), own = loadOwn();
    const today = todayISO(), dropped = [];
    PROGRAM.weeks.forEach(w => {
      const start = w.days[0].date, perm = o[start];
      if (!perm || w.days[6].date < today || w.days[6].date <= PROGRAM.frozenThrough) return;
      if (sigs[start] === weekSig(w)) return;
      if (!sigs[start] && start < addDays(PROGRAM.frozenThrough, 1)) return;     // this week kept its sessions in the update
      if (w.days.some(d => own[d.date] || (Store.isObj(prog[d.date]) && Object.values(prog[d.date]).some(Boolean)))) return;
      if (Object.values(log).some(l => Array.isArray(l) && l.some(e => e && w.days.some(d => d.date === e.date)))) return;
      if (validOrder(perm) && perm.every((v, i) => v === i)) return;
      delete o[start]; delete sigs[start]; dropped.push(w);
    });
    if (!dropped.length) return '';
    Store.writeJSON(nsKey(DAYORDER_KEY), o); Store.writeJSON(nsKey(ORDER_SIG_KEY), sigs);
    return `The plan changed for the week of ${dropped.map(w => shortDay(w.days[0].date)).join(' and ')}, so the days you'd moved are back in their planned order.`;
  }

  /* ---------------- moving a simulation to another week ---------------- */
  // A partner session has a window ("flex") instead of a fixed day. Moving it swaps two
  // sessions of the plan in memory, so everything else in the app (weekly km, fuel, coach)
  // follows. The list of moves is what's saved, per profile.
  const SESSION = ['sessionType', 'title', 'subtitle', 'blocks', 'flex', 'home'];
  const PLANNED = {}, PLAN_KM = new Map();
  FLAT_DATES.forEach(d => { const day = DAY_INDEX[d].day; day.home = d; PLANNED[d] = {}; SESSION.forEach(k => { PLANNED[d][k] = day[k]; }); });
  PROGRAM.weeks.forEach(w => { if (w.runTarget) PLAN_KM.set(w, w.runTarget); });
  function loadMoves(){ const m = Store.readObj(nsKey(MOVES_KEY)); return Array.isArray(m.list) ? m.list : []; }
  function saveMoves(list){ return list.length ? Store.writeJSON(nsKey(MOVES_KEY), { list }) : Store.remove(nsKey(MOVES_KEY)); }
  function swapSlots(a, b){
    const A = DAY_INDEX[a].day, B = DAY_INDEX[b].day;
    SESSION.forEach(k => { const t = A[k]; A[k] = B[k]; B[k] = t; });
    [DAY_INDEX[a].week, DAY_INDEX[b].week].forEach(recount);
  }
  // Same sums as generate_program.py.
  function recount(week){
    const plan = PLAN_KM.get(week);
    if (!plan) return;
    if (week.days.every(d => DAY_INDEX[d.home].week === week)){ week.runTarget = plan; return; }
    const blocks = week.days.filter(d => d.sessionType !== 'race').flatMap(d => d.blocks).filter(b => b.km);
    const r1 = n => Math.round(n * 10) / 10, km = blocks.reduce((s, b) => s + b.km, 0), hard = blocks.reduce((s, b) => s + (b.hardKm || 0), 0);
    const titles = week.days.map(d => d.title).join(' ');
    week.runTarget = { km: r1(km), hardKm: r1(hard), longKm: Math.max(0, ...blocks.filter(b => b.name !== 'Threshold Intervals').map(b => b.km)),
      easyPct: km ? Math.round((km - hard) / km * 100) : 100, z2Min: Math.floor((km - hard) * 345 / 60 * 0.9 / 5) * 5,
      tag: week.days.some(d => d.sessionType === 'race') ? 'race' : /FULL SIM/.test(titles) ? 'sim' : /Time Trial/.test(titles) ? 'test' : '' };
  }
  // Puts the plan back as written, then applies this profile's moves. A move is dropped if
  // a plan update has changed either session since.
  function applyMoves(){
    FLAT_DATES.forEach(d => Object.assign(DAY_INDEX[d].day, PLANNED[d]));
    PROGRAM.weeks.forEach(recount);
    const list = loadMoves(), good = [];
    for (const m of list){
      if (!m || !DAY_INDEX[m.a] || !DAY_INDEX[m.b] || DAY_INDEX[m.a].day.title !== m.ta || DAY_INDEX[m.b].day.title !== m.tb) break;
      swapSlots(m.a, m.b); good.push(m);
    }
    if (good.length === list.length) return '';
    saveMoves(good);
    return "The plan changed, so a simulation you'd moved is back on its planned day. You can move it again.";
  }
  function planSlot(dateStr){ const w = weekOf(dateStr); return w.days[getWeekOrder(w.days[0].date)[posInWeek(dateStr)]].date; }
  // A move is several writes. With the phone's storage full, some could work and others not,
  // leaving a session on a different day from its ticks and logs. So check there's room first.
  function roomToMove(){
    const ok = Store.write('roomCheck', '.'.repeat(4000));
    Store.remove('roomCheck');
    return ok;
  }
  function moveAcross(dateA, dateB){
    if (weekOf(dateA) === weekOf(dateB)) return performSwap(dateA, dateB);
    if (!roomToMove()) return false;
    const a = planSlot(dateA), b = planSlot(dateB), list = loadMoves(), last = list[list.length - 1];
    if (last && ((last.a === a && last.b === b) || (last.a === b && last.b === a))) list.pop();     // straight back again
    else list.push({ a, b, ta: DAY_INDEX[a].day.title, tb: DAY_INDEX[b].day.title });
    if (!saveMoves(list)) return false;
    swapSlots(a, b);
    moveRecords(dateA, dateB);
    [weekOf(dateA), weekOf(dateB)].forEach(w => { const s = w.days[0].date; if (loadDayOrder()[s]) setWeekOrder(s, getWeekOrder(s)); });
    return true;
  }
  const legsDay = c => (c.sessionType === 'gym' && c.blocks.some(b => /^(sledpush|squat)$/.test(b.pattern))) || c.blocks.some(b => (b.km || 0) >= 9 || (b.hardKm || 0) >= 2);
  // Days this session could move to, each with a word on how well it fits.
  function moveOptions(fromDate){
    const c = getContentFor(fromDate), today = todayISO(), out = [];
    if (!c.flex) return out;
    for (let d = c.flex.from; d <= c.flex.to; d = addDays(d, 1)){
      if (d < today || d === fromDate || !DAY_INDEX[d] || !weekAllowsSwap(weekOf(d)) || isHoliday(d) || touched(d) || ownSession(d)) continue;
      const there = getContentFor(d);
      if (there.flex || there.sessionType === 'race') continue;
      const at = n => { const x = addDays(d, n); return DAY_INDEX[x] ? (x === fromDate ? there : getContentFor(x)) : null; };
      const near = [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].some(n => { const x = addDays(d, n); return x !== fromDate && DAY_INDEX[x] && getContentFor(x).flex; });
      const before = at(-1), after = at(1);
      const fit = near ? ['is-poor', 'Too close to your other simulation'] : before && legsDay(before) ? ['is-poor', 'Tired legs from the day before'] : after && legsDay(after) ? ['is-ok', 'Go easier the day after'] : ['is-good', 'Good day'];
      out.push({ date: d, content: there, cls: fit[0], note: fit[1] });
    }
    return out;
  }
  const dayLabel = iso => fromISO(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  function canMove(dateStr){
    const c = getContentFor(dateStr);
    return !!c.flex && !touched(dateStr) && !ownSession(dateStr) && !isHoliday(dateStr) && moveOptions(dateStr).length > 0;
  }
  function openMoveSim(opener){
    const from = viewDate, c = getContentFor(from), f = c.flex, list = moveOptions(from);
    const race = RACES.find(r => r.date > f.to);
    let wk = null;
    const rows = list.map(o => {
      const w = weekOf(o.date), head = w === wk ? '' : `<li class="mv-week">Week of ${shortDay(w.days[0].date)}</li>`;
      wk = w;
      return `${head}<li class="rr-row mv-row"><div class="rr-day"><b>${DAY_INDEX[o.date].day.dayName.slice(0, 3)}</b><span>${shortDay(o.date)}</span></div>
        <button type="button" class="rr-tile mv-tile type-${o.content.sessionType}" data-move="${o.date}"><span class="mv-main"><span class="rr-title">${escapeHtml(o.content.title)}</span><span class="mv-note ${o.cls}">${o.note}</span></span><i aria-hidden="true">⇄</i></button></li>`;
    }).join('');
    openSheet('Move this simulation', `Any day from ${dayLabel(f.from)} to ${dayLabel(f.to)}${race ? `, so you're fresh for ${escapeHtml(race.city && race.kind !== 'half' ? race.city : 'the half')}` : ''}.`,
      `<p class="rr-help">Pick a day you and ${escapeHtml(f.with || 'your partner')} are both free. The two sessions swap places, with their ticks and logs.</p>
       <ol class="rr-list mv-list">${rows}</ol>
       <p class="rr-status">Can't meet at all? Do it on its planned day on your own: your turns only, resting for ${f.with === 'Simon' ? "Simon's" : "your partner's"}.</p>`, opener);
    document.querySelectorAll('#sheetBody [data-move]').forEach(btn => btn.addEventListener('click', () => {
      const to = btn.getAttribute('data-move'), other = getContentFor(to).title;
      if (!moveAcross(from, to)) return closeSheet();
      closeSheet(); goTo(to);
      toast(`Simulation moved to ${dayLabel(to)}. ${other} is now on ${dayLabel(from)}.`, { ms: 7000 });
    }));
  }

  // The content actually shown for a given calendar date (after any swap).
  function getContentFor(dateStr){
    const week = weekOf(dateStr);
    const perm = getWeekOrder(week.days[0].date);
    const pos = posInWeek(dateStr);
    return week.days[perm[pos]];
  }
  /* ---------------- persistence: "did my own session" ---------------- */
  function loadOwn(){ return Store.readObj(nsKey(OWN_KEY)); }
  function saveOwn(o){ return Store.writeJSON(nsKey(OWN_KEY), o); }
  function ownSession(dateStr){ return loadOwn()[dateStr] || null; }
  function setOwnSession(dateStr, note){
    const o = loadOwn();
    if (note === null) delete o[dateStr]; else o[dateStr] = { note: note || '' };
    saveOwn(o);
  }
  function isSwapped(dateStr){
    const week = weekOf(dateStr);
    const perm = getWeekOrder(week.days[0].date);
    const pos = posInWeek(dateStr);
    return perm[pos] !== pos || DAY_INDEX[week.days[perm[pos]].home].week !== week;
  }
  function performSwap(dateA, dateB){
    if (!roomToMove()) return false;
    const week = weekOf(dateA);
    const weekStart = week.days[0].date;
    const posA = posInWeek(dateA);
    const posB = posInWeek(dateB);
    const perm = getWeekOrder(weekStart).slice();
    const tmp = perm[posA]; perm[posA] = perm[posB]; perm[posB] = tmp;
    setWeekOrder(weekStart, perm);
    moveRecords(dateA, dateB);
    return true;
  }
  // Ticks, "my own session" notes, weights, times and runs go with the session they belong to.
  function moveRecords(dateA, dateB){
    const prog = loadProgress();
    const a = prog[dateA], b = prog[dateB];
    if (b === undefined) delete prog[dateA]; else prog[dateA] = b;
    if (a === undefined) delete prog[dateB]; else prog[dateB] = a;
    saveProgress(prog);
    const own = loadOwn();
    const oa = own[dateA], ob = own[dateB];
    if (ob === undefined) delete own[dateA]; else own[dateA] = ob;
    if (oa === undefined) delete own[dateB]; else own[dateB] = oa;
    saveOwn(own);

    // ... and so do the weights, times and runs logged with it
    const log = loadExerciseLog();
    Object.keys(log).forEach(name => {
      if (Array.isArray(log[name])) log[name].forEach(e => {
        if (!e) return;
        if (e.date === dateA) e.date = dateB; else if (e.date === dateB) e.date = dateA;
      });
    });
    saveExerciseLog(log);
    WatchUI.swapDays(dateA, dateB);
  }
  // One-off repair. Before v8, moving a session left its logs behind. Patrick moved
  // Monday 23 November's sled session to Thursday 26th and confirmed that's when he did it,
  // so entries still sitting on the 23rd go to the 26th. Safe to run every time: it only
  // acts while that move is in place, and never replaces an entry already on the 26th.
  function repairNovemberMove(){
    const from = '2026-11-23', to = '2026-11-26';
    if (!DAY_INDEX[from] || getWeekOrder(from)[3] !== 0) return 0;
    const has = (d, name) => getContentFor(d).blocks.some(b => b.name === name);
    const log = loadExerciseLog();
    let n = 0;
    Object.keys(log).forEach(name => {
      if (!Array.isArray(log[name]) || has(from, name) || !has(to, name) || log[name].some(e => e && e.date === to)) return;
      log[name].forEach(e => { if (e && e.date === from){ e.date = to; n++; } });
    });
    return n && saveExerciseLog(log) ? n : 0;
  }
  function resetWeekOrder(weekStart){
    // undo swaps one at a time so ticks travel back with their sessions
    const week = PROGRAM.weeks.find(w => w.days[0].date === weekStart);
    for (let guard = 0; guard < 10; guard++){
      const perm = getWeekOrder(weekStart);
      const i = perm.findIndex((v, idx) => v !== idx);
      if (i < 0) break;
      const j = perm.indexOf(i);
      if (!performSwap(week.days[i].date, week.days[j].date)) break;
    }
  }

  /* ---------------- persistence: exercise history log ---------------- */
  // Keyed by exercise NAME (stable across the weeks it recurs), each an array
  // of {date, ...fields} entries, so "what did I do last time" is a simple
  // lookup regardless of which week/date that last occurrence was.
  // When a session has the same exercise more than once (the eight 1 km runs of a
  // simulation), each has its own entry, numbered n: 1, 2, 3... An entry without
  // a number counts as the first.
  function loadExerciseLog(){ return Store.readObj(nsKey(EXLOG_KEY)); }
  function saveExerciseLog(log){ return Store.writeJSON(nsKey(EXLOG_KEY), log); }
  function occurrence(content, idx){
    const name = content.blocks[idx].name;
    const same = content.blocks.map((b, i) => i).filter(i => content.blocks[i].name === name && content.blocks[i].log);
    return same.length > 1 ? same.indexOf(idx) + 1 : 0;
  }
  const slotOf = e => e.n || 1;
  function getExerciseHistory(name){
    const list = loadExerciseLog()[name];
    return (Array.isArray(list) ? list : []).filter(e => e && typeof e.date === 'string')
      .sort((a, b) => a.date < b.date ? -1 : (a.date > b.date ? 1 : slotOf(a) - slotOf(b)));
  }
  function getEntryOn(name, dateStr, n){
    return getExerciseHistory(name).find(e => e.date === dateStr && slotOf(e) === (n || 1)) || null;
  }
  function getMostRecentEntry(name, beforeDate, n){
    const hist = getExerciseHistory(name).filter(e => e.date < beforeDate);
    const same = hist.filter(e => slotOf(e) === (n || 1));
    return (same.length ? same : hist).pop() || null;
  }
  // Taper sessions say "Light". What you lift on those isn't a guide for a normal day, or the other way round.
  const isLight = b => !!b && /^(Light\b|Bodyweight or light)/.test(b.detail || '');
  function getLastEntry(block, beforeDate, n){
    const recent = getMostRecentEntry(block.name, beforeDate, n);
    if (!recent || isLight(block) || !hasField(block, 'weight')) return recent;
    const wasLight = e => !!DAY_INDEX[e.date] && isLight(getContentFor(e.date).blocks.find(b => b.name === block.name));
    if (!wasLight(recent)) return recent;
    return getExerciseHistory(block.name).filter(e => e.date < beforeDate && !wasLight(e)).pop() || recent;
  }
  function putExerciseEntry(name, dateStr, n, entry){      // entry = null deletes it
    const log = loadExerciseLog();
    if (log[name] !== undefined && !Array.isArray(log[name])){
      if (!Store.write(Store.DAMAGED + name, JSON.stringify(log[name]))) return false;
      log[name] = [];
    }
    log[name] = (log[name] || []).filter(e => !(e && e.date === dateStr && slotOf(e) === (n || 1)));
    if (entry) log[name].push(Object.assign({ date: dateStr }, n ? { n } : {}, entry));
    if (!log[name].length) delete log[name];
    return saveExerciseLog(log);
  }

  /* ---------------- checking what's typed ---------------- */
  // [lowest, highest, what to say]. Anything outside is flagged, not saved.
  const LIMITS = {
    weight: [0.5, 500, 'Weight should be 0.5-500 kg'], hr: [40, 220, 'Heart rate should be 40-220'],
    distance: [0.1, 60, 'Distance should be 0.1-60 km'], mins: [0.5, 480, 'Time should be up to 480 min'],
    z2: [0, 480, "Zone 2 minutes don't look right"], power: [1, 500, 'Power should be 1-500'],
    rounds: [1, 100, 'Rounds should be 1-100'], clean: [0, 40, 'Clean lanes should be 0-40'], bigset: [1, 200, 'Biggest set should be 1-200'],
    restTime: [0, 900, 'Rest should be 0-900 seconds'], restEvery: [1, 1000, "That rest interval doesn't look right"],
    reps: [1, 1000, 'Reps should be 1-1000'], burpees: [1, 2000, 'Burpees should be 1-2000'], shuttle: [1, 2000, 'Lengths should be 1-2000'],
    dist: [50, 5000, 'Metres should be 50-5000'], ski: [200, 6000, 'SkiErg metres should be 200-6000'], row: [200, 6000, 'RowErg metres should be 200-6000'], bike: [200, 12000, 'BikeErg metres should be 200-12,000'],
  };
  function toNumber(v){
    const t = String(v === undefined || v === null ? '' : v).trim().replace(',', '.').replace(/\s*(kg|km|bpm|mins?|reps?|m|s)$/i, '');
    return /^\d*\.?\d+$|^\d+\.$/.test(t) ? parseFloat(t) : NaN;
  }
  // -> { value } to save, or { error } to show
  function checkField(key, typed){
    let t = typed.trim();
    if (!t) return { value: '' };
    const lim = LIMITS[key];
    if (!lim) return { value: t };
    if (key === 'mins' && /^\d+:[0-5]\d$/.test(t)){ const [m, sec] = t.split(':').map(Number); t = String(Math.round((m + sec / 60) * 10) / 10); }
    const n = toNumber(t);
    if (!(n >= lim[0] && n <= lim[1])) return { error: lim[2] };
    return { value: String(Math.round(n * 100) / 100) };
  }
  /* ---------------- persistence: holiday mode ---------------- */
  // A day marked as holiday is excused: it's skipped in streak-breaking logic
  // and removed from the adherence denominator, instead of counting against you.
  function loadHolidays(){ return Store.readObj(nsKey(HOLIDAY_KEY)); }
  function saveHolidays(h){ return Store.writeJSON(nsKey(HOLIDAY_KEY), h); }
  function isHoliday(dateStr){
    return !!loadHolidays()[dateStr];
  }
  function getHolidayReason(dateStr){
    const h = loadHolidays()[dateStr];
    return h ? (h.reason || '') : '';
  }
  function setHoliday(dateStr, on, reason){
    const h = loadHolidays();
    if (on) h[dateStr] = { reason: reason || '' };
    else delete h[dateStr];
    return saveHolidays(h);
  }


  /* ---------------- block helpers ---------------- */
  function isNote(b){ return b.pattern === 'rest' && b.prescription === ''; }
  function checkableIndices(content){
    return content.blocks.map((b,i)=>i).filter(i => !isNote(content.blocks[i]));
  }
  function isDayComplete(dateStr){
    if (ownSession(dateStr)) return true;
    const content = getContentFor(dateStr);
    if (!content) return false;
    const idxs = checkableIndices(content);
    if (idxs.length === 0) return false;
    return idxs.every(i => isChecked(dateStr, i));
  }
  function dayCompletionPct(dateStr){
    if (ownSession(dateStr)) return 100;
    const content = getContentFor(dateStr);
    if (!content) return 0;
    const idxs = checkableIndices(content);
    if (idxs.length === 0) return 0;
    const done = idxs.filter(i => isChecked(dateStr, i)).length;
    return Math.round((done/idxs.length)*100);
  }
  function accentVar(sessionType){
    return { gym:'var(--gym)', run:'var(--run)', rest:'var(--rest)', race:'var(--race)' }[sessionType] || 'var(--gym)';
  }

  /* ---------------- state ---------------- */
  let viewDate = clampISO(todayISO());
  let currentTab = 'plan';
  let sheetOpener = null;

  /* ---------------- short messages ---------------- */
  function shortDay(iso){ return fromISO(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  let toastTimer = null;
  function toast(msg, opts){
    opts = opts || {};
    const el = document.getElementById('toast');
    el.className = 'toast' + (opts.bad ? ' is-bad' : '');
    el.innerHTML = `<span>${escapeHtml(msg)}</span>${opts.action ? `<button type="button" id="toastAct">${escapeHtml(opts.action)}</button>` : ''}`;
    el.hidden = false;
    if (opts.action) el.querySelector('#toastAct').addEventListener('click', () => { el.hidden = true; opts.run(); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, opts.ms || (opts.action ? 9000 : opts.bad ? 8000 : 3500));
  }
  Store.onFail(() => toast("That wasn't saved. This phone's storage for the app is full or blocked. Tap the three dots, then Back up to a file.", { bad: true }));
  Store.onDamage(() => toast("Some saved data couldn't be read. A copy has been kept. Restoring your latest backup should fix it.", { bad: true, ms: 15000 }));

  /* ---------------- anything still being typed ---------------- */
  // Each open log row registers a save here. It runs before the screen changes and
  // when the app is hidden or closed, always against the day the row was drawn for.
  const pending = new Set();
  function flushPending(){ [...pending].forEach(fn => { pending.delete(fn); try { fn(); } catch(e){} }); }
  function goTo(iso){ flushPending(); viewDate = clampISO(iso); ownEditing = false; openIdx = undefined; renderAll(); try { window.scrollTo(0, 0); } catch(e){} }

  /* ---------------- modules (Fuel, Mobility) share these helpers ---------------- */
  const CTX = { nsKey, todayISO, fromISO, toISO, addDays, fmtShort, escapeHtml, getContentFor, loadExerciseLog, occurrence, getEntryOn, toNumber, toast, races: () => RACES,
    readObj: base => Store.readObj(nsKey(base)), readList: base => Store.readList(nsKey(base)), writeObj: (base, v) => Store.writeJSON(nsKey(base), v), openSheet: (t, m, h) => openSheet(t, m, h) };
  FuelUI.init(CTX);
  MobilityUI.init(CTX);
  TargetsUI.init(Object.assign({ isChecked, loadRaceTimes, isHoliday, onChange: () => renderRunWeek() }, CTX));
  SimUI.init(Object.assign({ isChecked, toggleChecked, putExerciseEntry, closeSheet, refresh: () => { if (currentTab === 'plan') renderAll(); },
    onSets: () => { const btn = document.querySelector('#stationRail [data-save]'); if (btn) dressGo(btn, getContentFor(viewDate), viewDate, +btn.getAttribute('data-save')); } }, CTX));
  WatchUI.init(Object.assign({ known: d => !!DAY_INDEX[d], weekDates: d => weekOf(d).days.map(x => x.date), isRunLog: b => isRunLog(b), isHoliday, isDayComplete, isChecked, toggleChecked, ownSession, putExerciseEntry, closeSheet,
    checkable: checkableIndices, refresh: () => { if (currentTab === 'plan') renderAll(); else showTab(currentTab); },
    addRun: r => { const list = Store.readList(nsKey(RUNS_KEY)); return list.some(x => x && x.id === r.id) || Store.writeJSON(nsKey(RUNS_KEY), [...list, r]); },
    removeRun: id => Store.writeJSON(nsKey(RUNS_KEY), Store.readList(nsKey(RUNS_KEY)).filter(x => !x || x.id !== id)),
    runsOn: d => Store.readList(nsKey(RUNS_KEY)).filter(x => x && x.date === d), flush: () => flushPending(),
    busy: () => !document.getElementById('sheet').hidden || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') }, CTX));
  HubSync.init(Object.assign({ profile: () => loadProfiles().find(p => p.id === getActiveProfileId()) }, CTX));
  const T = str => str || '';

  /* ---------------- tabs ---------------- */
  const VIEWS = { plan: 'planView', fuel: 'fuelView', mobility: 'mobilityView', targets: 'targetsView' };
  function showTab(name, opts){
    opts = opts || {};
    flushPending();
    currentTab = name;
    Object.keys(VIEWS).forEach(k => { document.getElementById(VIEWS[k]).hidden = (k !== name); });
    document.querySelectorAll('.tabbar .tab').forEach(b => {
      const on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    updateToday();
    if (name === 'plan') renderAll();
    if (name === 'fuel'){
      if (opts.raceId) FuelUI.select(opts.raceId, opts.offset);
      FuelUI.renderTab(document.getElementById('fuelView'));
    }
    if (name === 'targets') TargetsUI.renderTab(document.getElementById('targetsView'));
    if (name === 'mobility'){
      const pref = opts.routine || (opts.fromDay ? MobilityUI.routineForSession(getContentFor(viewDate).sessionType, raceKind(viewDate)) : null);
      MobilityUI.renderTab(document.getElementById('mobilityView'), pref);
    }
    try { window.scrollTo(0, 0); } catch(e){}
    syncBack();
  }
  // A way back to today, whenever you're looking at another day.
  function updateToday(){ document.getElementById('todayBtn').hidden = currentTab !== 'plan' || viewDate === clampISO(todayISO()); }
  function raceKind(dateStr){ const race = RACES.find(x => x.date === dateStr); return race ? (race.kind || 'hyrox') : null; }

  /* ---------------- bottom sheet (routines, rearrange, progression) ---------------- */
  function openSheet(title, meta, html, opener){
    sheetOpener = opener || document.activeElement || null;
    document.getElementById('sheetTitle').textContent = title;
    document.getElementById('sheetMeta').textContent = meta || '';
    document.getElementById('sheetBody').innerHTML = html;
    document.getElementById('sheet').hidden = false;
    document.body.classList.add('sheet-open');
    document.getElementById('sheetCloseBtn').focus();
    syncBack();
  }
  function openRoutine(key, opener){
    const r = ROUTINES[key];
    if (!r) return;
    openSheet(r.name, `${r.duration} · ${r.when}`, MobilityUI.stepsHTML(key), opener);
  }
  function closeSheet(){
    const sheet = document.getElementById('sheet');
    if (sheet.hidden) return;
    sheet.hidden = true;
    document.body.classList.remove('sheet-open');
    if (sheetOpener && document.body.contains(sheetOpener)) sheetOpener.focus();
    sheetOpener = null;
    syncBack();
  }

  /* ---------------- the phone's Back button ---------------- */
  // Back closes an open panel, then returns to Plan, then leaves the app. While
  // there's something to step back from, one extra history entry is kept in place.
  let guard = false, skipPop = false, backTimer = null;
  function canStepBack(){
    const profiles = !document.getElementById('profileScreen').hidden;
    return !document.getElementById('sheet').hidden || (profiles ? !!getActiveProfileId() : currentTab !== 'plan');
  }
  function syncBack(){
    clearTimeout(backTimer);
    backTimer = setTimeout(() => {
      if (skipPop) return;                    // still stepping back from last time; popstate will call again
      const want = canStepBack();
      if (want && !guard){ history.pushState({ hyrox: 1 }, ''); guard = true; }
      else if (!want && guard){ guard = false; skipPop = true; history.back(); }
    }, 30);
  }
  window.addEventListener('popstate', () => {
    if (skipPop){ skipPop = false; syncBack(); return; }
    guard = false;
    if (!document.getElementById('sheet').hidden) closeSheet();
    else if (!document.getElementById('profileScreen').hidden && getActiveProfileId()) enterApp();
    else if (currentTab !== 'plan') showTab('plan');
    syncBack();
  });

  /* ---------------- profile screen + boot flow ---------------- */
  function renderProfileList(){
    const list = document.getElementById('profileList');
    const profiles = loadProfiles();
    if (profiles.length === 0){
      list.innerHTML = `<p class="profile-empty">No profiles yet on this device — add your name below.</p>`;
    } else {
      list.innerHTML = profiles.map(p => `
        <div class="profile-card">
          <button class="profile-select" data-profile="${p.id}">
            <span class="profile-avatar" style="background:${avatarColor(p.name)}">${escapeHtml(p.name.slice(0,1).toUpperCase())}</span>
            <span class="profile-name">${escapeHtml(p.name)}</span>
          </button>
          <button class="profile-delete" data-delete="${p.id}" aria-label="Delete ${escapeHtml(p.name)}'s profile">×</button>
        </div>
      `).join('');
    }
    list.querySelectorAll('[data-profile]').forEach(btn => {
      btn.addEventListener('click', () => {
        setActiveProfileId(btn.getAttribute('data-profile'));
        enterApp();
      });
    });
    list.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-delete');
        const p = profiles.find(x => x.id === id);
        if (window.confirm(`Delete ${p ? p.name : 'this'}'s profile and all their progress on this device? This can't be undone.`)){
          deleteProfile(id);
          renderProfileList();
        }
      });
    });
  }

  function showProfileScreen(){
    flushPending();
    SimUI.stopRest();
    document.getElementById('todayBtn').hidden = true;
    document.getElementById('mainApp').hidden = true;
    document.getElementById('profileScreen').hidden = false;
    renderProfileList();
    document.getElementById('newProfileName').value = '';
    renderBackupAge();
    syncBack();
  }

  function enterApp(){
    document.getElementById('profileScreen').hidden = true;
    document.getElementById('mainApp').hidden = false;
    const profiles = loadProfiles();
    const active = profiles.find(p => p.id === getActiveProfileId());
    const av = document.getElementById('switchProfileBtn');
    av.textContent = active ? active.name.slice(0, 1).toUpperCase() : '?';
    av.style.background = active ? avatarColor(active.name) : '';
    av.setAttribute('aria-label', `Profile: ${active ? active.name : ''}. Switch, back up or restore.`);
    shownToday = todayISO();
    viewDate = clampISO(shownToday);
    ownEditing = false; openIdx = undefined;
    FuelUI.reset();
    const movedBack = applyMoves();
    const moved = repairNovemberMove();
    const news = [moved ? `${moved} logs from your sled session are now on Thursday 26 November, with their ticks.` : '', movedBack, dropStaleMoves()].filter(Boolean);
    if (news.length) toast(news.join(' '), { ms: 6000 + 5000 * news.length });
    closeSheet();
    showTab('plan');
  }

  function addProfileFromInput(){
    const input = document.getElementById('newProfileName');
    const name = input.value.trim();
    if (!name) return;
    const id = createProfile(name);
    setActiveProfileId(id);
    enterApp();
  }

  function boot(){
    const profiles = loadProfiles();
    const activeId = getActiveProfileId();
    if (activeId && profiles.some(p => p.id === activeId)){
      enterApp();
    } else if (profiles.length === 1){
      setActiveProfileId(profiles[0].id);
      enterApp();
    } else {
      showProfileScreen();
    }
  }

  /* ---------------- rendering ---------------- */

  function renderBanner(){
    const el = document.getElementById('startBanner');
    const real = todayISO();
    if (real < PROGRAM_START){
      const days = Math.round((fromISO(PROGRAM_START) - fromISO(real)) / 86400000);
      el.innerHTML = `<div class="banner">Plan starts <b>${fmtLong(PROGRAM_START)}</b> — <b>${days} day${days===1?'':'s'}</b> to go. You're previewing week ${weekOf(viewDate).weekNum}.</div>`;
    } else if (real > PROGRAM_END){
      el.innerHTML = `<div class="banner">Season complete — all ${RACES.length} races done. This is the final logged day.</div>`;
    } else {
      el.innerHTML = '';
    }
  }

  const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 86400000);
  const RACE_SHORT = r => r.kind === 'half' ? 'Half' : r.kind === 'metrix' ? 'METRIX' : (r.city || r.label);

  // Days to the next race, on a line that shows the whole season.
  function renderRaceStrip(){
    const el = document.getElementById('raceStrip');
    const real = todayISO();
    const next = RACES.find(r => real <= r.date);
    const end = RACES[RACES.length - 1].date;
    const span = Math.max(1, daysBetween(PROGRAM_START, end));
    const x = d => Math.max(0, Math.min(100, daysBetween(PROGRAM_START, d) / span * 100));
    // names go below the line, or above it if that's taken; the next race and A races first
    const WIDE = 2.1;                               // roughly one letter, as % of the line
    const taken = [[], []], place = {};
    RACES.filter(r => r.date >= real).map(r => ({ r, rank: next && r.date === next.date ? 0 : r.priority === 'A' ? 1 : 2 }))
      .sort((a, b) => a.rank - b.rank || (a.r.date < b.r.date ? -1 : 1))
      .forEach(({ r, rank }) => {
        const text = RACE_SHORT(r);
        const at = x(r.date), w = text.length * WIDE, end = at + w / 2 > 102;
        const from = end ? at - w * .85 : at - w / 2, to = from + w;
        const row = [0, 1].find(n => taken[n].every(([a, b]) => to < a - 1 || from > b + 1));
        if (row === undefined) return;
        taken[row].push([from, to]);
        place[r.date] = `<span class="tr-label ${row ? 'is-up' : ''} ${end ? 'is-end' : ''}" style="left:${at.toFixed(1)}%">${escapeHtml(text)}</span>`;
      });
    const points = RACES.map(r => {
      const past = r.date < real, isNext = next && r.date === next.date, at = x(r.date);
      return `<span class="tr-dot ${past ? 'is-done' : ''} ${isNext ? 'is-next' : ''} ${r.priority === 'A' ? 'is-a' : ''}" style="left:${at.toFixed(1)}%"></span>${place[r.date] || ''}`;
    }).join('');
    const d = next ? daysBetween(real, next.date) : 0;
    const name = next ? (next.short || 'HYROX ' + next.city) : '';
    el.innerHTML = `
      <span class="rs-top">${next
        ? `<b class="rs-num">${d === 0 ? 'Today' : d}</b><span class="rs-text"><b>${d === 0 ? escapeHtml(name) : `day${d === 1 ? '' : 's'} to ${escapeHtml(name)}`}</b>${next.goal ? `<span>Goal ${escapeHtml(next.goal)}</span>` : ''}</span>`
        : `<span class="rs-text"><b>Season complete</b></span>`}</span>
      <span class="rs-track" aria-hidden="true"><span class="rs-fill" style="width:${x(real).toFixed(1)}%"></span>${points}</span>`;
    el.setAttribute('aria-label', next ? `${d} days to ${name}. Open targets.` : 'Season complete. Open targets.');
  }

  function renderWeekHead(){
    const week = weekOf(viewDate);
    const phase = PROGRAM.phases.find(p => p.weeks.includes(week.weekNum));
    const trainDays = week.days.filter(d => getContentFor(d.date).sessionType !== 'rest' && !isHoliday(d.date));
    const done = trainDays.filter(d => isDayComplete(d.date)).length;
    document.getElementById('phaseName').textContent = phase.name.replace(/ \(.*\)$/, '');
    document.getElementById('phaseWeek').textContent = `${isThisWeek(week) ? 'This week' : 'Week of ' + shortDay(week.days[0].date)} · week ${week.weekNum} of ${PROGRAM.weeks.length} · ${done} of ${trainDays.length} done`;
    document.getElementById('prevWeekBtn').disabled = week.days[0].date <= PROGRAM_START;
    document.getElementById('nextWeekBtn').disabled = week.days[6].date >= PROGRAM_END;
  }

  function isThisWeek(week){ const t = todayISO(); return week.days[0].date <= t && week.days[6].date >= t; }

  function ringSVG(label, pct, type, holiday){
    const c = 2 * Math.PI * 16;
    return `<svg class="wd-svg" viewBox="0 0 38 38" aria-hidden="true">
      <circle class="r-base ${pct >= 100 ? 'is-full' : ''} ${holiday ? 'is-off' : ''}" cx="19" cy="19" r="16"/>
      ${pct > 0 && pct < 100 ? `<circle class="r-part" cx="19" cy="19" r="16" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 19 19)"/>` : ''}
      <text x="19" y="23.5" text-anchor="middle" class="${pct >= 100 && !holiday ? 'is-on' : ''}">${label}</text></svg>`;
  }
  // The little figure under each date says what kind of day it is.
  function dayIcon(c){
    if (c.sessionType === 'rest') return '';
    if (c.sessionType === 'run') return PICTOGRAMS.run;
    if (c.sessionType === 'race') return '<svg viewBox="0 0 24 24" class="flag"><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></svg>';
    return c.blocks.some(b => b.pattern === 'sledpush' || b.pattern === 'sledpull') ? PICTOGRAMS.sledpush : PICTOGRAMS.squat;
  }
  function renderWeekRail(){
    const week = weekOf(viewDate);
    const rail = document.getElementById('weekRail');
    rail.innerHTML = '';
    const real = todayISO();
    week.days.forEach(slot => {
      const realDate = slot.date;                 // calendar date never moves
      const content = getContentFor(realDate);     // may be swapped-in content
      const onHoliday = isHoliday(realDate);
      const pct = onHoliday ? 0 : dayCompletionPct(realDate);
      const done = pct === 100;
      const btn = document.createElement('button');
      btn.className = `week-dot type-${content.sessionType} ${done?'done':''} ${pct>0&&!done?'partial':''} ${onHoliday?'holiday':''} ${realDate===real?'is-today':''} ${realDate===viewDate?'is-viewing':''}`;
      btn.setAttribute('data-date', realDate);
      btn.innerHTML = `<span class="wd-letter">${slot.dayName.slice(0,3)}</span>${ringSVG(fromISO(realDate).getDate(), pct, content.sessionType, onHoliday)}<span class="wd-icon">${onHoliday ? '<span class="wd-hol">⛱</span>' : dayIcon(content)}</span>`;
      if (realDate === viewDate) btn.setAttribute('aria-current', 'date');
      btn.setAttribute('aria-label', `${slot.dayName} ${fmtShort(realDate)}: ${content.title}${realDate===real?' - today':''}${onHoliday?' - holiday mode':(done?' - complete':'')}`);
      btn.addEventListener('click', () => goTo(realDate));
      rail.appendChild(btn);
    });
  }

  // Instructions are stored one per line. Lines that start "Label: ..." get
  // the label picked out so a session reads like a recipe.
  function detailRows(text){
    const t = T(text);
    if (!t) return [];
    // One instruction per line. Plan text written as sentences is split at
    // sentence ends and semicolons, so "Round 1: ... Round 2: ..." reads as steps.
    let rows = t.split('\n').filter(Boolean);
    if (rows.length === 1) rows = splitSentences(rows[0]);
    return rows;
  }
  function rowHTML(r){
    const m = /^([A-Z][A-Za-z0-9 -]{1,14}): (.*)$/.exec(r);
    return m ? `<b>${escapeHtml(m[1])}:</b> ${escapeHtml(m[2])}` : escapeHtml(r);
  }
  function detailHTML(text, cls){
    const rows = detailRows(text);
    if (!rows.length) return '';
    if (rows.length === 1 && !/^[A-Z][A-Za-z -]{1,14}: /.test(rows[0])) return `<div class="${cls || 'station-detail'}">${escapeHtml(rows[0])}</div>`;
    return `<ul class="${cls || 'station-detail'} steps">${rows.map(r => `<li>${rowHTML(r)}</li>`).join('')}</ul>`;
  }
  // The numbered cues on the open exercise: the first three, the rest one tap away.
  function cuesHTML(b){
    const rows = detailRows(b.detail);
    if (!rows.length) return '';
    return `<ol class="cues">${rows.map((r, i) => `<li class="${i > 2 ? 'is-more' : ''}"><i>${i + 1}</i><span>${rowHTML(r)}</span></li>`).join('')}</ol>
      ${rows.length > 3 ? `<button type="button" class="cue-more" data-more>All instructions (${rows.length})</button>` : ''}`;
  }

  function splitSentences(t){
    const safe = t.replace(/\b(e\.g|i\.e|vs|approx|incl|min|max)\.\s/gi, m => m.replace('. ', '.\u0000'));
    return safe.split(/(?<=[.;!?])\s+(?=[A-Z0-9~(])/).map(x => x.replace(/\u0000/g, ' ').replace(/;$/, '').trim()).filter(Boolean);
  }

  // Time fields: anything typed "time", shown as separate boxes.
  function isDuration(f){ return f.type === 'duration' || f.key === 'time'; }
  // Older entries were typed by hand ("1:55", "1.55", "155"). Read what we
  // can; anything unreadable is kept exactly as it was and shown alongside.
  function parseLooseTime(v){
    if (v === undefined || v === null || v === '') return null;
    let secs = TimeBox.parse(v);
    if (secs) return secs;
    const t = String(v).trim().toLowerCase().replace(/\s+/g, '');
    let m = /^(\d+)[.,m'](\d{1,2})s?"?$/.exec(t);                  // 1.55  1m55  1'55
    if (m) return (+m[1]) * 60 + (+m[2]);
    m = /^(\d+)s(ec)?$/.exec(t);                                       // 95s
    if (m) return +m[1];
    m = /^(\d{3,4})$/.exec(t);                                          // 155 -> 1:55
    if (m) return Math.floor(+m[1] / 100) * 60 + (+m[1] % 100);
    return null;
  }

  /* ---------------- the numbers on a block ---------------- */
  const STEP = { weight: 2.5, clean: 1, bigset: 1, rounds: 1, reps: 5 };
  const hasField = (b, k) => !!(b.log && b.log.fields && b.log.fields.some(f => f.key === k));
  const isRunLog = b => hasField(b, 'distance') && hasField(b, 'mins');
  function lanesOf(b){ const m = /(\d+)\s*x\s*12\.5\s*m/i.exec(b.prescription || ''); return m ? +m[1] : 0; }
  function planLoad(b){ const m = /\bat (\d+(?:\.\d+)?)\s*kg/i.exec(b.prescription || ''); return m ? m[1] : ''; }
  function restSecs(content, b){
    if (content.sessionType !== 'gym' || b.name === 'Warm-Up' || /cool-down/i.test(b.name)) return 0;
    const t = `${b.prescription || ''} ${b.detail || ''}`;
    let m = /(\d+)\s*s(?:ec)?\s+rest/i.exec(t) || /rest:?\s+(\d+)\s*s\b/i.exec(t);
    if (m) return +m[1];
    m = /(\d+)\s*min(?:ute)?s?\s+rest/i.exec(t) || /rest:?\s+(\d+)\s*min/i.exec(t);
    if (m) return +m[1] * 60;
    if (/\bbefore each\b/i.test(t)) return 0;                 // runs that lead straight into another exercise
    return /\d\s*x\s*\d/i.test(b.prescription || '') ? 90 : 0;
  }
  // How many sets the rest timer counts for an exercise, read from the plan's own wording.
  // Two exercises done as alternating sets share one count.
  function pairOf(content, idx){
    const other = b => { const m = /Alternate sets with the ([^.]+)\./i.exec((b && b.detail) || ''); return m ? m[1].toLowerCase() : ''; };
    const name = other(content.blocks[idx]);
    return name ? content.blocks.findIndex(b => b.name.toLowerCase() === name && other(b) === content.blocks[idx].name.toLowerCase()) : -1;
  }
  function restPlan(content, dateStr, idx){
    const b = content.blocks[idx], secs = restSecs(content, b), rx = b.prescription || '';
    if (!secs) return null;
    const pair = pairOf(content, idx);
    let per = 0, rounds = 1, m;
    if ((m = /^(\d+) rounds? of (\d+)\s*x/i.exec(rx))){ rounds = +m[1]; per = +m[2]; }
    else if ((m = /^(\d+)\s*(?:x\s|rounds?\b)/i.exec(rx))) per = +m[1];
    else if (/^\d+\s*m(\s*\+\s*\d+\s*m)+/i.test(rx)) per = rx.split(',')[0].split('+').length;
    const total = per * rounds, long = /(\d+)\s*min between rounds/i.exec(b.detail || '');
    return { id: `${dateStr}|${content.title}|${pair < 0 ? idx : Math.min(idx, pair)}`, secs, per, total: total > 1 && total <= 12 ? total : 0, between: rounds > 1 && long ? +long[1] * 60 : 0, paired: pair >= 0,
      word: pair >= 0 ? 'Pair' : /x\s*12\.5\s*m/i.test(rx) ? 'Lane' : /^\d+\s*(rounds?\b|x\s*\()/i.test(rx) ? 'Round' : 'Set' };
  }
  function fieldLabel(b, f){
    // interval sessions log one rep and the whole run: say which is which
    if (hasField(b, 'time') && hasField(b, 'distance')) return { time: 'Average rep', distance: 'Whole run km', mins: 'Whole run time', hr: 'Whole run avg HR', z2: 'Zone 2 min' }[f.key] || f.label;
    return { distance: 'km', mins: 'Time', hr: 'Avg HR', z2: 'Zone 2 min', clean: 'clean lanes', weight: 'kg' }[f.key] || f.label;
  }
  const minsText = v => { const n = toNumber(v); return n > 0 ? TimeBox.format(Math.round(n * 60)) : ''; };
  function paceText(km, mins){
    const k = toNumber(km), m = toNumber(mins);
    return k > 0 && m > 0 ? TimeBox.format(Math.round(m * 60 / k)) : '';
  }
  function zoneOf(hr){
    const z = PROGRAM.athlete.zones;
    if (!(hr > 0)) return '';
    if (hr < z[0].lo) return 'below Z1';
    const hit = z.find(x => hr < x.hi);
    return hit ? hit.z : 'Z5';
  }
  function runVerdict(b, hr){
    if (!(hr > 0)) return '';
    const easy = /^(Easy|Long) Aerobic Run$|Easy Jog/.test(b.name) && !b.hardKm;
    if (!easy) return `Average in ${zoneOf(hr)}.`;
    if (hr <= 150) return 'Easy effort. Spot on.';
    return `Above 150, so ${zoneOf(hr)}. Slow the next easy one.`;
  }
  function runResultHTML(b, vals, prev){
    const pace = paceText(vals.distance, vals.mins), verdict = runVerdict(b, toNumber(vals.hr));
    const last = prev && paceText(prev.distance, prev.mins);
    if (!pace && !verdict) return last ? `<span>Last time<br><small>${escapeHtml(prev.distance)} km in ${minsText(prev.mins)}${prev.hr ? `, ${escapeHtml(prev.hr)} bpm` : ''}</small></span><b>${last}<small>/km</small></b>` : '';
    return `<span>${escapeHtml(verdict || 'Your pace')}${last ? `<br><small>Last: ${last}/km${prev.hr ? ` at ${escapeHtml(prev.hr)} bpm` : ''}</small>` : ''}</span>${pace ? `<b>${pace}<small>/km</small></b>` : ''}`;
  }

  function formatEntryValue(field, entry){
    const v = entry ? entry[field.key] : null;
    if (!v) return null;
    if (field.key === 'mins') return minsText(v) || v;
    if (isDuration(field)){ const secs = parseLooseTime(v); return secs ? TimeBox.format(secs) : v; }
    return `${v}${field.unit || ''}`;
  }
  // One line for a finished or waiting exercise: what you logged, briefly.
  function summaryHTML(b, entry, prev){
    if (!entry) return '';
    const out = [];
    if (entry.weight){
      const d = prev && prev.weight ? Math.round((toNumber(entry.weight) - toNumber(prev.weight)) * 100) / 100 : 0;
      out.push(`${escapeHtml(entry.weight)} kg${d ? ` <em>${d > 0 ? '+' : ''}${d}</em>` : ''}`);
    }
    if (entry.distance) out.push(`${escapeHtml(entry.distance)} km`);
    if (entry.distance && entry.mins) out.push(`${paceText(entry.distance, entry.mins)}/km`);
    else if (entry.mins) out.push(minsText(entry.mins));
    if (entry.time && !entry.distance){ const s = parseLooseTime(entry.time); out.push(s ? TimeBox.format(s) : escapeHtml(entry.time)); }
    if (entry.clean !== undefined && entry.clean !== '') out.push(`${escapeHtml(entry.clean)}${lanesOf(b) ? '/' + lanesOf(b) : ''} clean`);
    ['bigset', 'rounds', 'reps', 'dist', 'power', 'burpees'].forEach(k => {
      if (entry[k]){ const f = b.log.fields.find(x => x.key === k); if (f) out.push(`${escapeHtml(entry[k])} ${escapeHtml({ bigset: 'best set', rounds: 'rounds', reps: 'reps', dist: 'm', power: 'W', burpees: 'burpees' }[k])}`); }
    });
    return out.slice(0, 2).join('<br>');
  }

  function logInputHTML(block, dateStr, n){
    n = n || 0;
    if (!block.log || !block.log.fields || !block.log.fields.length) return '';
    const fields = block.log.fields;
    const prev = getLastEntry(block, dateStr, n);
    const saved = getEntryOn(block.name, dateStr, n);
    const current = saved || {};
    const race = /^(HYROX Race|METRIX)/.test(block.name);
    const run = isRunLog(block);
    const aria = f => escapeHtml(block.name + (n ? ' ' + n : '') + ' ' + f.label);

    const prevParts = fields.map(f => formatEntryValue(f, prev)).filter(Boolean);
    const prevText = prevParts.length
      ? `Last: <b>${escapeHtml(prevParts.join(' / '))}</b> (${fmtShort(prev.date)})`
      : 'No previous log yet';

    // A weight is filled in for you (dimmed) from the plan or last time. It's
    // only recorded when you tap Save, or change it.
    const prefill = !current.weight && hasField(block, 'weight') && !race ? (planLoad(block) || (!isLight(block) && prev && prev.weight) || '') : '';
    const attr = (f, value, extra) => `class="log-input ${extra || ''}" data-logfield="${f.key}" type="text" inputmode="${f.inputmode || 'text'}" value="${escapeHtml(value)}" aria-label="${aria(f)}" autocomplete="off"`;

    const steppers = race ? [] : fields.filter(f => STEP[f.key]);
    const stepHTML = steppers.map(f => {
      const max = f.key === 'clean' ? lanesOf(block) : 0;
      const pre = f.key === 'weight' ? prefill : '';
      const val = current[f.key] !== undefined && current[f.key] !== '' ? current[f.key] : pre;
      return `<div class="stepper" data-step="${f.key}" data-max="${max}">
        <button type="button" data-inc="-1" aria-label="Less ${aria(f)}">−</button>
        <label><span class="st-val"><input ${attr(f, val, pre ? 'is-prefill' : '')} ${pre ? 'data-prefill="1"' : ''} placeholder="${f.key === 'clean' ? '–' : escapeHtml((prev && prev[f.key]) || '–')}">${max ? `<span class="st-of">of ${max}</span>` : ''}</span>
          <span class="st-lab">${escapeHtml(fieldLabel(block, f))}${pre ? ' · not saved yet' : ''}</span>
          ${max && max <= 12 ? `<span class="st-dots" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < toNumber(val) ? 'is-on' : ''}"></i>`).join('')}</span>` : ''}</label>
        <button type="button" data-inc="1" aria-label="More ${aria(f)}">+</button>
      </div>`;
    }).join('');

    const tileFields = fields.filter(f => !isDuration(f) && f.key !== 'mins' && !steppers.includes(f));
    const tiles = tileFields.map(f => `
      <label class="log-field">
        <input ${attr(f, current[f.key] || '')} placeholder="${escapeHtml(f.key === 'distance' && block.km ? String(block.km) : (run ? '–' : (prev && prev[f.key]) || f.placeholder) || '')}">
        <span class="log-field-label">${escapeHtml(fieldLabel(block, f))}</span>
      </label>`).join('');

    const hasDistance = fields.some(f => f.key === 'distance');
    const timeFields = fields.filter(f => isDuration(f) || f.key === 'mins');
    const durations = timeFields.map(f => {
      const raw = current[f.key] || '';
      const isMins = f.key === 'mins';
      const secs = isMins ? (toNumber(raw) > 0 ? Math.round(toNumber(raw) * 60) : null) : parseLooseTime(raw);
      const keepRaw = raw && !secs;
      const label = fieldLabel(block, f);
      return `
      <div class="log-duration"><span class="log-dur-label">${escapeHtml(label)}</span>${TimeBox.html(f.key, secs, { parts: isMins ? 'hms' : (f.parts || (hasDistance && !hasField(block, 'mins') ? 'hms' : 'ms')), label: block.name + ' ' + f.label })
        .replace('class="tbox', (keepRaw ? `data-raw="${escapeHtml(raw)}" ` : '') + (secs ? `data-start="${secs}" ` : '') + 'class="tbox')}
        ${keepRaw ? `<span class="log-raw">Saved as "${escapeHtml(raw)}"</span>` : ''}</div>`;
    }).join('');

    const surface = run && !race ? (current.surface || (block.road ? 'road' : 'treadmill')) : '';
    const surfaceHTML = surface ? `<div class="seg" role="group" aria-label="Where you ran">${[['road', 'Road'], ['treadmill', 'Treadmill']].map(([k, l]) => `<button type="button" data-surface="${k}" aria-pressed="${surface === k}" class="${surface === k ? 'is-on' : ''} ${current.surface ? '' : 'is-prefill'}">${l}</button>`).join('')}</div>` : '';
    const result = run && !race ? runResultHTML(block, current, prev) : '';
    const histCount = new Set(getExerciseHistory(block.name).map(e => e.date)).size;

    return `<div class="log-row ${run ? 'is-run' : ''}" data-logname="${escapeHtml(block.name)}" data-logn="${n}">
      ${run || race ? '' : `<span class="log-prev">${prevText}</span>`}
      ${stepHTML}
      ${surfaceHTML}
      ${tiles ? `<span class="log-inputs">${tiles}</span>` : ''}
      ${durations}
      ${run && !race ? `<div class="run-result" ${result ? '' : 'hidden'}>${result}</div>` : ''}
      <span class="log-foot"><span class="log-saved" aria-live="polite"></span>${race ? `<button class="log-clear" type="button" ${saved ? '' : 'hidden'}>Clear</button>` : ''}${histCount >= 2 && (race || n < 0) ? `<button class="log-progress" type="button" data-progress="${escapeHtml(block.name)}">Progress ›</button>` : ''}</span>
    </div>`;
  }

  /* ---------------- the session, exercise by exercise ---------------- */
  let openIdx;                                   // undefined = first one not done; null = none
  function nextOpen(content, dateStr, after){
    const list = checkableIndices(content).filter(i => !isChecked(dateStr, i));
    const later = list.find(i => i > after);
    return later !== undefined ? later : (list[0] !== undefined ? list[0] : null);
  }
  function currentOpen(content, dateStr){
    if (ownSession(dateStr)) return null;
    if (openIdx === null) return null;
    if (openIdx !== undefined && content.blocks[openIdx] && !isNote(content.blocks[openIdx])) return openIdx;
    if (dateStr < clampISO(todayISO())) return null;
    return nextOpen(content, dateStr, -1);
  }
  const videoURL = q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const isKeyBlock = b => /^Sled Pull/.test(b.name);
  const rxText = b => T(b.prescription);

  function nodeHTML(b, idx, checked){
    return `<button class="station-node" aria-label="Mark ${escapeHtml(b.name)} done" aria-pressed="${checked}" data-toggle="${idx}">${PICTOGRAMS[b.pattern] || PICTOGRAMS.core}<span class="p-check">✓</span></button>`;
  }
  function stationHTML(content, dateStr, idx, open){
    const b = content.blocks[idx];
    const checked = isChecked(dateStr, idx);
    const n = occurrence(content, idx);

    if (isNote(b)){
      return `
      <div class="station note">
        <div class="station-line"></div>
        <div class="station-node">${PICTOGRAMS['rest']}</div>
        <div class="station-body">
          <div class="station-name">${b.name}</div>
          ${detailHTML(b.detail)}
        </div>
      </div>`;
    }
    const entry = b.log ? getEntryOn(b.name, dateStr, n) : null;
    const prev = b.log ? getLastEntry(b, dateStr, n) : null;
    const name = `${escapeHtml(b.name)}${n ? ` <span class="station-n">${n}</span>` : ''}`;

    if (idx !== open){
      return `
      <div class="station ${checked?'checked':''}" data-idx="${idx}">
        <div class="station-line"></div>
        ${nodeHTML(b, idx, checked)}
        <button type="button" class="station-row" data-open="${idx}" aria-expanded="false">
          <span class="sr-main"><span class="station-name">${name}</span><span class="sr-sub">${escapeHtml(rxText(b) || '')}</span></span>
          <span class="sr-val">${summaryHTML(b, entry, prev)}</span>
        </button>
      </div>`;
    }

    const routine = MobilityUI.routineForBlock(b.name);
    const hasLog = !!(b.log && b.log.fields && b.log.fields.length);
    const load = planLoad(b);
    const boxes = hasLog && !isRunLog(b) ? `<div class="lasts ${load ? '' : 'is-one'}"><div>${prev ? `Last, ${shortDay(prev.date)}` : 'Last time'}<b>${prev ? `${escapeHtml(b.log.fields.map(f => formatEntryValue(f, prev)).filter(Boolean).join(' / '))}` : 'Nothing yet'}</b></div>${load ? `<div class="is-target">Today's plan<b>${escapeHtml(load)} kg</b></div>` : ''}</div>` : '';
    return `
      <div class="station is-open ${checked?'checked':''}" data-idx="${idx}">
        <div class="station-line"></div>
        ${nodeHTML(b, idx, checked)}
        <div class="station-body ex-card">
          <div class="ex-head"><button type="button" class="ex-title" data-open="${idx}" aria-expanded="true"><span class="station-name">${name}</span></button>${isKeyBlock(b) ? '<span class="ex-key">Key focus</span>' : ''}</div>
          ${b.prescription ? `<div class="station-prescription">${rxText(b)}</div>` : ''}
          <div class="rest-slot" id="restSlot"></div>
          ${cuesHTML(b)}
          ${b.cue ? `<div class="station-cue">${escapeHtml(T(b.cue))}</div>` : ''}
          ${boxes}
          ${logInputHTML(b, dateStr, n)}
          <button type="button" class="go-btn ${goLater(content, dateStr, idx) ? 'is-later' : ''}" data-save="${idx}">${goText(content, dateStr, idx)}</button>
          <div class="ex-links">
            ${hasLog && new Set(getExerciseHistory(b.name).map(e => e.date)).size >= 2 ? `<button type="button" class="ex-link log-progress" data-progress="${escapeHtml(b.name)}">Progress ›</button>` : ''}
            ${routine ? `<button type="button" class="ex-link" data-routine="${routine}">Show the moves</button>` : ''}
            ${b.videoQuery ? `<a class="ex-link" target="_blank" rel="noopener" href="${videoURL(b.videoQuery)}">Demo ↗</a>` : ''}
            ${hasLog ? `<button type="button" class="ex-link log-clear" ${entry ? '' : 'hidden'}>Clear</button>` : ''}
          </div>
        </div>
      </div>`;
  }

  // The big button finishes the whole exercise, so it says so whenever there are sets to count.
  const restsNow = (content, dateStr, idx) => {
    const p = dateStr === clampISO(todayISO()) && !isChecked(dateStr, idx) ? restPlan(content, dateStr, idx) : null;
    return p && !SimUI.setsDone(p) ? p : null;             // the last set's rest is already running
  };
  function goText(content, dateStr, idx){
    const hasLog = !!(content.blocks[idx].log && content.blocks[idx].log.fields && content.blocks[idx].log.fields.length);
    if (isChecked(dateStr, idx)) return 'Save and close';
    const next = nextOpen(content, dateStr, idx);
    if (next === null || next === idx) return hasLog ? 'Save and finish' : 'Done';
    const p = restsNow(content, dateStr, idx);
    if (p) return p.total ? 'Finish exercise and rest' : hasLog ? 'Save and start rest' : 'Done, start rest';
    return hasLog ? 'Save and next' : 'Done, next';
  }
  const goLater = (content, dateStr, idx) => { const p = restsNow(content, dateStr, idx); return !!p && p.total > 0; };
  function dressGo(btn, content, dateStr, idx){
    btn.textContent = goText(content, dateStr, idx);
    btn.classList.toggle('is-later', goLater(content, dateStr, idx));
  }

  function restBlockHTML(content, dateStr){
    const idx = 0;
    const b = content.blocks[0];
    const checked = isChecked(dateStr, idx);
    return `
      <div class="rest-block ${checked?'checked':''}">
        <button class="station-node" aria-label="Mark rest day taken" data-toggle="${idx}">
          ${PICTOGRAMS['rest']}
          <span class="p-check">✓</span>
        </button>
        <div class="station-body">
          <div class="station-name">${b.name}</div>
          ${detailHTML(b.detail)}
          <button class="routine-link" data-routine="offday">Off-day mobility · 20 min ›</button>
        </div>
      </div>`;
  }

  /* ---------------- race penalties ---------------- */
  const PEN_AT = ['Sled pull', 'Sled push', 'SkiErg', 'Burpee broad jump', 'Row', 'Farmers carry', 'Sandbag lunges', 'Wall balls', 'Running'];
  function penaltyHTML(b, dateStr){
    const e = getEntryOn(b.name, dateStr, 0) || {};
    const state = e.pen || '';
    return `<div class="pen" data-pen="${escapeHtml(b.name)}">
      <h3>Penalties</h3>
      <div class="seg" role="group" aria-label="Penalties">${[['none', 'None'], ['yes', 'I got one']].map(([k, l]) => `<button type="button" data-penstate="${k}" aria-pressed="${state === k}" class="${state === k ? 'is-on' : ''}">${l}</button>`).join('')}</div>
      ${state === 'yes' ? `<label class="pen-field">Where<select data-penat>${PEN_AT.map(x => `<option ${x === (e.penAt || 'Sled pull') ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <div class="log-duration"><span class="log-dur-label">Time added</span>${TimeBox.html('penTime', TimeBox.parse(e.penTime), { parts: 'ms', label: 'Penalty time' })}</div>` : ''}
      <p class="pen-note">${state ? 'Saved' : 'Not recorded yet. Tap one after the race.'}</p>
    </div>`;
  }
  function wirePenalty(root, day){
    const box = root.querySelector('.pen');
    if (!box) return;
    const name = box.getAttribute('data-pen');
    const put = change => {
      const old = getEntryOn(name, day, 0) || {};
      const entry = Object.assign({}, old, change);
      delete entry.date;
      Object.keys(entry).forEach(k => { if (entry[k] === '' || entry[k] === undefined) delete entry[k]; });
      return putExerciseEntry(name, day, 0, Object.keys(entry).length ? entry : null);
    };
    box.querySelectorAll('[data-penstate]').forEach(btn => btn.addEventListener('click', () => {
      flushPending();
      const k = btn.getAttribute('data-penstate'), was = (getEntryOn(name, day, 0) || {}).pen;
      put(k === 'yes' ? { pen: was === k ? '' : k, penAt: was === k ? '' : 'Sled pull', penTime: was === k ? '' : (getEntryOn(name, day, 0) || {}).penTime } : { pen: was === k ? '' : k, penAt: '', penTime: '' });
      renderAll();
    }));
    const at = box.querySelector('[data-penat]');
    if (at) at.addEventListener('change', () => put({ penAt: at.value }));
    const time = box.querySelector('[data-tbox="penTime"]');
    if (time){
      const save = () => { pending.delete(save); if (TimeBox.valid(time)){ const s = TimeBox.read(time); put({ penTime: s ? TimeBox.format(s) : '' }); } };
      TimeBox.wire(time.parentNode, save, () => pending.add(save));
    }
  }

  function raceBlockHTML(content, dateStr){
    const idx = 0;
    const b = content.blocks[0];
    const checked = isChecked(dateStr, idx);
    const times = loadRaceTimes();
    const savedTime = times[dateStr] || '';
    return `
      <div class="race-block">
        ${detailHTML(b.detail, 'race-lead')}
        ${b.noFinishTime ? '' : `<div class="time-input-row">
          <span class="tir-label">Finish time</span>
          ${TimeBox.html('raceTime', TimeBox.parse(savedTime), { label: 'Finish time' })}
          <span class="log-saved" id="raceSaved" aria-live="polite"></span>
        </div>`}
        <div class="race-cue">${escapeHtml(T(b.cue))}</div>
        ${b.log ? `<div class="race-splits"><h3>${b.noFinishTime ? 'Your scores' : 'Your splits'}</h3>${logInputHTML(b, dateStr)}</div>` : ''}
        ${raceKind(dateStr) === 'hyrox' && b.log ? penaltyHTML(b, dateStr) : ''}
        <button class="race-complete-btn ${checked?'done':''}" id="raceCompleteBtn" data-toggle="${idx}">
          ${checked ? '✓ Race Logged' : 'Mark Race Complete'}
        </button>
      </div>`;
  }

  /* ---------------- rearrange-the-week sheet ---------------- */
  // Drag a session onto another day to swap them, or tap one then tap another.
  let rrSelected = null;
  function rearrangeHTML(week){
    const real = todayISO();
    const order = getWeekOrder(week.days[0].date);
    const moved = order.some((v, i) => v !== i);
    return `
      <p class="rr-help">Drag a session onto another day to swap them - or tap one session, then tap the day you want it on.</p>
      <ol class="rr-list" id="rrList">${week.days.map((slot, i) => {
        const c = getContentFor(slot.date);
        const tag = { gym:'Gym', run:'Run', rest:'Rest', race:'Race' }[c.sessionType];
        const flags = [slot.date === real ? '<span class="rr-flag is-today">Today</span>' : '', slot.date === viewDate ? '<span class="rr-flag">Viewing</span>' : ''].join('');
        return `<li class="rr-row ${rrSelected === slot.date ? 'is-source' : ''} ${rrSelected && rrSelected !== slot.date ? 'is-droppable' : ''}" data-date="${slot.date}">
          <div class="rr-day"><b>${slot.dayName.slice(0,3)}</b><span>${fromISO(slot.date).getDate()} ${fromISO(slot.date).toLocaleDateString('en-GB', { month: 'short' })}</span>${flags}</div>
          <button class="rr-tile type-${c.sessionType} ${rrSelected === slot.date ? 'is-selected' : ''}" data-date="${slot.date}" aria-pressed="${rrSelected === slot.date}">
            <span class="rr-grip" aria-hidden="true">⠿</span>
            <span class="rr-tag">${tag}</span>
            <span class="rr-title">${escapeHtml(c.title)}</span>
            ${isDayComplete(slot.date) ? '<span class="rr-done" aria-label="done">✓</span>' : ''}
            ${isSwapped(slot.date) ? '<span class="rr-moved" title="Moved from its original day">⇄</span>' : ''}
          </button>
        </li>`;
      }).join('')}</ol>
      <p class="rr-status" id="rrStatus" role="status">${rrSelected ? `Now tap the day to swap <b>${escapeHtml(getContentFor(rrSelected).title)}</b> with.` : ''}</p>
      <div class="rr-actions">
        <button class="ghost-btn" id="rrReset" ${moved ? '' : 'disabled'}>Reset week</button>
        <button class="hub-btn" id="rrDone">Done</button>
      </div>`;
  }
  function openRearrange(opener){
    rrSelected = null;
    const week = weekOf(viewDate);
    openSheet('Move sessions around', `Week ${week.weekNum} · ${shortDay(week.days[0].date)} to ${shortDay(week.days[6].date)}. Ticks and logs move with their session.`, rearrangeHTML(week), opener);
    wireRearrange(week);
  }
  function refreshRearrange(week, flash){
    document.getElementById('sheetBody').innerHTML = rearrangeHTML(week);
    wireRearrange(week);
    (flash || []).forEach(d => { const row = document.querySelector(`.rr-row[data-date="${d}"]`); if (row) row.classList.add('just-swapped'); });
    renderAll();
  }
  function doSwap(week, a, b){
    if (!a || !b || a === b) return;
    performSwap(a, b);
    rrSelected = null;
    refreshRearrange(week, [a, b]);
  }
  function wireRearrange(week){
    const body = document.getElementById('sheetBody');
    body.querySelector('#rrDone').addEventListener('click', closeSheet);
    body.querySelector('#rrReset').addEventListener('click', () => { resetWeekOrder(week.days[0].date); rrSelected = null; refreshRearrange(week); });
    body.querySelectorAll('.rr-row').forEach(row => row.addEventListener('click', e => {
      // tapping anywhere on a row (not the tile) when a session is picked = drop it here
      if (rrSelected && !e.target.closest('.rr-tile')) doSwap(week, rrSelected, row.getAttribute('data-date'));
    }));
    body.querySelectorAll('.rr-tile').forEach(tile => {
      let start = null, dragging = false, target = null;
      const rows = () => [...body.querySelectorAll('.rr-row')];
      tile.addEventListener('pointerdown', e => {
        if (e.button !== undefined && e.button !== 0) return;
        start = { x: e.clientX, y: e.clientY }; dragging = false; target = null;
        try { tile.setPointerCapture(e.pointerId); } catch(err){}
      });
      tile.addEventListener('pointermove', e => {
        if (!start) return;
        const dy = e.clientY - start.y;
        if (!dragging && Math.abs(dy) > 8){ dragging = true; tile.classList.add('is-dragging'); body.classList.add('rr-dragging'); }
        if (!dragging) return;
        e.preventDefault();
        tile.style.transform = `translateY(${dy}px)`;
        target = null;
        rows().forEach(r => {
          const rc = r.getBoundingClientRect();
          const over = e.clientY >= rc.top && e.clientY <= rc.bottom && r.getAttribute('data-date') !== tile.getAttribute('data-date');
          r.classList.toggle('is-target', over);
          if (over) target = r.getAttribute('data-date');
        });
      });
      const end = () => {
        if (!start) return;
        const wasDrag = dragging;
        start = null; dragging = false;
        tile.style.transform = '';
        tile.classList.remove('is-dragging'); body.classList.remove('rr-dragging');
        rows().forEach(r => r.classList.remove('is-target'));
        const me = tile.getAttribute('data-date');
        if (wasDrag){ if (target) doSwap(week, me, target); return; }
        // a tap: pick this session, or drop the picked one here
        if (rrSelected && rrSelected !== me) doSwap(week, rrSelected, me);
        else { rrSelected = rrSelected === me ? null : me; refreshRearrange(week); }
      };
      tile.addEventListener('pointerup', end);
      tile.addEventListener('pointercancel', () => { start = null; dragging = false; tile.style.transform = ''; tile.classList.remove('is-dragging'); body.classList.remove('rr-dragging'); });
      tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); start = { x: 0, y: 0 }; end(); } });
    });
  }

  /* ---------------- exercise progression ---------------- */
  // One small line chart per logged field (weight, time, power...) over time.
  function chartSVG(points, opts){
    const W = 320, H = 150, L = 46, R = 12, Tp = 14, B = 26;
    if (!points.length) return '';
    const vs = points.map(p => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 1e-9){ lo -= 1; hi += 1; }
    const padV = (hi - lo) * 0.15; lo -= padV; hi += padV;
    const X = i => points.length === 1 ? (L + (W - L - R) / 2) : L + i * (W - L - R) / (points.length - 1);
    const Y = v => Tp + (hi - v) / (hi - lo) * (H - Tp - B);
    const ticks = [hi - padV, (hi + lo) / 2, lo + padV];
    const grid = ticks.map(t => `<line class="ch-grid" x1="${L}" x2="${W - R}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}"/>
      <text class="ch-ylab" x="${L - 6}" y="${(Y(t) + 3.5).toFixed(1)}" text-anchor="end">${opts.fmt(t)}</text>`).join('');
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
    const dots = points.map((p, i) => `<g class="ch-pt" tabindex="0" data-tip="${escapeHtml(p.tip)}">
        <circle class="ch-hit" cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="14"/>
        <circle class="ch-dot" cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="4.5"/><title>${escapeHtml(p.tip)}</title></g>`).join('');
    const xl = points.length > 1
      ? `<text class="ch-xlab" x="${L}" y="${H - 6}" text-anchor="start">${points[0].x}</text><text class="ch-xlab" x="${W - R}" y="${H - 6}" text-anchor="end">${points[points.length - 1].x}</text>`
      : `<text class="ch-xlab" x="${X(0)}" y="${H - 6}" text-anchor="middle">${points[0].x}</text>`;
    return `<figure class="chart">
      <figcaption class="ch-title">${escapeHtml(opts.title)}<span>${escapeHtml(opts.caption || '')}</span></figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(opts.title)}">${grid}<path class="ch-line" d="${path}"/>${dots}${xl}</svg>
      <div class="ch-tip" aria-live="polite">Tap a point for details</div>
    </figure>`;
  }
  function fieldsForExercise(name){
    // the log fields this exercise has used anywhere in the plan
    const out = [];
    PROGRAM.weeks.forEach(w => w.days.forEach(d => d.blocks.forEach(b => {
      if (b.name === name && b.log) b.log.fields.forEach(f => { if (!out.some(o => o.key === f.key)) out.push(f); });
    })));
    return out;
  }
  function openProgress(name, opener){
    const hist = getExerciseHistory(name), dates = [...new Set(hist.map(e => e.date))];
    const sd = iso => fromISO(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const charts = [], lines = [];
    fieldsForExercise(name).forEach(f => {
      const dur = isDuration(f);
      const pts = dates.map(d => {
        const day = hist.filter(e => e.date === d), vs = day.map(e => dur ? parseLooseTime(e[f.key]) : toNumber(e[f.key])).filter(v => v > 0);
        return { e: day[0], count: vs.length, v: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : 0 };
      }).filter(p => p.v > 0);
      if (!pts.length) return;
      const fmt = v => dur ? TimeBox.format(v) : f.key === 'mins' ? TimeBox.format(Math.round(v * 60)) : `${Math.round(v * 10) / 10}${f.unit || ''}`;
      const lowerBetter = dur;
      const first = pts[0].v, last = pts[pts.length - 1].v;
      if (pts.length > 1 && first !== last){
        const better = lowerBetter ? last < first : last > first;
        const diff = Math.abs(last - first);
        lines.push(`<b>${escapeHtml(f.label)}:</b> ${fmt(first)} → ${fmt(last)} (${dur ? TimeBox.format(diff) : (Math.round(diff * 10) / 10) + (f.unit || '')} ${lowerBetter ? (better ? 'faster' : 'slower') : (better ? 'up' : 'down')})`);
      }
      charts.push(chartSVG(pts.map(p => ({ x: sd(p.e.date), v: p.v, tip: p.count > 1 ? `${sd(p.e.date)} · average of ${p.count}: ${fmt(p.v)}` : `${sd(p.e.date)} · ${fieldsForExercise(name).map(g => formatEntryValue(g, p.e)).filter(Boolean).join(' / ')}` })),
        { title: f.label, caption: lowerBetter ? 'lower is faster' : (f.unit ? f.unit.trim() : ''), fmt }));
    });
    const html = `<p class="pg-verdict">${lines.length ? lines.join('<br>') : `${dates.length} sessions logged.`}</p>${charts.join('') || '<p class="pg-verdict">Nothing with numbers to chart yet.</p>'}`;
    openSheet(`Progress · ${name}`, `${dates.length} logged sessions`, html, opener);
    document.querySelectorAll('#sheetBody .chart').forEach(ch => ch.querySelectorAll('.ch-pt').forEach(pt => {
      const show = () => { ch.querySelectorAll('.ch-pt').forEach(x => x.classList.remove('is-on')); pt.classList.add('is-on'); ch.querySelector('.ch-tip').textContent = pt.getAttribute('data-tip'); };
      pt.addEventListener('click', show); pt.addEventListener('focus', show); pt.addEventListener('mouseenter', show);
    }));
  }

  /* ---------------- "I did my own session" ---------------- */
  let ownEditing = false;
  function renderOwnUI(content){
    const slot = document.getElementById('ownSlot');
    const rail = document.getElementById('stationRail');
    if (content.sessionType === 'rest' || content.sessionType === 'race'){ slot.innerHTML = ''; rail.classList.remove('is-own'); return; }
    const own = ownSession(viewDate);
    rail.classList.toggle('is-own', !!own);
    if (own){
      slot.innerHTML = `<div class="own-banner"><span class="own-tick">✓</span><div><b>Own session - counted as done</b>${own.note ? `<span>${escapeHtml(own.note)}</span>` : ''}</div><button class="ghost-btn" id="ownUndo">Undo</button></div>`;
      slot.querySelector('#ownUndo').addEventListener('click', () => { setOwnSession(viewDate, null); renderAll(); });
    } else if (ownEditing){
      slot.innerHTML = `<div class="own-panel">
        <label for="ownNote">What did you do instead? <small>(optional)</small></label>
        <input id="ownNote" type="text" maxlength="100" placeholder="e.g. 45 min spin class, my usual leg day">
        <div class="own-actions"><button class="ghost-btn" id="ownCancel">Cancel</button><button class="hub-btn" id="ownSave">Count this day as done</button></div>
      </div>`;
      slot.querySelector('#ownCancel').addEventListener('click', () => { ownEditing = false; renderOwnUI(content); });
      slot.querySelector('#ownSave').addEventListener('click', () => { setOwnSession(viewDate, slot.querySelector('#ownNote').value.trim()); ownEditing = false; SimUI.stopRest(); renderAll(); });
      slot.querySelector('#ownNote').focus();
    } else {
      slot.innerHTML = '';
    }
  }

  function renderHolidayUI(){
    const panel = document.getElementById('holidayPanel');
    const reasonInput = document.getElementById('holidayReasonInput');
    const on = getContentFor(viewDate).sessionType !== 'race' && isHoliday(viewDate);
    panel.hidden = !on;
    reasonInput.value = on ? getHolidayReason(viewDate) : '';
  }

  /* ---------------- the ⋯ menu ---------------- */
  function openMenu(opener){
    flushPending();
    const content = getContentFor(viewDate), week = weekOf(viewDate);
    const train = content.sessionType === 'gym' || content.sessionType === 'run';
    const item = (id, icon, title, sub, off) => `<button type="button" class="menu-item" id="${id}" ${off ? 'disabled' : ''}><i aria-hidden="true">${icon}</i><span><b>${title}</b><small>${sub}</small></span></button>`;
    const html = `<div class="menu">
      ${item('swapToggleBtn', '⇄', 'Move sessions around this week', weekAllowsSwap(week) ? 'Ticks and logs move with their session' : 'Switched off in race week', !weekAllowsSwap(week))}
      ${content.sessionType === 'race' ? '' : item('holidayToggleBtn', '⛱', isHoliday(viewDate) ? 'Undo Holiday Mode' : 'Mark as Holiday Mode', isHoliday(viewDate) ? 'Count this day again' : 'Excuses this day')}
      ${train ? item('ownBtn', '✓', ownSession(viewDate) ? 'Undo my own session' : 'I did my own session instead', ownSession(viewDate) ? 'Go back to the planned one' : 'Counts this day as done') : ''}
      ${item('menuSound', '♪', `Rest timer sound: ${SimUI.soundOn() ? 'on' : 'off'}`, SimUI.soundOn() ? 'Tap to turn it off' : 'Tap to turn it on and hear it')}
      ${item('menuBackup', '⤓', 'Back up to a file', backupAgeText())}
      ${item('menuHub', '⇪', 'Link to Island Hub', HubSync.subtitle())}
      ${item('menuSwitch', '☺', 'Switch profile', 'Restore a backup, see the app version')}
    </div>`;
    openSheet(`${fromISO(viewDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`, content.title, html, opener);
    const q = id => document.getElementById(id);
    if (q('swapToggleBtn')) q('swapToggleBtn').addEventListener('click', () => openRearrange(document.getElementById('menuBtn')));
    if (q('holidayToggleBtn')) q('holidayToggleBtn').addEventListener('click', () => { setHoliday(viewDate, !isHoliday(viewDate), getHolidayReason(viewDate)); closeSheet(); renderAll(); });
    if (q('ownBtn')) q('ownBtn').addEventListener('click', () => {
      closeSheet();
      if (ownSession(viewDate)){ setOwnSession(viewDate, null); renderAll(); }
      else { ownEditing = true; renderOwnUI(content); const s = document.getElementById('ownSlot'); s.scrollIntoView({ block: 'center' }); document.getElementById('ownNote').focus(); }
    });
    q('menuSound').addEventListener('click', () => {
      const on = SimUI.toggleSound(), b = q('menuSound');
      b.querySelector('b').textContent = `Rest timer sound: ${on ? 'on' : 'off'}`;
      b.querySelector('small').textContent = on ? 'Tap to turn it off' : 'Tap to turn it on and hear it';
    });
    q('menuBackup').addEventListener('click', () => { closeSheet(); downloadBackup(); renderBackupNudge(); });
    q('menuHub').addEventListener('click', () => HubSync.open(document.getElementById('menuBtn')));
    q('menuSwitch').addEventListener('click', () => { closeSheet(); showProfileScreen(); });
  }

  /* ---------------- the big card at the top of the day ---------------- */
  function runInfo(content){
    const blocks = content.blocks.filter(b => !isNote(b));
    const main = blocks.find(b => hasField(b, 'distance')) || blocks[0];
    const km = blocks.reduce((s, b) => s + (b.km || 0), 0);
    const paces = PROGRAM.athlete.paces, pace = name => { const p = paces.find(x => x.name.startsWith(name)); return p ? p.pace.replace('/km', '') : ''; };
    let kind = 'other', target = '', zone = 0, note = 'target /km';
    if (/Threshold/i.test(main.name)){ kind = 'threshold'; target = pace('Threshold'); zone = 4; note = 'rep pace /km'; }
    else if (/800 m/i.test(main.name)){ kind = 'threshold'; target = pace('800 m'); zone = 4; note = 'rep pace /km'; }
    else if (/Steady Tempo/i.test(main.name)){ kind = 'tempo'; target = pace('Steady tempo'); zone = 4; note = 'tempo pace /km'; }
    else if (/Half Marathon Pace/i.test(main.name)){ kind = 'half'; target = pace('Half marathon'); zone = 4; note = 'race pace /km'; }
    else if (/Easy|Long/i.test(main.name)){ kind = 'easy'; target = pace('Easy'); zone = 2; note = 'Zone 2 pace /km'; }
    else if (/Tempo/i.test(main.name)) zone = 3;
    const m = /(\d+)\s*min/.exec(main.prescription || '') || /(\d+)\s*min/.exec(content.blocks[0].prescription || '');
    let mins = m ? +m[1] : 0;
    if (!mins && km && kind === 'easy') mins = Math.round(km * 345 / 60);
    if (kind === 'tempo') mins = Math.round(((km - (main.hardKm || 0)) * 345 + (main.hardKm || 0) * 287) / 60);
    let doneKm = 0, doneMins = 0, hr = 0;
    content.blocks.forEach((b, i) => {
      if (!isRunLog(b)) return;
      const e = getEntryOn(b.name, viewDate, occurrence(content, i));
      if (e && toNumber(e.distance) > 0){ doneKm += toNumber(e.distance); if (toNumber(e.mins) > 0) doneMins += toNumber(e.mins); else doneMins = NaN; if (toNumber(e.hr) > 0) hr = toNumber(e.hr); }
    });
    return { main, km, kind, target, zone, note, mins, doneKm, doneMins: doneMins || 0, hr };
  }
  function zoneBarHTML(zone){
    const z = PROGRAM.athlete.zones;
    const cols = z.map(x => Math.max(12, x.hi - x.lo)).map((w, i) => i === zone - 1 ? w + 5 : w).map(w => w + 'fr').join(' ');
    return `<div class="zbar" style="--zcols:${cols}" role="img" aria-label="Target heart rate zone ${zone}: ${z[zone - 1].lo} to ${z[zone - 1].hi} bpm">
      <div class="zb-bar">${z.map((x, i) => `<i class="${i === zone - 1 ? 'is-key' : ''}"></i>`).join('')}</div>
      <div class="zb-lab">${z.map((x, i) => i === zone - 1 ? `<b>${x.lo}-${x.hi}</b>` : `<span>${x.z}</span>`).join('')}</div></div>`;
  }
  const stat = (big, unit, label) => `<div><b>${big}${unit ? ` <small>${unit}</small>` : ''}</b><span>${label}</span></div>`;
  function ringBig(done, total){
    const c = 2 * Math.PI * 26;
    return `<svg class="hero-ring" viewBox="0 0 62 62" role="img" aria-label="${done} of ${total} done"><circle cx="31" cy="31" r="26"/>${done ? `<circle class="is-on" cx="31" cy="31" r="26" stroke-dasharray="${(c * done / total).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 31 31)"/>` : ''}<text x="31" y="38" text-anchor="middle">${done}/${total}</text></svg>`;
  }
  function renderHero(content){
    const el = document.getElementById('hero');
    const type = content.sessionType;
    const idxs = checkableIndices(content);
    const done = ownSession(viewDate) ? idxs.length : idxs.filter(i => isChecked(viewDate, i)).length;
    const pri = Coach.priority(content);
    const d = fromISO(viewDate).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const compact = type === 'gym' && done > 0;

    let stats = '', zone = '', fig = '';
    if (type === 'run'){
      const r = runInfo(content);
      const logged = r.doneKm > 0;
      const pace = logged ? paceText(r.doneKm, r.doneMins) : '';
      stats = `<div class="hero-stats">
        ${logged ? stat(Math.round(r.doneKm * 100) / 100, 'km', 'you ran') : r.km ? stat(r.km, 'km', 'distance') : ''}
        ${logged && r.doneMins ? stat(TimeBox.format(Math.round(r.doneMins * 60)), '', 'your time') : r.mins ? stat((r.kind === 'easy' && r.km ? '~' : '') + r.mins, 'min', 'about') : ''}
        ${pace ? stat(pace, '', 'your pace /km') : r.target ? stat(`<span class="is-range">${escapeHtml(r.target)}</span>`, '', r.note) : ''}
      </div>`;
      if (r.zone) zone = zoneBarHTML(r.zone);
      fig = `<span class="hero-fig" aria-hidden="true">${PICTOGRAMS.run}</span>`;
    } else if (type === 'race'){
      const race = RACES.find(x => x.date === viewDate) || {};
      stats = `<div class="hero-stats">${race.goal ? stat(`<span class="is-range">${escapeHtml(race.goal.replace(/ \(.*\)$/, ''))}</span>`, '', 'goal') : ''}${race.startWindow ? stat(`<span class="is-range">${escapeHtml([].concat(race.startWindow).join('-'))}</span>`, '', 'start window') : ''}</div>`;
    }

    const links = {
      run: [['runWarmup', 'Warm-up · 6 min'], ['cooldown', 'Cool-down · 10 min']],
      gym: [['gymWarmup', 'Warm-up moves'], ['cooldown', 'Cool-down']],
      race: [{ metrix: ['raceWarmupMetrix', 'METRIX warm-up · 15 min'], half: ['raceWarmupHalf', 'Half marathon warm-up · 10 min'] }[raceKind(viewDate)] || ['raceWarmup', 'Race-day warm-up · 15 min']],
    }[type] || [];
    const sim = type === 'gym' && SimUI.splitsFor(content).length >= 7 && !ownSession(viewDate) && (viewDate === todayISO() || SimUI.running(viewDate));

    el.className = `hero type-${type} ${compact ? 'is-compact' : ''}`;
    el.innerHTML = `
      ${fig}${type === 'gym' && idxs.length ? ringBig(done, idxs.length) : ''}
      <p class="hero-date" id="dhDate" data-date="${viewDate}">${d}${viewDate === todayISO() ? ' · Today' : ''}</p>
      <p class="chips"><span class="chip is-type">${{ gym:'Gym', run:'Run', rest:'Rest', race:'Race day' }[type]}</span>${pri ? `<span class="chip is-${pri}">${Coach.LABEL[pri]}</span>` : ''}${isSwapped(viewDate) ? '<span class="chip">⇄ Moved</span>' : ''}${isHoliday(viewDate) ? '<span class="chip is-hol">⛱ Holiday</span>' : ''}</p>
      <h1 class="session-title" id="sessionTitle">${escapeHtml(content.title)}</h1>
      ${content.subtitle && !compact ? `<p class="session-subtitle" id="sessionSubtitle">${escapeHtml(content.subtitle)}</p>` : ''}
      ${done && done === idxs.length && type !== 'rest' && type !== 'race' ? '<p class="hero-done">✓ Session complete</p>' : ''}
      ${stats}${zone}
      ${links.length || type === 'race' ? `<div class="hero-links">${links.map(([k, label]) => `<button type="button" class="routine-link pill" data-routine="${k}">${label} ›</button>`).join('')}${type === 'race' ? '<button type="button" class="routine-link pill" data-open-fuel="1">Race-day fuel timeline ›</button>' : ''}</div>` : ''}
      ${canMove(viewDate) ? `<button type="button" class="mv-open" id="simMove"><i aria-hidden="true">⇄</i><span><b>Move this simulation</b><small>Any day from ${dayLabel(content.flex.from)} to ${dayLabel(content.flex.to)}</small></span></button>` : ''}
      ${sim ? `<button type="button" class="go-btn sim-go" id="simStart">${SimUI.running(viewDate) ? 'Back to the simulation timer' : 'Time this session, split by split'}</button>` : ''}`;
  }

  /* ---------------- missed sessions and breaks ---------------- */
  const COACH_KEY = 'hyroxCoachDismiss_v1';
  function touched(d){
    if (ownSession(d)) return true;
    const p = loadProgress()[d];
    if (p && Object.values(p).some(Boolean)) return true;
    return Object.values(loadExerciseLog()).some(l => Array.isArray(l) && l.some(e => e && e.date === d)) || Store.readList(nsKey(RUNS_KEY)).some(r => r && r.date === d);
  }
  function coachNote(){
    const real = todayISO();
    if (viewDate !== real || !DAY_INDEX[real]) return null;
    if (isHoliday(real) || weekOf(real).days.some(d => d.sessionType === 'race')) return null;      // race week has its own plan
    const start = profileStart();
    const train = d => !!DAY_INDEX[d] && ['gym', 'run'].includes(getContentFor(d).sessionType);
    const dismissed = Store.raw(nsKey(COACH_KEY)) || '';
    // A week with nothing logged: ease back in. Shown until two sessions are done.
    let since = 0, i = 1;
    for (; i <= 4; i++){ const d = addDays(real, -i); if (touched(d)) break; }
    let gapEnd = null;
    for (let back = 0; back <= 10 && !gapEnd; back++){
      const end = addDays(real, -back);
      const span = [1, 2, 3, 4, 5, 6, 7].map(n => addDays(end, -n));
      if (span.every(d => d >= start && !touched(d)) && span.filter(train).length >= 3) gapEnd = end;
    }
    if (gapEnd){
      for (let d = gapEnd; d < real; d = addDays(d, 1)) if (touched(d)) since++;
      const key = 'gap:' + gapEnd.slice(0, 7);
      if (since < 2 && dismissed !== key) return { key, tone: 'warn', title: 'Coming back after a week off?', ok: "I've been training",
        body: 'Do about 70% for your next two sessions: drop one set from each lift and cut runs to about two thirds of the distance. Then go back to the plan as written. Don\'t try to make up what you missed.' };
    }
    const week = weekOf(real);
    const missed = week.days.filter(d => d.date < real && d.date >= start && train(d.date) && !isHoliday(d.date) && !touched(d.date));
    if (!missed.length) return null;
    const key = 'missed:' + week.days[0].date + ':' + missed.length;
    if (dismissed === key) return null;
    const name = d => `${fromISO(d).toLocaleDateString('en-GB', { weekday: 'short' })} ${getContentFor(d).title}`;
    const left = week.days.filter(d => d.date >= real && train(d.date) && !isHoliday(d.date) && !isDayComplete(d.date));
    const keys = left.filter(d => Coach.priority(getContentFor(d.date)) === 'key').map(d => name(d.date));
    const opt = left.filter(d => Coach.priority(getContentFor(d.date)) === 'optional').map(d => name(d.date));
    const lostKey = missed.filter(d => Coach.priority(getContentFor(d.date)) === 'key').map(d => name(d.date));
    // a rest day is only offered if it isn't next to a simulation, a race or another hard day for the legs
    const hard = d => { const c = DAY_INDEX[d] && getContentFor(d); return !!c && (!!c.flex || c.sessionType === 'race' || legsDay(c)); };
    const spare = week.days.find(d => d.date >= real && getContentFor(d.date).sessionType === 'rest' && !isHoliday(d.date) && !hard(addDays(d.date, 1)) && !hard(addDays(d.date, -1)));
    return { key, title: `${missed.length === 1 ? name(missed[0].date) + " isn't" : missed.length + " sessions aren't"} ticked`, ok: 'Got it',
      body: [lostKey.length && weekAllowsSwap(week) && spare ? `${lostKey.join(', ')} ${lostKey.length === 1 ? 'was a Key session: you can move it' : 'were Key sessions: you can move one'} to ${dayLabel(spare.date)} from the ⋯ menu.` : "Don't double up to catch up.",
        keys.length ? `Protect: ${keys.join(', ')}.` : '', opt.length ? `Short on time? Drop ${opt.join(', ')} first.` : ''].filter(Boolean).join(' ') };
  }
  function renderCoach(){
    const el = document.getElementById('coachNote');
    const note = coachNote();
    el.hidden = !note;
    if (!note){ el.innerHTML = ''; return; }
    el.className = 'coach ' + (note.tone === 'warn' ? 'is-warn' : '');
    el.innerHTML = `<div><b>${escapeHtml(note.title)}</b><p>${escapeHtml(note.body)}</p></div><button type="button" id="coachOk">${escapeHtml(note.ok)}</button>`;
    el.querySelector('#coachOk').addEventListener('click', () => { Store.write(nsKey(COACH_KEY), note.key); renderCoach(); });
  }

  function renderDay(){
    const content = getContentFor(viewDate);    // swap-aware content

    const card = document.getElementById('sessionCard');
    card.className = `session-card type-${content.sessionType}`;
    const view = document.getElementById('planView');
    view.className = `view type-${content.sessionType}`;
    view.style.setProperty('--session-accent', accentVar(content.sessionType));

    renderHero(content);
    const hero = document.getElementById('hero');

    const worn = document.getElementById('watchLine');
    worn.innerHTML = WatchUI.lineHTML(viewDate);
    WatchUI.wireLine(worn);

    const fuelSlot = document.getElementById('fuelToday');
    fuelSlot.innerHTML = FuelUI.todayCardHTML(viewDate);

    const rail = document.getElementById('stationRail');
    if (content.sessionType === 'rest'){
      rail.innerHTML = restBlockHTML(content, viewDate);
    } else if (content.sessionType === 'race'){
      rail.innerHTML = raceBlockHTML(content, viewDate);
    } else {
      const open = currentOpen(content, viewDate);
      rail.innerHTML = content.blocks.map((b,i) => stationHTML(content, viewDate, i, open)).join('');
    }

    const day = viewDate;                        // everything below saves to the day it was drawn for
    rail.querySelectorAll('[data-toggle]').forEach(elm => {
      elm.addEventListener('click', () => {
        flushPending();
        const i = Number(elm.getAttribute('data-toggle'));
        toggleChecked(day, i);
        if (openIdx === i || openIdx === undefined) openIdx = undefined;
        if (isDayComplete(day)) SimUI.stopRest();
        renderAll();
      });
    });
    rail.querySelectorAll('[data-open]').forEach(elm => elm.addEventListener('click', () => {
      flushPending();
      const i = Number(elm.getAttribute('data-open'));
      openIdx = currentOpen(content, day) === i ? null : i;
      renderAll();
      revealOpen();
    }));
    rail.querySelectorAll('[data-more]').forEach(btn => btn.addEventListener('click', () => { btn.previousElementSibling.classList.add('show-all'); btn.remove(); }));
    rail.querySelectorAll('.log-row').forEach(row => wireLogRow(row, day, content));
    rail.querySelectorAll('[data-save]').forEach(btn => btn.addEventListener('click', () => saveAndNext(content, day, Number(btn.getAttribute('data-save')))));
    const openNow = document.getElementById('restSlot') ? currentOpen(content, day) : null;
    SimUI.mountRest(openNow !== null && !isChecked(day, openNow) ? restPlan(content, day, openNow) : null);
    rail.querySelectorAll('[data-progress]').forEach(btn => btn.addEventListener('click', () => openProgress(btn.getAttribute('data-progress'), btn)));
    wirePenalty(rail, day);
    const raceBox = rail.querySelector('[data-tbox="raceTime"]');
    if (raceBox){
      const note = rail.querySelector('#raceSaved');
      const save = () => {
        pending.delete(save);
        const secs = TimeBox.read(raceBox);
        if (!TimeBox.valid(raceBox)) return say(note, 'Minutes and seconds only go up to 59. Not saved.', true);
        if (secs && (secs < 600 || secs > 21600)) return say(note, 'A finish time should be between 10 minutes and 6 hours. Not saved.', true);
        const val = secs ? TimeBox.format(secs) : '';
        if ((loadRaceTimes()[day] || '') === val) return say(note, '');
        const ok = saveRaceTime(day, val);
        say(note, ok ? (val ? 'Saved ✓' : 'Cleared') : 'Not saved', !ok);
      };
      TimeBox.wire(raceBox.parentNode, save, () => pending.add(save));
    }
    [rail, hero].forEach(scope => scope.querySelectorAll('[data-routine]').forEach(btn => {
      btn.addEventListener('click', () => openRoutine(btn.getAttribute('data-routine'), btn));
    }));
    const fuelBtns = [...fuelSlot.querySelectorAll('[data-fuel-race], [data-fuel-day]'), ...hero.querySelectorAll('[data-open-fuel]')];
    fuelBtns.forEach(btn => btn.addEventListener('click', () => {
      const hit = FuelUI.raceWindowFor(viewDate);
      if (!hit) FuelUI.selectDay(viewDate);
      showTab('fuel', hit ? { raceId: hit.race.id, offset: hit.offset } : {});
    }));
    const sim = hero.querySelector('#simStart');
    if (sim) sim.addEventListener('click', () => { flushPending(); SimUI.open(day, content, sim); });
    const mv = hero.querySelector('#simMove');
    if (mv) mv.addEventListener('click', () => openMoveSim(mv));

    renderOwnUI(content);
    renderHolidayUI();
  }
  function revealOpen(){
    const card = document.querySelector('#stationRail .station.is-open');
    if (!card) return;
    const top = card.getBoundingClientRect().top, btn = card.querySelector('.go-btn');
    const under = btn && btn.getBoundingClientRect().bottom > document.querySelector('.tabbar').getBoundingClientRect().top - 8;
    if (top < 8 || top > window.innerHeight * 0.45 || under) window.scrollBy({ top: top - 12, behavior: 'smooth' });
  }

  function saveAndNext(content, day, idx){
    const row = document.querySelector(`#stationRail .station[data-idx="${idx}"] .log-row`);
    if (row && !row._save()) return;                       // something needs fixing first
    const was = isChecked(day, idx);
    if (!was && !toggleChecked(day, idx)) return;
    const p = was ? null : restPlan(content, day, idx), rest = p && day === clampISO(todayISO()) && !SimUI.setsDone(p) ? p.secs : 0;
    if (p && p.paired) SimUI.setCount(p, p.total);          // its partner was done in the same sets
    openIdx = was ? null : nextOpen(content, day, idx);
    renderAll();
    if (openIdx !== null) revealOpen();
    else if (!was){ SimUI.stopRest(); toast('Session complete. Nice work.'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (rest && openIdx !== null) SimUI.startRest(rest);
  }

  function say(el, msg, bad){
    if (!el) return;
    el.textContent = msg; el.classList.toggle('is-bad', !!bad);
    clearTimeout(el._t);
    if (msg && !bad) el._t = setTimeout(() => { el.textContent = ''; }, 1800);
  }
  // One exercise's boxes. Saves as you type (after a short pause), again when you
  // leave a box, and again if the app is closed. Something out of range is
  // flagged and left out; whatever was saved before stays. A dimmed, filled-in
  // value isn't recorded until you change it or tap Save.
  function wireLogRow(row, day, content){
    const name = row.getAttribute('data-logname'), n = +row.getAttribute('data-logn') || 0;
    const block = content.blocks.find(b => b.name === name && b.log) || content.blocks[0];
    const inputs = [...row.querySelectorAll('.log-input')], boxes = [...row.querySelectorAll('.tbox')];
    const seg = [...row.querySelectorAll('[data-surface]')];
    const status = row.querySelector('.log-saved'), clear = row.parentNode.querySelector('.log-clear');
    const result = row.querySelector('.run-result');
    let timer = null, dead = false;
    const read = final => {
      const old = getEntryOn(name, day, n), keep = k => (old && old[k]) || '';
      const values = {}, errors = [];
      inputs.forEach(inp => {
        const k = inp.getAttribute('data-logfield');
        if (inp.hasAttribute('data-prefill')){ values[k] = keep(k); return; }
        if (inp.value.trim() === inp.defaultValue.trim()){ values[k] = inp.defaultValue.trim(); inp.classList.remove('is-bad'); return; }
        const c = checkField(k, inp.value);
        inp.classList.toggle('is-bad', !!c.error);
        if (c.error){ errors.push(c.error); values[k] = keep(k); }
        else { values[k] = c.value; if (final) inp.value = c.value; }
      });
      boxes.forEach(box => {
        const k = box.getAttribute('data-tbox');
        if (!TimeBox.valid(box)){ errors.push('Minutes and seconds only go up to 59'); values[k] = keep(k); return; }
        const secs = TimeBox.read(box);
        if (k === 'mins'){
          // stored as minutes, as it always has been; left exactly as it was unless you change it
          if (String(secs || '') === (box.getAttribute('data-start') || '') && (secs || keep(k))){ values[k] = keep(k); return; }
          const m = secs ? Math.round(secs / 60 * 100) / 100 : 0;
          if (secs && (m < LIMITS.mins[0] || m > LIMITS.mins[1])){ errors.push(LIMITS.mins[2]); values[k] = keep(k); return; }
          values[k] = secs ? String(m) : (box.getAttribute('data-raw') || '');
          return;
        }
        values[k] = secs ? TimeBox.format(secs) : (box.getAttribute('data-raw') || '');
      });
      const chosen = seg.find(b => b.classList.contains('is-on') && !b.classList.contains('is-prefill'));
      if (chosen) values.surface = chosen.getAttribute('data-surface');
      // 34:30 typed into the hours box reads as 3 h 43. Only something you've just changed is questioned.
      const pace = toNumber(values.mins) / toNumber(values.distance);
      if (isRunLog(block) && (pace < 2.5 || pace > 20) && (values.mins !== keep('mins') || values.distance !== keep('distance'))){
        errors.push(`${values.distance} km in ${minsText(values.mins)} doesn't look right. Check both`);
        values.mins = keep('mins'); values.distance = keep('distance');
        const box = boxes.find(b => b.getAttribute('data-tbox') === 'mins'); if (box) box.classList.add('is-bad');
      }
      // With no distance the planned one is counted, so the time has to be possible for that.
      if (isRunLog(block) && !values.distance && toNumber(values.mins) / block.km > 20 && values.mins !== keep('mins')){
        errors.push(`${minsText(values.mins)} is too long for ${block.km} km. Check the time, or fill in the distance`);
        values.mins = keep('mins');
        const box = boxes.find(b => b.getAttribute('data-tbox') === 'mins'); if (box) box.classList.add('is-bad');
      }
      if (toNumber(values.z2) > toNumber(values.mins)){
        errors.push("Zone 2 minutes can't be more than the total time"); values.z2 = keep('z2');
        const z = inputs.find(i => i.getAttribute('data-logfield') === 'z2'); if (z) z.classList.add('is-bad');
        if (toNumber(values.z2) > toNumber(values.mins)) values.z2 = '';
      }
      return { old, values, errors };
    };
    const commit = final => {
      if (dead) return true;
      const { old, values, errors } = read(final);
      if (errors.length && !final) return false;              // still typing - wait before complaining
      const entry = Object.assign({}, old || {}, values);
      const filled = Object.keys(entry).some(k => k !== 'date' && k !== 'n' && entry[k] !== '' && entry[k] !== undefined);
      const same = old ? Object.keys(values).every(k => (old[k] || '') === values[k]) : !filled;
      let ok = true;
      if (!same){
        if (!filled && !final) return true;
        ok = putExerciseEntry(name, day, n, filled ? entry : null);
        clear.hidden = ok ? !filled : clear.hidden;
        renderRunWeek();
        if (ok && isRunLog(block)) refreshHero();
      }
      if (!ok) say(status, 'Not saved', true);
      else if (errors.length) say(status, errors[0] + '. Not saved.', true);
      else if (!same) say(status, filled ? 'Saved ✓' : 'Cleared');
      else if (status.classList.contains('is-bad')) say(status, '');
      return ok && !errors.length;
    };
    const live = () => {
      if (!result) return;
      const { values } = read(false);
      const html = runResultHTML(block, values, getMostRecentEntry(name, day, n));
      result.innerHTML = html; result.hidden = !html;
    };
    const finish = () => { clearTimeout(timer); pending.delete(finish); commit(true); };
    const edit = () => { live(); pending.add(finish); clearTimeout(timer); timer = setTimeout(() => commit(false), 600); };
    const confirm = inp => { if (inp.hasAttribute('data-prefill')){ inp.removeAttribute('data-prefill'); const shown = inp.value; inp.defaultValue = ''; inp.value = shown; inp.classList.remove('is-prefill'); const lab = inp.closest('label').querySelector('.st-lab'); if (lab) lab.textContent = lab.textContent.replace(' · not saved yet', ''); } };
    inputs.forEach(inp => { inp.addEventListener('input', () => { confirm(inp); edit(); }); inp.addEventListener('change', finish); });
    row.querySelectorAll('.stepper').forEach(st => {
      const inp = st.querySelector('.log-input'), max = +st.getAttribute('data-max') || 0, key = st.getAttribute('data-step');
      st.querySelectorAll('[data-inc]').forEach(btn => btn.addEventListener('click', () => {
        const dir = +btn.getAttribute('data-inc');
        const now = toNumber(inp.value);
        if (isNaN(now) && inp.value.trim()){ say(status, 'Tap the number to edit it', true); return; }
        const step = key === 'weight' && now < 20 ? 1 : STEP[key];
        const lim = LIMITS[key];
        let v;
        if (isNaN(now)) v = dir > 0 ? (key === 'clean' ? (max || 1) : Math.max(toNumber(inp.placeholder) || step, lim[0])) : (key === 'clean' ? Math.max(0, max - 1) : Math.max(toNumber(inp.placeholder) || step, lim[0]));
        else v = now + dir * step;
        v = Math.round(Math.min(max || lim[1], Math.max(lim[0], v)) * 100) / 100;
        confirm(inp);
        inp.value = String(v);
        st.querySelectorAll('.st-dots i').forEach((d, i) => d.classList.toggle('is-on', i < v));
        edit();
      }));
    });
    seg.forEach(btn => btn.addEventListener('click', () => {
      seg.forEach(b => { const on = b === btn; b.classList.toggle('is-on', on); b.classList.remove('is-prefill'); b.setAttribute('aria-pressed', on); });
      edit(); finish();
    }));
    TimeBox.wire(row, finish, edit);
    clear.addEventListener('click', () => {
      clearTimeout(timer); pending.delete(finish);
      const old = getEntryOn(name, day, n);
      dead = true;
      if (old && !putExerciseEntry(name, day, n, null)){ dead = false; return; }
      renderAll();
      if (old) toast(`${name} entry cleared.`, { action: 'Undo', run: () => { putExerciseEntry(name, day, n, old); renderAll(); } });
    });
    // "Save and next": the filled-in values count too
    row._save = () => {
      clearTimeout(timer); pending.delete(finish);
      const touchedAny = () => inputs.some(i => !i.hasAttribute('data-prefill') && i.value.trim()) || boxes.some(b => TimeBox.read(b));
      // where you ran is only worth keeping once there's a run to attach it to
      if (touchedAny()) seg.forEach(b => b.classList.remove('is-prefill'));
      inputs.forEach(confirm);
      return commit(true);
    };
  }
  // the pace on the big card, without redrawing what you're typing in
  function refreshHero(){
    const content = getContentFor(viewDate);
    if (content.sessionType !== 'run') return;
    renderHero(content);
    const hero = document.getElementById('hero');
    hero.querySelectorAll('[data-routine]').forEach(btn => btn.addEventListener('click', () => openRoutine(btn.getAttribute('data-routine'), btn)));
  }

  function renderRunWeek(){
    const el = document.getElementById('runWeek');
    const week = weekOf(viewDate);
    el.innerHTML = TargetsUI.weekCardHTML(week, isThisWeek(week));
    const add = el.querySelector('[data-add-run]');
    if (add) add.addEventListener('click', () => TargetsUI.openRunSheet(week, viewDate, add));
  }

  // Counted from the day this profile started (or its first tick or log, if that's
  // earlier), training days only. Rest days and holidays never count against you,
  // and today only counts once it's done.
  function profileStart(){
    const me = loadProfiles().find(p => p.id === getActiveProfileId());
    const made = me && me.createdAt && !isNaN(new Date(me.createdAt)) ? [toISO(new Date(me.createdAt))] : [];
    const prog = loadProgress(), log = loadExerciseLog();
    const used = Object.keys(prog).filter(d => Store.isObj(prog[d]) && Object.values(prog[d]).some(Boolean))
      .concat(...Object.values(log).filter(Array.isArray).map(l => l.filter(e => e && e.date).map(e => e.date))).filter(d => DAY_INDEX[d]);
    const first = made.concat(used).sort()[0];
    return clampISO(first || PROGRAM_START);
  }
  function renderFooter(){
    const real = todayISO(), start = profileStart();
    const isTraining = d => getContentFor(d).sessionType !== 'rest';
    const days = FLAT_DATES.filter(d => d <= real && isTraining(d));
    const counted = days.filter(d => d >= start && !isHoliday(d) && (d < real || isDayComplete(d)));
    let streak = 0;
    for (let i = counted.length - 1; i >= 0 && isDayComplete(counted[i]); i--) streak++;
    const done = counted.filter(isDayComplete).length;
    document.getElementById('streakNum').textContent = streak;
    document.getElementById('doneCount').textContent = days.filter(isDayComplete).length;
    document.getElementById('pctNum').textContent = counted.length ? Math.round(done / counted.length * 100) + '%' : '-';
    document.getElementById('statsNote').textContent = counted.length ? `${done} of ${counted.length} training days done since ${fmtShort(start)}` : '';
  }

  /* ---------------- backup reminder ---------------- */
  function lastBackup(){ const t = Store.raw(BACKUP_KEY); return t && !isNaN(new Date(t)) ? new Date(t) : null; }
  function backupAgeText(){ const b = lastBackup(); return b ? `Last backup: ${fmtShort(toISO(b))}` : 'No backup yet'; }
  function daysSince(d){ return Math.round((fromISO(todayISO()) - fromISO(toISO(d))) / 86400000); }
  function renderBackupAge(){
    const b = lastBackup();
    document.getElementById('backupAge').textContent = b ? `Last backup from this phone: ${fmtShort(toISO(b))}.` : 'No backup made from this phone yet.';
    document.getElementById('appVersion').textContent = `App version ${window.HYROX_BUILD}`;
  }
  function renderBackupNudge(){
    const el = document.getElementById('backupNudge');
    const b = lastBackup(), snooze = Store.raw(BACKUP_SNOOZE_KEY) || '';
    const prog = loadProgress(), used = Object.keys(prog).filter(d => Store.isObj(prog[d]) && Object.values(prog[d]).some(Boolean)).length;
    const due = used >= 3 && snooze <= todayISO() && (!b || daysSince(b) >= 14);
    el.hidden = !due;
    if (!due) return;
    el.innerHTML = `<span><b>Back up your training</b>${b ? `Your last backup was ${daysSince(b)} days ago.` : 'Your log only lives on this phone.'} It takes one tap.</span>
      <button class="install-btn" id="bnGo">Back up</button><button class="install-x" id="bnLater" aria-label="Remind me in a week">×</button>`;
    el.querySelector('#bnGo').addEventListener('click', () => { downloadBackup(); renderBackupNudge(); });
    el.querySelector('#bnLater').addEventListener('click', () => { Store.write(BACKUP_SNOOZE_KEY, addDays(todayISO(), 7)); renderBackupNudge(); });
  }

  function renderAll(){
    flushPending();
    renderBackupNudge();
    renderBanner();
    renderRaceStrip();
    renderWeekHead();
    renderWeekRail();
    WatchUI.draw(document.getElementById('watchCard'));
    renderCoach();
    renderDay();
    updateToday();
    renderRunWeek();
    renderFooter();
  }

  /* ---------------- events ---------------- */
  document.getElementById('prevWeekBtn').addEventListener('click', () => goTo(addDays(viewDate, -7)));
  document.getElementById('nextWeekBtn').addEventListener('click', () => goTo(addDays(viewDate, 7)));
  document.getElementById('menuBtn').addEventListener('click', e => openMenu(e.currentTarget));
  document.getElementById('raceStrip').addEventListener('click', () => showTab('targets'));
  document.getElementById('todayBtn').addEventListener('click', () => goTo(todayISO()));

  // Left open overnight: move on to the new day. Never while something is being typed.
  let shownToday = todayISO();
  function checkNewDay(){
    const now = todayISO();
    if (now === shownToday || document.getElementById('mainApp').hidden) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '') && !document.hidden && document.hasFocus()) return;
    const wasToday = viewDate === clampISO(shownToday);
    flushPending();
    shownToday = now;
    if (wasToday){ if (!document.getElementById('sheet').hidden) closeSheet(); viewDate = clampISO(now); ownEditing = false; openIdx = undefined; }
    if (currentTab === 'plan') renderAll(); else showTab(currentTab);
  }
  // The app and a browser tab can both be open on one phone. When the other one saves
  // something, this one shows it, so a tap here never lands on a session that has moved.
  let elsewhere = '';
  function catchUp(){
    if (!elsewhere) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '') && !document.hidden && document.hasFocus()) return;
    const people = elsewhere === 'people';
    elsewhere = '';
    if (people) return document.getElementById('mainApp').hidden ? renderProfileList() : boot();
    if (document.getElementById('mainApp').hidden) return;
    applyMoves();
    if (!document.getElementById('sheet').hidden && !SimUI.running(viewDate)) closeSheet();
    if (currentTab === 'plan') renderAll(); else showTab(currentTab);
  }
  window.addEventListener('storage', e => {
    if (e.key !== null && !e.key.startsWith('hyrox')) return;
    if (e.key === null || e.key === PROFILES_KEY || e.key === ACTIVE_PROFILE_KEY) elsewhere = 'people';
    else if (e.key.endsWith('::' + getActiveProfileId()) && elsewhere !== 'people') elsewhere = 'log';
    setTimeout(catchUp, 150);
  });
  document.addEventListener('focusout', () => setTimeout(catchUp, 300));
  setInterval(checkNewDay, 30000);
  window.addEventListener('focus', checkNewDay);
  window.addEventListener('pageshow', checkNewDay);
  window.addEventListener('pagehide', flushPending);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPending();
    else { if (document.activeElement && document.activeElement.blur && todayISO() !== shownToday) document.activeElement.blur(); checkNewDay(); checkForUpdate(); }
  });
  document.getElementById('switchProfileBtn').addEventListener('click', () => {
    closeSheet();
    showProfileScreen();
  });
  document.getElementById('holidayReasonInput').addEventListener('input', (e) => {
    const day = viewDate, box = e.target;
    pending.forEach(fn => { if (fn.holiday) pending.delete(fn); });
    const text = box.value.trim();
    const save = () => { pending.delete(save); if (isHoliday(day)) setHoliday(day, true, text); };
    save.holiday = true;
    pending.add(save);
  });
  document.getElementById('holidayReasonInput').addEventListener('change', flushPending);
  document.querySelectorAll('.tabbar .tab').forEach(b => b.addEventListener('click', () => {
    const t = b.getAttribute('data-tab');
    showTab(t, t === 'mobility' ? { fromDay: true } : {});
  }));
  document.querySelectorAll('[data-sheet-close]').forEach(el => el.addEventListener('click', closeSheet));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  document.getElementById('addProfileBtn').addEventListener('click', addProfileFromInput);

  /* ---------------- backup & restore (every profile on this device) ---------------- */
  function dataStatus(msg, isError){
    const el = document.getElementById('dataStatus');
    el.textContent = msg;
    el.classList.toggle('is-error', !!isError);
  }
  function downloadBackup(){
    flushPending();
    try {
      const blob = new Blob([JSON.stringify(Store.collect(), null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pats-hyrox-backup-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      Store.write(BACKUP_KEY, new Date().toISOString());
      renderBackupAge();
      dataStatus('Backup made. Look in your downloads for pats-hyrox-backup-' + todayISO() + '.json.');
      toast('Backup made. It\'s in your downloads.');
    } catch(e){
      dataStatus('Could not create the backup file on this browser.', true);
      toast('Could not create the backup file on this browser.', { bad: true });
    }
  }
  function restoreFromText(text){
    const c = Store.check(text);
    if (c.error){ dataStatus(c.error, true); return false; }
    const names = c.profiles.map(p => p.name).join(', ');
    const when = c.obj.exportedAt && !isNaN(new Date(c.obj.exportedAt)) ? new Date(c.obj.exportedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'an unknown date';
    const size = `${c.days} day${c.days === 1 ? '' : 's'} ticked and ${c.logs} log entries`;
    if (!window.confirm(`Replace everything on this device with the backup from ${when}?\n\nIt holds ${names}: ${size}.`)){
      dataStatus('Restore cancelled. Nothing was changed.');
      return false;
    }
    const res = Store.replaceAll(c.obj.data);
    if (!res.ok){
      dataStatus(res.intact ? "The restore didn't fit in this browser's storage, so everything was put back as it was." : "The restore failed part-way. Keep your backup file and try again before training with the app.", true);
      return false;
    }
    dataStatus(`Restored ${names}: ${size}.`);
    boot();
    toast(`Backup from ${when} restored: ${size}.`, { ms: 15000, action: 'Undo', run: () => {
      const back = Store.replaceAll(res.before);
      boot();
      toast(back.ok ? 'Restore undone. Everything is as it was before.' : "Couldn't undo the restore.", { bad: !back.ok });
    } });
    return true;
  }
  document.getElementById('backupBtn').addEventListener('click', downloadBackup);
  document.getElementById('restoreBtn').addEventListener('click', () => document.getElementById('restoreInput').click());
  document.getElementById('restoreInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { restoreFromText(String(reader.result)); e.target.value = ''; };
    reader.onerror = () => dataStatus('Could not read that file.', true);
    reader.readAsText(file);
  });

  /* ---------------- install to home screen + offline ---------------- */
  const INSTALL_DISMISSED_KEY = 'hyroxInstallDismissed_v1';
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    let dismissed = false;
    dismissed = Store.raw(INSTALL_DISMISSED_KEY) === '1';
    if (!dismissed) document.getElementById('installBanner').hidden = false;
  });
  window.addEventListener('appinstalled', () => { document.getElementById('installBanner').hidden = true; });
  document.getElementById('installBtn').addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch(err){}
    installPrompt = null;
    document.getElementById('installBanner').hidden = true;
  });
  document.getElementById('installDismiss').addEventListener('click', () => {
    Store.write(INSTALL_DISMISSED_KEY, '1');
    document.getElementById('installBanner').hidden = true;
  });
  // The saved copy opens straight away. A new version downloads in the background,
  // is checked file by file, and then waits until "Update" is tapped.
  let swReg = null, reloading = false, lastCheck = 0;
  const build = window.HYROX_BUILD;
  function askBuild(worker){
    return new Promise(res => {
      const ch = new MessageChannel();
      ch.port1.onmessage = e => res(e.data);
      setTimeout(() => res(null), 2000);
      worker.postMessage({ type: 'build' }, [ch.port2]);
    });
  }
  async function onWaiting(worker){
    if (!worker) return;
    if (await askBuild(worker) === build){ worker.postMessage({ type: 'activate' }); return; }   // same version as this page: just switch over
    const bar = document.getElementById('updateBar');
    bar.hidden = false;
    document.getElementById('updateBtn').onclick = () => {
      flushPending();
      reloading = true;
      worker.postMessage({ type: 'activate' });
      setTimeout(() => location.reload(), 4000);
    };
  }
  function checkForUpdate(){
    if (!swReg || Date.now() - lastCheck < 600000) return;
    lastCheck = Date.now();
    swReg.update().catch(() => {});
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
        swReg = reg; lastCheck = Date.now();
        if (reg.waiting && navigator.serviceWorker.controller) onWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) onWaiting(w); });
        });
      }).catch(() => {});
    });
  }
  // Ask the browser not to clear this site's data when the phone runs low on space.
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch(e){}
  document.getElementById('newProfileName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addProfileFromInput();
  });

  window.HYROX_BOOT = boot;      // started by index.html once every file has been checked
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['app'] = 'v19'; /* end hyrox v19 */
