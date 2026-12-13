// Logic checker for the staff interface: every hole defined in every state, loop vars unique, tags balanced, permissions enforced.
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const m = src.match(/<script type="text\/x-dc" data-dc-script[^>]*>([\s\S]*?)<\/script>/);
const tpl = src.slice(src.indexOf('<x-dc>'), src.indexOf('</x-dc>'));
class DCLogic { constructor(p) { this.props = p || {}; this.state = {}; } setState(p) { this.state = Object.assign({}, this.state, p); } }
const Component = new Function('DCLogic', m[1] + '\nreturn Component;')(DCLogic);
const holes = [...new Set([...tpl.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((x) => x[1]))];
const loopVars = {};
for (const f of tpl.matchAll(/<sc-for list="\{\{([\w.]+)\}\}" as="(\w+)"/g)) { if (loopVars[f[2]] && loopVars[f[2]] !== f[1]) throw new Error('loop var reused ' + f[2]); loopVars[f[2]] = f[1]; }
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
let problems = 0;
function check(v, label) {
  const bad = new Set();
  for (const h of holes) {
    if (/^(true|false)$/.test(h)) continue;
    const head = h.split('.')[0];
    if (loopVars[head]) { const l = get(v, loopVars[head]); if (!Array.isArray(l)) { bad.add(h + ' (no list)'); continue; } for (const it of l) if (get({ [head]: it }, h) === undefined) bad.add(h); }
    else if (get(v, h) === undefined) bad.add(h);
  }
  if (bad.size) { problems++; console.log('UNDEFINED', label, [...bad].slice(0, 12)); }
}
const assert = (c, msg) => { if (!c) { problems++; console.log('FAIL', msg); } };
const ev = (value) => ({ target: { value } });
const EXTRA = [];
EXTRA.push(({ c, role, tag, nav, check, assert, R, ...x }) => {
  nav('Naptár'); let r = R(); r.gridCells.find((g) => g.l1 === 'Minta Ilona').onPick(); r = R(); check(r, tag + ' diary appt');
  assert(r.sel.showDiary === (role === 'doctor') && r.diaryRows.length === 6, tag + ' diary summary only doctor');
  assert(role === 'doctor' ? r.sel.diaryText === 'megosztva' : /csak az orvos/.test(r.sel.diaryText), tag + ' diary status text');
});
EXTRA.push(({ c, role, tag, nav, check, assert, R, ...x }) => {
  nav('Üzenetek'); let r = R(); assert(!r.aiOn, tag + ' AI off by default');
  nav('Jogosultságok'); r = R(); r.toggleAi(); r = R(); check(r, tag + ' ai toggled'); assert(c.state.aiOn === (role === 'doctor'), tag + ' only doctor can switch AI on');
  nav('Üzenetek'); r = R();
  if (role === 'doctor') {
    assert(r.aiOn, tag + ' AI button visible'); r.threads[2].onOpen(); r = R(); const n = c.state.threads[2].msgs.length;
    r.askDraft(); r = R(); check(r, tag + ' draft'); assert(r.aiDraft && /\[Ide kerül az orvos válasza\.\]/.test(r.reply) && r.sendBtn.disabled, tag + ' draft needs review');
    r.sendReply(); r = R(); assert(c.state.threads[2].msgs.length === n, tag + ' unreviewed draft is not sent');
    r.toggleAiChecked(); r = R(); assert(!r.sendBtn.disabled, tag + ' reviewed'); r.sendReply(); r = R();
    assert(c.state.threads[2].msgs.length === n + 1 && /jóváhagyva/.test(c.state.threads[2].msgs[n].time) && c.state.counts.aiSent === 1 && !r.aiDraft, tag + ' reviewed draft sent and counted');
    r.askDraft(); r = R(); r.threads[0].onOpen(); r = R(); assert(!r.aiDraft && r.reply === '', tag + ' switching thread drops the draft');
  } else { r.askDraft(); r = R(); assert(!r.aiDraft, tag + ' admin cannot request drafts'); }
});
EXTRA.push(({ c, role, tag, nav, check, assert, R }) => {
  nav('Kimutatások'); let r = R(); assert(r.statTiles.some((x) => x.label === 'Plusz csomagos páciens' && x.value === '2'), tag + ' plus tile');
  nav('Páciensek'); r = R(); r.onPatQuery({ target: { value: 'Petra' } }); r = R(); r.patRows[0].onOpen(); r = R(); assert(/Plusz csomag/.test(r.pat.meta), tag + ' plan on patient sheet');
  if (role === 'doctor') { nav('Üzenetek'); r = R(); assert(/Plusz/.test(r.threads[0].name), tag + ' plus tag on thread'); r.threads[0].onOpen(); r = R(); assert(/\[Y\] óra/.test(r.thread.meta), tag + ' plus response time'); }
});
/*EXTRA*/
function extraFlows(x) { for (const f of EXTRA) f(x); }
for (const variant of ['granatalma', 'holdciklus', 'bolcso']) for (const role of ['doctor', 'admin']) {
  const tag = variant + '/' + role;
  const c = new Component({ role, variant }); let r = c.renderVals(); const R = () => (r = c.renderVals());
  const nav = (l) => { r.navItems.find((x) => x.label === l).onPick(); R(); check(r, tag + ' ' + l); };
  const cellOf = (l1) => r.gridCells.find((x) => x.l1 === l1);
  check(r, tag + ' start'); assert(r.themeOpts.length === 3 && r.themeOpts.find((x) => x.pressed === 'true').label === { granatalma: 'Gránátalma', holdciklus: 'Holdciklus', bolcso: 'Bölcső' }[variant], tag + ' theme default');
  for (const it of r.navItems.slice()) nav(it.label);
  // calendar
  nav('Naptár'); assert(r.gridCells.length === 40, tag + ' grid');
  cellOf('Minta Kata').onPick(); R(); check(r, tag + ' appt'); assert(r.panelAppt && r.sel.showLink, tag + ' select');
  r.sel.onCode(); R(); assert(/^\d{3} \d{3}$/.test(r.sel.code), tag + ' code');
  r.sel.onRefund(); R(); assert((c.state.appts[0].pay === 'refunded') === (role === 'doctor'), tag + ' refund perm');
  r.sel.onMove(); R(); check(r, tag + ' moving'); r.gridCells[0].onPick(); R(); assert(!r.isMoving && c.state.appts[0].time === '8:00' && c.state.appts[0].dayId === 'd2', tag + ' moved');
  r.gridCells[4].onPick(); R(); check(r, tag + ' free'); r.onNbName(ev('Teszt Elek')); R(); const n0 = c.state.appts.length; r.saveBooking(); R(); check(r, tag + ' booked'); assert(c.state.appts.length === n0 + 1, tag + ' new booking');
  r.sel.onNoShow(); R(); assert(r.sel.stateText === 'Nem jelent meg', tag + ' no-show');
  r.gridCells[9].onPick(); R(); r.toggleBlock(); R(); check(r, tag + ' blocked'); assert(r.panelBlocked, tag + ' block');
  cellOf('Próba Zsófia').onPick(); R(); check(r, tag + ' prep'); assert(r.sel.showPrep === (role === 'doctor'), tag + ' prep only doctor');
  // patients
  nav('Páciensek'); r.onPatQuery(ev('0005')); R(); assert(r.patRows.length === 1, tag + ' search'); r.patRows[0].onOpen(); R(); check(r, tag + ' patient');
  r.onIssueName(ev('Citológiai lelet')); R(); const d0 = r.patDocs.length; r.issueDoc(); R(); assert(r.patDocs.length === d0 + 1, tag + ' issue');
  // messages
  nav('Üzenetek'); assert(r.msgsLocked === (role === 'admin'), tag + ' msgs role');
  r.threads[1].onOpen(); R(); r.quick[0].onPick(); R(); r.sendReply(); R(); check(r, tag + ' sent'); assert((c.state.threads[1].msgs.length === 2) === (role === 'doctor'), tag + ' send only doctor');
  // moderation
  nav('Moderálás'); for (const f of r.modFilters.slice()) { f.onPick(); R(); check(r, tag + ' modfilter'); }
  r.modFilters[1].onPick(); R(); const cr = r.modItems.find((x) => x.isCrisis); assert(!cr.showApprove && cr.hideBtn.disabled === (role === 'admin'), tag + ' crisis perm');
  // content
  nav('Tartalom'); for (const it of r.contentItems.slice()) { it.onOpen(); R(); check(r, tag + ' item'); }
  r.contentItems[0].onOpen(); R(); r.addSection(); R(); r.addWatch(); R(); r.addSource(); R(); check(r, tag + ' lists');
  r.edPublish(); R(); assert((r.ed.status === 'Közzétéve') === (role === 'doctor'), tag + ' publish only doctor');
  // requests, stats, perms
  nav('Adatkérések'); r.reqRows[1].onDone(); R(); assert(r.reqRows[1].isDone === (role === 'doctor'), tag + ' request perm');
  nav('Kimutatások'); assert(r.statTiles.length >= 8, tag + ' stats');
  nav('Jogosultságok'); assert(r.permRows.some((x) => x.isToggle) === (role === 'doctor'), tag + ' perm table');
  r.toggleSub(); R(); check(r, tag + ' sub'); assert(r.subOn === (role === 'doctor'), tag + ' substitution');
  for (const o of r.themeOpts.slice()) { o.onPick(); R(); check(r, tag + ' theme switch'); }
  if (typeof extraFlows === 'function') extraFlows({ c, role, variant, tag, nav, check, assert, ev, get r() { return r; }, R });
}
const voids = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']); const stack = [];
for (const t of tpl.matchAll(/<\/?([a-zA-Z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g)) {
  const name = t[1].toLowerCase(); if (voids.has(name) || t[2] === '/') continue;
  if (t[0].startsWith('</')) { const top = stack.pop(); if (top !== name) { problems++; console.log('TAG mismatch', top, name); break; } } else stack.push(name);
}
if (stack.length && stack.join() !== 'x-dc') { problems++; console.log('unclosed', stack); }
console.log(problems ? problems + ' problem(s)' : 'ALL OK');
