/* ========================================
   座位表生成器 - 逻辑脚本
   ======================================== */

const STORAGE_KEY = 'teachtools_seat_planner_v1';

/** 状态 */
const state = {
  rows: 6,
  cols: 8,
  students: [],            // 全部学生名单 [{id, name}]
  /** 座位映射：座位key (row-col) -> 学生id */
  seatMap: {},
  /** 是否在名单卡片 / 座位里显示号数（1-based 序号） */
  showNumber: false,
  /** 手机端点击分配：当前选中的学生 id */
  selectedStudentId: null,
};

/** 返回学生在当前名单中的 1-based 号数；找不到返回 null */
function getStudentNumber(studentId) {
  if (!state.showNumber) return null;
  const idx = state.students.findIndex(s => s.id === studentId);
  return idx >= 0 ? idx + 1 : null;
}

/** 工具：生成唯一 id */
function uid() {
  return 's_' + Math.random().toString(36).slice(2, 9);
}

/** 手机端判定：以 768px 为界 */
function isMobileSeatMode() {
  return window.matchMedia('(max-width: 768px)').matches;
}

/** 切换选中 / 取消选中 */
function toggleSelectStudent(studentId) {
  if (state.selectedStudentId === studentId) {
    state.selectedStudentId = null;
  } else {
    state.selectedStudentId = studentId;
  }
  renderStudentList();
  renderSeatGrid();
  updateSeatHint();
}

/** 清空选中 */
function clearSeatSelection() {
  state.selectedStudentId = null;
  renderStudentList();
  renderSeatGrid();
  updateSeatHint();
}

/** 根据学生 id 找到所在座位 key */
function findSeatKeyByStudentId(studentId) {
  return Object.entries(state.seatMap).find(([k, v]) => v === studentId)?.[0] || null;
}

/** 取消某个座位 */
function unassignSeat(seatKey) {
  delete state.seatMap[seatKey];
  saveToStorage();
  renderStudentList();
  renderSeatGrid();
  updateCounts();
  updateSeatHint();
}

/** 手机端点击座位格子的核心逻辑 */
function handleSeatCellClick(cell) {
  const key = cell.dataset.seatKey;
  const sid = state.seatMap[key];
  const selectedId = state.selectedStudentId;

  if (selectedId && sid) {
    // 目标有人：交换
    const fromKey = findSeatKeyByStudentId(selectedId);
    if (fromKey) {
      // selected 在另一个座位上
      state.seatMap[key] = selectedId;
      state.seatMap[fromKey] = sid;
    } else {
      // selected 来自名单区：直接把目标座位换给 selected
      state.seatMap[key] = selectedId;
    }
  } else if (selectedId && !sid) {
    // 目标空：放入
    state.seatMap[key] = selectedId;
  } else if (!selectedId && sid) {
    // 未选中：取消该座位
    delete state.seatMap[key];
  } else {
    // 空座位 + 未选中：无操作
    return;
  }

  state.selectedStudentId = null;
  saveToStorage();
  renderStudentList();
  renderSeatGrid();
  updateCounts();
  updateSeatHint();
}

/** 更新底部 / 名单区提示 */
function updateSeatHint() {
  const list = document.getElementById('studentList');
  if (!list) return;
  let hint = list.querySelector('.sp-mobile-assign-hint');
  if (!hint) {
    hint = document.createElement('div');
    hint.className = 'sp-mobile-assign-hint';
    list.insertBefore(hint, list.firstChild);
  }
  if (isMobileSeatMode()) {
    if (state.selectedStudentId) {
      const stu = state.students.find(s => s.id === state.selectedStudentId);
      const name = stu ? stu.name : '已选中';
      hint.textContent = `✓ 已选中「${name}」，切换到「座位表」Tab 点击空座位放置`;
      hint.style.display = 'block';
    } else {
      hint.textContent = '💡 点击学生卡片选中，再切换到「座位表」Tab 点击空座位';
      hint.style.display = 'block';
    }
  } else {
    hint.style.display = 'none';
  }
}

/* 拖拽结束后屏蔽短暂 click */
let ignoreCardClickUntil = 0;

