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
    [STORAGE_KEY, RACE_TIME_KEY, DAYORDER_KEY, EXLOG_KEY, HOLIDAY_KEY, OWN_KEY, RUNS_KEY, ORDER_SIG_KEY].forEach(base => Store.remove(nsKey(base, id)));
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
    return perm[pos] !== pos;
  }
  function performSwap(dateA, dateB){
    const week = weekOf(dateA);
    const weekStart = week.days[0].date;
    const posA = posInWeek(dateA);
    const posB = posInWeek(dateB);
    const perm = getWeekOrder(weekStart).slice();
    const tmp = perm[posA]; perm[posA] = perm[posB]; perm[posB] = tmp;
    setWeekOrder(weekStart, perm);

    // completion state follows the content it belongs to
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
      performSwap(week.days[i].date, week.days[j].date);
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
  function formatEntryValue(field, entry){
    const v = entry ? entry[field.key] : null;
    if (!v) return null;
    if (isDuration(field)){ const secs = parseLooseTime(v); return secs ? TimeBox.format(secs) : v; }
    return `${v}${field.unit || ''}`;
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
  let swapPanelOpen = false;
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
  Store.onFail(() => toast("That wasn't saved. This phone's storage for the app is full or blocked. Tap Switch, then Back up to a file.", { bad: true }));
  Store.onDamage(() => toast("Some saved data couldn't be read. A copy has been kept. Restoring your latest backup should fix it.", { bad: true, ms: 15000 }));

  /* ---------------- anything still being typed ---------------- */
  // Each open log row registers a save here. It runs before the screen changes and
  // when the app is hidden or closed, always against the day the row was drawn for.
  const pending = new Set();
  function flushPending(){ [...pending].forEach(fn => { pending.delete(fn); try { fn(); } catch(e){} }); }
  function goTo(iso){ flushPending(); viewDate = clampISO(iso); swapPanelOpen = false; ownEditing = false; renderAll(); }

  /* ---------------- modules (Fuel, Mobility) share these helpers ---------------- */
  const CTX = { nsKey, todayISO, fromISO, toISO, addDays, fmtShort, escapeHtml, getContentFor, loadExerciseLog, occurrence, getEntryOn, toNumber, toast, races: () => RACES,
    readObj: base => Store.readObj(nsKey(base)), readList: base => Store.readList(nsKey(base)), writeObj: (base, v) => Store.writeJSON(nsKey(base), v), openSheet: (t, m, h) => openSheet(t, m, h) };
  FuelUI.init(CTX);
  MobilityUI.init(CTX);
  TargetsUI.init(Object.assign({ isChecked, loadRaceTimes, onChange: () => renderRunWeek() }, CTX));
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
    document.getElementById('todayBtn').hidden = (name !== 'plan');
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
    document.getElementById('activeProfileName').textContent = active ? active.name : '';
    shownToday = todayISO();
    viewDate = clampISO(shownToday);
    swapPanelOpen = false; ownEditing = false;
    const moved = repairNovemberMove();
    const news = [moved ? `${moved} logs from your sled session are now on Thursday 26 November, with their ticks.` : '', dropStaleMoves()].filter(Boolean);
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

  function renderPhaseCard(){
    const week = weekOf(viewDate);
    const phaseObj = PROGRAM.phases.find(p => p.weeks.includes(week.weekNum));
    const weekPosInPhase = phaseObj.weeks.indexOf(week.weekNum) + 1;

    document.getElementById('phaseName').textContent = phaseObj.name;
    document.getElementById('phaseWeek').textContent = `Week ${week.weekNum} / ${PROGRAM.weeks.length} · Phase wk ${weekPosInPhase}/${phaseObj.weeks.length}`;

    const flatIdx = FLAT_DATES.indexOf(viewDate);
    const pct = ((flatIdx+1) / FLAT_DATES.length) * 100;
    document.getElementById('phaseBarFill').style.width = pct.toFixed(1) + '%';

    const real = todayISO();
    let countdown;
    const nextRace = RACES.find(r => real <= r.date);
    if (nextRace){
      const d = Math.round((fromISO(nextRace.date) - fromISO(real)) / 86400000);
      const name = nextRace.short || nextRace.city || nextRace.label;
      countdown = d === 0 ? `${name.toUpperCase()} IS TODAY` : `${d} day${d===1?'':'s'} to ${name}`;
    } else {
      countdown = 'Season complete';
    }
    document.getElementById('raceCountdown').textContent = countdown;

    // This week: training days done vs planned (rest days don't count).
    const trainDays = week.days.filter(d => getContentFor(d.date).sessionType !== 'rest' && !isHoliday(d.date));
    const doneDays = trainDays.filter(d => isDayComplete(d.date)).length;
    document.getElementById('adherenceStat').textContent = `${isThisWeek(week) ? 'This week' : 'Week of ' + shortDay(week.days[0].date)}: ${doneDays} / ${trainDays.length} sessions`;
  }

  function isThisWeek(week){ const t = todayISO(); return week.days[0].date <= t && week.days[6].date >= t; }

  function renderWeekRail(){
    const week = weekOf(viewDate);
    const rail = document.getElementById('weekRail');
    rail.innerHTML = '';
    const real = todayISO();
    week.days.forEach(slot => {
      const realDate = slot.date;                 // calendar date never moves
      const content = getContentFor(realDate);     // may be swapped-in content
      const pct = dayCompletionPct(realDate);
      const done = pct === 100;
      const partial = pct > 0 && pct < 100;
      const onHoliday = isHoliday(realDate);
      const btn = document.createElement('button');
      btn.className = `week-dot type-${content.sessionType} ${done?'done':''} ${partial?'partial':''} ${onHoliday?'holiday':''} ${realDate===real?'is-today':''} ${realDate===viewDate?'is-viewing':''}`;
      if (partial) btn.style.setProperty('--pct', pct + '%');
      btn.innerHTML = `<span class="wd-letter">${slot.dayName.slice(0,3)}</span><span class="wd-ring">${onHoliday ? '⛱' : fromISO(realDate).getDate()}</span><span class="wd-flag">${realDate===real ? 'Today' : ''}</span>`;
      if (realDate === viewDate) btn.setAttribute('aria-current', 'date');
      btn.setAttribute('aria-label', `${slot.dayName} ${fmtShort(realDate)}${onHoliday?' - holiday mode':(done?' - complete':'')}`);
      btn.addEventListener('click', () => goTo(realDate));
      rail.appendChild(btn);
    });
  }

  // Instructions are stored one per line. Lines that start "Label: ..." get
  // the label picked out so a session reads like a recipe.
  function detailHTML(text, cls){
    const t = T(text);
    if (!t) return '';
    // One instruction per line. Plan text written as sentences is split at
    // sentence ends and semicolons, so "Round 1: ... Round 2: ..." reads as steps.
    let rows = t.split('\n').filter(Boolean);
    if (rows.length === 1) rows = splitSentences(rows[0]);
    if (rows.length === 1 && !/^[A-Z][A-Za-z -]{1,14}: /.test(rows[0])) return `<div class="${cls || 'station-detail'}">${escapeHtml(rows[0])}</div>`;
    return `<ul class="${cls || 'station-detail'} steps">${rows.map(r => {
      const m = /^([A-Z][A-Za-z0-9 -]{1,14}): (.*)$/.exec(r);
      return m ? `<li><b>${escapeHtml(m[1])}:</b> ${escapeHtml(m[2])}</li>` : `<li>${escapeHtml(r)}</li>`;
    }).join('')}</ul>`;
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

  function logInputHTML(block, dateStr, n){
    n = n || 0;
    if (!block.log || !block.log.fields || !block.log.fields.length) return '';
    const fields = block.log.fields;
    const prev = getMostRecentEntry(block.name, dateStr, n);
    const saved = getEntryOn(block.name, dateStr, n);
    const current = saved || {};

    const prevParts = fields.map(f => formatEntryValue(f, prev)).filter(Boolean);
    const prevText = prevParts.length
      ? `Last: <b>${escapeHtml(prevParts.join(' / '))}</b> (${fmtShort(prev.date)})`
      : 'No previous log yet';

    const inputs = fields.filter(f => !isDuration(f)).map(f => `
      <span class="log-field">
        <input class="log-input" data-logfield="${f.key}" type="text" inputmode="${f.inputmode || 'text'}"
               placeholder="${escapeHtml(f.placeholder || '')}" value="${escapeHtml(current[f.key] || '')}" aria-label="${escapeHtml(block.name + (n ? ' ' + n : '') + ' ' + f.label)}" autocomplete="off">
        <span class="log-field-label">${escapeHtml(f.label)}</span>
      </span>`).join('');
    const hasDistance = fields.some(f => f.key === 'distance');
    const durations = fields.filter(isDuration).map(f => {
      const raw = current[f.key] || '';
      const secs = parseLooseTime(raw);
      const keepRaw = raw && !secs;
      return `
      <div class="log-duration"><span class="log-dur-label">${escapeHtml(f.label)}</span>${TimeBox.html(f.key, secs, { parts: f.parts || (hasDistance ? 'hms' : 'ms'), label: block.name + ' ' + f.label })
        .replace('class="tbox', keepRaw ? `data-raw="${escapeHtml(raw)}" class="tbox` : 'class="tbox')}
        ${keepRaw ? `<span class="log-raw">Saved as "${escapeHtml(raw)}"</span>` : ''}</div>`;
    }).join('');
    const histCount = new Set(getExerciseHistory(block.name).map(e => e.date)).size;

    return `<div class="log-row" data-logname="${escapeHtml(block.name)}" data-logn="${n}">
      <span class="log-prev">${prevText}</span>
      ${inputs ? `<span class="log-inputs">${inputs}</span>` : ''}
      ${durations}
      <span class="log-foot"><span class="log-saved" aria-live="polite"></span><button class="log-clear" type="button" ${saved ? '' : 'hidden'}>Clear</button>${histCount >= 2 ? `<button class="log-progress" data-progress="${escapeHtml(block.name)}">Progress ›</button>` : ''}</span>
    </div>`;
  }

  function stationHTML(content, dateStr, idx){
    const b = content.blocks[idx];
    const checked = isChecked(dateStr, idx);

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

    const videoLink = b.videoQuery
      ? `<a class="station-video" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(b.videoQuery)}">Watch a demo ↗</a>`
      : '';

    return `
      <div class="station ${checked?'checked':''}" data-idx="${idx}">
        <div class="station-line"></div>
        <button class="station-node" aria-label="Mark ${b.name} done" data-toggle="${idx}">
          ${PICTOGRAMS[b.pattern] || PICTOGRAMS['core']}
          <span class="p-check">✓</span>
        </button>
        <div class="station-body">
          <div class="station-name">${b.name}</div>
          ${b.prescription ? `<div class="station-prescription">${T(b.prescription)}</div>` : ''}
          ${detailHTML(b.detail)}
          ${b.cue ? `<div class="station-cue">${escapeHtml(T(b.cue))}</div>` : ''}
          ${videoLink}
          ${MobilityUI.routineForBlock(b.name) ? `<button class="routine-link" data-routine="${MobilityUI.routineForBlock(b.name)}">Show the moves ›</button>` : ''}
          ${logInputHTML(b, dateStr, occurrence(content, idx))}
        </div>
      </div>`;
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
        <button class="race-complete-btn ${checked?'done':''}" id="raceCompleteBtn" data-toggle="${idx}">
          ${checked ? '✓ Race Logged' : 'Mark Race Complete'}
        </button>
      </div>`;
  }

  function renderSwapUI(){
    const week = weekOf(viewDate);
    const btn = document.getElementById('swapToggleBtn');
    const lockedNote = document.getElementById('swapLockedNote');
    document.getElementById('swapPanel').hidden = true;
    if (!weekAllowsSwap(week)){
      btn.hidden = true;
      lockedNote.hidden = false;
      return;
    }
    lockedNote.hidden = true;
    btn.hidden = false;
    btn.textContent = '⇄ Move sessions around this week';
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
        <button class="today-btn" id="rrDone">Done</button>
      </div>`;
  }
  function openRearrange(opener){
    rrSelected = null;
    const week = weekOf(viewDate);
    openSheet('Move sessions around', `Week ${week.weekNum} · ${week.dateRange}. Ticks and logs move with their session.`, rearrangeHTML(week), opener);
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
      const fmt = v => dur ? TimeBox.format(v) : `${Math.round(v * 10) / 10}${f.unit || ''}`;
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
      slot.innerHTML = `<div class="own-banner"><span class="own-tick">✓</span><div><b>Own session - counted as done</b>${own.note ? `<span>${escapeHtml(own.note)}</span>` : ''}</div><button class="ac-change" id="ownUndo">Undo</button></div>`;
      slot.querySelector('#ownUndo').addEventListener('click', () => { setOwnSession(viewDate, null); renderAll(); });
    } else if (ownEditing){
      slot.innerHTML = `<div class="own-panel">
        <label for="ownNote">What did you do instead? <small>(optional)</small></label>
        <input id="ownNote" type="text" maxlength="100" placeholder="e.g. 45 min spin class, my usual leg day">
        <div class="own-actions"><button class="ghost-btn" id="ownCancel">Cancel</button><button class="today-btn" id="ownSave">Count today as done</button></div>
      </div>`;
      slot.querySelector('#ownCancel').addEventListener('click', () => { ownEditing = false; renderOwnUI(content); });
      slot.querySelector('#ownSave').addEventListener('click', () => { setOwnSession(viewDate, slot.querySelector('#ownNote').value.trim()); ownEditing = false; renderAll(); });
      slot.querySelector('#ownNote').focus();
    } else {
      slot.innerHTML = `<button class="own-btn" id="ownBtn">Doing my own session today instead</button>`;
      slot.querySelector('#ownBtn').addEventListener('click', () => { ownEditing = true; renderOwnUI(content); });
    }
  }

  function renderHolidayUI(){
    const content = getContentFor(viewDate);
    const row = document.getElementById('holidayRow');
    const btn = document.getElementById('holidayToggleBtn');
    const panel = document.getElementById('holidayPanel');
    const reasonInput = document.getElementById('holidayReasonInput');

    if (content.sessionType === 'race'){
      row.hidden = true;
      panel.hidden = true;
      return;
    }
    row.hidden = false;
    const onHoliday = isHoliday(viewDate);
    btn.textContent = onHoliday ? '✕ Undo Holiday Mode' : '🏖 Mark as Holiday Mode';
    btn.classList.toggle('active', onHoliday);
    panel.hidden = !onHoliday;
    reasonInput.value = onHoliday ? getHolidayReason(viewDate) : '';
  }

  function renderDay(){
    const slot = DAY_INDEX[viewDate].day;       // fixed calendar info (weekday name)
    const content = getContentFor(viewDate);    // swap-aware content

    document.getElementById('dhName').textContent = slot.dayName;
    document.getElementById('dhDate').textContent = fmtShort(viewDate);

    document.getElementById('prevDayBtn').disabled = viewDate <= PROGRAM_START;
    document.getElementById('nextDayBtn').disabled = viewDate >= PROGRAM_END;

    const card = document.getElementById('sessionCard');
    card.className = `session-card type-${content.sessionType}`;
    card.style.setProperty('--session-accent', accentVar(content.sessionType));

    document.getElementById('sessionTag').className = `session-tag type-${content.sessionType}`;
    document.getElementById('sessionTag').textContent =
      { gym:'Gym', run:'Run', rest:'Rest', race:'Race Day' }[content.sessionType];
    document.getElementById('swappedBadge').hidden = !isSwapped(viewDate);
    document.getElementById('sessionTitle').textContent = content.title;
    document.getElementById('sessionSubtitle').textContent = content.subtitle || '';

    const links = document.getElementById('sessionLinks');
    const linkDefs = {
      run: [['runWarmup', 'Before: run warm-up · 6 min'], ['cooldown', 'After: cool-down · 10 min']],
      race: [{ metrix: ['raceWarmupMetrix', 'METRIX warm-up · 15 min'], half: ['raceWarmupHalf', 'Half marathon warm-up · 10 min'] }[raceKind(viewDate)] || ['raceWarmup', 'Race-day warm-up · 15 min']],
    }[content.sessionType] || [];
    links.innerHTML = linkDefs.map(([k, label]) => `<button class="routine-link pill" data-routine="${k}">${label} ›</button>`).join('')
      + (content.sessionType === 'race' ? `<button class="routine-link pill" data-open-fuel="1">Race-day fuel timeline ›</button>` : '');
    links.hidden = !links.innerHTML;

    const fuelSlot = document.getElementById('fuelToday');
    fuelSlot.innerHTML = FuelUI.todayCardHTML(viewDate);

    const rail = document.getElementById('stationRail');
    if (content.sessionType === 'rest'){
      rail.innerHTML = restBlockHTML(content, viewDate);
    } else if (content.sessionType === 'race'){
      rail.innerHTML = raceBlockHTML(content, viewDate);
    } else {
      rail.innerHTML = content.blocks.map((b,i) => stationHTML(content, viewDate, i)).join('');
    }

    const day = viewDate;                        // everything below saves to the day it was drawn for
    rail.querySelectorAll('[data-toggle]').forEach(elm => {
      elm.addEventListener('click', () => {
        flushPending();
        toggleChecked(day, Number(elm.getAttribute('data-toggle')));
        renderAll();
      });
    });
    rail.querySelectorAll('.log-row').forEach(row => wireLogRow(row, day));
    rail.querySelectorAll('[data-progress]').forEach(btn => btn.addEventListener('click', () => openProgress(btn.getAttribute('data-progress'), btn)));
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
    [rail, links].forEach(scope => scope.querySelectorAll('[data-routine]').forEach(btn => {
      btn.addEventListener('click', () => openRoutine(btn.getAttribute('data-routine'), btn));
    }));
    const fuelBtns = [...fuelSlot.querySelectorAll('[data-fuel-race]'), ...links.querySelectorAll('[data-open-fuel]')];
    fuelBtns.forEach(btn => btn.addEventListener('click', () => {
      const hit = FuelUI.raceWindowFor(viewDate);
      showTab('fuel', hit ? { raceId: hit.race.id, offset: hit.offset } : {});
    }));

    renderOwnUI(content);
    renderSwapUI();
    renderHolidayUI();
  }

  function say(el, msg, bad){
    if (!el) return;
    el.textContent = msg; el.classList.toggle('is-bad', !!bad);
    clearTimeout(el._t);
    if (msg && !bad) el._t = setTimeout(() => { el.textContent = ''; }, 1800);
  }
  // One exercise's boxes. Saves as you type (after a short pause), again when you
  // leave a box, and again if the app is closed. Something out of range is
  // flagged and left out; whatever was saved before stays.
  function wireLogRow(row, day){
    const name = row.getAttribute('data-logname'), n = +row.getAttribute('data-logn') || 0;
    const inputs = [...row.querySelectorAll('.log-input')], boxes = [...row.querySelectorAll('.tbox')];
    const status = row.querySelector('.log-saved'), clear = row.querySelector('.log-clear');
    let timer = null, dead = false;
    const commit = final => {
      if (dead) return;
      const old = getEntryOn(name, day, n), keep = k => (old && old[k]) || '';
      const values = {}, errors = [];
      inputs.forEach(inp => {
        const k = inp.getAttribute('data-logfield');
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
        values[k] = secs ? TimeBox.format(secs) : (box.getAttribute('data-raw') || '');
      });
      if (toNumber(values.z2) > toNumber(values.mins)){
        errors.push("Zone 2 minutes can't be more than the total time"); values.z2 = keep('z2');
        const z = inputs.find(i => i.getAttribute('data-logfield') === 'z2'); if (z) z.classList.add('is-bad');
        if (toNumber(values.z2) > toNumber(values.mins)) values.z2 = '';
      }
      if (errors.length && !final) return;              // still typing - wait before complaining
      const entry = Object.assign({}, old || {}, values);
      const filled = Object.keys(entry).some(k => k !== 'date' && k !== 'n' && entry[k] !== '' && entry[k] !== undefined);
      const same = old ? Object.keys(values).every(k => (old[k] || '') === values[k]) : !filled;
      let ok = true;
      if (!same){
        if (!filled && !final) return;
        ok = putExerciseEntry(name, day, n, filled ? entry : null);
        clear.hidden = ok ? !filled : clear.hidden;
        renderRunWeek();
      }
      if (!ok) say(status, 'Not saved', true);
      else if (errors.length) say(status, errors[0] + '. Not saved.', true);
      else if (!same) say(status, filled ? 'Saved ✓' : 'Cleared');
      else if (status.classList.contains('is-bad')) say(status, '');
    };
    const finish = () => { clearTimeout(timer); pending.delete(finish); commit(true); };
    const edit = () => { pending.add(finish); clearTimeout(timer); timer = setTimeout(() => commit(false), 600); };
    inputs.forEach(inp => { inp.addEventListener('input', edit); inp.addEventListener('change', finish); });
    TimeBox.wire(row, finish, edit);
    clear.addEventListener('click', () => {
      clearTimeout(timer); pending.delete(finish);
      const old = getEntryOn(name, day, n);
      dead = true;
      if (old && !putExerciseEntry(name, day, n, null)){ dead = false; return; }
      renderAll();
      if (old) toast(`${name} entry cleared.`, { action: 'Undo', run: () => { putExerciseEntry(name, day, n, old); renderAll(); } });
    });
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
    renderPhaseCard();
    renderWeekRail();
    renderDay();
    renderRunWeek();
    renderFooter();
  }

  /* ---------------- events ---------------- */
  document.getElementById('prevDayBtn').addEventListener('click', () => goTo(addDays(viewDate, -1)));
  document.getElementById('nextDayBtn').addEventListener('click', () => goTo(addDays(viewDate, 1)));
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
    if (wasToday){ if (!document.getElementById('sheet').hidden) closeSheet(); viewDate = clampISO(now); ownEditing = false; }
    if (currentTab === 'plan') renderAll(); else showTab(currentTab);
  }
  setInterval(checkNewDay, 30000);
  window.addEventListener('focus', checkNewDay);
  window.addEventListener('pageshow', checkNewDay);
  window.addEventListener('pagehide', flushPending);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPending();
    else { if (document.activeElement && document.activeElement.blur && todayISO() !== shownToday) document.activeElement.blur(); checkNewDay(); checkForUpdate(); }
  });
  document.getElementById('swapToggleBtn').addEventListener('click', (e) => openRearrange(e.currentTarget));
  document.getElementById('switchProfileBtn').addEventListener('click', () => {
    closeSheet();
    showProfileScreen();
  });
  document.getElementById('holidayToggleBtn').addEventListener('click', () => {
    setHoliday(viewDate, !isHoliday(viewDate), getHolidayReason(viewDate));
    renderAll();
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
      a.download = `hyrox-daily-backup-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      Store.write(BACKUP_KEY, new Date().toISOString());
      renderBackupAge();
      dataStatus('Backup made. Look in your downloads for hyrox-daily-backup-' + todayISO() + '.json.');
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

(window.HYROX_FILES = window.HYROX_FILES || {})['app'] = 'v8'; /* end hyrox v8 */
