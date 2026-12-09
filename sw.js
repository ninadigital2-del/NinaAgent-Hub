// GEM Hub service worker — notifications ONLY (D-025, ADR-OS-009).
// No fetch handler and no cache: pages and data always come from the network,
// so nothing stale or confidential is ever served from here.
'use strict';

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

// Only pages inside the Hub may be opened from a notification.
function safeUrl(u) {
  var scope = self.registration.scope;
  try {
    var x = new URL(u || 'index.html', scope);
    return x.href.indexOf(scope) === 0 ? x.href : scope;
  } catch (e) { return scope; }
}

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'GEM Hub').slice(0, 80), {
    body: String(d.body || '').slice(0, 240),
    tag: d.tag ? String(d.tag).slice(0, 60) : undefined,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-72.png',
    lang: 'th',
    data: { url: safeUrl(d.url) }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = safeUrl(e.notification.data && e.notification.data.url);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    var win = list.filter(function (c) { return c.url.indexOf(self.registration.scope) === 0; })[0];
    if (win && win.navigate) {
      return win.navigate(url).then(function (c) { return (c || win).focus(); }).catch(function () { return self.clients.openWindow(url); });
    }
    return self.clients.openWindow(url);
  }));
});

// The browser replaced the subscription: subscribe again with the same key.
// The Hub page uploads the new one to gem-edge the next time it opens.
self.addEventListener('pushsubscriptionchange', function (e) {
  var opts = e.oldSubscription && e.oldSubscription.options;
  if (opts) e.waitUntil(self.registration.pushManager.subscribe(opts).catch(function () { /* page will retry */ }));
});
