'use strict';

const BabyFoodAge = (() => {
  function fromBirth(birth, today = new Date()) {
    if (typeof birth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
    const [year, month, day] = birth.split('-').map(Number);
    const date = new Date(birth + 'T00:00:00');
    if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day || date > today) return null;
    let m = (today.getFullYear() - year) * 12 + today.getMonth() + 1 - month;
    let d = today.getDate() - day;
    if (d < 0) {
      m--;
      d += new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    }
    return { m, d: Math.max(0, d) };
  }

  function number(value) {
    if (!value) return 0;
    if (/^\d+$/.test(value)) return Number(value);
    const numerals = '零一二三四五六七八九';
    const [tens, units] = value.replace(/两/g, '二').split('十');
    if (units === undefined) return numerals.indexOf(tens);
    return (tens ? numerals.indexOf(tens) : 1) * 10 + (units ? numerals.indexOf(units) : 0);
  }

  const digits = '(\\d{1,3}|[零一二两三四五六七八九]?十[一二三四五六七八九]?|[零一二两三四五六七八九])';
  const period = '(?:个月|月龄|月大)';
  const ages = new RegExp(digits + '\\s*(?:周?岁(?:\\s*半|(?:又|零)?\\s*' + digits + '\\s*' + period + ')?|' + period + ')', 'g');
  const range = new RegExp(digits + '\\s*[-–—~至到或]\\s*' + digits + '\\s*(?:周?岁|' + period + ')');

  function forQuestion(question, birth) {
    const text = question.normalize('NFKC');
    const months = new Set();
    let bounded = false;
    for (const match of text.matchAll(ages)) {
      if (/[\d.]/.test(text.charAt(match.index - 1))) continue;
      const before = text.slice(0, match.index);
      const after = text.slice(match.index + match[0].length);
      if (/(?:持续|过去|最近|连续|吃了|喂了|观察了)\s*$/.test(before) || /^(?:以来|前吃过)/.test(after)) continue;
      if (/(?:未满|没满|不满|不到|小于|大于|超过|不足|快到|快满|小于等于|大于等于|[<>≤≥]=?)\s*$/.test(before) || /^\s*(?:以内|以下|以上|之前|以前|以后|之后|内)/.test(after)) bounded = true;
      const value = number(match[1]);
      months.add(match[0].includes('岁') ? value * 12 + (match[0].includes('半') ? 6 : number(match[2])) : value);
    }
    if (range.test(text) || months.size > 1) return { months: null, source: 'multiple' };
    if (bounded) return { months: null, source: 'range' };
    if (months.size === 1) return { months: [...months][0], source: 'question' };
    const profile = fromBirth(birth);
    return profile ? { months: profile.m, source: 'profile' } : { months: null, source: 'unknown' };
  }

  return { fromBirth, forQuestion };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = BabyFoodAge;
