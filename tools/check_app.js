// Runs the component's logic outside the canvas: walks every flow in every theme and life-stage mode, and lists template holes that resolve to undefined.
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const m = src.match(/<script type="text\/x-dc" data-dc-script[^>]*>([\s\S]*?)<\/script>/);
if (!m) throw new Error('no logic script');
const tpl = src.slice(src.indexOf('<x-dc>'), src.indexOf('</x-dc>'));

class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(p) { this.state = Object.assign({}, this.state, typeof p === 'function' ? p(this.state) : p); }
}
const Component = new Function('DCLogic', m[1] + '\nreturn Component;')(DCLogic);

const holes = [...tpl.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((x) => x[1]);
const loopVars = {};
for (const f of tpl.matchAll(/<sc-for list="\{\{(\w+)\}\}" as="(\w+)"/g)) {
  if (loopVars[f[2]] && loopVars[f[2]] !== f[1]) throw new Error('loop var reused: ' + f[2]);
  loopVars[f[2]] = f[1];
}
function get(obj, path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
let problems = 0;
function check(vals, label) {
  const bad = new Set();
  for (const h of holes) {
    if (/^(true|false|\$index)$/.test(h)) continue;
    const head = h.split('.')[0];
    if (loopVars[head]) {
      const list = vals[loopVars[head]];
      if (!Array.isArray(list)) { bad.add(h + ' (list missing)'); continue; }
      for (const item of list) if (get({ [head]: item }, h) === undefined) bad.add(h);
    } else if (get(vals, h) === undefined) bad.add(h);
  }
  if (bad.size) { problems++; console.log('UNDEFINED in', label, [...bad]); }
}
function assert(c, msg) { if (!c) { problems++; console.log('FAIL:', msg); } }
const ev = (value) => ({ target: { value, files: null }, key: '', preventDefault() {} });
const MODE_KEYS = ['gyn', 'ttc', 'preg', 'post', 'meno'];

for (const variant of ['holdciklus', 'granatalma', 'bolcso']) {
  const c = new Component({ variant });
  c.setState({ onboard: null, linked: true, mapUnlocked: true });
  let r = c.renderVals();
  const R = () => (r = c.renderVals());
  check(r, variant + ' home');
  assert(r.mode === 'preg' && r.hero.big === '24. hét', 'default mode preg');

  // theme switcher
  for (const [pick, col] of [['pickGran', '#6A1F33'], ['pickBol', '#4A1F45'], ['pickHold', '#26294F']]) {
    r.toggleTheme(); R(); r[pick](); R();
    assert(r.t.primary === col && !r.themeOpen, 'switch ' + pick);
  }
  c.setState({ variant: variant }); R();

  // every life-stage mode; switching away from pregnancy (not to post) shows the gentle note
  const expectFromPreg = { gyn: true, ttc: false, preg: false, post: false, meno: false };
  for (const [i, k] of MODE_KEYS.entries()) {
    r.goHome(); R(); r.toggleMode(); R(); check(r, variant + ' mode panel');
    r.modes[i].onPick(); R();
    const lbl = variant + ' mode ' + k;
    assert(r.mode === k && !r.modeOpen && r.modeChanged, lbl + ' picked');
    assert(r.switchFromPreg === expectFromPreg[k], lbl + ' from-preg note');
    assert(r.notifRows[1].checked === 'false', lbl + ' stage reminders stop on switch');
    check(r, lbl + ' home');
    if (r.hero.hasCta) { r.hero.onCta(); R(); assert(r.isBooking && r.isStepSlot, lbl + ' cta'); check(r, lbl + ' cta slot'); }
    r.goBookingNew(); R(); assert(r.services[0].rec, lbl + ' services rec'); check(r, lbl + ' booking');
    r.goHomeTopic(); R(); assert(r.isMyTopic, lbl + ' guide'); check(r, lbl + ' guide');
    r.showKbVideos(); R(); assert(r.videosShown.length > 0, lbl + ' videos'); check(r, lbl + ' videos');
    r.goArticles(); R(); assert(r.isKbArticles && r.articlesShown.length > 0, lbl + ' articles'); check(r, lbl + ' articles');
    r.goHome(); R(); r.openHomeArticle(); R();
    assert(r.isArticleView && r.art.title === r.homeArticle.title, lbl + ' home article'); check(r, lbl + ' home article');
    r.goForum(); R(); assert(r.threadsShown.length > 0 && r.notJoined, lbl + ' forum'); check(r, lbl + ' forum');
    r.goLili(); R(); r.showLiliData(); R(); check(r, lbl + ' data');
    assert(r.fields.length === (k === 'gyn' ? 7 : 8), lbl + ' mode field');
    assert(r.notifRows[1].label.length > 0, lbl + ' stage notif label');
  }
  // back to preg
  r.goHome(); R(); r.toggleMode(); R(); r.modes[2].onPick(); R(); assert(r.mode === 'preg', 'back to preg');

  // personalisation consent off → general view; picking a stage turns it back on
  r.goLili(); R(); r.showLiliData(); R();
  r.consentRows[1].onToggle(); R();
  assert(r.mode === 'gyn' && r.modeLabel === 'Általános nézet' && r.consentRows[1].checked === 'false', 'personal off');
  assert(r.modes.every((md) => md.check === 'hidden'), 'no stage marked when off');
  check(r, variant + ' personal off');
  r.goHome(); R(); check(r, variant + ' home personal off');
  r.toggleMode(); R(); r.modes[2].onPick(); R();
  assert(r.mode === 'preg' && c.state.consents.personal, 'picking a stage re-enables');

  // notifications and consents toggles
  r.goLili(); R(); r.showLiliData(); R();
  r.notifRows[1].onToggle(); R(); assert(r.notifRows[1].checked === 'true', 'stage notif on');
  r.notifRows[2].onToggle(); R(); assert(r.notifRows[2].checked === 'true', 'forum notif on');
  r.consentRows[3].onToggle(); R(); assert(r.consentRows[3].checked === 'true', 'news on');
  r.consentRows[4].onToggle(); R(); assert(r.consentRows[4].checked === 'true', 'stats on');
  assert(r.consentRows[0].required && !r.consentRows[0].optional, 'required row');
  r.requestExport(); R(); assert(r.exportRequested, 'export');
  r.askDelete(); R(); assert(r.deleteConfirm, 'delete confirm'); check(r, variant + ' delete confirm');
  r.cancelDelete(); R(); assert(!r.deleteConfirm, 'delete cancel');
  r.askDelete(); R(); r.confirmDelete(); R(); assert(r.deleteDone && !r.deleteConfirm, 'delete done');
  check(r, variant + ' data after consents');

  // forum: read without joining, join needs both boxes
  r.goForum(); R();
  assert(r.notJoined && r.cantJoin, 'not joined');
  r.threadsShown[3].onOpen(); R(); assert(r.notJoined, 'thread read-only'); check(r, variant + ' thread read-only');
  r.onReplyDraft(ev('próba')); R(); r.sendReply(); R(); assert(r.replies.length === 0, 'reply blocked before join');
  r.backToForum(); R();
  r.joinChecks[0].onToggle(); R(); assert(r.cantJoin, 'one box not enough');
  r.joinForum(); R(); assert(r.notJoined, 'join blocked');
  r.joinChecks[1].onToggle(); R(); assert(!r.cantJoin, 'both boxes'); r.joinForum(); R();
  assert(r.forumJoined && r.consentRows[2].checked === 'true', 'joined');
  check(r, variant + ' forum joined');
  assert(r.myNick === 'Napraforgó', 'nick without stage by default');
  r.toggleStage(); R(); assert(r.myNick === 'Napraforgó · 24. hét' && r.stageSw.checked === 'true', 'nick with stage');
  r.toggleStage(); R();

  // forum flows after joining
  r.threadsShown[3].onOpen(); R();
  r.onReplyDraft(ev('Mi hordozóval kezdtük.')); R(); r.sendReply(); R();
  assert(r.replies.length === 1 && r.replies[0].authorLabel === 'Napraforgó (te)', 'reply');
  r.backToForum(); R(); r.threadsShown[0].onOpen(); R();
  r.replies[0].onReport(); R(); assert(r.replies[0].reported, 'report');
  r.backToForum(); R(); r.newQuestion(); R(); check(r, variant + ' new q');
  r.onNewTitle(ev('Nektek mi segített a lábgörcs ellen?')); R(); r.publishQuestion(); R();
  assert(r.isForumThread && r.cur.mine && r.cur.tag === 'Várandósság', 'publish');
  r.goHome(); R(); assert(r.homeThread.mine, 'home teaser');
  // leaving via consent centre
  r.goLili(); R(); r.showLiliData(); R(); r.consentRows[2].onToggle(); R();
  assert(r.notJoined && !c.state.joinAge, 'leave forum');
  r.consentRows[2].onToggle(); R(); assert(r.isForum && r.notJoined, 'consent on routes to join card');

  // booking, guide, videos, liliApp, messages
  r.goBookingNew(); R(); r.services.find((x) => x.name === 'Genetikai ultrahang').onPick(); R();
  r.days[2].onPick(); R(); r.slots[0].onPick(); R(); r.toConfirm(); R(); r.confirmBooking(); R();
  assert(c.state.appts.length === 2 && r.next.service === 'Genetikai ultrahang', 'booking');
  r.goKb(); R(); r.showKbGuide(); R();
  for (const tc of r.topicChips) { tc.onPick(); R(); r.faqs[0].toggle(); R(); assert(r.faqs[0].open, 'faq'); check(r, variant + ' guide ' + tc.label); }
  r.showKbVideos(); R(); r.videoFilters[1].onPick(); R(); assert(r.videosShown.length === 11, 'all videos');
  r.videosShown[0].onOpen(); R(); check(r, variant + ' video');
  // articles: every article opens with sections, watch list, doctor note and sources
  r.goKb(); R(); r.showKbArticles(); R(); r.articleFilters[1].onPick(); R();
  const nArticles = r.articlesShown.length;
  assert(nArticles >= 8, 'article count ' + nArticles);
  for (let i = 0; i < nArticles; i++) {
    r.articlesShown[i].onOpen(); R();
    assert(r.isArticleView && r.artSections.length >= 2 && r.artWatch.length >= 2 && r.artSources.length >= 1 && r.art.doctor, 'article ' + i);
    assert(r.artSources.every((x) => /^https:\/\//.test(x.url)), 'article sources https ' + i);
    check(r, variant + ' article ' + r.art.title);
    r.backToArticles(); R();
  }
  r.articlesShown[0].onOpen(); R(); const at = r.art.title; r.askAboutArticle(); R();
  assert(r.isMsgs && c.state.draft.includes(at), 'ask about article');
  r.goLiliDocs(); R();
  r.onFile({ target: { files: [{ name: 'Ultrahang 24. hét.jpg' }], value: 'x' } }); R();
  assert(r.lastUpload === 'Ultrahang 24. hét.jpg', 'upload');
  r.showLiliAccess(); R(); r.createCode(); R(); assert(/^LILI-\d{4}$/.test(r.shareCode), 'code'); check(r, variant + ' access');
  r.goMsgs(); R(); r.onDraft(ev('Szia')); R(); r.send(); R(); check(r, variant + ' msgs');
  assert(c.state.msgs.length === 4, 'send');
  {
    const fresh = () => { c.state = new Component({ variant }).state; c.setState({ onboard: null, linked: true, mapUnlocked: true }); return (r = c.renderVals()); };
    const R2 = () => (r = c.renderVals());
    // point 1: portable data package
    fresh(); r.goLili(); R2(); r.showLiliData(); R2(); r.requestExport(); R2(); check(r, variant + ' export open');
    assert(r.isLiliAccess && r.expParts.length === 4 && !r.expBtn.disabled, 'export card opens from Adataim');
    r.expParts[3].onToggle(); R2(); r.expFormats[1].onPick(); R2(); assert(/EHDS/.test(r.expFormatHint), 'format hint');
    r.makeExport(); R2(); check(r, variant + ' export made'); assert(r.hasExpResult && /üzenet/.test(r.expResult) && /Adatcsomagot/.test(r.accessLog[0].text), 'export result + log');
    for (let i = 0; i < 4; i++) { if (r.expParts[i].pressed === 'true') { r.expParts[i].onToggle(); R2(); } } assert(r.expBtn.disabled, 'empty export blocked');
    c.setState({ linked: false, expParts: { docs: false, profile: false, appts: false, msgs: true } }); R2(); assert(r.expBtn.disabled && /Azonosítás után/.test(r.expParts[3].desc), 'messages locked before linking');
    // point 2: privacy label
    fresh(); c.setState({ onboard: 'welcome' }); R2(); r.openPrivacy(); R2(); check(r, variant + ' label from welcome');
    assert(r.privacyOpen && r.labelRows.length >= 9 && r.labelNever.length === 4 && r.labelVendors.length === 4, 'label content');
    assert(r.labelRows.some((x) => /adminisztrátor nem látja/i.test(x.who)), 'label states the fixed message rule');
    r.closePrivacy(); R2(); assert(!r.privacyOpen, 'label closes');
    // point 3: symptom diary
    fresh(); assert(r.showDiaryCard === false || c.state.mode === 'meno', 'diary card only in menopause mode by default');
    c.setState({ mode: 'meno' }); R2(); check(r, variant + ' meno home'); assert(r.showDiaryCard && r.isHome, 'diary card in meno');
    r.openDiary(); R2(); check(r, variant + ' diary'); assert(r.isDiary && !r.isHome && r.diarySymptoms.length === 6 && r.diaryEntries.length === 3, 'diary screen');
    assert(r.diarySumRows[2].value === '3 hétből 3 héten, legfeljebb erős', 'summary wording: ' + r.diarySumRows[2].value);
    r.diarySymptoms[0].on3(); R2(); assert(r.diarySymptoms[0].p3 === 'true', 'severity pick'); r.onDiaryNote(ev('teszt')); R2(); r.saveDiary(); R2(); check(r, variant + ' diary saved');
    assert(c.state.diary.length === 4 && r.hasDiaryMsg && /hőhullám: erős/.test(r.diaryEntries[0].text), 'entry saved');
    r.saveDiary(); R2(); assert(c.state.diary.length === 4, 'same week overwrites');
    r.toggleDiaryShare(); R2(); assert(c.state.diaryShare && /tünetnapló/.test(r.accessLog[0].text), 'share + log');
    c.setState({ linked: false }); R2(); check(r, variant + ' diary unlinked'); assert(!r.diaryCanShare && r.diaryShare.pressed === 'false', 'no sharing before linking');
    c.setState({ linked: true }); R2(); r.goBooking(); R2(); assert(!r.isDiary && c.state.diaryOpen === false, 'leaving home closes diary');
    r.appts[0].onPrep(); R2(); check(r, variant + ' prep with diary'); assert(r.prepDiary, 'diary offered in pre-visit form');
    c.setState({ tab: 'lili', liliView: 'access' }); R2(); assert(r.expParts.length === 5 && r.expParts.some((x) => x.label === 'Tünetnaplóm'), 'diary in export');
    assert(r.labelRows.some((x) => x.title === 'Tünetnapló'), 'diary on privacy label');
    c.setState({ mode: 'preg' }); R2(); assert(r.showDiaryCard, 'diary stays reachable after mode switch when it has entries');
    // point 4: where-to-find guide
    fresh(); r.goLiliDocs(); R2(); r.openWhere(); R2(); check(r, variant + ' where'); assert(r.whereOpen && r.whereRows.length === 10, 'guide opens');
    assert(r.whereRows.filter((x) => x.hasAction).length === 4, 'in-app rows have actions');
    r.whereRows[6].onAction(); R2(); check(r, variant + ' where -> booking'); assert(!r.whereOpen && r.isBooking && r.isStepService, 'action navigates and closes');
    r.openWhere(); R2(); r.whereRows[9].onAction(); R2(); assert(r.isMsgs, 'messages action (linked)');
    c.setState({ linked: false }); R2(); assert(r.msgsGate, 'messages action respects identification gate');
    assert(r.labelRows.some((x) => x.title === 'Kapcsolat az EESZT-vel'), 'EESZT row on privacy label');
    // point 5: library search (keyword search, no generated answers)
    fresh(); r.goKb(); R2(); check(r, variant + ' kb'); assert(!r.kbSearching, 'no results box when empty');
    r.onKbQuery(ev('vashiany')); R2(); check(r, variant + ' kb hits'); assert(r.kbSearching && r.kbHits.length >= 1 && r.kbHits[0].kind === 'Cikk', 'accent-insensitive search finds the article');
    r.kbHits[0].onOpen(); R2(); check(r, variant + ' kb hit open'); assert(r.isArticleView && c.state.kbQuery === '', 'hit opens the article');
    r.goKb(); R2(); r.onKbQuery(ev('xyzq')); R2(); check(r, variant + ' kb no hits'); assert(r.kbNoHits, 'no-hit message');
    r.onKbQuery(ev('valtozokor')); R2(); const g = r.kbHits.find((x) => x.kind === 'Útmutató'); assert(!!g, 'guide hit'); g.onOpen(); R2(); assert(r.isKbGuide && c.state.topic === 'meno', 'guide hit opens the topic');
    assert(r.labelRows.some((x) => x.title === 'MI-segítség az orvosnak'), 'AI row on privacy label');
    // point 6: plans
    fresh(); r.goKb(); R2(); check(r, variant + ' kb plus card'); assert(r.isBasic && r.plusItems.length === 3 && r.plusTag === 'Plusz csomaggal', 'plus card in library');
    r.goPlan(); R2(); check(r, variant + ' plans'); assert(r.isLiliData && r.plans.length === 2 && !r.plans[0].hasAction && r.plans[1].hasAction, 'plan section');
    assert(/\[X\] órán/.test(r.msgSla), 'basic response time');
    r.plans[1].onAction(); R2(); check(r, variant + ' plus on'); assert(c.state.plan === 'plus' && r.hasPlanNote && /\[Y\] órán/.test(r.msgSla) && !r.isBasic && /Plusz csomagod aktív/.test(r.inbox[0].text), 'plus active changes response time and notifies');
    r.plans[1].onAction(); R2(); assert(c.state.plan === 'basic' && /Lemondtad/.test(r.planNote), 'cancel plan');
    assert(r.labelRows.some((x) => /Előfizetés/.test(x.title)), 'subscription on privacy label');
    /*NEW*/
  }
  console.log(variant, 'done');
}

// tag balance (non-void elements)
const voids = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);
const stack = [];
for (const t of tpl.matchAll(/<\/?([a-zA-Z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*?(\/?)>/g)) {
  const name = t[1].toLowerCase();
  const closing = t[0].startsWith('</');
  if (voids.has(name) || t[2] === '/') continue;
  if (closing) {
    const top = stack.pop();
    if (top !== name) { problems++; console.log('TAG mismatch: expected </' + top + '> got </' + name + '>'); break; }
  } else stack.push(name);
}
if (stack.length && stack.join() !== 'x-dc') { problems++; console.log('unclosed:', stack); }
console.log(problems ? problems + ' problem(s)' : 'ALL OK');
