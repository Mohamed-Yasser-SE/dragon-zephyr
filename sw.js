const C='dz-v34',F=["index.html", "mp.js", "fx.js", "farm.js", "world.js", "roar.js", "account.js","friends.js","modes.js", "look.js", "ui.js", "ui.css", "hero.jpg", "fonts/cairo-arabic-400.woff2", "fonts/cairo-arabic-700.woff2", "fonts/cairo-arabic-900.woff2", "fonts/cairo-latin-400.woff2", "fonts/cairo-latin-700.woff2", "fonts/cinzel.woff2", "controls.js", "animals.js", "bone.js", "logo.svg", "models.js", "trees.js", "sounds.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./',...F].map(u=>new Request(u,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('dz-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
/* the page itself: newest when online. Everything else: from the saved copy */
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(r.mode==='navigate'?fetch(r).catch(()=>caches.match('./')):caches.match(r).then(x=>x||fetch(r)))});
