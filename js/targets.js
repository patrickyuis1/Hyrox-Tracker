/* =====================================================================
   TARGETS — race calendar, HR zones, pace targets, weekly running and
   race comparison. Also the "This week's running" card on the Plan tab.
   Weekly targets come from the plan (km on each block); what you've done
   comes from run logs, ticked sessions and runs added by hand.
   ===================================================================== */
const TargetsUI = (function(){
  "use strict";
  const RUNS_KEY = 'hyroxRunLog_v1';
  const A = PROGRAM.athlete;
  let ctx = null, onChange = null;

  function init(c){ ctx = c; onChange = c.onChange; }
  const esc = s => ctx.escapeHtml(s);
  const num = v => ctx.toNumber(v) || 0;
  const known = v => { const n = ctx.toNumber(v); return isNaN(n) ? null : n; };      // null = not logged; 0 is a real answer
  const r1 = v => (Math.round(v * 10) / 10).toString();
  const sd = iso => ctx.fromISO(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const wd = iso => ctx.fromISO(iso).toLocaleDateString('en-GB', { weekday: 'short' });

  /* ---------------- runs added by hand ---------------- */
  function loadRuns(){ return ctx.readList(RUNS_KEY).filter(r => r && typeof r.date === 'string'); }
  function saveRuns(r){ return ctx.writeObj(RUNS_KEY, r); }

  function zoneOf(hr){
    if (!hr) return null;
    if (hr < A.zones[0].lo) return 'below Z1';
    const z = A.zones.find(x => hr < x.hi);
    return z ? z.z : 'Z5';
  }

  /* ---------------- what's been run in a week ---------------- */
  // Logged distance wins; a ticked block without a distance counts as planned.
  function weekRuns(week){
    const log = ctx.loadExerciseLog();
    const out = [];
    week.days.forEach(slot => {
      const c = ctx.getContentFor(slot.date);
      if (c.sessionType !== 'race') c.blocks.forEach((b, i) => {
        const e = b.log && log[b.name] ? ctx.getEntryOn(b.name, slot.date, ctx.occurrence(c, i)) : null;
        const km = e ? num(e.distance) : 0;
        const road = e && e.surface ? e.surface === 'road' : !!b.road;      // what you said beats what was planned
        const planned = !km && b.km && ctx.isChecked(slot.date, i);      // done, but the distance was left blank
        if (km){
          out.push({ date: slot.date, name: b.name, km, mins: num(e.mins), z2: known(e.z2), hr: num(e.hr), road, easy: /^(Easy|Long) Aerobic Run$/.test(b.name) && !b.hardKm });
        } else if (planned){
          out.push({ date: slot.date, name: b.name, km: b.km, mins: e ? num(e.mins) : 0, z2: e ? known(e.z2) : null, hr: e ? num(e.hr) : 0, road, easy: /^(Easy|Long) Aerobic Run$/.test(b.name) && !b.hardKm, planned: true });
        }
      });
    });
    const from = week.days[0].date, to = week.days[6].date;
    loadRuns().filter(r => r.date >= from && r.date <= to).forEach(r => out.push({
      date: r.date, name: r.surface === 'road' ? 'Road run' : 'Treadmill run', km: num(r.km), mins: num(r.mins), z2: known(r.z2), hr: num(r.hr), road: r.surface === 'road', id: r.id }));
    return out.sort((a, b) => a.date < b.date ? -1 : (a.date > b.date ? 1 : 0));
  }
  // Easy running is anything at 150 bpm or below on average; otherwise the
  // Zone 2 minutes you logged. null = not enough logged to say.
  function easyMins(r){
    if (r.mins && r.hr && r.hr <= 150) return r.mins;
    if (r.z2 === null) return null;
    return r.mins ? Math.min(r.z2, r.mins) : r.z2;
  }
  function totals(runs){
    const timed = runs.filter(r => r.mins && easyMins(r) !== null);      // a run with 0 easy minutes counts, and drags the share down
    const m = timed.reduce((s, r) => s + r.mins, 0), z = timed.reduce((s, r) => s + easyMins(r), 0);
    return { km: runs.reduce((s, r) => s + r.km, 0), easy: runs.reduce((s, r) => s + (easyMins(r) || 0), 0), share: m ? Math.round(z / m * 100) : null, road: runs.some(r => r.road) };
  }

  /* ---------------- card on the Plan tab ---------------- */
  function ringHTML(done, target){
    const c = 2 * Math.PI * 46, p = target ? Math.min(1, done / target) : 0;
    return `<svg class="rw-ring" viewBox="0 0 112 112" role="img" aria-label="${r1(done)} of ${r1(target)} km"><circle cx="56" cy="56" r="46"/>${p ? `<circle class="is-on" cx="56" cy="56" r="46" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 56 56)"/>` : ''}<text class="rw-big" x="56" y="60" text-anchor="middle">${r1(done)}</text><text class="rw-of" x="56" y="78" text-anchor="middle">of ${r1(target)} km</text></svg>`;
  }
  function weekCardHTML(week, isNow){
    const t = week.runTarget;
    if (!t) return '';
    const runs = weekRuns(week), s = totals(runs);
    // days marked as holiday come off the week's target
    let offKm = 0, offHard = 0, hardDone = 0, road = null, longest = null;
    week.days.forEach(slot => {
      const c = ctx.getContentFor(slot.date), hol = ctx.isHoliday(slot.date);
      c.blocks.forEach((b, i) => {
        if (c.sessionType === 'race') return;
        if (hol){ offKm += b.km || 0; offHard += b.hardKm || 0; return; }
        if (b.hardKm && ctx.isChecked(slot.date, i)) hardDone += b.hardKm;
        if (b.road && !road) road = slot.date;
        if (b.km && (!longest || b.km > longest.km)) longest = { km: b.km, date: slot.date };
      });
    });
    const km = Math.max(0, Math.round((t.km - offKm) * 10) / 10);
    const easyTarget = t.km ? Math.round(t.z2Min * km / t.km) : 0;
    const hardTarget = Math.max(0, Math.round((t.hardKm - offHard) * 10) / 10);
    const hot = runs.filter(r => (r.easy || r.id) && r.hr >= 151).pop();
    const notes = [];
    if (offKm) notes.push(`${r1(offKm)} km taken off for holiday. Don't add it back onto other days.`);
    if (t.tag === 'sim') notes.push(`Simulation week: ${r1(t.hardKm)} of these km are at race effort, so the easy share dips this week only.`);
    if (t.tag === 'test') notes.push(`Time trial week: ${r1(t.hardKm)} of these km are the test, so the easy share dips this week only.`);
    if (t.tag === 'race') notes.push('Race week: the race itself is extra.');
    if (hot) notes.push(`${wd(hot.date)}'s run averaged ${hot.hr} bpm (${zoneOf(hot.hr)}). ${hot.easy ? 'Make the next easy one slower: cap it at 150.' : 'If it was meant to be easy, cap the next one at 150.'}`);
    const line = (l, v) => `<li><span>${l}</span><b>${v}</b></li>`;
    return `<section class="panel runweek">
      <div class="rw-head"><h2>${isNow ? "This week's running" : `Running, week of ${sd(week.days[0].date)}`}</h2><button type="button" class="rw-add" data-add-run>+ Add a run</button></div>
      <div class="rw-body">${ringHTML(s.km, km)}<ul>
        ${line('Easy minutes', `${Math.round(s.easy)} of ${easyTarget}`)}
        ${hardTarget ? line('Hard km', `${r1(hardDone)} of ${r1(hardTarget)}`) : ''}
        ${longest ? line('Longest planned', `${r1(longest.km)} km ${wd(longest.date)}`) : ''}
        ${road ? line('Road run', s.road ? '✓ Done' : `${wd(road)} ${sd(road)}`) : ''}
        ${line('Planned easy share', `${t.easyPct}%`)}</ul></div>
      ${notes.map(n => `<p class="rw-note">${esc(n)}</p>`).join('')}
    </section>`;
  }

  /* ---------------- add-a-run sheet ---------------- */
  function runSheetHTML(week, date){
    const mine = loadRuns().filter(r => r.date >= week.days[0].date && r.date <= week.days[6].date);
    return `<p class="rr-help">For runs that aren't in the plan. Runs you log inside a session already count, so don't add those again.</p>
      <div class="ar-form">
        <label>Day<select id="arDate">${week.days.filter(d => d.date <= ctx.todayISO() || d.date === date).map(d => `<option value="${d.date}" ${d.date === date ? 'selected' : ''}>${wd(d.date)} ${sd(d.date)}</option>`).join('')}</select></label>
        <label>Where<select id="arSurface"><option value="treadmill">Treadmill</option><option value="road">Road</option></select></label>
        <label>Distance (km)<input id="arKm" type="text" inputmode="decimal" placeholder="5.0"></label>
        <div class="ar-time"><span>Time</span>${TimeBox.html('arTime', null, { label: 'Run time' })}</div>
        <label>Avg HR<input id="arHr" type="text" inputmode="numeric" placeholder="142"></label>
        <label>Zone 2 min (optional)<input id="arZ2" type="text" inputmode="decimal" placeholder="135-150 bpm"></label>
      </div>
      <p class="ar-pace" id="arPace" aria-live="polite"></p>
      <p class="rr-help">On a treadmill, use the machine's distance. Your watch reads long indoors.</p>
      <p class="rr-status" id="arStatus" role="status"></p>
      <div class="rr-actions"><span></span><button class="hub-btn" id="arSave">Save run</button></div>
      ${mine.length ? `<ul class="ar-list">${mine.map(r => `<li><span>${wd(r.date)} · ${r.surface === 'road' ? 'Road' : 'Treadmill'} · ${r1(num(r.km))} km${num(r.mins) ? ` · ${TimeBox.format(Math.round(num(r.mins) * 60))} · ${TimeBox.format(Math.round(num(r.mins) * 60 / num(r.km)))}/km` : ''}${num(r.hr) ? ` · ${num(r.hr)} bpm` : ''}</span><button data-del-run="${r.id}" aria-label="Delete this run">×</button></li>`).join('')}</ul>` : ''}`;
  }
  function openRunSheet(week, date, opener){
    ctx.openSheet('Add a run', `Week of ${sd(week.days[0].date)}`, runSheetHTML(week, date), opener);
    const body = document.getElementById('sheetBody');
    const v = id => body.querySelector(id).value.trim();
    const box = body.querySelector('[data-tbox="arTime"]');
    const boxMins = () => { const secs = TimeBox.read(box); return secs ? Math.round(secs / 60 * 100) / 100 : 0; };
    const preview = () => { const km = num(v('#arKm')), m = boxMins(); body.querySelector('#arPace').textContent = km > 0 && m > 0 && TimeBox.valid(box) ? `Pace ${TimeBox.format(Math.round(m * 60 / km))}/km` : ''; };
    TimeBox.wire(box.parentNode, preview, preview);
    body.querySelector('#arKm').addEventListener('input', preview);
    body.querySelector('#arSave').addEventListener('click', () => {
      const km = num(v('#arKm')), mins = boxMins(), z2 = num(v('#arZ2')), hr = num(v('#arHr'));
      const st = body.querySelector('#arStatus');
      const bad = m => { st.textContent = m; st.classList.add('is-bad'); };
      const typed = id => v(id) !== '';
      if (!(km >= 0.2 && km <= 50)) return bad('Distance should be 0.2-50 km.');
      if (v('#arDate') > ctx.todayISO()) return bad("That day hasn't happened yet. Pick today or earlier.");
      if (!TimeBox.valid(box)) return bad('Minutes and seconds only go up to 59.');
      if (TimeBox.read(box) !== null && !(mins >= 1 && mins <= 480)) return bad('Time should be 1 minute to 8 hours.');
      if (mins && (mins / km < 2.5 || mins / km > 20)) return bad(`${r1(km)} km in ${r1(mins)} min doesn't look right. Check both.`);
      if (typed('#arHr') && !(hr >= 40 && hr <= 220)) return bad('Heart rate should be 40-220.');
      if (typed('#arZ2') && known(v('#arZ2')) === null) return bad('Zone 2 minutes should be a number.');
      if (typed('#arZ2') && mins && z2 > mins) return bad("Zone 2 minutes can't be more than the total time.");
      const list = loadRuns();
      list.push({ id: 'r' + Date.now().toString(36), date: v('#arDate'), surface: v('#arSurface'), km, mins, hr, z2: typed('#arZ2') ? z2 : null });
      if (!saveRuns(list)) return bad('Not saved. Storage is full or blocked.');
      onChange(); openRunSheet(week, v('#arDate'), opener);
      document.getElementById('arStatus').textContent = 'Saved ✓';
    });
    body.querySelectorAll('[data-del-run]').forEach(b => b.addEventListener('click', () => {
      saveRuns(loadRuns().filter(r => r.id !== b.getAttribute('data-del-run')));
      onChange(); openRunSheet(week, date, opener);
    }));
  }

  /* ---------------- Targets tab ---------------- */
  function calendarHTML(){
    const today = ctx.todayISO(), times = ctx.loadRaceTimes();
    return `<ol class="tg-races">${PROGRAM.races.map(r => {
      const days = Math.round((ctx.fromISO(r.date) - ctx.fromISO(today)) / 86400000);
      const res = times[r.date] || r.result;
      return `<li class="${days < 0 ? 'is-done' : ''}">
        <span class="tg-date">${sd(r.date)}</span>
        <span class="tg-name"><b>${esc(r.short || 'HYROX ' + r.city)}</b><span>${days < 0 ? (res ? 'Finished ' + esc(res) : 'Done') : 'Goal: ' + esc(r.goal || '-')}</span></span>
        ${r.priority ? `<span class="tg-pri is-${r.priority}">${r.priority}-race</span>` : ''}
        <span class="tg-days">${days < 0 ? '✓' : days === 0 ? 'Today' : days + ' d'}</span></li>`;
    }).join('')}</ol>`;
  }
  function zonesHTML(){
    return `<div class="tg-zones">${A.zones.map(z => `<div class="tg-z ${z.z === 'Z2' ? 'is-key' : ''}"><b>${z.z}</b><span class="tg-bpm">${z.lo}-${z.hi}</span><span class="tg-use">${esc(z.use)}</span></div>`).join('')}</div>
      <p class="tg-foot">From your resting HR of ${A.restHr} and max of ${A.maxHr}. Threshold is about ${A.lthr}. Set your watch's max HR to ${A.maxHr} so its zones match.</p>`;
  }
  function pacesHTML(){
    return `<table class="tg-table"><thead><tr><th>Run</th><th>Pace</th><th>HR</th></tr></thead><tbody>${A.paces.map(p => `<tr><th>${esc(p.name)}</th><td>${esc(p.pace)}</td><td>${esc(p.hr)}</td></tr>`).join('')}</tbody></table>
      <p class="tg-foot">Sub-1:45 for 21.1 km needs 4:58/km. 4:59/km comes out at 1:45:08.</p>`;
  }
  // What each HYROX goal is made of. The three parts always add up to the total.
  function racePlanHTML(){
    const today = ctx.todayISO(), list = PROGRAM.races.filter(r => r.targets && r.date >= today);
    if (!list.length) return '';
    // your newest split for each line, so this moves on as soon as you log a race
    const { newest } = latestSplits(), used = new Set();
    const pick = get => { const r = newest(x => sec(get(x))); if (r) used.add(r.name); return r ? get(r) : ''; };
    const st = {}; ROWS.forEach(([k]) => { st[k] = pick(x => x.stations[k]); });
    const all = Object.values(st).map(sec), whole = all.every(Boolean) ? TimeBox.format(all.reduce((a, v) => a + v, 0)) : '';
    const split = newest(x => sec(x.runtotal) && sec(x.roxzone) && x.name !== 'London') || {}, done = newest(x => sec(x.overall)) || {};
    const row = (l, ref, get, cls) => `<tr class="${cls || ''}"><th>${l}</th><td>${esc(ref || '-')}</td>${list.map(r => `<td>${esc(get(r.targets))}</td>`).join('')}</tr>`;
    const rox = list[0].targets.roxzone;
    return `<div class="tg-scroll"><table class="tg-table"><thead><tr><th></th><th>Last time</th>${list.map(r => `<th>${esc(r.city)} target</th>`).join('')}</tr></thead><tbody>
      ${ROWS.map(([k, l]) => row(l, st[k], t => t.stations[k])).join('')}
      ${row('All stations', whole, t => t.stationtotal, 'is-top')}${row('Running, 8 km', split.runtotal, t => t.runtotal, 'is-top')}${row('Roxzone', split.roxzone, t => t.roxzone, 'is-top')}${row('Finish', done.overall, t => t.total, 'is-top')}</tbody></table></div>
      <p class="tg-foot">Stations are your newest logged splits (${esc([...used].join(' and '))}). Running and Roxzone are from ${esc(split.name || '-')}${split.name === 'Birmingham' ? ", because London's mats mixed the two" : ''}. ${esc(list[0].city)}'s ${esc(rox)} Roxzone is about ${Math.round(sec(rox) / 8)} s per station: jog in, jog out.</p>`;
  }
  // You start and finish every station and do 60-65% of it.
  function shareHTML(){
    const list = PROGRAM.share || [];
    if (!list.length) return '';
    const lo = Math.min(...list.map(s => s.pct)), hi = Math.max(...list.map(s => s.pct));
    return `<p class="tg-foot tg-lead">You start and finish every station, and do ${lo}-${hi}% of the work.</p><ul class="shr">${list.map(s => `<li><div class="shr-top"><b>${esc(s.station)}</b><em>${s.pct}%</em></div><span class="shr-bar"><i style="width:${s.pct}%"></i></span><p>${esc(s.turns)}</p></li>`).join('')}</ul>
      <p class="tg-foot">Kraków is the same, except the 9 kg wall balls: you 10, your partner 8. Lanes are 12.5 m, and lane 4 changes hands halfway.</p>`;
  }
  const ROWS = [['ski', 'SkiErg'], ['push', 'Sled push'], ['pull', 'Sled pull'], ['bbj', 'Burpee broad jump'], ['row', 'Row'], ['farmers', 'Farmers carry'], ['lunges', 'Sandbag lunges'], ['wallballs', 'Wall balls']];
  /* ---------------- where the next minutes are ---------------- */
  const sec = t => TimeBox.parse(t);
  // Your newest HYROX splits: whatever you've logged, else the last published race.
  function latestSplits(){
    const log = ctx.loadExerciseLog(), times = ctx.loadRaceTimes();
    const all = PROGRAM.results.map(r => ({ date: r.date, name: r.name, stations: r.stations, runtotal: r.runtotal, roxzone: r.roxzone, overall: r.overall }));
    // Pro races use heavier weights, so they never stand in for an Open split
    PROGRAM.races.filter(r => r.kind === 'hyrox' && !r.pro && !all.some(x => x.date === r.date)).forEach(r => {
      const e = Object.keys(log).filter(k => k.startsWith('HYROX Race')).map(k => log[k].find(x => x.date === r.date)).find(Boolean);
      if (e || times[r.date]) all.push({ date: r.date, name: r.city, stations: e || {}, runtotal: e && e.runtotal, roxzone: e && e.roxzone, overall: times[r.date] });
    });
    all.sort((a, b) => a.date < b.date ? -1 : 1);
    const newest = test => all.filter(test).pop();
    return { newest };
  }
  function gapData(){
    const race = PROGRAM.races.find(r => r.targets && r.date >= ctx.todayISO());
    if (!race) return null;
    const { newest } = latestSplits();
    // London's mats mixed running and Roxzone, so those come from the last race that split them properly
    const split = newest(x => x.runtotal && x.roxzone && x.name !== 'London');
    const rows = [], used = new Set();
    const add = (label, from, target) => {
      const a = from && sec(from.value), b = sec(target);
      if (!a || !b) return;
      used.add(from.name);
      rows.push({ label, gap: Math.max(0, a - b), now: from.value, target, from: from.name });
    };
    ROWS.forEach(([k, l]) => { const r = newest(x => sec(x.stations[k])); add(l, r && { value: r.stations[k], name: r.name }, race.targets.stations[k]); });
    add('Roxzone', split && { value: split.roxzone, name: split.name }, race.targets.roxzone);
    add('Running', split && { value: split.runtotal, name: split.name }, race.targets.runtotal);
    rows.sort((a, b) => b.gap - a.gap);
    return { race, rows, total: rows.reduce((t, r) => t + r.gap, 0), used: [...used] };
  }
  // Each bar takes your newest usable split, so they can come from two races.
  // Say how that compares with an actual finish time.
  function mixNote(d){
    if (d.used.length < 2 || !d.used.includes('London')) return '';
    const last = PROGRAM.results.filter(r => r.overall).sort((a, b) => a.date < b.date ? -1 : 1).pop();
    const goal = sec(d.race.targets.total), done = last && sec(last.overall);
    if (!goal || !done || done <= goal) return '';
    const both = sec(last.runtotal) + sec(last.roxzone), aim = sec(d.race.targets.runtotal) + sec(d.race.targets.roxzone);
    return `<p class="panel-note">The bars mix two races, because ${esc(last.name)}'s timing mats blurred running and Roxzone.${both && both <= aim ? ` There the two together (${TimeBox.format(both)}) already beat the target.` : ''} Finish to finish, ${esc(d.race.city)}'s ${esc(d.race.targets.total)} is ${TimeBox.format(done - goal)} quicker than ${esc(last.name)}.</p>`;
  }
  function gapHTML(){
    const d = gapData();
    if (!d || !d.rows.length) return '';
    const max = Math.max(1, ...d.rows.map(r => r.gap));
    const top = d.rows.slice(0, 4).reduce((t, r) => t + r.gap, 0);
    return `<section class="panel" id="gapPanel"><h2>Where your next minutes are</h2>
      <p class="sb">${esc(d.used.join(', ').replace(/, ([^,]*)$/, ' and $1'))} splits against your ${esc(d.race.city)} targets</p>
      <p class="gp-big">${d.total ? `${TimeBox.format(d.total)} <small>to find</small>` : 'On target <small>everywhere</small>'}</p>
      <ul class="gp">${d.rows.map((r, i) => `<li class="${i > 3 || !r.gap ? 'is-low' : ''}" title="${esc(`${r.from}: ${r.now}, target ${r.target}`)}"><span>${esc(r.label)}</span><span class="gp-track"><i style="width:${(r.gap / max * 100).toFixed(1)}%"></i></span><em>${r.gap ? (r.gap >= 60 ? TimeBox.format(r.gap) : r.gap + ' s') : '✓'}</em></li>`).join('')}</ul>
      ${d.total ? `<p class="panel-note">The top four are ${Math.round(top / d.total * 100)}% of the gap.</p>` : ''}
      ${mixNote(d)}
    </section>`;
  }

  /* ---------------- is the next jump safe? ---------------- */
  // Older 1 km simulation runs carry no distance in the plan, so each one ticked counts as 1 km.
  function loggedKm(w){
    let km = weekRuns(w).reduce((s, r) => s + r.km, 0);
    w.days.forEach(slot => ctx.getContentFor(slot.date).blocks.forEach((b, i) => { if (b.name === '1km Run' && !b.km && ctx.isChecked(slot.date, i)) km++; }));
    return km;
  }
  function rampData(){
    const list = PROGRAM.weeks.filter(w => w.runTarget);
    const today = ctx.todayISO();
    let i = list.findIndex(w => w.days[6].date >= today);
    if (i < 0) i = list.length - 1;
    // Weeks before the plan had km targets count too, from what you logged.
    const before = PROGRAM.weeks.filter(w => !w.runTarget && w.days[0].date < list[i].days[0].date).map(loggedKm);
    let high = Math.max(0, ...before, ...list.slice(0, i).map(w => w.runTarget.km));
    return list.slice(i, i + 8).map(w => {
      const km = w.runTarget.km, jump = high && km > high ? (km / high - 1) * 100 : 0;
      high = Math.max(high, km);
      return { week: w, km, jump, race: PROGRAM.races.some(r => w.days.some(d => d.date === r.date)) };
    });
  }
  function rampHTML(){
    const d = rampData();
    if (!d.length) return '';
    const max = Math.max(...d.map(x => x.km));
    const big = d.filter(x => Math.round(x.jump) > 15), worst = Math.max(0, ...d.map(x => x.jump));
    const note = big.length ? `Careful: the week of ${sd(big[0].week.days[0].date)} is ${Math.round(big[0].jump)}% above any week before it. Keep its easy runs properly easy.`
      : worst ? `Steady build. No new weekly high is more than ${Math.ceil(worst)}% above the last.` : 'No new weekly high in these weeks: you have covered this distance before.';
    return `<section class="panel" id="rampPanel"><h2>Is the next jump safe?</h2><p class="sb">Planned km each week from ${sd(d[0].week.days[0].date)}</p>
      <ol class="vb">${d.map((x, i) => `<li class="${i === 0 ? 'is-now' : ''} ${x.race ? 'is-race' : ''} ${Math.round(x.jump) > 15 ? 'is-steep' : ''}" title="Week of ${sd(x.week.days[0].date)}: ${r1(x.km)} km${x.race ? ', race week' : ''}"><span class="vb-v">${r1(x.km)}</span><i style="height:${Math.max(4, x.km / max * 100 * .66).toFixed(1)}%"></i><span class="vb-d">${sd(x.week.days[0].date)}</span></li>`).join('')}</ol>
      ${d.some(x => x.race) ? '<p class="vb-key"><i></i> race week, the race itself is extra</p>' : ''}
      <p class="panel-note ${big.length ? 'is-warn' : ''}">${note}</p></section>`;
  }

  /* ---------------- easy, grey and hard ---------------- */
  // From your watch export, 28 Sep to 20 Dec 2026: 26 runs, by time, using each run's average heart rate.
  const BASELINE = { label: 'Watch, 28 Sep - 20 Dec', easy: 54, grey: 33, hard: 13 };
  const bandOf = hr => hr <= 150 ? 'easy' : hr <= 165 ? 'grey' : 'hard';
  function splitData(){
    const today = ctx.todayISO(), rows = [];
    let skipped = 0;
    PROGRAM.weeks.filter(w => w.days[0].date <= today).slice(-8).forEach(w => {
      const t = { easy: 0, grey: 0, hard: 0 };
      weekRuns(w).forEach(r => { if (r.mins && r.hr) t[bandOf(r.hr)] += r.mins; else if (!r.planned) skipped++; });
      const all = t.easy + t.grey + t.hard;
      if (all) rows.push({ label: sd(w.days[0].date), mins: Math.round(all), easy: Math.round(t.easy / all * 100), grey: Math.round(t.grey / all * 100), hard: Math.max(0, 100 - Math.round(t.easy / all * 100) - Math.round(t.grey / all * 100)) });
    });
    return { rows, skipped };
  }
  function splitBar(r){
    return `<span class="ez-bar">${['easy', 'grey', 'hard'].map(k => r[k] ? `<i class="is-${k}" style="flex:${r[k]}">${r[k] >= 12 ? r[k] + '%' : ''}</i>` : '').join('')}</span>`;
  }
  function splitHTML(){
    const { rows, skipped } = splitData();
    const line = (label, r, extra) => `<li title="${esc(`${label}: easy ${r.easy}%, grey ${r.grey}%, hard ${r.hard}%`)}" class="${extra || ''}"><span class="ez-d">${esc(label)}</span>${splitBar(r)}<span class="sr-only">easy ${r.easy}%, grey ${r.grey}%, hard ${r.hard}%</span></li>`;
    return `<section class="panel" id="splitPanel"><h2>Easy, grey and hard</h2><p class="sb">Running time by average heart rate, week by week</p>
      <p class="ez-key"><span><i class="is-easy"></i>Easy, up to 150</span><span><i class="is-grey"></i>Grey, 151-165</span><span><i class="is-hard"></i>Hard, 166+</span></p>
      <ul class="ez">${line(BASELINE.label, BASELINE, 'is-base')}${rows.map(r => line(r.label, r)).join('')}</ul>
      <p class="panel-note">${rows.length ? `The goal is about 80% easy.${skipped ? ` ${skipped} run${skipped === 1 ? '' : 's'} without time or heart rate left out.` : ''}` : 'The goal is about 80% easy. Log time and heart rate on your runs and each week appears here.'}</p></section>`;
  }

  /* ---------------- planned against done ---------------- */
  let allWeeks = false;
  function weeksHTML(){
    const today = ctx.todayISO();
    const list = PROGRAM.weeks.filter(w => w.runTarget);
    const max = Math.max(...list.map(w => w.runTarget.km));
    const peak = Math.max(...list.map(w => w.runTarget.longKm));
    const peakDay = list.flatMap(w => w.days).find(d => d.blocks.some(b => b.km === peak)).date;
    let now = list.findIndex(w => w.days[6].date >= today);
    if (now < 0) now = list.length - 1;
    const recent = list.filter(w => w.days[0].date <= today).flatMap(w => weekRuns(w));
    const share = totals(recent).share;
    const shown = allWeeks ? list : list.slice(Math.max(0, now - 3), now + 5);
    const rows = shown.map(w => {
      const t = w.runTarget, started = w.days[0].date <= today, isNow = started && w.days[6].date >= today;
      const s = totals(started ? weekRuns(w) : []);
      const race = PROGRAM.races.find(r => w.days.some(d => d.date === r.date));
      return `<li class="${isNow ? 'is-now' : ''}"><span class="wk-d">${sd(w.days[0].date)}</span>
        <span class="wk-bar"><span class="wk-plan" style="width:${(t.km / max * 100).toFixed(1)}%"></span>${s.km ? `<span class="wk-done" style="width:${(Math.min(s.km, max) / max * 100).toFixed(1)}%"></span>` : ''}</span>
        <span class="wk-km">${started ? `<b>${r1(s.km)}</b> / ` : ''}${r1(t.km)}</span>
        <span class="wk-long">${race ? 'race' : 'long ' + r1(t.longKm)}</span></li>`;
    }).join('');
    return `<section class="panel" id="weeksPanel"><h2>Weekly running</h2><p class="sb">Done against planned, in km</p>
      <div class="tiles"><div class="tile"><div class="tile-label">Easy share so far</div><div class="tile-value">${share === null ? '-' : share + '%'}</div><div class="tile-sub">${share === null ? 'log time and heart rate' : 'target about 80%'}</div></div>
      <div class="tile"><div class="tile-label">Peak long run</div><div class="tile-value">${r1(peak)} km</div><div class="tile-sub">${wd(peakDay)} ${sd(peakDay)}</div></div></div>
      <p class="wk-key"><span class="k-plan"></span>planned <span class="k-done"></span>done</p><ol class="tg-weeks">${rows}</ol>
      <button type="button" class="more-btn" id="allWeeksBtn" aria-expanded="${allWeeks}">${allWeeks ? 'Show nearby weeks' : `Show all ${list.length} weeks`}</button></section>`;
  }
  function comparisonHTML(){
    const cols = PROGRAM.results.map(r => ({ name: r.name, overall: r.overall, runrox: r.runrox, pen: r.penalty, st: r.stations }));
    const log = ctx.loadExerciseLog(), times = ctx.loadRaceTimes();
    PROGRAM.races.filter(r => r.kind === 'hyrox' && !PROGRAM.results.some(x => x.date === r.date)).forEach(r => {
      const e = Object.keys(log).filter(k => k.startsWith('HYROX Race')).map(k => log[k].find(x => x.date === r.date)).find(Boolean);
      if (!e && !times[r.date]) return;
      const st = {}; ROWS.forEach(([k]) => { st[k] = e && e[k]; });
      const a = e && TimeBox.parse(e.runtotal), b = e && TimeBox.parse(e.roxzone);
      const pen = !e || !e.pen ? '' : e.pen === 'none' ? 'None' : `${e.penAt || 'Yes'}${e.penTime ? ' +' + e.penTime : ''}`;
      cols.push({ name: r.pro ? r.city + ' (Pro)' : r.city, overall: times[r.date], runrox: a && b ? TimeBox.format(a + b) : '', st, pen });
    });
    const row = (label, get, cls) => {
      const secs = cols.map(c => TimeBox.parse(get(c)));
      const best = Math.min(...secs.filter(Boolean));
      return `<tr class="${cls || ''}"><th>${label}</th>${cols.map((c, i) => `<td class="${secs[i] && secs[i] === best ? 'is-best' : ''}">${secs[i] ? esc(get(c)) + (secs[i] === best ? '<i aria-label="best"> ★</i>' : '') : '-'}</td>`).join('')}</tr>`;
    };
    return `<div class="tg-scroll"><table class="tg-table tg-cmp"><thead><tr><th></th>${cols.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>
      ${row('Overall', c => c.overall, 'is-top')}${row('Runs + Roxzone', c => c.runrox, 'is-top')}
      ${ROWS.map(([k, l]) => row(l, c => c.st[k])).join('')}
      <tr><th>Penalties</th>${cols.map(c => `<td>${esc(c.pen || 'not logged')}</td>`).join('')}</tr></tbody></table></div>
      <p class="tg-foot">★ = your best. Runs and Roxzone are combined because London's timing mats counted part of each run as Roxzone (28:30 + 13:12, against 37:54 + 5:52 in Birmingham). Cardiff published no Roxzone time, so its figure is the overall time minus the stations. Log splits on race day and they appear here.</p>`;
  }
  function renderTab(el){
    const card = (t, h) => `<section class="panel"><h2>${t}</h2>${h}</section>`;
    el.innerHTML = `<div class="view-head"><div class="eyebrow">Targets</div><h1 class="view-title">Where you stand</h1></div>
      ${gapHTML()}${rampHTML()}${splitHTML()}${weeksHTML()}${card('Race calendar', calendarHTML())}
      ${racePlanHTML() ? card('What your race goals add up to', racePlanHTML()) : ''}${shareHTML() ? card('Who does what', shareHTML()) : ''}${card('Race comparison', comparisonHTML())}${card('Your heart rate zones', zonesHTML())}${card('Pace targets', pacesHTML())}`;
    el.querySelector('#allWeeksBtn').addEventListener('click', () => {
      allWeeks = !allWeeks;
      const at = window.scrollY;
      renderTab(el); window.scrollTo(0, at);
      el.querySelector('#allWeeksBtn').focus({ preventScroll: true });
    });
  }
  return { init, renderTab, weekCardHTML, openRunSheet };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['targets'] = 'v18'; /* end hyrox v18 */