/* ================= 初始化 ================= */
document.addEventListener('DOMContentLoaded', async () => {
  // ========== 1. 认证初始化：requireLogin 永远不踢人，教学工具始终可用 ==========
  let authResult = null;
  try {
    authResult = (typeof requireLogin === 'function') ? (await requireLogin()) : null;
  } catch (e) {
    console.error('[TT] requireLogin failed:', e);
    authResult = null;
  }
  const authLevel = (authResult && authResult.authLevel) || 'guest';
  const user      = (authResult && authResult.user) || null;
  const profile   = (authResult && authResult.profile) || null;

  // ========== 2. 渲染顶栏身份（自动找 #pg_navuser / #pg_logout） ==========
  try {
    if (typeof renderIdentityByLevel === 'function') {
      renderIdentityByLevel(authLevel, user, profile);
    }
  } catch (e) { console.error('[TT] renderIdentityByLevel error:', e); }

  // ========== 3. 反馈按钮锁态（未登录/未审核 → 锁；已审核 → 解锁） ==========
  try {
    if (typeof lockFeedbackIfNotLoggedIn === 'function') {
      lockFeedbackIfNotLoggedIn(authLevel);
    }
  } catch (e) { console.error('[TT] lockFeedback error:', e); }

  // ========== 4. 反馈弹窗：选项视图 + 留言提交（app.js 提供） ==========
  try {
    if (typeof initFeedbackModalAnyPage === 'function') {
      initFeedbackModalAnyPage();
    }
  } catch (e) { console.error('[TT] initFeedbackModalAnyPage error:', e); }

  // ========== 5. 监听登录态变化（保持顶栏/锁态实时更新） ==========
  try {
    if (typeof mountAuthWatch === 'function') {
      mountAuthWatch(function (newResult) {
        const lv = (newResult && newResult.authLevel) || 'guest';
        const u  = (newResult && newResult.user) || null;
        const p  = (newResult && newResult.profile) || null;
        try { renderIdentityByLevel(lv, u, p); } catch (_) {}
        try { lockFeedbackIfNotLoggedIn(lv); } catch (_) {}
      });
    }
  } catch (e) { console.error('[TT] mountAuthWatch error:', e); }

  // ========== 6. 侧边栏切换：已由 js/app.js 的 initSidebarToggle() 统一接管 ==========

  // ========== 7. 工具业务逻辑 ==========
  // 载入本地数据（覆盖默认 6x8）
  loadFromStorage();

  // 绑定事件
  bindToolbarEvents();
  bindNamesModal();
  bindImportExcel();
  bindShowNumberToggle();
  bindStudentListDrop();
  bindMobileTabs();
  bindMobileActions();
  bindMobileMoreMenu();

  // 初始渲染
  document.getElementById('rowCount').value = state.rows;
  document.getElementById('colCount').value = state.cols;
  refreshShowNumberButton();
  renderStudentList();
  renderSeatGrid();
  updateCounts();
});

/* ================ 显示号数 开关 ================ */
function bindShowNumberToggle() {
  const btn = document.getElementById('toggleShowNumberBtn');
  btn.addEventListener('click', () => {
    state.showNumber = !state.showNumber;
    refreshShowNumberButton();
    saveToStorage();
    renderStudentList();
    renderSeatGrid();
  });
}
function refreshShowNumberButton() {
  const btn = document.getElementById('toggleShowNumberBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', state.showNumber ? 'true' : 'false');
  btn.classList.toggle('active', !!state.showNumber);
}

/* ================= 事件绑定 ================= */
function bindToolbarEvents() {
  document.getElementById('applyLayoutBtn').addEventListener('click', () => {
    let r = parseInt(document.getElementById('rowCount').value, 10);
    let c = parseInt(document.getElementById('colCount').value, 10);
    if (!r || r < 1 || r > 15) { ttToast('行数范围 1~15', 'warn'); return; }
    if (!c || c < 2 || c > 16) { ttToast('列数范围 2~16', 'warn'); return; }
    // 列数取偶数
    if (c % 2 !== 0) {
      c = c - 1;
      document.getElementById('colCount').value = c;
      ttToast('列数必须是偶数（每两列为一组），已自动调整为 ' + c, 'info');
    }
    state.rows = r;
    state.cols = c;
    // 清理越界座位
    for (const key of Object.keys(state.seatMap)) {
      const [row, col] = key.split('-').map(Number);
      if (row >= r || col >= c) delete state.seatMap[key];
    }
    saveToStorage();
    renderSeatGrid();
    updateCounts();
  });

  document.getElementById('clearSeatsBtn').addEventListener('click', async () => {
    const ok = await ttConfirm('确定清空座位？', '所有学生回到名单区，学生名单本身不会被删除。继续吗？', { okText: '清空座位', cancelText: '取消', type: 'warn' });
    if (!ok) return;
    state.seatMap = {};
    saveToStorage();
    renderStudentList();
    renderSeatGrid();
    updateCounts();
  });

  document.getElementById('exportPdfBtn').addEventListener('click', exportPdf);
  document.getElementById('exportExcelBtn').addEventListener('click', exportExcel);
}

