/*
 * CareerPath Africa promo popup for the main website (careerpathafrica.com).
 * Added once to the WordPress header: <script src="https://app.careerpathafrica.com/promo.js" async></script>
 * It shows the promo an admin has switched on for "careerpathafrica.com" in CareerPath › Admin › Promotions.
 * The popup lives in a shadow root, so the WordPress theme's styles can't change it, and it uses CareerPath's
 * own font (Bricolage Grotesque) and colours.
 */
(function () {
  if (window.__cpaPromo) return;
  window.__cpaPromo = true;
  var APP = 'https://app.careerpathafrica.com';
  var API = APP + '/api/v1/promos/public';
  var WEEK = 7 * 86400000;

  function store(id) { try { return JSON.parse(localStorage.getItem('cpa:promo:' + id) || '{}'); } catch (e) { return {}; } }
  function remember(id, patch) {
    try { var s = store(id); for (var k in patch) s[k] = patch[k]; localStorage.setItem('cpa:promo:' + id, JSON.stringify(s)); } catch (e) { /* storage blocked */ }
  }
  function due(p) {
    var s = store(p.id);
    if (s.closedAt && Date.now() - s.closedAt < WEEK) return false;
    if (p.frequency === 'ONCE' && s.seenAt) return false;
    if (p.frequency === 'DAILY' && s.seenAt && new Date(s.seenAt).toDateString() === new Date().toDateString()) return false;
    return true;
  }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function link(u) { return /^https?:\/\//.test(u) ? u : APP + u; }
  function initials(n) { return String(n).replace(/\s*\(.*\)\s*$/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(); }

  function font() {
    if (document.getElementById('cpa-promo-font')) return;
    var l = document.createElement('link');
    l.id = 'cpa-promo-font'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&display=swap';
    document.head.appendChild(l);
  }

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:"Bricolage Grotesque","Segoe UI",system-ui,sans-serif}',
    '.dim{position:fixed;inset:0;z-index:2147483000;background:rgba(7,20,60,.62);display:flex;align-items:flex-end;justify-content:center}',
    '.card{position:relative;width:100%;max-height:94vh;overflow-y:auto;background:#fff;border-radius:26px 26px 0 0;box-shadow:0 30px 80px rgba(0,0,0,.45)}',
    '@media (min-width:640px){.dim{align-items:center;padding:24px}.card{max-width:600px;border-radius:28px}}',
    '.art{position:relative;color:#fff;background:#0B36A8 center/cover;padding:24px 24px 28px;display:flex;flex-direction:column;gap:16px}',
    '@media (min-width:640px){.art{padding:28px 32px 32px}}',
    '.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,32,97,.35),rgba(7,32,97,.85));pointer-events:none}',
    '.top{position:relative;display:flex;justify-content:space-between;align-items:flex-start;gap:12px}',
    '.pill{display:inline-flex;border-radius:999px;background:rgba(255,255,255,.18);padding:6px 12px;font-size:11.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}',
    '.x{width:36px;height:36px;flex-shrink:0;border:0;border-radius:50%;background:rgba(255,255,255,.95);color:#0A1B4D;font-size:20px;font-weight:800;line-height:1;cursor:pointer}',
    'h2{position:relative;margin:0;font-size:30px;font-weight:800;line-height:1.04;letter-spacing:-.02em;color:#fff;text-wrap:balance}',
    '@media (min-width:640px){h2{font-size:38px}}',
    '.sub{position:relative;margin:0;font-size:16px;font-weight:600;color:#DCE6FF}',
    '.when{position:relative;margin:0;font-size:14px;font-weight:700;color:#fff}',
    '.count{position:relative;display:flex;gap:8px}',
    '.count div{width:62px;border-radius:12px;background:#fff;color:#0A1B4D;padding:8px 0;text-align:center}',
    '.count b{display:block;font-size:24px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums}',
    '.count span{display:block;margin-top:4px;font-size:10.5px;font-weight:600;color:#6B7699}',
    '.spk{position:relative;list-style:none;margin:0;padding:8px 0 4px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px 12px}',
    '.spk li{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}',
    '.ph{width:72px;height:72px;border-radius:14px;overflow:hidden;background:#FFFDF8;color:#3F6FE8;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:800;box-shadow:0 10px 22px rgba(7,32,97,.22);transform:rotate(-3deg);transition:transform .2s}',
    '.spk li:hover .ph{transform:none}',
    '.ph img{width:100%;height:100%;object-fit:cover;display:block}',
    '.nm{font-size:11.5px;font-weight:700;line-height:1.2;color:#fff}',
    '.foot{display:flex;flex-direction:column;gap:12px;padding:20px 24px 24px}',
    '@media (min-width:640px){.foot{padding:20px 32px 28px}}',
    '.body{margin:0;font-size:14.5px;line-height:1.6;color:#3B4A72}',
    '.go{height:52px;border:0;border-radius:12px;background:#3F6FE8;color:#fff;font-size:16px;font-weight:800;cursor:pointer}',
    '.go:hover{background:#2F57C9}',
    '.later{height:36px;border:0;background:none;color:#6B7699;font-size:13.5px;font-weight:700;cursor:pointer}',
    '.later:hover{color:#0A1B4D}',
    'button:focus-visible{outline:3px solid #9DB8FF;outline-offset:2px}',
  ].join('');

  function show(p) {
    font();
    var host = document.createElement('div');
    host.id = 'cpa-promo';
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var title = p.event ? p.event.title : p.headline;
    var sub = p.event && p.headline !== p.event.title ? p.headline : '';
    var when = '';
    if (p.event) {
      var d = new Date(p.event.startsAt);
      when = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Douala' }) + ' · ' +
        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Douala' }) + ' WAT · free, online';
    }
    var bg = p.imageUrl ? p.imageUrl : APP + '/events/hero-hex.svg';
    var speakers = (p.speakers || []).map(function (s) {
      return '<li><span class="ph">' + (s.photo ? '<img src="' + esc(s.photo) + '" alt="">' : esc(initials(s.name))) + '</span><span class="nm">' + esc(s.name) + '</span></li>';
    }).join('');
    root.innerHTML = '<style>' + CSS + '</style>' +
      '<div class="dim"><div class="card" role="dialog" aria-modal="true" aria-labelledby="t">' +
        '<div class="art" style="background-image:url(\'' + esc(bg) + '\')">' + (p.imageUrl ? '<div class="shade"></div>' : '') +
          '<div class="top">' + (p.eyebrow ? '<span class="pill">' + esc(p.eyebrow) + '</span>' : '<span></span>') + '<button class="x" aria-label="Close">×</button></div>' +
          '<h2 id="t">' + esc(title) + '</h2>' +
          (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') +
          (when ? '<p class="when">' + esc(when) + '</p>' : '') +
          (p.countdownTo ? '<div class="count" role="timer"></div>' : '') +
          (speakers ? '<ul class="spk" aria-label="Speakers">' + speakers + '</ul>' : '') +
        '</div>' +
        '<div class="foot">' + (p.body ? '<p class="body">' + esc(p.body) + '</p>' : '') +
          '<button class="go">' + esc(p.buttonLabel) + '</button><button class="later">Not now</button></div>' +
      '</div></div>';
    document.body.appendChild(host);

    var count = root.querySelector('.count');
    function tick() {
      if (!count) return;
      var left = Math.max(0, new Date(p.countdownTo).getTime() - Date.now());
      if (!left) { count.style.display = 'none'; return; }
      var parts = [[Math.floor(left / 86400000), 'days'], [Math.floor(left / 3600000) % 24, 'hours'], [Math.floor(left / 60000) % 60, 'min'], [Math.floor(left / 1000) % 60, 'sec']];
      count.innerHTML = parts.map(function (x) { return '<div><b>' + String(x[0]).padStart(2, '0') + '</b><span>' + x[1] + '</span></div>'; }).join('');
    }
    tick();
    var timer = setInterval(tick, 1000);
    function close() { remember(p.id, { closedAt: Date.now() }); clearInterval(timer); document.removeEventListener('keydown', onKey); host.remove(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    root.querySelector('.x').addEventListener('click', close);
    root.querySelector('.later').addEventListener('click', close);
    root.querySelector('.dim').addEventListener('click', function (e) { if (e.target === root.querySelector('.dim')) close(); });
    root.querySelector('.go').addEventListener('click', function () {
      try { navigator.sendBeacon ? navigator.sendBeacon(API + '/' + p.id + '/clicked') : fetch(API + '/' + p.id + '/clicked', { method: 'POST', keepalive: true }); } catch (e) { /* counting is best effort */ }
      remember(p.id, { closedAt: Date.now() });
      window.location.href = link(p.buttonUrl);
    });
    root.querySelector('.go').focus();
    remember(p.id, { seenAt: Date.now() });
    fetch(API + '/' + p.id + '/shown', { method: 'POST' }).catch(function () {});
  }

  function start() {
    fetch(API + '/current?site=website').then(function (r) { return r.ok ? r.json() : null; }).then(function (p) {
      if (!p || !p.id || !due(p)) return;
      if (p.trigger === 'SCROLL') {
        var onScroll = function () {
          var el = document.scrollingElement || document.documentElement;
          if (el.scrollTop + window.innerHeight >= el.scrollHeight * 0.5) { window.removeEventListener('scroll', onScroll); show(p); }
        };
        window.addEventListener('scroll', onScroll, { passive: true });
      } else setTimeout(function () { show(p); }, p.trigger === 'NOW' ? 600 : 5000);
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
