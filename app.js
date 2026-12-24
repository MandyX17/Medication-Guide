(function () {
  'use strict';

  const STORAGE_KEY = 'medtrack_v1';
  const START_DATE = '2026-12-23';
  const TOTAL_DOSES = 28;
  const STATE_VERSION = 4;
  const PRESET_MEDS = [
    { id: 'preset1', name: '呋喃唑酮片', meals: ['breakfast', 'dinner'], timing: 'after', minutes: 30, doseQty: '1', doseUnit: '片' },
    { id: 'preset2', name: '利福昔明干混悬剂', meals: ['breakfast', 'dinner'], timing: 'after', minutes: 30, doseQty: '2', doseUnit: '袋' },
    { id: 'preset3', name: '富马酸伏诺拉生片', meals: ['breakfast', 'dinner'], timing: 'before', minutes: 30, doseQty: '1', doseUnit: '片' },
    { id: 'preset4', name: '枸橼酸铋钾胶囊', meals: ['breakfast', 'dinner'], timing: 'before', minutes: 30, doseQty: '2', doseUnit: '片' },
    { id: 'preset5', name: '复方嗜酸乳杆菌片', meals: ['breakfast', 'dinner'], timing: 'after', minutes: 150, doseQty: '2', doseUnit: '片' }
  ];
  const UNIT_CHIPS = ['片', '粒', '袋', '包', '支', 'ml'];
  const MEALS = [
    { key: 'breakfast', name: '早餐', slot: 1 },
    { key: 'lunch', name: '午餐', slot: 1 },
    { key: 'dinner', name: '晚餐', slot: 2 },
    { key: 'bedtime', name: '睡前', slot: 2 }
  ];
  const SLOT_NAMES = { 1: '上午', 2: '晚间' };
  const FREQ_PRESETS = [
    { label: '每日 2 次', meals: ['breakfast', 'dinner'] },
    { label: '每日 3 次', meals: ['breakfast', 'lunch', 'dinner'] },
    { label: '每日 4 次', meals: ['breakfast', 'lunch', 'dinner', 'bedtime'] }
  ];

  const POOP_COLORS = [
    { name: '黄', hex: '#E8C547' }, { name: '褐', hex: '#9C6B3F' },
    { name: '黑', hex: '#3A3230' }, { name: '绿', hex: '#7C9A5C' },
    { name: '红', hex: '#C0392B' }, { name: '灰白', hex: '#DDD8D0' }
  ];
  const PEE_COLORS = [
    { name: '透明', hex: '#EEF2F4' }, { name: '淡黄', hex: '#F5E79B' },
    { name: '深黄', hex: '#E0BC3C' }, { name: '茶色', hex: '#A66A2C' },
    { name: '红', hex: '#C0392B' }, { name: '浑浊', hex: '#CFC9B8' }
  ];
  const POOP_FEATURES = ['成形', '稀水', '糊状', '带黏液', '带血', '有未消化物'];
  const PEE_FEATURES = ['量多', '量少', '泡沫', '尿痛', '异味'];
  const REACTION_TAGS = ['恶心', '头晕', '腹痛', '腹泻', '皮疹', '乏力', '口干', '失眠', '呕吐', '其他'];
  const SEVERITIES = ['轻', '中', '重'];

  // ---------- 工具 ----------
  function parseDate(str) {
    const p = str.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function fmtDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(str, n) {
    const d = parseDate(str);
    d.setDate(d.getDate() + n);
    return fmtDate(d);
  }
  function todayStr() { return fmtDate(new Date()); }
  function nowTime() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function toMinutes(hhmm) {
    const p = String(hhmm || '00:00').split(':').map(Number);
    return (p[0] || 0) * 60 + (p[1] || 0);
  }
  function fromMinutes(mins) {
    let m = ((mins % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
  function shiftMinutes(hhmm, delta) { return fromMinutes(toMinutes(hhmm) + delta); }
  function dateLabel(str) {
    const d = parseDate(str);
    const w = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · 周' + w;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function mealName(key) {
    const m = MEALS.find(function (x) { return x.key === key; });
    return m ? m.name : key;
  }
  function mealSlot(key) {
    const m = MEALS.find(function (x) { return x.key === key; });
    return m ? m.slot : 1;
  }
  function mealKeysForSlot(slot) {
    return MEALS.filter(function (m) { return m.slot === slot; }).map(function (m) { return m.key; });
  }

  // ---------- 疗程映射：28 颗 = 14 天 × 每天 2 个时段 ----------
  function doseInfo(n) {
    const idx = n - 1;
    const dayOffset = Math.floor((idx + 1) / 2);
    const slot = idx % 2 === 0 ? 2 : 1;
    return { dose: n, date: addDays(START_DATE, dayOffset), slot: slot };
  }
  const END_DATE = doseInfo(TOTAL_DOSES).date;
  function doseOnDate(dateStr, slot) {
    for (let n = 1; n <= TOTAL_DOSES; n++) {
      const info = doseInfo(n);
      if (info.date === dateStr && info.slot === slot) return n;
    }
    return null;
  }
  function dosesOnDate(dateStr) {
    const res = [];
    for (let n = 1; n <= TOTAL_DOSES; n++) {
      if (doseInfo(n).date === dateStr) res.push(n);
    }
    return res;
  }
  function clampDate(dateStr) {
    if (dateStr < START_DATE) return START_DATE;
    if (dateStr > END_DATE) return END_DATE;
    return dateStr;
  }

  // ---------- 状态与迁移 ----------
  function makePresetMeds() {
    return PRESET_MEDS.map(function (p) {
      return Object.assign({ enabled: true }, p, { meals: p.meals.slice() });
    });
  }
  function applyPresetRules(meds) {
    meds.forEach(function (m) {
      if (m.name === '复方消化酶胶囊') m.name = '复方嗜酸乳杆菌片';
      const preset = PRESET_MEDS.find(function (p) { return p.name === m.name; });
      if (preset) {
        Object.assign(m, {
          meals: preset.meals.slice(), timing: preset.timing, minutes: preset.minutes,
          doseQty: preset.doseQty, doseUnit: preset.doseUnit
        });
      }
    });
  }
  function defaultState() {
    return {
      version: STATE_VERSION,
      startDate: START_DATE,
      totalDoses: TOTAL_DOSES,
      defaultMeals: { breakfast: '', lunch: '', dinner: '', bedtime: '' },
      meds: makePresetMeds(),
      mealTimes: {},
      checks: {},
      observations: [],
      completedDoses: [1]
    };
  }
  function normalizeMed(m) {
    let meals = Array.isArray(m.meals) ? m.meals.filter(function (k) { return MEALS.some(function (x) { return x.key === k; }); }) : null;
    if (!meals) {
      // 旧版单值 slot：1 -> 早餐，2 -> 晚餐
      meals = Number(m.slot) === 2 ? ['dinner'] : ['breakfast'];
    }
    return Object.assign({ meals: meals, timing: '', minutes: null, doseQty: '', doseUnit: '', enabled: true }, m, { meals: meals });
  }
  function migrateState(parsed) {
    const base = defaultState();
    const merged = Object.assign(base, parsed);
    const oldVersion = !parsed.version || parsed.version < 3;

    merged.meds = (Array.isArray(parsed.meds) && (parsed.meds.length || !oldVersion))
      ? parsed.meds.map(normalizeMed) : makePresetMeds();

    // 旧版 defaultMeals: {1:'07:30', 2:'18:30'} -> {breakfast, dinner}
    if (oldVersion && parsed.defaultMeals) {
      merged.defaultMeals = {
        breakfast: parsed.defaultMeals[1] || '',
        lunch: '',
        dinner: parsed.defaultMeals[2] || '',
        bedtime: ''
      };
    }
    merged.defaultMeals = Object.assign({ breakfast: '', lunch: '', dinner: '', bedtime: '' }, merged.defaultMeals || {});

    // 旧版 slots: { dose: {mealActual, mealDerived} } -> mealTimes: { date: { mealKey: {time, source} } }
    if (!merged.mealTimes || typeof merged.mealTimes !== 'object') merged.mealTimes = {};
    if (oldVersion && parsed.slots) {
      Object.keys(parsed.slots).forEach(function (k) {
        const dose = Number(k);
        const s = parsed.slots[k] || {};
        const info = doseInfo(dose);
        const targetKey = info.slot === 2 ? 'dinner' : 'breakfast';
        const time = s.mealActual || s.mealDerived;
        if (time && info.date) {
          if (!merged.mealTimes[info.date]) merged.mealTimes[info.date] = {};
          merged.mealTimes[info.date][targetKey] = { time: time, source: s.mealActual ? 'actual' : 'derived' };
        }
      });
    }

    // 旧版 checks: "dose:medId" -> "date|mealKey|medId"
    if (oldVersion && parsed.checks) {
      const newChecks = Object.assign({}, merged.checks || {});
      Object.keys(parsed.checks).forEach(function (k) {
        if (k.indexOf('|') >= 0) return;
        const parts = k.split(':');
        const dose = Number(parts[0]);
        const medId = parts[1];
        const info = doseInfo(dose);
        const med = merged.meds.find(function (m) { return m.id === medId; });
        const candidates = med && med.meals.length ? med.meals.filter(function (mk) { return mealSlot(mk) === info.slot; }) : [];
        const mealKey = candidates.length ? candidates[0] : (info.slot === 2 ? 'dinner' : 'breakfast');
        newChecks[info.date + '|' + mealKey + '|' + medId] = parsed.checks[k];
        delete newChecks[k];
      });
      merged.checks = newChecks;
    }
    if (!merged.checks || typeof merged.checks !== 'object') merged.checks = {};
    if (!Array.isArray(merged.observations)) merged.observations = [];
    if (!Array.isArray(merged.completedDoses)) merged.completedDoses = [1];
    if (!parsed.version || parsed.version < 4) applyPresetRules(merged.meds);
    merged.version = STATE_VERSION;
    return merged;
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return migrateState(JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }
  let state = loadState();
  let selectedDate = clampDate(todayStr());
  save();

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2200);
  }

  // ---------- 推算引擎 ----------
  function medOffset(med) {
    if (!med.timing || !Number(med.minutes)) return null;
    return (med.timing === 'before' ? -1 : 1) * Math.max(0, Number(med.minutes));
  }
  function ruleReady(med) { return medOffset(med) !== null && Array.isArray(med.meals) && med.meals.length > 0; }
  function getAnchor(dateStr, mealKey) {
    const rec = state.mealTimes[dateStr] && state.mealTimes[dateStr][mealKey];
    if (rec && rec.time) return { time: rec.time, source: rec.source === 'derived' ? 'derived' : 'actual' };
    const planned = state.defaultMeals && state.defaultMeals[mealKey];
    if (planned) return { time: planned, source: 'planned' };
    return null;
  }
  function plannedTime(dateStr, mealKey, med) {
    const anchor = getAnchor(dateStr, mealKey);
    const off = medOffset(med);
    if (!anchor || off === null) return null;
    return shiftMinutes(anchor.time, off);
  }
  function activeMedsForMeal(mealKey) {
    return state.meds.filter(function (m) {
      return m.enabled !== false && Array.isArray(m.meals) && m.meals.indexOf(mealKey) >= 0;
    });
  }
  function doseText(med) {
    return [med.doseQty != null && med.doseQty !== '' ? String(med.doseQty) : '', med.doseUnit || ''].join('');
  }
  function ruleShort(med) {
    const off = medOffset(med);
    if (off === null) return '';
    return (med.timing === 'before' ? '-' : '+') + med.minutes + 'min';
  }
  function ruleFull(med) {
    if (!ruleReady(med)) return '待补服用规则';
    const meals = med.meals.map(mealName).join('、');
    return meals + ' · ' + (med.timing === 'before' ? '饭前 ' : '饭后 ') + med.minutes + 'min';
  }
  function checkKey(dateStr, mealKey, medId) { return dateStr + '|' + mealKey + '|' + medId; }
  function getCheck(dateStr, mealKey, medId) { return state.checks[checkKey(dateStr, mealKey, medId)]; }
  function isDoseDone(n) {
    if (n === 1 || state.completedDoses.indexOf(n) >= 0) return true;
    const info = doseInfo(n);
    const keys = mealKeysForSlot(info.slot);
    let meds = [];
    keys.forEach(function (mk) { meds = meds.concat(activeMedsForMeal(mk).filter(ruleReady)); });
    return meds.length > 0 && meds.every(function (m) {
      const mk = m.meals.find(function (k) { return keys.indexOf(k) >= 0; });
      const c = getCheck(info.date, mk, m.id);
      return c && (c.status === 'done' || c.status === 'skipped');
    });
  }
  function syncDoseCompletion(n) {
    if (n === 1) return;
    const info = doseInfo(n);
    const keys = mealKeysForSlot(info.slot);
    let meds = [];
    keys.forEach(function (mk) { meds = meds.concat(activeMedsForMeal(mk).filter(ruleReady)); });
    const complete = meds.length > 0 && meds.every(function (m) {
      const mk = m.meals.find(function (k) { return keys.indexOf(k) >= 0; });
      const c = getCheck(info.date, mk, m.id);
      return c && (c.status === 'done' || c.status === 'skipped');
    });
    const idx = state.completedDoses.indexOf(n);
    if (complete && idx < 0) state.completedDoses.push(n);
    else if (!complete && idx >= 0) state.completedDoses.splice(idx, 1);
  }
  function syncDateCompletion(dateStr) {
    dosesOnDate(dateStr).forEach(syncDoseCompletion);
  }
  function isFlagged(n) {
    const info = doseInfo(n);
    const keys = mealKeysForSlot(info.slot);
    return state.observations.some(function (o) {
      return o.date === info.date && keys.indexOf(o.mealKey) >= 0 &&
        (o.type === 'reaction' || o.severity === '中' || o.severity === '重');
    });
  }

  // 按天构建餐次块：每块内固定 饭前组 -> 用餐 -> 饭后组
  function buildDayBlocks(dateStr) {
    const anchors = state.mealTimes[dateStr] || {};
    const keys = MEALS.filter(function (m) {
      if (activeMedsForMeal(m.key).length) return true;
      if (anchors[m.key] && anchors[m.key].time) return true;
      if (state.defaultMeals && state.defaultMeals[m.key]) return true;
      return false;
    }).map(function (m) { return m.key; });
    if (!keys.length) return [];

    return keys.map(function (mealKey) {
      const meds = activeMedsForMeal(mealKey);
      const before = [], after = [], unready = [];
      meds.forEach(function (med) {
        const off = medOffset(med);
        if (off === null) { unready.push(med); return; }
        const item = { med: med, offset: off, time: plannedTime(dateStr, mealKey, med), check: getCheck(dateStr, mealKey, med.id) };
        if (off < 0) before.push(item); else after.push(item);
      });
      before.sort(function (a, b) { return a.offset - b.offset; });
      after.sort(function (a, b) { return a.offset - b.offset; });
      const obs = state.observations.filter(function (o) { return o.date === dateStr && o.mealKey === mealKey; })
        .sort(function (a, b) { return a.time.localeCompare(b.time); });
      return {
        mealKey: mealKey, mealName: mealName(mealKey), slot: mealSlot(mealKey),
        dose: doseOnDate(dateStr, mealSlot(mealKey)),
        anchor: getAnchor(dateStr, mealKey),
        before: before, after: after, unready: unready, obs: obs
      };
    });
  }

  // ---------- 渲染 ----------
  function renderProgress() {
    const done = state.completedDoses.filter(function (d) { return d >= 1 && d <= TOTAL_DOSES; }).length;
    const left = TOTAL_DOSES - done;
    document.getElementById('doneCount').textContent = done;
    document.getElementById('encourage').textContent = left > 0 ? ('还剩 ' + left + ' 颗就完事儿') : '28 颗全部集齐 · 疗程完成';
    const currentDay = Math.min(14, Math.floor(done / 2) + 1);
    document.getElementById('dayBadge').textContent = '第 ' + currentDay + ' 天 / 共 14 天';
    document.getElementById('dayProgress').textContent = '每 2 颗 = 1 天';
    document.getElementById('endDate').textContent = '预计结束 ' + END_DATE.replace(/-/g, '/');

    const nextDose = (function () {
      for (let n = 1; n <= TOTAL_DOSES; n++) if (!isDoseDone(n)) return n;
      return null;
    })();

    let html = '';
    for (let day = 1; day <= 14; day++) {
      const d1 = (day - 1) * 2 + 1;
      const d2 = d1 + 1;
      html += '<div class="pill-day" title="第 ' + day + ' 天">';
      [d1, d2].forEach(function (n) {
        const cls = ['pill'];
        if (!isDoseDone(n)) cls.push('todo');
        if (n === nextDose) cls.push('next');
        if (isFlagged(n)) cls.push('flagged');
        const info = doseInfo(n);
        html += '<button class="' + cls.join(' ') + '" data-dose="' + n + '" aria-label="第 ' + n + ' 顿，' + (isDoseDone(n) ? '已完成' : '未完成') + '" title="第 ' + n + ' 顿 · ' + info.date + ' ' + SLOT_NAMES[info.slot] + '时段"></button>';
      });
      html += '</div>';
    }
    document.getElementById('pillGrid').innerHTML = html;

    const missed = (function () {
      let c = 0;
      for (let n = 1; n <= TOTAL_DOSES; n++) {
        if (doseInfo(n).date < todayStr() && !isDoseDone(n)) c++;
      }
      return c;
    })();
    document.getElementById('missedStat').textContent = missed > 0 ? ('已过时段未服 ' + missed + ' 次') : '每天 2 个时段 · 坚持中';
  }

  function mealEventHtml(block) {
    const tag = block.anchor
      ? (block.anchor.source === 'actual' ? '<span class="tag">已记录</span>' :
        (block.anchor.source === 'derived' ? '<span class="tag">由用药时间推算</span>' : '<span class="tag">参考餐时</span>'))
      : '<span class="tag warn">待记录</span>';
    return '<div class="event meal">' +
      '<div class="event-time">' + (block.anchor ? esc(block.anchor.time) : '待记录') + '</div>' +
      '<div class="event-body"><div class="event-main">' + esc(block.mealName) + ' · 用餐' + tag + '</div>' +
      '<div class="event-meta">' + (block.anchor ? '记录用餐时间后自动重算本餐全部用药' : '记录用餐时间后自动推算本餐全部用药') + '</div></div>' +
      '<div class="event-actions"><button class="mini-btn" data-act="meal" data-meal="' + block.mealKey + '">' + (block.anchor ? '改时间' : '记录吃饭') + '</button></div>' +
      '</div>';
  }
  function medEventHtml(item, dateStr, mealKey) {
    const med = item.med;
    const check = item.check;
    const done = check && check.status === 'done';
    const skipped = check && check.status === 'skipped';
    const isPast = dateStr < todayStr() || (dateStr === todayStr() && item.time && item.time < nowTime());
    const cls = ['event'];
    if (done) cls.push('done');
    if (!done && !skipped && isPast) cls.push('missed');
    const doseLabel = doseText(med) ? '<span class="tag">' + esc(doseText(med)) + '</span>' : '';
    const ruleLabel = '<span class="tag">' + ruleShort(med) + '</span>';
    const statusText = done ? ('已服 ' + (check.actualAt || '')) : (skipped ? '已跳过' :
      (!item.time ? '记录用餐后自动计算' : (!isPast ? '未到' : (dateStr < todayStr() ? '漏服' : '待服'))));
    return '<div class="' + cls.join(' ') + '">' +
      '<div class="event-time">' + (item.time ? esc(item.time) : '待计算') + '</div>' +
      '<div class="event-body"><div class="event-main">' + esc(med.name) + doseLabel + ruleLabel + '</div>' +
      '<div class="event-meta">' + esc(mealName(mealKey)) + ' · ' + statusText + '</div></div>' +
      '<div class="event-actions">' +
      '<button class="check-btn ' + (done ? 'checked' : '') + '" data-act="check" data-meal="' + mealKey + '" data-med="' + esc(med.id) + '" aria-label="标记已服">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg></button>' +
      '<button class="mini-btn" data-act="drugtime" data-meal="' + mealKey + '" data-med="' + esc(med.id) + '">记时间</button>' +
      (!done && !skipped ? '<button class="mini-btn" data-act="skip" data-meal="' + mealKey + '" data-med="' + esc(med.id) + '">跳过</button>' : '') +
      '</div></div>';
  }
  function unreadyMedHtml(med, mealKey) {
    return '<div class="event">' +
      '<div class="event-time">待设规则</div>' +
      '<div class="event-body"><div class="event-main">' + esc(med.name) + '<span class="tag warn">待设规则</span></div>' +
      '<div class="event-meta">' + esc(mealName(mealKey)) + ' · 到药品设置补饭前/饭后和分钟数</div></div>' +
      '<div class="event-actions"><button class="mini-btn" data-act="open-meds">去设置</button></div></div>';
  }
  function obsEventHtml(o) {
    let title = '', detail = '';
    if (o.type === 'poop') { title = '排便'; detail = [o.color, (o.features || []).join('、'), o.note].filter(Boolean).join(' · '); }
    else if (o.type === 'pee') { title = '排尿'; detail = [o.color, (o.features || []).join('、'), o.note].filter(Boolean).join(' · '); }
    else { title = '不良反应' + (o.severity ? '（' + o.severity + '）' : ''); detail = [(o.features || []).join('、'), o.note].filter(Boolean).join(' · '); }
    const alert = o.type === 'reaction' || o.severity === '中' || o.severity === '重';
    return '<div class="event obs ' + (alert ? 'alert' : '') + '">' +
      '<div class="event-time">' + esc(o.time) + '</div>' +
      '<div class="event-body"><div class="event-main">' + esc(title) + '</div>' +
      '<div class="event-meta">' + esc(detail || '已记录') + (o.medName ? ' · 关联 ' + esc(o.medName) : '') + '</div></div>' +
      '</div>';
  }

  function renderTimeline() {
    document.getElementById('dateTitle').textContent = dateLabel(selectedDate);
    const doses = dosesOnDate(selectedDate);
    document.getElementById('dateSub').textContent = doses.length
      ? ('第 ' + doses[0] + '–' + doses[doses.length - 1] + ' / 28 顿') : '疗程外';
    document.getElementById('btnPrevDay').disabled = selectedDate <= START_DATE;
    document.getElementById('btnNextDay').disabled = selectedDate >= END_DATE;

    const blocks = buildDayBlocks(selectedDate);
    const unready = state.meds.filter(function (m) { return m.enabled !== false && !ruleReady(m); });
    const unassigned = state.meds.filter(function (m) { return m.enabled !== false && (!Array.isArray(m.meals) || !m.meals.length); });
    let html = '';
    if (unready.length) {
      html += '<div class="card" style="border-color:var(--red-line);background:var(--red-soft);padding:10px 12px;">' +
        '<div style="font-size:12px;color:var(--red-deep);">有 ' + unready.length + ' 副药待补餐次、用量和服用规则</div>' +
        '<button class="mini-btn" data-act="open-meds" style="margin-top:7px;">去药品设置补充</button></div>';
    }
    if (unassigned.length) {
      html += '<div class="card"><h3 class="section-title">待配置药品 <span>点「设置规则」逐条补充</span></h3>' +
        unassigned.map(function (m) {
          return '<div class="med-item"><div class="med-name">' + esc(m.name) + '</div>' +
            '<button class="mini-btn" data-act="edit-med" data-med="' + esc(m.id) + '">设置规则</button></div>';
        }).join('') + '</div>';
    }
    if (!blocks.length && !unassigned.length) {
      html += '<div class="empty">还没有配置药品。先到「药品设置」填药名、关联餐次和饭前/饭后规则。</div>';
    }
    blocks.forEach(function (b) {
      const allMeds = b.before.concat(b.after).map(function (x) { return x.med; });
      const doneCount = allMeds.filter(function (m) {
        const c = getCheck(selectedDate, b.mealKey, m.id);
        return c && c.status === 'done';
      }).length;
      let statusText = '';
      if (!allMeds.length) statusText = '待补规则';
      else if (!b.anchor) statusText = '待记录用餐';
      else statusText = '已服 ' + doneCount + ' / ' + allMeds.length;
      if (b.dose && isDoseDone(b.dose)) statusText = '已坚持 ✓';

      html += '<div class="slot-header"><span class="slot-title">' + esc(b.mealName) +
        (b.dose ? '<span class="slot-dose">第 ' + b.dose + ' / 28 顿</span>' : '') + '</span>' +
        '<span class="slot-status ' + (b.dose && isDoseDone(b.dose) ? 'complete' : '') + '">' + statusText + '</span></div>';
      html += '<div class="entry-row">' +
        '<button class="entry-btn" data-act="meal" data-meal="' + b.mealKey + '"><span class="entry-num">1</span>我知道几点吃饭</button>' +
        '<button class="entry-btn secondary" data-act="drugtime" data-meal="' + b.mealKey + '"><span class="entry-num">2</span>我记得第一副药时间</button>' +
        '</div>';

      let timelineHtml = '';
      if (b.before.length) {
        timelineHtml += '<div class="group-label">饭前</div>';
        timelineHtml += b.before.map(function (item) { return medEventHtml(item, selectedDate, b.mealKey); }).join('');
      }
      timelineHtml += mealEventHtml(b);
      if (b.after.length) {
        timelineHtml += '<div class="group-label">饭后</div>';
        timelineHtml += b.after.map(function (item) { return medEventHtml(item, selectedDate, b.mealKey); }).join('');
      }
      if (b.unready.length) {
        timelineHtml += '<div class="group-label">待设规则</div>';
        timelineHtml += b.unready.map(function (m) { return unreadyMedHtml(m, b.mealKey); }).join('');
      }
      if (b.obs.length) {
        timelineHtml += '<div class="group-label">身体反应</div>';
        timelineHtml += b.obs.map(obsEventHtml).join('');
      }
      html += '<div class="timeline">' + timelineHtml + '</div>';
    });

    const looseObs = state.observations.filter(function (o) { return o.date === selectedDate && (!o.mealKey || !MEALS.some(function (m) { return m.key === o.mealKey; })); })
      .sort(function (a, b) { return a.time.localeCompare(b.time); });
    if (looseObs.length) {
      html += '<div class="slot-header"><span class="slot-title">当日其他身体反应</span></div>';
      html += '<div class="timeline">' + looseObs.map(obsEventHtml).join('') + '</div>';
    }
    document.getElementById('timeline').innerHTML = html;
  }

  function dayLines(dateStr, indent) {
    const lines = [];
    buildDayBlocks(dateStr).forEach(function (b) {
      lines.push(indent + '【' + b.mealName + '】用餐 ' + (b.anchor ? b.anchor.time : '待记录'));
      if (b.before.length) {
        lines.push(indent + '  饭前：');
        b.before.forEach(function (item) {
          const t = doseText(item.med) ? ' ' + doseText(item.med) : '';
          lines.push(indent + '    ' + (item.time || '待计算') + '  ' + item.med.name + t + '（' + ruleShort(item.med) + '）');
        });
      }
      if (b.after.length) {
        lines.push(indent + '  饭后：');
        b.after.forEach(function (item) {
          const t = doseText(item.med) ? ' ' + doseText(item.med) : '';
          lines.push(indent + '    ' + (item.time || '待计算') + '  ' + item.med.name + t + '（' + ruleShort(item.med) + '）');
        });
      }
    });
    return lines;
  }

  function renderUpcoming() {
    let html = '<h3 class="section-title">未来安排 <span>记录当天用餐时间后自动显示</span></h3>';
    const start = selectedDate >= END_DATE ? null : addDays(selectedDate, 1);
    if (!start) { html += '<div class="empty">之后没有更多安排</div>'; }
    else {
      for (let i = 0; i < 2; i++) {
        const date = addDays(start, i);
        if (date > END_DATE) break;
        const lines = dayLines(date, '');
        html += '<div class="upcoming-day"><div class="upcoming-date">' + dateLabel(date) + '</div>';
        html += lines.length ? lines.map(function (l) {
          return '<div class="upcoming-row">' + esc(l) + '</div>';
        }).join('') : '<div class="empty">暂无安排</div>';
        html += '</div>';
      }
    }
    document.getElementById('upcoming').innerHTML = html;
  }

  function buildReminderText(dateStr) {
    return ['你该吃药啦'].concat(dayLines(dateStr, '')).join('\n');
  }
  function renderRemindCard() {
    const text = buildReminderText(selectedDate);
    document.getElementById('remindCard').innerHTML =
      '<h3 class="section-title">手机提醒文案 <span>标题填「你该吃药啦」</span></h3>' +
      '<div class="remind-text">' + esc(text) + '</div>' +
      '<div class="btn-row"><button class="btn ghost sm" data-act="copy-remind" data-date="' + selectedDate + '">复制文案</button>' +
      '<button class="btn ghost sm" data-act="open-remind">查看全部</button></div>';
  }

  function renderObservations() {
    const list = state.observations.slice().sort(function (a, b) {
      const sev = function (o) { return (o.severity === '重' ? 2 : (o.severity === '中' ? 1 : 0)); };
      if (sev(b) !== sev(a)) return sev(b) - sev(a);
      return (b.date + b.time).localeCompare(a.date + a.time);
    });
    let html = '<h3 class="section-title">身体反应记录 <span>共 ' + list.length + ' 条</span></h3>';
    if (!list.length) html += '<div class="empty">点勾吃药后可顺手记录排便、排尿颜色和不良反应</div>';
    else {
      html += '<div class="timeline">';
      list.slice(0, 30).forEach(function (o) { html += obsEventHtml(o); });
      html += '</div>';
      if (list.length > 30) html += '<div class="empty">仅显示最近 30 条，完整记录见导出文件</div>';
    }
    html += '<button class="btn ghost sm block" data-act="add-obs" style="margin-top:8px;">+ 记录身体反应</button>';
    document.getElementById('observations').innerHTML = html;
  }

  function renderAll() {
    renderProgress();
    renderTimeline();
    renderUpcoming();
    renderRemindCard();
    renderObservations();
    document.getElementById('topbarSub').textContent = START_DATE.replace(/-/g, '/') + ' 起 · 每天 2 时段 · 共 28 顿';
    save();
  }

  // ---------- 弹层 ----------
  function openModal(title, html) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    document.getElementById('modalBackdrop').hidden = false;
  }
  function closeModal() { document.getElementById('modalBackdrop').hidden = true; }

  function openMealModal(mealKey) {
    const anchor = getAnchor(selectedDate, mealKey);
    const src = anchor ? (anchor.source === 'actual' ? '已记录' : (anchor.source === 'derived' ? '由用药推算' : '参考餐时')) : '未记录';
    openModal('记录用餐时间 · ' + esc(mealName(mealKey)),
      '<div class="field"><label>' + esc(dateLabel(selectedDate)) + ' ' + esc(mealName(mealKey)) + ' · 当前' + src + (anchor ? ' ' + esc(anchor.time) : '') + '</label>' +
      '<div class="input-inline"><input class="input" type="time" id="mealTimeInput" value="' + (anchor ? esc(anchor.time) : nowTime()) + '"><span class="unit">记录后自动重算本餐全部用药时刻</span></div></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-meal" data-meal="' + mealKey + '">保存并重算</button></div>');
  }

  function openDrugTimeModal(mealKey, medId) {
    const readyMeds = activeMedsForMeal(mealKey).filter(ruleReady);
    if (!readyMeds.length) {
      openModal('记录用药时间 · ' + esc(mealName(mealKey)),
        '<div class="field"><label>这一餐还没有配置好饭前/饭后规则的药，请先到「药品设置」补齐规则，再回来按用药时间推算。</label></div>' +
        '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="open-meds">去药品设置</button></div>');
      return;
    }
    const med = (medId && readyMeds.find(function (m) { return m.id === medId; })) || readyMeds[0];
    const p = plannedTime(selectedDate, mealKey, med) || nowTime();
    const inverse = shiftMinutes(p, -medOffset(med));
    openModal('按用药时间推算 · ' + esc(mealName(mealKey)),
      '<div class="field"><label>① 选哪副药</label><select class="select" id="drugTimeMed">' +
      readyMeds.map(function (m) {
        return '<option value="' + esc(m.id) + '"' + (m.id === med.id ? ' selected' : '') + '>' + esc(m.name) + (doseText(m) ? ' ' + esc(doseText(m)) : '') + '（' + ruleShort(m) + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>② 实际几点吃的？输入后反推本餐用餐时间，并算出其余药的时刻</label>' +
      '<input class="input" type="time" id="drugTimeInput" value="' + esc(p) + '"></div>' +
      '<div class="field"><label>推算依据</label><div class="remind-text" id="inverseHint" data-meal="' + mealKey + '">所选药品为' + (med.timing === 'before' ? '饭前' : '饭后') + ' ' + med.minutes + 'min，按 ' + esc(p) + ' 反推' + esc(mealName(mealKey)) + '时间：' + esc(inverse) + '</div></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-drugtime" data-meal="' + mealKey + '">保存并标记已服</button></div>');
  }

  function updateInverseHint() {
    const hint = document.getElementById('inverseHint');
    const sel = document.getElementById('drugTimeMed');
    const timeInput = document.getElementById('drugTimeInput');
    if (!hint || !sel || !timeInput) return;
    const med = state.meds.find(function (m) { return m.id === sel.value; });
    const v = timeInput.value;
    if (!med || !v || medOffset(med) === null) {
      hint.textContent = '选择药品并输入服药时间后，自动显示反推结果';
      return;
    }
    const derived = shiftMinutes(v, -medOffset(med));
    hint.textContent = '所选药品为' + (med.timing === 'before' ? '饭前' : '饭后') + ' ' + med.minutes +
      'min，按 ' + v + ' 反推' + mealName(hint.dataset.meal) + '时间：' + derived;
  }

  function renderMedsModal(editId) {
    window._form = window._form || { meals: [], timing: '' };
    const editMed = editId ? state.meds.find(function (m) { return m.id === editId; }) : null;
    let html = '<h3 class="section-title">药品列表 <span>' + state.meds.length + ' 副</span></h3>';
    if (!state.meds.length) html += '<div class="empty">还没有药品，在下方添加</div>';
    state.meds.forEach(function (m) {
      const qty = doseText(m) ? ' · 每次 ' + esc(doseText(m)) : '';
      html += '<div class="med-item ' + (m.enabled === false ? 'switch-off' : '') + '">' +
        '<div><div class="med-name">' + esc(m.name) + '</div><div class="med-rule">' + esc(ruleFull(m)) + qty + '</div></div>' +
        '<div class="med-actions">' +
        '<button class="mini-btn" data-act="edit-med" data-med="' + esc(m.id) + '">编辑</button>' +
        '<button class="mini-btn" data-act="toggle-med" data-med="' + esc(m.id) + '">' + (m.enabled === false ? '启用' : '停用') + '</button>' +
        '<button class="mini-btn" data-act="del-med" data-med="' + esc(m.id) + '">删除</button>' +
        '</div></div>';
    });

    const f = editMed ? { meals: (editMed.meals || []).slice(), timing: editMed.timing || '' } : window._form;
    html += '<div style="border-top:1px solid var(--line);margin:16px 0;padding-top:16px;">' +
      '<h3 class="section-title">' + (editMed ? '编辑药品' : '添加药品') + '</h3>' +
      '<div class="field"><label>药名</label><input class="input" id="newMedName" placeholder="输入药名" value="' + (editMed ? esc(editMed.name) : '') + '"></div>' +
      '<div class="field"><label>每次用量（可选，可自己填数量和单位）</label>' +
      '<div class="row"><div><input class="input" type="number" id="newMedQty" min="0" step="0.5" placeholder="数量，如 1 / 2" value="' + (editMed ? esc(editMed.doseQty) : '') + '"></div>' +
      '<div><input class="input" id="newMedUnit" placeholder="单位，如 粒 / 袋" value="' + (editMed ? esc(editMed.doseUnit) : '') + '"></div></div>' +
      '<div class="chips" style="margin-top:7px;">' + UNIT_CHIPS.map(function (u) {
        return '<button class="chip" data-act="pick-unit" data-val="' + u + '">' + u + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label>关联餐次（可多选，同一副药可同时选多餐）</label>' +
      '<div class="chips">' + MEALS.map(function (m) {
        return '<button class="chip ' + (f.meals.indexOf(m.key) >= 0 ? 'active' : '') + '" data-act="pick-meal" data-val="' + m.key + '">' + m.name + '</button>';
      }).join('') + '</div>' +
      '<div class="chips" style="margin-top:7px;">' + FREQ_PRESETS.map(function (p) {
        return '<button class="chip" data-act="freq-preset" data-val="' + p.meals.join(',') + '">' + p.label + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label>饭前 / 饭后</label><div class="row">' +
      '<button class="chip ' + (f.timing === 'before' ? 'active' : '') + '" data-act="pick-timing" data-val="before">饭前</button>' +
      '<button class="chip ' + (f.timing === 'after' ? 'active' : '') + '" data-act="pick-timing" data-val="after">饭后</button></div></div>' +
      '<div class="field"><label>多久（分钟）</label>' +
      '<div class="chips" style="margin-bottom:8px;">' + ['30', '60', '150'].map(function (v) {
        return '<button class="chip" data-act="pick-min" data-val="' + v + '">' + (Number(v) >= 60 ? (Number(v) / 60) + 'h' : v + 'min') + '</button>';
      }).join('') + '</div><div class="input-inline"><input class="input" type="number" id="newMedMin" min="0" max="600" placeholder="分钟数" value="' + (editMed && editMed.minutes != null ? esc(editMed.minutes) : '') + '"><span class="unit">min</span></div></div>' +
      '<div class="btn-row">' + (editMed ? '<button class="btn ghost" data-act="cancel-edit">取消编辑</button>' : '') +
      '<button class="btn" data-act="' + (editMed ? 'update-med' : 'add-med') + '" ' + (editMed ? 'data-med="' + esc(editMed.id) + '"' : '') + '>' + (editMed ? '保存修改' : '保存药品') + '</button></div></div>' +
      '<div style="border-top:1px solid var(--line);margin:16px 0;padding-top:16px;">' +
      '<h3 class="section-title">每日参考餐时 <span>可选，留空则不显示预计时间</span></h3>' +
      '<div class="chips">' + MEALS.map(function (m) {
        return '<div style="width:calc(50% - 4px);"><label style="font-size:12px;color:var(--muted);">' + m.name + '</label>' +
          '<input class="input" type="time" data-def-meal="' + m.key + '" value="' + esc((state.defaultMeals && state.defaultMeals[m.key]) || '') + '"></div>';
      }).join('') + '</div>' +
      '<button class="btn ghost sm block" data-act="save-defaults" style="margin-top:10px;">保存参考餐时</button></div>';
    openModal('药品设置', html);
    if (editMed) window._form = { meals: (editMed.meals || []).slice(), timing: editMed.timing || '' };
  }

  function openObsModal(mealKey, medId) {
    window._obs = { type: 'poop', mealKey: mealKey || null, medId: medId || null, color: POOP_COLORS[0].name, features: [], severity: '轻' };
    renderObsForm();
  }
  function renderObsForm() {
    const o = window._obs;
    const colors = o.type === 'poop' ? POOP_COLORS : (o.type === 'pee' ? PEE_COLORS : null);
    const features = o.type === 'poop' ? POOP_FEATURES : (o.type === 'pee' ? PEE_FEATURES : REACTION_TAGS);
    let html = '<div class="tabs">' +
      '<button class="tab ' + (o.type === 'poop' ? 'active' : '') + '" data-act="obs-type" data-val="poop">排便</button>' +
      '<button class="tab ' + (o.type === 'pee' ? 'active' : '') + '" data-act="obs-type" data-val="pee">排尿</button>' +
      '<button class="tab ' + (o.type === 'reaction' ? 'active' : '') + '" data-act="obs-type" data-val="reaction">不良反应</button></div>';
    html += '<div class="field"><label>时间</label><input class="input" type="time" id="obsTime" value="' + nowTime() + '"></div>';
    if (colors) {
      html += '<div class="field"><label>颜色</label><div class="swatches">' +
        colors.map(function (c) {
          return '<button class="swatch ' + (o.color === c.name ? 'active' : '') + '" data-act="obs-color" data-val="' + esc(c.name) + '" style="background:' + c.hex + '" title="' + esc(c.name) + '"></button>';
        }).join('') + '</div><div class="swatch-name">已选：' + esc(o.color) + '</div></div>';
    }
    if (o.type === 'reaction') {
      html += '<div class="field"><label>程度</label><div class="chips">' +
        SEVERITIES.map(function (s) { return '<button class="chip ' + (o.severity === s ? 'active' : '') + '" data-act="obs-sev" data-val="' + s + '">' + s + '</button>'; }).join('') + '</div></div>';
    }
    html += '<div class="field"><label>' + (o.type === 'reaction' ? '症状多选' : '特征多选') + '</label><div class="chips">' +
      features.map(function (f) { return '<button class="chip ' + (o.features.indexOf(f) >= 0 ? 'active' : '') + '" data-act="obs-feat" data-val="' + esc(f) + '">' + esc(f) + '</button>'; }).join('') + '</div></div>';
    html += '<div class="field"><label>备注（可选）</label><input class="input" id="obsNote" placeholder="补充说明"></div>';
    html += '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-obs">保存记录</button></div>';
    openModal('记录身体反应', html);
  }

  function openDataModal() {
    let html = '<h3 class="section-title">本地数据 <span>仅保存在这台手机</span></h3>' +
      '<div class="remind-text">已坚持 ' + state.completedDoses.length + ' / 28 顿\n药品 ' + state.meds.length + ' 副\n身体反应 ' + state.observations.length + ' 条\n疗程起始 ' + START_DATE + '</div>' +
      '<div class="btn-row"><button class="btn" data-act="export">导出 JSON 备份</button><button class="btn ghost" data-act="import">导入恢复</button></div>' +
      '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      '<div style="border-top:1px solid var(--line);margin:16px 0;padding-top:12px;">' +
      '<button class="btn danger sm block" data-act="reset">清空全部数据</button></div>';
    openModal('数据备份', html);
  }
  function openRemindModal() {
    let html = '<div class="field"><label>把手机「提醒事项 / 闹钟」标题设为「你该吃药啦」，时间按下面安排</label>' +
      '<div class="remind-text">' + esc(buildReminderText(selectedDate)) + '</div></div>' +
      '<button class="btn block" data-act="copy-remind" data-date="' + selectedDate + '">复制文案</button>';
    openModal('提醒文案', html);
  }

  // ---------- 动作 ----------
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制'); }, function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('已复制'); } catch (e) { toast('复制失败，请手动选择'); }
    document.body.removeChild(ta);
  }

  document.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-act], [data-dose], #btnMeds, #btnData, #btnRemind, #btnPrevDay, #btnNextDay, #btnCloseModal');
    if (!btn) {
      if (e.target.id === 'modalBackdrop') closeModal();
      return;
    }
    if (btn.id === 'btnCloseModal' || e.target.id === 'modalBackdrop') { closeModal(); return; }
    if (btn.id === 'btnMeds') { renderMedsModal(); return; }
    if (btn.id === 'btnData') { openDataModal(); return; }
    if (btn.id === 'btnRemind') { openRemindModal(); return; }
    if (btn.id === 'btnPrevDay') { selectedDate = clampDate(addDays(selectedDate, -1)); renderAll(); return; }
    if (btn.id === 'btnNextDay') { selectedDate = clampDate(addDays(selectedDate, 1)); renderAll(); return; }

    if (btn.dataset.dose && !btn.dataset.act) {
      selectedDate = doseInfo(Number(btn.dataset.dose)).date;
      renderAll();
      window.scrollTo({ top: 180, behavior: 'smooth' });
      return;
    }

    const act = btn.dataset.act;
    const mealKey = btn.dataset.meal;
    const medId = btn.dataset.med;

    if (act === 'close') { closeModal(); return; }
    if (act === 'open-meds') { renderMedsModal(); return; }
    if (act === 'open-remind') { openRemindModal(); return; }
    if (act === 'copy-remind') { copyText(buildReminderText(btn.dataset.date || selectedDate)); return; }

    if (act === 'check') {
      const key = checkKey(selectedDate, mealKey, medId);
      if (state.checks[key] && state.checks[key].status === 'done') {
        delete state.checks[key];
        syncDateCompletion(selectedDate);
        renderAll();
      } else {
        const med = state.meds.find(function (m) { return m.id === medId; });
        state.checks[key] = { status: 'done', actualAt: nowTime(), plannedAt: plannedTime(selectedDate, mealKey, med) };
        syncDateCompletion(selectedDate);
        renderAll();
        openObsModal(mealKey, medId);
      }
      return;
    }
    if (act === 'skip') {
      state.checks[checkKey(selectedDate, mealKey, medId)] = { status: 'skipped', actualAt: nowTime() };
      syncDateCompletion(selectedDate);
      renderAll();
      return;
    }
    if (act === 'meal') { openMealModal(mealKey); return; }
    if (act === 'drugtime') { openDrugTimeModal(mealKey, medId); return; }
    if (act === 'save-meal') {
      const v = document.getElementById('mealTimeInput').value;
      if (!v) { toast('请先填写用餐时间'); return; }
      if (!state.mealTimes[selectedDate]) state.mealTimes[selectedDate] = {};
      state.mealTimes[selectedDate][mealKey] = { time: v, source: 'actual' };
      closeModal(); renderAll(); toast('已重算本餐用药时间');
      return;
    }
    if (act === 'save-drugtime') {
      const v = document.getElementById('drugTimeInput').value;
      const sel = document.getElementById('drugTimeMed');
      const chosenId = sel ? sel.value : medId;
      const med = state.meds.find(function (m) { return m.id === chosenId; });
      if (!v || !med || !ruleReady(med)) { toast('请先选择药品并填写服药时间'); return; }
      const derived = shiftMinutes(v, -medOffset(med));
      if (!state.mealTimes[selectedDate]) state.mealTimes[selectedDate] = {};
      state.mealTimes[selectedDate][mealKey] = { time: derived, source: 'derived' };
      state.checks[checkKey(selectedDate, mealKey, med.id)] = { status: 'done', actualAt: v, plannedAt: v };
      syncDateCompletion(selectedDate);
      closeModal(); renderAll(); toast('已按用药时间反推并标记已服');
      return;
    }

    if (act === 'pick-meal') {
      const k = btn.dataset.val;
      const arr = window._form.meals;
      const idx = arr.indexOf(k);
      if (idx >= 0) arr.splice(idx, 1); else arr.push(k);
      btn.classList.toggle('active', arr.indexOf(k) >= 0);
      return;
    }
    if (act === 'freq-preset') {
      const arr = btn.dataset.val.split(',');
      window._form.meals = arr.slice();
      document.querySelectorAll('[data-act="pick-meal"]').forEach(function (c) {
        c.classList.toggle('active', arr.indexOf(c.dataset.val) >= 0);
      });
      return;
    }
    if (act === 'pick-timing' || act === 'pick-min' || act === 'pick-unit') {
      btn.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      btn.classList.add('active');
      if (act === 'pick-min') document.getElementById('newMedMin').value = btn.dataset.val;
      else if (act === 'pick-unit') document.getElementById('newMedUnit').value = btn.dataset.val;
      else window._form.timing = btn.dataset.val;
      return;
    }
    if (act === 'edit-med') { renderMedsModal(medId); return; }
    if (act === 'cancel-edit') { renderMedsModal(); return; }
    if (act === 'add-med' || act === 'update-med') {
      const name = document.getElementById('newMedName').value.trim();
      const qty = document.getElementById('newMedQty').value.trim();
      const unit = document.getElementById('newMedUnit').value.trim();
      const minVal = document.getElementById('newMedMin').value.trim();
      const mins = minVal === '' ? null : Number(minVal);
      if (!name) { toast('请输入药名'); return; }
      if (mins !== null && (isNaN(mins) || mins < 0)) { toast('请输入正确的分钟数'); return; }
      if (!window._form.meals.length) { toast('请至少选择一餐'); return; }
      const data = {
        name: name, meals: window._form.meals.slice(),
        timing: mins !== null ? window._form.timing : '',
        minutes: mins, doseQty: qty, doseUnit: unit
      };
      if (act === 'update-med') {
        const m = state.meds.find(function (x) { return x.id === medId; });
        if (m) Object.assign(m, data);
      } else {
        state.meds.push(Object.assign({ id: uid(), enabled: true }, data));
      }
      window._form = { meals: [], timing: '' };
      save(); renderMedsModal(); renderAll(); toast(act === 'update-med' ? '已保存修改' : '已添加：' + name);
      return;
    }
    if (act === 'toggle-med') {
      const m = state.meds.find(function (x) { return x.id === medId; });
      if (m) { m.enabled = m.enabled === false; save(); renderMedsModal(); renderAll(); }
      return;
    }
    if (act === 'del-med') {
      state.meds = state.meds.filter(function (x) { return x.id !== medId; });
      save(); renderMedsModal(); renderAll();
      return;
    }
    if (act === 'save-defaults') {
      document.querySelectorAll('[data-def-meal]').forEach(function (inp) {
        state.defaultMeals[inp.dataset.defMeal] = inp.value;
      });
      save(); renderAll(); toast('已保存参考餐时');
      return;
    }

    if (act === 'add-obs') { openObsModal(null, null); return; }
    if (act === 'obs-type') {
      window._obs.type = btn.dataset.val;
      window._obs.color = btn.dataset.val === 'poop' ? POOP_COLORS[0].name : (btn.dataset.val === 'pee' ? PEE_COLORS[0].name : '');
      window._obs.features = [];
      renderObsForm(); return;
    }
    if (act === 'obs-color') { window._obs.color = btn.dataset.val; renderObsForm(); return; }
    if (act === 'obs-sev') { window._obs.severity = btn.dataset.val; renderObsForm(); return; }
    if (act === 'obs-feat') {
      const f = btn.dataset.val;
      const arr = window._obs.features;
      const i = arr.indexOf(f);
      if (i >= 0) arr.splice(i, 1); else arr.push(f);
      renderObsForm(); return;
    }
    if (act === 'save-obs') {
      const o = window._obs;
      const med = o.medId ? state.meds.find(function (m) { return m.id === o.medId; }) : null;
      state.observations.push({
        id: uid(), date: selectedDate, mealKey: o.mealKey, medId: o.medId, medName: med ? med.name : '',
        type: o.type, time: document.getElementById('obsTime').value || nowTime(),
        color: o.type === 'reaction' ? '' : o.color,
        features: o.features, severity: o.type === 'reaction' ? o.severity : '',
        note: document.getElementById('obsNote').value.trim(), createdAt: new Date().toISOString()
      });
      save(); closeModal(); renderAll(); toast('已记录');
      return;
    }

    if (act === 'export') {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'Medication-Guide-' + todayStr() + '.json';
      a.click();
      URL.revokeObjectURL(a.href);
      toast('已导出备份');
      return;
    }
    if (act === 'import') { document.getElementById('importFile').click(); return; }
    if (act === 'reset') {
      if (window.confirm('确定清空全部用药、打卡和身体反应记录？建议先导出备份。')) {
        state = defaultState(); save(); closeModal(); renderAll(); toast('已清空');
      }
      return;
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target.id === 'drugTimeMed' || e.target.id === 'drugTimeInput') updateInverseHint();
    if (e.target.id === 'importFile') {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const obj = JSON.parse(reader.result);
          if (!obj || !Array.isArray(obj.meds)) throw new Error('格式不符');
          state = migrateState(obj);
          save(); closeModal(); renderAll(); toast('已恢复备份');
        } catch (err) { toast('导入失败：文件格式不正确'); }
      };
      reader.readAsText(file);
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'drugTimeMed' || e.target.id === 'drugTimeInput') updateInverseHint();
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  renderAll();
})();
