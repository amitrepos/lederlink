// Sample data and duty rates. In production all of this comes from the database.
const TODAY = '2026-12-28';
const COUNTRIES = ['India', 'China', 'Vietnam', 'Bangladesh', 'Pakistan'];
const ISO = {India:'IN', China:'CN', Vietnam:'VN', Bangladesh:'BD', Pakistan:'PK'};
const PRODUCTS = {
  shoe:    {name:'Leather shoes',   hs:'6403 99', taric:'6403999600', price:32, freight:2.2},
  bag:     {name:'Leather handbag', hs:'4202 21', taric:'4202210000', price:45, freight:2.5},
  wallet:  {name:'Leather wallet',  hs:'4202 31', taric:'4202310000', price:14, freight:0.6},
  garment: {name:'Leather jacket',  hs:'4203 10', taric:'4203100000', price:95, freight:4}
};
// Duty in % : [today, once the EU-India agreement applies]
const RATES0 = {
  bag:     {India:[0,0],   China:[3,3], Vietnam:[0,0], Bangladesh:[0,0], Pakistan:[0,0]},
  wallet:  {India:[0,0],   China:[3,3], Vietnam:[0,0], Bangladesh:[0,0], Pakistan:[0,0]},
  garment: {India:[0,0], China:[4,4], Vietnam:[0,0], Bangladesh:[0,0], Pakistan:[0,0]},
  shoe:    {India:[4.5,0], China:[8,8], Vietnam:[0,0], Bangladesh:[0,0], Pakistan:[0,0]}
};
const SRC = {
  gsp:'https://policy.trade.ec.europa.eu/development-and-sustainability/generalised-scheme-preferences_en',
  fta:'https://fashionunited.com/news/business/india-and-eu-sign-landmark-free-trade-agreement-eliminating-duties-on-textiles-apparel-and-leather/2026121876376',
  vn:'https://trade.ec.europa.eu/access-to-markets/en/non-eu-markets/VN',
  eba:'https://trade.ec.europa.eu/access-to-markets/en/content/everything-arms-eba',
  gspPlus:'https://trade.ec.europa.eu/access-to-markets/en/content/generalised-scheme-preferences-plus-gsp'
};
const taricUrl = (p, c) => `https://ec.europa.eu/taxation_customs/dds2/taric/measures.jsp?Lang=en&SimDate=20270115&Area=${ISO[c]}&Taric=${PRODUCTS[p].taric}&LangDescr=en`;
// Current rates read in TARIC on 27 Dec 2026 for 15 Jan 2027 (TARIC data of 24 Dec 2026)
function evidence(p, c) {
  const shoe = p === 'shoe';
  return {
    India: {why: shoe ? 'Reduced rate under the EU scheme for developing countries. The standard rate is 8%. The deal would bring it to 0%, as reported by the press.' : 'Already 0% under the EU scheme for developing countries, so the deal does not lower it further.', links:[{t:'EU scheme', u:SRC.gsp}, {t:'Trade agreement', u:SRC.fta}]},
    China: {why:'No trade agreement or preference, so the full standard duty applies.', links:[]},
    Vietnam: {why:'0% under its own trade agreement with the EU, in force since August 2020.' + (shoe ? ' Some shoes still paid 1% until 31 December 2026.' : ''), links:[{t:'EU-Vietnam agreement', u:SRC.vn}]},
    Bangladesh: {why:'0% under Everything But Arms, the EU scheme for least-developed countries.', links:[{t:'Everything But Arms', u:SRC.eba}]},
    Pakistan: {why:'0% under GSP+, the EU scheme for countries that apply set labour, rights and environment rules.', links:[{t:'GSP+ scheme', u:SRC.gspPlus}]}
  }[c];
}
const STAGES = [['Order confirmed',0],['Sample approved',18],['Materials in',35],['Cutting',45],['Stitching',60],['Finishing',72],['Final inspection',80],['Shipped',86]];
const ORDERS0 = [ // done = days late (or early) for each finished stage
  {id:'LL-2041', item:'City tote, cognac', qty:1200, brand:'Brand Nord', factory:'Factory Chennai 1', place:'Chennai, India', start:'2026-10-19', done:[0,0,-1,0,0]},
  {id:'LL-2044', item:'Card holder, black', qty:3000, brand:'Brand Nord', factory:'Factory Kanpur 2', place:'Kanpur, India', start:'2026-11-02', done:[0,1,2,3]},
  {id:'LL-2038', item:'Biker jacket, brown', qty:400, brand:'Brand Nord', factory:'Factory Chennai 1', place:'Chennai, India', start:'2026-10-06', done:[0,2,5,6,7]},
  {id:'LL-2032', item:'Weekender bag, tan', qty:650, brand:'Brand Nord', factory:'Factory Kanpur 2', place:'Kanpur, India', start:'2026-09-21', done:[0,0,0,1,1,1,0,0]},
  {id:'LL-2047', item:'Derby shoe, dark brown', qty:900, brand:'Brand Sued', factory:'Factory Chennai 1', place:'Chennai, India', start:'2026-12-01', done:[0,0]},
  {id:'LL-2050', item:'Belt, black', qty:2000, brand:'Brand Sued', factory:'Factory Vietnam 1', place:'Ho Chi Minh City, Vietnam', start:'2026-12-14', done:[0]}
];
const UPDATES0 = [
  {id:1, order:'LL-2044', stage:4, complete:false, note:'1,800 of 3,000 pieces stitched. Two extra operators from tomorrow.', photo:'stitching-line.jpg', date:'2026-12-27', status:'pending'},
  {id:2, order:'LL-2041', stage:4, complete:true, note:'All 1,200 pieces stitched and counted.', photo:'tote-stitching.jpg', date:'2026-12-18', status:'verified'},
  {id:3, order:'LL-2038', stage:4, complete:true, note:'Stitching finished. Zips arrived late and caused the delay.', photo:'jackets.jpg', date:'2026-12-12', status:'verified'},
  {id:4, order:'LL-2032', stage:7, complete:true, note:'650 pieces handed to the forwarder.', photo:'cartons.jpg', date:'2026-12-16', status:'verified'}
];
const clone = o => JSON.parse(JSON.stringify(o));
const fresh = () => ({orders:clone(ORDERS0), updates:clone(UPDATES0), rates:clone(RATES0)});
let S = fresh();
try { const s = JSON.parse(localStorage.getItem('ll-mock-2')); if (s && s.orders && s.updates && s.rates) S = s; } catch (e) {}
const save = () => { try { localStorage.setItem('ll-mock-2', JSON.stringify(S)); } catch (e) {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DAY = 864e5, ms = d => Date.parse(d + 'T00:00:00Z');
const fmt = t => new Date(t).toLocaleDateString('en-GB', {day:'numeric', month:'short', timeZone:'UTC'});
const eur = n => '€' + (Math.round(n * 100 + 1e-6) / 100).toFixed(2);
const plan = (o, i) => ms(o.start) + STAGES[i][1] * DAY;
function health(o) {
  const n = o.done.length, shipped = n === STAGES.length;
  const last = o.done[n - 1];
  const delay = shipped ? last : Math.max(last, Math.round((ms(TODAY) - plan(o, n)) / DAY), 0);
  const k = shipped ? 'Shipped' : delay > 5 ? 'Late' : delay > 0 ? 'At risk' : 'On track';
  return {k, delay, shipped, ship:plan(o, 7) + delay * DAY, cls:{Shipped:'ok','On track':'ok','At risk':'warn',Late:'bad'}[k], pct:Math.round(n / STAGES.length * 100)};
}
function setRate(p, c, i, v) { S.rates[p][c][i] = v; save(); }
