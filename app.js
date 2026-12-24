(function () {
  'use strict';

  const STORAGE_KEY = 'medtrack_v1';
  const START_DATE = '2026-12-23';
  const TOTAL_DOSES = 28;
  const STATE_VERSION = 2;
  const SLOT_NAMES = { 1: '第 1 顿', 2: '第 2 顿' };
  const PRESET_MEDS = ['呋喃唑酮片', '利福昔明干混悬剂', '富马酸伏诺拉生片', '枸橼酸铋钾胶囊', '复方消化酶胶囊'];
  const UNIT_CHIPS = ['片', '粒', '袋', '包', '支', 'ml'];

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

  // ---------- 日期与时间工具 ----------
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

  // ---------- 疗程映射 ----------
  // 第 1 顿 = 2026-12-23 晚（已服），第 2 顿 = 12-24 早，第 3 顿 = 12-24 晚 ...
  function doseInfo(n) {
    const idx = n - 1;
    const dayOffset = Math.floor((idx + 1) / 2);
    const slot = idx % 2 === 0 ? 2 : 1;
    return { dose: n, date: addDays(START_DATE, dayOffset), slot: slot };
  }
  const END_DATE = doseInfo(TOTAL_DOSES).date;
  function dosesOnDate(dateStr) {
    const res = [];
    for (let n = 1; n <= TOTAL_DOSES; n++) {
      if (doseInfo(n).date === dateStr) res.push(n);
    }
    return res.sort(function (a, b) { return doseInfo(a).slot - doseInfo(b).slot; });
  }
  function clampDate(dateStr) {
    if (dateStr < START_DATE) return START_DATE;
    if (dateStr > END_DATE) return END_DATE;
    return dateStr;
  }

  // ---------- 状态 ----------
  function makePresetMeds() {
    return PRESET_MEDS.map(function (name, i) {
      return {
        id: 'preset' + (i + 1),
        name: name,
        slot: 1,
        timing: '',
        minutes: null,
        doseQty: '',
        doseUnit: '',
        enabled: true
      };
    });
  }
  function defaultState() {
    return {
      version: STATE_VERSION,
      startDate: START_DATE,
      totalDoses: TOTAL_DOSES,
      defaultMeals: { 1: '', 2: '' },
      meds: makePresetMeds(),
      slots: {},
      checks: {},
      observations: [],
      completedDoses: [1]
    };
  }
  function normalizeMed(m) {
    return Object.assign({ slot: 1, timing: '', minutes: null, doseQty: '', doseUnit: '', enabled: true }, m);
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      const merged = Object.assign(base, parsed);
      const isOld = !parsed.version || parsed.version < 2;
      merged.meds = (Array.isArray(parsed.meds) && (parsed.meds.length || !isOld))
        ? parsed.meds.map(normalizeMed) : makePresetMeds();
      // v1 写死的 07:30 / 18:30 不再作为默认预计餐时
      if (isOld) merged.defaultMeals = { 1: '', 2: '' };
      return merged;
    } catch (e) {
      return defaultState();
    }
  }
  let state = loadState();
  let selectedDate = clampDate(todayStr());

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
  function ruleReady(med) { return medOffset(med) !== null; }
  function getAnchor(dose) {
    const s = state.slots[dose] || {};
    if (s.mealActual) return { time: s.mealActual, source: 'actual' };
    if (s.mealDerived) return { time: s.mealDerived, source: 'derived' };
    const slot = doseInfo(dose).slot;
    const planned = state.defaultMeals && state.defaultMeals[slot];
    if (planned) return { time: planned, source: 'planned' };
    return null;
  }
  function plannedTime(dose, med) {
    const anchor = getAnchor(dose);
    const off = medOffset(med);
    if (!anchor || off === null) return null;
    return shiftMinutes(anchor.time, off);
  }
  function activeMedsForDose(dose) {
    const slot = doseInfo(dose).slot;
    return state.meds.filter(function (m) { return m.enabled !== false && Number(m.slot) === slot; });
  }
  function doseText(med) {
    return [med.doseQty != null && med.doseQty !== '' ? String(med.doseQty) : '', med.doseUnit || ''].join('');
  }
  function ruleShort(med) {
    const off = medOffset(med);
    if (off === null) return '';
    return (med.timing === 'before' ? '-' : '+') + med.minutes + 'min';
  }
  function checkKey(dose, medId) { return dose + ':' + medId; }
  function getCheck(dose, medId) { return state.checks[checkKey(dose, medId)]; }
  function isDoseDone(dose) {
    if (dose === 1 || state.completedDoses.indexOf(dose) >= 0) return true;
    const meds = activeMedsForDose(dose).filter(ruleReady);
    return meds.length > 0 && meds.every(function (m) {
      const c = getCheck(dose, m.id);
      return c && (c.status === 'done' || c.status === 'skipped');
    });
  }
  function syncDoseCompletion(dose) {
    if (dose === 1) return;
    const meds = activeMedsForDose(dose).filter(ruleReady);
    const complete = meds.length > 0 && meds.every(function (m) {
      const c = getCheck(dose, m.id);
      return c && (c.status === 'done' || c.status === 'skipped');
    });
    const idx = state.completedDoses.indexOf(dose);
    if (complete && idx < 0) state.completedDoses.push(dose);
    else if (!complete && idx >= 0) state.completedDoses.splice(idx, 1);
  }
  function isFlagged(dose) {
    return state.observations.some(function (o) {
      return o.dose === dose && (o.type === 'reaction' || o.severity === '中' || o.severity === '重');
    });
  }
  function buildEvents(dateStr) {
    const evs = [];
    dosesOnDate(dateStr).forEach(function (dose) {
      const anchor = getAnchor(dose);
      const slot = doseInfo(dose).slot;
      evs.push({
        kind: 'meal', dose: dose, slot: slot,
        time: anchor ? anchor.time : '',
        sortKey: anchor ? anchor.time : '00:00',
        source: anchor ? anchor.source : 'none'
      });
      activeMedsForDose(dose).forEach(function (med) {
        const p = plannedTime(dose, med);
        const ready = ruleReady(med);
        evs.push({
          kind: 'med', dose: dose, med: med,
          time: p || '',
          sortKey: p ? p : (ready ? '98:00' : '99:00'),
          check: getCheck(dose, med.id)
        });
      });
    });
    state.observations.forEach(function (o) {
      if (o.date === dateStr) evs.push({ kind: 'obs', obs: o, time: o.time, sortKey: o.time });
    });
    evs.sort(function (a, b) { return a.sortKey.localeCompare(b.sortKey); });
    return evs;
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
        html += '<button class="' + cls.join(' ') + '" data-dose="' + n + '" aria-label="第 ' + n + ' 顿，' + (isDoseDone(n) ? '已完成' : '未完成') + '" title="第 ' + n + ' 顿 · ' + info.date + ' ' + SLOT_NAMES[info.slot] + '"></button>';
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
    document.getElementById('missedStat').textContent = missed > 0 ? ('已过顿数未服 ' + missed + ' 顿') : '一天两顿 · 坚持中';
  }

  function eventHtml(ev) {
    if (ev.kind === 'meal') {
      const info = doseInfo(ev.dose);
      let tag = '', meta = '';
      if (ev.source === 'actual') { tag = '<span class="tag">已记录</span>'; }
      else if (ev.source === 'derived') { tag = '<span class="tag">由用药时间推算</span>'; }
      else if (ev.source === 'planned') { tag = '<span class="tag">参考餐时</span>'; }
      else { tag = '<span class="tag warn">待记录</span>'; meta = '记录用餐时间后自动推算本顿全部用药'; }
      const time = ev.time ? esc(ev.time) : '待记录';
      return '<div class="event meal">' +
        '<div class="event-time">' + time + '</div>' +
        '<div class="event-body"><div class="event-main">用餐 · ' + SLOT_NAMES[ev.slot] + tag + '</div>' +
        '<div class="event-meta">' + (meta || ('第 ' + ev.dose + ' / 28 顿 · ' + esc(info.date))) + '</div></div>' +
        '<div class="event-actions"><button class="mini-btn" data-act="meal" data-dose="' + ev.dose + '">' + (ev.time ? '改时间' : '记录吃饭') + '</button></div>' +
        '</div>';
    }
    if (ev.kind === 'med') {
      const med = ev.med;
      const check = ev.check;
      const done = check && check.status === 'done';
      const skipped = check && check.status === 'skipped';
      const info = doseInfo(ev.dose);
      const isPast = info.date < todayStr() || (info.date === todayStr() && ev.time && ev.time < nowTime());
      const cls = ['event'];
      if (done) cls.push('done');
      if (!done && !skipped && isPast) cls.push('missed');
      const doseLabel = doseText(med) ? '<span class="tag">' + esc(doseText(med)) + '</span>' : '';
      const rule = ruleShort(med);
      const ruleLabel = rule ? '<span class="tag">' + rule + '</span>' : '<span class="tag warn">待设规则</span>';
      const statusText = done ? ('已服 ' + (check.actualAt || '')) : (skipped ? '已跳过' :
        (!ev.time ? (rule ? '记录用餐后自动计算' : '请先补充服用规则') :
          (!isPast ? '未到' : (info.date < todayStr() ? '漏服' : '待服'))));
      return '<div class="' + cls.join(' ') + '">' +
        '<div class="event-time">' + (ev.time ? esc(ev.time) : '待计算') + '</div>' +
        '<div class="event-body"><div class="event-main">' + esc(med.name) + doseLabel + ruleLabel + '</div>' +
        '<div class="event-meta">第 ' + ev.dose + ' / 28 顿 · ' + statusText + '</div></div>' +
        '<div class="event-actions">' +
        '<button class="check-btn ' + (done ? 'checked' : '') + '" data-act="check" data-dose="' + ev.dose + '" data-med="' + esc(med.id) + '" aria-label="标记已服">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg></button>' +
        '<button class="mini-btn" data-act="drugtime" data-dose="' + ev.dose + '" data-med="' + esc(med.id) + '">记时间</button>' +
        (!done && !skipped ? '<button class="mini-btn" data-act="skip" data-dose="' + ev.dose + '" data-med="' + esc(med.id) + '">跳过</button>' : '') +
        '</div></div>';
    }
    const o = ev.obs;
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
    const doses = dosesOnDate(selectedDate);
    document.getElementById('dateTitle').textContent = dateLabel(selectedDate);
    const doseRange = doses.length ? ('第 ' + doses[0] + '–' + doses[doses.length - 1] + ' / 28 顿') : '疗程外';
    document.getElementById('dateSub').textContent = doseRange;
    document.getElementById('btnPrevDay').disabled = selectedDate <= START_DATE;
    document.getElementById('btnNextDay').disabled = selectedDate >= END_DATE;

    const events = buildEvents(selectedDate);
    const unready = state.meds.filter(function (m) { return m.enabled !== false && !ruleReady(m); });
    let html = '';
    if (unready.length) {
      html += '<div class="card" style="border-color:var(--red-line);background:var(--red-soft);padding:10px 12px;">' +
        '<div style="font-size:12px;color:var(--red-deep);">有 ' + unready.length + ' 副药待补用量和服用规则：' + esc(unready.map(function (m) { return m.name; }).join('、')) + '</div>' +
        '<button class="mini-btn" data-act="open-meds" style="margin-top:7px;">去药品设置补充</button></div>';
    }
    doses.forEach(function (dose) {
      const slot = doseInfo(dose).slot;
      const complete = isDoseDone(dose);
      const meds = activeMedsForDose(dose).filter(ruleReady);
      const doneCount = meds.filter(function (m) { const c = getCheck(dose, m.id); return c && c.status === 'done'; }).length;
      const anchor = getAnchor(dose);
      let statusText = '';
      if (complete) statusText = '已坚持 ✓';
      else if (!meds.length) statusText = '待补规则';
      else if (!anchor) statusText = '待记录用餐';
      else statusText = '已服 ' + doneCount + ' / ' + meds.length;
      html += '<div class="slot-header"><span class="slot-title">第 ' + dose + ' / 28 顿 · ' + SLOT_NAMES[slot] + '</span>' +
        '<span class="slot-status ' + (complete ? 'complete' : '') + '">' + statusText + '</span></div>';
      html += '<div class="entry-row">' +
        '<button class="entry-btn" data-act="meal" data-dose="' + dose + '"><span class="entry-num">1</span>我知道几点吃饭</button>' +
        '<button class="entry-btn secondary" data-act="drugtime" data-dose="' + dose + '"><span class="entry-num">2</span>我记得第一副药时间</button>' +
        '</div>';
      const slotEvents = events.filter(function (e) {
        return e.kind === 'obs' ? (e.obs.dose === dose) : (e.dose === dose);
      });
      if (slotEvents.length) {
        html += '<div class="timeline">' + slotEvents.map(eventHtml).join('') + '</div>';
      } else {
        html += '<div class="empty">暂无安排</div>';
      }
    });
    document.getElementById('timeline').innerHTML = html;
  }

  function renderUpcoming() {
    let html = '<h3 class="section-title">未来安排 <span>记录当天用餐时间后自动显示</span></h3>';
    const start = selectedDate >= END_DATE ? null : addDays(selectedDate, 1);
    if (!start) { html += '<div class="empty">之后没有更多安排</div>'; }
    else {
      for (let i = 0; i < 2; i++) {
        const date = addDays(start, i);
        if (date > END_DATE) break;
        const doses = dosesOnDate(date);
        html += '<div class="upcoming-day"><div class="upcoming-date">' + dateLabel(date) + '</div>';
        doses.forEach(function (dose) {
          const anchor = getAnchor(dose);
          const meds = activeMedsForDose(dose).filter(ruleReady);
          html += '<div class="upcoming-row"><span><b>' + SLOT_NAMES[doseInfo(dose).slot] + '</b> 用餐 ' + (anchor ? esc(anchor.time) : '<i>待记录</i>') + '</span><span>第 ' + dose + ' 顿</span></div>';
          meds.forEach(function (med) {
            const p = plannedTime(dose, med);
            const rule = ruleShort(med);
            const t = doseText(med) ? ' ' + esc(doseText(med)) : '';
            html += '<div class="upcoming-row"><span>' + esc(med.name) + t + ' <span class="tag">' + rule + '</span></span><b>' + (p ? esc(p) : '待计算') + '</b></div>';
          });
        });
        html += '</div>';
      }
    }
    document.getElementById('upcoming').innerHTML = html;
  }

  function buildReminderText(dateStr) {
    const doses = dosesOnDate(dateStr);
    const lines = ['你该吃药啦'];
    let anyTime = false;
    doses.forEach(function (dose) {
      const anchor = getAnchor(dose);
      if (anchor) anyTime = true;
      lines.push('第 ' + dose + ' / 28 顿 · ' + SLOT_NAMES[doseInfo(dose).slot] + ' 用餐 ' + (anchor ? anchor.time : '待记录'));
      activeMedsForDose(dose).filter(ruleReady).forEach(function (med) {
        const p = plannedTime(dose, med);
        const t = doseText(med) ? ' ' + doseText(med) : '';
        lines.push('  ' + (p || '待计算') + '  ' + med.name + t + '（' + ruleShort(med) + '）');
      });
    });
    if (!anyTime) lines.push('\n（请先记录当天用餐时间或用药时间，再生成具体提醒时刻）');
    return lines.join('\n');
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
    if (!list.length) {
      html += '<div class="empty">点勾吃药后可顺手记录排便、排尿颜色和不良反应</div>';
    } else {
      html += '<div class="timeline">';
      list.slice(0, 30).forEach(function (o) { html += eventHtml({ kind: 'obs', obs: o, time: o.time }); });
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
    document.getElementById('topbarSub').textContent = START_DATE.replace(/-/g, '/') + ' 起 · 2 顿/天 · 共 28 顿';
  }

  // ---------- 弹层 ----------
  function openModal(title, html) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    document.getElementById('modalBackdrop').hidden = false;
  }
  function closeModal() { document.getElementById('modalBackdrop').hidden = true; }

  function openMealModal(dose) {
    const anchor = getAnchor(dose);
    const info = doseInfo(dose);
    const src = anchor ? (anchor.source === 'actual' ? '已记录' : (anchor.source === 'derived' ? '由用药推算' : '参考餐时')) : '未记录';
    openModal('记录用餐时间 · 第 ' + dose + ' 顿',
      '<div class="field"><label>' + esc(info.date) + ' ' + SLOT_NAMES[info.slot] + ' · 当前' + src + (anchor ? ' ' + esc(anchor.time) : '') + '</label>' +
      '<div class="input-inline"><input class="input" type="time" id="mealTimeInput" value="' + (anchor ? esc(anchor.time) : nowTime()) + '"><span class="unit">记录后自动重算本顿全部用药时刻</span></div></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-meal" data-dose="' + dose + '">保存并重算</button></div>');
  }

  function openDrugTimeModal(dose, medId) {
    const readyMeds = activeMedsForDose(dose).filter(ruleReady);
    if (!readyMeds.length) {
      openModal('记录用药时间 · 第 ' + dose + ' 顿',
        '<div class="field"><label>这一顿还没有配置了饭前/饭后规则的药，请先到「药品设置」补齐某一副药的规则，再回来按用药时间推算。</label></div>' +
        '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="open-meds">去药品设置</button></div>');
      return;
    }
    const med = (medId && readyMeds.find(function (m) { return m.id === medId; })) || readyMeds[0];
    const anchor = getAnchor(dose);
    const inverse = anchor ? shiftMinutes(anchor.time, -medOffset(med)) : '（尚未记录用餐时间）';
    const p = plannedTime(dose, med);
    openModal('按用药时间推算 · 第 ' + dose + ' 顿',
      '<div class="field"><label>① 选哪副药</label><select class="select" id="drugTimeMed">' +
      readyMeds.map(function (m) {
        return '<option value="' + esc(m.id) + '"' + (m.id === med.id ? ' selected' : '') + '>' + esc(m.name) + (doseText(m) ? ' ' + esc(doseText(m)) : '') + '（' + ruleShort(m) + '）</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>② 实际几点吃的？输入后反推本顿用餐时间，并算出其余药的时刻</label>' +
      '<input class="input" type="time" id="drugTimeInput" value="' + (p || nowTime()) + '"></div>' +
      '<div class="field"><label>推算依据</label><div class="remind-text">所选药品为' + (med.timing === 'before' ? '饭前' : '饭后') + ' ' + med.minutes + 'min，由此反推用餐时间：' + esc(inverse) + '</div></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-drugtime" data-dose="' + dose + '">保存并标记已服</button></div>');
  }

  function renderMedsModal(editId) {
    window._form = window._form || { slot: 1, timing: 'before' };
    const editMed = editId ? state.meds.find(function (m) { return m.id === editId; }) : null;
    let html = '<h3 class="section-title">药品列表 <span>' + state.meds.length + ' 副</span></h3>';
    if (!state.meds.length) html += '<div class="empty">还没有药品，在下方添加</div>';
    state.meds.forEach(function (m) {
      const rule = ruleReady(m) ? (SLOT_NAMES[Number(m.slot)] + ' · ' + (m.timing === 'before' ? '饭前 ' : '饭后 ') + m.minutes + 'min') : '待补服用规则';
      const qty = doseText(m) ? ' · 每次 ' + esc(doseText(m)) : '';
      html += '<div class="med-item ' + (m.enabled === false ? 'switch-off' : '') + '">' +
        '<div><div class="med-name">' + esc(m.name) + '</div><div class="med-rule">' + rule + qty + '</div></div>' +
        '<div class="med-actions">' +
        '<button class="mini-btn" data-act="edit-med" data-med="' + esc(m.id) + '">编辑</button>' +
        '<button class="mini-btn" data-act="toggle-med" data-med="' + esc(m.id) + '">' + (m.enabled === false ? '启用' : '停用') + '</button>' +
        '<button class="mini-btn" data-act="del-med" data-med="' + esc(m.id) + '">删除</button>' +
        '</div></div>';
    });

    const f = editMed ? { slot: Number(editMed.slot) || 1, timing: editMed.timing || '' } : window._form;
    html += '<div style="border-top:1px solid var(--line);margin:16px 0;padding-top:16px;">' +
      '<h3 class="section-title">' + (editMed ? '编辑药品' : '添加药品') + '</h3>' +
      '<div class="field"><label>药名</label><input class="input" id="newMedName" placeholder="输入药名" value="' + (editMed ? esc(editMed.name) : '') + '"></div>' +
      '<div class="field"><label>每次用量（可选，可自己填数量和单位）</label>' +
      '<div class="row"><div><input class="input" type="number" id="newMedQty" min="0" step="0.5" placeholder="数量，如 1 / 2" value="' + (editMed ? esc(editMed.doseQty) : '') + '"></div>' +
      '<div><input class="input" id="newMedUnit" placeholder="单位，如 粒 / 袋" value="' + (editMed ? esc(editMed.doseUnit) : '') + '"></div></div>' +
      '<div class="chips" style="margin-top:7px;">' + UNIT_CHIPS.map(function (u) {
        return '<button class="chip" data-act="pick-unit" data-val="' + u + '">' + u + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label>归属哪一顿</label><div class="row">' +
      '<button class="chip ' + (Number(f.slot) === 1 ? 'active' : '') + '" data-act="pick-slot" data-val="1">第 1 顿</button>' +
      '<button class="chip ' + (Number(f.slot) === 2 ? 'active' : '') + '" data-act="pick-slot" data-val="2">第 2 顿</button></div></div>' +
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
      '<div class="row"><div><label style="font-size:12px;color:var(--muted);">第 1 顿</label><input class="input" type="time" id="defMeal1" value="' + esc((state.defaultMeals && state.defaultMeals[1]) || '') + '"></div>' +
      '<div><label style="font-size:12px;color:var(--muted);">第 2 顿</label><input class="input" type="time" id="defMeal2" value="' + esc((state.defaultMeals && state.defaultMeals[2]) || '') + '"></div></div>' +
      '<button class="btn ghost sm block" data-act="save-defaults" style="margin-top:10px;">保存参考餐时</button></div>';
    openModal('药品设置', html);
    if (editMed) window._form = { slot: Number(editMed.slot) || 1, timing: editMed.timing || '' };
  }

  function openObsModal(dose, medId) {
    window._obs = { type: 'poop', dose: dose || null, medId: medId || null, color: POOP_COLORS[0].name, features: [], severity: '轻' };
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
    const dose = Number(btn.dataset.dose);
    const medId = btn.dataset.med;

    if (act === 'close') { closeModal(); return; }
    if (act === 'open-meds') { renderMedsModal(); return; }
    if (act === 'open-remind') { openRemindModal(); return; }
    if (act === 'copy-remind') { copyText(buildReminderText(btn.dataset.date || selectedDate)); return; }

    if (act === 'check') {
      const key = checkKey(dose, medId);
      if (state.checks[key] && state.checks[key].status === 'done') {
        delete state.checks[key];
        syncDoseCompletion(dose);
        save(); renderAll();
      } else {
        const med = state.meds.find(function (m) { return m.id === medId; });
        state.checks[key] = { status: 'done', actualAt: nowTime(), plannedAt: plannedTime(dose, med) };
        syncDoseCompletion(dose);
        save(); renderAll();
        openObsModal(dose, medId);
      }
      return;
    }
    if (act === 'skip') {
      state.checks[checkKey(dose, medId)] = { status: 'skipped', actualAt: nowTime() };
      syncDoseCompletion(dose);
      save(); renderAll();
      return;
    }
    if (act === 'meal') { openMealModal(dose); return; }
    if (act === 'drugtime') { openDrugTimeModal(dose, medId); return; }
    if (act === 'save-meal') {
      const v = document.getElementById('mealTimeInput').value;
      if (!v) return;
      state.slots[dose] = Object.assign({}, state.slots[dose], { mealActual: v, mealDerived: null });
      save(); closeModal(); renderAll(); toast('已重算本顿用药时间');
      return;
    }
    if (act === 'save-drugtime') {
      const v = document.getElementById('drugTimeInput').value;
      const sel = document.getElementById('drugTimeMed');
      const chosenId = sel ? sel.value : medId;
      const med = state.meds.find(function (m) { return m.id === chosenId; });
      if (!v || !med || !ruleReady(med)) return;
      const derived = shiftMinutes(v, -medOffset(med));
      state.slots[dose] = Object.assign({}, state.slots[dose], { mealActual: null, mealDerived: derived });
      state.checks[checkKey(dose, med.id)] = { status: 'done', actualAt: v, plannedAt: v };
      syncDoseCompletion(dose);
      save(); closeModal(); renderAll(); toast('已按用药时间反推并标记已服');
      return;
    }

    if (act === 'pick-slot' || act === 'pick-timing' || act === 'pick-min' || act === 'pick-unit') {
      btn.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      btn.classList.add('active');
      if (act === 'pick-min') document.getElementById('newMedMin').value = btn.dataset.val;
      else if (act === 'pick-unit') document.getElementById('newMedUnit').value = btn.dataset.val;
      else window._form[act === 'pick-slot' ? 'slot' : 'timing'] = act === 'pick-slot' ? Number(btn.dataset.val) : btn.dataset.val;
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
      const data = {
        name: name, slot: window._form.slot, timing: mins !== null ? window._form.timing : '',
        minutes: mins, doseQty: qty, doseUnit: unit
      };
      if (act === 'update-med') {
        const m = state.meds.find(function (x) { return x.id === medId; });
        if (m) Object.assign(m, data);
      } else {
        state.meds.push(Object.assign({ id: uid(), enabled: true }, data));
      }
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
      state.defaultMeals[1] = document.getElementById('defMeal1').value;
      state.defaultMeals[2] = document.getElementById('defMeal2').value;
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
      const date = o.dose ? doseInfo(o.dose).date : todayStr();
      state.observations.push({
        id: uid(), dose: o.dose, date: date, medId: o.medId, medName: med ? med.name : '',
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
    if (e.target.id === 'importFile') {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const obj = JSON.parse(reader.result);
          if (!obj || !Array.isArray(obj.meds)) throw new Error('格式不符');
          state = Object.assign(defaultState(), obj);
          state.meds = state.meds.map(normalizeMed);
          save(); closeModal(); renderAll(); toast('已恢复备份');
        } catch (err) { toast('导入失败：文件格式不正确'); }
      };
      reader.readAsText(file);
    }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  renderAll();
})();