function bindNamesModal() {
  const modal = document.getElementById('namesModal');
  const textarea = document.getElementById('namesTextarea');
  const listMode = document.getElementById('namesListMode');
  const textMode = document.getElementById('namesTextMode');
  const switchBtn = document.getElementById('switchNamesModeBtn');
  const container = document.getElementById('namesListContainer');
  const addBtn = document.getElementById('addNameRowBtn');
  const countHint = document.getElementById('namesCountHint');
  const clearBtn = document.getElementById('clearAllNamesBtn');

  let currentMode = 'list'; // 'list' | 'text'
  // 切换到文本模式时，缓存当前列表模式的 姓名→id 对应关系，
  // 切回列表模式时按"姓名+出现次序"匹配回填，避免重名学生 id 错乱
  let lastListStudents = [];

  /**
   * 按"姓名 + 出现次序"匹配旧名单中未占用的同名 id。
   * 用于纯文本模式无法携带 id 的场景：同一名字的第 k 次出现，
   * 对应旧名单中第 k 个未占用的同名 id；匹配不到则生成新 id。
   * 这样重名学生也能一一对应，不会丢座位。
   */
  function matchIdsByNamesAndOrder(names, oldStudents) {
    const buckets = new Map(); // name -> [id,...] 未占用队列
    for (const s of oldStudents) {
      if (!buckets.has(s.name)) buckets.set(s.name, []);
      buckets.get(s.name).push(s.id);
    }
    return names.map(name => {
      const queue = buckets.get(name);
      if (queue && queue.length) return { name, id: queue.shift() };
      return { name, id: uid() };
    });
  }

  function setMode(mode) {
    currentMode = mode;
    if (mode === 'text') {
      listMode.style.display = 'none';
      textMode.style.display = '';
      switchBtn.textContent = '🧾 列表模式';
      // 列表 → 文本：先缓存当前列表的 姓名→id，再把姓名同步到 textarea
      lastListStudents = collectStudentsFromList();
      textarea.value = lastListStudents.map(s => s.name).join('\n');
    } else {
      textMode.style.display = 'none';
      listMode.style.display = '';
      switchBtn.textContent = '📝 文本模式';
      // 文本 → 列表：按"姓名+次序"匹配回 id（优先用切走时的缓存，再退回 state.students）
      const names = textarea.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const oldStudents = lastListStudents.length ? lastListStudents : state.students;
      renderNamesList(matchIdsByNamesAndOrder(names, oldStudents));
    }
    updateCountHint();
  }

  function renderNamesList(students) {
    container.innerHTML = '';
    const arr = students && students.length ? students : [{ name: '', id: '' }];
    arr.forEach(s => addNameRow(s.name, s.id));
    updateCountHint();
  }

  function addNameRow(name = '', id = '') {
    const row = document.createElement('div');
    row.className = 'names-row';

    const num = document.createElement('div');
    num.className = 'names-row-num';
    num.textContent = container.children.length + 1;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'names-row-input';
    input.placeholder = '请输入学生姓名';
    input.value = name || '';
    // data-id 用于保存时追踪学生身份，避免重名导致 id 错乱（空字符串表示新增行）
    if (id) input.dataset.id = id;
    input.addEventListener('input', updateCountHint);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'names-row-del';
    delBtn.title = '删除此行';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      row.remove();
      // 重新编号
      Array.from(container.children).forEach((el, i) => {
        const n = el.querySelector('.names-row-num');
        if (n) n.textContent = i + 1;
      });
      updateCountHint();
    });

    row.appendChild(num);
    row.appendChild(input);
    row.appendChild(delBtn);
    container.appendChild(row);
    return row;
  }

  /** 收集列表模式当前内容，返回 [{name, id}]，id 缺失则为空字符串 */
  function collectStudentsFromList() {
    return Array.from(container.querySelectorAll('.names-row-input'))
      .map(i => ({ name: i.value.trim(), id: i.dataset.id || '' }))
      .filter(s => s.name);
  }
  function collectNamesFromList() {
    return collectStudentsFromList().map(s => s.name);
  }

  function updateCountHint() {
    const names = currentMode === 'list'
      ? collectNamesFromList()
      : textarea.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (countHint) countHint.textContent = `共 ${names.length} 人`;
  }

  // 打开弹窗 → 回填当前名单（带 id，保证重名学生身份不丢）
  document.getElementById('editNamesBtn').addEventListener('click', () => {
    const arr = state.students.map(s => ({ name: s.name, id: s.id }));
    // 先回填两种容器（避免切换时空白）
    textarea.value = arr.map(s => s.name).join('\n');
    lastListStudents = arr.slice();
    renderNamesList(arr);
    setMode('list'); // 默认列表模式
    modal.classList.add('show');
  });

  // 模式切换
  switchBtn.addEventListener('click', () => {
    setMode(currentMode === 'list' ? 'text' : 'list');
  });

  // 清空全部：直接清 state、保存、重渲染并关闭弹窗，让名单面板立即变空
  clearBtn.addEventListener('click', async () => {
    const ok = await ttConfirm('确定清空整个名单？', '所有学生名单与已分配的座位都会一起清空。确定无法撤销，继续吗？', { okText: '全部清空', cancelText: '再想想', type: 'danger' });
    if (!ok) return;
    state.students = [];
    state.seatMap = {};
    lastListStudents = [];
    saveToStorage();
    renderStudentList();
    renderSeatGrid();
    updateCounts();
    modal.classList.remove('show');
  });

  // 新增行
  addBtn.addEventListener('click', () => {
    const row = addNameRow('', '');
    updateCountHint();
    const inp = row.querySelector('.names-row-input');
    if (inp) inp.focus();
  });

  // textarea 改动时更新计数
  textarea.addEventListener('input', updateCountHint);

  modal.querySelectorAll('[data-close-names]').forEach(btn => {
    btn.addEventListener('click', () => modal.classList.remove('show'));
  });
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('show'); });

  document.getElementById('saveNamesBtn').addEventListener('click', () => {
    // 列表模式直接读 data-id；文本模式按"姓名+次序"匹配旧名单复用 id
    let newStudents;
    if (currentMode === 'list') {
      newStudents = collectStudentsFromList().map(s => ({ name: s.name, id: s.id || uid() }));
    } else {
      const names = textarea.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      newStudents = matchIdsByNamesAndOrder(names, state.students);
    }
    if (newStudents.length === 0) {
      ttToast('名单不能为空', 'warn');
      return;
    }
    // 删除不存在学生的座位
    const newIds = new Set(newStudents.map(s => s.id));
    for (const [key, sid] of Object.entries(state.seatMap)) {
      if (!newIds.has(sid)) delete state.seatMap[key];
    }
    state.students = newStudents;
    saveToStorage();
    renderStudentList();
    renderSeatGrid();
    updateCounts();
    modal.classList.remove('show');
  });
}

