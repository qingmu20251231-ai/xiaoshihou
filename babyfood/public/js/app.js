'use strict';
/* 小食逅 — 前端（严格知识库版 + 故事书视觉） */
let KB = { foods: [], rules: [], shapes: [], families: [], cross: [], seasonal: { region: '', months: {} }, reviewCount: 0, disclaimer: '' };
let STATE = { baby: { name: '', birth: '' }, blacklist: [], whitelist: [], meals: [], trials: [], planAdjust: { seeds: {}, skip: {}, week: 0 } };
const APP_VERSION = 'ali4.0.1';
let AI = { configured: false, model: '', visionModel: '' };
const UI = {
  tab: 'home', seed: 1, diaryDate: todayStr(),
  kbSub: 'map', kbMonth: new Date().getMonth() + 1, kbQuery: '', mapFilter: 'all', listening: false,
  chat: [], form: { meal: 'lunch', foods: [], reaction: 'ok', amount: '', note: '' }, vision: null
};

const REACTIONS = [
  { k: 'good', e: 'i-heart', t: '很好' }, { k: 'ok', e: 'i-smile', t: '正常' }, { k: 'refuse', e: 'i-meh', t: '有点抗拒' },
  { k: 'suspect', e: 'i-alert', t: '疑似过敏' }, { k: 'vomit', e: 'i-sick', t: '呕吐/腹泻' }, { k: 'severe', e: 'i-siren', t: '严重反应' }
];
const ALLERGIC = new Set(['suspect', 'vomit', 'severe']);
const MEALS = [
  { k: 'breakfast', e: 'i-sun', t: '早餐' }, { k: 'lunch', e: 'i-bowl', t: '午餐' },
  { k: 'snack', e: 'i-cookie', t: '加餐' }, { k: 'dinner', e: 'i-moon', t: '晚餐' },
  { k: 'manual', e: 'i-note', t: '补记' }
];
const SEASON = ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'];
const { PROTEIN_CATS, ironRich, hash, groupOf } = DiaryRecommendation;

/* ---------- 小工具 ---------- */
function $(s) { return document.querySelector(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function ic(id, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '"><use href="#' + id + '"/></svg>'; }
function fchip(e, cls) { return '<span class="foodchip' + (cls ? ' ' + cls : '') + '">' + esc(e) + '</span>'; }
const ILLUSTRATED_FOODS = new Set((
  'spinach beef_lean egg_yolk pork_liver pumpkin broccoli peanut egg wheat soybean sesame apple pear banana peach grape ' +
  'blueberry strawberry kiwifruit orange mango cherry watermelon cantaloupe rice millet oat potato sweet_potato yam corn ' +
  'carrot bok_choy cabbage tomato cucumber pea avocado chicken salmon cod shrimp tofu yogurt cheese'
).split(' '));
function foodArt(f, className = '', { eager = false, alt = '' } = {}) {
  const hasStudy = f && !f.custom && ILLUSTRATED_FOODS.has(f.id);
  const file = hasStudy ? 'study-' + f.id : 'personal-food-cover';
  return '<img class="' + esc(className) + '" src="/images/' + file + '.jpg" alt="' + esc(alt) +
    '" width="480" height="' + (hasStudy ? '480' : '320') + '" decoding="async" loading="' + (eager ? 'eager' : 'lazy') + '">';
}
function localYMD(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function todayStr() { return localYMD(new Date()); }
function daysAgoStr(n) { const d = new Date(); d.setDate(d.getDate() - n); return localYMD(d); }
let toastTimer = null;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 2600); }
let dialogTrigger = null;
function openModal(html) {
  const dialog = $('#modal');
  if (!dialog.open) dialogTrigger = document.activeElement;
  $('#modalBody').innerHTML = html;
  const heading = $('#modalBody h2');
  dialog.setAttribute('aria-label', heading ? heading.textContent : '详情');
  dialog.classList.remove('hidden');
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.modal-card').scrollTop = 0;
  $('#modalX').focus({ preventScroll: true });
}
function closeModal() {
  const dialog = $('#modal');
  dialog.close();
  dialog.classList.add('hidden');
  if (dialogTrigger && dialogTrigger.isConnected) dialogTrigger.focus({ preventScroll: true });
}
async function api(path, opts) {
  const response = await fetch(path, opts);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '请求失败（' + response.status + '）');
  return data;
}

/* ---------- 月龄 ---------- */
function ageMD() {
  return BabyFoodAge.fromBirth(STATE.baby && STATE.baby.birth);
}
function curAgeMonths() { const a = ageMD(); return a ? a.m : -1; }

/* ---------- 过敏 / 记录 ---------- */
function allergySet() {
  const s = new Set(STATE.blacklist || []);
  (STATE.meals || []).forEach(me => { if (ALLERGIC.has(me.reaction)) (me.foods || []).forEach(f => s.add(f)); });
  (STATE.trials || []).forEach(t => { if (t.status === 'suspect') s.add(t.foodId); });
  // 交叉反应：组内任一命中 → 整组暂停（契约红线）
  let grew = true;
  while (grew) {
    grew = false;
    (KB.cross || []).forEach(g => {
      const ids = g.ids || [];
      if (ids.some(id => s.has(id))) ids.forEach(id => { if (!s.has(id)) { s.add(id); grew = true; } });
    });
  }
  return s;
}
function eatenMap() {
  const m = {};
  (STATE.meals || []).forEach(me => (me.foods || []).forEach(fid => { m[fid] = m[fid] || { count: 0, last: '' }; m[fid].count++; if (me.date > m[fid].last) m[fid].last = me.date; }));
  return m;
}
function foodById(id) { return KB.foods.find(f => f.id === id) || (STATE.customFoods || []).find(f => f.id === id); }
function hasIronRecent(days) {
  const cut = daysAgoStr(days - 1);
  return (STATE.meals || []).some(me => me.date >= cut && me.date <= todayStr() && (me.foods || []).some(fid => ironRich(foodById(fid))));
}
/* 菜单克数 / 做法（消费 menu_guide ready 条目） */
function stagePortion(m = curAgeMonths()) {
  if (m < 6 || m > 24) return null;
  const id = m <= 9 ? '6_9' : m <= 12 ? '10_12' : '12_24';
  const p = (KB.menu && KB.menu.portions || []).find(x => x.id === id);
  if (!p) return null;
  const meals = parseInt(String(p.daily && p.daily.meals_per_day || p.v && p.v.meals_per_day || '2'), 10) || 2;
  return { id: p.id, label: p.label, perMeal: p.v || null, daily: p.daily || null, meals: meals };
}
const CAT_SLOT = { grain: 'staple_g', vegetable: 'veg_g', meat: 'protein_g', fish: 'protein_g', crustacean: 'protein_g', egg: 'protein_g', legume: 'protein_g', fruit: 'fruit_g' };
const DAILY_SLOT = { grain: 'grain_g', vegetable: 'veg_g', meat: 'protein_g', fish: 'protein_g', crustacean: 'protein_g', egg: 'protein_g', legume: 'protein_g', fruit: 'fruit_g' };
const SLOT_CN = { staple_g: '主食', veg_g: '蔬菜', protein_g: '肉蛋鱼', fruit_g: '水果' };
function gramLabel(f, por) {
  const k = CAT_SLOT[f.cat]; if (!k || !por.v[k]) return '';
  return SLOT_CN[k] + por.v[k] + 'g';
}
function methodFor(cat) {
  const m = (KB.menu && KB.menu.methods) || {};
  if (m[cat]) return m[cat];
  if (PROTEIN_CATS.includes(cat)) return m.protein || '';
  return m.oil || '';
}
function ruleSrcs(id) { const r = (KB.rules || []).find(x => x.id === id); return r && r.srcs ? r.srcs : []; }
function reasonsFor(f, needIron) {
  const nowM = new Date().getMonth() + 1;
  const e = eatenMap()[f.id];
  const out = [];
  if (!e) out.push({ t: '新食材·按3天观察法单一引入', srcs: ruleSrcs('one_new_food_2to3_days') });
  else if (e.last < daysAgoStr(1)) out.push({ t: '轮换·近2天未记录', srcs: [] });
  else out.push({ t: '已记录·吃过' + e.count + '次', srcs: [] });
  if (f.se && f.se.includes(nowM)) out.push({ t: '成都' + nowM + '月应季', srcs: (KB.seasonal && KB.seasonal.srcs) || [] });
  if (needIron && ironRich(f)) out.push({ t: '补铁优先·近3天未记录此类铁源', srcs: ruleSrcs('iron_first') });
  if (f.al === 'high') out.push({ t: '高敏·早期少量逐步引入', srcs: ruleSrcs('peanut_early_intro') });
  return out;
}

/* ---------- 规则引擎：一顿 = 若干道菜，每道菜 = 若干食材 ---------- */
function eligible(f) { return f && curAgeMonths() >= f.mo && !allergySet().has(f.id); }
function grainWord(g) {
  if (!g) return '粥';
  const a = curAgeMonths();
  switch (g.id) {
    case 'rice': return a >= 10 ? '软饭' : '粥';
    case 'wheat': return '面';
    case 'corn': return '糊';
    case 'millet': case 'oat': return '粥';
    case 'potato': case 'sweet_potato': case 'yam': return a >= 10 ? '软饭' : '泥';
    default: return '粥';
  }
}
function shortName(f) {
  if (!f) return '';
  if (f.id === 'egg_yolk') return '蛋黄';
  if (f.id === 'egg') return '鸡蛋';
  return String(f.n).replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').split('/')[0];
}
function buildMenu(seed, sim) {
  sim = sim || {};
  if (curAgeMonths() < 6 || curAgeMonths() > 24) return [];
  const nowM = new Date().getMonth() + 1;
  const eaten = sim.eaten || eatenMap();
  const eatenCount = Object.keys(eaten).length;
  const needIron = !hasIronRecent(3);
  const age = curAgeMonths();
  const fingerOk = KB.rules.some(r => r.id === 'finger_food_from_8m') && age >= 8;
  const pool = cats => KB.foods.filter(f => cats.includes(f.cat) && eligible(f) && !(sim.skip && sim.skip.has(f.id)));
  const score = f => {
    let s = hash(seed + ':' + f.id) % 10;
    if (f.se && f.se.includes(nowM)) s += 3;
    if (needIron && ironRich(f)) s += 4;
    const e = eaten[f.id]; if (e && e.last >= daysAgoStr(2)) s -= 4;
    if (f.al === 'high') s -= 2;
    return s;
  };
  const G = ['grain'], V = ['vegetable'], F = ['fruit'];
  const usedIds = new Set();      // G7 跨餐不重复同一食材
  const usedGroups = new Set();   // G1 跨餐同族也不重复
  // WS/T 678 §3.2 单一引入：排餐推演时全天只引入 1 种新食材（不传 dayNewCap 则保持每餐各自限额的现状）
  const dayCap = sim.dayNewCap;
  let dayNew = 0;
  const canNew = () => dayCap === undefined || dayNew < dayCap;

  function meal(key, label, fingerCats) {
    let newProt = 0, newOther = 0, highN = 0;
    const protCap = sim.observing ? 0 : 1;
    const otherCap = sim.observing ? 0 : (eatenCount >= 3 ? 1 : 2); // 冷启动期低敏主食/蔬果可同餐2新（对照专业菜单Day1），之后每餐1新；观察期不新增
    const claim = f => {
      usedIds.add(f.id); usedGroups.add(groupOf(f));
      const isProt = PROTEIN_CATS.includes(f.cat) || f.al === 'high';
      if (!eaten[f.id]) { dayNew++; if (isProt) newProt++; else newOther++; }
      if (f.al === 'high') highN++;
      return f;
    };
    const avail = cats => pool(cats).filter(f => !usedIds.has(f.id) && !usedGroups.has(groupOf(f)));
    const pickCtrl = (cats, wantIron) => {
      let arr = avail(cats);
      if (wantIron) arr = arr.filter(f => ironRich(f));
      if (!arr.length) return null;
      arr.sort((a, b) => score(b) - score(a));
      const isProt = f => PROTEIN_CATS.includes(f.cat) || f.al === 'high';
      let cand = arr.find(f => eaten[f.id] ? true : (canNew() && (isProt(f) ? newProt < protCap : newOther < otherCap)));
      if (!cand) cand = arr.find(f => eaten[f.id]);
      // G4：高敏同餐≤1
      if (cand && cand.al === 'high' && highN >= 1) cand = arr.find(x => x.al !== 'high' && (eaten[x.id] || (canNew() && (isProt(x) ? newProt < protCap : newOther < otherCap)))) || null;
      return cand ? claim(cand) : null;
    };
    const g = pickCtrl(G, false);
    const p = pickCtrl(PROTEIN_CATS, needIron) || pickCtrl(PROTEIN_CATS, false);
    const v = pickCtrl(V, false);
    const dishes = [];
    const mainItems = [g, p, v].filter(Boolean);
    if (mainItems.length) dishes.push({ type: 'main', name: (v ? shortName(v) : '') + (p ? shortName(p) : '') + grainWord(g), items: mainItems });
    // 蒸蛋羹：仅当蛋族整菜单未用过（G1）
    if (hash(seed + ':egg' + key) % 2 === 0 && !usedGroups.has('egg')) {
      const eg = pickCtrl(['egg', 'egg_yolk'], false);
      if (eg) dishes.push({ type: 'egg', name: '蒸蛋羹', items: [eg] });
    }
    // 手指食物/水果菜：G6 带窒息形态标记的一律不作手指食物（改泥/小块并附安全切法）
    if (fingerOk) {
      const ff = pickCtrl(fingerCats, false);
      if (ff) {
        if (ff.ck) dishes.push({ type: 'fruit', name: shortName(ff) + '泥/小块', items: [ff], safety: ff.ck.prep });
        else dishes.push({ type: 'finger', name: '蒸' + shortName(ff) + '条', items: [ff] });
      }
    } else {
      const fr = pickCtrl(F, false);
      if (fr) dishes.push({ type: 'fruit', name: shortName(fr) + '泥', items: [fr] });
    }
    // G2 覆盖≥3类：不足时补一道蔬/果侧菜
    let cats = new Set(dishes.reduce((a, d) => a.concat(d.items), []).map(f => f.cn7).filter(Boolean));
    for (let t = 0; t < 2 && cats.size < 3; t++) {
      const side = pickCtrl(V, false) || pickCtrl(F, false);
      if (!side) break;
      dishes.push({ type: 'side', name: shortName(side) + (side.ck ? '泥/小块' : '碎'), items: [side], safety: side.ck ? side.ck.prep : '' });
      cats = new Set(dishes.reduce((a, d) => a.concat(d.items), []).map(f => f.cn7).filter(Boolean));
    }
    const gatesOf = ds => ({
      newN: newProt + newOther, newProt: newProt, highN: highN,
      cats: new Set(ds.reduce((a, d) => a.concat(d.items), []).map(f => f.cn7).filter(c => c && OFFICIAL7.includes(c))).size,
      iron: ds.some(d => d.items.some(f => ironRich(f)))
    });
    return { k: key, label, dishes, gates: gatesOf(dishes) };
  }
  const lunch = meal('lunch', '午餐', V);
  const dinner = meal('dinner', '晚餐', F);
  // G3 铁门禁：两餐都缺有效铁且近3天缺铁 → 晚餐主菜蛋白换有效铁源（尊重同族/高敏/新食材门禁，并重算菜名与门禁计数）
  if (needIron && !lunch.gates.iron && !dinner.gates.iron && dinner.dishes[0]) {
    const old = dinner.dishes[0].items.find(f => PROTEIN_CATS.includes(f.cat));
    const fe = pool(PROTEIN_CATS).filter(f => ironRich(f) && !usedIds.has(f.id) && !usedGroups.has(groupOf(f)) && (f.al !== 'high' || dinner.gates.highN < 1) && (eaten[f.id] || (!sim.observing && canNew()))).sort((a, b) => score(b) - score(a))[0];
    if (fe && old && old !== fe) {
      usedIds.delete(old.id); usedGroups.delete(groupOf(old));
      dinner.dishes[0].items = dinner.dishes[0].items.map(f => f === old ? fe : f);
      usedIds.add(fe.id); usedGroups.add(groupOf(fe));
      const g = dinner.dishes[0].items.find(f => f.cat === 'grain');
      const v = dinner.dishes[0].items.find(f => f.cat === 'vegetable');
      dinner.dishes[0].name = (v ? shortName(v) : '') + shortName(fe) + grainWord(g);
      const dNew = (eaten[fe.id] ? 0 : 1) - (old && !eaten[old.id] ? 1 : 0);
      dinner.gates = { newN: dinner.gates.newN + dNew, newProt: dinner.gates.newProt + dNew, highN: dinner.gates.highN + (fe.al === 'high' ? 1 : 0) - (old && old.al === 'high' ? 1 : 0), cats: dinner.gates.cats, iron: true };
    }
  }
  return [lunch, dinner];
}
/* 未来3天排餐：跨天推演「每天最多1种新食材·观察3天再加下一种」；调整持久化在 STATE.planAdjust */
function dayDiff(a, b) { return Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 86400000); }
const PLAN_DAYS = 3;
function planNext3() {
  const adj = STATE.planAdjust || {};
  const out = [];
  const realEaten = eatenMap();
  const simEaten = Object.assign({}, realEaten);
  const intro = {};
  const liveObs = (STATE.trials || []).some(t => t.status === 'active');
  for (let i = 0; i < PLAN_DAYS; i++) {
    const date = daysAgoStr(-i);
    const skip = new Set((adj.skip || {})[date] || []);
    const seedN = (adj.seeds || {})[date] || 0;
    const observing = (liveObs && i === 0) || Object.keys(intro).some(id => { const df = dayDiff(date, intro[id]); return df >= 1 && df <= 2; });
    const meals = buildMenu('plan:' + date + ':' + seedN + ':' + (adj.week || 0), { eaten: simEaten, observing: observing, skip: skip, dayNewCap: 1 });
    const introToday = [];
    meals.forEach(m => m.dishes.forEach(d => d.items.forEach(f => { if (!intro[f.id] && !realEaten[f.id]) { intro[f.id] = date; introToday.push(f.id); } })));
    Object.keys(intro).forEach(id => { if (!simEaten[id]) simEaten[id] = { count: 1, last: intro[id] }; });
    out.push({ date: date, meals: meals, intro: introToday, observing: observing });
  }
  return out;
}
function renderPlan3() {
  const plan = planNext3();
  const introOf = {};
  plan.forEach(d => d.intro.forEach(id => { introOf[id] = d.date; }));
  const days = plan.map((d, i) => {
    const dt = new Date(d.date + 'T00:00:00');
    const wd = '日一二三四五六'.charAt(dt.getDay());
    const label = (i === 0 ? '今天' : '周' + wd) + ' ' + d.date.slice(5).replace('-', '/');
    const skipArr = ((STATE.planAdjust || {}).skip || {})[d.date] || [];
    const head = d.intro.length ? '新引入 ' + d.intro.map(id => shortName(foodById(id) || { n: id })).join('、')
      : (d.observing ? '观察期 · 不加新食材' : '复用已记录食材');
    const dishes = d.meals.map(m => m.dishes.map(dish => {
      const rows = dish.items.map(f => {
        const idate = introOf[f.id];
        const obs = idate && idate < d.date && dayDiff(d.date, idate) <= 2
          ? '<span class="sticker s-mint">观察第' + (dayDiff(d.date, idate) + 1) + '天</span>' : '';
        return '<div class="plan-food"><button class="mrow" data-action="food-open" data-food="' + esc(f.id) + '">' + fchip(f.e) +
          '<span class="mr"><strong>' + esc(f.n) + '</strong><small>' + esc(f.nt) + '</small></span>' + arrow() + '</button>' +
          '<span class="plan-actions">' + obs +
          '<button class="text-link" data-action="plan-swap" data-date="' + esc(d.date) + '" data-food="' + esc(f.id) + '">换</button>' +
          '<button class="text-link" data-action="plan-skip" data-date="' + esc(d.date) + '" data-food="' + esc(f.id) + '">不排</button></span></div>';
      }).join('');
      return '<details class="dish2"><summary><span class="d2n">' + esc(dish.name) +
        (dish.items.some(f => f.al === 'high') ? '<span class="sticker s-high">高敏</span>' : '') +
        '</span><small>' + esc(m.label) + ' · 食材与做法</small></summary><div class="dish-content">' + rows +
        '<p class="dmethod"><b>做法</b> ' + esc(dishMethod(dish)) + '</p>' +
        (dish.safety ? '<p class="warnbox">' + esc(dish.safety) + '</p>' : '') + '</div></details>';
    }).join('')).join('');
    const cats = new Set(d.meals.flatMap(m => m.dishes).flatMap(x => x.items).map(f => f.cn7).filter(c => c && OFFICIAL7.includes(c)));
    const skipped = skipArr.length ? '<div class="sub plan-skipped">当天已排除：' + skipArr.map(id =>
      esc((foodById(id) || {}).n || id) + ' <button class="text-link" data-action="plan-skip" data-date="' + esc(d.date) + '" data-food="' + esc(id) + '">恢复</button>').join('；') + '</div>' : '';
    return '<article class="meal plan-day"><div class="mhead plan-head"><span>' + ic('i-cal') + esc(label) +
      '</span><span class="mtype">' + esc(head) + '</span></div><div class="mbody">' +
      (dishes || '<p class="sub">当前没有符合条件的食材。</p>') +
      '<div class="sub gate">当天含 ' + cats.size + ' 类食材 · 新引入 ' + d.intro.length + ' 种</div>' + skipped +
      '<div class="btnrow"><button class="btn ghost mini" data-action="plan-reroll" data-date="' + esc(d.date) + '">换一批（仅当天）</button></div>' +
      '</div></article>';
  }).join('');
  return '<section class="menu-section plan-section" id="plan3" tabindex="-1"><div class="section-heading"><h2><span class="section-icon">' +
    ic('i-cal') + '</span>未来3天辅食推荐</h2><button class="text-link" data-action="plan-reroll-all">换一批 ↻</button></div>' +
    '<p class="sub plan-lead">按「每天最多 1 种新食材 · 观察 3 天再加下一种」跨天排好。点食材看详情；「换」= 换掉它并联动重排后续观察日；「不排」= 当天避开。</p>' +
    '<div class="meal-grid plan-grid">' + days + '</div></section>';
}
function dishMethod(d) {
  if (d.type === 'finger') return '蒸/煮至筷子一夹就软，切条比宝宝拳头长一点';
  if (d.type === 'side') return d.safety ? '安全处理：' + d.safety : '焯水后切碎或压泥';
  if (d.type === 'egg') return '蛋黄+温水1:1.5 过筛，蒸8分钟焖2分钟';
  if (d.type === 'fruit') return '刮泥或蒸软压泥；圆粒水果切四瓣/对半';
  const parts = [];
  const g = d.items.find(f => f.cat === 'grain');
  if (g) parts.push({ rice: '米加水1:6熬稠粥(10月+可1:2蒸软饭)', millet: '小米熬稠粥', oat: '燕麦打粉熬糊', wheat: '面煮软后剪短', corn: '玉米面温水调匀加热成糊', potato: '土豆蒸熟压泥', sweet_potato: '红薯蒸熟压泥', yam: '山药蒸熟压泥' }[g.id] || '主食煮软');
  const p = d.items.find(f => PROTEIN_CATS.includes(f.cat));
  if (p) parts.push((p.cat === 'fish' || p.cat === 'crustacean') ? '鱼/虾煮熟打末并彻底去刺' : p.cat === 'legume' ? '豆腐焯水压碎' : '肉/肝煮熟打末');
  const v = d.items.find(f => f.cat === 'vegetable');
  if (v) parts.push('菜焯水后切碎');
  parts.push('同煮至软烂，起锅拌油');
  return parts.join('，');
}
const GRAIN_TYPE = { rice: '粥 / 软饭', millet: '粥', oat: '粥 / 糊', wheat: '面', corn: '糊', potato: '泥 / 饭', sweet_potato: '泥 / 饭', yam: '泥 / 粥' };
function dishType(items) {
  const g = items.find(f => f.cat === 'grain');
  return g ? (GRAIN_TYPE[g.id] || '粥') : '粥';
}
function checksToday() {
  STATE.checks = STATE.checks || {};
  const d = todayStr();
  STATE.checks[d] = STATE.checks[d] || {};
  return STATE.checks[d];
}
function ckbox(key, on, label) {
  return '<label class="ck"><input type="checkbox" data-check="' + key + '"' + (on ? ' checked' : '') + '><span>' + label + '</span></label>';
}

