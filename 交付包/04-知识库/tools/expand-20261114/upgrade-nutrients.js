// upgrade-nutrients.js — FDC 数值到位后，把 review_required 的营养素升级为 ready 并补锚点（幂等）
// 用法: node tools/expand-20261114/upgrade-nutrients.js [fdcJsonPath]
'use strict';
const fs = require('fs');
const path = require('path');
const KB = path.join(__dirname, '..', '..');
const FDC = process.argv[2] || 'C:/Users/l123/Documents/Qoder/2026-11-14/1b00b3d4/.tmp-fdc.json';
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');

let fdc;
try { fdc = read(FDC); } catch (e) { console.log('FDC 文件不存在，退出'); process.exit(0); }
const foods = read(path.join(KB, 'data', 'foods.json'));
const anchors = read(path.join(KB, 'verify', 'anchors.json'));
let upgraded = 0, anchored = 0;
for (const f of foods.foods) {
  const d = fdc[f.id];
  if (!d || d.iron == null) continue;
  const map = [['iron_mg_100g', d.iron], ['zinc_mg_100g', d.zinc], ['energy_kcal_100g', d.energy]];
  for (const [k, v] of map) {
    if (v == null) continue;
    const cur = f.nutrients && f.nutrients[k];
    if (cur && cur.status === 'ready') continue;
    f.nutrients[k] = { value: v, status: 'ready', citations: ['fdc-api'] };
    upgraded++;
  }
  const aid = 'fdc-' + f.id + '-iron';
  if (!anchors.anchors.some(a => a.id === aid)) {
    anchors.anchors.push({ id: aid, path: 'foods.' + f.id + '.nutrients.iron_mg_100g.value', type: 'number', expect: d.iron, tol: 0.001, source: 'fdc-api' });
    anchored++;
  }
}
write(path.join(KB, 'data', 'foods.json'), foods);
write(path.join(KB, 'verify', 'anchors.json'), anchors);
console.log('upgraded=' + upgraded + ' anchored=' + anchored);
