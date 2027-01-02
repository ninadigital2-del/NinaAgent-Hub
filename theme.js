// NinaAgent Hub — light / dark mode (D-126).
// 'auto' (default) follows the device; 'light' / 'dark' locks it for this browser.
// Loaded in <head> before the styles so a page never flashes the wrong colours.
// Open pages (and pages inside the Hub frame) follow a change through the storage event.
(function () {
  'use strict';
  var KEY = 'hub_theme';
  var root = document.documentElement;
  var mq = window.matchMedia('(prefers-color-scheme: dark)');

  function mode() {
    var m = null;
    try { m = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
    return m === 'light' || m === 'dark' ? m : 'auto';
  }
  function apply() {
    var m = mode();
    var t = m === 'auto' ? (mq.matches ? 'dark' : 'light') : m;
    root.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0c1326' : '#1b2b55');
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-theme-set') === m));
    });
  }

  window.hubTheme = {
    mode: mode,
    set: function (m) {
      try { if (m === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch (e) { /* ignore */ }
      apply();
    }
  };

  apply();
  if (mq.addEventListener) mq.addEventListener('change', apply); else mq.addListener(apply);
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(); });
  document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-theme-set]') : null;
    if (b) window.hubTheme.set(b.getAttribute('data-theme-set'));
  });
})();
