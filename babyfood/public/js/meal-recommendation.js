'use strict';

const DiaryRecommendation = (() => {
  const age = typeof module !== 'undefined' && module.exports ? require('./age.js') : BabyFoodAge;
  const PROTEIN_CATS = ['meat', 'meat_organ', 'fish', 'crustacean', 'legume', 'egg'];
  const MENU_FAMILIES = {
    egg: 'egg', egg_yolk: 'egg', milk: 'milk', yogurt: 'milk', cheese: 'milk',
    soybean: 'soy', tofu: 'soy', shrimp: 'crust', crustacean: 'crust', crab: 'crust',
    salmon: 'fish', cod: 'fish', fish: 'fish', peanut: 'peanut', wheat: 'gluten', bread: 'gluten', oat: 'gluten'
  };
  const mealOrder = { breakfast: 0, lunch: 1, snack: 2, dinner: 3, manual: 4 };
  // These are forms of the same ingredient, unlike other members of a broad family (e.g. fish).
  const sameIngredient = { egg: 'egg', egg_yolk: 'egg', cow_milk: 'milk', milk: 'milk', yogurt: 'milk', cheese: 'milk', soybean: 'soy', tofu: 'soy' };
  const groupOf = f => MENU_FAMILIES[f.id] || f.id;
  function hash(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
  // Existing home-menu heuristic for ordering ingredients. Not an intake or adequacy measure.
  function ironRich(f) {
    if (!f || f.fe == null) return false;
    const heme = ['meat', 'meat_organ', 'fish', 'crustacean'].includes(f.cat);
    return f.fe * (heme ? 0.25 : 0.05) >= 0.4;
  }

  function mealHistory(meals, date, meal, recentDate) {
    const familiar = new Set(), recent = new Set(), refused = new Set();
    const firstSeen = new Map();
    let hasHistory = false;
    for (const record of meals) {
      if (!record?.date || !Array.isArray(record.foods) || !record.foods.length) continue;
      if (record.date > date || (record.date === date && mealOrder[record.meal] > mealOrder[meal])) continue;
      hasHistory = true;
      const observed = !record.auto && !(record.meal === 'manual' && record.note === '手动补记') &&
        (record.reaction === 'ok' || record.reaction === 'good');
      for (const id of record.foods) {
        if (!firstSeen.has(id) || record.date < firstSeen.get(id)) firstSeen.set(id, record.date);
        if (observed) familiar.add(id);
        if (record.date >= recentDate) {
          if (record.reaction === 'refuse') refused.add(id);
          else recent.add(id);
        }
      }
    }
    const recentlyAdded = [...familiar].some(id => firstSeen.get(id) >= recentDate);
    return { hasHistory, familiar, recent, refused, recentlyAdded };
  }

  function recommend({ kb, state, date, meal, blocked, seed = 0, previous = [] }) {
    const day = new Date(date + 'T00:00:00');
    let months = null, hasHistory = false;
    const result = (status, reason, foods = []) => ({ status, reason, foods, months, hasHistory });
    if (!Number.isFinite(day.getTime()) || !age.fromBirth(date, day)) return result('empty', '请先选择有效的日记日期。');
    const birth = state.baby?.birth;
    if (!birth || !age.fromBirth(birth, new Date(9999, 11, 31))) return result('profile', '在宝宝档案中填写生日后，就能按这一天的月龄搭配。');
    if (date < birth) return result('age', '这一天早于宝宝生日，请选择出生后的日期。');
    months = age.fromBirth(birth, day).m;
    if (months < 6 || months > 24) return result('age', '这一天宝宝为 ' + months + ' 月龄，当前推荐适用于 6 至 24 月龄。');

    const since = new Date(day);
    since.setDate(since.getDate() - 2);
    const sinceStr = [since.getFullYear(), String(since.getMonth() + 1).padStart(2, '0'), String(since.getDate()).padStart(2, '0')].join('-');
    const history = mealHistory(state.meals || [], date, meal, sinceStr);
    hasHistory = history.hasHistory;
    const { familiar, recent, refused } = history;
    const trials = new Set((state.trials || []).filter(t => t.status === 'active' && t.startDate <= date).map(t => t.foodId));
    const month = day.getMonth() + 1;
    // The caller provides the existing allergy ledger with its transitive cross-reaction exclusions.
    const blockedSources = new Set([...blocked].map(id => sameIngredient[id]).filter(Boolean));
    const pool = kb.foods.filter(f => !f.custom && Number.isFinite(f.mo) && f.mo <= months &&
      !blocked.has(f.id) && !blockedSources.has(sameIngredient[f.id]));
    const knownIronRecently = pool.some(f => familiar.has(f.id) && recent.has(f.id) && ironRich(f));
    const prior = new Set(previous);
    const seasonal = f => f.se?.includes(month);
    function score(f) {
      // Prioritize observed familiar foods. Vary within that pool before introducing another food.
      let value = familiar.has(f.id) ? 100 : 0;
      if (refused.has(f.id)) value -= 70;
      if (prior.has(f.id)) value -= 23;
      if (recent.has(f.id)) value -= 14;
      if (ironRich(f) && !knownIronRecently) value += 10;
      if (seasonal(f)) value += 5;
      if (f.al === 'high' && !familiar.has(f.id)) value -= 3;
      return value + hash(date + '/' + meal + '/' + seed + '/' + f.id) % 101 / 101;
    }
    const ranked = pool.map(f => ({ f, value: score(f) }))
      .sort((a, b) => b.value - a.value).map(({ f }) => f);
    const selected = [];
    const observedFood = ranked.find(f => trials.has(f.id) && (f.al !== 'high' || familiar.has(f.id) || meal === 'breakfast'));
    if (observedFood) selected.push(observedFood);
    function canPick(f) {
      if (selected.some(s => groupOf(s) === groupOf(f) || (s.al === 'high' && f.al === 'high'))) return false;
      if (trials.has(f.id)) return false;
      if (familiar.has(f.id)) return true;
      if (trials.size || (history.recentlyAdded && hasFamiliar) || selected.some(s => !familiar.has(s.id))) return false;
      return f.al !== 'high' || meal === 'breakfast';
    }
    const pick = predicate => {
      const match = ranked.find(f => canPick(f) && predicate(f));
      if (match) selected.push(match);
    };
    const protein = f => PROTEIN_CATS.includes(f.cat);
    const staple = f => f.cat === 'grain';
    const fruit = f => f.cat === 'fruit';
    const produce = f => f.cat === 'vegetable' || fruit(f);
    const hasFamiliar = ranked.some(f => familiar.has(f.id));
    if (!hasFamiliar && !selected.length && !trials.size) {
      // Missing diary entries do not mean the baby has never eaten solids. Offer one starting
      // ingredient and let the caregiver add foods already introduced outside this diary.
      if (meal === 'snack') pick(fruit);
      else pick(f => (ironRich(f) && f.cat !== 'meat_organ') || f.id === 'rice');
      if (!selected.length) pick(f => protein(f) || staple(f) || produce(f));
    } else {
      const slots = meal === 'snack' ? [fruit, f => f.cat === 'dairy' || staple(f)] :
        meal === 'breakfast' ? [staple, protein, produce] : [protein, staple, produce];
      for (const slot of slots) {
        if (!selected.some(slot) && selected.length < slots.length) pick(slot);
      }
      if (selected.length < slots.length && !selected.some(f => familiar.has(f.id))) pick(f => familiar.has(f.id));
    }
    if (!selected.length) return result('empty', trials.size ? '观察期间没有适合这餐的已记录食材，可手动添加宝宝熟悉的食材。' : '按这一天的月龄和已记录的过敏标记，暂时找不到适合这餐的食材。');

    const reasons = [];
    if (trials.size) reasons.push(observedFood ? '正在观察' + observedFood.n + '，本餐只搭配有正常反应记录的其他食材' : '观察期间，这餐沿用有正常反应记录的食材');
    else if (!hasFamiliar) reasons.push(hasHistory ? '此前可选食材的反应记录不足，先选一种，也可以加上宝宝在家吃惯的食材' : '此前没有日记，先按 ' + months + ' 月龄选一种，也可以加上宝宝吃惯的食材');
    else {
      const known = selected.filter(f => familiar.has(f.id));
      if (known.length) reasons.push('沿用此前吃过且反应正常的' + known.map(f => f.n).join('、'));
      const added = selected.find(f => !familiar.has(f.id));
      if (added) reasons.push(added.n + '缺少正常反应记录，若是初尝请单独引入');
      else if (history.recentlyAdded) reasons.push('有食材在近三天首次记入日记，先留出观察时间');
    }
    if (!hasFamiliar) {
      const meat = selected.find(f => f.cat === 'meat' || f.cat === 'meat_organ');
      if (meat) reasons.push(meat.n + (months <= 7 ? '煮熟后打成细泥' : '煮熟后按宝宝的咀嚼能力打泥或切细末'));
      else if (months <= 7) reasons.push('初添可做成细软的泥糊');
    }
    const seasonalFoods = selected.filter(seasonal);
    if (seasonalFoods.length) reasons.push(seasonalFoods.map(f => f.n).join('、') + '在' + (kb.seasonal?.region || '成都') + month + '月应季');
    for (const f of selected) {
      if (f.ck?.prep) reasons.push(f.n + '需' + f.ck.prep);
      else if (f.id === 'peanut') reasons.push('花生磨细调稀，避免整粒');
      else if (f.id === 'soybean') reasons.push('大豆煮软压碎，避免整粒');
      if (f.id === 'rice' && !hasFamiliar && meal !== 'snack') reasons.push('若选米粉，留意包装是否标明强化铁');
    }
    return result('ok', reasons.join('。') + '。', selected.map(f => f.id));
  }
  return { recommend, PROTEIN_CATS, ironRich, hash, groupOf };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = DiaryRecommendation;
