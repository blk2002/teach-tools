/* ============================================================
   第一阶段：体测成绩 -> 报名名单
   ============================================================ */
(function () {
  'use strict';
  const SE = window.SE;
  const U = SE.utils;
  const S1 = SE.stage1 = SE.stage1 || {};
  const ST = SE.state.stage1;

  const METRICS = ['run50', 'sitReach', 'situp', 'rope', 'run100', 'run200', 'run400', 'run800', 'height', 'weight', 'vital', 'highJump', 'longJump', 'shotput', 'softball'];
  const TIME_METRICS = { run50: true, run100: true, run200: true, run400: true, run800: true };
  const METRIC_LABEL = {
    run50: '50米', sitReach: '坐位体前屈', situp: '仰卧起坐', rope: '跳绳',
    run100: '100米', run200: '200米', run400: '400米', run800: '800米',
    height: '身高', weight: '体重', vital: '肺活量',
    highJump: '跳高', longJump: '跳远', shotput: '实心球', softball: '垒球'
  };
  const EVENT_WEIGHTS = {
    '60m': { run50: 1 },
    '100m': { run50: 0.4, run100: 0.6 },
    '200m': { run50: 0.3, run100: 0.2, run200: 0.5 },
    '400m': { run50: 0.2, run400: 0.8 },
    '800m': { run400: 0.5, rope: 0.3, situp: 0.2 },
    'highjump': { run50: 0.35, rope: 0.35, sitReach: 0.3 },
    'longjump': { run50: 0.5, rope: 0.25, sitReach: 0.25 },
    'shotput': { situp: 0.55, run50: 0.25, height: 0.2 },
    'softball': { situp: 0.45, run50: 0.35, height: 0.2 }
  };

  function $(sel) { return U.$(sel); }
  function escapeHtml(s) { return U.escapeHtml(s); }

  function deepEvents() {
    return (SE.sample.events || []).map(function (e) { return Object.assign({}, e); });
  }

  function stateEvents() { return ST.events || []; }
  function enabledEvents() { return stateEvents().filter(function (e) { return e.enabled && !e.teamOnly; }); }
  function eventByKey(key) { return stateEvents().filter(function (e) { return e.key === key; })[0] || null; }
  function eventName(key) { const e = eventByKey(key); return e ? e.name : key; }

  function genderStudents(g) {
    return ST.students.filter(function (s) { return s.gender === g; });
  }

  function selectedStudents() {
    return ST.students.filter(function (s) { return s.selected; });
  }

  function setMsg(el, text, type) {
    if (!el) return;
    el.textContent = text || '';
    el.className = 'se-message' + (type ? ' is-' + type : '');
  }

  /* ---------------- 解析体测表 ---------------- */

  function mapHeader(h) {
    const n = U.normalizeHeader(h);
    if (!n) return null;
    if (n === '姓名' || n === '名字' || n === '学生' || n === '学生姓名') return 'name';
    if (n === '性别' || n === '男女') return 'gender';
    if (n === '50' || n === '50米' || n === '50米跑' || n === '五十米') return 'run50';
    if (n === '100' || n === '100米') return 'run100';
    if (n === '200' || n === '200米') return 'run200';
    if (n === '400' || n === '400米') return 'run400';
    if (n === '800' || n === '800米') return 'run800';
    if (n === '坐位体前屈') return 'sitReach';
    if (n === '仰卧起坐' || n === '仰卧起坐次数') return 'situp';
    if (n === '跳绳' || n === '跳绳次数') return 'rope';
    if (n === '身高') return 'height';
    if (n === '体重') return 'weight';
    if (n === '肺活量') return 'vital';
    if (n === '跳高') return 'highJump';
    if (n === '跳远' || n === '立定跳远') return 'longJump';
    if (n === '实心球') return 'shotput';
    if (n === '垒球') return 'softball';
    return null;
  }

  function normalizeGender(v) {
    const s = String(v || '').trim();
    if (/^(男|男生|男孩|M|male)$/i.test(s)) return '男';
    if (/^(女|女生|女孩|F|female)$/i.test(s)) return '女';
    return '';
  }

  function findHeaderRow(rows) {
    let best = -1, bestScore = -1;
    for (let i = 0; i < Math.min(rows.length, 12); i++) {
      const row = rows[i] || [];
      let score = 0;
      row.forEach(function (v) {
        const m = mapHeader(v);
        if (m === 'name') score += 3;
        else if (m === 'gender') score += 3;
        else if (m) score += 1;
      });
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  function classLabelFromSheet(name) {
    const m = String(name || '').match(/^(\d)(\d{2})$/);
    if (!m) return name;
    const grades = { '1': '一', '2': '二', '3': '三', '4': '四', '5': '五', '6': '六' };
    const g = grades[m[1]] || m[1];
    return g + '年级' + Number(m[2]) + '班';
  }

  function parseRows(sheetName) {
    const ws = ST.workbook.Sheets[sheetName];
    if (!ws) throw new Error('找不到 sheet：' + sheetName);
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
    const hi = findHeaderRow(rows);
    if (hi < 0) throw new Error('没有找到表头行（需要包含「姓名」）');
    const headers = (rows[hi] || []).map(function (v) { return String(v == null ? '' : v).trim(); });
    const colMap = {};
    headers.forEach(function (h, i) {
      const key = mapHeader(h);
      if (key && colMap[key] == null) colMap[key] = i;
    });
    if (colMap.name == null) throw new Error('表头里没有找到「姓名」列');
    const hasGender = colMap.gender != null;
    const students = [];
    for (let r = hi + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const name = String(row[colMap.name] == null ? '' : row[colMap.name]).trim();
      if (!name) continue;
      if (/^(姓名|学生姓名|合计|平均|总计)$/.test(name)) continue;
      const gender = hasGender ? normalizeGender(row[colMap.gender]) : '';
      const metrics = {};
      METRICS.forEach(function (key) {
        if (colMap[key] == null) { metrics[key] = null; return; }
        const isTime = !!TIME_METRICS[key];
        metrics[key] = U.parsePerf(row[colMap[key]], isTime);
      });
      students.push({
        id: 's' + students.length,
        name: name,
        gender: gender,
        metrics: metrics,
        scores: {},
        selected: false,
        events: []
      });
    }
    return { headers: headers, colMap: colMap, hasGender: hasGender, students: students };
  }

  function renderFitnessPreview(parsed) {
    const box = $('#seFitnessPreview');
    if (!box) return;
    const metrics = ['run50', 'sitReach', 'situp', 'rope', 'run100', 'run200', 'run400', 'run800', 'height', 'weight'];
    const cols = metrics.filter(function (k) { return parsed.colMap[k] != null; });
    if (!parsed.students.length) { box.innerHTML = '<div class="se-empty">没有读到学生数据</div>'; return; }
    let html = '<table class="se-table"><thead><tr><th>姓名</th><th>性别</th>';
    cols.forEach(function (k) { html += '<th>' + escapeHtml(METRIC_LABEL[k]) + '</th>'; });
    html += '</tr></thead><tbody>';
    parsed.students.slice(0, 60).forEach(function (s) {
      html += '<tr><td class="se-left">' + escapeHtml(s.name) + '</td><td>' + (s.gender ? '<span class="se-gender se-gender--' + (s.gender === '男' ? 'boy' : 'girl') + '">' + s.gender + '</span>' : '<span style="color:#D64545">缺性别</span>') + '</td>';
      cols.forEach(function (k) {
        const v = s.metrics[k];
        html += '<td>' + (v == null ? '' : escapeHtml(v)) + '</td>';
      });
      html += '</tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
    const summary = $('#seParseSummary');
    if (summary) {
      summary.textContent = '共 ' + parsed.students.length + ' 名学生' + (parsed.hasGender ? '' : '，未找到性别列');
    }
  }

  /* ---------------- 事件表 / 限制条件 ---------------- */

  function renderEventTable() {
    const box = $('#seEventTable');
    if (!box) return;
    let html = '<table class="se-table"><thead><tr><th>启用</th><th class="se-left">项目</th><th>类型</th><th>男生名额</th><th>女生名额</th></tr></thead><tbody>';
    stateEvents().forEach(function (e) {
      const type = e.teamOnly ? '接力（只输出队伍行）' : (e.category === 'track' ? '径赛' : '田赛');
      html += '<tr>' +
        '<td><label class="se-event-check"><input type="checkbox" data-role="enabled" data-key="' + e.key + '"' + (e.enabled ? ' checked' : '') + '></label></td>' +
        '<td class="se-left">' + escapeHtml(e.name) + '</td>' +
        '<td>' + type + '</td>' +
        '<td>' + (e.teamOnly ? '—' : '<input type="number" min="0" max="30" value="' + e.boys + '" data-role="boys" data-key="' + e.key + '">') + '</td>' +
        '<td>' + (e.teamOnly ? '—' : '<input type="number" min="0" max="30" value="' + e.girls + '" data-role="girls" data-key="' + e.key + '">') + '</td>' +
        '</tr>';
    });
    html += '</tbody></table>';
    html += '<p class="se-hint" style="margin-top:8px;">没有直接成绩的项目（跳高/跳远/实心球/垒球/800 米）会用 50 米、跳绳、坐位体前屈、仰卧起坐等指标做替代评分。</p>';
    box.innerHTML = html;
  }

  function updateConstraintMsg() {
    const msg = $('#seConstraintMsg');
    if (!msg) return;
    const boysSlots = enabledEvents().reduce(function (s, e) { return s + Number(e.boys || 0); }, 0);
    const girlsSlots = enabledEvents().reduce(function (s, e) { return s + Number(e.girls || 0); }, 0);
    const boysCap = Number(ST.constraints.boys || 0) * Number(ST.constraints.maxEvents || 1);
    const girlsCap = Number(ST.constraints.girls || 0) * Number(ST.constraints.maxEvents || 1);
    const lines = [];
    lines.push('男生：项目名额共 ' + boysSlots + ' 个，' + ST.constraints.boys + ' 人 × ' + ST.constraints.maxEvents + ' 项 = ' + boysCap + (boysSlots === boysCap ? '，刚好填满' : '（不一致，可能有人报不满或超员）'));
    lines.push('女生：项目名额共 ' + girlsSlots + ' 个，' + ST.constraints.girls + ' 人 × ' + ST.constraints.maxEvents + ' 项 = ' + girlsCap + (girlsSlots === girlsCap ? '，刚好填满' : '（不一致，可能有人报不满或超员）'));
    msg.textContent = lines.join('\n');
    msg.className = 'se-message' + (boysSlots === boysCap && girlsSlots === girlsCap ? ' is-ok' : '');
  }

  function readConstraints() {
    ST.constraints.boys = Math.max(0, Number($('#seBoysTarget') && $('#seBoysTarget').value) || 0);
    ST.constraints.girls = Math.max(0, Number($('#seGirlsTarget') && $('#seGirlsTarget').value) || 0);
    ST.constraints.maxEvents = Math.max(1, Number($('#seMaxEvents') && $('#seMaxEvents').value) || 1);
    ST.classLabel = ($('#seClassName') && $('#seClassName').value.trim()) || ST.classLabel || '班级';
  }

  function syncConstraintInputs() {
    if ($('#seBoysTarget')) $('#seBoysTarget').value = ST.constraints.boys;
    if ($('#seGirlsTarget')) $('#seGirlsTarget').value = ST.constraints.girls;
    if ($('#seMaxEvents')) $('#seMaxEvents').value = ST.constraints.maxEvents;
    if ($('#seClassName')) $('#seClassName').value = ST.classLabel || '';
  }

  /* ---------------- 评分 ---------------- */

  function buildStats(gender) {
    const list = genderStudents(gender);
    const stats = {};
    METRICS.forEach(function (key) {
      let min = Infinity, max = -Infinity, n = 0;
      list.forEach(function (s) {
        const v = s.metrics[key];
        if (v == null || !isFinite(v)) return;
        n++;
        if (v < min) min = v;
        if (v > max) max = v;
      });
      stats[key] = n ? { min: min, max: max, lower: !!TIME_METRICS[key] } : null;
    });
    return stats;
  }

  function metricScore(value, stat) {
    if (value == null || !stat) return null;
    if (stat.max === stat.min) return 50;
    let pct;
    if (stat.lower) pct = (stat.max - value) / (stat.max - stat.min) * 100;
    else pct = (value - stat.min) / (stat.max - stat.min) * 100;
    return Math.max(0, Math.min(100, pct));
  }

  function computeScores() {
    ['男', '女'].forEach(function (g) {
      const stats = buildStats(g);
      genderStudents(g).forEach(function (s) {
        s.scores = {};
        enabledEvents().forEach(function (ev) {
          const weights = EVENT_WEIGHTS[ev.key] || {};
          let sum = 0, wsum = 0;
          const parts = [];
          Object.keys(weights).forEach(function (m) {
            const ms = metricScore(s.metrics[m], stats[m]);
            if (ms == null) return;
            const w = weights[m];
            sum += ms * w;
            wsum += w;
            parts.push(METRIC_LABEL[m] + ' ' + Math.round(ms));
          });
          s.scores[ev.key] = {
            score: wsum ? sum / wsum : 0,
            detail: parts.join(' · ')
          };
        });
      });
    });
  }

  /* ---------------- 推荐 ---------------- */

  function assignGender(gender) {
    const students = genderStudents(gender);
    const events = enabledEvents();
    const maxEvents = ST.constraints.maxEvents;
    const target = gender === '男' ? ST.constraints.boys : ST.constraints.girls;
    const quotaField = gender === '男' ? 'boys' : 'girls';

    const assigned = {};
    students.forEach(function (s) { assigned[s.id] = []; });

    const candidates = {};
    events.forEach(function (ev) {
      candidates[ev.key] = students
        .map(function (s) { return { s: s, score: (s.scores[ev.key] || {}).score || 0 }; })
        .sort(function (a, b) { return b.score - a.score; });
    });

    const order = events.slice().sort(function (a, b) {
      const ca = candidates[a.key].length, cb = candidates[b.key].length;
      if (ca !== cb) return ca - cb;
      return Number(b[quotaField]) - Number(a[quotaField]);
    });

    order.forEach(function (ev) {
      const quota = Math.max(0, Number(ev[quotaField] || 0));
      for (let n = 0; n < quota; n++) {
        const list = candidates[ev.key].filter(function (c) {
          return assigned[c.s.id].length < maxEvents && assigned[c.s.id].indexOf(ev.key) < 0;
        });
        if (!list.length) break;
        // 优先让学生补满第 2 项，避免最后选出一大堆只报 1 项的人
        list.sort(function (a, b) {
          const aNear = assigned[a.s.id].length === maxEvents - 1 ? 6 : 0;
          const bNear = assigned[b.s.id].length === maxEvents - 1 ? 6 : 0;
          return (b.score + bNear) - (a.score + aNear);
        });
        assigned[list[0].s.id].push(ev.key);
      }
    });

    // 合并：把只报 1 项、分数较低的学生项目转给已有 1 项的学生，直到人数接近目标
    let distinct = students.filter(function (s) { return assigned[s.id].length > 0; }).length;
    let guard = 0;
    while (distinct > target && guard < 300) {
      guard++;
      const singles = students.filter(function (s) { return assigned[s.id].length === 1; })
        .sort(function (a, b) {
          return (a.scores[assigned[a.id][0]] || {}).score - (b.scores[assigned[b.id][0]] || {}).score;
        });
      let moved = false;
      for (let i = 0; i < singles.length && !moved; i++) {
        const low = singles[i];
        const evKey = assigned[low.id][0];
        const pool = students.filter(function (s) {
          return s.id !== low.id && assigned[s.id].length > 0 && assigned[s.id].length < maxEvents && assigned[s.id].indexOf(evKey) < 0;
        }).sort(function (a, b) {
          return ((b.scores[evKey] || {}).score || 0) - ((a.scores[evKey] || {}).score || 0);
        });
        if (pool.length) {
          const alt = pool[0];
          assigned[low.id] = [];
          assigned[alt.id].push(evKey);
          distinct--;
          moved = true;
        }
      }
      if (!moved) break;
    }

    // 三向修复：处理两个只报 1 项、且项目相同/无法直接合并的情况
    guard = 0;
    while (distinct > target && guard < 300) {
      guard++;
      const singles = students.filter(function (s) { return assigned[s.id].length === 1; });
      let repaired = false;
      for (let si = 0; si < singles.length && !repaired; si++) {
        const s1 = singles[si];
        const x = assigned[s1.id][0];
        for (let ai = 0; ai < students.length && !repaired; ai++) {
          const a = students[ai];
          if (a.id === s1.id) continue;
          const ae = assigned[a.id];
          if (ae.length !== 2 || ae.indexOf(x) >= 0) continue;
          for (let yi = 0; yi < ae.length && !repaired; yi++) {
            const y = ae[yi];
            const s2 = singles.filter(function (s) {
              return s.id !== s1.id && s.id !== a.id && assigned[s.id].length === 1 && assigned[s.id][0] !== y;
            })[0];
            if (!s2) continue;
            assigned[a.id] = ae.filter(function (k) { return k !== y; });
            assigned[s2.id].push(y);
            assigned[a.id].push(x);
            assigned[s1.id] = [];
            distinct--;
            repaired = true;
          }
        }
      }
      if (!repaired) break;
    }

    students.forEach(function (s) {
      s.events = assigned[s.id].slice();
      s.selected = s.events.length > 0;
    });
  }

  function validateAndRender() {
    const chips = [];
    const boys = genderStudents('男').filter(function (s) { return s.selected; });
    const girls = genderStudents('女').filter(function (s) { return s.selected; });
    let bad = false;

    function chip(text, ok) {
      if (!ok) bad = true;
      chips.push('<span class="se-chip ' + (ok ? 'is-ok' : 'is-bad') + '">' + text + '</span>');
    }

    chip('男生 ' + boys.length + '/' + ST.constraints.boys, boys.length === ST.constraints.boys);
    chip('女生 ' + girls.length + '/' + ST.constraints.girls, girls.length === ST.constraints.girls);

    enabledEvents().forEach(function (ev) {
      ['男', '女'].forEach(function (g) {
        const count = (g === '男' ? boys : girls).filter(function (s) { return s.events.indexOf(ev.key) >= 0; }).length;
        const quota = Number((g === '男' ? ev.boys : ev.girls) || 0);
        chip(ev.name + ' ' + g + ' ' + count + '/' + quota, count === quota);
      });
    });

    let over = 0, dup = 0;
    ST.students.forEach(function (s) {
      if (!s.selected) return;
      if (s.events.length > ST.constraints.maxEvents) over++;
      const seen = {};
      s.events.forEach(function (k) { if (seen[k]) dup++; seen[k] = true; });
    });
    chip('超过 ' + ST.constraints.maxEvents + ' 项 ' + over + ' 人', over === 0);
    chip('重复项目 ' + dup + ' 处', dup === 0);

    if (!bad) chips.push('<span class="se-chip is-ok">✅ 约束全部满足</span>');
    const box = $('#seValidation');
    if (box) box.innerHTML = chips.join('');

    const table = $('#seRosterTable');
    if (table) table.innerHTML = rosterHtml();
    return !bad;
  }

  function rosterHtml() {
    const list = ST.students.slice().sort(function (a, b) {
      if (a.gender !== b.gender) return a.gender === '男' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh');
    });
    const opts = function (genderKey, selectedKey, slot) {
      let s = '<option value="">—</option>';
      enabledEvents().forEach(function (ev) {
        s += '<option value="' + ev.key + '"' + (ev.key === selectedKey ? ' selected' : '') + '>' + escapeHtml(ev.name) + '</option>';
      });
      return s;
    };
    let html = '<table class="se-table"><thead><tr><th>入选</th><th class="se-left">姓名</th><th>性别</th><th>项目 1</th><th>项目 2</th><th class="se-left">推荐依据</th></tr></thead><tbody>';
    list.forEach(function (s) {
      const invalid = s.selected && (s.events.length > ST.constraints.maxEvents || new Set(s.events).size !== s.events.length);
      const detail = s.events.map(function (k) {
        const sc = (s.scores[k] || {}).score;
        return eventName(k) + (sc != null ? ' ' + Math.round(sc) : '');
      }).join(' / ');
      html += '<tr class="' + (s.selected ? 'is-selected' : '') + '"' + (invalid ? ' style="background:#FFF5F5"' : '') + '>' +
        '<td><input type="checkbox" data-role="selected" data-id="' + s.id + '"' + (s.selected ? ' checked' : '') + '></td>' +
        '<td class="se-left">' + escapeHtml(s.name) + '</td>' +
        '<td><span class="se-gender se-gender--' + (s.gender === '男' ? 'boy' : 'girl') + '">' + escapeHtml(s.gender || '?') + '</span></td>' +
        '<td><select data-role="event" data-id="' + s.id + '" data-slot="0"' + (s.selected ? '' : ' disabled') + '>' + opts(s.gender, s.events[0] || '') + '</select></td>' +
        '<td><select data-role="event" data-id="' + s.id + '" data-slot="1"' + (s.selected ? '' : ' disabled') + '>' + opts(s.gender, s.events[1] || '') + '</select></td>' +
        '<td class="se-left" style="color:var(--text-muted);font-size:12px;">' + escapeHtml(detail || '—') + '</td>' +
        '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function recommend() {
    readConstraints();
    if (!ST.students.length) { U.toast('请先上传体测表或加载示例数据', 'warn'); return; }
    if (!enabledEvents().length) { U.toast('请至少启用一个个人项目', 'warn'); return; }
    const missingGender = ST.students.filter(function (s) { return !s.gender; }).length;
    if (missingGender) {
      setMsg($('#seConstraintMsg'), '有 ' + missingGender + ' 名学生缺少性别，请在体测表增加「性别」列（男/女）后重新上传。', 'error');
      return;
    }
    computeScores();
    assignGender('男');
    assignGender('女');
    const card = $('#seResultCard');
    if (card) card.hidden = false;
    validateAndRender();
    U.toast('已生成推荐名单，可手动调整', 'success');
  }

  function resetSelection() {
    ST.students.forEach(function (s) { s.selected = false; s.events = []; });
    validateAndRender();
  }

  /* ---------------- 文件 / 示例 ---------------- */

  function setStudents(students, classLabel, sheetNames, parsed) {
    ST.students = students;
    ST.classLabel = classLabel || '';
    ST.events = deepEvents();
    ST.constraints = { boys: 13, girls: 13, maxEvents: 2 };
    $('#seEventCard').hidden = false;
    $('#seConstraintCard').hidden = false;
    $('#seResultCard').hidden = true;
    syncConstraintInputs();
    renderEventTable();
    updateConstraintMsg();
    if (parsed) renderFitnessPreview(parsed);
    else if (sheetNames) {
      // 示例数据：渲染一个简表
      const fake = {
        headers: [],
        colMap: { name: 0, gender: 1, run50: 2, sitReach: 3, situp: 4, rope: 5, run100: 6, run200: 7, run400: 8 },
        hasGender: true,
        students: students
      };
      renderFitnessPreview(fake);
    }
  }

  async function handleFile(file) {
    if (!file) return;
    try {
      const buf = await U.readArrayBuffer(file);
      const wb = XLSX.read(buf, { type: 'array' });
      ST.workbook = wb;
      const names = wb.SheetNames || [];
      const sel = $('#seSheetSelect');
      sel.innerHTML = names.map(function (n) { return '<option value="' + escapeHtml(n) + '">' + escapeHtml(n) + '</option>'; }).join('');
      $('#seSheetRow').hidden = false;
      $('#seFitnessStatus').textContent = '已读取：' + file.name;
      setMsg($('#seFitnessMsg'), '');
      const first = names[0];
      sel.value = first;
      parseSheet(first);
    } catch (e) {
      console.error('[SE] fitness parse error:', e);
      setMsg($('#seFitnessMsg'), '读取失败：' + (e.message || e), 'error');
    }
  }

  function parseSheet(sheetName) {
    try {
      const parsed = parseRows(sheetName);
      if (!parsed.hasGender) {
        setMsg($('#seFitnessMsg'), '这张表没有「性别」列。请在体测表里增加一列「性别」（男/女）后重新上传。', 'error');
      } else {
        setMsg($('#seFitnessMsg'), '');
      }
      setStudents(parsed.students, classLabelFromSheet(sheetName), null, parsed);
      $('#seFitnessStatus').textContent = '当前 sheet：' + sheetName + ' · ' + parsed.students.length + ' 人';
    } catch (e) {
      console.error('[SE] sheet parse error:', e);
      setMsg($('#seFitnessMsg'), '解析失败：' + (e.message || e), 'error');
    }
  }

  function loadDemo() {
    const demo = SE.sample.fitness();
    setStudents(demo.students, demo.className, null, null);
    $('#seFitnessStatus').textContent = '示例数据：30 名虚构学生';
    $('#seSheetRow').hidden = true;
    setMsg($('#seFitnessMsg'), '当前为示例数据，姓名和成绩均为虚构。', 'ok');
    U.toast('已加载示例数据', 'success');
  }

  /* ---------------- 导出 ---------------- */

  async function exportRoster() {
    readConstraints();
    const selected = selectedStudents().filter(function (s) { return s.events.length > 0; });
    if (!selected.length) { U.toast('还没有可导出的入选学生', 'warn'); return; }
    const ok = validateAndRender();
    if (!ok) {
      if (!window.confirm('当前名单还有人数或名额未满足，仍要导出吗？')) return;
    }
    const rows = selected.sort(function (a, b) {
      if (a.gender !== b.gender) return a.gender === '男' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh');
    }).map(function (s) {
      return { name: s.name, gender: s.gender, events: s.events.map(eventName) };
    });
    try {
      await SE.exporter.roster({
        className: ST.classLabel || '班级',
        boys: selected.filter(function (s) { return s.gender === '男'; }).length,
        girls: selected.filter(function (s) { return s.gender === '女'; }).length,
        maxEvents: ST.constraints.maxEvents,
        students: rows
      });
    } catch (e) {
      console.error('[SE] roster export error:', e);
      U.toast('导出失败：' + (e.message || e), 'error');
    }
  }

  /* ---------------- 初始化 ---------------- */

  S1.init = function () {
    const file = $('#seFitnessFile');
    if (file) file.addEventListener('change', function (e) { handleFile(e.target.files && e.target.files[0]); });
    const demoBtn = $('#seDemoStage1');
    if (demoBtn) demoBtn.addEventListener('click', loadDemo);
    const sheetSel = $('#seSheetSelect');
    if (sheetSel) sheetSel.addEventListener('change', function () { parseSheet(sheetSel.value); });

    const eventBox = $('#seEventTable');
    if (eventBox) {
      eventBox.addEventListener('change', function (e) {
        const t = e.target;
        const key = t.getAttribute('data-key');
        if (!key) return;
        const ev = eventByKey(key);
        if (!ev) return;
        const role = t.getAttribute('data-role');
        if (role === 'enabled') ev.enabled = !!t.checked;
        else if (role === 'boys' || role === 'girls') ev[role] = Math.max(0, Number(t.value) || 0);
        updateConstraintMsg();
      });
    }

    ['#seBoysTarget', '#seGirlsTarget', '#seMaxEvents', '#seClassName'].forEach(function (sel) {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('input', function () { readConstraints(); updateConstraintMsg(); });
      el.addEventListener('change', function () { readConstraints(); updateConstraintMsg(); });
    });

    const rec = $('#seRecommendBtn');
    if (rec) rec.addEventListener('click', recommend);
    const reset = $('#seResetBtn');
    if (reset) reset.addEventListener('click', resetSelection);
    const exp = $('#seExportRosterBtn');
    if (exp) exp.addEventListener('click', exportRoster);

    const roster = $('#seRosterTable');
    if (roster) {
      roster.addEventListener('change', function (e) {
        const t = e.target;
        const id = t.getAttribute('data-id');
        const s = ST.students.filter(function (x) { return x.id === id; })[0];
        if (!s) return;
        if (t.getAttribute('data-role') === 'selected') {
          s.selected = !!t.checked;
          if (!s.selected) s.events = [];
          validateAndRender();
        } else if (t.getAttribute('data-role') === 'event') {
          const slot = Number(t.getAttribute('data-slot'));
          const v = t.value;
          s.events[slot] = v;
          s.events = s.events.filter(function (x) { return x; });
          validateAndRender();
        }
      });
    }
  };
})();
