// merge.js — 按 spec.json 扩库（幂等：已存在的 id 跳过）
// 用法: node tools/expand-20261114/merge.js [fdcJsonPath]
'use strict';
const fs = require('fs');
const path = require('path');
const KB = path.join(__dirname, '..', '..');
const DATA = path.join(KB, 'data');
const FDC = process.argv[2] || 'C:/Users/l123/Documents/Qoder/2026-11-14/1b00b3d4/.tmp-fdc.json';

const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');

const spec = read(path.join(__dirname, 'spec.json')).meta;
const foods = read(path.join(DATA, 'foods.json'));
const citations = read(path.join(DATA, 'citations.json'));
const seasonal = read(path.join(DATA, 'seasonal.json'));
const anchorsFile = path.join(KB, 'verify', 'anchors.json');
const anchors = read(anchorsFile);

let fdc = {};
try { fdc = read(FDC); } catch (e) { fdc = {}; }

const FAMILY_CITE = {
  milk: 'eat-nejm2016', egg: 'eat-nejm2016', peanut: 'leap-nejm2015',
  tree_nuts: 'nutrients-2024-treenut-review', fish: 'allergen-org',
  crustacean_shellfish: 'pmc11764718-crustacean', wheat: 'allergen-org',
  soybean: 'allergen-org', sesame: 'allergen-org'
};

function nutrientFact(v) {
  if (v == null) return { value: null, status: 'review_required', note: 'USDA FDC 数值待补（抓取受限流），补齐前不渲染' };
  return { value: v, status: 'ready', citations: ['fdc-api'] };
}

let added = 0, skipped = 0, withIron = 0;
for (const s of spec.foods) {
  if (foods.foods.some(f => f.id === s.id)) { skipped++; continue; }
  const d = fdc[s.id] || {};
  const entry = {
    id: s.id, name_cn: s.name_cn, name_en: s.name_en, category: s.category,
    nutrients: {
      iron_mg_100g: nutrientFact(d.iron ?? null),
      zinc_mg_100g: nutrientFact(d.zinc ?? null),
      energy_kcal_100g: nutrientFact(d.energy ?? null)
    },
    introduction: {
      earliest_month: { value: s.earliest, status: 'ready', citations: ['cn-dg-2022-guide'] }
    },
    safety: {
      allergen_family: s.allergen
        ? { value: s.allergen, status: 'ready', citations: [FAMILY_CITE[s.allergen] || 'allergen-org'] }
        : { value: null, status: 'ready', citations: ['allergen-org'] },
      choking_shape: s.choking
        ? { value: s.choking, status: 'ready', citations: ['us-choking-aap-cdc', 'china-ed-choking'], note: s.choking_prep || '' }
        : { value: null, status: 'ready', citations: ['us-choking-aap-cdc'] }
    }
  };
  if (s.note) entry.safety.note_general = { value: s.note, status: 'ready', citations: ['cn-dg-2022-guide'] };
  foods.foods.push(entry);
  added++;
  if (d.iron != null) {
    withIron++;
    anchors.anchors.push({ id: 'fdc-' + s.id + '-iron', path: 'foods.' + s.id + '.nutrients.iron_mg_100g.value', type: 'number', expect: d.iron, tol: 0.001, source: 'fdc-api' });
  }
}

// 新增引用
const need = [
  { id: 'sc-rural-info-net', title: '四川农村信息网·四川主要农产品价格行情分析（季度，含应季蔬菜上市描述）', authors: '四川农村信息网监测统计', org: '四川农村信息网', year: 2024, uri: 'https://www.scnjw.com/detail-pages/article/2024-00167/', access: 'web 检索（2026-11-14）', type: 'monitoring_report', tier: 'secondary' },
  { id: 'cd-seasonal-table', title: '成都各季节本地蔬菜与水果时蔬表', authors: '', org: 'meiweisichuan（成都本地饮食资料）', year: 2025, uri: 'https://meiweisichuan.me/cn/gourmet/shishu/shishu_cn.html', access: 'web 检索（2026-11-14）', type: 'local_table', tier: 'secondary' }
];
need.forEach(n => { if (!citations.sources.some(s => s.id === n.id)) citations.sources.push(n); });

// 应季网格（地域已确认：成都）
seasonal.meta.status = 'region_provided';
seasonal.meta.region = 'sc-chengdu';
seasonal.meta.note = '业主于 2026-11-14 确认地域=四川·成都。ready 条目为双源一致（sc-rural-info-net + cd-seasonal-table）；单源条目为 review_required，L3 复核前不渲染。';
seasonal.regions = [{ id: 'sc-chengdu', name_cn: '四川·成都', status: 'ready', citations: ['sc-rural-info-net', 'cd-seasonal-table'] }];
seasonal.items = [];
for (const s of spec.foods) {
  if (!s.se_months) continue;
  seasonal.items.push({
    id: 'se-' + s.id, food_id: s.id, region: 'sc-chengdu', months: s.se_months,
    status: s.se_status,
    citations: s.se_status === 'ready' ? ['sc-rural-info-net', 'cd-seasonal-table'] : ['cd-seasonal-table']
  });
}

write(path.join(DATA, 'foods.json'), foods);
write(path.join(DATA, 'citations.json'), citations);
write(path.join(DATA, 'seasonal.json'), seasonal);
write(anchorsFile, anchors);
console.log(`added=${added} skipped=${skipped} withIron=${withIron} anchors=${anchors.anchors.length} seasonalItems=${seasonal.items.length}`);
