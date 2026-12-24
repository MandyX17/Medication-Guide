(function () {
  'use strict';

  const STORAGE_KEY = 'medtrack_v1';
  const START_DATE = '2026-12-23';
  const TOTAL_DOSES = 28;
  const SLOT_NAMES = { 1: '第 1 顿', 2: '第 2 顿' };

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
  function defaultState() {
    return {
      version: 1,
      startDate: START_DATE,
      totalDoses: TOTAL_DOSES,
      defaultMeals: { 1: '07:30', 2: '18:30' },
      meds: [],
      slots: {},
      checks: {},
      observations: [],
      completedDoses: [1]
    };
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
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
    return (med.timing === 'before' ? -1 : 1) * Math.max(0, Number(med.minutes) || 0);
  }
  function getAnchor(dose) {
    const s = state.slots[dose] || {};
    if (s.mealActual) return { time: s.mealActual, source: 'actual' };
    if (s.mealDerived) return { time: s.mealDerived, source: 'derived' };
    return { time: state.defaultMeals[doseInfo(dose).slot], source: 'planned' };
  }
  function plannedTime(dose, med) {
    return shiftMinutes(getAnchor(dose).time, medOffset(med));
  }
  function activeMedsForDose(dose) {
    const slot = doseInfo(dose).slot;
    return state.meds.filter(function (m) { return m.enabled !== false && m.slot === slot; });
  }
  function checkKey(dose, medId) { return dose + ':' + medId; }
  function getCheck(dose, medId) { return state.checks[checkKey(dose, medId)]; }
  function isDoseDone(dose) {
    if (dose === 1 || state.completedDoses.indexOf(dose) >= 0) return true;
    const meds = activeMedsForDose(dose);
    return meds.length > 0 && meds.every(function (m) {
      const c = getCheck(dose, m.id);
      return c && (c.status === 'done' || c.status === 'skipped');
    });
  }
  function syncDoseCompletion(dose) {
    if (dose === 1) return;
    const meds = activeMedsForDose(dose);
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
      evs.push({ kind: 'meal', dose: dose, slot: slot, time: anchor.time, source: anchor.source });
      activeMedsForDose(dose).forEach(function (med) {
        evs.push({ kind: 'med', dose: dose, med: med, time: plannedTime(dose, med), check: getCheck(dose, med.id) });
      });
    });
    state.observations.forEach(function (o) {
      if (o.date === dateStr) evs.push({ kind: 'obs', obs: o, time: o.time });
    });
    evs.sort(function (a, b) { return a.time.localeCompare(b.time); });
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
        if (isDoseDone(n)) { /* 已完成红白实心 */ }
        else cls.push('todo');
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
        const info = doseInfo(n);
        if (info.date < todayStr() && !isDoseDone(n)) c++;
      }
      return c;
    })();
    document.getElementById('missedStat').textContent = missed > 0 ? ('已过顿数未服 ' + missed + ' 顿') : '一天两顿 · 坚持中';
  }

  function eventHtml(ev) {
    if (ev.kind === 'meal') {
      const info = doseInfo(ev.dose);
      const src = ev.source === 'actual' ? '已记录' : (ev.source === 'derived' ? '由用药时间推算' : '预计');
      return '<div class="event meal">' +
        '<div class="event-time">' + esc(ev.time) + '</div>' +
        '<div class="event-body"><div class="event-main">用餐 · ' + SLOT_NAMES[ev.slot] + '<span class="tag">' + src + '</span></div>' +
        '<div class="event-meta">第 ' + ev.dose + ' / 28 顿 · ' + esc(info.date) + '</div></div>' +
        '<div class="event-actions"><button class="mini-btn" data-act="meal" data-dose="' + ev.dose + '">记录吃饭</button></div>' +
        '</div>';
    }
    if (ev.kind === 'med') {
      const med = ev.med;
      const check = ev.check;
      const done = check && check.status === 'done';
      const skipped = check && check.status === 'skipped';
      const info = doseInfo(ev.dose);
      const isPast = info.date < todayStr() || (info.date === todayStr() && ev.time < nowTime());
      const cls = ['event'];
      if (done) cls.push('done');
      if (!done && !skipped && isPast) cls.push('missed');
      const rule = (med.timing === 'before' ? '饭前 ' : '饭后 ') + med.minutes + 'min';
      const statusText = done ? ('已服 ' + (check.actualAt || '')) : (skipped ? '已跳过' : (!isPast ? '未到' : (info.date < todayStr() ? '漏服' : '待服')));
      return '<div class="' + cls.join(' ') + '">' +
        '<div class="event-time">' + esc(ev.time) + '</div>' +
        '<div class="event-body"><div class="event-main">' + esc(med.name) + '<span class="tag">' + rule + '</span></div>' +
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
    let html = '';
    doses.forEach(function (dose) {
      const slot = doseInfo(dose).slot;
      const complete = isDoseDone(dose);
      const meds = activeMedsForDose(dose);
      const doneCount = meds.filter(function (m) { const c = getCheck(dose, m.id); return c && c.status === 'done'; }).length;
      html += '<div class="slot-header"><span class="slot-title">第 ' + dose + ' / 28 顿 · ' + SLOT_NAMES[slot] + '</span>' +
        '<span class="slot-status ' + (complete ? 'complete' : '') + '">' +
        (complete ? '已坚持 ✓' : (meds.length ? ('已服 ' + doneCount + ' / ' + meds.length) : '待配置药品')) +
        '</span></div>';
      const slotEvents = events.filter(function (e) {
        return e.kind === 'obs' ? (e.obs.dose === dose) : (e.dose === dose);
      });
      if (slotEvents.length) {
        html += '<div class="timeline">' + slotEvents.map(eventHtml).join('') + '</div>';
      } else {
        html += '<div class="empty">暂无安排</div>';
      }
    });
    if (!state.meds.length) {
      html += '<div class="card" style="border-style:dashed;text-align:center;"><div class="empty">还没有药品，点右上角「药品设置」添加药名和饭前/饭后规则</div>' +
        '<button class="btn sm" data-act="open-meds">去添加药品</button></div>';
    }
    document.getElementById('timeline').innerHTML = html;
  }

  function renderUpcoming() {
    let html = '<h3 class="section-title">未来安排 <span>按预计餐时推算</span></h3>';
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
          const meds = activeMedsForDose(dose);
          html += '<div class="upcoming-row"><span><b>' + SLOT_NAMES[doseInfo(dose).slot] + '</b> 用餐 ' + esc(anchor.time) + '</span><span>第 ' + dose + ' 顿</span></div>';
          meds.forEach(function (med) {
            const rule = (med.timing === 'before' ? '-' : '+') + med.minutes + 'min';
            html += '<div class="upcoming-row"><span>' + esc(med.name) + ' <span class="tag">' + rule + '</span></span><b>' + esc(plannedTime(dose, med)) + '</b></div>';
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
    doses.forEach(function (dose) {
      const anchor = getAnchor(dose);
      lines.push('第 ' + dose + ' / 28 顿 · ' + SLOT_NAMES[doseInfo(dose).slot] + ' 用餐 ' + anchor.time);
      activeMedsForDose(dose).forEach(function (med) {
        const rule = (med.timing === 'before' ? '-' : '+') + med.minutes + 'min';
        lines.push('  ' + plannedTime(dose, med) + '  ' + med.name + '（' + rule + '）');
      });
    });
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
      list.slice(0, 30).forEach(function (o) {
        html += eventHtml({ kind: 'obs', obs: o, time: o.time });
      });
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
    openModal('记录用餐时间 · 第 ' + dose + ' 顿',
      '<div class="field"><label>' + esc(info.date) + ' ' + SLOT_NAMES[info.slot] + ' · 当前' + (anchor.source === 'actual' ? '已记录' : '预计') + ' ' + esc(anchor.time) + '</label>' +
      '<div class="input-inline"><input class="input" type="time" id="mealTimeInput" value="' + esc(anchor.time) + '"><span class="unit">记录后自动重算本餐全部用药时刻</span></div></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-meal" data-dose="' + dose + '">保存并重算</button></div>');
  }

  function openDrugTimeModal(dose, medId) {
    const med = state.meds.find(function (m) { return m.id === medId; });
    if (!med) return;
    const anchor = getAnchor(dose);
    const inverse = shiftMinutes(anchor.time, -medOffset(med));
    openModal('记录用药时间 · ' + esc(med.name),
      '<div class="field"><label>实际几点吃了这副药？输入后反推本餐时间并刷新整顿安排</label>' +
      '<input class="input" type="time" id="drugTimeInput" value="' + esc(plannedTime(dose, med)) + '"></div>' +
      '<div class="field"><label>推算依据</label><div class="remind-text">' + esc(med.name) + ' 为' + (med.timing === 'before' ? '饭前' : '饭后') + ' ' + med.minutes + 'min，由此反推用餐时间约 <b>' + esc(inverse) + '</b></div></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close">取消</button><button class="btn" data-act="save-drugtime" data-dose="' + dose + '" data-med="' + esc(medId) + '">保存并标记已服</button></div>');
  }

  function renderMedsModal() {
    let html = '<h3 class="section-title">已有药品 <span>' + state.meds.length + ' 副</span></h3>';
    if (!state.meds.length) html += '<div class="empty">还没有药品，在下方添加</div>';
    state.meds.forEach(function (m) {
      const rule = (m.timing === 'before' ? '饭前 ' : '饭后 ') + m.minutes + 'min';
      html += '<div class="med-item ' + (m.enabled === false ? 'switch-off' : '') + '">' +
        '<div><div class="med-name">' + esc(m.name) + '</div><div class="med-rule">' + SLOT_NAMES[m.slot] + ' · ' + rule + '</div></div>' +
        '<div class="med-actions">' +
        '<button class="mini-btn" data-act="toggle-med" data-med="' + esc(m.id) + '">' + (m.enabled === false ? '启用' : '停用') + '</button>' +
        '<button class="mini-btn" data-act="del-med" data-med="' + esc(m.id) + '">删除</button>' +
        '</div></div>';
    });
    html += '<div style="border-top:1px solid var(--line);margin:16px 0;padding-top:16px;">' +
      '<h3 class="section-title">添加药品</h3>' +
      '<div class="field"><label>药名</label><input class="input" id="newMedName" placeholder="输入药名"></div>' +
      '<div class="field"><label>归属哪一顿</label><div class="row">' +
      '<button class="chip active" data-act="pick-slot" data-val="1">第 1 顿</button>' +
      '<button class="chip" data-act="pick-slot" data-val="2">第 2 顿</button></div></div>' +
      '<div class="field"><label>饭前 / 饭后</label><div class="row">' +
      '<button class="chip active" data-act="pick-timing" data-val="before">饭前</button>' +
      '<button class="chip" data-act="pick-timing" data-val="after">饭后</button></div></div>' +
      '<div class="field"><label>多久（分钟）</label>' +
      '<div class="chips" style="margin-bottom:8px;">' +
      ['30', '60', '150'].map(function (v) { return '<button class="chip" data-act="pick-min" data-val="' + v + '">' + (Number(v) >= 60 ? (Number(v) / 60) + 'h' : v + 'min') + '</button>'; }).join('') +
      '</div><div class="input-inline"><input class="input" type="number" id="newMedMin" min="0" max="600" value="30"><span class="unit">min</span></div></div>' +
      '<button class="btn block" data-act="add-med">保存药品</button></div>' +
      '<div style="border-top:1px solid var(--line);margin:16px 0;padding-top:16px;">' +
      '<h3 class="section-title">每日预计餐时 <span>用于显示未来安排</span></h3>' +
      '<div class="row"><div><label style="font-size:12px;color:var(--muted);">第 1 顿</label><input class="input" type="time" id="defMeal1" value="' + esc(state.defaultMeals[1]) + '"></div>' +
      '<div><label style="font-size:12px;color:var(--muted);">第 2 顿</label><input class="input" type="time" id="defMeal2" value="' + esc(state.defaultMeals[2]) + '"></div></div>' +
      '<button class="btn ghost sm block" data-act="save-defaults" style="margin-top:10px;">保存预计餐时</button></div>';
    openModal('药品设置', html);
    window._form = { slot: 1, timing: 'before' };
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
      save(); closeModal(); renderAll(); toast('已重算本餐用药时间');
      return;
    }
    if (act === 'save-drugtime') {
      const v = document.getElementById('drugTimeInput').value;
      const med = state.meds.find(function (m) { return m.id === medId; });
      if (!v || !med) return;
      const derived = shiftMinutes(v, -medOffset(med));
      state.slots[dose] = Object.assign({}, state.slots[dose], { mealActual: null, mealDerived: derived });
      state.checks[checkKey(dose, medId)] = { status: 'done', actualAt: v, plannedAt: v };
      syncDoseCompletion(dose);
      save(); closeModal(); renderAll(); toast('已按用药时间反推并标记已服');
      return;
    }

    if (act === 'pick-slot' || act === 'pick-timing' || act === 'pick-min') {
      const group = act === 'pick-slot' ? 'pick-slot' : (act === 'pick-timing' ? 'pick-timing' : 'pick-min');
      btn.parentNode.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      btn.classList.add('active');
      if (act === 'pick-min') document.getElementById('newMedMin').value = btn.dataset.val;
      else window._form[act === 'pick-slot' ? 'slot' : 'timing'] = Number(btn.dataset.val);
      return;
    }
    if (act === 'add-med') {
      const name = document.getElementById('newMedName').value.trim();
      const mins = Number(document.getElementById('newMedMin').value);
      if (!name) { toast('请输入药名'); return; }
      if (!mins || mins < 0) { toast('请输入分钟数'); return; }
      state.meds.push({ id: uid(), name: name, slot: window._form.slot, timing: window._form.timing, minutes: mins, enabled: true });
      save(); renderMedsModal(); renderAll(); toast('已添加：' + name);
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
      save(); renderAll(); toast('已保存预计餐时');
      return;
    }

    if (act === 'add-obs') { openObsModal(null, null); return; }
    if (act === 'obs-type') {
      window._obs.type = btn.dataset.val;
      window._obs.color = btn.dataset.val === 'poop' ? POOP_COLORS[0].name : (btn.dataset.val === 'pee' ? PEE_COLORS[0].name : '');
      window._obs.features = [];
      renderObsForm(); return;
    }
    if (act === 'obs-color') {
      window._obs.color = btn.dataset.val; renderObsForm(); return;
    }
    if (act === 'obs-sev') {
      window._obs.severity = btn.dataset.val; renderObsForm(); return;
    }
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
      a.download = '用药记录-' + todayStr() + '.json';
      a.click();
      URL.revokeObjectURL(a.href);
      toast('已导出备份');
      return;
    }
    if (act === 'import') {
      document.getElementById('importFile').click();
      return;
    }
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