/**
 * 智能识别 Excel 中的学生姓名。
 * 支持的常见格式：
 *  1) 单列姓名（第 0 列）
 *  2) 有表头：某一行含「姓名/学生姓名/名字」，读取该列下方数据
 *  3) 双列/多列排版（如小学打印用模板：左右两组各有序号+姓名并排）
 *     → 自动识别所有姓名列并合并去重
 *  4) 顶部有标题行（如班级名） → 自动跳过
 */
function parseNamesFromWorkbook(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  // 把所有单元格转成字符串、trim
  const rows = (data || []).map(r => (Array.isArray(r) ? r : []).map(c => String(c ?? '').trim()));

  const NAME_KEYS = ['姓名', '学生姓名', '名字', 'name', '学生'];
  const SKIP_WORDS = ['序号', '学号', '班级', '组别', '座号', '组号', '性别', '联系电话', '电话', '备注', '家长'];
  const HEADER_HINTS = ['序号', '学号', '姓名', '学生姓名', '组别', '班级'];

  // ---- 第一步：找「表头行」的位置：第一个出现 NAME_KEYS 的行 ----
  let headerRow = -1;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      if (NAME_KEYS.includes(v)) { headerRow = r; break; }
    }
    if (headerRow >= 0) break;
  }

  // 如果找到表头行 → 进一步：找所有"姓名列"的索引（支持多列）
  if (headerRow >= 0) {
    const header = rows[headerRow];
    const nameCols = [];
    const seqCols = {}; // nameCol -> 关联的序号列索引
    for (let c = 0; c < header.length; c++) {
      if (NAME_KEYS.includes(header[c])) {
        nameCols.push(c);
        // 往前找最近的"序号"列（双列打印格式常见：序号|姓名|...|序号|姓名）
        for (let sc = c - 1; sc >= Math.max(0, c - 3); sc--) {
          if (header[sc] && ['序号', '学号', 'No', 'NO'].includes(header[sc])) {
            seqCols[c] = sc;
            break;
          }
        }
      }
    }
    if (nameCols.length === 0) headerRow = -1; // 兜底
    else {
      // 逐列扫描（而非逐行），确保双列打印格式下左列先、右列后
      const seen = new Set();
      const names = [];
      // 如果有关联的序号列，收集 {name, seq} 后按序号排序
      const withSeq = [];
      let hasAnySeq = false;

      for (const nc of nameCols) {
        const sc = seqCols[nc];
        for (let r = headerRow + 1; r < rows.length; r++) {
          const row = rows[r];
          if (!row || row.length === 0) continue;
          const v = row[nc] || '';
          if (!v) continue;
          if (isLikelySkipped(v, SKIP_WORDS.concat(NAME_KEYS, HEADER_HINTS))) continue;
          if (/^[0-9.]+$/.test(v)) continue;
          if (seen.has(v)) continue;
          seen.add(v);
          if (sc) {
            const seqVal = parseInt(row[sc], 10);
            withSeq.push({ name: v, seq: isNaN(seqVal) ? 9999 : seqVal });
            hasAnySeq = true;
          } else {
            withSeq.push({ name: v, seq: names.length + withSeq.length });
          }
        }
      }

      if (hasAnySeq) {
        withSeq.sort((a, b) => a.seq - b.seq);
        return withSeq.map(x => x.name);
      }
      return withSeq.map(x => x.name);
    }
  }

  // ---- 没有表头：启发式识别 ----
  // 规则：
  //  - 收集整个表格所有单元格
  //  - 跳过纯数字（序号/学号）、SKIP_WORDS
  //  - 内容长度 2~15 的中文优先
  //  - 如果某一整列都看起来是数字，那列整体跳过
  const nrows = rows.length;
  const ncols = rows.reduce((m, r) => Math.max(m, r.length), 0);

  // 判断哪些列是"纯数字列"（序号/学号列）→ 直接整列跳过
  const numericCol = new Array(ncols).fill(true);
  for (let c = 0; c < ncols; c++) {
    let sample = 0, nonNum = 0;
    for (let r = 0; r < nrows; r++) {
      const v = (rows[r] && rows[r][c]) || '';
      if (!v) continue;
      sample++;
      if (!/^[0-9.]+$/.test(v)) nonNum++;
    }
    if (sample < 3) numericCol[c] = false; // 数据太少不判断
    else numericCol[c] = nonNum <= Math.max(1, Math.floor(sample * 0.2));
  }

  const seen = new Set();
  const names = [];
  for (let r = 0; r < nrows; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < ncols; c++) {
      if (numericCol[c]) continue;
      const v = row[c] || '';
      if (!v) continue;
      if (isLikelySkipped(v, SKIP_WORDS.concat(NAME_KEYS, HEADER_HINTS))) continue;
      if (/^[0-9.]+$/.test(v)) continue;
      // 过滤：长度 2~15（合理中文姓名范围）
      if (v.length < 2 || v.length > 15) continue;
      // 如果包含明显非姓名字符：@ 邮箱、电话 11 位数字、括号备注类（这里稍微宽松点，允许括号，但有邮箱/@/http 跳过）
      if (/[@http\/]/.test(v)) continue;
      if (!seen.has(v)) { seen.add(v); names.push(v); }
    }
  }
  return names;

  function isLikelySkipped(v, list) {
    const s = String(v || '').trim();
    if (!s) return true;
    return list.some(k => s === k || s.includes(k) && s.length <= 8);
  }
}

