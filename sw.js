/* HYROX Daily service worker - keeps a full copy of the app on the phone.
   The copy opens straight away, with or without signal. When a new version is
   uploaded it downloads in the background, every file is checked (complete, and
   from the same version), and only then can it take over. A half-finished
   upload is ignored and the working copy stays.
   VERSION is set by stamp.py along with the stamp at the end of every file. */
const BUILD = 'v18';
const VERSION = 'hyrox-daily-' + BUILD;
const TEXT = [
  'index.html',
  'css/style.css',
  'js/pictograms.js',
  'js/pictograms-mobility.js',
  'js/program-data.js',
  'js/routines-data.js',
  'js/store.js',
  'js/timebox.js',
  'js/fuel-data.js',
  'js/fuel.js',
  'js/mobility.js',
  'js/coach.js',
  'js/sim.js',
  'js/targets.js',
  'js/watch.js',
  'js/hubsync.js',
  'js/app.js',
];
const OTHER = [
  'manifest.webmanifest',
  'fonts/bebas-neue-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-latin-500-normal.woff2',
  'fonts/ibm-plex-sans-latin-600-normal.woff2',
  'fonts/ibm-plex-sans-latin-700-normal.woff2',
  'fonts/ibm-plex-mono-latin-500-normal.woff2',
  'fonts/ibm-plex-mono-latin-600-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-64.png',
];

async function fetchChecked(file, isText){
  const res = await fetch(`${file}?v=${BUILD}`, { cache: 'reload' });
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  if (isText){
    const end = (await res.clone().text()).trimEnd().slice(-40);
    if (!end.includes(`end hyrox ${BUILD} `)) throw new Error(`${file}: incomplete or a different version`);
  }
  return res;
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const got = await Promise.all([...TEXT.map(f => fetchChecked(f, true).then(r => [f, r])), ...OTHER.map(f => fetchChecked(f, false).then(r => [f, r]))]);
    const cache = await caches.open(VERSION);
    await Promise.all(got.map(([f, r]) => cache.put(f, r)));
  })());
});

self.addEventListener('message', event => {
  const d = event.data || {};
  if (d.type === 'activate') self.skipWaiting();
  if (d.type === 'build' && event.ports[0]) event.ports[0].postMessage(BUILD);
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('hyrox-daily-') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const home = new URL('./', self.location).pathname;
  if (!url.pathname.startsWith(home)) return;
  const file = url.pathname.slice(home.length) || 'index.html';
  const other = url.searchParams.get('v');
  if (other && 'v' + other.replace(/^v/, '') !== BUILD) return;      // a page from another version fetches its own files
  event.respondWith(
    caches.open(VERSION).then(c => c.match(file)).then(hit => hit || fetch(req))
  );
});
