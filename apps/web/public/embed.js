/*
 * The assistant on your website. Put this line on any page of it:
 *
 *   <script src="https://<this app>/embed.js" data-site="<your website's id>" async></script>
 *
 * It asks the app whether the website's assistant is on, and if it is, draws a button in the corner of the page.
 * The button opens the chat in a frame, served by the app (/embed/<id>) and allowed to show only on the website's
 * own origins. A link clicked in the chat takes this page there, and only when the link is on the website's own
 * address. No key is in this file or in the page: the website's secret key belongs on its server.
 *
 * What it keeps and reads of the page (saved chats, 0244):
 *   - one random id in this website's storage (`costumeai.visitor`), so the visitor's chats are theirs when they
 *     come back; the app keeps only a fingerprint of it. And the side the chat sits on (`costumeai.side.<id>`).
 *   - when a question is sent, the words of the page as it is shown (its <main>, else its <body>), without form
 *     fields, password fields, menus, the footer or scripts, at most 20,000 characters: sent with that question and
 *     kept nowhere. The app's lib/page-text.ts reads its own pages the same way.
 *   - once, the page's look: its first button's colour and roundness, and its font, for the chat to match.
 * The chat asks for its size (corner, side panel, full view) and this page draws the frame so; on a phone it is
 * always the whole screen. No dependencies.
 */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || window.costumeaiAssistant) return;
  var site = me.getAttribute('data-site') || '';
  if (!/^site_[0-9a-f]{32}$/.test(site)) return;
  var app;
  try { app = new URL(me.src, location.href).origin; } catch (e) { return; }
  window.costumeaiAssistant = true;

  fetch(app + '/api/sites/' + site + '/settings?path=' + encodeURIComponent(location.pathname), { credentials: 'omit' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (s) { if (s && s.on === true && s.site && typeof s.site.address === 'string') draw(s); })
    .catch(function () { /* the assistant is not offered here */ });

  function kept(key, make) {
    try {
      var v = localStorage.getItem(key);
      if (v) return v;
      v = make();
      if (v) localStorage.setItem(key, v);
      return v;
    } catch (e) { return make(); }
  }
  function keep(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* a private window keeps nothing */ } }

  function newVisitor() {
    var b = new Uint8Array(16);
    window.crypto.getRandomValues(b);
    var s = '';
    for (var i = 0; i < b.length; i++) s += ('0' + b[i].toString(16)).slice(-2);
    return s;
  }

  var SKIP = 'input,textarea,select,[contenteditable],[type=password],script,style,noscript,template,svg,nav,footer,[hidden],[aria-hidden="true"],[data-costumeai-assistant],iframe';
  var BLOCK = /^(block|flex|grid|list-item|table|table-row|table-cell|flow-root)$/;
  var MAX = 20000;
  // A block whose words do not end a sentence (a heading, a list item) is ended with a full stop, as lib/page-text.ts does.
  var CLOSED = /[.!?:;\u2026\u0964\u3002]["'\u201d\u2019)\]]*$/;

  function pageText() {
    var root = document.querySelector('main') || document.body;
    var out = [], size = 0;
    (function walk(el) {
      for (var n = el.firstChild; n && size <= MAX; n = n.nextSibling) {
        if (n.nodeType === 3) {
          var t = n.nodeValue || '';
          if (t) { out.push(t.trim() ? t : ' '); size += t.length; }
          continue;
        }
        if (n.nodeType !== 1 || n.matches(SKIP)) continue;
        var css = getComputedStyle(n);
        if (css.display === 'none' || css.visibility === 'hidden') continue;
        var block = BLOCK.test(css.display) || n.tagName === 'BR';
        if (!block) { walk(n); continue; }
        out.push('\n');
        var from = out.length;
        walk(n);
        var said = '';
        for (var k = out.length - 1; k >= from && said === ''; k--) said = out[k].replace(/\s+$/, '');
        if (said !== '' && !CLOSED.test(said)) out.push('.');
        out.push('\n');
      }
    })(root);
    var text = out.join('').split('\n').map(function (l) { return l.replace(/[ \t\f\v\r\u00a0]+/g, ' ').trim(); })
      .filter(function (l) { return l !== ''; }).join('\n');
    return text.length > MAX ? text.slice(0, MAX) : text;
  }

  function pageLook() {
    var look = {};
    try {
      var buttons = document.querySelectorAll('button, a.button, [class*=btn]');
      for (var i = 0; i < buttons.length && i < 60; i++) {
        var b = buttons[i];
        if (b.closest('[data-costumeai-assistant]')) continue;
        var css = getComputedStyle(b);
        var bg = css.backgroundColor;
        if (!bg || bg === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(bg)) continue;
        look.accent = bg;
        look.radius = css.borderTopLeftRadius;
        break;
      }
      if (!look.accent) {
        var a = document.querySelector('a[href]');
        if (a) look.accent = getComputedStyle(a).color;
      }
      look.font = getComputedStyle(document.body).fontFamily;
    } catch (e) { /* the chat keeps its own look */ }
    return look;
  }

  function draw(s) {
    var home;
    try { home = new URL(s.site.address).origin; } catch (e) { return; }
    var bot = typeof s.bot === 'string' && s.bot !== '' ? s.bot : 'our assistant';
    var visitor = kept('costumeai.visitor', newVisitor);
    var sideKey = 'costumeai.side.' + site;
    var holder = document.createElement('div');
    holder.setAttribute('data-costumeai-assistant', '');
    var root = holder.attachShadow ? holder.attachShadow({ mode: 'open' }) : holder;
    var style = document.createElement('style');
    style.textContent = [
      ':host{all:initial}',
      '.b{position:fixed;right:20px;bottom:18px;z-index:2147483000;display:flex;align-items:center;gap:11px;border:0;cursor:pointer;',
      'background:#fff;color:#1b1838;border-radius:999px;padding:8px 20px 8px 8px;font:400 13px/1.2 Inter,system-ui,sans-serif;',
      'box-shadow:0 18px 38px -14px rgba(22,20,58,.5),0 0 0 1px rgba(22,20,58,.07)}',
      '.b:focus-visible{outline:3px solid #9a2a12;outline-offset:3px}',
      '.a{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;flex:none;color:#fff;',
      'background:var(--ac,linear-gradient(135deg,#9a2a12,#c4469a))}',
      '.b b{display:block;font-weight:700;font-size:13.5px;text-align:left}',
      '.b small{display:block;font:400 10px ui-monospace,monospace;color:#6b6a85;text-align:left;margin-top:2px}',
      '.f{position:fixed;right:20px;bottom:18px;z-index:2147483001;width:392px;height:min(600px,calc(100vh - 36px));border:0;',
      'border-radius:24px;background:#fff;box-shadow:0 34px 70px -22px rgba(22,20,58,.55),0 0 0 1px rgba(22,20,58,.07)}',
      '.l .b,.l .f{right:auto;left:20px}',
      '.f.side{top:0;bottom:0;right:0;width:max(50vw,440px);max-width:100vw;height:100vh;border-radius:0}',
      '.l .f.side{left:0;right:auto}',
      '.f.full{top:0;left:0;right:0;bottom:0;width:100vw;height:100vh;border-radius:0;box-shadow:none}',
      '[hidden]{display:none!important}',
      '@media (max-width:480px){.f,.f.side,.f.full,.l .f{top:0;right:0;left:0;bottom:0;width:100%;height:100%;border-radius:0}.b,.l .b{right:12px;left:auto;bottom:12px}}'
    ].join('');
    var wrap = document.createElement('div');
    if (kept(sideKey, function () { return ''; }) === 'left') wrap.className = 'l';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'b';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('data-costumeai', 'open');
    var avatar = document.createElement('span');
    avatar.className = 'a';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>';
    var words = document.createElement('span');
    var name = document.createElement('b');
    name.textContent = 'Ask ' + bot;
    var line = document.createElement('small');
    line.textContent = 'Answers from our library';
    words.appendChild(name);
    words.appendChild(line);
    button.appendChild(avatar);
    button.appendChild(words);
    wrap.appendChild(button);
    root.appendChild(style);
    root.appendChild(wrap);

    var frame = null;
    var look = pageLook();
    function opened() {
      return { type: 'costumeai:open', path: location.pathname, visitor: visitor, look: look };
    }
    function show() {
      if (frame === null) {
        frame = document.createElement('iframe');
        frame.className = 'f';
        frame.title = bot;
        frame.setAttribute('allow', 'microphone; autoplay');
        frame.setAttribute('data-costumeai', 'frame');
        frame.src = app + '/embed/' + site + '?path=' + encodeURIComponent(location.pathname) + '&host=' + encodeURIComponent(location.origin);
        wrap.appendChild(frame);
      } else {
        frame.hidden = false;
        frame.contentWindow && frame.contentWindow.postMessage(opened(), app);
      }
      button.hidden = true;
      button.setAttribute('aria-expanded', 'true');
    }
    function hide() {
      if (frame !== null) frame.hidden = true;
      button.hidden = false;
      button.setAttribute('aria-expanded', 'false');
      button.focus();
    }
    button.addEventListener('click', show);
    window.addEventListener('message', function (e) {
      if (frame === null || e.source !== frame.contentWindow || e.origin !== app) return;
      var m = e.data;
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'costumeai:close') hide();
      else if (m.type === 'costumeai:ready') frame.contentWindow.postMessage(opened(), app);
      else if (m.type === 'costumeai:read' && typeof m.id === 'string') {
        var text = '';
        try { text = pageText(); } catch (x) { /* the question goes without the page */ }
        frame.contentWindow.postMessage({ type: 'costumeai:page', id: m.id, text: text, title: document.title.slice(0, 300) }, app);
      } else if (m.type === 'costumeai:layout') {
        var size = m.size === 'side' || m.size === 'full' ? m.size : 'corner';
        frame.className = size === 'corner' ? 'f' : 'f ' + size;
        var left = m.side === 'left';
        wrap.className = left ? 'l' : '';
        keep(sideKey, left ? 'left' : 'right');
        if (typeof m.accent === 'string' && /^#[0-9a-f]{6}$/.test(m.accent)) avatar.style.setProperty('--ac', m.accent);
      } else if (m.type === 'costumeai:navigate' && typeof m.href === 'string') {
        var to;
        try { to = new URL(m.href, home); } catch (x) { return; }
        // Only this website's own pages, and only http(s): never a script, never another website.
        if ((to.protocol === 'https:' || to.protocol === 'http:') && to.origin === home) location.assign(to.href);
      }
    });
    document.body.appendChild(holder);
  }
})();