/* ---------- 尝试计划 ---------- */
function normalizeTrials() {
  (STATE.trials || []).forEach(t => {
    if (t.status !== 'active') return;
    if ((STATE.meals || []).some(me => me.date >= t.startDate && ALLERGIC.has(me.reaction) && (me.foods || []).includes(t.foodId))) { t.status = 'suspect'; return; }
    const days = Math.floor((new Date() - new Date(t.startDate + 'T00:00:00')) / 86400000) + 1;
    const dates = new Set((STATE.meals || []).filter(me => me.date >= t.startDate && me.date <= todayStr() &&
      (me.foods || []).includes(t.foodId) && !me.auto && me.note !== '手动补记' && ['ok', 'good'].includes(me.reaction)).map(me => me.date));
    if (days >= 3 && dates.size >= 2) t.status = 'passed';
  });
}
function activeTrial() { return (STATE.trials || []).find(t => t.status === 'active'); }
function trialDay(t) { return Math.floor((new Date() - new Date(t.startDate + 'T00:00:00')) / 86400000) + 1; }

/* ---------- 渲染 ---------- */
const PAGE_NAMES = { home: '今日喂养', diary: '辅食日记', kb: '食材图鉴', ask: '喂养问答', me: '我的档案' };
function navigate(tab) {
  if (!Object.hasOwn(PAGE_NAMES, tab)) tab = 'home';
  UI.tab = tab;
  if (location.hash !== '#' + tab) history.pushState(null, '', '#' + tab);
  render();
  window.scrollTo(0, 0);
}
function render() {
  if (UI.tab !== 'diary' && REC) { try { REC.stop(); } catch (e) { /* 已停止 */ } }
  normalizeTrials();
  const a = ageMD();
  $('#ageChip').textContent = a ? (a.m + '个月' + a.d + '天') : '生日待填写';
  $('#pageIntro').hidden = false;
  $('#pageTitle').textContent = PAGE_NAMES[UI.tab];
  const now = new Date();
  const date = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' }) + '  ·  ' + now.toLocaleDateString('zh-CN', { weekday: 'long' });
  $('#pageDate').dateTime = $('#mobileDate').dateTime = localYMD(now);
  $('#pageDate').textContent = now.getFullYear() + '年' + date;
  $('#mobileDate').textContent = date;
  $('#recordShortcut').hidden = UI.tab !== 'home';
  document.title = PAGE_NAMES[UI.tab] + ' · 小食逅';
  document.querySelectorAll('#tabbar button').forEach(b => {
    const active = b.dataset.tab === UI.tab;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const v = $('#view');
  v.dataset.page = UI.tab;
  if (UI.tab === 'home') v.innerHTML = renderHome();
  else if (UI.tab === 'diary') { v.innerHTML = renderDiary(); bindDiary(); }
  else if (UI.tab === 'kb') { v.innerHTML = renderKB(); bindKB(); }
  else if (UI.tab === 'ask') { v.innerHTML = renderAsk(); bindAsk(); }
  else { v.innerHTML = renderMe(); }
}
function foodTags(f) {
  const nowM = new Date().getMonth() + 1;
  const eaten = eatenMap();
  let h = '<span class="sticker ' + (f.al === 'high' ? 's-high' : f.al === 'med' ? 's-med' : 's-low') + '">' + (f.al === 'high' ? '高敏' : f.al === 'med' ? '中敏' : '低敏') + '</span>';
  if (f.se && f.se.includes(nowM)) h += '<span class="sticker s-mint">本月应季</span>';
  if (f.ck) h += '<span class="sticker s-high">窒息注意</span>';
  const e = eaten[f.id];
  h += e ? '<span class="sticker s-gray">吃过' + e.count + '次</span>' : '<span class="sticker s-sky">新食材</span>';
  return h;
}
function arrow() { return '<span class="arrow" aria-hidden="true">→</span>'; }

function renderHome() {
  const age = ageMD();
  const inRange = age && age.m >= 6 && age.m <= 24;
  const trial = activeTrial();
  let title, lead, button, action;
  const menu = inRange ? buildMenu(UI.seed) : [];
  if (!age) {
    title = '建立宝宝的<br>辅食手记';
    lead = '填写宝宝生日，查看当前月龄的每日菜单。';
    button = '填写宝宝档案'; action = 'goto-me';
  } else if (!inRange) {
    title = '宝宝的<br><em>辅食手记</em>';
    lead = '宝宝目前 ' + age.m + ' 个月。本应用的菜单适用于 6 至 24 月龄，你仍可写日记、查食材。';
    button = '打开辅食日记'; action = 'today-log';
  } else {
    title = '今天的<br>辅食菜单';
    const lunch = menu.find(m => m.k === 'lunch');
    lead = lunch?.dishes.length ? '午餐 · ' + esc(lunch.dishes.map(d => d.name).join('、')) : '查看今天可选的食材及已记录的餐次。';
    button = '查看今日菜单'; action = 'see-menu';
  }
  const hero = '<section class="hero"><img class="hero-art" src="/images/kitchen-journal.jpg" alt="" fetchpriority="high" width="1200" height="600"><div class="hero-copy"><div class="hero-kicker">' +
    ic(inRange ? 'i-bowl' : 'i-sprout') + (age ? (age.m + ' 月龄') : '宝宝档案') + '</div><h2>' + title +
    '</h2><p>' + lead + '</p><button class="btn hero-cta" data-action="' + action + '">' + button + arrow() + '</button></div>' +
    '</section>';
  const trialLink = trial ? '<button class="trial-link" data-action="trial-open" data-food="' + esc(trial.foodId) + '">' + ic('i-sprout') +
    '正在尝试 ' + esc((foodById(trial.foodId) || {}).n || trial.foodId) + ' · 第 ' + trialDay(trial) + ' 天' + arrow() + '</button>' : '';
  return '<div class="home-overview">' + hero + renderJournalSummary() + '</div>' + trialLink + (inRange ? renderMenu(menu) : '') +
    (inRange ? renderPlan3() : '') +
    renderFoodShelf() + renderReferenceLinks() +
    (inRange ? '<section class="card suggestions"><h2>' + ic('i-leaf') + '近期饮食观察</h2><ul class="clean">' +
      recentSuggestions().map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></section>' : '');
}

function renderFoodShelf() {
  const foods = ['pumpkin', 'broccoli', 'millet', 'egg'].map(foodById).filter(Boolean);
  const groups = { vegetable: '蔬菜', grain: '谷物', egg: '蛋类' };
  return '<section class="pantry"><div class="section-heading"><h2>' +
    '食材图鉴</h2><button class="text-link" data-action="open-library">查看全部 ' + KB.foods.length + ' 种 ' + arrow() + '</button></div>' +
    '<div class="food-shelf">' + foods.map(f => '<button class="food-tile" data-action="food-open" data-food="' + esc(f.id) + '">' +
      '<img src="/images/study-' + esc(f.id) + '.jpg" alt="" width="440" height="440"><span class="tile-info"><strong>' + esc(f.n) +
      '</strong>' + arrow() + '</span><small>' + esc(groups[f.cat] || f.cn7) + ' · ' + esc(f.mo) + ' 月龄起' +
      (f.al === 'high' ? ' · 高敏' : '') + '</small></button>').join('') + '</div></section>';
}

function renderReferenceLinks() {
  const month = new Date().getMonth() + 1;
  const count = KB.foods.filter(f => f.se?.includes(month)).length;
  const links = [
    ['season', 'i-cal', '应季食材', '成都 · ' + month + ' 月已收录 ' + count + ' 种'],
    ['risk', 'i-shield', '喂养风险', '查看禁用食物与窒息风险'],
    ['sources', 'i-scroll', '资料来源', '查阅食材与喂养规则的出处']
  ];
  return '<section class="reference-section"><div class="section-heading"><h2>喂养速查</h2></div><div class="reference-links">' +
    links.map(([sub, icon, label, description]) => '<button data-action="reference-open" data-reference="' + sub + '">' +
      ic(icon) + '<span><strong>' + label + '</strong><small>' + description + '</small></span>' + arrow() + '</button>').join('') + '</div></section>';
}

function renderJournalSummary() {
  const todaysMeals = (STATE.meals || []).filter(m => m.date === todayStr());
  const last = todaysMeals[todaysMeals.length - 1];
  const meal = last && MEALS.find(m => m.k === last.meal);
  const names = last && (last.foods || []).map(id => (foodById(id) || {}).n || id).join('、');
  const meals = STATE.meals || [];
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = daysAgoStr(6 - i);
    const day = new Date(date + 'T00:00:00');
    const count = meals.filter(m => m.date === date).length;
    return '<button data-action="journal-day" data-date="' + date + '" aria-label="打开 ' + date + ' 的日记，' + count + ' 笔记录"' +
      (i === 6 ? ' aria-current="date"' : '') + '><small>' + (i === 6 ? '今' : '日一二三四五六'[day.getDay()]) +
      '</small><span>' + day.getDate() + '</span><i' + (count ? ' class="recorded"' : '') + '></i></button>';
  }).join('');
  return '<section class="journal-card"><div class="journal-heading"><h2>' + ic('i-note') +
    '喂养记录</h2><span>近 7 天</span></div><div class="week-strip" aria-label="最近七天的日记">' + week +
    '</div><div class="stat-pair"><div><span>今日记录</span><strong>' +
    todaysMeals.length + '<small> 笔</small></strong></div><div><span>累计尝过</span><strong>' + homeStats().total +
    '<small> 种</small></strong></div></div><button class="journal-latest" data-action="today-log"><span>' +
    (last ? '最近一笔 · ' + esc(meal ? meal.t : '辅食记录') + ' · ' + esc(names) : '今天还没有喂养记录') +
    '</span>' + arrow() + '</button></section>';
}

function renderMenu(menu) {
  const por = stagePortion();
  const needIron = !hasIronRecent(3);
  const eaten = eatenMap();
  const checks = checksToday();
  const meals = menu.map(meal => {
    const allItems = meal.dishes.flatMap(d => d.items);
    const saved = (STATE.meals || []).find(m => m.date === todayStr() && m.meal === meal.k && m.auto);
    const title = '<div class="mhead ' + (meal.k === 'lunch' ? 'm-l' : 'm-d') + '"><span>' +
      ic(meal.k === 'lunch' ? 'i-sun' : 'i-moon') + esc(meal.label) + '</span><span class="mtype">' +
      (saved ? '已记录' : meal.dishes.length + ' 道菜') + '</span></div>';
    const dishes = saved ? '<div class="logged-meal"><strong>已记入今天的日记</strong><p>' +
      (saved.foods || []).map(id => esc((foodById(id) || {}).n || id)).join('、') + '</p></div>' : meal.dishes.map(d => {
      const reasons = new Map(d.items.flatMap(f => reasonsFor(f, needIron)).map(r => [r.t, r]));
      const sources = [...new Set([...reasons.values()].flatMap(r => r.srcs))];
      return '<details class="dish2"><summary><span class="d2n">' + esc(d.name) +
        (d.items.some(f => f.al === 'high') ? '<span class="sticker s-high">高敏</span>' : '') +
        '</span><small>食材与做法</small></summary><div class="dish-content">' + d.items.map(f => {
          const grams = por && por.perMeal && por.perMeal[CAT_SLOT[f.cat]];
          return '<button class="mrow" data-action="food-open" data-food="' + esc(f.id) + '">' + fchip(f.e) +
            '<span class="mr"><strong>' + esc(f.n) + '</strong><small>' +
            [grams ? esc(grams) + ' g（熟重）' : '', !eaten[f.id] ? '尚未记录' : '', esc(f.nt)].filter(Boolean).join(' · ') +
            '</small></span>' + arrow() + '</button>';
        }).join('') + '<p class="dmethod"><b>做法</b> ' + esc(dishMethod(d)) + '</p>' +
        (d.safety ? '<p class="warnbox">' + esc(d.safety) + '</p>' : '') +
        (reasons.size ? '<div class="why">推荐依据 · ' + [...reasons.keys()].map(esc).join('、') +
          (sources.length ? '<div class="fbs">来源 · ' + sources.map(esc).join('、') + '</div>' : '') + '</div>' : '') + '</div></details>';
    }).join('');
    return '<article class="meal" data-ingredients="' + esc(JSON.stringify(allItems.map(f => f.id))) + '">' + title +
      '<div class="mbody">' + (dishes || '<p class="sub">当前没有符合条件的食材。</p>') +
      (!saved && allItems.length ? '<div class="sub gate">本餐含 ' + meal.gates.cats + ' 类食材 · ' + meal.gates.newN + ' 种尚未记录</div>' +
        (por && por.perMeal && por.perMeal.oil_g ? '<div class="sub">本餐油量参考 ' + esc(por.perMeal.oil_g) + ' g</div>' : '') : '') +
      '</div>' + ((saved || allItems.length) ? '<div class="checks">' +
        ckbox(meal.k + '_eaten', !!saved, '本顿已吃') + ckbox(meal.k + '_oil', checks[meal.k + '_oil'], '已滴油') +
        (meal.k === 'lunch' ? ckbox('milk', checks.milk, '奶量达标') : '') + '</div>' : '') + '</article>';
  });
  let daily = '';
  if (por && por.daily) {
    const d = por.daily, milk = milkForAge();
    daily = '<details class="daily-reference"><summary>每日摄入参考 · ' + esc(por.label) + '</summary><p>生重参考（克） · 谷物 ' + esc(d.grain_g) +
      '、蔬菜 ' + esc(d.veg_g) + '、水果 ' + esc(d.fruit_g) + '、肉禽鱼 ' + esc(d.protein_g) + '、油 ' + esc(d.oil_g) +
      '。奶量 ' + esc(milk ? milk.ml : d.milk_ml) + ' 毫升。</p></details>';
  }
  return '<section class="menu-section" id="todayMenu" tabindex="-1"><div class="section-heading"><h2><span class="section-icon">' +
    ic('i-bowl') + '</span>今日推荐</h2><button class="text-link" data-action="reshuffle">换一批 ↻</button></div>' +
    '<div class="meal-grid">' + meals.join('') + '</div>' + daily + '</section>';
}

function milkForAge() {
  const arr = (KB.menu && KB.menu.milkByAge) || [];
  if (!arr.length) return null;
  const m = curAgeMonths();
  let pick = arr[0];
  arr.forEach(x => { if (x.age_m <= m) pick = x; });
  return pick;
}
function recentSuggestions() {
  const today = todayStr();
  const recent = (STATE.meals || []).filter(me => me.date >= daysAgoStr(2) && me.date <= today);
  if (!recent.length) return ['近 3 天还没有日记。记录一餐后，这里会汇总尝过的食材。'];
  const ids = new Set(recent.flatMap(me => me.foods || []));
  const known = KB.foods.filter(f => ids.has(f.id));
  const vegetables = known.filter(f => f.cat === 'vegetable');
  const fruits = known.filter(f => f.cat === 'fruit');
  return [
    '近 3 天记了 ' + recent.length + ' 笔，共涉及 ' + ids.size + ' 种食材。',
    '已识别的蔬菜有 ' + vegetables.length + ' 种' + (vegetables.length ? '，包括' + vegetables.slice(0, 4).map(f => f.n).join('、') : '') +
      '。水果有 ' + fruits.length + ' 种' + (fruits.length ? '，包括' + fruits.slice(0, 4).map(f => f.n).join('、') : '') + '。'
  ];
}
function homeStats() {
  return { total: Object.keys(eatenMap()).length };
}

/* ---------- 日记 ---------- */
function recordedReaction(meal) {
  const historicalBackfill = (meal.auto || (meal.meal === 'manual' && meal.note === '手动补记')) && meal.reaction === 'ok';
  const reaction = !historicalBackfill && REACTIONS.find(r => r.k === meal.reaction);
  return reaction || { e: 'i-note', t: '未记录反应' };
}
function diaryCalendar() {
  const recordedDates = new Set((STATE.meals || []).map(me => me.date));
  let h = '<section class="card diary-calendar"><div class="diary-heading"><h2>' + ic('i-cal') + '记录日期</h2>' +
    '<div class="date-controls"><button data-action="win-prev" title="更早" aria-label="查看更早的日期">‹</button>' +
    '<button data-action="diary-today"' + (UI.diaryDate === todayStr() && !UI.winOff ? ' disabled' : '') + '>今天</button>' +
    '<button data-action="win-next" title="更近" aria-label="查看更近的日期"' + (UI.winOff ? '' : ' disabled') + '>›</button></div></div><div class="datestrip" aria-label="记录日期">';
  const base = (UI.winOff || 0) * 14 - 7; // 窗口以今天为中心：前6天 + 今天 + 后7天
  for (let i = base + 13; i >= base; i--) {
    const ds = daysAgoStr(i); const d = new Date(ds + 'T00:00:00');
    const future = i < 0;
    const week = i === 0 ? '今天' : ('周' + '日一二三四五六'[d.getDay()]);
    const recorded = recordedDates.has(ds);
    h += '<button data-action="pickdate" data-date="' + ds + '" aria-label="' + ds + ' ' + week + (recorded ? '，有饮食记录' : '') + '" aria-pressed="' + (UI.diaryDate === ds) + '"' + (future ? ' disabled' : '') + ' class="' + (UI.diaryDate === ds ? 'on ' : '') + (recorded ? 'has-entries' : '') + '"><span>' + week + '</span><strong>' + (d.getMonth() + 1) + '/' + d.getDate() + '</strong></button>';
  }
  return h + '</div></section>';
}
function diaryHistory(list, dateLabel) {
  let history = '<section id="dayEntries" class="card diary-history" tabindex="-1"><div class="diary-heading"><h2>' + ic('i-book') + '当日记录</h2><span>' + list.length + ' 条记录</span></div>';
  if (!list.length) history += '<div class="diary-empty">' + ic('i-bowl') + '<p>' + dateLabel + '还没有饮食记录</p><span>保存一餐后，可在这里回看食材和反应。</span></div>';
  const day = MealNutrition.assessDay({
    meals: list.map(record => ({ foods: diaryFoods(record.foods), grams: record.grams })),
    ageMonths: diaryAge(UI.diaryDate)
  });
  if (day) history += '<details class="diary-day-nutrition"><summary>查看当日辅食营养小计</summary>' +
    MealInsightsView.nutrition(day, { daily: true }) + '</details>';
  list.forEach(me => {
    const r = recordedReaction(me);
    const mi = MEALS.find(m => m.k === me.meal) || { e: 'i-bowl', t: '其他餐次' };
    history += '<article class="entry"><div class="eh"><strong>' + ic(mi.e) + ' ' + mi.t + (me.amount ? ' · ' + esc(me.amount) : '') + (me.auto ? ' <span class="sticker s-gray">打卡</span>' : '') + '</strong><button class="entry-delete" data-action="del-meal" data-id="' + esc(me.id) + '" aria-label="删除这条' + mi.t + '记录">删除</button></div><div class="ef">' + (me.foods || []).map(fid => {
      const f = foodById(fid);
      const grams = MealNutrition.validGrams(me.grams?.[fid]);
      return '<span class="record-ingredient">' + diaryIngredientArt(f, 'record-art') + esc(f ? f.n : fid) + (grams !== null ? ' ' + grams + ' g' : '') + '</span>';
    }).join('') + '</div><div class="entry-reaction' + (ALLERGIC.has(me.reaction) ? ' adverse' : '') + '">' + ic(r.e) + ' ' + r.t + '</div>' + (me.note && me.note !== '手动补记' ? '<div class="sub entry-note">' + esc(me.note) + '</div>' : '') +
      (me.foods.length ? '<details class="record-nutrition" data-record="' + esc(me.id) + '"><summary>查看本餐营养</summary><div></div></details>' : '') + '</article>';
  });
  return history + '</section>';
}
function diaryIngredientArt(f, className) {
  return f && !f.custom ? foodArt(f, className, { eager: true }) :
    '<span class="' + className + ' diary-custom-art" aria-hidden="true">' + ic('i-note') + '</span>';
}
function renderDiary() {
  const list = (STATE.meals || []).filter(me => me.date === UI.diaryDate);
  const dateLabel = new Date(UI.diaryDate + 'T00:00:00').toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
  const currentMeal = MEALS.find(m => m.k === UI.form.meal) || MEALS[1];
  let h = '<div class="diary-form plate-studio"><div class="studio-toolbar"><div class="chips" id="mealChips" role="group" aria-label="选择餐次">' + MEALS.map(m => '<button data-meal="' + m.k + '" aria-pressed="' + (UI.form.meal === m.k) + '" class="' + (UI.form.meal === m.k ? 'picked' : '') + '">' + ic(m.e) + ' ' + m.t + '</button>').join('') + '</div>' +
    '<div class="studio-date"><button data-action="choose-meal-date" aria-label="更改记录日期，当前' + dateLabel + '">' + ic('i-cal') + dateLabel + ' ▾</button>' +
    (list.length ? '<button data-action="show-day-entries">查看记录（' + list.length + '）</button>' : '') +
    '<button class="photo-ledger" data-action="open-vision">' + ic('i-camera') + ' 拍照记账</button></div></div>';
  h += '<div id="mealRecommend"></div><div class="plate-workspace"><section class="plate-scene"><h2 id="plateTitle">' + currentMeal.t + '餐盘</h2>' +
    '<div class="place-setting"><span class="diary-fork" aria-hidden="true"></span><div class="ceramic-plate"><div id="selectedFoods" role="group" aria-label="盘中的食材"></div></div><span class="diary-spoon" aria-hidden="true"></span></div>' +
    '<div class="plate-caption"><span id="plateCaption" aria-live="polite"></span><button type="button" class="meal-insights-jump" id="jumpToNutrition" data-action="show-nutrition" hidden>查看本餐营养 ↓</button></div></section>';
  h += '<section class="ingredient-pantry"><div class="pantry-heading"><h2>挑选食材</h2><span>可多选</span></div>' +
    '<div class="diary-search-input">' + ic('i-search') + '<input id="foodSearch" type="search" aria-label="搜索食材" placeholder="搜索食材，如虾、西兰花" value="' + esc(UI.kbQuery2 || '') + '"></div><div class="chips" id="foodChips" role="group" aria-label="可选食材"></div><button id="toggleFoodOptions" class="food-options-toggle" data-action="toggle-food-options" aria-controls="foodChips"></button></section></div>';
  h += '<section class="meal-insight-panel" aria-label="本餐营养" tabindex="-1"><div id="mealInsights"></div><div id="mealPortions"></div></section>';
  h += '<div class="diary-after"><section class="meal-observation"><h2>' + ic('i-note') + '用餐记录</h2><div class="field"><label for="amt">吃了多少 <small>可选</small></label><input id="amt" placeholder="如半碗、2 勺" value="' + esc(UI.form.amount) + '"></div>';
  h += '<div class="field"><label id="reactionLabel">宝宝的反应</label><div class="reacts" id="reacts" role="group" aria-labelledby="reactionLabel">' + REACTIONS.map(r => '<button data-r="' + r.k + '" aria-pressed="' + (UI.form.reaction === r.k) + '" class="' + (UI.form.reaction === r.k ? 'on' + (ALLERGIC.has(r.k) ? ' bad' : '') : '') + '">' + ic(r.e) + r.t + '</button>').join('') + '</div></div>';
  h += '<div class="field"><div class="diary-note-label"><label for="note">备注 <small>可选</small></label><button class="voice-action' + (UI.listening ? ' listening' : '') + '" data-action="voice">' + ic('i-mic') + (UI.listening ? ' 停止听写' : ' 语音输入') + '</button></div><textarea id="note" rows="2" placeholder="记录吃饭时的表现">' + esc(UI.form.note) + '</textarea></div>';
  if (UI.listening) h += '<div class="note">正在听写：说的话会进备注，提到的食材会自动勾选。需 HTTPS 或 localhost 环境。</div>';
  h += '<div class="btnrow diary-submit"><span class="meal-save-summary">' + dateLabel + ' · <span id="mealIngredientCount"></span></span><button class="btn" data-action="save-meal">' + ic('i-note') + ' 保存这一餐</button></div></section>';
  return h + '<aside class="diary-recap">' + diaryCalendar() + diaryHistory(list, dateLabel) + '</aside></div></div>';
}
function foodChipOptions() {
  const q = (UI.kbQuery2 || '').trim();
  const eaten = eatenMap();
  let arr = KB.foods.concat(STATE.customFoods || []).slice();
  if (q) arr = arr.filter(f => f.n.includes(q));
  else arr.sort((a, b) => ((eaten[b.id] || {}).count || 0) - ((eaten[a.id] || {}).count || 0));
  return arr.slice(0, 20);
}
function renderFoodChips() {
  const box = $('#foodChips'); if (!box) return;
  const opts = foodChipOptions();
  const q = (UI.kbQuery2 || '').trim();
  let h = opts.map((f, index) => '<button data-foodpick="' + esc(f.id) + '" aria-pressed="' + UI.form.foods.includes(f.id) + '"' + (!q && !UI.expandedFoods && index >= 8 ? ' hidden' : '') + ' class="' + (UI.form.foods.includes(f.id) ? 'picked' : '') + '">' + diaryIngredientArt(f, 'pantry-art') + '<span class="pantry-name">' + esc(f.n) + '</span></button>').join('');
  if (q && !opts.some(f => f.n === q)) h += '<button data-action="quick-custom" data-name="' + esc(q) + '" class="picked" style="background:var(--ok);border-color:var(--ok)">+ 创建「' + esc(q) + '」</button>';
  box.innerHTML = h;
  const more = $('#toggleFoodOptions');
  more.hidden = !!q || opts.length <= 8;
  more.setAttribute('aria-expanded', String(!!UI.expandedFoods));
  more.textContent = UI.expandedFoods ? '收起候选食材' : '展开另外 ' + Math.max(0, opts.length - 8) + ' 种食材';
}
function renderMealPlate() {
  const selected = $('#selectedFoods');
  const count = UI.form.foods.length;
  selected.dataset.count = String(count);
  selected.dataset.layout = count === 0 ? 'empty' : count === 1 ? 'single' : count <= 2 ? 'pair' : 'many';
  selected.innerHTML = count ? UI.form.foods.map(id => {
    const f = foodById(id);
    const name = esc(f ? f.n : id);
    return '<button data-action="unpick-food" data-food="' + esc(id) + '" aria-label="从餐盘移除' + name + '">' + diaryIngredientArt(f, 'plated-art') + '<span class="plated-name">' + name + '</span><span class="plate-remove" aria-hidden="true">×</span></button>';
  }).join('') : '<button class="fill-plate" data-action="pick-for-plate"><span aria-hidden="true">＋</span>选食材入盘</button>';
  $('#plateCaption').textContent = count ? '已选 ' + count + ' 种 · ' + (count > 4 ? '滚动查看更多，点选可移除' : '点选可移除') : '从食材架挑选，或试试一键推荐';
  $('#jumpToNutrition').hidden = !count;
  $('#mealIngredientCount').textContent = count ? count + ' 种食材' : '还未选择食材';
}
function diaryFoods(ids) {
  return ids.map(id => foodById(id) || { id, n: id, custom: true });
}
function diaryAge(date) {
  return BabyFoodAge.fromBirth(STATE.baby?.birth, new Date(date + 'T00:00:00'))?.m ?? null;
}
function assessDiaryMeal(foods, grams, date) {
  return MealNutrition.assess({ foods, grams: grams || {}, ageMonths: diaryAge(date) });
}
function nextDiaryRecommendation(blocked = allergySet(), seed = UI.form.recommendationStep || 0, previous = UI.form.foods) {
  return DiaryRecommendation.recommend({
    kb: KB, state: STATE, date: UI.diaryDate, meal: UI.form.meal, blocked, seed, previous
  });
}
function renderDiaryRecommendation(blocked) {
  const result = nextDiaryRecommendation(blocked);
  const suggestion = UI.form.suggestion;
  const profile = result.status === 'profile';
  $('#mealRecommend').innerHTML = MealInsightsView.recommendation({
    stageLabel: result.months == null ? '' : result.months + ' 月龄',
    hasHistory: result.hasHistory, applied: !!suggestion, undo: !!suggestion, count: UI.form.foods.length,
    reason: suggestion?.reason || (result.status === 'ok' ? '' : result.reason),
    disabled: result.status !== 'ok' && !profile,
    action: profile ? 'diary-profile' : 'recommend-meal',
    buttonLabel: profile ? '填写宝宝生日' : result.status === 'ok' ? (suggestion ? '换一组' : '一键推荐') : '暂无法推荐'
  });
}
function undoDiaryRecommendation() {
  const previous = UI.form.suggestion?.original;
  if (previous) Object.assign(UI.form, previous);
  delete UI.form.suggestion;
}
function recheckDiarySuggestion(blocked) {
  const suggestion = UI.form.suggestion;
  if (!suggestion) return true;
  if (suggestion.date !== UI.diaryDate || suggestion.meal !== UI.form.meal) {
    delete UI.form.suggestion;
    toast('已保留餐盘，可按当前日期和餐次重新推荐');
    return false;
  }
  const current = nextDiaryRecommendation(blocked, suggestion.seed, suggestion.previous);
  if (current.status !== 'ok' || current.foods.length !== UI.form.foods.length ||
      current.foods.some((id, index) => id !== UI.form.foods[index])) {
    undoDiaryRecommendation();
    toast('宝宝的记录已更新，请按新记录重新推荐');
    return false;
  }
  suggestion.reason = current.reason;
  return true;
}
function refreshDiaryPlate() {
  const blocked = allergySet();
  recheckDiarySuggestion(blocked);
  renderFoodChips();
  renderMealPlate();
  renderDiaryRecommendation(blocked);
  const foods = diaryFoods(UI.form.foods);
  $('#mealInsights').innerHTML = MealInsightsView.nutrition(assessDiaryMeal(foods, UI.form.grams, UI.diaryDate));
  const portions = $('#mealPortions');
  const expanded = portions.querySelector('details')?.open;
  portions.innerHTML = MealInsightsView.portions(foods, UI.form.grams || {});
  if (expanded && portions.querySelector('details')) portions.querySelector('details').open = true;
}
function bindDiary() {
  refreshDiaryPlate();
  $('#mealPortions').addEventListener('input', e => {
    const id = e.target.dataset.portion;
    if (!id || !UI.form.foods.includes(id)) return;
    UI.form.grams ||= {};
    if (e.target.value === '') delete UI.form.grams[id];
    else UI.form.grams[id] = e.target.valueAsNumber;
    $('#mealInsights').innerHTML = MealInsightsView.nutrition(assessDiaryMeal(diaryFoods(UI.form.foods), UI.form.grams, UI.diaryDate));
  });
  $('#dayEntries').addEventListener('toggle', e => {
    const details = e.target;
    if (!details.matches('.record-nutrition') || !details.open || details.lastElementChild.hasChildNodes()) return;
    const record = STATE.meals.find(item => String(item.id) === details.dataset.record);
    if (record) details.lastElementChild.innerHTML = MealInsightsView.nutrition(
      assessDiaryMeal(diaryFoods(record.foods), record.grams, record.date), { recorded: true });
  }, true);
  const fs = $('#foodSearch');
  if (fs) fs.addEventListener('input', e => { UI.kbQuery2 = e.target.value; renderFoodChips(); });
  const nt = $('#note');
  if (nt) nt.addEventListener('input', e => { UI.form.note = e.target.value; });
  const am = $('#amt');
  if (am) am.addEventListener('input', e => { UI.form.amount = e.target.value; });
  // 日期条：把选中日（默认今天）滚到视口中央（用 rect 差值，offsetLeft 会相对定位祖先算错）
  const strip = document.querySelector('.datestrip');
  const sel = strip && strip.querySelector('button.on');
  if (strip && sel) {
    const inner = sel.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
    strip.scrollLeft = Math.max(0, inner + sel.clientWidth / 2 - strip.clientWidth / 2);
  }
}
/* 语音输入（Web Speech API，zh-CN） */
let REC = null;
function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('当前浏览器不支持语音输入（需 Chrome/Edge + HTTPS 或 localhost）'); return; }
  if (UI.listening && REC) { REC.stop(); return; }
  REC = new SR();
  REC.lang = 'zh-CN'; REC.continuous = true; REC.interimResults = false;
  REC.onresult = ev => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      if (!ev.results[i].isFinal) continue;
      const txt = ev.results[i][0].transcript.trim();
      if (!txt) continue;
      UI.form.note = (UI.form.note ? UI.form.note + ' ' : '') + txt;
      KB.foods.forEach(f => {
        const tok = String(f.n).split('/').map(t => t.trim()).find(t => t.length >= 2 && txt.includes(t));
        if (tok && !UI.form.foods.includes(f.id)) { UI.form.foods.push(f.id); delete UI.form.suggestion; }
      });
    }
    if (UI.tab === 'diary') { $('#view').innerHTML = renderDiary(); bindDiary(); }
  };
  REC.onend = () => { UI.listening = false; REC = null; if (UI.tab === 'diary') { $('#view').innerHTML = renderDiary(); bindDiary(); } };
  REC.onerror = e => { UI.listening = false; REC = null; toast('语音识别出错：' + (e.error || '')); if (UI.tab === 'diary') { $('#view').innerHTML = renderDiary(); bindDiary(); } };
  try { REC.start(); UI.listening = true; toast('开始听写，说完点按钮停止'); if (UI.tab === 'diary') { $('#view').innerHTML = renderDiary(); bindDiary(); } }
  catch (e) { toast('无法启动语音识别'); }
}

