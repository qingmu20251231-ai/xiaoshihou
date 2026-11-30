// official2026.js — 入库三份官方指导文件（WS/T 678-2020 / 婴幼儿营养喂养评估服务指南(试行) / 其解读）
// 事实均摘自业主提供的原文；WS/T 678 关键条款另经出版社 ebook 预览核对。幂等。
'use strict';
const fs = require('fs');
const path = require('path');
const KB = path.join(__dirname, '..', '..');
const DATA = path.join(KB, 'data');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');

const WST = 'ws-t-678-2020';
const NHC = 'nhc-feeding-assessment-2024';

/* 1. 引用 */
const citations = read(path.join(DATA, 'citations.json'));
[
  { id: WST, title: 'WS/T 678-2020 婴幼儿辅食添加营养指南（卫生行业标准）', authors: '国家卫生健康委', org: '国家卫生健康委', year: 2020, uri: 'https://ebook.chinabuilding.com.cn/zbooklib/bookpdf/probation?SiteID=1&bookID=138192', access: '业主提供PDF原件（文本层缺失）+ 出版社ebook预览逐条核对（2026-11-14）', type: 'industry_standard', tier: 'primary' },
  { id: NHC, title: '婴幼儿营养喂养评估服务指南（试行）（国卫办妇幼函〔2024〕452号）', authors: '国家卫生健康委办公厅', org: '国家卫生健康委办公厅', year: 2024, uri: '业主提供政府网转载逐字全文md', access: '业主提供（2026-11-14）', type: 'official_guideline', tier: 'primary' }
].forEach(c => { if (!citations.sources.some(s => s.id === c.id)) citations.sources.push(c); });
write(path.join(DATA, 'citations.json'), citations);

/* 2. 规则 */
const rules = read(path.join(DATA, 'rules.json'));
const newRules = [
  { id: 'wst678_texture_progression', cn: '辅食性状与质地由稀到稠、由细到粗：从肉泥/菜泥等泥糊状开始，逐步过渡到肉末、碎菜等半固体或固体', params: { sequence: ['泥糊状', '半固体(肉末/碎菜)', '固体'] }, status: 'ready', citations: [WST] },
  { id: 'wst678_family_mealtime', cn: '婴幼儿进餐时间应逐渐与家人一日三餐时间一致；继续母乳喂养，建议母乳喂养到2岁及以上', params: { breastfeeding_until: '2y+' }, status: 'ready', citations: [WST] },
  { id: 'nhc_assess_9_visits', cn: '0~3岁共9次营养喂养评估：满1、3、6、8、12、18、24、30、36月龄各一次', params: { months: [1, 3, 6, 8, 12, 18, 24, 30, 36] }, status: 'ready', citations: [NHC] },
  { id: 'nhc_complementary_frequency', cn: '辅食频次：6~8月龄每日1~2次；9~12月龄每日2~3次；1~2岁每日3餐+2次加餐（辅食单独制作）', params: { freq_6_8: '1-2', freq_9_12: '2-3', meals_12_24: '3+2' }, status: 'ready', citations: [NHC] },
  { id: 'nhc_diversity_4_categories', cn: '每日辅食种类不少于4类（谷薯/豆类坚果/动物性/蛋/深色蔬果/浅色蔬果/奶制品 七类中），且至少含1种富铁动物性食物、1种蔬菜、1种谷薯类', params: { min_categories: 4, must_include: ['富铁动物性', '蔬菜', '谷薯'] }, status: 'ready', citations: [NHC, WST] },
  { id: 'nhc_iron_animal_daily', cn: '每日辅食必须含富铁动物性食物（鱼禽肉及内脏）；仅靠蛋黄补铁不足（蛋黄铁含量相对肉类较低）', params: { daily_iron_animal: true }, status: 'ready', citations: [NHC] },
  { id: 'nhc_milk_volume_by_age', cn: '奶量：6月龄800~1000ml(5~6次)；8月龄700~800ml(4~5次)；12月龄600~700ml(2~3次)；18/24月龄400~600ml(2~3次)', params: { ml_6: '800-1000', ml_8: '700-800', ml_12: '600-700', ml_18_24: '400-600' }, status: 'ready', citations: [NHC] },
  { id: 'nhc_hb_threshold', cn: '血红蛋白Hb≥110g/L为正常；<110g/L为贫血（轻90~109/中60~89/重<60）；满6或8月龄、满18月龄、满30月龄各检测一次', params: { normal_hb_g_l: 110, test_months: [6, 8, 18, 30] }, status: 'ready', citations: [NHC] }
];
newRules.forEach(r => { if (!rules.rules.some(x => x.id === r.id)) rules.rules.push(r); });
// 既有规则补强引用
const strengthen = { one_new_food_2to3_days: [WST, NHC], responsive_feeding: [WST, NHC], iron_first: [NHC] };
rules.rules.forEach(r => {
  const add = strengthen[r.id];
  if (add) add.forEach(c => { if (!r.citations.includes(c)) r.citations.push(c); });
});
write(path.join(DATA, 'rules.json'), rules);

