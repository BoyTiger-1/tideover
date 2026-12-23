const V = 'tideover-230c0e62ba', FILES = ["./","assets/atkinson-hyperlegible-next-latin-ext-wght-normal-C6vrW8VD.woff2","assets/atkinson-hyperlegible-next-latin-wght-normal-BcXVPD7q.woff2","assets/index-4M4TXcrH.js","assets/index-Jo6nFAbl.css","assets/sn-pro-cyrillic-ext-wght-normal-BVeIZMyH.woff2","assets/sn-pro-cyrillic-wght-normal-Df6QHr-a.woff2","assets/sn-pro-latin-ext-wght-normal-BDR1Wv5S.woff2","assets/sn-pro-latin-wght-normal-BsW1ribJ.woff2","assets/sn-pro-vietnamese-wght-normal-BOGCy6A9.woff2","data/before.json","data/beryl.json","data/counties-albers-10m.json","data/counties.json","data/hospitals.json","data/lights.bin","data/metrics.json","data/model.bin","data/model.json","data/replays.json","data/rule.json","data/surroundings.json","data/zips.json","icon.svg","index.html","manifest.webmanifest"];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(q => q.startsWith('tideover-') && q !== V).map(q => caches.delete(q)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // live feeds always go to the network
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); } return r; })));
});