/* ---------- 查一查 ---------- */
function renderKB() {
  let h = '<div class="atlas-navigation"><div id="kbSubs" role="group" aria-label="食材图鉴栏目">' +
    [['map', 'i-map', '食材画册'], ['season', 'i-leaf', '应季月历'], ['risk', 'i-shield', '风险提醒'], ['sources', 'i-scroll', '资料来源']]
      .map(([k, i2, t]) => '<button data-kbsub="' + k + '" aria-pressed="' + (UI.kbSub === k) + '" class="' + (UI.kbSub === k ? 'picked' : '') + '">' + ic(i2) + ' ' + t + '</button>').join('') + '</div></div>';
  if (UI.kbSub === 'map') h += renderKBMap();
  else if (UI.kbSub === 'season') h += renderKBSeason();
  else if (UI.kbSub === 'risk') h += renderKBRisk();
  else h += renderKBSources();
  return h;
}
const MAP_GROUPS = [
  ['谷薯类', 'i-sun', '#F7D060'],
  ['动物性食物(鱼禽肉及内脏)', 'i-bowl', '#F5A65B'],
  ['蛋类', 'i-cookie', '#E4C9A8'],
  ['含维生素A丰富的深色蔬果', 'i-leaf', '#7EDCA4'],
  ['其他浅色蔬果', 'i-star', '#A8C6DE'],
  ['豆类和坚果类', 'i-sprout', '#C9A6E0'],
  ['奶类及奶制品', 'i-heart', '#F7B7C0'],
  ['油脂/调味品(不计入七类)', 'i-drop', '#D9C7A8']
];
const OFFICIAL7 = MAP_GROUPS.slice(0, 7).map(g => g[0]);
function blob(color) {
  return '<div class="blob" style="background:' + color + '"><svg viewBox="0 0 24 24" fill="none" stroke="#1F1F1F" stroke-width="1.8" stroke-linecap="round"><path d="M9 10v.1"/><path d="M15 10v.1"/><path d="M9 14.5s1.2 1.6 3 1.6 3-1.6 3-1.6"/></svg></div>';
}
function topSources(n) {
  const seen = {};
  KB.foods.forEach(f => (f.srcs || []).forEach(s => (seen[s] = (seen[s] || 0) + 1)));
  KB.rules.forEach(r => (r.srcs || []).forEach(s => (seen[s] = (seen[s] || 0) + 1)));
  return Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}