/* 3. 食物七类官方分类（评估指南/WS/T 678 附录A） */
const DARK = new Set(['spinach', 'bok_choy', 'broccoli', 'carrot', 'pumpkin', 'sweet_potato', 'mango', 'cantaloupe']);
function cn7(f) {
  switch (f.category) {
    case 'grain': return '谷薯类';
    case 'legume': return '豆类和坚果类';
    case 'meat': case 'meat_organ': case 'fish': case 'crustacean': return '动物性食物(鱼禽肉及内脏)';
    case 'egg': return '蛋类';
    case 'dairy': return '奶类及奶制品';
    case 'vegetable': case 'fruit': return DARK.has(f.id) ? '含维生素A丰富的深色蔬果' : '其他浅色蔬果';
    default: return '其他浅色蔬果';
  }
}
const foods = read(path.join(DATA, 'foods.json'));
let n7 = 0;
foods.foods.forEach(f => {
  if (f.cn7_class) return;
  // 危害形态条目（果冻/整粒葡萄等）不参与七类分类
  if (['jelly', 'hotdog_round_slice', 'popcorn', 'hard_candy', 'sticky_rice_ball', 'honey', 'broad_bean', 'grape_whole', 'cherry_tomato_whole'].includes(f.id)) return;
  f.cn7_class = { value: cn7(f), status: 'ready', citations: [NHC, WST] };
  n7++;
});
write(path.join(DATA, 'foods.json'), foods);

/* 4. 奶量按月龄（评估指南口径） */
const mg = read(path.join(DATA, 'menu_guide.json'));
if (!mg.milk_by_age) {
  mg.milk_by_age = {
    status: 'ready', citations: [NHC],
    value: [
      { age_m: 6, ml: '800-1000', times: '5-6' },
      { age_m: 8, ml: '700-800', times: '4-5' },
      { age_m: 12, ml: '600-700', times: '2-3' },
      { age_m: 18, ml: '400-600', times: '2-3' },
      { age_m: 24, ml: '400-600', times: '2-3' }
    ]
  };
  write(path.join(DATA, 'menu_guide.json'), mg);
}

/* 5. 锚点 */
const anchors = read(path.join(KB, 'verify', 'anchors.json'));
[
  { id: 'nhc-freq-6-8', path: 'rules.nhc_complementary_frequency.params.freq_6_8', type: 'string', expect: '1-2', source: NHC },
  { id: 'nhc-hb-normal', path: 'rules.nhc_hb_threshold.params.normal_hb_g_l', type: 'number', expect: 110, tol: 0, source: NHC },
  { id: 'nhc-milk-6', path: 'rules.nhc_milk_volume_by_age.params.ml_6', type: 'string', expect: '800-1000', source: NHC }
].forEach(a => { if (!anchors.anchors.some(x => x.id === a.id)) anchors.anchors.push(a); });
write(path.join(KB, 'verify', 'anchors.json'), anchors);

console.log('newRules=' + newRules.length + ' cn7=' + n7 + ' anchors=' + anchors.anchors.length);
