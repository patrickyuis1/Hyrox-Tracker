/* =====================================================================
   HUB SYNC — sends a copy of one profile's training to Island Hub.
   One way only: your training is never read back, so nothing here can
   change or remove what's on the phone. The phone stays the place where
   you log. The one thing it fetches is workouts from the watch, which wait
   to one side until you match them (watch.js).
   The link is kept outside the "hyrox" names, so it never goes into a
   backup file and a restore never removes it.
   ===================================================================== */
const HubSync = (function(){
  "use strict";
  const HUB = 'https://island-hub.vercel.app', LINK = 'hubLink_v1';
  const PARTS = { progress: 'hyroxProgress_v1', log: 'hyroxExerciseLog_v1', dayOrder: 'hyroxDayOrder_v1', holiday: 'hyroxHoliday_v1', own: 'hyroxOwn_v1', moves: 'hyroxMoves_v1', raceTimes: 'hyroxRaceTimes_v1' };
  let ctx = null, busy = false, problem = '', redraw = null;

  function link(){ try { const v = JSON.parse(localStorage.getItem(LINK)); return Store.isObj(v) && v.key ? v : null; } catch(e){ return null; } }
  function keep(v){ return v ? Store.write(LINK, JSON.stringify(v)) : Store.remove(LINK); }

  function collect(pid){
    const data = {};
    Object.keys(PARTS).forEach(k => { data[k] = Store.readObj(`${PARTS[k]}::${pid}`); });
    data.runs = Store.readList(`hyroxRunLog_v1::${pid}`);
    return data;
  }
  // Counted the same way as a backup file, and the same way by the hub.
  function counts(data){
    let logs = 0;
    Object.values(data.log).forEach(l => { if (Array.isArray(l)) logs += l.length; });
    const days = Object.values(data.progress).filter(d => d && Object.values(d).some(Boolean)).length;
    return { days, logs };
  }
  function fingerprint(s){ let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return `${s.length}.${h}`; }

  async function post(path, body){
    // a send that hangs on weak signal is given up on, so the next one can go
    const stop = new AbortController(), limit = setTimeout(() => stop.abort(), 30000);
    let res;
    try { res = await fetch(HUB + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal }); }
    catch(e){ clearTimeout(limit); return { error: 'offline' }; }
    const out = await res.json().catch(() => null);
    clearTimeout(limit);
    return res.ok && out ? out : { error: (out && out.error) || 'failed' };
  }

  const WHY = {
    offline: "Couldn't reach Island Hub. It will try again when you have signal.",
    failed: "Island Hub couldn't save the copy. It will try again.",
    bad_data: "Island Hub couldn't read this phone's copy. Your training here is fine.",
    would_empty: 'This phone looks empty, so Island Hub kept the earlier copy. Restore your backup file if history is missing.',
    no_profile: "The linked profile isn't on this phone any more, so nothing is being sent. Tap Stop sending, then link again with a new code.",
    not_linked: 'This phone was unlinked on Island Hub. Get a new code there to link it again.',
  };

  // Sends only when something changed, or once every 12 hours so the hub shows it's still in touch.
  const hasProfile = l => Store.readList(Store.PROFILES).some(p => p && p.id === l.profile);
  async function push(force){
    const l = link();
    if (!l || l.stopped || busy) return;
    if (!hasProfile(l)){ problem = WHY.no_profile; if (redraw) redraw(); return; }
    const data = collect(l.profile), mark = fingerprint(JSON.stringify(data));
    if (!force && l.sent && l.sent.mark === mark && Date.now() - l.sent.at < 12 * 3600e3) return;
    busy = true;
    const out = await post('/api/hyrox/push', { key: l.key, data });
    busy = false;
    const now = link();
    if (!now || now.key !== l.key) return;
    if (out.error){ problem = WHY[out.error] || WHY.failed; if (out.error === 'not_linked') keep(Object.assign(now, { stopped: true })); }
    else { problem = ''; keep(Object.assign(now, { sent: { at: Date.now(), mark, days: out.days, logs: out.logs, here: counts(data) } })); }
    if (redraw) redraw();
  }

  // Workouts from the watch. The first look goes back three days, so weeks you've already logged don't all come up.
  const LOOK_EVERY = 5 * 60000, FIRST_DAYS = 3;
  let looked = 0, looking = false;
  async function fetchWatch(every){
    const l = link();
    if (!l || l.stopped || looking || document.hidden || !hasProfile(l) || Date.now() - looked < every) return;
    looked = Date.now(); looking = true;
    const out = await post('/api/hyrox/watch', { key: l.key });
    looking = false;
    const now = link();
    if (!now || now.key !== l.key || !Array.isArray(out.workouts)) return;
    if (!now.watchFrom){
      now.watchFrom = new Date(Date.now() - FIRST_DAYS * 86400e3).toISOString();
      if (!keep(now)) return;
    }
    WatchUI.arrived(now.profile, out.workouts.filter(w => w && w.start > now.watchFrom));
  }

  async function connect(code, profile){
    const out = await post('/api/hyrox/claim', { code, profile: profile.name });
    if (out.error === 'offline') return "Couldn't reach Island Hub. Check your signal, then tap Link this phone again.";
    if (out.error) return out.error === 'bad_code' ? "That code didn't work. Codes work once and last 15 minutes, so get a new one on Island Hub." : "Island Hub couldn't link this phone just now. Please try again.";
    if (!keep({ key: out.key, profile: profile.id, name: profile.name })) return "This phone couldn't keep the link. Its storage is full or blocked.";
    problem = '';
    await push(true);
    looked = 0; fetchWatch(0);
    return '';
  }

  const esc = s => ctx.escapeHtml(s);
  const tally = c => `${c.days} day${c.days === 1 ? '' : 's'} ticked, ${c.logs} log ${c.logs === 1 ? 'entry' : 'entries'}`;
  function statusText(l){
    if (!hasProfile(l)) return WHY.no_profile;
    if (!l.sent) return problem || 'Sending the first copy…';
    const s = l.sent, same = s.days === s.here.days && s.logs === s.here.logs;
    const when = new Date(s.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<b>${same ? '✓ The counts match.' : "The counts don't match."}</b><br>This phone: ${tally(s.here)}.<br>Island Hub: ${tally(s)}.<br><small>Last copy sent ${when}.</small>${problem ? `<br>${esc(problem)}` : ''}`;
  }

  function open(opener){
    ctx.openSheet('Island Hub', 'A copy of your training, and your watch', '<div class="own-panel" id="hubBody"></div>', opener);
    redraw = draw;
    draw();
    push(true);
  }

  function draw(){
    const body = document.getElementById('hubBody');
    if (!body){ redraw = null; return; }
    const l = link(), profile = ctx.profile();
    if (l && !l.stopped){
      const text = statusText(l);
      body.innerHTML = `<p class="sim-help" role="status">${l.sent && hasProfile(l) ? text : esc(text)}</p><p class="sim-help">Profile linked: <b>${esc(l.name)}</b>. Nothing on this phone is changed or removed.</p><p class="sim-help">Workouts from your watch show on Plan, for you to match.</p>
        <div class="own-actions"><button type="button" class="ghost-btn" id="hubStop">Stop sending</button><button type="button" class="hub-btn" id="hubNow">Send now</button></div>`;
      body.querySelector('#hubNow').addEventListener('click', () => push(true));
      body.querySelector('#hubStop').addEventListener('click', () => { if (window.confirm('Stop sending copies to Island Hub? Your training stays on this phone.')){ keep(null); draw(); } });
      return;
    }
    const mine = counts(collect(profile.id));
    body.innerHTML = `${l ? `<p class="sim-help">${esc(WHY.not_linked)}</p>` : ''}
      <label for="hubCode">Code from Island Hub <small>(on its Health page)</small></label>
      <input id="hubCode" type="text" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE-23456">
      <p class="sim-help">This sends a copy of <b>${esc(profile.name)}</b> only: ${tally(mine)}. Nothing on this phone is changed or removed.</p>
      <p class="sim-help" id="hubMsg" role="status"></p>
      <div class="own-actions"><button type="button" class="hub-btn" id="hubGo">Link this phone</button></div>`;
    const input = body.querySelector('#hubCode'), go = body.querySelector('#hubGo'), msg = body.querySelector('#hubMsg');
    go.addEventListener('click', async () => {
      if (!input.value.trim()){ input.focus(); return; }
      go.disabled = true; msg.textContent = 'Linking…';
      const error = await connect(input.value, profile);
      if (error){ go.disabled = false; msg.textContent = error; } else draw();
    });
  }

  function init(c){
    ctx = c;
    setInterval(() => { push(); fetchWatch(LOOK_EVERY); }, 20000);
    window.addEventListener('online', () => { push(); fetchWatch(0); });
    document.addEventListener('visibilitychange', () => { push(); fetchWatch(30000); });
    setTimeout(() => { push(); fetchWatch(0); }, 3000);
  }
  return { init, open, subtitle: () => { const l = link(); return !l ? 'See your ticks on your hub' : l.stopped ? 'Unlinked. Tap to link again' : !hasProfile(l) ? 'Not sending. Tap to see why' : 'Linked: a copy is sent after changes'; } };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['hubsync'] = 'v19'; /* end hyrox v19 */