function bindImportExcel() {
  const fileInput = document.getElementById('excelFileInput');
  document.getElementById('importExcelBtn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const names = parseNamesFromWorkbook(wb);
      if (names.length === 0) {
        ttToast('没找到姓名，请确认 Excel 中含有学生姓名，或把姓名列的表头改成「姓名」/「学生姓名」', 'warn');
        return;
      }
      const idMap = new Map(state.students.map(s => [s.name, s.id]));
      state.students = names.map(n => ({ id: idMap.get(n) || uid(), name: n }));
      const idSet = new Set(state.students.map(s => s.id));
      for (const [k, v] of Object.entries(state.seatMap)) {
        if (!idSet.has(v)) delete state.seatMap[k];
      }
      saveToStorage();
      renderStudentList();
      renderSeatGrid();
      updateCounts();
      ttToast(`✅ 成功导入 ${names.length} 名学生`, 'success');
    } catch (err) {
      console.error(err);
      const errMsg = (typeof translateSupabaseError === 'function' && typeof err !== 'string')
        ? translateSupabaseError(err) : ('导入失败：' + (err.message || err));
      ttToast(errMsg, 'error');
    } finally {
      fileInput.value = '';
    }
  });
}

/* ================= 渲染：学生名单（只显示未安排的学生） ================= */
function renderStudentList() {
  const container = document.getElementById('studentList');
  container.innerHTML = '';
  const assignedIds = new Set(Object.values(state.seatMap));
  const unassigned = state.students.filter(s => !assignedIds.has(s.id));

  if (state.students.length === 0) {
    container.innerHTML = '<div class="sp-empty-hint">点击"编辑名单"添加学生</div>';
    return;
  }
  if (unassigned.length === 0) {
    container.innerHTML = '<div class="sp-empty-hint">✅ 所有学生都已安排座位</div>';
    return;
  }
  for (const s of unassigned) {
    container.appendChild(makeStudentCard(s, null));
  }
  updateSeatHint();
}

/** 创建学生 DOM 卡片。seatKey=null 表示来自名单区；否则为已安排（记录位置方便拖拽交换） */
function makeStudentCard(student, seatKey) {
  const el = document.createElement('div');
  el.className = 'student-card';
  if (!seatKey && state.selectedStudentId === student.id) {
    el.classList.add('selected');
  }
  el.draggable = true;
  el.dataset.studentId = student.id;
  if (seatKey) el.dataset.seatKey = seatKey;

  const num = getStudentNumber(student.id);
  if (num != null) {
    const badge = document.createElement('span');
    badge.className = 'student-number';
    badge.textContent = num;
    el.appendChild(badge);
  }
  const nameSpan = document.createElement('span');
  nameSpan.className = 'student-name';
  nameSpan.textContent = student.name;
  el.appendChild(nameSpan);

  let dragStartTime = 0;
  el.addEventListener('dragstart', e => {
    dragStartTime = Date.now();
    el.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    const payload = JSON.stringify({ studentId: student.id, fromSeatKey: seatKey || null });
    e.dataTransfer.setData('application/json', payload);
    e.dataTransfer.setData('text/plain', student.id);
  });
  el.addEventListener('dragend', () => {
    el.classList.remove('dragging');
    // dragend 后浏览器可能触发一次 click，屏蔽 400ms 内的 click
    ignoreCardClickUntil = Date.now() + 400;
  });

  /* 手机端：点击分配 / 取消座位 */
  el.addEventListener('click', e => {
    if (Date.now() < ignoreCardClickUntil) return;
    if (!isMobileSeatMode()) return;
    // 桌面端不处理 click

    if (!seatKey) {
      // 名单区卡片：切换选中
      e.stopPropagation();
      toggleSelectStudent(student.id);
      return;
    }

    // 座位内的卡片
    e.stopPropagation();
    if (state.selectedStudentId === student.id) {
      // 取消选中（自己）
      clearSeatSelection();
    } else if (state.selectedStudentId) {
      // 选中了其他学生：执行交换
      const parentCell = el.closest('.seat-cell');
      if (parentCell) handleSeatCellClick(parentCell);
      return;
    } else {
      // 没有选中任何学生：取消这个座位
      unassignSeat(seatKey);
    }
  });
  return el;
}

