// forbidden.js — 建立「严格禁用清单」并把来源已补齐的 excluded 事实转正（2026-11-14）
'use strict';
const fs = require('fs');
const path = require('path');
const KB = path.join(__dirname, '..', '..');
const DATA = path.join(KB, 'data');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');

const HONEY = 'aap-honey-2018';
const CFSA = 'cfsa-mercury-2026';
const FDA = 'fda-epa-fish-mercury';

/* 1. 引用 */
const citations = read(path.join(DATA, 'citations.json'));
[
  { id: HONEY, title: 'AAP 儿童咳嗽管理建议(2018)：1岁以上方可用蜂蜜辅助缓解咳嗽；1岁内因婴儿肉毒中毒风险列为禁用', authors: 'American Academy of Pediatrics', org: 'AAP', year: 2018, uri: '经多家医疗科普转载核对（mama.cn / pingguolv / 博禾医生，2026-11-14）', access: 'web 检索多源一致（2026-11-14）', type: 'guideline', tier: 'secondary' },
  { id: CFSA, title: '国家食品安全风险评估中心·关于人群食用深海鱼类的消费提示（2026-10-05）', authors: '国家食品安全风险评估中心', org: '国家食品安全风险评估中心', year: 2026, uri: 'https://m.fznews.com.cn/gngj/20261005/M63NX2SAD8.shtml', access: 'web 检索（2026-11-14）', type: 'official_notice', tier: 'primary' },
  { id: FDA, title: 'FDA/EPA 儿童与孕哺期鱼类汞含量三级分类建议（避免食用：鲨鱼/剑鱼/大眼金枪鱼等）', authors: 'US FDA & US EPA', org: 'FDA/EPA', year: 2024, uri: 'https://www.fda.gov/food/people-risk-foodborne-illness/advice-about-eating-fish', access: 'web 检索核对（2026-11-14）', type: 'official_advice', tier: 'primary' }
].forEach(c => { if (!citations.sources.some(s => s.id === c.id)) citations.sources.push(c); });
write(path.join(DATA, 'citations.json'), citations);

/* 2. 转正蜂蜜与汞 */
const foods = read(path.join(DATA, 'foods.json'));
const honey = foods.foods.find(f => f.id === 'honey');
if (honey) honey.safety.ban_under_12m = { value: true, status: 'ready', citations: [HONEY], note: '1岁内禁蜂蜜及含蜂蜜制品（肉毒杆菌芽孢，普通烹煮无法灭活）' };
write(path.join(DATA, 'foods.json'), foods);

const rules = read(path.join(DATA, 'rules.json'));
rules.rules.forEach(r => {
  if (r.id === 'honey_ban_under_1y') { r.status = 'ready'; r.params = { ban_under_months: 12 }; r.citations = [HONEY]; }
  if (r.id === 'mercury_large_predatory_fish') {
    r.status = 'ready';
    r.params = { avoid: ['鲨鱼', '剑鱼', '旗鱼', '大眼金枪鱼', '方头鱼', '银鳕鱼(南极犬牙鱼/裸盖鱼)'], note: '甲基汞沿食物链富集；婴幼儿与孕哺期尽量避免；不吃生鱼或未煮熟的鱼' };
    r.citations = [CFSA, FDA];
  }
});
write(path.join(DATA, 'rules.json'), rules);

/* 3. 禁用清单文件 */
const forbidden = {
  meta: { name: '严格禁用清单（应用端红线渲染源）', version: 'v0.1.0', rule: '仅 status=ready 的条目渲染；review_required 默认隐藏' },
  items: [
    { id: 'fb-honey', name_cn: '蜂蜜及含蜂蜜制品', scope: '12月龄内', type: 'toxin', reason: '肉毒杆菌芽孢→婴儿肉毒中毒，普通烹煮/冲泡无法灭活', status: 'ready', citations: [HONEY] },
    { id: 'fb-mercury-fish', name_cn: '鲨鱼 / 剑鱼 / 旗鱼 / 大眼金枪鱼 / 方头鱼 / 银鳕鱼(南极犬牙鱼)', scope: '婴幼儿及孕哺期', type: 'toxin', reason: '甲基汞沿食物链富集；"儿童装银鳕鱼"仅指去皮去刺形态，非婴幼儿标准', status: 'ready', citations: [CFSA, FDA] },
    { id: 'fb-raw', name_cn: '生鱼 / 未煮熟的鱼肉蛋', scope: '婴幼儿', type: 'infection', reason: '微生物与寄生虫风险', status: 'ready', citations: [CFSA] },
    { id: 'fb-salt-sugar', name_cn: '盐 / 糖 / 酱油等调味品', scope: '12月龄内', type: 'metabolic', reason: '肾溶质负荷与重口味偏好塑造', status: 'ready', citations: ['cn-dg-2022-guide'] },
    { id: 'fb-choking', name_cn: '整粒坚果 / 整粒葡萄 / 果冻 / 硬糖 / 爆米花 / 一勺浓稠花生酱', scope: '3~4岁内', type: 'choking', reason: '窒息（与过敏无关的独立红线）', status: 'ready', citations: ['us-choking-aap-cdc', 'china-ed-choking'] },
    { id: 'fb-cowmilk-main', name_cn: '鲜牛奶作主饮', scope: '12月龄内', type: 'metabolic', reason: '铁缺乏与肾溶质负荷（条款号待 L3 定位后转 ready）', status: 'review_required', citations: ['cn-dg-2022-guide'] }
  ]
};
write(path.join(DATA, 'forbidden.json'), forbidden);

/* 4. 锚点 */
const anchors = read(path.join(KB, 'verify', 'anchors.json'));
[
  { id: 'honey-ban-months', path: 'rules.honey_ban_under_1y.params.ban_under_months', type: 'number', expect: 12, tol: 0, source: HONEY },
  { id: 'mercury-avoid-shark', path: 'rules.mercury_large_predatory_fish.params.avoid', type: 'contains', expect: '鲨鱼', source: CFSA }
].forEach(a => { if (!anchors.anchors.some(x => x.id === a.id)) anchors.anchors.push(a); });
write(path.join(KB, 'verify', 'anchors.json'), anchors);
console.log('forbidden items=' + forbidden.items.length + ' anchors=' + anchors.anchors.length);
