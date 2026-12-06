/* Church Hub — Siamsil Technologies, Inc. Offline cache (app shell only; records stay in localStorage). */
const CACHE='cmm-v2.2.0';
const SHELL=['./','index.html','style.css','siamsil-theme.css','theme.js','brand.svg','learning.js','app.js','qr.js','icon.svg','manifest.webmanifest'];
const shellUrls=new Set(SHELL.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('cmm-')&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!shellUrls.has(e.request.url))return;
  e.respondWith(fetch(e.request).then(async r=>{if(r.ok){try{const cache=await caches.open(CACHE);await cache.put(e.request,r.clone());}catch{/* network response remains valid */}}return r;}).catch(async()=>{const cache=await caches.open(CACHE);return await cache.match(e.request)||Response.error();}));
});
