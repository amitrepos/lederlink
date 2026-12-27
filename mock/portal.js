let openOrder = 'LL-2038';
const bar = r => `<div class="pbar"><div><b>Lederlink Connect demo</b>${[['brand','Brand view'],['supplier','Supplier view'],['admin','Lederlink admin']].map(x => `<a href="#${x[0]}"${x[0] === r ? ' aria-current="page"' : ''}>${x[1]}</a>`).join('')}<button id="reset">Reset demo</button></div></div>`;
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function orderRow(o, admin) {
  const h = health(o), n = o.done.length, on = openOrder === o.id;
  return `<button class="order" data-o="${o.id}" id="o-${o.id}" aria-expanded="${on}"><span class="dial" style="--p:${h.pct}">${h.pct}%</span><span><b>${o.item}</b><small>${o.id}, ${o.qty.toLocaleString('en-GB')} pieces</small><small>${admin ? `${o.brand}, ${o.factory}` : o.place}</small></span>
  <span class="line-w"><span class="line">${STAGES.map((s, i) => `<i class="${i < n ? 'done' : i === n ? 'now' : ''}"></i>`).join('')}</span><small>${h.shipped ? 'All stages complete' : `Now: ${STAGES[n][0].toLowerCase()}, planned by ${fmt(plan(o, n))}`}</small></span>
  <span class="st"><b class="${h.cls}">${h.k}${h.delay > 0 && !h.shipped ? `, ${count(h.delay, 'day')}` : ''}</b><small>${h.shipped ? 'Shipped' : 'Expected to ship'} ${fmt(h.ship)}</small></span></button>${on ? orderBox(o) : ''}`;
}
function orderBox(o) {
  const n = o.done.length, h = health(o), ups = S.updates.filter(u => u.order === o.id && u.status === 'verified').sort((a, b) => b.id - a.id);
  const docs = [['Purchase order', true], ['Sample inspection report', n > 1], ['Inline inspection report', n > 4], ['Final inspection report', n > 6], ['Packing list and shipping documents', n > 7]];
  return `<div class="box"><div><h2>Timeline</h2><table><thead><tr><th>Stage</th><th>Planned</th><th>Actual or expected</th></tr></thead><tbody>${STAGES.map((s, i) => { const d = i < n ? o.done[i] : h.delay, t = plan(o, i) + d * DAY; return `<tr><td>${i === n ? `<b>${s[0]}</b>` : s[0]}</td><td>${fmt(plan(o, i))}</td><td class="${d > 5 ? 'bad' : d > 0 ? 'warn' : i < n ? 'ok' : ''}">${i < n ? 'Done ' : 'Expected '}${fmt(t)}</td></tr>`; }).join('')}</tbody></table></div>
  <div><h2>Verified updates</h2><ul class="feed">${ups.length ? ups.map(u => `<li>${esc(u.note)}<small>${STAGES[u.stage][0]}, ${fmt(ms(u.date))}. Photo: ${esc(u.photo || 'none')}. Verified by Lederlink.</small></li>`).join('') : '<li>No verified updates yet. The first one appears here once our staff have checked it.</li>'}</ul>
  <h2 style="margin-top:26px">Reports and documents</h2><ul class="feed">${docs.map(d => `<li class="row" style="justify-content:space-between"><span>${d[0]}</span>${d[1] ? '<b class="ok">Ready</b>' : '<span class="note">Not due yet</span>'}</li>`).join('')}</ul></div></div>`;
}
const summary = os => { const c = {}; os.forEach(o => { const k = health(o).k; c[k] = (c[k] || 0) + 1; }); return ['Late', 'At risk', 'On track', 'Shipped'].filter(k => c[k]).map(k => `${c[k]} ${k.toLowerCase()}`).join(', '); };
const rank = {Late:0, 'At risk':1, 'On track':2, Shipped:3};
const sorted = os => [...os].sort((a, b) => rank[health(a).k] - rank[health(b).k]);
const factory = 'Factory Chennai 1';
Object.assign(PAGES, {
connect: () => `<div class="loginpage"><div class="l"><h1 class="h">Lederlink Connect</h1><p class="lead" style="margin:14px 0 36px">Your orders and their real status, in one place.</p><ul><li>Order tracking</li><li>Production progress</li><li>Quality and inspection reports</li><li>Documents and shipments</li></ul></div>
<div class="r"><h2 class="h" style="font-size:34px">Choose a view</h2><p>The live site will ask for an email and password. In this mock, pick who you are.</p><div class="role"><a href="#brand"><b>Brand</b>See order status, dates and reports</a><a href="#supplier"><b>Supplier</b>Report progress on your orders</a><a href="#admin"><b>Lederlink admin</b>Monitor all orders and verify updates</a></div><p class="note">New clients will be able to request access here.</p></div></div>`,
brand: () => { const os = S.orders.filter(o => o.brand === 'Brand Nord'), bad = os.filter(o => ['Late', 'At risk'].includes(health(o).k)).length;
  return bar('brand') + `<div class="portal"><h1>${bad ? `${count(bad, 'order')} need${bad === 1 ? 's' : ''} your attention` : 'All orders are on plan'}</h1><p class="sub">Brand Nord, ${fmt(ms(TODAY))} 2026. ${summary(os)}.</p>${sorted(os).map(o => orderRow(o)).join('')}</div>`; },
supplier: () => { const os = S.orders.filter(o => o.factory === factory && o.done.length < STAGES.length), ids = S.orders.filter(o => o.factory === factory).map(o => o.id);
  return bar('supplier') + `<div class="portal"><h1>Report today's progress</h1><p class="sub">${factory}. Lederlink checks each update before the brand sees it.</p><div class="cols"><div class="pan"><h2>New update</h2>${os.length ? `<form id="upForm"><label>Order<select id="uo">${os.map(o => `<option value="${o.id}">${o.id}, ${o.item}</option>`).join('')}</select></label><p id="ustage"></p><label class="check"><input type="checkbox" id="udone"><span>This stage is complete</span></label><label>What happened?<textarea id="unote" rows="3" required maxlength="300" placeholder="For example: 700 of 900 pairs cut"></textarea></label><label>Photo<input type="file" id="uphoto" accept="image/*"></label><button class="btn">Send for checking</button></form>` : '<p>All your orders have shipped.</p>'}</div>
  <div class="pan"><h2>Your updates</h2><ul class="feed">${S.updates.filter(u => ids.includes(u.order)).sort((a, b) => b.id - a.id).map(u => `<li>${esc(u.note)}<small>${u.order}, ${STAGES[u.stage][0].toLowerCase()}, ${fmt(ms(u.date))}</small><b class="${{pending:'warn', verified:'ok', returned:'bad'}[u.status]}">${{pending:'Being checked', verified:'Verified', returned:'Sent back. Please correct and resend.'}[u.status]}</b></li>`).join('')}</ul></div></div></div>`; },
admin: () => { const q = S.updates.filter(u => u.status === 'pending'), late = S.orders.filter(o => health(o).k === 'Late').length;
  return bar('admin') + `<div class="portal"><h1>${q.length ? `${count(q.length, 'update')} to check` : 'No updates waiting'}, ${count(late, 'late order')}</h1><p class="sub">${fmt(ms(TODAY))} 2026. All orders: ${summary(S.orders)}.</p>
  <div class="pan"><h2>Updates to check</h2>${q.length ? q.map(u => { const o = S.orders.find(x => x.id === u.order); return `<div class="q"><div><b>${o.id}, ${o.item}</b><p>${esc(u.note)}</p><p class="note">${o.factory}. ${STAGES[u.stage][0]}${u.complete ? ', reported complete' : ', in progress'}. Photo: ${esc(u.photo || 'none')}</p></div><div class="row"><button class="btn" data-v="${u.id}">Verify</button><button class="btn alt" data-r="${u.id}">Send back</button></div></div>`; }).join('') : '<p>New supplier updates appear here. Try sending one from the supplier view.</p>'}</div>
  <div class="pan"><h2>All orders</h2>${sorted(S.orders).map(o => orderRow(o, true)).join('')}</div>
  <div class="pan"><h2>Simulator duty rates</h2><p class="note">Changes appear in the public simulator straight away. First box: today. Second box: with the EU-India deal. All in %.</p><div class="scroll"><table class="rates" style="min-width:1080px"><thead><tr><th>Product</th>${COUNTRIES.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${Object.entries(PRODUCTS).map(([k, p]) => `<tr><td><b>${p.name}</b><br>HS ${p.hs}</td>${COUNTRIES.map(c => `<td>${[0, 1].map(i => `<input type="number" min="0" max="100" step="0.1" data-k="${k}" data-c="${c}" data-i="${i}" value="${S.rates[k][c][i]}" aria-label="${p.name}, ${c}, ${i ? 'with deal' : 'today'}">`).join(' ')}<br>${evidence(k, c).links.map(l => `<a class="note" href="${l.u}" target="_blank" rel="noopener">${l.t}</a>`).join('<br>')}<br><a class="note" href="${taricUrl(k, c)}" target="_blank" rel="noopener">TARIC</a></td>`).join('')}</tr>`).join('')}</tbody></table></div><p style="margin-top:16px"><a href="#economics">Open the simulator</a></p></div></div>`; }
});
function portalSetup(render) {
  const $ = id => document.getElementById(id);
  document.querySelectorAll('.order').forEach(b => b.onclick = () => { openOrder = openOrder === b.dataset.o ? '' : b.dataset.o; render(b.id); });
  $('reset').onclick = () => { S = fresh(); save(); openOrder = 'LL-2038'; render(); toast('Demo reset'); };
  document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { const u = S.updates.find(x => x.id == b.dataset.v), o = S.orders.find(x => x.id === u.order);
    u.status = 'verified';
    if (u.complete && o.done.length === u.stage) o.done.push(Math.round((ms(u.date) - plan(o, u.stage)) / DAY));
    openOrder = o.id; save(); render(); toast('Verified. The brand can see it now.'); });
  document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { S.updates.find(x => x.id == b.dataset.r).status = 'returned'; save(); render(); toast('Sent back to the supplier'); });
  document.querySelectorAll('.rates input').forEach(i => i.onchange = () => { const v = parseFloat(i.value), d = i.dataset; if (!(v >= 0 && v <= 100)) { i.value = S.rates[d.k][d.c][d.i]; toast('Enter a rate from 0 to 100'); return; } setRate(d.k, d.c, +d.i, v); toast('Rate saved'); });
  const f = $('upForm'); if (!f) return;
  const st = () => { const o = S.orders.find(x => x.id === $('uo').value), n = o.done.length; $('ustage').innerHTML = `Current stage: <b>${STAGES[n][0]}</b>, planned by ${fmt(plan(o, n))}`; };
  $('uo').onchange = st; st();
  f.onsubmit = e => { e.preventDefault(); const note = $('unote').value.trim(); if (!note) { toast('Describe what happened first'); $('unote').focus(); return; }
    const o = S.orders.find(x => x.id === $('uo').value), file = $('uphoto').files[0];
    S.updates.push({id:Math.max(...S.updates.map(u => u.id)) + 1, order:o.id, stage:o.done.length, complete:$('udone').checked, note, photo:file ? file.name : '', date:TODAY, status:'pending'});
    save(); render(); toast('Sent to Lederlink for checking'); };
}
