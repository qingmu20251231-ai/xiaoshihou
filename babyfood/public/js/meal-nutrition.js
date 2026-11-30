'use strict';

const MealNutrition = (() => {
  // USDA FoodData Central SR Legacy (April 2018), except cooked egg yolk (FNDDS).
  // The source rows are for these specific preparations, per 100 g edible portion:
  // nutrient 1089 = iron (mg), 1095 = zinc (mg), 1003 = protein (g).
  // These cooked/as-eaten profiles are separate from the library's raw-food facts.
  function profile(fdcId, basis, iron, zinc, protein) {
    return { fdcId, basis, iron, zinc, protein };
  }
  const profiles = new Map(Object.entries({
    spinach: profile(168463, '水煮菠菜，沥水后称', 3.57, 0.76, 2.97),
    beef_lean: profile(170235, '去脂炖熟牛后腿肉', 3.32, 4.56, 36.12),
    egg_yolk: profile(2707174, '熟蛋黄，未加油', 2.72, 2.29, 16.2),
    pork_liver: profile(167863, '炖熟猪肝，去汤后称', 17.92, 6.72, 26.02),
    pumpkin: profile(168449, '水煮南瓜，沥水后称', 0.57, 0.23, 0.72),
    broccoli: profile(169967, '水煮西兰花，沥水后称', 0.67, 0.45, 2.38),
    peanut: profile(172470, '无盐细滑花生酱，稀释前称', 1.74, 2.51, 22.21),
    egg: profile(173424, '水煮全蛋，去壳后称', 1.19, 1.05, 12.58),
    wheat: profile(168928, '煮熟的非强化小麦面，沥水后称', 0.5, 0.51, 5.8),
    soybean: profile(174271, '煮熟黄豆，沥水后称', 5.14, 1.15, 18.21),
    sesame: profile(170189, '烘烤芝麻酱，稀释前称', 8.95, 4.62, 17),
    apple: profile(171689, '去皮鲜果肉', 0.07, 0.05, 0.27),
    pear: profile(169118, '鲜梨可食部', 0.18, 0.1, 0.36),
    banana: profile(173944, '去皮鲜果肉', 0.26, 0.15, 1.09),
    peach: profile(169928, '鲜黄桃，去核后称', 0.25, 0.17, 0.91),
    grape: profile(174683, '鲜葡萄可食部', 0.36, 0.07, 0.72),
    blueberry: profile(171711, '鲜果可食部', 0.28, 0.16, 0.74),
    strawberry: profile(167762, '鲜果可食部', 0.41, 0.14, 0.67),
    kiwifruit: profile(168153, '绿心猕猴桃鲜果肉', 0.31, 0.14, 1.14),
    orange: profile(169097, '鲜橙果肉', 0.1, 0.07, 0.94),
    mango: profile(169910, '去皮去核鲜果肉', 0.16, 0.09, 0.82),
    cherry: profile(171719, '鲜甜樱桃，去核后称', 0.36, 0.07, 1.06),
    watermelon: profile(167765, '去皮鲜果肉', 0.24, 0.1, 0.61),
    cantaloupe: profile(169092, '去皮去籽鲜甜瓜肉', 0.21, 0.18, 0.84),
    rice: profile(169757, '普通白米饭熟重，强化米粉请留空', 0.2, 0.49, 2.69),
    millet: profile(168871, '煮熟小米饭，不含额外汤水', 0.63, 0.91, 3.51),
    oat: profile(173905, '清水煮的普通燕麦粥', 0.9, 1, 2.54),
    potato: profile(170440, '去皮水煮土豆', 0.31, 0.27, 1.71),
    sweet_potato: profile(168484, '去皮水煮红薯', 0.72, 0.2, 1.37),
    corn: profile(169999, '水煮甜玉米可食部', 0.45, 0.62, 3.41),
    carrot: profile(170394, '水煮胡萝卜，沥水后称', 0.34, 0.2, 0.76),
    bok_choy: profile(170391, '水煮小白菜，沥水后称', 1.04, 0.17, 1.56),
    cabbage: profile(169980, '水煮大白菜，沥水后称', 0.3, 0.18, 1.5),
    tomato: profile(170050, '熟红番茄', 0.68, 0.14, 0.95),
    cucumber: profile(169225, '去皮鲜黄瓜', 0.22, 0.17, 0.59),
    pea: profile(170420, '水煮青豌豆，沥水后称', 1.54, 1.19, 5.36),
    avocado: profile(171705, '去皮去核鲜果肉', 0.55, 0.64, 2),
    chicken: profile(171478, '去皮炖熟鸡胸肉', 0.88, 0.97, 28.98),
    salmon: profile(175168, '熟养殖大西洋鲑鱼肉（烤制）', 0.34, 0.43, 22.1),
    cod: profile(171956, '熟大西洋鳕鱼肉（烤制）', 0.49, 0.58, 22.83),
    shrimp: profile(171971, '水煮虾，去壳后称', 0.32, 1.63, 22.78),
    tofu: profile(172449, '嫩豆腐，沥水后称', 1.11, 0.64, 7.17),
    yogurt: profile(171284, '原味无糖全脂酸奶', 0.05, 0.59, 3.47),
    cheese: profile(168124, '低钠瑞士奶酪', 0.17, 3.9, 28.4)
  }));

  // WS/T 578.3—2017 table 1, WS/T 578.1—2017 table 2. Values are daily RNI
  // for 0.5–<1 and 1–<4 years, respectively. A missing UL is never inferred.
  const nutrients = [
    { id: 'iron', label: '铁', unit: 'mg', infant: 10, child: 9, childUpper: 25 },
    { id: 'zinc', label: '锌', unit: 'mg', infant: 3.5, child: 4, childUpper: 8 },
    { id: 'protein', label: '蛋白质', unit: 'g', infant: 20, child: 25, childUpper: null }
  ];
  const compositionSource = {
    label: 'USDA FoodData Central 食物成分库',
    url: 'https://fdc.nal.usda.gov/download-datasets/'
  };
  const referenceSources = [
    { label: '铁、锌 · WS/T 578.3—2017 表 1', url: 'https://www.nhc.gov.cn/wjw/yingyang/201710/ef2d42ee35894a46b7726457d08d7e2d/files/1739783538029_71556.pdf' },
    { label: '蛋白质 · WS/T 578.1—2017 表 2', url: 'https://www.nhc.gov.cn/wjw/yingyang/201710/fdade20feb8144ba921b412944ffb779/files/1739783563332_90405.pdf' }
  ];
  const referenceSource = { label: '国家卫生健康委 · 膳食营养素参考摄入量', url: 'https://www.nhc.gov.cn/wjw/yingyang/wsbz.shtml' };
  const groupLabels = {
    grain: '谷薯', meat: '鱼虾禽畜肉', meat_organ: '鱼虾禽畜肉', fish: '鱼虾禽畜肉', crustacean: '鱼虾禽畜肉',
    egg: '蛋类', vegetable: '蔬菜', fruit: '水果', seed: '豆类坚果与种子', legume: '豆类坚果与种子', dairy: '奶制品'
  };

  function validGrams(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d*\.?\d+$/.test(value.trim()))) return null;
    const grams = Number(value);
    return Number.isFinite(grams) && grams >= 0.1 && grams <= 1000 ? grams : null;
  }
  function portionLabel(id) {
    return profiles.get(id)?.basis || '';
  }
  function compositionLink(id) {
    const data = profiles.get(id);
    return data ? 'https://fdc.nal.usda.gov/food-details/' + data.fdcId + '/nutrients' : null;
  }
  function collectMeal({ foods = [], grams = {} }, allowExample) {
    const selected = [...new Map(foods.filter(f => f?.id).map(f => [f.id, f])).values()];
    const weighed = selected.some(f => validGrams(grams?.[f.id]) !== null);
    const mode = selected.length === 0 ? 'empty' : allowExample && !weighed ? 'example' : 'weighed';
    const groups = new Set();
    const included = [], missingWeights = [], missingData = [];
    for (const food of selected) {
      const name = food.n || food.id;
      const group = !food.custom && Object.hasOwn(groupLabels, food.cat) && groupLabels[food.cat];
      if (group) groups.add(group);
      const data = !food.custom && profiles.get(food.id);
      if (!data) {
        missingData.push(name);
        continue;
      }
      const weight = mode === 'example' ? 10 : validGrams(grams?.[food.id]);
      if (weight === null) missingWeights.push(name);
      else included.push({ name: food.id === 'rice' ? '普通白米饭' : name, data, weight });
    }
    return { mode, total: selected.length, groups: [...groups], included, missingWeights, missingData };
  }

  function nutrientRows(included, ageMonths) {
    const inStage = Number.isInteger(ageMonths) && ageMonths >= 6 && ageMonths <= 24;
    return nutrients.map(nutrient => {
      const { id, label, unit } = nutrient;
      const bySource = new Map();
      for (const { name, data, weight } of included) {
        bySource.set(name, (bySource.get(name) || 0) + data[id] * weight / 100);
      }
      const contributions = [...bySource].sort((a, b) => b[1] - a[1]);
      // Remove only floating-point noise before comparing a value at an exact threshold.
      const amount = contributions.length ? Number(contributions.reduce((sum, [, value]) => sum + value, 0).toFixed(10)) : null;
      const reference = inStage ? (ageMonths < 12 ? nutrient.infant : nutrient.child) : null;
      const upperLimit = inStage && ageMonths >= 12 ? nutrient.childUpper : null;
      const ratio = reference && amount !== null ? amount / reference : null;
      let status = 'unknown', statusLabel = '暂无估算';
      if (amount !== null) {
        if (reference === null) { status = 'no-reference'; statusLabel = '仅显示含量'; }
        else if (upperLimit !== null && amount > upperLimit) { status = 'above-upper'; statusLabel = '超过每日上限'; }
        else if (ratio >= 1) { status = 'reaches'; statusLabel = '达到每日参考'; }
        else { status = 'contributes'; statusLabel = '占每日参考的一部分'; }
      }
      const sources = contributions.filter(([, value], rank) => value > 0 && (rank === 0 || value * 10 >= amount))
        .map(([name]) => name);
      return { id, label, unit, amount, reference, upperLimit, ratio, status, statusLabel, sources };
    });
  }

  function basisNote(included) {
    return included.some(item => item.data === profiles.get('rice'))
      ? '米饭按普通白米饭熟重估算，强化米粉请参考包装营养表。' : '';
  }

  function assess({ foods = [], grams = {}, ageMonths = null } = {}) {
    const { included, ...meal } = collectMeal({ foods, grams }, true);
    return {
      ...meal, counted: included.length, complete: meal.total > 0 && meal.total === included.length,
      rows: nutrientRows(included, ageMonths), basisNote: basisNote(included), compositionSource, referenceSource, referenceSources
    };
  }

  function assessDay({ meals = [], ageMonths = null } = {}) {
    const entries = meals.map(meal => collectMeal(meal, false));
    const included = entries.flatMap(entry => entry.included);
    if (!included.length) return null;
    const total = entries.reduce((sum, entry) => sum + entry.total, 0);
    const countedMeals = entries.filter(entry => entry.included.length).length;
    const missingWeights = entries.flatMap(entry => entry.missingWeights);
    const missingData = entries.flatMap(entry => entry.missingData);
    return {
      mode: 'weighed', counted: included.length, total, countedMeals, totalMeals: entries.length,
      complete: total === included.length && countedMeals === entries.length,
      groups: [...new Set(entries.flatMap(entry => entry.groups))],
      missingWeights: [...new Set(missingWeights)], missingWeightCount: missingWeights.length,
      missingData: [...new Set(missingData)], missingDataCount: missingData.length,
      rows: nutrientRows(included, ageMonths), basisNote: basisNote(included), compositionSource, referenceSource, referenceSources
    };
  }
  return { assess, assessDay, validGrams, portionLabel, compositionLink };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = MealNutrition;