/* ================= 渲染：座位网格 ================= */
function renderSeatGrid() {
  const grid = document.getElementById('seatGrid');
  grid.innerHTML = '';

  // 生成 grid-template-columns：
  // 每 2 列座位 + 1 个过道，但是最后一组后面不加过道
  const cols = state.cols;
  const rows = state.rows;
  const colTemplateParts = [];
  // 列编号
  const colOrder = []; // 存每个 grid 列的含义：'seat-0','seat-1','aisle','seat-2','seat-3','aisle', ...
  for (let c = 0; c < cols; c++) {
    colTemplateParts.push('auto');
    colOrder.push('seat-' + c);
    // 每 2 列后加一个过道，但不是最后一列之后
    if ((c + 1) % 2 === 0 && c + 1 < cols) {
      colTemplateParts.push('24px');
      colOrder.push('aisle');
    }
  }
  grid.style.gridTemplateColumns = colTemplateParts.join(' ');
  grid.style.gridTemplateRows = `repeat(${rows}, auto)`;

  const idToStudent = new Map(state.students.map(s => [s.id, s]));

  // 逐行逐列渲染
  for (let r = 0; r < rows; r++) {
    for (let ci = 0; ci < colOrder.length; ci++) {
      const kind = colOrder[ci];
      if (kind === 'aisle') {
        const aisle = document.createElement('div');
        aisle.className = 'aisle-col';
        grid.appendChild(aisle);
        continue;
      }
      const c = parseInt(kind.split('-')[1], 10);
      const key = `${r}-${c}`;
      const cell = document.createElement('div');
      cell.className = 'seat-cell';
      cell.dataset.seatKey = key;

      // 拖入事件（桌面端）
      cell.addEventListener('dragover', e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        cell.classList.add('drag-over');
      });
      cell.addEventListener('dragleave', () => cell.classList.remove('drag-over'));
      cell.addEventListener('drop', e => {
        e.preventDefault();
        cell.classList.remove('drag-over');
        handleDropToSeat(cell, e);
      });

      // 手机端点击分配
      cell.addEventListener('click', e => {
        if (!isMobileSeatMode()) return;
        // 如果点击的是座位里的学生卡片，让卡片自己的 click 处理
        if (e.target.closest('.student-card')) return;
        handleSeatCellClick(cell);
      });

      // 若有学生
      const sid = state.seatMap[key];
      if (sid) {
        const stu = idToStudent.get(sid);
        if (stu) {
          cell.classList.add('filled');
          cell.appendChild(makeStudentCard(stu, key));
        }
      } else if (isMobileSeatMode() && state.selectedStudentId) {
        // 空座位且已选中学生：高亮提示可放置
        cell.classList.add('selected-target');
      }
      grid.appendChild(cell);
    }
  }
}

/** 名单区作为“拖回去取消座位”的放置目标。
 *  studentList 是稳定 DOM，只在初始化时绑一次；放在 renderSeatGrid 内会随每次渲染重复绑定，导致 drop 触发 N 次。 */
function bindStudentListDrop() {
  const listEl = document.getElementById('studentList');
  listEl.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
  listEl.addEventListener('drop', e => {
    e.preventDefault();
    const payload = parsePayload(e);
    if (!payload) return;
    if (payload.fromSeatKey) {
      delete state.seatMap[payload.fromSeatKey];
      saveToStorage();
      renderStudentList();
      renderSeatGrid();
      updateCounts();
    }
  });
}

function parsePayload(e) {
  try {
    const json = e.dataTransfer.getData('application/json');
    if (json) return JSON.parse(json);
    const id = e.dataTransfer.getData('text/plain');
    return id ? { studentId: id, fromSeatKey: null } : null;
  } catch { return null; }
}

/** 把一个卡片拖到座位单元格上的逻辑 */
function handleDropToSeat(targetCell, e) {
  const payload = parsePayload(e);
  if (!payload) return;
  const targetKey = targetCell.dataset.seatKey;
  const { studentId, fromSeatKey } = payload;

  // 1）同一个座位拖回来：无操作
  if (fromSeatKey && fromSeatKey === targetKey) return;

  const targetOldId = state.seatMap[targetKey];

  // 2）来源是名单区（未安排）
  if (!fromSeatKey) {
    // 目标空：直接放；目标有人：交换位置（对方回到名单区）
    state.seatMap[targetKey] = studentId;
    saveToStorage();
    renderStudentList();
    renderSeatGrid();
    updateCounts();
    return;
  }

  // 3）来源是另一个座位
  if (targetOldId) {
    // 交换
    state.seatMap[targetKey] = studentId;
    state.seatMap[fromSeatKey] = targetOldId;
  } else {
    // 移动到空位
    state.seatMap[targetKey] = studentId;
    delete state.seatMap[fromSeatKey];
  }
  saveToStorage();
  renderStudentList();
  renderSeatGrid();
  updateCounts();
}

/* ================= 手机端 Tab 切换 ================= */
function bindMobileTabs() {
  const tabs = document.querySelectorAll('.sp-tab');
  const workspace = document.querySelector('.sp-workspace');
  if (!tabs.length || !workspace) return;

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      if (!target) return;

      tabs.forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      workspace.dataset.activeTab = target;

      // 切到名单 Tab 时刷新提示，确保选中态可见
      if (target === 'names') {
        updateSeatHint();
      }
    });
  });
}

/* ================= 手机端底部操作栏 ================= */
function bindMobileActions() {
  const pairs = [
    ['mobileClearSeatsBtn', 'clearSeatsBtn'],
    ['mobileExportPdfBtn', 'exportPdfBtn'],
    ['mobileExportExcelBtn', 'exportExcelBtn'],
  ];
  pairs.forEach(([mobileId, desktopId]) => {
    const mobileBtn = document.getElementById(mobileId);
    const desktopBtn = document.getElementById(desktopId);
    if (mobileBtn && desktopBtn) {
      mobileBtn.addEventListener('click', () => desktopBtn.click());
    }
  });
}