const ATLAS_TYPES = { vegetable: '蔬菜', fruit: '水果', grain: '谷薯', meat: '肉类', meat_organ: '动物内脏', egg: '蛋类', legume: '豆类及坚果', seed: '种子', fish: '鱼类', crustacean: '甲壳类', dairy: '奶制品' };
const ATLAS_FILTERS = { all: '全部', eaten: '已吃过', uneaten: '未记录', allergy: '过敏标记' };

function renderKBMap() {
  const groups = MAP_GROUPS.map(([name]) => '<option value="' + esc(name) + '"' + (UI.kbCategory === name ? ' selected' : '') + '>' + esc(name) + '</option>').join('');
  return '<section class="atlas-tools" aria-label="查找食材"><div class="atlas-search-row"><label class="atlas-search">' + ic('i-search') +
    '<input id="kbq" type="search" aria-label="搜索食材" placeholder="搜索食材，如南瓜、虾" value="' + esc(UI.kbQuery) + '"></label>' +
    '<select id="kbCategory" aria-label="食物分类"><option value="">全部分类</option>' + groups + '</select></div>' +
    '<div class="atlas-filter-row"><div class="atlas-filters" role="group" aria-label="按记录状态筛选">' +
    Object.entries(ATLAS_FILTERS).map(([id, label]) => '<button data-mapfilter="' + id + '" aria-pressed="' + (UI.mapFilter === id) + '" class="' + (UI.mapFilter === id ? 'picked' : '') + '">' + label + '</button>').join('') +
    '</div><button class="atlas-add" data-action="add-custom" aria-label="添加自定义食物">＋ 自定义食材</button></div></section>' +
    '<div id="kbResults">' + renderKBResults() + '</div>' +
    '<details class="kb-classification"><summary>食物分类依据</summary><p>食材按七类食物归组，油脂和调味品单列。分类依据为 WS/T 678-2020 附录 A 及国卫办妇幼函〔2024〕452 号。</p></details>';
}

function atlasState() {
  return { eaten: eatenMap(), marked: new Set(STATE.blacklist || []), age: ageMD() };
}

function atlasCard(f, state, index) {
  const record = state.eaten[f.id];
  const meta = f.custom ? '自定义·未验真' : (ATLAS_TYPES[f.cat] || f.cn7 || '食材') + ' · ' + (f.al === 'high' ? '高敏' : f.al === 'med' ? '中敏' : '低敏');
  const history = (state.marked.has(f.id) ? '已标记过敏 · ' : '') + (record ? '吃过 ' + record.count + ' 次' : '未记录');
  const limited = !f.custom && state.age && state.age.m < f.mo;
  return '<button type="button" class="atlas-card mapcell' + (record ? ' eaten' : '') + '" data-action="' + (f.custom ? 'custom-open' : 'food-open') + '" data-food="' + esc(f.id) + '">' +
    '<span class="atlas-picture">' + foodArt(f, 'atlas-art', { eager: index < 4 }) + '</span>' +
    '<span class="atlas-card-copy"><span class="atlas-card-title"><strong>' + esc(f.n) + '</strong>' + arrow() + '</span>' +
    '<span class="atlas-meta">' + esc(meta) + (limited ? ' · ' + esc(f.mo) + '月+' : '') + '</span>' +
    '<span class="atlas-history' + (state.marked.has(f.id) ? ' marked' : record ? ' tried' : '') + '">' + history + '</span></span></button>';
}

function seasonalFoods(month) {
  return KB.foods.filter(f => (KB.seasonal.months[f.id] || []).includes(month));
}

function atlasSeasonFeature() {
  const month = new Date().getMonth() + 1;
  const foods = seasonalFoods(month);
  const title = month + ' 月应季';
  const sample = foods.slice(-2).reverse();
  return '<button type="button" class="atlas-feature" data-action="atlas-current-season"><span class="atlas-feature-copy"><span class="atlas-region">' + ic('i-leaf') + ' ' + esc(KB.seasonal.region || '应季月历') + '</span>' +
    '<strong>' + title + '</strong><span class="atlas-feature-note">' + (foods.length ? '查看本月收录的 ' + foods.length + ' 种食材' : '查看各月收录情况') + ' ' + arrow() + '</span></span>' +
    (sample.length ? '<span class="atlas-feature-art" aria-hidden="true">' + sample.map(f => foodArt(f, 'atlas-specimen', { eager: true })).join('') + '</span>' : '') + '</button>';
}

function renderKBResults() {
  const state = atlasState();
  const q = UI.kbQuery.trim().normalize('NFKC').toLowerCase();
  const foods = KB.foods.concat(STATE.customFoods || []).filter(f => {
    if (UI.kbCategory && f.cn7 !== UI.kbCategory) return false;
    if (q && !f.n.normalize('NFKC').toLowerCase().includes(q)) return false;
    if (UI.mapFilter === 'eaten') return !!state.eaten[f.id];
    if (UI.mapFilter === 'uneaten') return !state.eaten[f.id];
    return UI.mapFilter !== 'allergy' || state.marked.has(f.id);
  });
  if (!foods.length) {
    const reason = q ? '没有找到「' + esc(UI.kbQuery.trim()) + '」' : UI.mapFilter === 'eaten' ? '当前条件下还没有吃过的食材' : UI.mapFilter === 'allergy' ? '当前条件下没有过敏标记' : '当前筛选下没有食材';
    return '<section class="atlas-empty"><h2>' + ic('i-search') + ' ' + reason + '</h2><p>换个名称搜索，或从全部食材重新浏览。</p><button class="btn ghost" data-action="clear-map-search">查看全部食材</button></section>';
  }
  const filtered = Boolean(q || UI.kbCategory || UI.mapFilter !== 'all');
  const heading = q ? '搜索结果' : UI.kbCategory ? UI.kbCategory : UI.mapFilter !== 'all' ? ATLAS_FILTERS[UI.mapFilter] + '的食材' : '全部食材';
  return '<section class="atlas-collection"><header class="atlas-collection-head"><h2>' + esc(heading) + '</h2><span role="status">' + foods.length + ' 种</span>' +
    (filtered ? '<button class="atlas-reset" data-action="clear-map-search">清除筛选</button>' : '') + '</header><div class="atlas-grid">' +
    (filtered ? '' : atlasSeasonFeature()) + foods.map((f, i) => atlasCard(f, state, i)).join('') + '</div></section>';
}

function renderKBSeason() {
  const month = UI.kbMonth;
  const foods = seasonalFoods(month);
  const state = atlasState();
  const calendar = Array.from({ length: 12 }, (_, index) => index + 1).map(m => '<button data-kbmonth="' + m + '" aria-pressed="' + (m === month) + '">' + m + '月</button>').join('');
  const groups = [['应季蔬菜', f => f.cat === 'vegetable'], ['应季水果', f => f.cat === 'fruit'], ['其他应季食材', f => !['vegetable', 'fruit'].includes(f.cat)]];
  return '<section class="atlas-season-head"><header class="atlas-collection-head"><h2>' + esc(KB.seasonal.region || '应季月历') + ' · ' + month + ' 月</h2><span>' + foods.length + ' 种已收录</span></header>' +
    '<div id="kbMonths" class="atlas-months" role="group" aria-label="选择月份">' + calendar + '</div></section>' +
    (foods.length ? groups.map(([title, match]) => {
      const list = foods.filter(match);
      return list.length ? '<section class="atlas-collection"><header class="atlas-collection-head"><h2>' + title + '</h2><span>' + list.length + ' 种</span></header><div class="atlas-grid">' + list.map((f, i) => atlasCard(f, state, i)).join('') + '</div></section>' : '';
    }).join('') : '<p class="atlas-empty">本月尚无通过核验的应季条目，可切换月份查看。</p>') +
    '<p class="atlas-footnote">仅列出两份来源一致的应季资料，另有 ' + KB.reviewCount + ' 条正在复核。</p>';
}
function renderKBRisk() {
  let h = '';
  const fb = (KB.menu && KB.menu.forbidden) || [];
  if (fb.length) {
    h += '<div class="card atlas-restrictions"><h2 tabindex="-1" id="atlasRestrictions">' + ic('i-ban') + '严格禁用清单</h2>' +
      fb.map(i => '<div class="fbrow"><div class="fbn">' + esc(i.n) + '<span class="sticker s-high">' + esc(i.scope) + '</span></div><div class="fbr">' + esc(i.reason) + '</div><div class="fbs">出处：' + i.srcs.map(esc).join('；') + '</div></div>').join('') +
      '<div class="sub" style="margin-top:8px">另：被你标记为过敏的食材也会从所有推荐中移除（食物地图里有红标）。</div></div>';
  }
  h += '<div class="card"><h2 tabindex="-1" id="atlasShapes">' + ic('i-alert') + '窒息高风险形态</h2><ul class="clean">' +
    KB.shapes.map(s => '<li><b>' + esc(s.n) + '</b>：' + esc(s.items.join('、')) + '<br><span class="sub">处理：' + esc(s.prep) + '</span></li>').join('') + '</ul>' +
    '<div class="warnbox">窒息与过敏是两条独立红线：以上食物可能完全不过敏，但形态本身可致命。进食必须坐直、有人看护。</div></div>';
  h += '<div class="card"><h2 tabindex="-1" id="atlasFamilies">' + ic('i-shield') + '八大过敏原家族</h2><div class="chips">' + KB.families.map(f => '<span class="sticker s-high">' + esc(f.n) + '</span>').join('') + '</div>' +
    '<h3>' + ic('i-spark') + '交叉反应谱系（确认其一，整组暂停）</h3><ul class="clean">' + KB.cross.map(g => '<li><b>' + esc(g.n) + '</b>：临床交叉率 ' + esc(g.rate) + '</li>').join('') + '</ul>' +
    '<div class="note">高敏不等于拉黑：按「早期少量、逐步引入、上午观察」引入；重度湿疹或已确诊过敏先经医生评估。</div></div>';
  const ob = KB.menu && KB.menu.observation;
  if (ob) {
    h += '<div class="card"><h2 tabindex="-1" id="atlasObservation">' + ic('i-alert') + '排敏怎么观察</h2><ul class="clean">' + ob.watch.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>' +
      '<div class="kv"><b>出现时间</b>：' + esc(ob.onset) + '</div>' +
      '<div class="warnbox">' + esc(ob.action) + '</div>' +
      '<div class="okbox">' + esc(ob.normal) + '</div>' +
      '<h3>' + ic('i-note') + '日常提醒</h3><ul class="clean">' + ob.reminders.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>';
  }
  const sections = [[fb.length && 'atlasRestrictions', '禁用清单'], ['atlasShapes', '窒息形态'], ['atlasFamilies', '过敏原'], [ob && 'atlasObservation', '观察反应']];
  return '<div class="atlas-risk-nav" role="group" aria-label="快速查看风险主题">' + sections.filter(([id]) => id).map(([id, title]) =>
    '<button data-action="atlas-risk-jump" data-section="' + id + '">' + title + ' ' + arrow() + '</button>').join('') + '</div><div class="kb-risk-list atlas-risk-list">' + h + '</div>';
}
function renderKBSources() {
  const sources = new Map();
  function collect(items, kind) {
    items.forEach(item => new Set(item.srcs || []).forEach(title => {
      if (!sources.has(title)) sources.set(title, { foods: [], rules: [] });
      sources.get(title)[kind].push(item);
    }));
  }
  collect(KB.foods, 'foods');
  collect(KB.rules, 'rules');
  const entries = [...sources].sort((a, b) => (b[1].foods.length + b[1].rules.length) - (a[1].foods.length + a[1].rules.length));
  return '<section class="atlas-ledger"><header class="atlas-collection-head"><h2>食材与喂养规则的来源</h2><span>' + sources.size + ' 份</span></header><div class="atlas-source-rows">' +
    entries.map(([title, refs]) => '<details class="atlas-source"><summary><strong>' + esc(title) + '</strong><span>' + refs.foods.length + ' 种食材 · ' + refs.rules.length + ' 条规则</span></summary>' +
      (refs.foods.length ? '<div class="atlas-source-foods">' + refs.foods.map(f => '<button data-action="food-open" data-food="' + esc(f.id) + '">' + esc(f.n) + ' ' + arrow() + '</button>').join('') + '</div>' : '') +
      (refs.rules.length ? '<ul>' + refs.rules.map(r => '<li>' + esc(r.cn) + '</li>').join('') + '</ul>' : '') + '</details>').join('') +
    '</div><p class="atlas-footnote">' + esc(KB.disclaimer) + '</p></section>';
}
function bindKB() {
  const search = $('#kbq');
  if (!search) return;
  $('#kbCategory').addEventListener('change', e => {
    UI.kbCategory = e.target.value;
    $('#kbResults').innerHTML = renderKBResults();
  });
  const update = () => {
    UI.kbQuery = search.value;
    $('#kbResults').innerHTML = renderKBResults();
  };
  search.addEventListener('input', e => { if (!e.isComposing) update(); });
  search.addEventListener('compositionend', update);
}

