/* =====================================================================
   STORE — every read and write of saved data goes through here.
   - A write reports whether it really worked, so "Saved" is never a guess.
   - If something saved can't be read, the damaged text is copied aside
     before anything is allowed to replace it.
   - Backups and restores: a file is checked in full before it is used, and
     a restore that fails part-way puts everything back as it was.
   ===================================================================== */
const Store = (function(){
  "use strict";
  const PREFIX = 'hyrox', DAMAGED = 'hyroxDamaged_v1::', APP = 'hyrox-daily', PROFILES = 'hyroxProfiles_v1';
  const OBJECTS = ['hyroxProgress_v1', 'hyroxRaceTimes_v1', 'hyroxDayOrder_v1', 'hyroxExerciseLog_v1', 'hyroxHoliday_v1', 'hyroxOwn_v1', 'hyroxFuelSettings_v1', 'hyroxOrderSig_v1', 'hyroxSim_v1', 'hyroxMoves_v1', 'hyroxWatch_v1'];
  const LISTS = [PROFILES, 'hyroxRunLog_v1'];
  let failHandler = () => {}, damageHandler = () => {};
  const seen = {}, blocked = {};

  function raw(key){ try { return localStorage.getItem(key); } catch(e){ return null; } }
  function write(key, value){
    try {
      if (blocked[key]) throw new Error('damaged data not copied yet');
      localStorage.setItem(key, value);
      if (localStorage.getItem(key) !== value) throw new Error('not stored');
      return true;
    } catch(e){ failHandler(key); return false; }
  }
  function writeJSON(key, v){ return write(key, JSON.stringify(v)); }
  function remove(key){ try { localStorage.removeItem(key); return true; } catch(e){ return false; } }

  // Copy unreadable data aside, once, before it can be overwritten.
  function setAside(key, text){
    if (seen[key] === text) return;
    seen[key] = text;
    let name = DAMAGED + key, i = 2;
    while (raw(name) !== null && raw(name) !== text) name = `${DAMAGED}${key}::${i++}`;
    try { localStorage.setItem(name, text); delete blocked[key]; } catch(e){ blocked[key] = true; }
    damageHandler(key);
  }
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function read(key, ok, empty){
    const text = raw(key);
    if (text === null || text === '') return empty();
    try { const v = JSON.parse(text); if (ok(v)) return v; } catch(e){}
    setAside(key, text);
    return empty();
  }
  function readObj(key){ return read(key, isObj, () => ({})); }
  function readList(key){ return read(key, Array.isArray, () => []); }

  function keys(){
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.startsWith(PREFIX)) out.push(k); } } catch(e){}
    return out;
  }
  function snapshot(){ const s = {}; keys().forEach(k => { s[k] = raw(k); }); return s; }

  /* ---------------- backup ---------------- */
  function kindOf(key){
    const base = key.split('::')[0];
    return OBJECTS.includes(base) ? 'obj' : LISTS.includes(base) ? 'list' : null;
  }
  function readable(key, text){
    const kind = kindOf(key);
    if (!kind) return true;
    try { const v = JSON.parse(text); return kind === 'obj' ? isObj(v) : Array.isArray(v); } catch(e){ return false; }
  }
  function collect(){
    const data = {};
    keys().forEach(k => { const t = raw(k); data[readable(k, t) ? k : DAMAGED + k] = t; });
    return { app: APP, version: 1, exportedAt: new Date().toISOString(), data };
  }
  function check(text){
    const damaged = { error: 'That backup file looks damaged. Nothing was changed.' };
    let obj;
    try { obj = JSON.parse(text); } catch(e){ return { error: "That file isn't a Pats Hyrox App backup, or it didn't download fully. Nothing was changed." }; }
    if (!isObj(obj) || obj.app !== APP || !isObj(obj.data)) return { error: "That file isn't a Pats Hyrox App backup. Nothing was changed." };
    const ks = Object.keys(obj.data);
    if (!ks.length || ks.some(k => !k.startsWith(PREFIX) || typeof obj.data[k] !== 'string' || !readable(k, obj.data[k]))) return damaged;
    let profiles;
    try { profiles = JSON.parse(obj.data[PROFILES] || '[]'); } catch(e){ return damaged; }
    if (!profiles.length || profiles.some(p => !isObj(p) || typeof p.id !== 'string' || typeof p.name !== 'string')) return { error: 'There are no profiles in that backup. Nothing was changed.' };
    let logs = 0, days = 0;
    ks.forEach(k => {
      if (k.startsWith('hyroxExerciseLog_v1')) Object.values(JSON.parse(obj.data[k])).forEach(l => { if (Array.isArray(l)) logs += l.length; });
      if (k.startsWith('hyroxProgress_v1')) days += Object.values(JSON.parse(obj.data[k])).filter(d => d && Object.values(d).some(Boolean)).length;
    });
    return { obj, profiles, logs, days };
  }
  // Writes the new data first and only then drops what's left over. Any failure rolls back.
  function replaceAll(data){
    const before = snapshot();
    try {
      Object.keys(data).forEach(k => { localStorage.setItem(k, data[k]); if (localStorage.getItem(k) !== data[k]) throw new Error('not stored'); });
      Object.keys(before).forEach(k => { if (!(k in data)) localStorage.removeItem(k); });
      Object.keys(seen).forEach(k => { delete seen[k]; });
      Object.keys(blocked).forEach(k => { delete blocked[k]; });
      return { ok: true, before };
    } catch(e){
      try {
        Object.keys(data).forEach(k => { if (!(k in before)) localStorage.removeItem(k); });
        Object.keys(before).forEach(k => localStorage.setItem(k, before[k]));
      } catch(err){}
      const intact = Object.keys(before).every(k => raw(k) === before[k]);
      return { ok: false, intact };
    }
  }

  return { raw, write, writeJSON, remove, readObj, readList, keys, collect, check, replaceAll, isObj, PROFILES, DAMAGED,
    onFail: f => { failHandler = f; }, onDamage: f => { damageHandler = f; } };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['store'] = 'v19'; /* end hyrox v19 */