/* ================= 手机端「更多」下拉菜单 ================= */
function bindMobileMoreMenu() {
  const wrapper = document.querySelector('.sp-toolbar--mobile-settings');
  const moreBtn = document.getElementById('mobileMoreBtn');
  if (!wrapper || !moreBtn) return;

  moreBtn.addEventListener('click', e => {
    e.stopPropagation();
    wrapper.classList.toggle('open');
  });

  // 点击外部关闭
  document.addEventListener('click', () => wrapper.classList.remove('open'));
  wrapper.addEventListener('click', e => e.stopPropagation());

  // 下拉项映射到桌面已有按钮
  const pairs = [
    ['mobileEditNamesBtn', 'editNamesBtn'],
    ['mobileImportBtn', 'importExcelBtn'],
    ['mobileToggleNumberBtn', 'toggleShowNumberBtn'],
  ];
  pairs.forEach(([mobileId, desktopId]) => {
    const mobileItem = document.getElementById(mobileId);
    const desktopBtn = document.getElementById(desktopId);
    if (mobileItem && desktopBtn) {
      mobileItem.addEventListener('click', () => {
        wrapper.classList.remove('open');
        desktopBtn.click();
      });
    }
  });
}

/* ================= 统计计数 ================= */
function updateCounts() {
  const assigned = Object.keys(state.seatMap).length;
  document.getElementById('assignedCount').textContent = `已就座：${assigned} 人`;
  document.getElementById('unassignedCount').textContent = `待安排：${state.students.length - assigned} 人`;
  const badge = document.getElementById('namesTotalBadge');
  if (badge) badge.textContent = `共 ${state.students.length} 人`;
}

/* ================= localStorage ================= */
/* 只记住布局偏好（行列数、号数开关）；学生名单与座位分配不持久化 —— 每次打开都是空名单，
   需要重新导入/编辑（避免历史名单干扰新一次排座） */
function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      rows: state.rows, cols: state.cols,
      showNumber: !!state.showNumber,
      students: state.students,
      seatMap: state.seatMap
    }));
  } catch (err) { console.warn('保存失败', err); }
}
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.rows) state.rows = data.rows;
    if (data.cols) state.cols = data.cols;
    if (typeof data.showNumber === 'boolean') state.showNumber = data.showNumber;
    if (Array.isArray(data.students)) state.students = data.students;
    if (data.seatMap && typeof data.seatMap === 'object') state.seatMap = data.seatMap;
  } catch (err) { console.warn('加载失败', err); }
}
/* ================= 导出 PDF ================= */
async function exportPdf() {
  if (!document.getElementById('seatGrid').children.length) {
    ttToast('还没有生成座位布局，请先调整行列数', 'warn');
    return;
  }
  const wrap = document.querySelector('.sp-grid-wrap');
  const btn = document.getElementById('exportPdfBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="loading"></span> 生成中...';

  // 在截图区域临时打上 "pdf-exporting" 类，隐藏不需要打印的元素（提示文字、拖动样式等）
  const oldCls = wrap.className;
  wrap.classList.add('pdf-exporting');
  try {
    const canvas = await html2canvas(wrap, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
    });
    const imgData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const drawW = canvas.width * ratio;
    const drawH = canvas.height * ratio;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;
    pdf.addImage(imgData, 'PNG', x, y, drawW, drawH);
    pdf.save('座位表.pdf');
  } catch (err) {
    console.error(err);
    ttToast('导出 PDF 失败：' + (err.message || err), 'error');
  } finally {
    wrap.className = oldCls;
    btn.disabled = false;
    btn.innerHTML = '📄 导出 PDF';
  }
}

