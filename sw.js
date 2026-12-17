const C="wn-v3";
self.addEventListener("install",e=>{
  e.waitUntil(caches.open(C).then(c=>c.addAll(["/","/manifest.webmanifest?v=5","/favicon.svg?v=5","/favicon.png?v=5","/icon-192.png","/icon-512.png"])).then(()=>self.skipWaiting()))
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))
});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin)return;
  if(u.pathname==="/favicon.svg"||u.pathname==="/favicon.png"||u.pathname==="/icon-192.png"||u.pathname==="/icon-512.png"||u.pathname==="/manifest.webmanifest"){
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
    return;
  }
  e.respondWith(fetch(e.request).then(r=>{
    if(r.ok&&e.request.mode==="navigate"){
      const cl=r.clone();
      caches.open(C).then(c=>c.put("/",cl));
    }
    return r;
  }).catch(()=>caches.match(e.request).then(r=>r||caches.match("/"))))
});
self.addEventListener("push",e=>{
  let d={title:"wishnite.com",body:"Create a personalized greeting today!",url:"/",icon:"/icon-192.png",badge:"/icon-192.png",action:"Create Card"};
  try{d=Object.assign(d,e.data.json())}catch(_){}
  const o={
    body:d.body,
    icon:d.icon||"/icon-192.png",
    badge:d.badge||"/icon-192.png",
    tag:"wishnite-daily",
    renotify:!0,
    requireInteraction:!0,
    actions:[{action:"open",title:d.action||"Create Card"}],
    data:{url:d.url||"/"}
  };
  if(d.image)o.image=d.image;
  e.waitUntil(self.registration.showNotification(d.title||"wishnite.com",o));
});
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  const u=e.notification.data?.url||"/";
  e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:!0}).then(cs=>{
    for(const c of cs){if("focus" in c){c.navigate(u);return c.focus()}}
    return clients.openWindow(u);
  }))
});
