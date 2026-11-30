'use strict';

const MealInsightsView = (() => {
  function recommendation({ stageLabel, hasHistory, applied, count, reason, disabled, action = 'recommend-meal', buttonLabel, undo } = {}) {
    const needsProfile = action === 'diary-profile';
    const title = applied ? (count === 1 ? '已推荐 1 种食材' : '推荐搭配已入盘') : '为这一餐配食材';
    const description = reason || (needsProfile ? '填写宝宝生日后，就能按这一天的月龄推荐。' :
      hasHistory ? '结合这一天的月龄、餐次和饮食记录挑选食材。' : '按这一天的月龄和餐次挑选食材。');
    const button = buttonLabel || (needsProfile ? '填写生日' : applied ? '重新推荐' : '一键推荐');
    return '<div class="meal-recommend-strip"><div class="meal-recommend-copy">' +
      '<span class="meal-recommend-mark" aria-hidden="true">' + ic('i-bowl') + '</span><div>' +
      '<div class="meal-recommend-heading"><h2>' + title + '</h2>' +
      (stageLabel ? '<span class="meal-stage-label">' + esc(stageLabel) + '</span>' : '') +
      '</div><p>' + esc(description) + '</p></div></div><div class="meal-recommend-actions">' +
      (undo ? '<button class="meal-undo" type="button" data-action="undo-recommendation">撤销推荐</button>' : '') +
      '<button class="btn meal-recommend-button" type="button" data-action="' + esc(action) + '"' + (disabled ? ' disabled' : '') + '>' +
      '<span aria-hidden="true">' + ic(needsProfile ? 'i-cal' : 'i-spark') + '</span>' + esc(button) + '</button></div></div>';
  }

  function amountText(value) {
    if (!Number.isFinite(value)) return '—';
    if (value > 0 && value < 0.01) return '小于 0.01';
    return value.toLocaleString('zh-CN', {maximumFractionDigits: 2});
  }

  function percentText(ratio) {
    const percent = ratio * 100;
    if (percent > 0 && percent < 1) return '不足 1%';
    if (percent < 100 && Math.round(percent) === 100) return '不足 100%';
    if (percent > 100 && Math.round(percent) === 100) return '略高于 100%';
    return Math.round(percent).toLocaleString('zh-CN') + '%';
  }

  function nutrientRow(row, example) {
    const measured = Number.isFinite(row.amount);
    const hasReference = measured && Number.isFinite(row.ratio) && row.reference > 0;
    const bar = hasReference ? '<span style="width:' + Math.min(100, Math.max(0, row.ratio * 100)) + '%"></span>' : '';
    const percent = hasReference ? percentText(row.ratio) : '';
    let state = '';
    if (row.status === 'above-upper') {
      state = '<span class="meal-limit-flag">' + (example ? '示例超过全天上限' : '估算超过全天上限') + '</span>';
    } else if (row.status === 'reaches') {
      state = '<span class="meal-reference-flag">' + (example ? '示例已达全天参考' : '已达全天参考') + '</span>';
    }
    const ref = hasReference ? '占全天参考量 <strong>' + percent + '</strong>' :
      measured ? '暂无适龄参考值' : '暂无可估算数据';
    const sources = (row.sources || []).filter(Boolean).slice(0, 2);
    return '<li class="meal-nutrient" data-nutrient="' + esc(row.id) + '">' +
      '<div class="meal-nutrient-heading"><h3>' + esc(row.label) + '</h3>' + state + '</div>' +
      '<div class="meal-nutrient-amount">' + amountText(row.amount) + (measured ? '<small>' + esc(row.unit) + '</small>' : '') + '</div>' +
      '<div class="meal-meter' + (hasReference ? '' : ' no-reference') + '" aria-hidden="true">' + bar + '</div>' +
      '<p class="meal-nutrient-ratio">' + ref + '</p>' +
      (sources.length ? '<p class="meal-nutrient-source">主要来自' + esc(sources.join('、')) + '</p>' : '') + '</li>';
  }

  function sourcesLink(source) {
    if (!source || !source.label || !/^https?:\/\//i.test(source.url || '')) return '';
    return '<a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' + esc(source.label) + '</a>';
  }

  function methodDetails(model) {
    const refs = model.referenceSources || [model.referenceSource];
    const links = [model.compositionSource, ...refs].map(sourcesLink).filter(Boolean);
    const referenceRows = model.rows.filter(r => Number.isFinite(r.reference)).map(r =>
      esc(r.label) + ' ' + amountText(r.reference) + ' ' + esc(r.unit) +
      (Number.isFinite(r.upperLimit) ? '（上限 ' + amountText(r.upperLimit) + ' ' + esc(r.unit) + '）' : ''));
    return '<details class="meal-estimate-method"><summary>估算依据</summary><div>' +
      (referenceRows.length ? '<p>对应月龄的每日参考量为' + referenceRows.join('、') + '。</p>' : '') +
      '<p>估算采用对应食材的食物成分值。品种、烹调方式和实际吃下的份量会影响结果。仅在估算量超过可耐受最高摄入量时提示超量，未给出上限的项目不判超量。</p>' +
      (links.length ? '<p class="meal-source-links">' + links.join('') + '</p>' : '') + '</div></details>';
  }

  function nutrition(model, { recorded = false, daily = false } = {}) {
    if (!model || model.mode === 'empty') {
      return '<div class="meal-insight-empty"><span aria-hidden="true">' + ic('i-chart') + '</span>' +
        '<div><h2>本餐营养</h2><p>选好食材，就能查看搭配和关键营养素。</p></div></div>';
    }
    const example = model.mode === 'example';
    const groups = (model.groups || []).filter(Boolean);
    const groupList = groups.map(g => '<span>' + esc(g) + '</span>').join('');
    const groupHtml = groups.length ? '<div class="meal-diet-groups"><strong>食物组</strong><div>' + groupList + '</div></div>' +
      (groups.length === 1 && !daily ? '<p class="meal-group-tip">已识别到 1 类食物，其他餐可轮换不同类别。</p>' : '') : '';
    if (recorded && example) {
      return '<div class="meal-insight-body">' + groupHtml + '<p class="meal-estimate-context">这条记录未填写各食材克重，无法估算营养摄入量。</p></div>';
    }
    const missingWeights = model.missingWeights || [];
    const missingData = model.missingData || [];
    const heading = example ? '每种 10 g 示范' : (model.complete ? '按已填克重估算' : '按已知部分估算');
    let explanation = example ? '按每种食材 10 g 模拟搭配。填写克重可查看这份搭配的估算量。' : '按已填写的食材克重计算。';
    if (daily) explanation = '当日 ' + model.totalMeals + ' 餐中，' + model.countedMeals + ' 餐有可估算的食材。仅计入已填克重且有成分数据的部分。';
    const hasReference = model.rows.some(r => Number.isFinite(r.reference));
    let referenceNote = hasReference ? '100% 对应全天推荐摄入量，包含奶和其他餐。单餐无需达到 100%。' :
      '未匹配到该月龄的全天参考值，仅展示可估算的营养量。';
    if (daily) referenceNote = (hasReference ? '100% 对应全天推荐摄入量。' : '未匹配到该月龄的全天参考值。') +
      '此处仅合计已记辅食，未计入母乳、配方奶、补充剂及未记录的餐食。';
    const gaps = [];
    if (!example && missingWeights.length) gaps.push((daily ? model.missingWeightCount + ' 项食材未填克重，包括' : '未填克重的食材有') + esc(missingWeights.join('、')));
    if (missingData.length) gaps.push((daily ? model.missingDataCount + ' 项食材缺少成分数据，包括' : '缺少成分数据的食材有') + esc(missingData.join('、')));
    return '<div class="meal-insight-body"><header class="meal-insight-heading"><h2>' + ic('i-chart') + (daily ? '已记辅食合计' : '本餐营养') + '</h2>' +
      '<span class="meal-estimate-mode">' + heading + '</span></header>' +
      '<p class="meal-estimate-context">' + explanation + '</p>' + groupHtml +
      '<ul class="meal-nutrient-list" aria-label="关键营养素估算">' + model.rows.map(r => nutrientRow(r, example)).join('') + '</ul>' +
      (model.basisNote ? '<p class="meal-preparation-note">' + esc(model.basisNote) + '</p>' : '') +
      (gaps.length ? '<p class="meal-data-gaps">' + gaps.join('。') + '，这些条目未计入。</p>' : '') +
      '<div class="meal-reference-note"><p>' + referenceNote + '</p>' +
      methodDetails(model) + '</div></div>';
  }

  function portions(foods, gramsById = {}) {
    if (!foods || !foods.length) return '';
    const inputs = foods.map(food => {
      const name = esc(food.n || food.id);
      const basis = !food.custom && MealNutrition.portionLabel(food.id);
      const url = !food.custom && MealNutrition.compositionLink(food.id);
      const inputId = 'meal-grams-' + esc(food.id);
      const grams = gramsById[food.id] ?? '';
      const preparation = url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" aria-label="' +
        name + '的 USDA 食物成分，' + esc(basis) + '">' + esc(basis) + ' ↗</a>' : '暂无对应成分';
      return '<div class="meal-portion-item"><span class="meal-portion-name"><label for="' + inputId + '">' + name + '</label><small>' +
        preparation + '</small></span><span class="meal-portion-value"><input id="' + inputId +
        '" type="number" inputmode="decimal" min="0.1" max="1000" step="any" placeholder="未填" data-portion="' +
        esc(food.id) + '" aria-label="' + name + '实际吃下的重量（克）" value="' + esc(grams) + '"><span aria-hidden="true">g</span></span></div>';
    });
    return '<details class="meal-portion-details"><summary><span>' + ic('i-note') + '填写实际吃下的克重</span><small>可选</small></summary>' +
      '<div class="meal-portion-interior"><p>按下列食材形态填写宝宝实际吃下的重量，估不准可留空。每项可填 0.1–1000 g。</p>' +
      '<div class="meal-portion-grid">' + inputs.join('') + '</div></div></details>';
  }

  return { recommendation, nutrition, portions };
})();
