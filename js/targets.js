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
        if (km){
          out.push({ date: slot.date, name: b.name, km, mins: num(e.mins), z2: known(e.z2), hr: num(e.hr), road: !!b.road, easy: /^(Easy|Long) Aerobic Run$/.test(b.name) && !b.hardKm });
        } else if (!km && b.km && ctx.isChecked(slot.date, i)){
          out.push({ date: slot.date, name: b.name, km: b.km, mins: 0, z2: null, hr: 0, road: !!b.road, planned: true });
        }
      });
    });
    const from = week.days[0].date, to = week.days[6].date;
    loadRuns().filter(r => r.date >= from && r.date <= to).forEach(r => out.push({
      date: r.date, name: r.surface === 'road' ? 'Road run' : 'Treadmill run', km: num(r.km), mins: num(r.mins), z2: known(r.z2), hr: num(r.hr), road: r.surface === 'road', id: r.id }));
    return out.sort((a, b) => a.date < b.date ? -1 : (a.date > b.date ? 1 : 0));
  }
  function totals(runs){
    const timed = runs.filter(r => r.mins && r.z2 !== null);      // a run with 0 Zone 2 minutes counts, and drags the share down
    const m = timed.reduce((s, r) => s + r.mins, 0), z = timed.reduce((s, r) => s + Math.min(r.z2, r.mins), 0);
    return { km: runs.reduce((s, r) => s + r.km, 0), z2: runs.reduce((s, r) => s + r.z2, 0), share: m ? Math.round(z / m * 100) : null, road: runs.some(r => r.road) };
  }

  function bar(done, target){
    const pct = target ? Math.min(100, done / target * 100) : 0;
    return `<span class="rw-bar" aria-hidden="true"><span style="width:${pct.toFixed(0)}%"></span></span>`;
  }

  /* ---------------- card on the Plan tab ---------------- */
  function weekCardHTML(week, isNow){
    const t = week.runTarget;
    if (!t) return '';
    const runs = weekRuns(week), s = totals(runs);
    const wantsRoad = week.days.some(d => ctx.getContentFor(d.date).blocks.some(b => b.road));
    const hot = runs.filter(r => (r.easy || r.id) && r.hr >= 151).pop();
    const notes = [];
    if (t.tag === 'sim') notes.push(`Simulation week: ${r1(t.hardKm)} of these km are at race effort, so the Zone 2 share dips this week only.`);
    if (t.tag === 'test') notes.push(`Time trial week: ${r1(t.hardKm)} of these km are the test, so the easy share dips this week only.`);
    if (t.tag === 'race') notes.push('Race week: the race itself is extra.');
    if (hot) notes.push(`${wd(hot.date)}'s run averaged ${hot.hr} bpm (${zoneOf(hot.hr)}). ${hot.easy ? 'Make the next easy one slower: cap it at 150.' : 'If it was meant to be easy, cap the next one at 150.'}`);
    return `<section class="runweek">
      <div class="rw-head"><h2>${isNow ? "This week's running" : `Running, week of ${sd(week.days[0].date)}`}</h2><button class="rw-add" data-add-run>+ Add a run</button></div>
      <div class="rw-line"><b>${r1(s.km)}</b><span>/ ${r1(t.km)} km</span>${bar(s.km, t.km)}</div>
      <div class="rw-line"><b>${Math.round(s.z2)}</b><span>/ ${t.z2Min} min in Zone 2</span>${bar(s.z2, t.z2Min)}</div>
      <p class="rw-meta">Longest planned run: ${r1(t.longKm)} km${wantsRoad ? ` · Road run: ${s.road ? '✓ done' : 'to do'}` : ''} · Planned easy share: ${t.easyPct}%</p>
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
        <label>Time (min)<input id="arMins" type="text" inputmode="decimal" placeholder="32"></label>
        <label>Avg HR<input id="arHr" type="text" inputmode="numeric" placeholder="142"></label>
        <label>Mins in Zone 2<input id="arZ2" type="text" inputmode="decimal" placeholder="135-150 bpm"></label>
      </div>
      <p class="rr-help">On a treadmill, use the machine's distance. Your watch reads long indoors.</p>
      <p class="rr-status" id="arStatus" role="status"></p>
      <div class="rr-actions"><span></span><button class="today-btn" id="arSave">Save run</button></div>
      ${mine.length ? `<ul class="ar-list">${mine.map(r => `<li><span>${wd(r.date)} · ${r.surface === 'road' ? 'Road' : 'Treadmill'} · ${r1(num(r.km))} km${num(r.mins) ? ` · ${r1(num(r.mins))} min` : ''}${num(r.hr) ? ` · ${num(r.hr)} bpm` : ''}</span><button data-del-run="${r.id}" aria-label="Delete this run">×</button></li>`).join('')}</ul>` : ''}`;
  }
  function openRunSheet(week, date, opener){
    ctx.openSheet('Add a run', `Week of ${sd(week.days[0].date)}`, runSheetHTML(week, date), opener);
    const body = document.getElementById('sheetBody');
    const v = id => body.querySelector(id).value.trim();
    body.querySelector('#arSave').addEventListener('click', () => {
      const km = num(v('#arKm')), mins = num(v('#arMins')), z2 = num(v('#arZ2')), hr = num(v('#arHr'));
      const st = body.querySelector('#arStatus');
      const bad = m => { st.textContent = m; st.classList.add('is-bad'); };
      const typed = id => v(id) !== '';
      if (!(km >= 0.2 && km <= 50)) return bad('Distance should be 0.2-50 km.');
      if (v('#arDate') > ctx.todayISO()) return bad("That day hasn't happened yet. Pick today or earlier.");
      if (typed('#arMins') && !(mins >= 1 && mins <= 480)) return bad('Time should be 1-480 minutes.');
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
    const last = PROGRAM.results[PROGRAM.results.length - 1], bham = PROGRAM.results.find(x => x.roxzone && x.name === 'Birmingham');
    const row = (l, ref, get, cls) => `<tr class="${cls || ''}"><th>${l}</th><td>${esc(ref || '-')}</td>${list.map(r => `<td>${esc(get(r.targets))}</td>`).join('')}</tr>`;
    return `<div class="tg-scroll"><table class="tg-table"><thead><tr><th></th><th>Last time</th>${list.map(r => `<th>${esc(r.city)} target</th>`).join('')}</tr></thead><tbody>
      ${ROWS.map(([k, l]) => row(l, last.stations[k], t => t.stations[k])).join('')}
      ${row('All stations', TimeBox.format(Object.values(last.stations).reduce((a, v) => a + TimeBox.parse(v), 0)), t => t.stationtotal, 'is-top')}${row('Running, 8 km', bham.runtotal, t => t.runtotal, 'is-top')}${row('Roxzone', bham.roxzone, t => t.roxzone, 'is-top')}${row('Finish', last.overall, t => t.total, 'is-top')}</tbody></table></div>
      <p class="tg-foot">Last time is London, except running and Roxzone, which are Birmingham's because London's mats mixed the two. Manchester's 5:00 Roxzone is about 38 s per station: jog in, jog out.</p>`;
  }
  function weeksHTML(){
    const today = ctx.todayISO();
    const list = PROGRAM.weeks.filter(w => w.runTarget);
    const max = Math.max(...list.map(w => w.runTarget.km));
    const peak = Math.max(...list.map(w => w.runTarget.longKm));
    const peakDay = list.flatMap(w => w.days).find(d => d.blocks.some(b => b.km === peak)).date;
    const recent = [];
    const rows = list.map(w => {
      const t = w.runTarget, started = w.days[0].date <= today, now = started && w.days[6].date >= today;
      const runs = started ? weekRuns(w) : [], s = totals(runs);
      if (started) recent.push(...runs);
      const race = PROGRAM.races.find(r => w.days.some(d => d.date === r.date));
      return `<li class="${now ? 'is-now' : ''}"><span class="wk-d">${sd(w.days[0].date)}</span>
        <span class="wk-bar"><span class="wk-plan" style="width:${(t.km / max * 100).toFixed(1)}%"></span>${s.km ? `<span class="wk-done" style="width:${(Math.min(s.km, max) / max * 100).toFixed(1)}%"></span>` : ''}</span>
        <span class="wk-km">${started ? `${r1(s.km)} / ` : ''}${r1(t.km)}</span>
        <span class="wk-long">${race ? '+ race' : 'long ' + r1(t.longKm)}</span></li>`;
    }).join('');
    const share = totals(recent).share;
    return `<div class="tiles"><div class="tile"><div class="tile-label">Zone 2 share so far</div><div class="tile-value">${share === null ? '-' : share + '%'}</div><div class="tile-sub">${share === null ? 'log time and Zone 2 minutes' : 'target about 80%'}</div></div>
      <div class="tile"><div class="tile-label">Peak long run</div><div class="tile-value">${r1(Math.max(...list.map(w => w.runTarget.longKm)))} km</div><div class="tile-sub">${wd(peakDay)} ${sd(peakDay)}</div></div></div>
      <p class="wk-key"><span class="k-plan"></span>planned <span class="k-done"></span>done (km)</p><ol class="tg-weeks">${rows}</ol>`;
  }
  const ROWS = [['ski', 'SkiErg'], ['push', 'Sled push'], ['pull', 'Sled pull'], ['bbj', 'Burpee broad jump'], ['row', 'Row'], ['farmers', 'Farmers carry'], ['lunges', 'Sandbag lunges'], ['wallballs', 'Wall balls']];
  function comparisonHTML(){
    const cols = PROGRAM.results.map(r => ({ name: r.name, overall: r.overall, runrox: r.runrox, pen: r.penalty, st: r.stations }));
    const log = ctx.loadExerciseLog(), times = ctx.loadRaceTimes();
    PROGRAM.races.filter(r => r.kind === 'hyrox' && !PROGRAM.results.some(x => x.date === r.date)).forEach(r => {
      const e = Object.keys(log).filter(k => k.startsWith('HYROX Race')).map(k => log[k].find(x => x.date === r.date)).find(Boolean);
      if (!e && !times[r.date]) return;
      const st = {}; ROWS.forEach(([k]) => { st[k] = e && e[k]; });
      const a = e && TimeBox.parse(e.runtotal), b = e && TimeBox.parse(e.roxzone);
      cols.push({ name: r.city, overall: times[r.date], runrox: a && b ? TimeBox.format(a + b) : '', st });
    });
    const row = (label, get, cls) => {
      const secs = cols.map(c => TimeBox.parse(get(c)));
      const best = Math.min(...secs.filter(Boolean));
      return `<tr class="${cls || ''}"><th>${label}</th>${cols.map((c, i) => `<td class="${secs[i] && secs[i] === best ? 'is-best' : ''}">${secs[i] ? esc(get(c)) + (secs[i] === best ? '<i aria-label="best"> ★</i>' : '') : '-'}</td>`).join('')}</tr>`;
    };
    return `<div class="tg-scroll"><table class="tg-table tg-cmp"><thead><tr><th></th>${cols.map(c => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>
      ${row('Overall', c => c.overall, 'is-top')}${row('Runs + Roxzone', c => c.runrox, 'is-top')}
      ${ROWS.map(([k, l]) => row(l, c => c.st[k])).join('')}
      <tr><th>Pull penalty</th>${cols.map(c => `<td>${esc(c.pen || '-')}</td>`).join('')}</tr></tbody></table></div>
      <p class="tg-foot">★ = your best. Runs and Roxzone are combined because London's timing mats counted part of each run as Roxzone (28:30 + 13:12, against 37:54 + 5:52 in Birmingham). Cardiff published no Roxzone time, so its figure is the overall time minus the stations. Log splits on race day and they appear here.</p>`;
  }
  function renderTab(el){
    const card = (t, h) => `<section class="fuel-card"><h2 class="fc-title">${t}</h2>${h}</section>`;
    el.innerHTML = `<div class="view-head"><div class="eyebrow">Targets</div><h1 class="view-title">Races, zones and weekly running</h1></div>
      ${card('Race calendar', calendarHTML())}${card('Your heart rate zones', zonesHTML())}${card('Pace targets', pacesHTML())}
      ${racePlanHTML() ? card('What your race goals add up to', racePlanHTML()) : ''}${card('Weekly running', weeksHTML())}${card('Race comparison', comparisonHTML())}`;
  }
  return { init, renderTab, weekCardHTML, openRunSheet };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['targets'] = 'v8'; /* end hyrox v8 */