/* ---------- 问一问 ---------- */
function answerMarkup(text) {
  return esc(text).replace(/【(?:结论|怎么做|依据|红旗与就医)】/g, heading => '<strong class="qa-answer-heading">' + heading + '</strong>');
}
function renderAsk() {
  const count = (STATE.chat || []).length;
  const mode = AI.configured ? '模型已配置 · ' + esc(AI.model) : AI.requireModel ? '仅使用模型 · 待配置' : '本地知识库 · 离线';
  const notes = UI.chat.map(c => '<div class="bub ' + c.role + '"' + (c.id ? ' data-reply="' + esc(c.id) + '"' : '') + '>' + (c.role === 'ai' ? answerMarkup(c.text) : esc(c.text)) +
    (c.srcs && c.srcs.length ? '<div class="srcs">来源 · ' + c.srcs.map(s => esc(s.title || s)).join(' · ') + '</div>' : '') + '</div>').join('');
  const welcome = '<div class="qa-welcome"><div>' + ic('i-chat') + '<h3>想了解哪种食材？</h3><p>写上宝宝的月龄和具体问题，或选一个常见问题开始。</p></div>' +
    '<img src="/images/study-pumpkin.jpg" alt="" width="180" height="140"></div>';
  const questions = ['10个月的宝宝能吃虾吗？', '葡萄怎么切？', '成都本月有哪些应季食材？'];
  return '<div class="qa-layout"><section class="qa-sheet"><header class="account-heading"><h2>我的问答</h2><span>已保存 ' + count + ' 条</span></header>' +
    '<div class="chat qa-chat" id="chat" role="log" aria-label="问答记录" aria-relevant="additions">' + (notes || welcome) + '</div>' +
    '<div class="chatbar qa-compose"><input id="askInput" aria-label="喂养问题" placeholder="输入喂养问题…" maxlength="500" value="' + esc(UI.askDraft || '') + '"><button class="btn" data-action="ask-send">发送 ' + arrow() + '</button></div>' +
    '<footer class="qa-footer"><span>回答仅供科普参考</span>' + (count ? '<button class="account-link" data-action="clear-chat">清空问答记录</button>' : '') + '</footer></section>' +
    '<aside class="qa-notes"><section class="account-paper qa-prompts"><h2>试试这样问</h2>' + questions.map(q => '<button class="qa-example" data-action="ask-example" data-question="' + esc(q) + '">' + esc(q) + arrow() + '</button>').join('') +
    '</section><section class="qa-reference"><h2>' + ic('i-book') + ' 回答依据</h2><p class="qa-mode">' + mode + '</p><p>已收录 ' + KB.foods.length + ' 种食材和 ' + KB.rules.length + ' 条喂养规则。</p>' +
    '<button class="account-link" data-action="ask-sources">查看资料来源 ' + arrow() + '</button>' +
    (AI.requireModel && !AI.configured ? '<button class="account-link" data-action="ask-config">设置模型 ' + arrow() + '</button>' : '') + '</section></aside></div>';
}
function bindAsk() {
  const input = $('#askInput');
  input.addEventListener('input', () => { UI.askDraft = input.value; });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) doAsk(); });
  const questions = $('#chat').querySelectorAll('.bub.me');
  if (questions.length) $('#chat').scrollTop = questions[questions.length - 1].offsetTop - 7;
}
function localAnswer(q) {
  const target = BabyFoodAge.forQuestion(q, STATE.baby && STATE.baby.birth);
  const age = target.months;
  const covered = Number.isInteger(age) && age >= 6 && age <= 24;
  const ageLabel = target.source === 'question' ? '提问中的月龄' : '档案月龄';
  const hits = [];
  KB.foods.forEach(f => { const tok = String(f.n).split('/').map(t => t.trim()).find(t => t.length >= 1 && q.includes(t)); if (tok) hits.push({ f, tok }); });
  const foods = hits.filter(h => h.tok.length >= 2 || !hits.some(o => o !== h && o.tok.length >= 2 && o.f.n.includes(h.tok))).map(h => h.f);
  const al = allergySet();
  const ob = KB.menu && KB.menu.observation;
  const por = covered ? stagePortion(age) : null;
  const srcs = new Set();
  (KB.rules || []).forEach(r => (r.srcs || []).forEach(s => srcs.add(s)));
  foods.forEach(f => (f.srcs || []).forEach(s => srcs.add(s)));

  const concl = [];
  const severeQ = /喘|脸肿|喉|声音哑|呼吸困难|精神差|全身荨麻疹/.test(q);
  if (severeQ) concl.push('立即拨打120，不要等待观察；同时停掉可疑食材并记下吃的时间和量。');
  if (age === null) {
    if (target.source === 'multiple') concl.push('问题涉及多个月龄，请分别提问，以便匹配食材和份量。');
    else if (target.source === 'range') concl.push('问题给出的是月龄范围，请注明宝宝的实际月龄，以便匹配食材和份量。');
    else concl.push('宝宝月龄未知。请在问题中注明月龄，或在「我的」填写出生日期，以便匹配食材和份量。');
  } else if (!covered) {
    concl.push(ageLabel + '为 ' + age + ' 个月，本工具的分龄辅食资料覆盖 6 至 24 个月。');
  }
  if (/蜂蜜/.test(q) && age !== null && age < 12) concl.push('纠正：12月龄内禁蜂蜜及含蜂蜜制品（肉毒杆菌芽孢，烹煮无法灭活）。');
  foods.forEach(f => {
    if (al.has(f.id)) { concl.push(f.n + '：宝宝已标记/疑似过敏或在其交叉组内，回避并建议医生评估。'); return; }
    if (!covered) return;
    if (age < f.mo) { concl.push(f.n + '：建议' + f.mo + '月龄后引入，' + ageLabel + '为' + age + '个月。'); return; }
    concl.push(f.n + '：' + age + '月龄可给，' + (f.al === 'high' ? '高敏·早期少量逐步引入' : f.al === 'med' ? '中敏·首次少量上午观察' : '低敏') + (f.ck ? '；' + f.ck.prep : '') + '。');
  });
  if (!concl.length) concl.push('按下方喂养规则执行；资料未覆盖的具体数值不会给出。');

  const how = [];
  foods.forEach(f => {
    if (!covered || al.has(f.id) || age < f.mo) return;
    const g = por && por.perMeal ? (CAT_SLOT[f.cat] && por.perMeal[CAT_SLOT[f.cat]] ? por.perMeal[CAT_SLOT[f.cat]] + 'g/顿(熟重)' : '') : '';
    how.push(f.n + '：' + methodFor(f.cat) + (g ? '；' + g : '') + (f.se ? '；成都应季' + f.se.join('/') + '月' : ''));
  });
  if (covered && target.source === 'question') how.push('月龄规则：' + (KB.rules || []).filter(r => ['iron_first', 'one_new_food_2to3_days', 'nhc_complementary_frequency', 'nhc_diversity_4_categories'].includes(r.id)).map(r => r.cn).join(' / '));
  if (/窒息|呛|噎|切/.test(q)) KB.shapes.forEach(s => how.push('窒息·' + s.n + '：' + s.items.join('、') + ' → ' + s.prep));
  if (/过敏|交叉/.test(q)) KB.cross.forEach(g => how.push('交叉·' + g.n + '：交叉率 ' + g.rate + '，确认其一整组暂停'));
  if (/应季|当季|季节/.test(q)) {
    const m = new Date().getMonth() + 1;
    const ids = Object.entries(KB.seasonal.months).filter(([id, ms]) => ms.includes(m)).map(([id]) => id).map(foodById).filter(Boolean);
    how.push('成都' + m + '月应季：' + (ids.length ? ids.map(f => f.n).join('、') : '本月无已验真应季条目'));
  }
  if (!how.length) how.push(covered ? '每次只引入一种新食物，适应2-3天；每日辅食≥4类且含富铁动物性+蔬菜+谷薯。' : '可在知识库查看食材资料及来源。');

  const red = [];
  if (/喘|脸肿|喉|声音哑|呼吸困难|精神差|全身荨麻疹/.test(q)) red.push('立即拨打120，不要等待观察。');
  if (ob && (covered || /过敏|反应/.test(q))) { red.push(ob.action); red.push('观察：' + ob.watch.join('；')); red.push(ob.normal); }
  red.push('涉及疾病、生长发育异常请就医或儿保评估；本答复不构成医疗建议。');

  return '【结论】' + concl.join(' ') +
    '\n\n【怎么做】\n· ' + how.join('\n· ') +
    '\n\n【依据】' + Array.from(srcs).slice(0, 5).join('；') +
    '\n\n【红旗与就医】\n· ' + red.join('\n· ');
}
let saveTimer = null;
let saveChain = Promise.resolve(); // 串行化保存：防止乱序 PUT 用 pending 覆盖已完成回答
let saveDirty = false;
let stateRevision = 0;
function saveState(immediate) {
  const revision = ++stateRevision;
  saveDirty = true;
  clearTimeout(saveTimer);
  const fire = () => {
    saveChain = saveChain.then(() => api('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: STATE }) })
      .then(r => { if (revision === stateRevision) saveDirty = false; return r; }, e => { toast('保存失败：' + e.message); }));
    return saveChain;
  };
  if (immediate) return fire();
  saveTimer = setTimeout(fire, 300);
}
// 防抖窗口内关页/刷新：beacon 补发最后一次全量状态，防「刚删/刚存就刷新→数据回滚」
window.addEventListener('beforeunload', () => {
  if (!saveDirty) return;
  clearTimeout(saveTimer); saveDirty = false;
  try { navigator.sendBeacon('/api/state', new Blob([JSON.stringify({ state: STATE })], { type: 'application/json' })); } catch (e) { /* 尽力而为 */ }
});
function removeOnServer(o) {
  const remove = () => api('/api/remove', { method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
  saveChain = saveChain.then(remove).catch(() => toast('删除未同步到服务器，请重试'));
  return saveChain;
}
/* 问答记录：提问瞬间先落盘（防流式中途刷新丢记录），回答完成后回填 */
function startQA(q) {
  const id = Date.now();
  STATE.chat = (STATE.chat || []).concat([{ id: id, ts: new Date().toISOString(), q: q, a: '', srcs: [], mode: 'pending' }]).slice(-100);
  saveState(true);
  return id;
}
function finishQA(id, a, srcTitles, mode) {
  const rec = (STATE.chat || []).find(x => x.id === id);
  if (rec) { rec.a = a; rec.srcs = srcTitles || []; rec.mode = mode; }
  saveState(true);
}
async function doAsk(example) {
  const inp = $('#askInput'); if (!inp) return;
  const q = (example || inp.value).trim(); if (!q) { inp.focus(); return; }
  if (!example) UI.askDraft = '';
  requestAnimationFrame(() => {
    if (UI.tab !== 'ask') return;
    const trigger = example && Array.from(document.querySelectorAll('.qa-example')).find(button => button.dataset.question === example);
    (trigger || $('#askInput')).focus({ preventScroll: true });
  });
  UI.chat.push({ role: 'me', text: q }); render();
  const qaId = startQA(q);
  if (!AI.configured) {
    if (AI.requireModel) {
      const txt = '已开启「强制依赖模型」，但模型未配置。请到 我的 → AI 模型配置 填写 Base URL 与 API Key 并保存后再提问。（本条不启用离线回答）';
      UI.chat.push({ role: 'ai', text: txt });
      finishQA(qaId, txt, [], 'blocked');
      render(); return;
    }
    const txt = '（离线模式·本地已验真知识库）\n' + localAnswer(q);
    UI.chat.push({ role: 'ai', text: txt, srcs: [{ title: '本地知识库' }] });
    finishQA(qaId, txt, ['本地知识库'], 'offline');
    render(); return;
  }
  const reply = { id: qaId, role: 'ai', text: '正在等待模型回答…' };
  UI.chat.push(reply); render();
  const replyElement = () => document.querySelector('[data-reply="' + qaId + '"]');
  const complete = (text, sources, mode) => {
    if (!UI.chat.includes(reply)) return;
    reply.text = text; reply.srcs = sources;
    finishQA(qaId, text, sources.map(s => s.title || s), mode);
    const el = replyElement();
    if (el) {
      el.innerHTML = answerMarkup(text);
      if (sources.length) {
        const footer = document.createElement('div');
        footer.className = 'srcs';
        footer.textContent = '来源：' + sources.map(s => s.title || s).join(' · ');
        el.append(footer);
      }
    }
  };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 95000);
  const fallback = (why) => {
    if (AI.requireModel) complete(why + '。已开启强制依赖模型，请检查配置后重新提问。', [], 'blocked');
    else complete('（' + why + '，已切换离线知识库）\n' + localAnswer(q), [{ title: '本地知识库' }], 'offline');
  };
  try {
    const resp = await fetch('/api/ai/stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }), signal: ctrl.signal });
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('event-stream')) {
      clearTimeout(to);
      const j = await resp.json();
      if (j.blocked) {
        const txt = '已开启「强制依赖模型」，但模型配置不全。请到 我的 → AI 模型配置 填写 Base URL 与 API Key 后点「保存配置」，再重新提问。（本条不启用离线回答）';
        complete(txt, [], 'blocked'); return;
      }
      if (j.offline) { fallback('模型未配置'); return; }
      fallback('模型调用失败 ' + (j.error || resp.status)); return;
    }
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = '', acc = '', meta = null;
    for (;;) {
      const rd = await reader.read();
      if (rd.done) break;
      buf += dec.decode(rd.value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const ln of lines) {
        const s = ln.trim();
        if (!s.startsWith('data:')) continue;
        try {
          const o = JSON.parse(s.slice(5));
          if (o.d) { acc += o.d; reply.text = acc; const el = replyElement(); if (el) el.textContent = acc; }
          if (o.end) meta = o;
        } catch (e) { /* 忽略非 JSON 行 */ }
      }
    }
    clearTimeout(to);
    if (!meta) fallback('流中断（未收到结束事件）');
    else if (meta.error) fallback('模型调用失败 ' + meta.error);
    else {
      const finalTxt = (meta.prepend || '') + acc + (meta.append || '');
      complete(finalTxt, meta.sources || [], 'model');
    }
  } catch (e) {
    clearTimeout(to);
    fallback(e.name === 'AbortError' ? '响应超时' : '请求失败');
  }
}

/* ---------- 我的 ---------- */
function renderMe() {
  const stats = homeStats();
  const age = ageMD();
  const baby = UI.profileDraft || STATE.baby;
  const ageLabel = age ? '已满 ' + age.m + ' 个月 ' + age.d + ' 天' : '填写出生日期后，可查看对应月龄的菜单。';
  return '<div class="account-top"><section class="account-paper profile-card"><header class="profile-heading"><span class="profile-mark">' + ic('i-user') +
    '</span><div><h2>宝宝档案</h2><p>' + esc(ageLabel) + '</p></div></header>' +
    '<div class="profile-fields"><div class="field"><label for="bName">宝宝小名 <small>选填</small></label><input id="bName" maxlength="40" autocomplete="off" value="' + esc(baby.name) + '" placeholder="怎么称呼宝宝"></div>' +
    '<div class="field"><label for="bBirth">出生日期</label><input id="bBirth" type="date" max="' + todayStr() + '" value="' + esc(baby.birth) + '"></div></div>' +
    '<div class="profile-actions"><button class="btn" data-action="save-baby">保存档案</button><span>尝过 ' + stats.total + ' 种食材 · 日记 ' + (STATE.meals || []).length + ' 笔</span></div></section>' +
    renderObservations() + '</div><div class="account-settings">' + renderModelSettings() + renderDataSettings() + '</div>';
}

function renderObservations() {
  const trials = (STATE.trials || []).slice().reverse();
  const list = trials.map(t => {
    const f = foodById(t.foodId) || { n: t.foodId, e: '❔' };
    const label = t.status === 'active' ? '观察第 ' + trialDay(t) + ' 天' : t.status === 'passed' ? '已完成观察' : '疑似过敏';
    return '<button class="foodline trial-entry" data-action="trial-open" data-food="' + esc(t.foodId) + '">' + fchip(f.e) +
      '<span><span class="fn">' + esc(f.n) + '</span><small>' + esc(t.startDate) + ' 开始</small></span><span class="observation-state">' + label + '</span>' + arrow() + '</button>';
  }).join('');
  const flags = (STATE.blacklist || []).map(id => {
    const f = foodById(id) || { n: id, e: '❔' };
    return '<div class="foodline">' + fchip(f.e) + '<span class="fn">' + esc(f.n) + '</span><button class="account-link unflag" data-action="unblack" data-food="' + esc(id) + '">取消标记</button></div>';
  }).join('');
  return '<section class="account-paper observation-card"><header class="account-heading"><h2>食材观察</h2>' +
    '<button class="account-link" data-action="open-library">选食材 ' + arrow() + '</button></header>' +
    '<div class="observation-group"><h3>' + ic('i-sprout') + ' 尝试计划</h3>' + (list || '<p>暂无尝试计划，可在食材详情中开始观察。</p>') +
    '</div><div class="observation-group"><h3>' + ic('i-shield') + ' 过敏标记</h3>' + (flags || '<p>暂无已标记的食材。</p>') + '</div></section>';
}

function renderModelSettings() {
  const status = AI.configured ? '已配置 · ' + esc(AI.model) : '未配置';
  return '<section class="account-paper model-card" id="accountModel"><header class="account-heading"><h2>' + ic('i-chat') + ' AI 模型配置</h2><span>' + status + '</span></header>' +
    '<p class="account-help">可选。连接兼容 OpenAI 的服务后，模型可结合本地资料回答。</p>' +
    '<div class="model-fields"><div class="field model-address"><label for="aiBase">服务地址</label><input id="aiBase" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://api.openai.com/v1" value="' + esc(AI.baseUrl || '') + '"></div>' +
    '<div class="field"><label for="aiModel">模型名称</label><input id="aiModel" autocomplete="off" spellcheck="false" placeholder="填写服务商提供的模型名" value="' + esc(AI.model || '') + '"></div>' +
    '<div class="field"><label for="aiVisionModel">视觉模型 <small>拍照记账用</small></label><input id="aiVisionModel" autocomplete="off" spellcheck="false" placeholder="如 gpt-4o、qwen-vl-plus、glm-4v" value="' + esc(AI.visionModel || '') + '"></div>' +
    '<div class="field"><label for="aiKey">API 密钥</label><input id="aiKey" type="password" autocomplete="new-password" aria-describedby="apiKeyHint" placeholder="' + (AI.apiKeyMasked ? '留空保留原密钥' : '输入 API Key') + '" value="' + esc(AI.apiKeyMasked || '') + '"></div></div>' +
    '<p id="apiKeyHint" class="account-help">密钥保存在本应用服务器上。测试连接会先保存当前设置。</p>' +
    '<label class="ck model-option"><input type="checkbox" id="aiRequire"' + (AI.requireModel ? ' checked' : '') + '><span>仅使用模型回答 <small>开启后，模型不可用时停止作答。</small></span></label>' +
    '<div class="account-actions"><button class="btn ghost mini" data-action="save-ai">保存配置</button><button class="btn ghost mini" data-action="test-ai">测试连接</button><button class="account-link subtle-action" data-action="clear-ai-key">清除密钥</button></div></section>';
}

function renderDataSettings() {
  const built = window.__BUILD__ ? ' · 构建于 ' + new Date(window.__BUILD__).toLocaleDateString('zh-CN') : '';
  return '<section class="account-paper data-card"><header class="account-heading"><h2>' + ic('i-download') + ' 数据管理</h2></header>' +
    '<div class="export-list"><button data-action="export"><span><strong>导出全部记录</strong><small>JSON · 档案、日记与问答</small></span>' + ic('i-download') + '</button>' +
    '<button data-action="export-csv"><span><strong>导出辅食日记</strong><small>CSV · 可用表格软件打开</small></span>' + ic('i-download') + '</button></div>' +
    '<div class="data-clean"><span>' + APP_VERSION + esc(built) + '</span><button class="account-link subtle-action" data-action="reset">清空数据</button></div>' +
    '<p class="account-disclaimer">' + esc(KB.disclaimer) + '</p></section>';
}

/* ---------- 弹窗 ---------- */
function foodPageTurner(id) {
  if (UI.tab !== 'kb') return '';
  const ids = [...new Set([...document.querySelectorAll('#view .mapcell[data-food]')].map(el => el.dataset.food))];
  const at = ids.indexOf(id);
  if (at < 0 || ids.length < 2) return '';
  const button = (next, label, arrow) => '<button type="button" aria-label="' + label + '" data-action="turn-food" ' +
    (ids[next] ? 'data-food="' + esc(ids[next]) + '"' : 'disabled') + '>' + arrow + '</button>';
  return '<nav class="ingredient-turner" aria-label="浏览当前结果">' + button(at - 1, '上一种食材', '←') +
    '<span>' + (at + 1) + ' / ' + ids.length + '</span>' + button(at + 1, '下一种食材', '→') + '</nav>';
}

function ingredientFooter(f) {
  const meal = MEALS.find(m => m.k === UI.form.meal);
  const selected = UI.form.foods.includes(f.id);
  return '<footer class="ingredient-footer"><div><small>当前日记</small><span>' +
    (UI.diaryDate === todayStr() ? '今天' : esc(UI.diaryDate)) + ' · ' + esc(meal?.t || '辅食记录') +
    '</span></div><button class="btn" data-action="log-ingredient" data-food="' + esc(f.id) + '">' +
    ic('i-note') + (selected ? '查看这餐记录' : '带入这餐日记') + arrow() + '</button></footer>';
}

function foodDetail(id) {
  const f = foodById(id); if (!f) return;
  if (f.custom) { customOpenModal(id); return; }
  const eaten = eatenMap()[id];
  const recs = (STATE.meals || []).filter(me => (me.foods || []).includes(id)).sort((a, b) =>
    String(b.date).localeCompare(String(a.date)) || String(b.ts || '').localeCompare(String(a.ts || ''))).slice(0, 6);
  const black = (STATE.blacklist || []).includes(id);
  const blocked = allergySet().has(id);
  const age = ageMD();
  const canStart = age && age.m >= 6 && age.m <= 24 && eligible(f);
  const active = (STATE.trials || []).find(t => t.foodId === id && t.status === 'active');
  const methods = KB.menu?.methods || {};
  // The knowledge base combines several animal foods in one recipe note.
  // Only show a clause here when it actually names this kind of ingredient.
  const proteinTerm = { meat: '肉', meat_organ: '肝', fish: '鱼', egg: '蛋', crustacean: '虾' }[f.cat];
  const specificMethod = proteinTerm && (methods.protein || '').split('；').filter(line => line.includes(proteinTerm)).join('；');
  const method = f.ck ? '' : methods[f.cat] || specificMethod;
  const shapeTip = f.ck && (f.ck.prep || KB.shapes.find(s => s.id === f.ck.shape)?.prep);
  const dateLine = eaten ? '吃过 ' + eaten.count + ' 次 · 最近 ' + esc(eaten.last) : '日记中还没有这道食材';
  const riskLevel = f.al === 'high' ? '高敏' : f.al === 'med' ? '中敏' : '低敏';
  const kind = ATLAS_TYPES[f.cat] || f.cn7 || '食材';
  const note = f.nt && f.nt !== f.ck?.prep ? f.nt : '';
  const turner = foodPageTurner(id);
  let h = '<article class="ingredient-sheet"><div class="ingredient-scroll"><header class="ingredient-cover">' +
    '<div class="ingredient-portrait">' + foodArt(f, 'ingredient-image', { eager: true, alt: f.n + '的食材插画' }) +
    '</div><div class="ingredient-title"><span class="ingredient-kind">' + ic('i-book') + esc(kind) + '</span><h2>' + esc(f.n) + '</h2>' +
    '<div class="ingredient-age">' + esc(f.mo) + ' 月龄起</div><p>' + dateLine + '</p>' + turner + '</div></header>';
  h += '<div class="ingredient-body">';
  if (blocked) h += '<p class="ingredient-alert">' + ic('i-shield') + '<span>已暂停推荐 · 此食材有过敏标记、疑似反应或相关交叉反应记录。</span></p>';
  if (f.ck) h += '<p class="ingredient-alert">' + ic('i-shield') + '<span><b>注意窒息风险</b> ' + esc(shapeTip || '此食材有形态风险标记。') + '</span></p>';
  if (method || note) h += '<section class="prep-section"><h3>' + ic('i-bowl') + '准备与处理</h3>' +
    (note ? '<p>' + esc(note) + '</p>' : '') + (method ? '<p><span class="method-label">同类做法</span>' + esc(method) + '</p>' : '') + '</section>';
  h += '<dl class="ingredient-facts"><div><dt>过敏风险</dt><dd class="' + (f.al === 'high' ? 'risk-ink' : '') + '">' + riskLevel + '</dd></div>' +
    '<div><dt>铁含量</dt><dd>' + (f.fe != null ? esc(f.fe) + ' <small>mg / 100g</small>' : '待复核') + '</dd></div>' +
    (f.se?.length ? '<div><dt>成都应季</dt><dd>' + f.se.map(esc).join('、') + ' 月</dd></div>' : '') + '</dl>';
  h += '<section class="ingredient-observe"><h3>' + ic('i-sprout') + '尝试与观察</h3><div class="ingredient-controls">' +
    (active && canStart ? '<button class="btn ghost" data-action="trial-open" data-food="' + esc(id) + '">查看尝试计划</button>' :
      '<button class="btn ghost" data-action="trial-start" data-food="' + esc(id) + '"' + (canStart ? '' : ' disabled') + '>开始3天尝试</button>') +
    '<button class="ingredient-link" data-action="' + (black ? 'unblack' : 'black') + '" data-food="' + esc(id) + '">' +
    (black ? '取消过敏标记' : '标记过敏') + '</button></div>' +
    (f.al === 'high' ? '<p class="ingredient-note">重度湿疹或已确诊过敏，请先经医生评估。</p>' : '') +
    (!canStart && !blocked ? '<p class="ingredient-note">' + (age ? '当前月龄不适用此尝试计划。' : '填写宝宝生日后，可查看是否适用尝试计划。') + '</p>' : '') + '</section>';
  if (recs.length) h += '<details class="ingredient-fold"><summary>最近记录 <small>' + recs.length + ' 笔</small></summary><ul class="clean">' +
    recs.map(me => '<li>' + esc(me.date) + ' · ' + esc(recordedReaction(me).t) + (me.note ? ' · ' + esc(me.note) : '') + '</li>').join('') + '</ul></details>';
  const sources = f.srcs || [];
  if (sources.length) h += '<details class="ingredient-fold"><summary>资料来源 <small>' + sources.length + ' 条</small></summary><ul class="clean">' +
    sources.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul></details>';
  h += '<div class="ingredient-backfill"><div><label for="backfillDate">补记日期</label><input id="backfillDate" type="date" required max="' + todayStr() +
    '" value="' + todayStr() + '"></div><button class="ingredient-link" data-action="manual-eat" data-food="' + esc(id) + '">补记为吃过</button></div>';
  h += '</div></div>' + ingredientFooter(f) + '</article>';
  openModal(h);
}

function trialModal(id) {
  const f = foodById(id); if (!f) return;
  const t = (STATE.trials || []).find(x => x.foodId === id);
  let h = '<header class="small-study-header">' + foodArt(f, 'small-study-image', { eager: true }) +
    '<div><span class="ingredient-kind">' + ic('i-sprout') + '食材观察</span><h2>' + esc(f.n) + ' · 3天尝试</h2></div></header>';
  if (!t) h += '<div class="sub">还没有进行中的计划。</div>';
  else if (t.status !== 'active') h += '<p>开始于 ' + esc(t.startDate) + ' · ' +
    (t.status === 'passed' ? '已完成观察记录' : '已记录疑似反应，计划已暂停') + '</p>';
  else {
    const day = trialDay(t);
    const plan = [['第1天', '上午给 1/4 勺（或1小口），观察2小时'], ['第2天', '加到 1/2 勺，继续观察'], ['第3天', '加到 1 勺，观察']];
    h += '<div class="okbox">开始于 ' + esc(t.startDate) + ' · 今天是第 <b>' + day + '</b> 天</div><ul class="clean">' + plan.map((p, i) => '<li' + (i + 1 === day ? ' style="font-weight:800;color:var(--honey-d)"' : '') + '><b>' + p[0] + '</b>：' + p[1] + '</li>').join('') + '</ul><div class="warnbox">观察期内不要同时加第二种新食材。出现皮疹/呕吐/腹泻立即停并记录。</div><div class="btnrow" style="justify-content:center"><button class="btn" data-action="trial-log" data-food="' + esc(id) + '">' + ic('i-note') + ' 去记录今天反应</button></div>';
  }
  openModal(h);
}

/* ---------- 自定义食物（仅记录，未验真，不进推荐/AI） ---------- */
const CN7_EMOJI = { '谷薯类': '🍚', '动物性食物(鱼禽肉及内脏)': '🍖', '蛋类': '🥚', '含维生素A丰富的深色蔬果': '🥬', '其他浅色蔬果': '🥒', '豆类和坚果类': '🫘', '奶类及奶制品': '🥛', '油脂/调味品(不计入七类)': '🫗' };
function customFormModal(prefill) {
  const opts = MAP_GROUPS.map(g => '<option value="' + esc(g[0]) + '">' + esc(g[0]) + '</option>').join('');
  openModal('<header class="small-study-header">' + foodArt(null, 'small-study-image', { eager: true }) +
    '<div><span class="ingredient-kind">' + ic('i-note') + '个人手记</span><h2>添加自定义食物</h2></div></header>' +
    '<div class="sub">仅用于记录与地图标记；不进入推荐、不进入 AI 知识库、不给出任何营养/月龄/过敏结论（未验真）。</div>' +
    '<div class="field"><label for="cfName">名称</label><input id="cfName" placeholder="如藜麦、鸽子肉" maxlength="20" value="' + esc(prefill || '') + '"></div>' +
    '<div class="field"><label for="cfCat">归属（油脂/调味不计入七类）</label><select id="cfCat">' + opts + '</select></div>' +
    '<div class="field"><label for="cfEmoji">表情符号（可选）</label><input id="cfEmoji" placeholder="如 🐦" maxlength="4"></div>' +
    '<div class="btnrow" style="justify-content:center"><button class="btn" data-action="save-custom">保存</button></div>');
}
function customOpenModal(id) {
  const f = (STATE.customFoods || []).find(x => x.id === id); if (!f) return;
  const e = eatenMap()[id];
  openModal('<article class="ingredient-sheet"><div class="ingredient-scroll"><header class="ingredient-cover">' +
    '<div class="ingredient-portrait">' + foodArt(f, 'ingredient-image', { eager: true, alt: '个人食材手记封面' }) + '</div>' +
    '<div class="ingredient-title"><span class="ingredient-kind">' + ic('i-note') + '自定义食材</span><h2>' + esc(f.n) +
    '</h2><div class="ingredient-age">' + esc(f.cn7) + '</div><p>' + (e ? '吃过 ' + e.count + ' 次' : '日记中还没有这道食材') + '</p>' + foodPageTurner(id) + '</div></header>' +
    '<div class="ingredient-body"><h3>个人食材记录</h3><p>可在日记中记录份量和反应。此条目未验真，暂无专属插画、月龄或过敏资料。</p>' +
    '<button class="ingredient-link" data-action="del-custom" data-food="' + esc(id) + '">删除该自定义食物</button></div></div>' +
    ingredientFooter(f) + '</article>');
}

/* ---------- 拍照记账 ---------- */
const VISION_REACTIONS = REACTIONS.concat([{ k: 'unrecorded', e: 'i-note', t: '未记录' }]);
function visionState() {
  if (!UI.vision) UI.vision = { images: [], hint: '', busy: false, error: '', result: null, rows: [] };
  return UI.vision;
}
function visionRedraw() { const body = $('#modalBody'); if (body) body.innerHTML = renderVisionModal(); }

function downscaleImage(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type || '')) { reject(new Error('不是图片')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const max = 1400;
        const scale = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', 0.82));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
    img.src = url;
  });
}

