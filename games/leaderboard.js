// The shared leaderboard, for any game on this site. README.md says how to add one.
// Leaderboard.start() when a race begins, Leaderboard.finish({ race, laps }) when it ends (seconds),
// and any <button data-leaderboard hidden> in the page opens it.
(() => {
  const tag = document.currentScript, { game, theme = '' } = tag.dataset, local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = local ? 'http://localhost:8787' : 'https://game-leaderboard.tyronesluck.workers.dev';
  const mem = {}, keep = { get(k) { try { return localStorage.getItem(k) ?? mem[k]; } catch { return mem[k]; } }, set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch {} } };
  const player = () => { let p = keep.get('lb.player'); if (!/^[0-9a-f]{32}$/.test(p ?? '')) { p = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); keep.set('lb.player', p); } return p; };
  const time = v => { const t = Math.round(v / 10); return Math.floor(t / 6000) + ':' + String(Math.floor(t / 100) % 60).padStart(2, '0') + '.' + String(t % 100).padStart(2, '0'); };
  async function ask(path, body) {
    const r = await fetch(API + path, { signal: AbortSignal.timeout(12000), ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { code: j.error }); return j;
  }

  /* ---------- the panel ---------- */
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;width:0;height:0'; const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
:host{--bg:#12101a;--ink:#fff;--soft:#c9c2da;--line:rgba(255,255,255,.2);--go:#5a3df0;--goInk:#fff;--mine:#ffd24a;--font:"Segoe UI",system-ui,sans-serif;--head:var(--font);${theme}}
*{box-sizing:border-box;margin:0}
dialog{margin:auto;width:min(480px,calc(100vw - 24px));max-height:calc(100dvh - 24px);padding:24px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);font:500 16px/1.4 var(--font);overflow:auto;touch-action:pan-y;overscroll-behavior:contain}
dialog::backdrop{background:rgba(0,0,0,.6)}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
h2{font:700 34px/1 var(--head)}
button{font:700 16px/1 var(--font);padding:13px 18px;border:1px solid var(--line);border-radius:4px;background:transparent;color:var(--ink);cursor:pointer}
button:hover{border-color:var(--ink)}button:focus-visible,input:focus-visible{outline:3px solid var(--mine);outline-offset:2px}button:disabled{opacity:.6;cursor:default}
form{margin-bottom:20px}form[hidden]{display:none}label{display:block;margin-bottom:8px}
.in{display:flex;gap:8px}input{flex:1;min-width:0;font:600 18px/1 var(--font);padding:12px;border:1px solid var(--soft);border-radius:4px;background:rgba(0,0,0,.25);color:var(--ink);user-select:text;-webkit-user-select:text}
form button{background:var(--go);border-color:var(--go);color:var(--goInk)}
small{display:block;margin-top:8px;font-size:14px;color:var(--soft)}
#say{margin-bottom:14px;font-weight:700}#say:empty{display:none}
[role=group]{display:flex;gap:8px;margin-bottom:8px}[role=group] button{flex:1}[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
table{width:100%;border-collapse:collapse;font-size:18px;font-variant-numeric:tabular-nums}td{padding:8px 0;border-bottom:1px solid var(--line)}td:first-child{min-width:2em;padding-right:12px;color:var(--soft)}td:last-child{text-align:right;font-weight:700}
td:nth-child(2){max-width:0;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.me td{color:var(--mine);font-weight:800}
#note{padding:14px 0;color:var(--soft)}#note:empty{display:none}#note button{margin-left:10px}
@media(max-height:480px){dialog{padding:14px 18px;width:min(620px,calc(100vw - 24px))}h2{font-size:26px}header{margin-bottom:8px}button{padding:10px 14px}td{padding:5px 0}form{margin-bottom:12px}}
</style><dialog aria-labelledby="h"><header><h2 id="h">Leaderboard</h2><button id="x" type="button">Close</button></header>
<form hidden><label for="n"></label><div class="in"><input id="n" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="send"><button id="post">Post time</button></div><small>Everyone can see this name.</small></form>
<p id="say" role="status"></p><div role="group" aria-label="Which times"><button type="button" data-b="race" aria-pressed="true">Race</button><button type="button" data-b="lap" aria-pressed="false">Best lap</button></div><table></table><p id="note"></p></dialog>`;
  const $ = s => root.querySelector(s), dlg = $('dialog'), form = $('form'), input = $('input'); let show = 'race', data = null, you = null, ticket = null, result = null, run = 0, back = null;
  const WHY = { name: 'Pick a different name: 2 to 16 letters or numbers, nothing rude.', ticket: 'This race could not be checked, so it cannot be posted. The next one can.', used: 'This race is already posted.', time: 'This time could not be checked, so it was not posted.', busy: 'Too many tries. Wait a minute, then post again.' };
  function draw() {
    const t = $('table'); t.textContent = ''; for (const b of root.querySelectorAll('[data-b]')) b.setAttribute('aria-pressed', b.dataset.b === show);
    const rows = data?.[show] ?? [], mine = you?.[show], line = (n, who, v, me) => { const r = t.insertRow(); if (me) r.className = 'me'; for (const c of [n, who, time(v)]) r.insertCell().textContent = c; };
    rows.forEach((r, i) => line(i + 1, r.name, r.value, mine?.place === i + 1)); if (mine && mine.place > rows.length) line(mine.place, keep.get('lb.name'), mine.value, true);
    if (data) $('#note').textContent = rows.length ? '' : 'No times yet. Finish a race to post the first one.';
  }
  async function load() {
    const n = $('#note'); if (!data) n.textContent = 'Loading times…';
    try { const d = await ask('/top?game=' + encodeURIComponent(game)); if (you) return; data = d; draw(); }
    catch { if (data) return; n.textContent = 'The leaderboard could not be reached.'; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Try again'; b.onclick = load; n.append(b); }
  }
  function label() { for (const b of document.querySelectorAll('[data-leaderboard]')) { b.hidden = false; b.textContent = result ? 'Post your time' : 'Leaderboard'; } }
  function open() {
    if (dlg.open) return; back = document.activeElement; $('#say').textContent = ''; you = null; data = null; $('table').textContent = ''; form.hidden = !result;
    if (result) { $('label').textContent = `You finished in ${time(result.race * 1000)}. Your name:`; input.value = keep.get('lb.name') ?? ''; }
    dlg.showModal(); (result ? input : $('#x')).focus(); load();
  }
  form.onsubmit = async e => {
    e.preventDefault(); const r = result, name = input.value.trim(), b = $('#post'), say = $('#say'); if (!r || b.disabled) return; if (!name) { say.textContent = WHY.name; return; }
    b.disabled = true; b.textContent = 'Posting…'; say.textContent = '';
    try {
      const t = await r.ticket; if (!t) throw Object.assign(new Error, { code: 'ticket' });
      const d = await ask('/score', { ticket: t, player: player(), name, race: r.race, laps: r.laps }); keep.set('lb.name', name); if (result === r) result = null; data = d; you = d.you; form.hidden = true; draw();
      say.textContent = `Posted. You are number ${you.race.place} for the race and number ${you.lap.place} for the best lap.`; $('#x').focus();
    } catch (x) { say.textContent = WHY[x.code] ?? 'The leaderboard could not be reached. Your time is still here, so try again.'; if (/^(ticket|used|time)$/.test(x.code)) { if (result === r) result = null; form.hidden = true; } else if (x.code === 'name') input.focus(); }
    b.disabled = false; b.textContent = 'Post time'; label();
  };
  for (const b of root.querySelectorAll('[data-b]')) b.onclick = () => { show = b.dataset.b; draw(); };
  $('#x').onclick = () => dlg.close(); dlg.onclick = e => { if (e.target !== dlg) return; const b = dlg.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dlg.close(); };
  dlg.addEventListener('close', () => back?.focus?.({ preventScroll: true }));
  addEventListener('keydown', e => { if (dlg.open) e.stopImmediatePropagation(); }, true); // typing a name must not drive the car
  document.addEventListener('click', e => { if (e.target.closest?.('[data-leaderboard]')) open(); });
  const ready = () => { document.body.append(host); label(); }; document.readyState === 'loading' ? addEventListener('DOMContentLoaded', ready) : ready();

  window.Leaderboard = {
    open,
    start() { const n = ++run; result = null; label(); ticket = ask('/start', { game }).then(j => j.ticket, () => new Promise(r => setTimeout(r, 2500)).then(() => n === run ? ask('/start', { game }).then(j => j.ticket, () => null) : null)); },
    finish({ race, laps }) { if (!ticket) return; result = { race, laps: [...laps], ticket }; ticket = null; label(); }
  };
})();
