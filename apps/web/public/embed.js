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
 * No dependencies, nothing written to the page's storage, and nothing of the page read but its address.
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

  function draw(s) {
    var home;
    try { home = new URL(s.site.address).origin; } catch (e) { return; }
    var bot = typeof s.bot === 'string' && s.bot !== '' ? s.bot : 'our assistant';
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
      'background:linear-gradient(135deg,#9a2a12,#c4469a)}',
      '.b b{display:block;font-weight:700;font-size:13.5px;text-align:left}',
      '.b small{display:block;font:400 10px ui-monospace,monospace;color:#6b6a85;text-align:left;margin-top:2px}',
      '.f{position:fixed;right:20px;bottom:18px;z-index:2147483001;width:392px;height:min(600px,calc(100vh - 36px));border:0;',
      'border-radius:24px;background:#fff;box-shadow:0 34px 70px -22px rgba(22,20,58,.55),0 0 0 1px rgba(22,20,58,.07)}',
      '[hidden]{display:none!important}',
      '@media (max-width:480px){.f{right:0;bottom:0;width:100%;height:100%;border-radius:0}.b{right:12px;bottom:12px}}'
    ].join('');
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
    root.appendChild(style);
    root.appendChild(button);

    var frame = null;
    function show() {
      if (frame === null) {
        frame = document.createElement('iframe');
        frame.className = 'f';
        frame.title = bot;
        frame.setAttribute('allow', 'microphone; autoplay');
        frame.setAttribute('data-costumeai', 'frame');
        frame.src = app + '/embed/' + site + '?path=' + encodeURIComponent(location.pathname) + '&host=' + encodeURIComponent(location.origin);
        root.appendChild(frame);
      } else {
        frame.hidden = false;
        frame.contentWindow && frame.contentWindow.postMessage({ type: 'costumeai:open', path: location.pathname }, app);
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
      else if (m.type === 'costumeai:ready') frame.contentWindow.postMessage({ type: 'costumeai:open', path: location.pathname }, app);
      else if (m.type === 'costumeai:navigate' && typeof m.href === 'string') {
        var to;
        try { to = new URL(m.href, home); } catch (x) { return; }
        // Only this website's own pages, and only http(s): never a script, never another website.
        if ((to.protocol === 'https:' || to.protocol === 'http:') && to.origin === home) location.assign(to.href);
      }
    });
    document.body.appendChild(holder);
  }
})();