function visionNormalize(result) {
  const ids = new Set(KB.foods.map(f => f.id));
  const today = todayStr();
  return (Array.isArray(result && result.entries) ? result.entries : []).slice(0, 20).map(e => {
    const rawDate = String(e.date || '').trim();
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && rawDate <= today;
    const date = validDate ? rawDate : today;
    const reaction = VISION_REACTIONS.some(r => r.k === e.reaction) ? e.reaction : 'unrecorded';
    const seenFood = new Set();
    const foods = (Array.isArray(e.foods) ? e.foods : []).slice(0, 12).map(f => {
      const raw = String((f && f.raw) || '').slice(0, 40);
      const id = f && ids.has(f.id) ? f.id : '';
      return { raw, id, confidence: Number(f && f.confidence) || 0 };
    }).filter(f => {
      if (!f.raw && !f.id) return false;
      const key = f.id || ('raw:' + f.raw.replace(/\s+/g, ''));
      if (seenFood.has(key)) return false;
      seenFood.add(key);
      return true;
    });
    // 只喝奶的记录不占午餐/晚餐
    const onlyMilk = foods.length > 0 && foods.every(f => f.id === 'milk' || (!f.id && /奶/.test(f.raw)));
    let meal = MEALS.some(m => m.k === e.meal) ? e.meal : 'manual';
    let milkMoved = false;
    if (onlyMilk && (meal === 'lunch' || meal === 'dinner')) { meal = 'snack'; milkMoved = true; }
    // 日期兜底：模型没给或给了无效/未来日期时，一律落在上传当天，绝不丢记录
    const reasons = (Array.isArray(e.review_reasons) ? e.review_reasons : []).slice(0, 4).map(String);
    if (!validDate) {
      reasons.unshift('没有识别到有效日期，已按今天（' + today + '）记录，可改日期');
    } else if (e.date_source === 'missing') {
      reasons.push('照片未写日期，已按今天记录');
    } else if (e.date_source === 'inferred') {
      reasons.push('日期由部分信息推算，请核对');
    }
    if (milkMoved) reasons.push('只喝奶，餐次已记为加餐，不占午餐/晚餐');
    return {
      date, meal, reaction,
      amount: String(e.amount || '').slice(0, 40),
      note: String(e.note || '').slice(0, 200),
      foods,
      needs_review: !!e.needs_review || !validDate || e.date_source === 'missing' || e.date_source === 'inferred' || milkMoved,
      review_reasons: reasons.slice(0, 4)
    };
  }).sort((a, b) => a.date.localeCompare(b.date) ||
    MEALS.findIndex(m => m.k === a.meal) - MEALS.findIndex(m => m.k === b.meal));
}

