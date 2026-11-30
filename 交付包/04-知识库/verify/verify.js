// verify.js — 宝宝辅食小助手 知识库验真脚本（无第三方依赖）
// 用法: node verify/verify.js
// 退出码: 0=全部通过, 1=存在 FAIL
'use strict';
const fs = require('fs');
const path = require('path');

const KB = path.join(__dirname, '..');
const DATA = path.join(KB, 'data');

const failures = [];
const passes = [];
function check(name, ok, detail = '') {
  (ok ? passes : failures).push(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
}

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA, name + '.json'), 'utf8'));
}
const foods = load('foods');
const rules = load('rules');
const allergenFamilies = load('allergen_families');
const crossReactivity = load('cross_reactivity');
const choking = load('choking_shapes');
const growth = load('growth_standards');
const seasonal = load('seasonal');
const gb = load('gb_standards');
const menuGuide = load('menu_guide');
const forbidden = load('forbidden');
const citations = load('citations');
const anchors = JSON.parse(fs.readFileSync(path.join(__dirname, 'anchors.json'), 'utf8')).anchors;

const STATUS_ENUM = ['ready', 'review_required', 'draft', 'excluded'];
const citationIds = new Set(citations.sources.map(s => s.id));
const citationTier = {};
citations.sources.forEach(s => (citationTier[s.id] = s.tier));
const dataRoot = {
  foods: foods.foods,
  rules: rules.rules,
  allergen_families: allergenFamilies,
  cross_reactivity: crossReactivity,
  choking_shapes: choking,
  growth_standards: growth,
  seasonal,
  gb_standards: gb,
  menu_guide: menuGuide,
  forbidden: forbidden
};

// ---------- 1. 锚点对拍 ----------
function getByPath(root, p) {
  let cur = root;
  for (const k of p.split('.')) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      cur = cur.find(x => x && x.id === k);
      if (cur === undefined) return undefined;
    } else {
      cur = cur[k];
    }
  }
  return cur;
}
const pathErrors = {};
for (const a of anchors) {
  const v = getByPath(dataRoot, a.path);
  let ok = false;
  if (v === undefined || v === null) ok = false;
  else if (a.type === 'number') ok = Math.abs(v - a.expect) <= a.tol;
  else if (a.type === 'string') ok = v === a.expect;
  else if (a.type === 'contains') ok = String(v).includes(a.expect);
  check(`锚点 ${a.id} (${a.path} = ${JSON.stringify(v)} vs ${a.expect})`, ok);
}

// ---------- 2. 事实字段规则 ----------
function walk(obj, keyPath, name) {
  if (Array.isArray(obj)) {
    obj.forEach((x, i) => walk(x, `${keyPath}[${i}]`, name));
    return;
  }
  if (obj && typeof obj === 'object') {
    // 具有 status 字段的对象视为一个"事实单元"
    if ('status' in obj && 'value' in obj) {
      const where = `${name}::${keyPath}`;
      if (!STATUS_ENUM.includes(obj.status)) {
        check(`状态枚举 ${where}`, false, `非法状态: ${obj.status}`);
      }
      if (obj.status === 'excluded' && obj.value !== null && obj.value !== undefined) {
        check(`excluded 字段必须为 null ${where}`, false, `value=${JSON.stringify(obj.value)}`);
      }
      if (obj.status === 'ready' && (!Array.isArray(obj.citations) || obj.citations.length === 0)) {
        check(`ready 字段必须有引用 ${where}`, false);
      }
      if (Array.isArray(obj.citations)) {
        for (const c of obj.citations) {
          if (!citationIds.has(c)) check(`引用解析 ${where} -> ${c}`, false, '引用不存在');
          else if (citationTier[c] === 'unavailable') check(`引用可用性 ${where} -> ${c}`, false, '引用 tier=unavailable 却仍被使用');
        }
      }
    }
    for (const k of Object.keys(obj)) {
      if (k === 'citations' || k === 'status' || k === 'value') continue;
      walk(obj[k], keyPath ? `${keyPath}.${k}` : k, name);
    }
  }
}
// 只扫描数据文件，不扫 citations.json 自身
for (const name of ['foods', 'rules', 'allergen_families', 'cross_reactivity', 'choking_shapes', 'growth_standards', 'seasonal', 'gb_standards', 'menu_guide', 'forbidden']) {
  walk(dataRoot[name], '', name);
}

// ---------- 3. 跨文件完整性 ----------
const familyIds = new Set(allergenFamilies.families.map(f => f.id));
for (const f of foods.foods) {
  for (const [k, fact] of Object.entries(f.safety || {})) {
    if (k === 'allergen_family' && fact.value != null && ['ready', 'draft'].includes(fact.status) && !familyIds.has(fact.value)) {
      check(`过敏原家族存在性 foods.${f.id}.safety.${k}`, false, `家族 ${fact.value} 未在 allergen_families 定义`);
    }
  }
}
for (const g of crossReactivity.groups) {
  if (g.status === 'ready' && (!g.citations || g.citations.length === 0)) {
    check(`交叉反应用 ready 必须有引用 ${g.id}`, false);
  }
}
// 规则引擎一致性：excluded 规则必须无参数、无引用
for (const r of rules.rules) {
  if (r.status === 'excluded' && (r.params !== null || (r.citations || []).length > 0)) {
    check(`excluded 规则 ${r.id} 不应携带参数或引用`, false);
  }
  if (r.status === 'ready' && (!r.citations || r.citations.length === 0)) {
    check(`ready 规则 ${r.id} 必须有引用`, false);
  }
}
// seasonal 阻塞检查（2026-11-14 升级：地域已确认为成都后，改为校验地域声明与 ready 引用完整性）
if (seasonal.meta.status === 'blocked_pending_user_region') {
  check('应季数据在获得用户地域前必须为空', seasonal.items.length === 0 && seasonal.regions.length === 0);
} else {
  check('应季地域已声明', (seasonal.regions || []).length > 0);
  const badItem = (seasonal.items || []).find(it => it.status === 'ready' && (!it.citations || it.citations.length === 0));
  check('应季 ready 条目必须带引用', !badItem, badItem ? badItem.id : '');
  const badRegion = (seasonal.items || []).find(it => !(seasonal.regions || []).some(r => r.id === it.region));
  check('应季条目地域必须已声明', !badRegion, badRegion ? badRegion.id : '');
}
// GB blocked check
check('GB 22570 未获取前保持 excluded', gb.gb22570.status === 'excluded');
// 蜂蜜字段安全：来源补齐前必须 excluded+null；补齐后必须 ready+引用（2026-11-14 已补齐）
const honey = foods.foods.find(f => f.id === 'honey');
const hf = honey.safety.ban_under_12m;
check('蜂蜜禁食字段状态合法', (hf.status === 'excluded' && hf.value === null) || (hf.status === 'ready' && (hf.citations || []).length > 0));

// ---------- 4. 汇总 ----------
console.log('\n===== 验真结果 =====');
console.log(`锚点对拍: ${anchors.length} 项`);
console.log(`\n失败明细:`);
if (failures.length === 0) console.log('  (无)');
else failures.forEach(l => console.log('  ' + l));
console.log(`\n总计: ${passes.length} PASS / ${failures.length} FAIL`);
console.log(failures.length === 0 ? '\n✔ 全部通过 — 知识库可进入 L3 临床复核阶段' : '\n✘ 存在失败项 — 在修复前禁止将该库接入应用');
process.exit(failures.length === 0 ? 0 : 1);