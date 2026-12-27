{
  const $ = id => document.getElementById(id), view = $('view'), menu = $('menu'), ap = $('ap');
  let tt, cur = 0, last = 0, acc = 0, touch = null;
  window.toast = t => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2800); };
  const route = () => { const h = location.hash.slice(1); return Object.hasOwn(PAGES, h) ? h : 'home'; };
  const busy = () => menu.open || ap.open || route() !== 'home';

  // Homepage slides: same thresholds and timing as the reference site
  function show(n, from) {
    PANELS.forEach((_, i) => { const s = $('sl' + i); s.classList.toggle('on', i === n); s.classList.toggle('off', i === from); s.setAttribute('aria-hidden', i !== n); $('im' + i).classList.toggle('on', i === n); $('im' + i).setAttribute('aria-hidden', i !== n); });
    document.querySelectorAll('[data-go]').forEach((b, i) => i === n ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
    $('cur').textContent = '0' + (n + 1); $('prev').disabled = n === 0; $('next').disabled = n === PANELS.length - 1;
    $('say').textContent = `Slide ${n + 1} of ${PANELS.length}: ${PANELS[n][1]}`;
  }
  function go(n) { n = Math.max(0, Math.min(PANELS.length - 1, n)); if (n === cur) return; const f = cur; cur = n; last = performance.now(); acc = 0; show(n, f); }
  function approach() {
    const p = PANELS[cur], nx = PANELS[cur + 1];
    ap.innerHTML = `<button class="x" data-close aria-label="Close">&times;</button><h2 id="apT">${p[1]}<i>.</i></h2><p><b>${p[4]}.</b> ${p[6]}</p><ul>${p[5].map(x => `<li>${x}</li>`).join('')}</ul>${cur === 2 ? '<a class="btn" href="#connect">See the order demo</a>' : ''}${nx ? `<button class="nextb" id="apN">Next: ${nx[1]} ${ICON.right}</button>` : ''}`;
    if (nx) $('apN').onclick = () => { go(cur + 1); approach(); };
    if (!ap.open) ap.showModal();
  }
  function homeSetup() {
    show(cur, -1);
    $('ex').onclick = approach; $('cue').onclick = () => go(cur === PANELS.length - 1 ? 0 : cur + 1);
    $('prev').onclick = () => go(cur - 1); $('next').onclick = () => go(cur + 1);
    document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(+b.dataset.go));
    const pf = $('pf');
    pf.addEventListener('wheel', e => { if (e.ctrlKey || busy()) return; e.preventDefault(); if (performance.now() - last < 1000) return;
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1); if (Math.sign(d) !== Math.sign(acc)) acc = 0; acc += d; if (Math.abs(acc) >= 65) go(cur + Math.sign(acc)); }, {passive:false});
    pf.ontouchstart = e => { touch = [e.touches[0].clientX, e.touches[0].clientY]; };
    pf.ontouchend = e => { if (!touch || busy()) return; const t = e.changedTouches[0], x = touch[0] - t.clientX, y = touch[1] - t.clientY, d = Math.abs(x) > Math.abs(y) ? x : y; touch = null; if (Math.abs(d) > 45) go(cur + Math.sign(d)); };
  }
  function render(focusId) {
    const r = route(); view.innerHTML = PAGES[r](); document.body.classList.toggle('home', r === 'home');
    if (r === 'home') homeSetup();
    if (r === 'economics') simSetup();
    if (['brand', 'supplier', 'admin'].includes(r)) portalSetup(render);
    view.querySelectorAll('.ph').forEach(b => b.onclick = () => toast('Placeholder. Real contact details come later.'));
    if (typeof focusId === 'string') $(focusId)?.focus({preventScroll:true});
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-menu]')) menu.showModal();
    const d = e.target.closest('dialog'); if (d && (e.target === d || e.target.closest('[data-close], a'))) d.close();
  });
  addEventListener('keydown', e => { if (busy() || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = {ArrowDown:1, ArrowRight:1, PageDown:1, ArrowUp:-1, ArrowLeft:-1, PageUp:-1}[e.key]; if (k) { e.preventDefault(); go(cur + k); } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(PANELS.length - 1); });
  addEventListener('hashchange', () => { render(); scrollTo({top:0, behavior:'instant'}); view.focus({preventScroll:true}); });
  render();
}