/* ================= 导出 Excel（.xls，值日表风格版式：深绿表头 + 交替行底色 + 更大字号） ================= */
function exportExcel() {
  if (!state.rows || !state.cols) { ttToast('还没有生成座位布局', 'warn'); return; }
  const idToStudent = new Map(state.students.map(s => [s.id, s]));
  const cols = state.cols;
  const rows = state.rows;

  const colMap = [];
  for (let c = 0; c < cols; c++) {
    colMap.push({ kind: 'seat', c });
    if ((c + 1) % 2 === 0 && c + 1 < cols) colMap.push({ kind: 'aisle' });
  }
  const totalCols = colMap.length;

  const fontFull = "'微软雅黑','Microsoft YaHei', SimHei, sans-serif";

  const formatName = (stu) => {
    if (!stu) return '&nbsp;';
    const name = stu.name;
    if (state.showNumber) {
      const idx = state.students.findIndex(s => s.id === stu.id);
      const n = idx >= 0 ? idx + 1 : '';
      return `<span style="font-family:${fontFull};font-size:18pt;color:#3e6b2e;font-weight:700;">${n}.</span>
              <span style="font-family:${fontFull};font-size:20pt;color:#111;font-weight:600;">&nbsp;${escapeHtml(name)}</span>`;
    }
    return `<span style="font-family:${fontFull};font-size:20pt;color:#111;font-weight:600;">${escapeHtml(name)}</span>`;
  };

  // ------- 颜色（参考值日表配色） -------
  const C_HEADER_BG  = '#6FAB45';   // 深草绿（值日表表头色）
  const C_PODIUM_BG  = '#E7F1D8';   // 淡黄绿（值日表"扫地/拖地"那行底色）
  const C_ALT_BG     = '#F3F8EA';   // 更淡一点的黄绿（奇偶交替中的偶数行）
  const C_BORDER     = '#2f2f2f';   // 细黑边（值日表里那种深黑色边框）
  const C_BORDER_LT  = '#82a86a';   // 表头内部细边

  const borderAllThin = `border-top:1pt solid ${C_BORDER};border-bottom:1pt solid ${C_BORDER};border-left:1pt solid ${C_BORDER};border-right:1pt solid ${C_BORDER};`;

  const trs = [];
  // 1) 大标题（模仿值日表的"星期表头"——整行深绿底 + 白色粗大字）
  trs.push(`<tr>
    <td colspan="${totalCols}"
      style="height:110pt;mso-height-source:userset;
             text-align:center;vertical-align:middle;
             font-family:${fontFull};font-size:48pt;font-weight:700;
             color:#ffffff;background:${C_HEADER_BG};
             border-top:2pt solid ${C_BORDER};border-bottom:2pt solid ${C_BORDER};
             border-left:2pt solid ${C_BORDER};border-right:2pt solid ${C_BORDER};
             letter-spacing:18pt;">座&nbsp;位&nbsp;表</td>
  </tr>`);

  // 2) 大标题和讲台之间留间距
  trs.push(`<tr><td colspan="${totalCols}" style="height:22pt;mso-height-source:userset;border:none;background:#fff;">&nbsp;</td></tr>`);

  // 3) 讲台行（淡绿底色，模拟值日表左列"岗位"的背景色，字居中加深描边）
  trs.push(`<tr>
    <td colspan="${totalCols}"
      style="height:78pt;mso-height-source:userset;
             text-align:center;vertical-align:middle;
             font-family:${fontFull};font-size:28pt;font-weight:700;letter-spacing:28pt;color:#2a4020;
             background:${C_PODIUM_BG};
             border-top:2pt solid ${C_BORDER};border-bottom:2pt solid ${C_BORDER};
             border-left:2pt solid ${C_BORDER};border-right:2pt solid ${C_BORDER};">讲&nbsp;&nbsp;台</td>
  </tr>`);

  // 4) 讲台和数据之间留间距
  trs.push(`<tr><td colspan="${totalCols}" style="height:18pt;mso-height-source:userset;border:none;background:#fff;">&nbsp;</td></tr>`);

  // 5) 座位数据行（交替行底色）：座位格 150pt 宽 / 64pt 高
  for (let r = 0; r < rows; r++) {
    const isAlt = (r % 2 === 1);
    const rowBg = isAlt ? C_ALT_BG : '#ffffff';
    const tds = [];
    for (let i = 0; i < colMap.length; i++) {
      const col = colMap[i];
      if (col.kind === 'aisle') {
        tds.push(`<td style="width:32pt;mso-width-source:userset;border:none;background:#fff;">&nbsp;</td>`);
        continue;
      }
      const key = `${r}-${col.c}`;
      const sid = state.seatMap[key];
      const stu = sid ? idToStudent.get(sid) : null;
      const content = formatName(stu);
      tds.push(
        `<td style="width:150pt;mso-width-source:userset;height:64pt;mso-height-source:userset;
                   text-align:center;vertical-align:middle;
                   ${borderAllThin}background:${rowBg};">${content}</td>`
      );
    }
    trs.push(`<tr>${tds.join('')}</tr>`);
  }

  // colgroup：列宽用 pt（Excel 认 pt 不认 px）
  const colgroup = colMap.map(col => (
    col.kind === 'aisle'
      ? '<col style="width:32pt;mso-width-source:userset;">'
      : '<col style="width:150pt;mso-width-source:userset;">'
  )).join('');

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:x="urn:schemas-microsoft-com:office:excel"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<!--[if gte mso 9]><xml>
<x:ExcelWorkbook>
  <x:ExcelWorksheets>
    <x:ExcelWorksheet>
      <x:Name>座位表</x:Name>
      <x:WorksheetOptions>
        <x:DisplayGridlines>false</x:DisplayGridlines>
        <x:Print>
          <x:ValidPrinterInfo/>
          <x:PaperSize>9</x:PaperSize>
          <x:Orientation>Landscape</x:Orientation>
          <x:FitToPage/>
        </x:Print>
        <x:Zoom>110</x:Zoom>
      </x:WorksheetOptions>
      <x:PageSetup>
        <x:Layout x:Orientation="Landscape" x:FitToWidth="1" x:FitToHeight="0"/>
        <x:Header x:Margin="0"/>
        <x:Footer x:Margin="0"/>
        <x:PageMargins x:Bottom="0.3" x:Left="0.25" x:Right="0.25" x:Top="0.3"/>
      </x:PageSetup>
    </x:ExcelWorksheet>
  </x:ExcelWorksheets>
</x:ExcelWorkbook>
</xml><![endif]-->
<style>
  html,body { margin: 0; padding: 0; background: #fff; }
  table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; border-spacing: 0; }
  td { mso-number-format: '\\@'; mso-padding-alt: 0; padding: 0; margin: 0; }
  col { mso-width-source: userset; }
</style>
</head>
<body>
<table border="0" cellpadding="0" cellspacing="0" style="margin:0 auto;">
  <colgroup>${colgroup}</colgroup>
  <tbody>
    ${trs.join('\n    ')}
  </tbody>
</table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '座位表.xls';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* 小工具：HTML 转义 */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/* ============== 以下为工具通用函数（已通过引入 auth.js 使用 requireLogin/logout） ==============
   侧边栏切换 + Feedback 弹窗均已由 js/app.js 统一接管：
   - initSidebarToggle()        ：切换逻辑（默认展开、不记忆状态；锁定页强制展开）
   - initFeedbackModalAnyPage() ：未登录锁定拦截、统一 submitFeedback、关闭后清空输入框 */
