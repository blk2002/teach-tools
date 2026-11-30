/**
 * 课后评语助手 - Excel 课表解析器
 *
 * 支持格式（自动识别）：
 *
 * 【格式1·矩阵标准】行=时间段，列=星期，单元格=班级+学生：
 *   | 时间段      | 周一 | ... | 周六                      | 周日              |
 *   | 08:00-10:00 |      |     | 少儿英语启蒙班（10人）     | 硬笔书法班（8人）  |
 *   |             |      |     | 学生05、学生07、学生04...  | 学生13、学生12...  |
 *   （单元格内：第一行班名（可带"（N人）"），换行后是学生名单）
 *
 * 【格式2·矩阵双列】每个星期占2列（班级名称+学生名单）：
 *   | 时间段      | 周一       |        | 周二       |        |
 *   |             | 班级名称   | 学生名单 | 班级名称   | 学生名单 |
 *   | 08:00-10:00 |           |         |           | 少儿英语启蒙班（10人）| 学生名单… |
 *
 * 【格式3·矩阵双行】每个课程占2行（班名行+学生行）：
 *   | 时间段      | 周一 | ... | 周六                   | 周日           |
 *   | 08:00-10:00 |      |     | 少儿英语启蒙班（10人）  | 硬笔书法班（8人）|
 *   |             |      |     | 学生05、学生07...       | 学生13、学生12...|
 *
 * 【格式4·纵向多行】纵向排列，每个课程占多行（班名+学生铺开）：
 *   | 星期 | 时间段      | 学生1 | 学生2 | 学生3 | ... |
 *   | 周一 | 19:00-21:00 | 三年级数学A班（8人） |       |       |     |
 *   |      |             | 学生21 | 学生23 | 学生26 | ... |
 *
 * 【格式5·纵向扁平】每行一个课程，有专门"班级名称"列，学生超8人时续行：
 *   | 星期 | 时间段      | 班级名称          | 学生1 | 学生2 | ... |
 *   | 周一 | 19:00-21:00 | 三年级数学A班（8人）| 学生21 | 学生23 | ... |
 *   |      |             |                   | 学生37 |       |     |  ← 续行
 *
 * 【格式6·转置矩阵】横向=时间段，纵向=星期，课程占2行：
 *   | 星期 | 08:00-10:00 | 10:10-12:10 | ... | 19:00-21:00 |
 *   | 周一 |             |             |     | 三年级数学A班（8人）|
 *   |      |             |             |     | 学生21、学生23...   |
 *
 * 【宽表】每行一个班级，学生横向铺开：
 *   | 班级名称     | 时间            | 人数 | 张三 | 李四 | 王五 |
 *   | 三年级数学A班 | 周三 09:00-10:30 |  5  | 张三 | 李四 | 王五 |
 *
 * 【长表】每行一个学生，同名班级自动聚合：
 *   | 班级名称     | 时间      | 学生姓名 |
 *   | 三年级数学A班 | 周三 09:00 |  张三   |
 *   | 三年级数学A班 | 周三 09:00 |  李四   |
 *
 * 特性：
 * - 多 Sheet 自动读取合并
 * - 表头自动识别（含"班级/姓名/时间/人数"关键词），无表头按约定列位解析
 * - 时间容错解析：09:00-10:30 / 9:00~10:30 / 周三09:00 / 星期三上午 等
 * - 学生单元格支持顿号/逗号分隔多人（"张三、李四"）
 * - 人数列可选：有则记录 headcount，无则用学生数
 * - 无法识别的内容收集到 warnings，不中断解析
 *
 * 依赖：XLSX（CDN 全局）
 */