function visionRowHtml(row, i) {
  const head = '<div class="vrow-head"><b>第 ' + (i + 1) + ' 条</b>' +
    (row.needs_review ? ' <span class="sticker s-sky">需确认</span>' : '') +
    (row.review_reasons.length ? ' <small class="sub">' + esc(row.review_reasons.join('；')) + '</small>' : '') + '</div>';
  const foods = row.foods.map((f, j) => {
    if (f.id) {
      const low = f.confidence && f.confidence < 0.6 ? ' <span class="sticker s-med">?</span>' : '';
      return '<label class="ck"><input type="checkbox" id="vFood' + i + '_' + j + '" checked><span>' + esc((foodById(f.id) || {}).n || f.id) + low + '</span></label>';
    }
    return '<div class="vunknown"><span class="sticker s-med">「' + esc(f.raw || '未识别') + '」没对上</span><select id="vFood' + i + '_' + j + '"><option value="">不记录</option>' +
      KB.foods.map(x => '<option value="' + esc(x.id) + '">' + esc(x.n) + '</option>').join('') + '</select></div>';
  }).join('');
  return '<article class="vrow">' + head +
    '<div class="vrow-grid">' +
      '<div class="field"><label for="vDate' + i + '">日期</label><input type="date" id="vDate' + i + '" max="' + todayStr() + '" value="' + esc(row.date) + '"></div>' +
      '<div class="field"><label for="vMeal' + i + '">餐次</label><select id="vMeal' + i + '">' +
        MEALS.map(m => '<option value="' + m.k + '"' + (m.k === row.meal ? ' selected' : '') + '>' + m.t + '</option>').join('') + '</select></div>' +
    '</div>' +
    '<div class="vrow-grid">' +
      '<div class="field"><label for="vAmt' + i + '">份量 <small>选填</small></label><input id="vAmt' + i + '" value="' + esc(row.amount) + '" placeholder="如半碗"></div>' +
      '<div class="field"><label for="vRea' + i + '">反应</label><select id="vRea' + i + '">' +
        VISION_REACTIONS.map(r => '<option value="' + r.k + '"' + (r.k === row.reaction ? ' selected' : '') + '>' + r.t + '</option>').join('') + '</select></div>' +
    '</div>' +
    '<div class="field vrow-foods"><label>食材</label><div class="vfoods">' + (foods || '<span class="sub">没有识别到食材</span>') + '</div></div>' +
    '<div class="field"><label for="vNote' + i + '">备注 <small>选填</small></label><input id="vNote' + i + '" value="' + esc(row.note) + '"></div>' +
    '</article>';
}

function renderVisionModal() {
  const v = visionState();
  let h = '<h2>' + ic('i-camera') + ' 拍照记账</h2>';
  if (v.busy) {
    return h + '<p class="sub">正在识别，通常需要 5–20 秒，请不要关闭。</p><div class="vision-wait" role="status" aria-label="识别中"></div>';
  }
  if (v.error) h += '<p class="warnbox" role="alert">' + esc(v.error) + '</p>';
  if (!v.result) {
    const noModel = !AI.visionModel;
    h += '<p class="sub">拍下写好的日期和菜谱，识别后先给你核对，确认了才写进日记。</p>' +
      (noModel ? '<p class="warnbox">还没有配置视觉模型。到「我的档案 → AI 模型配置」填一个能看图的模型（如 gpt-4o、qwen-vl-plus、glm-4v）。</p>' : '') +
      (v.images.length ? '<div class="vision-thumbs">' + v.images.map((src, i) => '<img src="' + src + '" alt="第 ' + (i + 1) + ' 张待识别照片">').join('') + '</div>' : '') +
      (v.images.length < 4
        ? '<label class="vision-pick"><input type="file" accept="image/*" multiple data-vision-files><span>' + ic('i-camera') + ' 选择或拍摄照片</span><small>最多 4 张，自动压缩后上传</small></label>'
        : '<p class="sub">已达 4 张上限。</p>') +
      (v.images.length ? '<div class="btnrow"><button class="btn" data-action="vision-run">开始识别</button><button class="btn ghost" data-action="vision-clear-imgs">重选</button></div>' : '') +
      '<div class="btnrow"><button class="btn ghost" data-action="vision-close">取消</button></div>';
    return h;
  }
  const q = (v.result.questions || []).filter(Boolean);
  const unread = (v.result.unreadable || []).filter(Boolean);
  h += '<p class="sub">识别到 <b>' + v.rows.length + '</b> 条，核对无误后再写入。低置信度已标「?」。</p>';
  if (q.length) h += '<p class="warnbox">' + q.map(esc).join('<br>') + '</p>';
  if (unread.length) h += '<p class="sub">看不清 ' + unread.length + ' 处：' + unread.slice(0, 2).map(esc).join('；') + (unread.length > 2 ? ' 等' : '') + '</p>';
  h += '<div class="vlist">' + v.rows.map(visionRowHtml).join('') + '</div>' +
    '<div class="btnrow"><button class="btn" data-action="vision-confirm">确认写入 ' + v.rows.length + ' 条</button><button class="btn ghost" data-action="vision-back">重新识别</button></div>';
  return h;
}

async function visionFiles(fileList) {
  const v = visionState();
  const room = 4 - v.images.length;
  const files = Array.from(fileList || []).filter(f => /^image\//.test(f.type || '')).slice(0, Math.max(0, room));
  if (!files.length) { v.error = '没有可用的图片（需 JPG/PNG/WebP）'; visionRedraw(); return; }
  v.error = '';
  for (const f of files) {
    try { v.images.push(await downscaleImage(f)); }
    catch (e) { v.error = '有图片读取失败，已跳过'; }
  }
  visionRedraw();
}

async function visionRun() {
  const v = visionState();
  if (!v.images.length) { toast('先选一张照片'); return; }
  if (!AI.visionModel) { v.error = '还没有配置视觉模型'; visionRedraw(); return; }
  v.hint = (($('#vHint') || {}).value || '').slice(0, 200);
  v.busy = true; v.error = ''; visionRedraw();
  try {
    const r = await api('/api/ai/vision', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ images: v.images, hint: v.hint }) });
    v.busy = false;
    if (!r.ok) { v.error = r.error || '识别失败'; }
    else {
      v.result = r.result;
      v.rows = visionNormalize(r.result);
      if (!v.rows.length) v.error = '没有识别到可用的记录，换一张更清楚的照片试试。';
    }
  } catch (e) {
    v.busy = false;
    v.error = e.name === 'AbortError' ? '识别超时，请重试' : ('请求失败：' + e.message);
  }
  visionRedraw();
}

