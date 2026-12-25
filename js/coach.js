/* =====================================================================
   COACH — how much each session matters, and what to do after missed ones.
   Reads the plan and your log; it never changes either.
   ===================================================================== */
const Coach = (function(){
  "use strict";

  const OPTIONAL = /shakeout|strides|flush|recovery|mobility|walk|easy movement|very easy|boxing day|xmas day parkrun|easy jog|light station/i;
  const KEY = /simulation|benchmark|station circuit|relay|tempo|speed reps|compromised|threshold|pace run|time trial|tune-up|rehearsal|long |race-pace|station test|sled load|sled speed|sleds/i;

  // 'key' = protect it, 'useful' = do it if you can, 'optional' = first to drop.
  function priority(c){
    if (!c || c.sessionType === 'rest' || c.sessionType === 'race') return null;
    const t = c.title + ' ';
    if (/^opener/i.test(t) || /lighter touch|reminder/i.test(t)) return 'useful';
    if (c.blocks.some(b => b.name === 'Long Aerobic Run')) return /first road run/i.test(c.subtitle || '') ? 'useful' : 'key';
    if (/upkeep|^strength|^upper body|technique/i.test(t)) return 'useful';
    if (OPTIONAL.test(t) && !/sled|compromised|simulation|threshold/i.test(t)) return 'optional';
    if (KEY.test(t) || c.blocks.some(b => /^Sled (Push|Pull)/.test(b.name))) return 'key';
    return 'useful';
  }
  const LABEL = { key: 'Key', useful: 'Useful', optional: 'Optional' };

  return { priority, LABEL };
})();

(window.HYROX_FILES = window.HYROX_FILES || {})['coach'] = 'v13'; /* end hyrox v13 */
