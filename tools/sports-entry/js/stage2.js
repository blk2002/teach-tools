/* ============================================================
   第二阶段：秩序册 -> 班级赛程表
   ============================================================ */
(function () {
  'use strict';
  const SE = window.SE;
  const U = SE.utils;
  const S2 = SE.stage2 = SE.stage2 || {};
  const ST = SE.state.stage2;

  function $(sel) { return U.$(sel); }
  function esc(s) { return U.escapeHtml(s); }

  function setMsg(el, text, type) {
    if (!el) return;
    el.textContent = text || '';
    el.className = 'se-message' + (type ? ' is-' + type : '');
  }

  function getSettings() {
    ST.settings.showPeriod = !!($('#seShowPeriod') && $('#seShowPeriod').checked);
    ST.settings.showBib = !!($('#seShowBib') && $('#seShowBib').checked);
    ST.settings.showGroup = !!($('#seShowGroup') && $('#seShowGroup').checked);
    ST.settings.spacing = ($('#seSpacing') && $('#seSpacing').value) || 'normal';
    ST.settings.colWidth = ($('#seColWidth') && $('#seColWidth').value) || 'normal';
    return ST.settings;
  }

  function defaultNotes(schedule) {
    let min = null, max = null;
    schedule.entries.forEach(function (e) {
      const n = Number(e.bib);
      if (!isFinite(n) || !e.bib) return;
      if (min == null || n < min) min = n;
      if (max == null || n > max) max = n;
    });
    const range = (min != null && max != null) ? ('号码 ' + min + '–' + max + ' 为本班学生号段。') : '号码以秩序册为准。';
    return [
      '1. 数据来自本届体育节秩序册的代表队名单与竞赛分组表，' + range,
      '2. 表里的时间是秩序册给的项目开始时间；同一项目分几组的，按组次依次上场，具体检录时刻听现场广播。',
      '3. 径赛写「第几组第几道」，田赛全场只有一组，写的是第几个出场。',
      '4. 号码布检录、上道、领奖都要用，务必别在胸前。'
    ].join('\n');
  }

  function defaultTitle() {
    const c = ST.schedule && ST.schedule.classInfo;
    return c ? (c.displayName + ' · 运动会赛程表') : '';
  }

  function populateClasses(parsed) {
    const sel = $('#seClassSelect');
    if (!sel) return;
    sel.innerHTML = parsed.classes.map(function (c) {
      return '<option value="' + esc(c.title) + '">' + esc(c.displayName) + '</option>';
    }).join('');
    $('#seClassRow').hidden = false;
  }

  function handleText(text, label) {
    try {
      const parsed = SE.orderbook.parseText(text);
      if (!parsed.classes.length) throw new Error('没有从秩序册里找到班级名单（代表队名单）');
      if (!parsed.scheduleEvents.length) throw new Error('没有从秩序册里找到竞赛日程表');
      ST.parsed = parsed;
      populateClasses(parsed);
      setMsg($('#seOrderMsg'), '已读取：' + label + ' · ' + parsed.classes.length + ' 个班级 · ' + parsed.scheduleEvents.length + ' 条日程', 'ok');
      $('#seOrderStatus').textContent = label;
      const first = parsed.classes[0];
      $('#seClassSelect').value = first.title;
      generate(first);
    } catch (e) {
      console.error('[SE] order parse error:', e);
      setMsg($('#seOrderMsg'), '解析失败：' + (e.message || e), 'error');
    }
  }

  async function handleFile(file) {
    if (!file) return;
    if (typeof window.mammoth === 'undefined') {
      setMsg($('#seOrderMsg'), 'docx 解析库没有加载成功，请刷新页面后重试。', 'error');
      return;
    }
    try {
      const buf = await U.readArrayBuffer(file);
      const result = await window.mammoth.extractRawText({ arrayBuffer: buf });
      handleText(result.value || '', file.name);
    } catch (e) {
      console.error('[SE] docx read error:', e);
      setMsg($('#seOrderMsg'), '读取 docx 失败：' + (e.message || e), 'error');
    }
  }

  function generate(classInfo) {
    if (!ST.parsed) return;
    try {
      const schedule = SE.orderbook.buildSchedule(ST.parsed, classInfo);
      if (!schedule.entries.length) {
        setMsg($('#sePreviewMsg'), '这个班在秩序册里没有找到可生成的参赛记录。', 'error');
        return;
      }
      ST.schedule = schedule;
      ST.selectedClass = classInfo;
      $('#sePreviewCard').hidden = false;
      const titleInput = $('#seScheduleTitle');
      if (titleInput) titleInput.value = defaultTitle();
      const notes = $('#seNotes');
      if (notes) notes.value = defaultNotes(schedule);
      if (schedule.days.length > 2) {
        setMsg($('#sePreviewMsg'), '当前只支持两天双栏预览，已使用前两天的数据。', 'error');
      } else if (schedule.missing.length) {
        setMsg($('#sePreviewMsg'), '有 ' + schedule.missing.length + ' 条记录未在分组表中找到，相关格会留空。', 'error');
      } else {
        setMsg($('#sePreviewMsg'), '');
      }
      getSettings();
      renderPreview();
      U.toast('赛程表已生成', 'success');
    } catch (e) {
      console.error('[SE] build schedule error:', e);
      setMsg($('#sePreviewMsg'), '生成失败：' + (e.message || e), 'error');
    }
  }

  function renderSideTable(day, dayIndex, cols, settings) {
    const rows = SE.exporter.buildSideRows(day, settings);
    const pct = settings.showBib
      ? { time: 13, period: 9, event: 26, bib: 10, name: 18, group: 24 }
      : { time: 15, period: 10, event: 30, name: 20, group: 25 };
    let html = '<table class="se-schedule-table" style="table-layout:fixed;">';
    html += '<colgroup>' + cols.map(function (c) {
      return '<col style="width:' + (pct[c.key] || 15) + '%">';
    }).join('') + '</colgroup><tbody>';

    rows.forEach(function (row) {
      if (row.kind === 'dayHeader') {
        html += '<tr><td colspan="' + cols.length + '" class="se-day-row ' + (dayIndex === 0 ? 'se-day-row--1' : 'se-day-row--2') + '">' + esc(row.text) + '</td></tr>';
        return;
      }
      if (row.kind === 'header') {
        html += '<tr>' + row.cells.map(function (label) { return '<th>' + esc(label).replace(/\n/g, '<br>') + '</th>'; }).join('') + '</tr>';
        return;
      }
      if (row.kind === 'separator') {
        html += '<tr class="se-sep"><td colspan="' + cols.length + '"></td></tr>';
        return;
      }
      if (row.kind === 'spacer') {
        html += '<tr class="se-spacer"><td colspan="' + cols.length + '"></td></tr>';
        return;
      }
      if (row.kind !== 'data') return;

      html += '<tr>';
      if (row.timeStart) {
        html += '<td class="se-time" rowspan="' + row.timeSpan + '">' + esc(row.time) + '</td>';
        if (settings.showPeriod) {
          html += '<td class="se-period" rowspan="' + row.timeSpan + '">' + esc(row.period) + '</td>';
        }
      }
      if (row.groupStart) {
        let cls = 'se-event';
        if (/接力|4[×xX]100/.test(row.event)) cls += ' se-event--relay';
        else if (row.category === '田赛') cls += ' se-event--field';
        html += '<td class="' + cls + '" rowspan="' + row.eventSpan + '">' + esc(row.event) + '</td>';
      }
      if (settings.showBib) html += '<td class="se-bib">' + esc(row.participant.bib || '') + '</td>';
      html += '<td>' + esc(row.participant.name || '') + '</td>';
      if (settings.showGroup) html += '<td class="se-group">' + esc(row.participant.groupText || '') + '</td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  function renderPreview() {
    const schedule = ST.schedule;
    if (!schedule) return;
    const settings = getSettings();
    const cols = SE.exporter.columns(settings);
    const days = schedule.days.slice(0, 2);
    const title = ($('#seScheduleTitle') && $('#seScheduleTitle').value) || defaultTitle();
    const notes = ($('#seNotes') && $('#seNotes').value) || '';

    const labels = days.map(function (d) { return d.day; });
    const range = labels.length > 1 ? labels[0] + ' — ' + labels[labels.length - 1] : (labels[0] || '');
    const shownTime = days.reduce(function (s, d) { return s + d.timeGroups.length; }, 0);
    const shownEntries = days.reduce(function (s, d) { return s + d.entries.length; }, 0);

    let html = '<div class="se-preview__title">' + esc(title) + '</div>';
    html += '<div class="se-preview__subtitle">' + esc(range) + '  ｜  ' + shownTime + ' 个时间点 · ' + shownEntries + ' 人次参赛</div>';
    html += '<div class="se-preview__grid">';
    days.forEach(function (day, i) {
      html += '<div class="se-side">' + renderSideTable(day, i, cols, settings) + '</div>';
    });
    html += '</div>';
    if (notes.trim()) {
      html += '<div class="se-preview__notes"><div class="se-preview__notes-title">说明</div>' + esc(notes) + '</div>';
    }
    const box = $('#sePreview');
    if (box) {
      box.className = 'se-preview se-spacing-' + settings.spacing + ' se-colwidth-' + settings.colWidth;
      box.innerHTML = html;
    }
  }

  async function exportSchedule() {
    if (!ST.schedule) { U.toast('请先生成赛程表', 'warn'); return; }
    if (typeof window.ExcelJS === 'undefined') {
      U.toast('Excel 导出库没有加载成功，请刷新页面后重试', 'error');
      return;
    }
    const settings = getSettings();
    const title = ($('#seScheduleTitle') && $('#seScheduleTitle').value) || defaultTitle();
    const notes = ($('#seNotes') && $('#seNotes').value) || '';
    try {
      await SE.exporter.schedule({
        schedule: ST.schedule,
        settings: settings,
        title: title,
        notes: notes
      });
    } catch (e) {
      console.error('[SE] schedule export error:', e);
      U.toast('导出失败：' + (e.message || e), 'error');
    }
  }

  function loadDemo() {
    handleText(SE.sample.orderText, '示例秩序册（虚构数据）');
  }

  S2.init = function () {
    const file = $('#seOrderFile');
    if (file) file.addEventListener('change', function (e) { handleFile(e.target.files && e.target.files[0]); });
    const demo = $('#seDemoStage2');
    if (demo) demo.addEventListener('click', loadDemo);
    const gen = $('#seGenerateBtn');
    if (gen) gen.addEventListener('click', function () {
      const title = $('#seClassSelect') && $('#seClassSelect').value;
      const cls = ST.parsed && ST.parsed.classes.filter(function (c) { return c.title === title; })[0];
      if (!cls) { U.toast('请选择班级', 'warn'); return; }
      generate(cls);
    });

    ['#seShowPeriod', '#seShowBib', '#seShowGroup', '#seSpacing', '#seColWidth'].forEach(function (sel) {
      const el = $(sel);
      if (el) el.addEventListener('change', renderPreview);
    });
    const titleEl = $('#seScheduleTitle');
    if (titleEl) titleEl.addEventListener('input', renderPreview);
    const notesEl = $('#seNotes');
    if (notesEl) notesEl.addEventListener('input', renderPreview);
    const refresh = $('#seRefreshPreviewBtn');
    if (refresh) refresh.addEventListener('click', renderPreview);
    const exp = $('#seExportScheduleBtn');
    if (exp) exp.addEventListener('click', exportSchedule);
  };
})();