function visionConfirm() {
  const v = visionState();
  if (!v.rows.length) return;
  const made = [], problems = [];
  v.rows.forEach((row, i) => {
    const date = (($('#vDate' + i) || {}).value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { problems.push('第 ' + (i + 1) + ' 条缺日期'); return; }
    if (date > todayStr()) { problems.push('第 ' + (i + 1) + ' 条日期晚于今天'); return; }
    const foods = [];
    row.foods.forEach((f, j) => {
      const el = $('#vFood' + i + '_' + j);
      if (!el) return;
      if (f.id) { if (el.checked) foods.push(f.id); }
      else if (el.value) foods.push(el.value);
    });
    const uniq = [...new Set(foods)];
    if (!uniq.length) { problems.push('第 ' + (i + 1) + ' 条没有食材'); return; }
    made.push({
      date,
      meal: (($('#vMeal' + i) || {}).value) || row.meal,
      reaction: (($('#vRea' + i) || {}).value) || row.reaction,
      amount: (($('#vAmt' + i) || {}).value || '').slice(0, 40),
      note: (($('#vNote' + i) || {}).value || '').slice(0, 200),
      foods: uniq
    });
  });
  if (!made.length) { toast(problems[0] || '没有可写入的记录'); return; }
  let stamp = Date.now();
  made.forEach(m => {
    STATE.meals = (STATE.meals || []).concat([{ id: stamp++, date: m.date, meal: m.meal, foods: m.foods, amount: m.amount, reaction: m.reaction, note: m.note, ts: new Date().toISOString() }]);
    if (ALLERGIC.has(m.reaction)) m.foods.forEach(fid => { const tr = (STATE.trials || []).find(x => x.foodId === fid && x.status === 'active'); if (tr) tr.status = 'suspect'; });
  });
  normalizeTrials(); saveState();
  UI.vision = null;
  closeModal(); render();
  toast('已写入 ' + made.length + ' 条记录' + (problems.length ? '，' + problems.length + ' 条未写入' : ''));
}

function openVision() {
  UI.vision = { images: [], hint: '', busy: false, error: '', result: null, rows: [] };
  openModal(renderVisionModal());
}

/* ---------- 事件 ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-action],[data-tab],[data-meal],[data-r],[data-foodpick],[data-kbsub],[data-kbmonth],[data-mapfilter]');
  if (!t) return;
  if (t.dataset.action === 'reload') { location.reload(); return; }
  if (!UI.ready) return;
  if (t.dataset.tab) { UI.profileReturn = ''; navigate(t.dataset.tab); return; }
  if (t.dataset.meal || t.dataset.r) {
    const mealChoice = !!t.dataset.meal;
    if (mealChoice) {
      UI.form.meal = t.dataset.meal;
      $('#plateTitle').textContent = (MEALS.find(m => m.k === UI.form.meal) || MEALS[1]).t + '餐盘';
      refreshDiaryPlate();
    }
    else UI.form.reaction = t.dataset.r;
    t.parentElement.querySelectorAll('button').forEach(button => {
      const selected = button === t;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle(mealChoice ? 'picked' : 'on', selected);
      if (!mealChoice) button.classList.toggle('bad', selected && ALLERGIC.has(button.dataset.r));
    });
    return;
  }
  if (t.dataset.foodpick || t.dataset.action === 'unpick-food') {
    const id = t.dataset.foodpick || t.dataset.food;
    delete UI.form.suggestion;
    if (UI.form.grams) delete UI.form.grams[id];
    UI.form.foods = UI.form.foods.includes(id) ? UI.form.foods.filter(x => x !== id) : UI.form.foods.concat(id);
    refreshDiaryPlate();
    if (t.dataset.action === 'unpick-food') {
      $('#selectedFoods button').focus({ preventScroll: true });
      return;
    }
    const choice = Array.from($('#foodChips').querySelectorAll('[data-foodpick]:not([hidden])')).find(b => b.dataset.foodpick === id);
    (choice || $('#foodSearch')).focus({ preventScroll: true });
    return;
  }
  if (t.dataset.kbsub || t.dataset.kbmonth) {
    if (t.dataset.kbsub) UI.kbSub = t.dataset.kbsub;
    else UI.kbMonth = Number(t.dataset.kbmonth);
    render();
    const group = t.dataset.kbsub ? '#kbSubs' : '#kbMonths';
    $(group + ' [aria-pressed="true"]').focus({ preventScroll: true });
    return;
  }
  if (t.dataset.mapfilter || t.dataset.action === 'clear-map-search') {
    UI.mapFilter = t.dataset.mapfilter || 'all';
    if (!t.dataset.mapfilter) { UI.kbCategory = ''; $('#kbCategory').value = ''; UI.kbQuery = ''; $('#kbq').value = ''; $('#kbq').focus(); }
    document.querySelectorAll('[data-mapfilter]').forEach(button => {
      const selected = button.dataset.mapfilter === UI.mapFilter;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('picked', selected);
    });
    $('#kbResults').innerHTML = renderKBResults();
    return;
  }
  const a = t.dataset.action;
  if (a === 'atlas-current-season') {
    UI.kbSub = 'season'; UI.kbMonth = new Date().getMonth() + 1;
    render(); $('#kbMonths [aria-pressed="true"]').focus({ preventScroll: true });
    return;
  }
  if (a === 'atlas-risk-jump') {
    const heading = document.getElementById(t.dataset.section);
    if (heading) { heading.focus({ preventScroll: true }); heading.scrollIntoView({ block: 'start' }); }
    return;
  }
  if (a === 'pick-for-plate') { $('#foodSearch').focus(); return; }
  if (a === 'show-nutrition') {
    const panel = $('.meal-insight-panel');
    panel.focus({ preventScroll: true }); panel.scrollIntoView({ block: 'start' }); return;
  }
  if (a === 'recommend-meal' || a === 'undo-recommendation') {
    if (a === 'undo-recommendation') {
      undoDiaryRecommendation();
    } else {
      const result = nextDiaryRecommendation();
      if (result.status !== 'ok') { toast(result.reason); return; }
      const same = result.foods.length === UI.form.foods.length && result.foods.every(id => UI.form.foods.includes(id));
      if (UI.form.suggestion && same) { toast('当前条件下仍推荐这一组食材'); return; }
      const original = UI.form.suggestion?.original || { foods: UI.form.foods.slice(), grams: { ...UI.form.grams } };
      UI.form.suggestion = { original, reason: result.reason, date: UI.diaryDate, meal: UI.form.meal,
        seed: UI.form.recommendationStep || 0, previous: UI.form.foods.slice() };
      UI.form.foods = result.foods;
      UI.form.grams = Object.fromEntries(Object.entries(UI.form.grams || {}).filter(([id]) => result.foods.includes(id)));
      UI.form.recommendationStep = (UI.form.recommendationStep || 0) + 1;
    }
    refreshDiaryPlate();
    $('#mealRecommend [data-action="recommend-meal"]')?.focus({ preventScroll: true });
    return;
  }
  if (a === 'choose-meal-date') { $('.datestrip .on')?.focus(); return; }
  if (a === 'toggle-food-options') { UI.expandedFoods = !UI.expandedFoods; renderFoodChips(); return; }
  if (a === 'show-day-entries') { $('#dayEntries').focus(); $('#dayEntries').scrollIntoView({ block: 'start' }); return; }
  if (a === 'reshuffle') { UI.seed++; render(); return; }
  if (a === 'open-vision') { openVision(); return; }
  if (a === 'vision-run') { visionRun(); return; }
  if (a === 'vision-confirm') { visionConfirm(); return; }
  if (a === 'vision-close') { UI.vision = null; closeModal(); return; }
  if (a === 'vision-back') { const v = visionState(); v.result = null; v.rows = []; v.error = ''; visionRedraw(); return; }
  if (a === 'vision-clear-imgs') { visionState().images = []; visionRedraw(); return; }
  if (a === 'plan-reroll-all') {
    STATE.planAdjust = STATE.planAdjust || { seeds: {}, skip: {}, week: 0 };
    STATE.planAdjust.week = (STATE.planAdjust.week || 0) + 1;
    saveState(); render(); toast('未来 3 天已整段换一批'); return;
  }
  if (a === 'plan-reroll') {
    STATE.planAdjust = STATE.planAdjust || { seeds: {}, skip: {}, week: 0 };
    STATE.planAdjust.seeds = STATE.planAdjust.seeds || {};
    const dk = t.dataset.date;
    STATE.planAdjust.seeds[dk] = (STATE.planAdjust.seeds[dk] || 0) + 1;
    saveState(); render(); toast('已重排 ' + dk.slice(5).replace('-', '/')); return;
  }
  if (a === 'plan-skip') {
    STATE.planAdjust = STATE.planAdjust || { seeds: {}, skip: {}, week: 0 };
    STATE.planAdjust.skip = STATE.planAdjust.skip || {};
    const dk = t.dataset.date, fid = t.dataset.food;
    const arr = STATE.planAdjust.skip[dk] || [];
    const was = arr.includes(fid);
    STATE.planAdjust.skip[dk] = was ? arr.filter(x => x !== fid) : arr.concat([fid]);
    saveState(); render();
    toast((was ? '已恢复「' : '当天已避开「') + ((foodById(fid) || {}).n || fid) + '」'); return;
  }
  if (a === 'plan-swap') {
    // 联动更换：找到该食材的引入日，从引入日起整段排除并重排，后续观察日自动跟随新引入
    const food = t.dataset.food;
    const plan = planNext3();
    let from = t.dataset.date;
    for (const d of plan) { if (d.intro.includes(food)) { from = d.date; break; } }
    STATE.planAdjust = STATE.planAdjust || { seeds: {}, skip: {}, week: 0 };
    STATE.planAdjust.skip = STATE.planAdjust.skip || {}; STATE.planAdjust.seeds = STATE.planAdjust.seeds || {};
    plan.forEach(d => {
      if (d.date >= from) {
        const arr = STATE.planAdjust.skip[d.date] || [];
        if (!arr.includes(food)) STATE.planAdjust.skip[d.date] = arr.concat([food]);
      }
    });
    STATE.planAdjust.seeds[from] = (STATE.planAdjust.seeds[from] || 0) + 1;
    saveState(); render();
    toast('已换掉「' + ((foodById(food) || {}).n || food) + '」：从 ' + from.slice(5).replace('-', '/') + ' 起联动重排'); return;
  }
  if (a === 'goto-me' || a === 'open-profile' || a === 'diary-profile') {
    UI.profileReturn = a === 'diary-profile' ? 'diary' : a === 'goto-me' ? 'home' : '';
    navigate('me');
    if (UI.profileReturn) $('#bBirth').focus();
    return;
  }
  if (a === 'goto-diary' || a === 'today-log') {
    UI.diaryDate = todayStr(); UI.winOff = 0;
    navigate('diary');
    if (a === 'goto-diary') {
      $('.diary-form')?.scrollIntoView({ block: 'start' });
      $('.diary-form [data-meal]')?.focus({ preventScroll: true });
    }
    return;
  }
  if (a === 'journal-day') {
    UI.diaryDate = t.dataset.date; UI.winOff = 0;
    navigate('diary');
    const entries = $('#dayEntries');
    if (entries) { entries.focus({ preventScroll: true }); entries.scrollIntoView({ block: 'start' }); }
    return;
  }
  if (a === 'reference-open') {
    UI.kbSub = t.dataset.reference;
    if (UI.kbSub === 'season') UI.kbMonth = new Date().getMonth() + 1;
    navigate('kb'); return;
  }
  if (a === 'open-library') {
    UI.kbSub = 'map'; UI.mapFilter = 'all'; UI.kbQuery = ''; UI.kbCategory = '';
    navigate('kb'); return;
  }
  if (a === 'see-menu') { $('#todayMenu').focus(); $('#todayMenu').scrollIntoView(); return; }
  if (a === 'pickdate' || a === 'diary-today' || a === 'win-prev' || a === 'win-next') {
    if (a === 'pickdate') UI.diaryDate = t.dataset.date;
    else if (a === 'diary-today') { UI.diaryDate = todayStr(); UI.winOff = 0; }
    else {
      const step = a === 'win-prev' ? 1 : -1;
      UI.winOff = Math.max(0, (UI.winOff || 0) + step);
      const date = new Date(UI.diaryDate + 'T00:00:00');
      date.setDate(date.getDate() - 14 * step);
      UI.diaryDate = date > new Date() ? todayStr() : localYMD(date);
    }
    render();
    $('.datestrip .on').focus({ preventScroll: true });
    return;
  }
  if (a === 'del-meal') {
    if (!confirm('删除这条记录？')) return;
    const record = (STATE.meals || []).find(me => String(me.id) === t.dataset.id);
    if (!record) return;
    const id = record.id;
    STATE.meals = STATE.meals.filter(me => me.id !== id);
    normalizeTrials(); removeOnServer({ meals: [id] }); saveState(); render(); toast('已删除'); return;
  }
  if (a === 'food-open') { foodDetail(t.dataset.food); return; }
  if (a === 'turn-food') {
    const next = foodById(t.dataset.food); if (!next) return;
    const trigger = document.querySelector('#view .mapcell[data-food="' + CSS.escape(next.id) + '"]');
    if (trigger) dialogTrigger = trigger;
    if (next.custom) customOpenModal(next.id); else foodDetail(next.id);
    const nextButton = [...document.querySelectorAll('.ingredient-turner button:not(:disabled)')].find(b => b.getAttribute('aria-label') === t.getAttribute('aria-label'));
    (nextButton || $('#modalX')).focus({ preventScroll: true });
    return;
  }
  if (a === 'log-ingredient') {
    const food = foodById(t.dataset.food); if (!food) return;
    if (!UI.form.foods.includes(food.id)) { UI.form.foods.push(food.id); delete UI.form.suggestion; }
    UI.kbQuery2 = '';
    closeModal(); navigate('diary');
    const selectedMeal = $('#mealChips [aria-pressed="true"]');
    selectedMeal?.focus({ preventScroll: true });
    toast('已带入' + (MEALS.find(m => m.k === UI.form.meal)?.t || '日记') + '，填写后保存');
    return;
  }
  if (a === 'trial-open') { trialModal(t.dataset.food); return; }
  if (a === 'trial-start') { const id = t.dataset.food; STATE.trials = (STATE.trials || []).filter(x => !(x.foodId === id && x.status === 'active')); STATE.trials.push({ foodId: id, startDate: todayStr(), status: 'active' }); saveState(); toast('已开始 3 天尝试'); closeModal(); trialModal(id); render(); return; }
  if (a === 'trial-log') {
    UI.diaryDate = todayStr(); UI.winOff = 0; UI.kbQuery2 = '';
    UI.form = { meal: 'lunch', foods: [t.dataset.food], reaction: 'ok', amount: '', note: '' };
    closeModal(); navigate('diary'); return;
  }
  if (a === 'black') { STATE.blacklist = (STATE.blacklist || []).concat(t.dataset.food); saveState(); toast('已拉黑，推荐将不再出现'); closeModal(); render(); return; }
  if (a === 'unblack') { STATE.blacklist = (STATE.blacklist || []).filter(x => x !== t.dataset.food); removeOnServer({ blacklist: [t.dataset.food] }); saveState(); toast('已解除拉黑'); closeModal(); render(); return; }
  if (a === 'save-meal') {
    if (!recheckDiarySuggestion(allergySet())) { refreshDiaryPlate(); return; }
    if (!UI.form.foods.length) {
      const q = (UI.kbQuery2 || '').trim();
      if (q && !foodChipOptions().length) {
        customFormModal(q);
        toast('「' + q + '」不在食物图谱：弹窗里点保存即新建并自动勾选');
        return;
      }
      toast(q ? '先点选搜索出的食材，再保存记录' : '先选至少一种食材');
      $('#foodSearch').focus();
      return;
    }
    const reaction = UI.form.reaction;
    const invalid = $('#mealPortions input:invalid');
    if (invalid) {
      const details = invalid.closest('details');
      if (details) details.open = true;
      invalid.reportValidity(); return;
    }
    const grams = Object.fromEntries(UI.form.foods.map(id => [id, MealNutrition.validGrams(UI.form.grams?.[id])]).filter(([, value]) => value !== null));
    STATE.meals = (STATE.meals || []).concat([{ id: Date.now(), date: UI.diaryDate, meal: UI.form.meal, foods: UI.form.foods.slice(),
      ...(Object.keys(grams).length ? { grams } : {}), amount: UI.form.amount, reaction, note: UI.form.note, ts: new Date().toISOString() }]);
    if (ALLERGIC.has(UI.form.reaction)) UI.form.foods.forEach(fid => { const tr = (STATE.trials || []).find(x => x.foodId === fid && x.status === 'active'); if (tr) tr.status = 'suspect'; });
    normalizeTrials(); saveState();
    UI.form = { meal: UI.form.meal, foods: [], reaction: 'ok', amount: '', note: '' };
    UI.kbQuery2 = '';
    render();
    toast(reaction === 'severe' ? '严重反应：请立即拨打120，不要等待观察' : ALLERGIC.has(reaction) ? '已记录反应，本餐食材将暂停推荐' : '已保存');
    return;
  }
  if (a === 'save-baby') {
    const birth = $('#bBirth');
    if (!birth.reportValidity()) return;
    const submittedDraft = UI.profileDraft;
    STATE.baby = { name: $('#bName').value.trim(), birth: birth.value };
    const result = await saveState(true);
    if (!result) return;
    if (UI.profileDraft === submittedDraft) UI.profileDraft = null;
    if (UI.tab === 'me') {
      if (UI.profileReturn && birth.value) {
        const tab = UI.profileReturn; UI.profileReturn = ''; navigate(tab);
        if (tab === 'diary') $('#mealRecommend button')?.focus({ preventScroll: true });
      }
      else { render(); document.querySelector('[data-action="save-baby"]').focus({ preventScroll: true }); }
    }
    toast('宝宝档案已保存'); return;
  }
  if (a === 'export') { const blob = new Blob([JSON.stringify(STATE, null, 2)], { type: 'application/json' }); const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = 'babyfood-data.json'; a2.click(); URL.revokeObjectURL(a2.href); return; }
  if (a === 'reset') {
    if (!confirm('确定清空宝宝档案、全部日记和问答记录？此操作不可恢复。')) return;
    clearTimeout(saveTimer);
    await saveChain;
    try {
      const response = await api('/api/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      STATE = response.state; saveDirty = false;
      UI.chat = []; UI.askDraft = ''; UI.profileDraft = null; UI.kbQuery2 = ''; UI.diaryDate = todayStr(); UI.winOff = 0;
      UI.form = { meal: 'lunch', foods: [], reaction: 'ok', amount: '', note: '' };
      render(); toast('已清空');
    } catch (error) { toast('清空失败，请重试'); }
    return;
  }
  if (a === 'manual-eat') {
    const id = t.dataset.food;
    const date = $('#backfillDate');
    if (!date || !date.reportValidity()) return;
    const ds = date.value;
    if (ds > todayStr()) { toast('补记日期不能晚于今天'); return; }
    STATE.meals = (STATE.meals || []).concat([{ id: Date.now(), date: ds, meal: 'manual', foods: [id], amount: '', reaction: 'unrecorded', note: '手动补记', ts: new Date().toISOString() }]);
    normalizeTrials(); saveState(); toast('已补记为吃过'); closeModal(); render(); return;
  }
  if (a === 'clear-chat') {
    if (!confirm('清空全部问答记录？')) return;
    STATE.chat = []; UI.chat = []; removeOnServer({ chatAll: true }); saveState(); render(); toast('问答记录已清空'); return;
  }
  if (a === 'add-custom') { customFormModal(); return; }
  if (a === 'save-custom') {
    const n = (($('#cfName') || {}).value || '').trim();
    const cn7 = (($('#cfCat') || {}).value || '');
    const e = (($('#cfEmoji') || {}).value || '').trim();
    if (!n) { toast('请填写名称'); return; }
    if (KB.foods.concat(STATE.customFoods || []).some(x => x.n === n)) { toast('食材名称已存在，可直接搜索并选用'); $('#cfName').focus(); return; }
    STATE.customFoods = (STATE.customFoods || []).concat([{ id: 'cf' + Date.now(), n: n, cn7: cn7, e: e || CN7_EMOJI[cn7] || '🍽️', custom: true }]);
    if (UI.tab === 'diary') {
      UI.kbQuery2 = n;
      const nid = STATE.customFoods[STATE.customFoods.length - 1].id;
      if (!UI.form.foods.includes(nid)) { UI.form.foods.push(nid); delete UI.form.suggestion; }
    } else if (UI.tab === 'kb') {
      if (!n.includes(UI.kbQuery.trim())) UI.kbQuery = '';
      if (UI.kbCategory && UI.kbCategory !== cn7) UI.kbCategory = '';
      UI.mapFilter = 'all';
    }
    saveState(); closeModal(); render();
    if (UI.tab === 'kb') {
      const id = STATE.customFoods[STATE.customFoods.length - 1].id;
      document.querySelector('.mapcell[data-food="' + CSS.escape(id) + '"]')?.focus();
    }
    toast('已添加（仅记录用·未验真）'); return;
  }
  if (a === 'quick-custom') { customFormModal(t.dataset.name); return; }
  if (a === 'custom-open') { customOpenModal(t.dataset.food); return; }
  if (a === 'del-custom') {
    const id = t.dataset.food;
    const cnt = (eatenMap()[id] || {}).count || 0;
    if (cnt > 0) { toast('已有 ' + cnt + ' 次日记记录，为保证可追溯不允许删除'); return; }
    if (!confirm('删除该自定义食物？')) return;
    STATE.customFoods = (STATE.customFoods || []).filter(x => x.id !== id);
    removeOnServer({ customFoods: [id] }); saveState(); closeModal(); render(); toast('已删除'); return;
  }
  if (a === 'voice') { startVoice(); return; }
  if (a === 'clear-ai-key') {
    if (!confirm('清除服务器保存的 API Key？')) return;
    await api('/api/ai/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: '__CLEAR__' }) });
    const g = await api('/api/ai/config');
    AI = { configured: !!g.configured, model: g.model || '', visionModel: g.visionModel || '', baseUrl: g.baseUrl || '', apiKeyMasked: g.apiKeyMasked || '', requireModel: !!g.requireModel };
    toast('密钥已清除'); render(); return;
  }
  if (a === 'save-ai' || a === 'test-ai') {
    const baseEl = $('#aiBase'), keyEl = $('#aiKey');
    const baseVal = (baseEl && baseEl.value || '').trim();
    const keyVal = (keyEl && keyEl.value || '').trim();
    const hasSavedKey = !!AI.apiKeyMasked;
    if (baseVal && !baseEl.reportValidity()) return;
    if (!baseVal && (keyVal || hasSavedKey)) { toast('请先填写 Base URL（到 /v1 为止）'); if (baseEl) baseEl.focus(); return; }
    if (baseVal && !keyVal && !hasSavedKey) { toast('请填写 API Key'); if (keyEl) keyEl.focus(); return; }
    const cfg = { baseUrl: baseVal, apiKey: keyVal.indexOf('•') === 0 ? '' : keyVal, model: (($('#aiModel') || {}).value || 'gpt-4o-mini'), visionModel: (($('#aiVisionModel') || {}).value || ''), requireModel: !!($('#aiRequire') && $('#aiRequire').checked) };
    await api('/api/ai/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) });
    const g = await api('/api/ai/config');
    AI = { configured: !!g.configured, model: g.model || cfg.model, visionModel: g.visionModel || '', baseUrl: g.baseUrl, apiKeyMasked: g.apiKeyMasked || '', requireModel: !!g.requireModel };
    if (a === 'save-ai') { toast(AI.configured ? 'AI 配置已保存并生效' : (AI.requireModel ? '已保存：强制依赖模型已开启，未配置时问一问不回答' : '已保存，但配置不全仍为离线模式')); render(); return; }
    toast('测试中…');
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 35000);
    api('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: '你好，请回复：连接成功' }), signal: ctrl.signal })
      .then(r => {
        clearTimeout(to);
        const msg = r.ok ? ('模型连接成功：' + AI.model)
          : r.blocked ? '已保存；强制依赖模型开启且配置不全'
          : ('调用失败：' + (r.error || '离线') + (r.detail ? ' ' + String(r.detail).slice(0, 80) : ''));
        toast(msg);
      })
      .catch(e => { clearTimeout(to); toast('测试请求失败：' + (e.name === 'AbortError' ? '超时' : e.message)); });
    setTimeout(() => { if (!document.querySelector('#toast').classList.contains('hidden') && $('#toast').textContent === '测试中…') toast('测试超时：请检查网络与 Base URL'); }, 36000);
    render();
    return;
  }
  if (a === 'export-csv') {
    const rows = [['日期', '餐次', '食材', '分量', '反应', '备注']];
    (STATE.meals || []).forEach(me => rows.push([me.date, (MEALS.find(m => m.k === me.meal) || {}).t || '其他餐次', (me.foods || []).map(fid => (foodById(fid) || {}).n || fid).join('/'), me.amount || '', recordedReaction(me).t, (me.note || '').replace(/[\r\n]+/g, ' ')]));
    const csv = '\ufeff' + rows.map(r => r.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a3 = document.createElement('a'); a3.href = URL.createObjectURL(blob); a3.download = 'babyfood-diary.csv'; a3.click(); URL.revokeObjectURL(a3.href);
    return;
  }
  if (a === 'ask-send') { doAsk(); return; }
  if (a === 'ask-example') { doAsk(t.dataset.question); return; }
  if (a === 'ask-sources') { UI.kbSub = 'sources'; navigate('kb'); return; }
  if (a === 'ask-config') { navigate('me'); $('#aiBase').focus(); return; }
});
document.addEventListener('input', e => {
  if (e.target.id === 'bName' || e.target.id === 'bBirth') {
    UI.profileDraft = { name: $('#bName').value, birth: $('#bBirth').value };
  }
});
document.addEventListener('change', e => {
  const t = e.target.closest('input[data-check]');
  if (!t) return;
  const key = t.dataset.check;
  const chk = checksToday();
  chk[key] = t.checked;
  if (key.endsWith('_eaten')) {
    const meal = key.replace('_eaten', '');
    const ids = JSON.parse(t.closest('.meal').dataset.ingredients);
    const today = todayStr();
    if (t.checked) {
      if (!(STATE.meals || []).some(me => me.date === today && me.meal === meal && me.auto)) {
        STATE.meals = (STATE.meals || []).concat([{ id: Date.now(), date: today, meal: meal, foods: ids, amount: '', reaction: 'unrecorded', note: '首页打卡', auto: true, ts: new Date().toISOString() }]);
      }
    } else {
      const removed = (STATE.meals || []).filter(me => me.date === today && me.meal === meal && me.auto).map(me => me.id);
      STATE.meals = (STATE.meals || []).filter(me => !removed.includes(me.id));
      if (removed.length) removeOnServer({ meals: removed });
    }
    normalizeTrials();
    render();
    document.querySelector('input[data-check="' + key + '"]')?.focus({ preventScroll: true });
  }
  saveState();
});
$('#modalX').addEventListener('click', closeModal);
document.addEventListener('change', e => {
  if (e.target && e.target.matches && e.target.matches('input[data-vision-files]')) {
    visionFiles(e.target.files).catch(() => {});
  }
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
$('#modal').addEventListener('cancel', e => { e.preventDefault(); closeModal(); });
function restoreTab() {
  const tab = location.hash.slice(1);
  UI.tab = Object.hasOwn(PAGE_NAMES, tab) ? tab : 'home';
  if (UI.ready) { render(); window.scrollTo(0, 0); }
}
window.addEventListener('hashchange', restoreTab);

/* ---------- 启动 ---------- */
(async function boot() {
  try {
    const [k, s, c] = await Promise.all([api('/api/kb'), api('/api/state'), api('/api/ai/config')]);
    KB = Object.assign(KB, k.kb || {});
    STATE = Object.assign({ baby: { name: '', birth: '' }, blacklist: [], whitelist: [], meals: [], trials: [], chat: [] }, s.state || {});
    UI.chat = (STATE.chat || []).reduce((a, c) => a.concat([{ role: 'me', text: c.q }, { role: 'ai', text: c.a || '（该条回答未完成：曾被刷新/中断，可重新提问）', srcs: (c.srcs || []).map(t => ({ title: t })) }]), []);
    AI = { configured: !!c.configured, model: c.model || '', visionModel: c.visionModel || '', baseUrl: c.baseUrl || '', apiKeyMasked: c.apiKeyMasked || '', requireModel: !!c.requireModel };
    if (!k.ok || !s.ok || !c.ok || !Array.isArray(k.kb?.foods)) throw new Error('数据暂时不可用');
  } catch (e) {
    $('#view').setAttribute('aria-busy', 'false');
    $('#view').innerHTML = '<section class="card loading" role="alert"><h2>暂时无法读取数据</h2><p>检查本地服务后再试一次。</p><button class="btn" data-action="reload">重新加载</button></section>';
    return;
  }
  UI.ready = true;
  $('#view').setAttribute('aria-busy', 'false');
  restoreTab();
  // 版本自检：客户端内嵌构建号与服务器比对，发现旧缓存（微信等 webview 会无视 no-store）强制带唯一参数跳转
  try {
    const stale = b => {
      if (window.__BUILD__ && b !== window.__BUILD__ && !sessionStorage.getItem('bf-reloaded-' + b)) {
        sessionStorage.setItem('bf-reloaded-' + b, '1');
        location.replace(location.pathname + '?r=' + Date.now() + location.hash);
        return true;
      }
      return false;
    };
    const check = async () => {
      try { if (stale((await api('/api/build')).build)) return; } catch (e) { /* 忽略 */ }
    };
    if (!(await check())) {
      setInterval(check, 15000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    }
  } catch (e) { /* 忽略 */ }
})();