const ScheduleParser = (function () {

  // ============ 关键词 ============

  const HEADER_KEYWORDS = {
    className: ['班级', '班名', '课程名', '班'],
    time: ['时间', '上课时间', '课时', '时段'],
    headcount: ['人数', '学生数', '人头'],
    studentName: ['姓名', '学生', '名字', '名单']
  };

  const SKIP_ROW_PATTERN = /班级|姓名|时间|人数|序号|课表|备注|学生名/;

  // 星期映射
  const DAY_MAP = {
    '周一': 1, '周二': 2, '周三': 3, '周四': 4, '周五': 5, '周六': 6, '周日': 7, '周天': 7,
    '星期一': 1, '星期二': 2, '星期三': 3, '星期四': 4, '星期五': 5, '星期六': 6, '星期日': 7, '星期天': 7,
    '礼拜一': 1, '礼拜二': 2, '礼拜三': 3, '礼拜四': 4, '礼拜五': 5, '礼拜六': 6, '礼拜日': 7, '礼拜天': 7
  };

  const DAY_NAMES = Object.keys(DAY_MAP);

  // ============ 主入口 ============

  /**
   * 解析 Excel 文件
   * @param {File} file
   * @returns {Promise<{classes: Array, warnings: string[], sheetCount: number}>}
   */
  async function parseFile(file) {
    const workbook = await readWorkbook(file);

    const allClasses = [];
    const warnings = [];
    let sheetCount = 0;

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      // 跳过空 Sheet
      const meaningfulRows = rows.filter(r => r.some(c => String(c).trim() !== ''));
      if (meaningfulRows.length === 0) continue;
      sheetCount++;

      const result = parseSheet(meaningfulRows, sheetName);
      allClasses.push(...result.classes);
      warnings.push(...result.warnings);
    }

    // 跨 Sheet 同名班级合并（时间一致才合并，冲突则改名保留）
    const merged = mergeClasses(allClasses, warnings);

    return { classes: merged, warnings, sheetCount };
  }

  // ============ Sheet 级解析 ============

  /**
   * 解析单个 Sheet 的行数组
   */
  function parseSheet(rows, sheetName) {
    // 1. 转置矩阵（格式6）
    const transpose = detectTransposeMatrix(rows);
    if (transpose) return parseTransposeMatrixSheet(rows, transpose, sheetName);

    // 2. 标准矩阵（格式1/2/3）
    const matrix = detectMatrixHeader(rows);
    if (matrix) {
      const doubleCol = detectMatrixDoubleCol(rows, matrix);
      if (doubleCol) return parseMatrixDoubleColSheet(rows, doubleCol, sheetName);

      const doubleRow = detectMatrixDoubleRow(rows, matrix);
      if (doubleRow) return parseMatrixDoubleRowSheet(rows, doubleRow, sheetName);

      return parseMatrixSheet(rows, matrix, sheetName);
    }

    // 3. 纵向表（格式4/5）
    const vertical = detectVerticalTable(rows);
    if (vertical) return parseVerticalSheet(rows, vertical, sheetName);

    // 4. 宽表 / 长表
    return parseFlatSheet(rows, sheetName);
  }

  // ============ 格式检测 ============

  /**
   * 检测转置矩阵（格式6）：星期在 Col0，时间段在 Row0
   */
  function detectTransposeMatrix(rows) {
    if (rows.length < 3) return null;

    // Row0 检查是否有 ≥2 个时段（含 HH:MM-HH:MM）
    const timeCols = [];
    for (let c = 1; c < rows[0].length; c++) {
      const cell = String(rows[0][c] == null ? '' : rows[0][c]).trim();
      if (/\d{1,2}[:：]\d{2}/.test(cell) && /[-~～至到–—]/.test(cell)) {
        timeCols.push({ col: c, timeStr: cell });
      }
    }
    if (timeCols.length < 2) return null;

    // Col0 检查是否有 ≥3 个星期（逐行匹配，不要求连续）
    const dayRows = [];
    for (let r = 1; r < rows.length; r++) {
      const cell = String(rows[r][0] == null ? '' : rows[r][0]).trim();
      for (const name of DAY_NAMES) {
        if (cell === name) {
          dayRows.push({ row: r, dayOfWeek: DAY_MAP[name] });
          break;
        }
      }
    }
    if (dayRows.length < 3) return null;

    return { headerRow: 0, timeCols, dayRows };
  }

  /**
   * 检测矩阵表头：前 5 行中某行有 ≥3 个星期关键词的单元格
   * 返回 { headerIdx, timeCol, dayCols: [{col, dayOfWeek}] }；非矩阵返回 null
   */
  function detectMatrixHeader(rows) {
    const limit = Math.min(rows.length, 5);
    for (let i = 0; i < limit; i++) {
      const cells = rows[i].map(c => String(c == null ? '' : c).trim());
      const dayCols = [];
      for (let c = 0; c < cells.length; c++) {
        const day = DAY_NAMES.find(k => cells[c].includes(k));
        if (day != null && cells[c].length <= 4) { // 防止"周六下午的课"类长文本误判
          dayCols.push({ col: c, dayOfWeek: DAY_MAP[day] });
        }
      }
      if (dayCols.length >= 3) {
        return {
          headerIdx: i,
          timeCol: dayCols[0].col > 0 ? 0 : -1, // 星期列前通常是时间段列
          dayCols
        };
      }
    }
    return null;
  }

  /**
   * 检测矩阵双列模式（格式2）：每个星期占2列（班级名称+学生名单）
   */
  function detectMatrixDoubleCol(rows, matrix) {
    const row1Idx = matrix.headerIdx + 1;
    if (rows.length <= row1Idx) return null;

    const row1 = rows[row1Idx].map(c => String(c == null ? '' : c).trim());

    // 检查每个 dayCol 及其下一列是否有"班级名称"+"学生名单"模式
    let matchCount = 0;
    for (const dc of matrix.dayCols) {
      const nextCol = dc.col + 1;
      if (nextCol < row1.length) {
        const classHeader = row1[dc.col];
        const studentHeader = row1[nextCol];
        if (classHeader.includes('班级') && classHeader.includes('名称') &&
            (studentHeader.includes('学生') || studentHeader.includes('名单') || studentHeader.includes('姓名'))) {
          matchCount++;
        }
      }
    }

    // 至少一半以上匹配
    if (matchCount < matrix.dayCols.length * 0.5) return null;

    return {
      headerIdx: matrix.headerIdx,
      timeCol: matrix.timeCol,
      dayCols: matrix.dayCols.map(dc => ({
        col: dc.col,
        dayOfWeek: dc.dayOfWeek,
        studentCol: dc.col + 1
      })),
      dataStartRow: row1Idx + 1
    };
  }

  /**
   * 检测矩阵双行模式（格式3）：每个课程占2行（班名行+学生行）
   */
  function detectMatrixDoubleRow(rows, matrix) {
    const dataStart = matrix.headerIdx + 1;
    let pairCount = 0;
    let checkCount = 0;

    for (let r = dataStart; r < rows.length - 1; r += 2) {
      const rowA = rows[r].map(c => String(c == null ? '' : c).trim());
      const rowB = rows[r + 1] ? rows[r + 1].map(c => String(c == null ? '' : c).trim()) : [];

      if (rowA.every(c => c === '')) continue;
      checkCount++;

      const hasTimeA = matrix.timeCol >= 0 && rowA[matrix.timeCol] !== '';
      const hasContentInDayColsB = matrix.dayCols.some(dc => dc.col < rowB.length && rowB[dc.col] !== '');
      const noTimeB = matrix.timeCol < 0 || rowB[matrix.timeCol] === '';

      // rowA 的 dayCols 中有班名（含"班"或"人"）
      const hasClassInDayColsA = matrix.dayCols.some(dc => {
        if (dc.col >= rowA.length) return false;
        const cell = rowA[dc.col];
        return cell && (cell.includes('班') || /\(\s*\d+\s*人\s*\)/.test(cell) || /（\s*\d+\s*人\s*）/.test(cell));
      });

      if (hasTimeA && hasClassInDayColsA && hasContentInDayColsB && noTimeB) {
        pairCount++;
      }
    }

    if (pairCount >= 2 && pairCount >= checkCount * 0.5) {
      return {
        headerIdx: matrix.headerIdx,
        timeCol: matrix.timeCol,
        dayCols: matrix.dayCols,
        dataStartRow: dataStart
      };
    }
    return null;
  }

  /**
   * 检测纵向表（格式4/5）：Col0 有星期，Row0 有学生N列或班级名称列
   */
  function detectVerticalTable(rows) {
    if (rows.length < 2) return null;

    const row0 = rows[0].map(c => String(c == null ? '' : c).trim());

    const hasStudentN = row0.some(c => /学生\d+/.test(c));
    const hasClassNameCol = row0.some(c => c.includes('班级') && c.includes('名称'));

    // Col0 是否有星期（在数据行中，不在表头）
    let weekCount = 0;
    for (let r = 1; r < rows.length; r++) {
      const cell = String(rows[r][0] == null ? '' : rows[r][0]).trim();
      for (const name of DAY_NAMES) {
        if (cell.includes(name)) { weekCount++; break; }
      }
    }

    if (weekCount < 2) return null;

    // 有学生N列头 或 有班级名称列头 → 判定为纵向表
    if (hasStudentN || hasClassNameCol) {
      return { hasClassNameCol, hasStudentN, headerIdx: 0 };
    }

    // 无明确列头但 Col0 有星期、Col1 有时间段 → 也可能是纵向表
    const hasWeekHeader = row0.some(c => c.includes('星期'));
    const hasTimeHeader = row0.some(c => c.includes('时间'));
    if (hasWeekHeader && hasTimeHeader) {
      return { hasClassNameCol: false, hasStudentN: false, headerIdx: 0 };
    }

    return null;
  }

  // ============ 矩阵式解析（格式1） ============

  function parseMatrixSheet(rows, header, sheetName) {
    const classes = [];
    const warnings = [];

    for (let r = header.headerIdx + 1; r < rows.length; r++) {
      const cells = rows[r].map(c => String(c == null ? '' : c).trim());
      if (cells.every(c => c === '')) continue;

      const rowNo = r + 1;
      const timeStr = header.timeCol >= 0 ? cells[header.timeCol] : '';
      const time = parseTime(timeStr);
      if (timeStr && !time.hasTime) {
        warnings.push(`${sheetName} 第${rowNo}行：时间段「${timeStr}」未能识别`);
      }

      for (const dc of header.dayCols) {
        const cell = cells[dc.col];
        if (!cell) continue;

        const parsed = parseMatrixCell(cell);
        if (!parsed.name) {
          warnings.push(`${sheetName} 第${rowNo}行 ${dayName(dc.dayOfWeek)}列：单元格内容无法解析，已跳过`);
          continue;
        }

        addOrMergeClass(classes, {
          name: parsed.name,
          dayOfWeek: dc.dayOfWeek,
          time,
          headcount: parsed.headcount,
          students: parsed.students.map(s => s.name)
        });
      }
    }

    disambiguateSameNameClasses(classes);
    return { classes, warnings };
  }

  // ============ 矩阵双列解析（格式2） ============

  function parseMatrixDoubleColSheet(rows, header, sheetName) {
    const classes = [];
    const warnings = [];

    for (let r = header.dataStartRow; r < rows.length; r++) {
      const cells = rows[r].map(c => String(c == null ? '' : c).trim());
      if (cells.every(c => c === '')) continue;

      const rowNo = r + 1;
      const timeStr = header.timeCol >= 0 ? cells[header.timeCol] : '';
      const time = parseTime(timeStr);

      for (const dc of header.dayCols) {
        const classNameCell = cells[dc.col];
        const studentCell = dc.studentCol < cells.length ? cells[dc.studentCol] : '';

        if (!classNameCell) continue;

        const parsed = parseMatrixCell(classNameCell + (studentCell ? '\n' + studentCell : ''));
        if (!parsed.name) {
          warnings.push(`${sheetName} 第${rowNo}行 ${dayName(dc.dayOfWeek)}列：无法解析`);
          continue;
        }

        addOrMergeClass(classes, {
          name: parsed.name,
          dayOfWeek: dc.dayOfWeek,
          time,
          headcount: parsed.headcount,
          students: parsed.students.map(s => s.name)
        });
      }
    }

    disambiguateSameNameClasses(classes);
    return { classes, warnings };
  }

  // ============ 矩阵双行解析（格式3） ============

  function parseMatrixDoubleRowSheet(rows, header, sheetName) {
    const classes = [];
    const warnings = [];

    for (let r = header.dataStartRow; r < rows.length; r += 2) {
      const rowA = rows[r].map(c => String(c == null ? '' : c).trim());
      const rowB = r + 1 < rows.length ? rows[r + 1].map(c => String(c == null ? '' : c).trim()) : [];

      if (rowA.every(c => c === '')) continue;

      const timeStr = header.timeCol >= 0 ? rowA[header.timeCol] : '';
      const time = parseTime(timeStr);

      for (const dc of header.dayCols) {
        const classCell = dc.col < rowA.length ? rowA[dc.col] : '';
        const studentCell = dc.col < rowB.length ? rowB[dc.col] : '';

        if (!classCell) continue;

        const parsed = parseMatrixCell(classCell + (studentCell ? '\n' + studentCell : ''));
        if (!parsed.name) continue;

        addOrMergeClass(classes, {
          name: parsed.name,
          dayOfWeek: dc.dayOfWeek,
          time,
          headcount: parsed.headcount,
          students: parsed.students.map(s => s.name)
        });
      }
    }

    disambiguateSameNameClasses(classes);
    return { classes, warnings };
  }

  // ============ 转置矩阵解析（格式6） ============

  function parseTransposeMatrixSheet(rows, header, sheetName) {
    const classes = [];
    const warnings = [];

    for (let i = 0; i < header.dayRows.length; i++) {
      const dr = header.dayRows[i];
      const dayRow = dr.row;
      const dayOfWeek = dr.dayOfWeek;
      const nextDayRow = i + 1 < header.dayRows.length ? header.dayRows[i + 1].row : rows.length;

      // 遍历这个星期下的每一对行（班名行 + 学生行）
      for (let r = dayRow; r < nextDayRow; r += 2) {
        const rowA = rows[r].map(c => String(c == null ? '' : c).trim());
        const rowB = r + 1 < nextDayRow ? rows[r + 1].map(c => String(c == null ? '' : c).trim()) : [];

        if (rowA.every(c => c === '')) continue;

        for (const tc of header.timeCols) {
          const classCell = tc.col < rowA.length ? rowA[tc.col] : '';
          const studentCell = tc.col < rowB.length ? rowB[tc.col] : '';

          if (!classCell) continue;

          const parsed = parseMatrixCell(classCell + (studentCell ? '\n' + studentCell : ''));
          if (!parsed.name) continue;

          const time = parseTime(tc.timeStr);

          addOrMergeClass(classes, {
            name: parsed.name,
            dayOfWeek,
            time,
            headcount: parsed.headcount,
            students: parsed.students.map(s => s.name)
          });
        }
      }
    }

    disambiguateSameNameClasses(classes);
    return { classes, warnings };
  }

  // ============ 纵向表解析（格式4/5） ============

  function parseVerticalSheet(rows, header, sheetName) {
    const classes = [];
    const warnings = [];

    const row0 = rows[0].map(c => String(c == null ? '' : c).trim());

    // 定位关键列
    let weekCol = row0.findIndex(c => c.includes('星期'));
    let timeCol = row0.findIndex(c => c.includes('时间') || c.includes('时段'));
    let classNameCol = row0.findIndex(c => c.includes('班级') && c.includes('名称'));

    if (weekCol < 0) weekCol = 0;
    if (timeCol < 0) timeCol = 1;

    // 学生区：除关键列外的所有列
    const studentCols = [];
    for (let c = 0; c < row0.length; c++) {
      if (c !== weekCol && c !== timeCol && c !== classNameCol) {
        studentCols.push(c);
      }
    }

    let currentClass = null;

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r].map(c => String(c == null ? '' : c).trim());
      if (cells.every(c => c === '')) continue;

      const rowNo = r + 1;
      const weekCell = weekCol >= 0 ? cells[weekCol] : '';
      const timeCell = timeCol >= 0 ? cells[timeCol] : '';

      // 获取班级名（先提取，用于判断是否是新课程行）
      let className = '';
      if (classNameCol >= 0) {
        className = cells[classNameCol];
      } else {
        // 格式4：在学生区中找包含"班"或"（N人）"的单元格作为班名
        for (const sc of studentCols) {
          const cell = cells[sc];
          if (cell && (cell.includes('班') || /[（(]\s*\d+\s*人\s*[)）]/.test(cell))) {
            className = cell;
            break;
          }
        }
      }

      const hasWeek = weekCell && DAY_NAMES.some(k => weekCell.includes(k));
      const hasTime = timeCell && parseTime(timeCell).hasTime;
      const hasClassName = !!className;

      // 新课程行：有星期 或 （有时间段+有班级名）—— 后者处理同一天多时段课程
      const isNewClassRow = hasWeek || (hasTime && hasClassName);

      if (isNewClassRow) {
        // 保存上一个课程
        if (currentClass) {
          classes.push(currentClass);
        }

        const time = parseTime(timeCell);
        const dayOfWeek = hasWeek
          ? DAY_NAMES.reduce((found, k) => {
              if (found) return found;
              return weekCell.includes(k) ? DAY_MAP[k] : null;
            }, null)
          : (currentClass ? currentClass.dayOfWeek : null);

        if (!className) {
          warnings.push(`${sheetName} 第${rowNo}行：无法识别班级名称`);
          currentClass = null;
          continue;
        }
        if (!dayOfWeek) {
          warnings.push(`${sheetName} 第${rowNo}行：无法识别星期`);
          currentClass = null;
          continue;
        }

        const parsed = parseMatrixCell(className);
        currentClass = {
          name: parsed.name || className,
          dayOfWeek,
          startTime: time.startTime,
          endTime: time.endTime,
          headcount: parsed.headcount,
          students: [],
          adjustments: []
        };

        // 收集当前行的学生（排除已用作班名的单元格）
        for (const sc of studentCols) {
          const cell = cells[sc];
          if (!cell || cell === className) continue;
          splitNames(cell).forEach(n => {
            if (!currentClass.students.some(s => s.name === n)) {
              currentClass.students.push(makeStudent(n));
            }
          });
        }
      } else if (currentClass) {
        // 续行：只有学生名单
        for (const sc of studentCols) {
          const cell = cells[sc];
          if (!cell) continue;
          splitNames(cell).forEach(n => {
            if (!currentClass.students.some(s => s.name === n)) {
              currentClass.students.push(makeStudent(n));
            }
          });
        }
      }
    }

    if (currentClass) {
      classes.push(currentClass);
    }

    return { classes, warnings };
  }

  // ============ 宽表/长表解析 ============

  function parseFlatSheet(rows, sheetName) {
    const classes = [];
    const warnings = [];

    const headerIdx = findHeaderRow(rows);
    const colMap = detectColumns(rows, headerIdx);
    const dataRows = rows.slice(headerIdx + 1);

    for (let i = 0; i < dataRows.length; i++) {
      const row = dataRows[i];
      const rowNo = (headerIdx + 1) + i + 1;

      const cells = row.map(c => String(c == null ? '' : c).trim());
      if (cells.every(c => c === '')) continue;

      const className = cells[colMap.className] || '';
      if (!className) {
        warnings.push(`${sheetName} 第${rowNo}行：缺少班级名称，已跳过`);
        continue;
      }
      if (SKIP_ROW_PATTERN.test(className) && colMap.className === 0 && headerIdx < 0) {
        continue;
      }

      const timeStr = colMap.time >= 0 ? cells[colMap.time] : '';
      const time = parseTime(timeStr);
      if (timeStr && !time.hasTime && time.dayOfWeek == null) {
        warnings.push(`${sheetName} 第${rowNo}行：时间「${timeStr}」未能识别，已留空可手动补`);
      }

      let headcount = null;
      if (colMap.headcount >= 0) {
        const n = parseInt(cells[colMap.headcount], 10);
        if (!isNaN(n) && n > 0) headcount = n;
      }

      const studentNames = new Set();
      if (colMap.studentName >= 0 && cells[colMap.studentName]) {
        splitNames(cells[colMap.studentName]).forEach(n => studentNames.add(n));
      }
      for (const idx of colMap.studentZone) {
        const cell = cells[idx];
        if (!cell) continue;
        if (/^\d+(\.\d+)?$/.test(cell) && colMap.headcount !== idx) continue;
        splitNames(cell).forEach(n => studentNames.add(n));
      }

      const existing = classes.find(c =>
        c.name === className &&
        c.dayOfWeek === time.dayOfWeek &&
        c.startTime === time.startTime
      );

      if (existing) {
        studentNames.forEach(n => {
          if (!existing.students.some(s => s.name === n)) {
            existing.students.push(makeStudent(n));
          }
        });
        if (headcount != null) existing.headcount = headcount;
        if (!existing.startTime && time.startTime) {
          existing.dayOfWeek = time.dayOfWeek;
          existing.startTime = time.startTime;
          existing.endTime = time.endTime;
        }
      } else {
        classes.push({
          name: className,
          dayOfWeek: time.dayOfWeek,
          startTime: time.startTime,
          endTime: time.endTime,
          headcount: headcount,
          students: [...studentNames].map(makeStudent),
          adjustments: []
        });
      }
    }

    return { classes, warnings };
  }

  // ============ 合并工具 ============

  function addOrMergeClass(classes, { name, dayOfWeek, time, headcount, students }) {
    const existing = classes.find(c =>
      c.name === name &&
      c.dayOfWeek === dayOfWeek &&
      c.startTime === time.startTime
    );

    if (existing) {
      students.forEach(n => {
        if (!existing.students.some(s => s.name === n)) {
          existing.students.push(makeStudent(n));
        }
      });
      if (headcount != null) existing.headcount = headcount;
    } else {
      classes.push({
        name,
        dayOfWeek,
        startTime: time.startTime,
        endTime: time.endTime,
        headcount,
        students: students.map(n => makeStudent(n)),
        adjustments: []
      });
    }
  }

  /**
   * 同名班级一周多次上课：给每次都加上时间后缀
   */
  function disambiguateSameNameClasses(classes) {
    const byName = {};
    classes.forEach(c => { (byName[c.name] = byName[c.name] || []).push(c); });
    for (const list of Object.values(byName)) {
      const distinctTimes = new Set(list.map(c => c.dayOfWeek + '|' + c.startTime));
      if (list.length > 1 && distinctTimes.size > 1) {
        list.forEach(c => {
          c.name = `${c.name}（${dayName(c.dayOfWeek)}${c.startTime}）`;
        });
      }
    }
  }

  // ============ 单元格解析 ============

  function parseMatrixCell(cell) {
    const lines = String(cell).split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) return { name: '', students: [], headcount: null };

    let first = lines[0];
    let headcount = null;
    const m = first.match(/^(.*?)[（(]\s*(\d+)\s*人\s*[)）]\s*$/);
    if (m) {
      first = m[1].trim();
      headcount = parseInt(m[2], 10);
    }

    let name = first;
    let roster = lines.slice(1).join('、');

    if (!roster) {
      const colon = first.match(/^(.+?)[：:](.+)$/);
      if (colon) {
        name = colon[1].trim();
        roster = colon[2].trim();
      }
    }

    if (!name) return { name: '', students: [], headcount: null };

    const students = splitNames(roster).map(n => ({ name: n }));
    return { name, students, headcount };
  }

  function dayName(n) {
    return '周' + '一二三四五六日'[(n || 1) - 1];
  }

  // ============ 表头与列识别 ============

  function findHeaderRow(rows) {
    const limit = Math.min(rows.length, 5);
    for (let i = 0; i < limit; i++) {
      const cells = rows[i].map(c => String(c == null ? '' : c).trim());
      const hit = cells.filter(c =>
        HEADER_KEYWORDS.className.some(k => c.includes(k)) ||
        HEADER_KEYWORDS.time.some(k => c.includes(k)) ||
        HEADER_KEYWORDS.headcount.some(k => c.includes(k)) ||
        HEADER_KEYWORDS.studentName.some(k => c.includes(k))
      ).length;
      if (hit >= 2) return i;
    }
    return -1;
  }

  function detectColumns(rows, headerIdx) {
    if (headerIdx < 0) {
      return {
        className: 0,
        time: 1,
        headcount: guessCountColumn(rows),
        studentName: -1,
        studentZone: studentZoneIndexes(rows, -1)
      };
    }

    const headerCells = rows[headerIdx].map(c => String(c == null ? '' : c).trim());

    const findCol = (keywords) => headerCells.findIndex(h =>
      keywords.some(k => h.includes(k))
    );

    const classCol = Math.max(0, findCol(HEADER_KEYWORDS.className));
    const timeCol = findCol(HEADER_KEYWORDS.time);
    let countCol = findCol(HEADER_KEYWORDS.headcount);
    let nameCol = findCol(HEADER_KEYWORDS.studentName);

    if (nameCol === classCol) nameCol = -1;
    if (countCol < 0) countCol = guessCountColumn(rows, headerIdx);

    const reserved = new Set([classCol, timeCol, countCol, nameCol].filter(i => i >= 0));
    const maxLen = Math.max(...rows.map(r => r.length));
    const studentZone = [];
    for (let i = 0; i < maxLen; i++) {
      if (!reserved.has(i)) studentZone.push(i);
    }

    return { className: classCol, time: timeCol, headcount: countCol, studentName: nameCol, studentZone };
  }

  function guessCountColumn(rows, headerIdx = -1) {
    if (rows.length < 2) return -1;
    const maxLen = Math.max(...rows.map(r => r.length));
    const start = headerIdx + 1;

    for (let col = 0; col < maxLen; col++) {
      let numeric = 0, total = 0;
      for (let r = start; r < rows.length; r++) {
        const v = String(rows[r][col] == null ? '' : rows[r][col]).trim();
        if (v === '') continue;
        total++;
        const n = Number(v);
        if (Number.isInteger(n) && n > 0 && n < 200) numeric++;
      }
      if (total >= 1 && numeric === total) return col;
    }
    return -1;
  }

  function studentZoneIndexes(rows, headerIdx) {
    const maxLen = Math.max(...rows.map(r => r.length));
    const startCol = headerIdx >= 0 ? 0 : 3;
    const zone = [];
    for (let i = startCol; i < maxLen; i++) zone.push(i);
    return zone;
  }

  // ============ 时间解析 ============

  function parseTime(str) {
    const result = { dayOfWeek: null, startTime: '', endTime: '', hasTime: false };
    if (!str) return result;

    const s = String(str).trim();

    for (const [name, num] of Object.entries(DAY_MAP)) {
      if (s.includes(name)) {
        result.dayOfWeek = num;
        break;
      }
    }

    const range = s.match(/(\d{1,2})[:：点](\d{2})?\s*[-~～至到–—]\s*(\d{1,2})[:：点](\d{2})?/);
    if (range) {
      result.startTime = normTime(range[1], range[2]);
      result.endTime = normTime(range[3], range[4]);
      result.hasTime = true;
      return result;
    }

    const single = s.match(/(\d{1,2})[:：](\d{2})/);
    if (single) {
      result.startTime = normTime(single[1], single[2]);
      result.hasTime = true;
      return result;
    }

    const spoken = s.match(/(上午|早上|下午|晚上)?\s*(\d{1,2})\s*点/);
    if (spoken) {
      let h = parseInt(spoken[2], 10);
      const part = spoken[1] || '';
      if ((part === '下午' || part === '晚上') && h < 12) h += 12;
      result.startTime = String(h).padStart(2, '0') + ':00';
      result.hasTime = true;
    }

    return result;
  }

  function normTime(h, m) {
    return String(parseInt(h, 10)).padStart(2, '0') + ':' + (m || '00');
  }

  // ============ 学生解析 ============

  function splitNames(cell) {
    return String(cell)
      .split(/[、,，/;；\n\t]+/)
      .map(s => s.trim())
      .filter(s => s && s !== 'undefined' && s !== 'null' && !/^\d+$/.test(s));
  }

  function makeStudent(name) {
    return { name, status: 'normal' };
  }

  // ============ 合并 ============

  function mergeClasses(classes, warnings) {
    const merged = [];

    for (const cls of classes) {
      const dup = merged.find(c => c.name === cls.name);
      if (!dup) {
        merged.push(cls);
        continue;
      }
      const sameTime = dup.dayOfWeek === cls.dayOfWeek &&
        dup.startTime === cls.startTime && dup.endTime === cls.endTime;

      if (sameTime) {
        cls.students.forEach(s => {
          if (!dup.students.some(x => x.name === s.name)) dup.students.push(s);
        });
      } else {
        warnings.push(`发现同名班级「${cls.name}」但时间不同，已区分为两个班级`);
        merged.push({ ...cls, name: `${cls.name}（班2）` });
      }
    }

    return merged;
  }

  // ============ 文件读取 ============

  function readWorkbook(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          resolve(XLSX.read(data, { type: 'array' }));
        } catch (err) {
          reject(new Error('文件读取失败，请确保是有效的 Excel 文件'));
        }
      };
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.readAsArrayBuffer(file);
    });
  }

  // ============ 导出 ============

  return {
    parseFile,
    // 供测试/高级用法
    _internals: {
      parseSheet, parseTime, splitNames, findHeaderRow, detectColumns,
      detectMatrixHeader, detectMatrixDoubleCol, detectMatrixDoubleRow,
      detectTransposeMatrix, detectVerticalTable
    }
  };
})();
