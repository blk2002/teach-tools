/* ============================================================
   Excel 导出：报名名单 / 赛程表
   ============================================================ */
(function () {
  'use strict';
  const SE = window.SE;
  const U = SE.utils;
  const EX = SE.exporter = SE.exporter || {};

  const BORDER_COLOR = 'FFD3DAE5';
  const HEADER_FILL = 'FFDCE6F2';
  const DAY1_FILL = 'FF1F3864';
  const DAY2_FILL = 'FF8C2E2E';
  const TITLE_COLOR = 'FF1F3864';
  const SUB_COLOR = 'FF5A6779';
  const TEXT_COLOR = 'FF1A1A1A';
  const TRACK_FILL = 'FFEAF1FB';
  const FIELD_FILL = 'FFFCF2E4';
  const RELAY_FILL = 'FFFCE8E8';
  const SPACER_FILL = 'FFF5F7FA';
  const SEP_FILL = 'FFEDF2F8';

  function borderAll() {
    return {
      top: { style: 'thin', color: { argb: BORDER_COLOR } },
      left: { style: 'thin', color: { argb: BORDER_COLOR } },
      bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
      right: { style: 'thin', color: { argb: BORDER_COLOR } }
    };
  }

  function styleCell(cell, opt) {
    if (opt.font) cell.font = opt.font;
    if (opt.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opt.fill } };
    if (opt.alignment) cell.alignment = opt.alignment;
    if (opt.border) cell.border = borderAll();
  }

  function styleRange(ws, r1, c1, r2, c2, opt) {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        styleCell(ws.getCell(r, c), opt);
      }
    }
  }

  function colLetter(n) {
    let s = '';
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function spacingHeights(spacing) {
    if (spacing === 'compact') return { data: 20, gap: 5, sep: 18 };
    if (spacing === 'loose') return { data: 26, gap: 10, sep: 26 };
    return { data: 22, gap: 7, sep: 22 };
  }

  function widthFactor(colWidth) {
    if (colWidth === 'compact') return 0.85;
    if (colWidth === 'wide') return 1.15;
    return 1;
  }

  EX.columns = function (settings) {
    const cols = [
      { key: 'time', label: '时间', width: 7.5 },
      { key: 'period', label: '时段', width: 5 },
      { key: 'event', label: '项目', width: 13 },
      { key: 'bib', label: '号码', width: 6.5 },
      { key: 'name', label: '姓名', width: 9 },
      { key: 'group', label: '分组 / 道次 / 出场顺序', width: 12.5 }
    ];
    return cols.filter(function (c) {
      if (c.key === 'period') return !!settings.showPeriod;
      if (c.key === 'bib') return !!settings.showBib;
      if (c.key === 'group') return !!settings.showGroup;
      return true;
    });
  };

  EX.buildSideRows = function (day, settings) {
    const rows = [];
    const cols = EX.columns(settings);
    rows.push({
      kind: 'dayHeader',
      text: day.day + '  ·  ' + day.timeGroups.length + ' 个时间点 · ' + day.entries.length + ' 人次'
    });
    rows.push({
      kind: 'header',
      cells: cols.map(function (c) { return c.label; })
    });

    let prevPeriod = null;
    day.timeGroups.forEach(function (tg) {
      if (prevPeriod && prevPeriod !== tg.period) {
        rows.push({ kind: 'separator' });
      }
      prevPeriod = tg.period;
      const total = tg.events.reduce(function (s, e) { return s + e.participants.length; }, 0);
      let first = true;
      tg.events.forEach(function (ev) {
        ev.participants.forEach(function (p, i) {
          rows.push({
            kind: 'data',
            timeStart: first,
            timeSpan: first ? total : 0,
            time: tg.time,
            period: tg.period,
            groupStart: i === 0,
            eventSpan: i === 0 ? ev.participants.length : 0,
            event: ev.name,
            category: ev.category,
            participant: p
          });
          first = false;
        });
      });
      rows.push({ kind: 'spacer' });
    });
    return rows;
  };

  EX.roster = async function (payload) {
    const groups = payload.groups || [];
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('报名名单');
    const cols = [8, 18, 10, 42];
    ws.columns = cols.map(function (w) { return { width: w }; });

    ws.mergeCells(1, 1, 1, 4);
    const title = ws.getCell(1, 1);
    title.value = (payload.className || '班级') + ' · 运动会报名名单';
    styleCell(title, {
      font: { name: '微软雅黑', size: 16, bold: true, color: { argb: TITLE_COLOR } },
      alignment: { horizontal: 'center', vertical: 'middle' }
    });
    ws.getRow(1).height = 30;

    ws.mergeCells(2, 1, 2, 4);
    const sub = ws.getCell(2, 1);
    sub.value = '男生 ' + payload.boys + ' 人 · 女生 ' + payload.girls + ' 人 · 每人最多 ' + payload.maxEvents + ' 个单项';
    styleCell(sub, {
      font: { name: '微软雅黑', size: 10, color: { argb: SUB_COLOR } },
      alignment: { horizontal: 'center', vertical: 'middle' }
    });
    ws.getRow(2).height = 20;

    const head = ['序号', '项目', '名额', '参赛学生'];
    head.forEach(function (v, i) {
      const c = ws.getCell(4, i + 1);
      c.value = v;
      styleCell(c, {
        font: { name: '微软雅黑', size: 10, bold: true, color: { argb: TITLE_COLOR } },
        fill: HEADER_FILL,
        alignment: { horizontal: 'center', vertical: 'middle' },
        border: true
      });
    });
    ws.getRow(4).height = 24;

    groups.forEach(function (g, i) {
      const r = 5 + i;
      const vals = [i + 1, g.event, g.count + '/' + g.quota, g.names.length ? g.names.join('、') : '—'];
      vals.forEach(function (v, c) {
        const cell = ws.getCell(r, c + 1);
        cell.value = v;
        const badQuota = c === 2 && g.count !== g.quota;
        styleCell(cell, {
          font: { name: '微软雅黑', size: 10, color: { argb: badQuota ? 'FFB03A3A' : TEXT_COLOR } },
          alignment: { horizontal: c === 3 ? 'left' : (c === 1 ? 'left' : 'center'), vertical: 'middle', wrapText: c === 3 },
          border: true
        });
      });
      ws.getRow(r).height = g.names.length > 3 ? 30 : 24;
    });

    const last = 4 + groups.length;
    ws.pageSetup = {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    };
    ws.printArea = 'A1:D' + last;

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    U.downloadBlob(blob, (payload.className || '班级') + '_报名名单_' + U.stamp() + '.xlsx');
  };

  EX.schedule = async function (payload) {
    const schedule = payload.schedule;
    const settings = payload.settings;
    const titleText = payload.title || (schedule.classInfo.displayName + ' · 运动会赛程表');
    const notes = (payload.notes || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);

    const cols = EX.columns(settings);
    const leftDay = schedule.days[0];
    const rightDay = schedule.days[1];
    if (!leftDay) throw new Error('没有可导出的赛程数据');

    const leftRows = EX.buildSideRows(leftDay, settings);
    const rightRows = rightDay ? EX.buildSideRows(rightDay, settings) : [];
    const maxRows = Math.max(leftRows.length, rightRows.length);
    const totalCols = cols.length + 1 + (rightDay ? cols.length : 0);
    const rightStart = cols.length + 2;
    const spacerCol = cols.length + 1;

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('赛程总表');
    const factor = widthFactor(settings.colWidth);
    const widths = [];
    cols.forEach(function (c) { widths.push(c.width * factor); });
    widths.push(1.8);
    if (rightDay) cols.forEach(function (c) { widths.push(c.width * factor); });
    ws.columns = widths.map(function (w) { return { width: w }; });

    // 标题
    ws.mergeCells(1, 1, 1, totalCols);
    const title = ws.getCell(1, 1);
    title.value = titleText;
    styleCell(title, {
      font: { name: '微软雅黑', size: 19, bold: true, color: { argb: TITLE_COLOR } },
      alignment: { horizontal: 'center', vertical: 'middle' }
    });
    ws.getRow(1).height = 36;

    ws.mergeCells(2, 1, 2, totalCols);
    const sub = ws.getCell(2, 1);
    const dayLabels = schedule.days.map(function (d) { return d.day; });
    const range = dayLabels.length > 1 ? dayLabels[0] + ' — ' + dayLabels[dayLabels.length - 1] : dayLabels[0];
    sub.value = range + '  ｜  ' + schedule.totalTimePoints + ' 个时间点 · ' + schedule.totalEntries + ' 人次参赛';
    styleCell(sub, {
      font: { name: '微软雅黑', size: 10, color: { argb: SUB_COLOR } },
      alignment: { horizontal: 'center', vertical: 'middle' }
    });
    ws.getRow(2).height = 18;
    ws.getRow(3).height = 8;

    const h = spacingHeights(settings.spacing);
    const startRow = 4;

    function renderSide(rows, sideStart, dayIndex) {
      rows.forEach(function (row, idx) {
        const r = startRow + idx;
        if (row.kind === 'spacer') {
          ws.getRow(r).height = Math.max(ws.getRow(r).height || 0, h.gap);
          return;
        }
        if (row.kind === 'separator') {
          styleRange(ws, r, sideStart, r, sideStart + cols.length - 1, {
            fill: SEP_FILL,
            alignment: { horizontal: 'center', vertical: 'middle' }
          });
          ws.getRow(r).height = Math.max(ws.getRow(r).height || 0, h.sep);
          return;
        }
        if (row.kind === 'dayHeader') {
          ws.mergeCells(r, sideStart, r, sideStart + cols.length - 1);
          const c = ws.getCell(r, sideStart);
          c.value = row.text;
          styleRange(ws, r, sideStart, r, sideStart + cols.length - 1, {
            font: { name: '微软雅黑', size: 12, bold: true, color: { argb: 'FFFFFFFF' } },
            fill: dayIndex === 0 ? DAY1_FILL : DAY2_FILL,
            alignment: { horizontal: 'center', vertical: 'middle' }
          });
          ws.getRow(r).height = 26;
          return;
        }
        if (row.kind === 'header') {
          row.cells.forEach(function (label, i) {
            const c = ws.getCell(r, sideStart + i);
            c.value = label;
            styleCell(c, {
              font: { name: '微软雅黑', size: 10, bold: true, color: { argb: TITLE_COLOR } },
              fill: HEADER_FILL,
              alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
              border: true
            });
          });
          ws.getRow(r).height = 30;
          return;
        }
        if (row.kind !== 'data') return;

        // 时间 / 时段
        if (row.timeStart) {
          let c = sideStart;
          ws.mergeCells(r, c, r + row.timeSpan - 1, c);
          const cell = ws.getCell(r, c);
          cell.value = row.time;
          styleRange(ws, r, c, r + row.timeSpan - 1, c, {
            font: { name: '微软雅黑', size: 11, bold: true, color: { argb: TITLE_COLOR } },
            alignment: { horizontal: 'center', vertical: 'middle' },
            border: true
          });
          if (settings.showPeriod) {
            c = sideStart + 1;
            ws.mergeCells(r, c, r + row.timeSpan - 1, c);
            const pcell = ws.getCell(r, c);
            pcell.value = row.period;
            styleRange(ws, r, c, r + row.timeSpan - 1, c, {
              font: { name: '微软雅黑', size: 9, color: { argb: SUB_COLOR } },
              alignment: { horizontal: 'center', vertical: 'middle' },
              border: true
            });
          }
        }

        let pos = sideStart;
        let colIdx = 0;
        // 项目
        const eventIdx = cols.findIndex(function (c) { return c.key === 'event'; });
        if (row.groupStart) {
          const c = sideStart + eventIdx;
          ws.mergeCells(r, c, r + row.eventSpan - 1, c);
          const cell = ws.getCell(r, c);
          cell.value = row.event;
          const fill = /接力|4[×xX]100/.test(row.event) ? RELAY_FILL : (row.category === '田赛' ? FIELD_FILL : TRACK_FILL);
          styleRange(ws, r, c, r + row.eventSpan - 1, c, {
            font: { name: '微软雅黑', size: 10.5, bold: true, color: { argb: TEXT_COLOR } },
            fill: fill,
            alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
            border: true
          });
        }

        // 号码 / 姓名 / 分组
        const p = row.participant || {};
        cols.forEach(function (col, i) {
          if (col.key === 'time' || col.key === 'period' || col.key === 'event') return;
          const c = sideStart + i;
          const cell = ws.getCell(r, c);
          cell.value = col.key === 'bib' ? (p.bib || '') : (col.key === 'name' ? (p.name || '') : (p.groupText || ''));
          const style = { border: true };
          if (col.key === 'bib') {
            style.font = { name: '微软雅黑', size: 10, color: { argb: TEXT_COLOR } };
            style.alignment = { horizontal: 'center', vertical: 'middle' };
          } else if (col.key === 'name') {
            style.font = { name: '微软雅黑', size: 11, color: { argb: TEXT_COLOR } };
            style.alignment = { horizontal: 'center', vertical: 'middle' };
          } else {
            style.font = { name: '微软雅黑', size: 10, color: { argb: SUB_COLOR } };
            style.alignment = { horizontal: 'center', vertical: 'middle' };
          }
          styleCell(cell, style);
        });

        ws.getRow(r).height = Math.max(ws.getRow(r).height || 0, h.data);
      });
    }

    renderSide(leftRows, 1, 0);
    if (rightDay) renderSide(rightRows, rightStart, 1);

    // 中间细缝列
    const lastDataRow = startRow + maxRows - 1;
    for (let r = 4; r <= lastDataRow; r++) {
      styleCell(ws.getCell(r, spacerCol), { fill: SPACER_FILL });
    }

    // 说明区
    let r = lastDataRow + 1;
    ws.getRow(r).height = 10;
    r += 1;
    ws.mergeCells(r, 1, r, totalCols);
    const noteTitle = ws.getCell(r, 1);
    noteTitle.value = '说明';
    styleCell(noteTitle, {
      font: { name: '微软雅黑', size: 10.5, bold: true, color: { argb: TITLE_COLOR } },
      alignment: { horizontal: 'center', vertical: 'middle' }
    });
    ws.getRow(r).height = 20;
    r += 1;
    const noteList = notes.length ? notes : ['数据来自秩序册。'];
    noteList.forEach(function (line) {
      ws.mergeCells(r, 1, r, totalCols);
      const c = ws.getCell(r, 1);
      c.value = line;
      styleCell(c, {
        font: { name: '微软雅黑', size: 9, color: { argb: SUB_COLOR } },
        alignment: { horizontal: 'left', vertical: 'middle', wrapText: true }
      });
      ws.getRow(r).height = 16;
      r += 1;
    });

    const lastRow = r - 1;
    ws.pageSetup = {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 }
    };
    ws.printArea = 'A1:' + colLetter(totalCols) + lastRow;

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    U.downloadBlob(blob, schedule.classInfo.displayName + '_赛程表_' + U.stamp() + '.xlsx');
  };
})();
