/* ========================================
   值日表生成器 - 核心逻辑
   ======================================== */

const STORAGE_KEY = 'teachtools_duty_roster_v1';
const DAYS = ['星期一', '星期二', '星期三', '星期四', '星期五'];
const DEFAULT_POSTS = ['扫地', '擦黑板', '擦窗户', '倒垃圾', '整理讲台', '关灯锁门'];

/* ============ 状态 ============ */
const state = {
  students: [],                 // [{id, name}]
  posts: [],                    // [{id, name}]
  assignments: {},              // 'r-c' -> [studentId,...]（只存逻辑坐标，合并后数据仍存在 master/origin 位置）
  merges: [],                   // [{ startR, startC, rowspan, colspan }]
  /** 是否在名单卡片 / 值日单元格里显示号数（1-based 序号） */
  showNumber: false,
  /** 名单面板是否同时显示已分配的学生（已分配的灰色底、不可拖拽） */
  showAllStudents: false,
  /** 备注区内容 */
  notes: '',
};

/* 选区状态 */
const selection = {
  active: false,
  startR: -1, startC: -1,
  endR: -1,   endC: -1,
};

/* 手机端交互状态 */
const mobileState = {
  activeTab: 'names',        // 'names' | 'table'
  selectedStudentId: null,   // 已选中的学生 id
  selectedSource: null,      // 'list' | { r, c }
  mode: 'normal',            // 'normal' | 'merge' | 'unmerge'
  mergeStart: null,          // { r, c }
  moreMenuOpen: false,
};

/* ======================================================
 * 工具函数
 * ====================================================== */
function uid() { return 's_' + Math.random().toString(36).slice(2, 9); }
function pid() { return 'p_' + Math.random().toString(36).slice(2, 9); }

/** 返回学生在当前名单中的 1-based 号数；未开启号数显示或找不到返回 null */
function getStudentNumber(studentId) {
  if (!state.showNumber) return null;
  const idx = state.students.findIndex(s => s.id === studentId);
  return idx >= 0 ? idx + 1 : null;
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
  const rows = (data || []).map(r => (Array.isArray(r) ? r : []).map(c => String(c ?? '').trim()));

  const NAME_KEYS = ['姓名', '学生姓名', '名字', 'name', '学生'];
  const SKIP_WORDS = ['序号', '学号', '班级', '组别', '座号', '组号', '性别', '联系电话', '电话', '备注', '家长'];
  const HEADER_HINTS = ['序号', '学号', '姓名', '学生姓名', '组别', '班级'];

  let headerRow = -1;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      if (NAME_KEYS.includes(row[c])) { headerRow = r; break; }
    }
    if (headerRow >= 0) break;
  }

  if (headerRow >= 0) {
    const header = rows[headerRow];
    const nameCols = [];
    const seqCols = {};
    for (let c = 0; c < header.length; c++) {
      if (NAME_KEYS.includes(header[c])) {
        nameCols.push(c);
        for (let sc = c - 1; sc >= Math.max(0, c - 3); sc--) {
          if (header[sc] && ['序号', '学号', 'No', 'NO'].includes(header[sc])) {
            seqCols[c] = sc;
            break;
          }
        }
      }
    }
    if (nameCols.length > 0) {
      const seen = new Set();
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
            withSeq.push({ name: v, seq: withSeq.length });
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

  // 无表头启发式识别
  const nrows = rows.length;
  const ncols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const numericCol = new Array(ncols).fill(true);
  for (let c = 0; c < ncols; c++) {
    let sample = 0, nonNum = 0;
    for (let r = 0; r < nrows; r++) {
      const v = (rows[r] && rows[r][c]) || '';
      if (!v) continue;
      sample++;
      if (!/^[0-9.]+$/.test(v)) nonNum++;
    }
    numericCol[c] = sample >= 3 && nonNum <= Math.max(1, Math.floor(sample * 0.2));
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
      if (v.length < 2 || v.length > 15) continue;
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

/* ======================================================
 * 手机端交互辅助函数
 * ====================================================== */
function isMobile() { return window.matchMedia('(max-width: 900px)').matches; }

function updateMobileHint(text, type) {
  const el = document.getElementById('mobileHint');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'dr-mobile-hint' + (type ? ' ' + type : '');
  el.style.display = text ? 'block' : 'none';
}

function updateMobileSelectedStatus() {
  const el = document.getElementById('mobileSelectedStatus');
  if (!el) return;
  if (mobileState.selectedStudentId) {
    const s = state.students.find(x => x.id === mobileState.selectedStudentId);
    el.textContent = s ? `已选：${s.name}` : '未选择学生';
    el.classList.add('has-student');
  } else {
    el.textContent = '未选择学生';
    el.classList.remove('has-student');
  }
}

function setMobileTab(tab) {
  mobileState.activeTab = tab;
  const workspace = document.getElementById('drWorkspace');
  if (workspace) workspace.dataset.activeTab = tab;
  document.querySelectorAll('.dr-mobile-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  if (tab === 'table') {
    updateMobileSelectedStatus();
  }
}

function clearMobileSelection() {
  mobileState.selectedStudentId = null;
  mobileState.selectedSource = null;
  document.querySelectorAll('.student-card.selected').forEach(el => el.classList.remove('selected'));
  updateMobileSelectedStatus();
  if (isMobile()) {
    updateMobileHint(mobileState.mode === 'normal' ? '点选学生后，切换到"值日表"Tab，点击空单元格分配。' : '');
  }
}

function selectStudent(studentId) {
  if (mobileState.mode !== 'normal') return; // 合并/取消合并模式下不选学生
  if (mobileState.selectedStudentId === studentId) {
    clearMobileSelection();
    return;
  }
  mobileState.selectedStudentId = studentId;
  mobileState.selectedSource = 'list';
  document.querySelectorAll('.student-card.selected').forEach(el => el.classList.remove('selected'));
  document.querySelectorAll(`.student-card[data-student-id="${mobileState.selectedStudentId}"]`).forEach(el => {
    if (!el.closest('.dr-students-wrap')) el.classList.add('selected');
  });
  const s = state.students.find(x => x.id === mobileState.selectedStudentId);
  if (s) {
    updateMobileHint(`已选中「${s.name}」，切换到"值日表"Tab点击单元格放入。`);
    // 如果在名单 Tab，1.2 秒后自动提示切换
    if (mobileState.activeTab === 'names') {
      setTimeout(() => {
        if (mobileState.selectedStudentId === studentId && mobileState.activeTab === 'names') {
          updateMobileHint(`已选中「${s.name}」，点击上方"值日表"Tab进行分配。`);
        }
      }, 1200);
    }
  }
  updateMobileSelectedStatus();
}

function handleMobileCellClick(r, c) {
  const coverage = buildCoverage();
  const [mr, mc] = toMaster(r, c, coverage);

  // 合并模式
  if (mobileState.mode === 'merge') {
    return handleMobileMergeCellClick(r, c);
  }

  // 取消合并模式：只能点已合并的 origin 格
  if (mobileState.mode === 'unmerge') {
    const info = coverage.get(`${mr}-${mc}`);
    if (!info || info.type !== 'origin') {
      ttToast('请点击已合并的单元格', 'warn');
      return;
    }
    doUnmergeByOrigin(mr, mc);
    return;
  }

  // 正常模式：分配/移除/移动学生
  if (!mobileState.selectedStudentId) {
    ttToast('请先在学生名单 Tab 选择一个学生', 'warn');
    return;
  }

  const key = `${mr}-${mc}`;
  const hasStudent = state.assignments[key] && state.assignments[key].includes(mobileState.selectedStudentId);

  if (hasStudent) {
    // 点击已有学生：移除
    removeStudentFromCell(mr, mc, mobileState.selectedStudentId);
    clearMobileSelection();
  } else {
    // 放入新单元格
    addStudentToCell(mr, mc, mobileState.selectedStudentId);
    // 如果来源是另一个单元格，则移动（从原单元格移除）
    if (mobileState.selectedSource && mobileState.selectedSource !== 'list') {
      const [srcR, srcC] = [mobileState.selectedSource.r, mobileState.selectedSource.c];
      const [srcMr, srcMc] = toMaster(srcR, srcC, coverage);
      if (srcMr !== mr || srcMc !== mc) {
        removeStudentFromCell(srcMr, srcMc, mobileState.selectedStudentId);
      }
    }
    clearMobileSelection();
  }
  saveToStorage();
  renderTable();
  renderStudentList();
  updateCounts();
}

function handleMobileStudentInCellClick(cardEl, studentId, r, c) {
  // 合并/取消合并模式下忽略学生卡片点击
  if (mobileState.mode !== 'normal') return;
  const coverage = buildCoverage();
  const [mr, mc] = toMaster(r, c, coverage);

  // 情况1：已选中来自其他位置的学生 → 把该学生放入/移到当前单元格
  if (mobileState.selectedStudentId && mobileState.selectedStudentId !== studentId) {
    addStudentToCell(mr, mc, mobileState.selectedStudentId);
    // 如果来源是另一个单元格，从原单元格移除（实现移动）
    if (mobileState.selectedSource && mobileState.selectedSource !== 'list') {
      const [srcR, srcC] = [mobileState.selectedSource.r, mobileState.selectedSource.c];
      const [srcMr, srcMc] = toMaster(srcR, srcC, coverage);
      // 避免同一单元格内反复删除
      if (srcMr !== mr || srcMc !== mc) {
        removeStudentFromCell(srcMr, srcMc, mobileState.selectedStudentId);
      }
    }
    clearMobileSelection();
    saveToStorage();
    renderTable();
    renderStudentList();
    updateCounts();
    return;
  }

  // 情况2：再次点击已选中的学生 → 移除
  if (mobileState.selectedStudentId === studentId) {
    removeStudentFromCell(mr, mc, studentId);
    clearMobileSelection();
    saveToStorage();
    renderTable();
    renderStudentList();
    updateCounts();
    return;
  }

  // 情况3：未选中 → 选中当前单元格内的学生
  mobileState.selectedStudentId = studentId;
  mobileState.selectedSource = { r, c };
  document.querySelectorAll('.student-card.selected').forEach(el => el.classList.remove('selected'));
  cardEl.classList.add('selected');
  const s = state.students.find(x => x.id === studentId);
  updateMobileHint(s ? `已选中单元格里的「${s.name}」，点击目标单元格移动，或再次点击移除。` : '');
  updateMobileSelectedStatus();
}

function startMobileMerge() {
  mobileState.mode = 'merge';
  mobileState.mergeStart = null;
  clearMobileSelection();
  closeMoreMenu();
  updateMobileHint('合并模式：请点击起始单元格。', 'warning');
  document.querySelectorAll('.dr-data-cell.dr-cell-selected, .dr-data-cell.dr-merge-start').forEach(el => {
    el.classList.remove('dr-cell-selected', 'dr-merge-start');
  });
}

function startMobileUnmerge() {
  mobileState.mode = 'unmerge';
  mobileState.mergeStart = null;
  clearMobileSelection();
  closeMoreMenu();
  updateMobileHint('取消合并模式：请点击已合并的单元格。', 'warning');
}

function handleMobileMergeCellClick(r, c) {
  if (!mobileState.mergeStart) {
    mobileState.mergeStart = { r, c };
    updateMobileHint('已选起始格，请点击结束格完成选区。', 'warning');
    const table = document.getElementById('dutyTable');
    const cell = table.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
    if (cell) cell.classList.add('dr-merge-start');
    return;
  }

  const r1 = Math.min(mobileState.mergeStart.r, r);
  const r2 = Math.max(mobileState.mergeStart.r, r);
  const c1 = Math.min(mobileState.mergeStart.c, c);
  const c2 = Math.max(mobileState.mergeStart.c, c);

  if (r1 === r2 && c1 === c2) {
    ttToast('请选择一个包含至少 2 个单元格的区域', 'warn');
    return;
  }

  // 使用桌面版 doMerge 相同的算法：设置选区状态后调用 doMerge
  selection.startR = r1; selection.startC = c1;
  selection.endR = r2; selection.endC = c2;
  doMerge();

  mobileState.mode = 'normal';
  mobileState.mergeStart = null;
  updateMobileHint('合并完成。点选学生可继续分配。', 'success');
  setTimeout(() => updateMobileHint('点选学生后，切换到"值日表"Tab，点击空单元格分配。'), 2500);
}

function doUnmergeByOrigin(mr, mc) {
  // 复用桌面版 doUnmerge 的核心逻辑
  state.merges = state.merges.filter(m => !(m.startR === mr && m.startC === mc));
  saveToStorage();
  renderTable();
  updateCounts();
  mobileState.mode = 'normal';
  updateMobileHint('取消合并完成。学生保留在左上角单元格。', 'success');
  setTimeout(() => updateMobileHint('点选学生后，切换到"值日表"Tab，点击空单元格分配。'), 2500);
}

function openMoreMenu() {
  mobileState.moreMenuOpen = true;
  const menu = document.getElementById('moreMenu');
  const backdrop = document.getElementById('moreMenuBackdrop');
  if (menu) menu.style.display = 'block';
  if (backdrop) backdrop.style.display = 'block';
}
function closeMoreMenu() {
  mobileState.moreMenuOpen = false;
  const menu = document.getElementById('moreMenu');
  const backdrop = document.getElementById('moreMenuBackdrop');
  if (menu) menu.style.display = 'none';
  if (backdrop) backdrop.style.display = 'none';
}

function setupMobileInteractions() {
  // Tab 切换
  document.querySelectorAll('.dr-mobile-tab').forEach(btn => {
    btn.addEventListener('click', () => setMobileTab(btn.dataset.tab));
  });

  // 底部操作栏
  const mobileImportBtn = document.getElementById('mobileImportBtn');
  if (mobileImportBtn) mobileImportBtn.addEventListener('click', () => {
    const fileInput = document.getElementById('excelFileInput');
    if (fileInput) fileInput.click();
  });

  const mobileEditNamesBtn = document.getElementById('mobileEditNamesBtn');
  if (mobileEditNamesBtn) mobileEditNamesBtn.addEventListener('click', () => {
    const editBtn = document.getElementById('editNamesBtn');
    if (editBtn) editBtn.click();
  });

  const mobileAddPostBtn = document.getElementById('mobileAddPostBtn');
  if (mobileAddPostBtn) mobileAddPostBtn.addEventListener('click', () => {
    const addPostBtn = document.getElementById('addPostBtn');
    if (addPostBtn) addPostBtn.click();
  });

  const mobileMoreBtn = document.getElementById('mobileMoreBtn');
  if (mobileMoreBtn) mobileMoreBtn.addEventListener('click', () => {
    if (mobileState.moreMenuOpen) closeMoreMenu(); else openMoreMenu();
  });

  const backdrop = document.getElementById('moreMenuBackdrop');
  if (backdrop) backdrop.addEventListener('click', closeMoreMenu);

  // 更多菜单项
  const mobileMergeBtn = document.getElementById('mobileMergeBtn');
  if (mobileMergeBtn) mobileMergeBtn.addEventListener('click', startMobileMerge);

  const mobileUnmergeBtn = document.getElementById('mobileUnmergeBtn');
  if (mobileUnmergeBtn) mobileUnmergeBtn.addEventListener('click', startMobileUnmerge);

  const mobileResetBtn = document.getElementById('mobileResetBtn');
  if (mobileResetBtn) mobileResetBtn.addEventListener('click', () => {
    closeMoreMenu();
    const resetBtn = document.getElementById('resetDataBtn');
    if (resetBtn) resetBtn.click();
  });

  const mobileExportPdfBtn = document.getElementById('mobileExportPdfBtn');
  if (mobileExportPdfBtn) mobileExportPdfBtn.addEventListener('click', () => {
    closeMoreMenu();
    const btn = document.getElementById('exportPdfBtn');
    if (btn) btn.click();
  });

  const mobileExportExcelBtn = document.getElementById('mobileExportExcelBtn');
  if (mobileExportExcelBtn) mobileExportExcelBtn.addEventListener('click', () => {
    closeMoreMenu();
    const btn = document.getElementById('exportExcelBtn');
    if (btn) btn.click();
  });

  // 响应式切换：从手机回到桌面时清理手机端状态
  window.addEventListener('resize', () => {
    if (!isMobile()) {
      mobileState.mode = 'normal';
      mobileState.mergeStart = null;
      clearMobileSelection();
      closeMoreMenu();
    }
  });
}

/* ======================================================
 * 启动
 * ====================================================== */
document.addEventListener('DOMContentLoaded', async () => {
  // ========== 1. 认证初始化：requireLogin 永远不踢人 ==========
  let authResult = null;
  try {
    authResult = (typeof requireLogin === 'function') ? (await requireLogin()) : null;
  } catch (e) { console.error('[TT] requireLogin failed:', e); authResult = null; }
  const authLevel = (authResult && authResult.authLevel) || 'guest';
  const user      = (authResult && authResult.user) || null;
  const profile   = (authResult && authResult.profile) || null;

  // ========== 2. 渲染顶栏身份 ==========
  try { if (typeof renderIdentityByLevel === 'function') renderIdentityByLevel(authLevel, user, profile); }
  catch (e) { console.error('[TT] renderIdentityByLevel error:', e); }

  // ========== 3. 反馈按钮锁态 ==========
  try { if (typeof lockFeedbackIfNotLoggedIn === 'function') lockFeedbackIfNotLoggedIn(authLevel); }
  catch (e) { console.error('[TT] lockFeedback error:', e); }

  // ========== 4. 反馈弹窗 ==========
  try { if (typeof initFeedbackModalAnyPage === 'function') initFeedbackModalAnyPage(); }
  catch (e) { console.error('[TT] initFeedbackModalAnyPage error:', e); }

  // ========== 5. 监听登录态变化 ==========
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

  // 当前页若是值日表 / admin 值日首页才有这些岗位 DOM；其他工具页（比如成绩分析器）
  // 引入本脚本时不执行下面这串渲染，避免 getElementById(null) 崩
  const isDutyPage = !!(document.getElementById('dutyTable') || document.getElementById('studentList') || document.getElementById('addPostBtn'));
  if (!isDutyPage) return;

  loadFromStorage();
  if (state.posts.length === 0) initDefaultPosts();

  bindAllEvents();
  bindShowNumberToggle();
  bindShowAllToggle();
  bindNamesModal();
  bindStudentListDrop();
  refreshShowNumberButton();
  refreshShowAllButton();
  renderStudentList();
  renderTable();
  updateCounts();

  // 初始化手机端交互
  setupMobileInteractions();

  // 初始状态下，手机端显示默认提示
  if (isMobile()) {
    updateMobileHint('点选学生后，切换到"值日表"Tab，点击空单元格分配。');
    // 手机端首次进入默认显示名单 Tab
    setMobileTab('names');
  }
});

function initDefaultPosts() {
  state.posts = DEFAULT_POSTS.map(name => ({ id: pid(), name }));
  saveToStorage();
}

/* ======================================================
 * 事件绑定（工具栏 + 弹窗 + 导入）
 * ====================================================== */
function bindAllEvents() {
  const $ = (id) => document.getElementById(id);

  const addPostBtn = $('addPostBtn');
  if (addPostBtn) addPostBtn.addEventListener('click', () => {
    state.posts.push({ id: pid(), name: '新岗位' });
    saveToStorage();
    renderTable();
  });

  const resetBtn = $('resetDataBtn');
  if (resetBtn) resetBtn.addEventListener('click', async () => {
    const ok = await ttConfirm('确定重置数据？', '所有岗位定义、值日分配表都会清空；学生名单本身会保留。继续吗？', { okText: '重置', cancelText: '取消', type: 'danger' });
    if (!ok) return;
    state.posts = [];
    state.assignments = {};
    state.merges = [];
    initDefaultPosts();
    clearSelection();
    renderTable();
    renderStudentList();
    updateCounts();
  });

  // 合并 / 取消合并
  const mergeBtn = $('mergeBtn'); if (mergeBtn) mergeBtn.addEventListener('click', doMerge);
  const unmergeBtn = $('unmergeBtn'); if (unmergeBtn) unmergeBtn.addEventListener('click', doUnmerge);
  const clearSelBtn = $('clearSelectionBtn'); if (clearSelBtn) clearSelBtn.addEventListener('click', clearSelection);

  // 导入 Excel
  bindImportExcel();

  // 导出按钮
  const exportPdfBtn = $('exportPdfBtn'); if (exportPdfBtn) exportPdfBtn.addEventListener('click', exportPdf);
  const exportExcelBtn = $('exportExcelBtn'); if (exportExcelBtn) exportExcelBtn.addEventListener('click', exportExcel);

  // 点击空白处取消选区（点击在 tableWrap 外的区域）
  document.addEventListener('mousedown', (e) => {
    const tbl = document.getElementById('dutyTable');
    const hint = document.getElementById('selectionHint');
    const toolbar = document.querySelector('.dr-toolbar');
    if (!tbl) return;
    // 如果点的不是 table / hint / 合并按钮相关，则清选区
    const withinTbl = tbl.contains(e.target);
    const withinHint = hint && hint.contains(e.target);
    const withinToolbar = toolbar && toolbar.contains(e.target);
    // 左键
    if (!withinTbl && !withinHint && !withinToolbar && e.button === 0) {
      // 只在没按下开始拖选时清
      if (!selection.active) clearSelection();
    }
  });
}

/* ================ 显示号数 开关（与座位表一致） ================ */
function bindShowNumberToggle() {
  const btn = document.getElementById('toggleShowNumberBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    state.showNumber = !state.showNumber;
    refreshShowNumberButton();
    saveToStorage();
    renderStudentList();
    renderTable();
  });
}
function refreshShowNumberButton() {
  const btn = document.getElementById('toggleShowNumberBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', state.showNumber ? 'true' : 'false');
  btn.classList.toggle('active', !!state.showNumber);
}
/** 名单面板"显示已分配学生"开关 */
function bindShowAllToggle() {
  const btn = document.getElementById('toggleShowAllBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    state.showAllStudents = !state.showAllStudents;
    refreshShowAllButton();
    saveToStorage();
    renderStudentList();
  });
}
function refreshShowAllButton() {
  const btn = document.getElementById('toggleShowAllBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', state.showAllStudents ? 'true' : 'false');
  btn.classList.toggle('active', !!state.showAllStudents);
}

/* ================ 名单弹窗：双模式（list / text），与座位表一致 ================ */
function bindNamesModal() {
  const $ = (id) => document.getElementById(id);
  const modal = $('namesModal');
  const textarea = $('namesTextarea');
  const listMode = $('namesListMode');
  const textMode = $('namesTextMode');
  const switchBtn = $('switchNamesModeBtn');
  const container = $('namesListContainer');
  const addBtn = $('addNameRowBtn');
  const countHint = $('namesCountHint');
  const clearBtn = $('clearAllNamesBtn');
  const editBtn = $('editNamesBtn');
  const saveBtn = $('saveNamesBtn');

  // 缺任一核心容器（例如当前页不是值日/座位，而是成绩分析页）→ 直接 return 不崩
  if (!modal || !textarea || !listMode || !textMode || !switchBtn || !container || !addBtn || !countHint || !clearBtn || !editBtn || !saveBtn) {
    return;
  }

  let currentMode = 'list'; // 'list' | 'text'
  // 切换到文本模式时，缓存当前列表模式的 姓名→id 对应关系，
  // 切回列表模式时按"姓名+出现次序"匹配回填，避免重名学生 id 错乱
  let lastListStudents = [];

  /**
   * 按"姓名 + 出现次序"匹配旧名单中未占用的同名 id。
   * 用于纯文本模式无法携带 id 的场景：同一名字的第 k 次出现，
   * 对应旧名单中第 k 个未占用的同名 id；匹配不到则生成新 id。
   * 这样重名学生也能一一对应，不会丢值日分配。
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
  editBtn.addEventListener('click', () => {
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
    const ok = await ttConfirm('确定清空整个名单？', '学生名单清空后，所有已分配的值日任务也会一起被清空。继续吗？', { okText: '全部清空', cancelText: '再想想', type: 'danger' });
    if (!ok) return;
    state.students = [];
    state.assignments = {};
    lastListStudents = [];
    saveToStorage();
    renderStudentList();
    renderTable();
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

  saveBtn.addEventListener('click', () => {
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
    // 删除不存在学生的分配
    const newIds = new Set(newStudents.map(s => s.id));
    for (const key of Object.keys(state.assignments)) {
      state.assignments[key] = state.assignments[key].filter(id => newIds.has(id));
      if (state.assignments[key].length === 0) delete state.assignments[key];
    }
    state.students = newStudents;
    saveToStorage();
    renderStudentList();
    renderTable();
    updateCounts();
    modal.classList.remove('show');
  });
}

function bindImportExcel() {
  const fileInput = document.getElementById('excelFileInput');
  if (!fileInput) return;
  document.getElementById('importExcelBtn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const names = parseNamesFromWorkbook(wb);
      if (names.length === 0) { ttToast('没找到姓名，请确认 Excel 中含有学生姓名，或把姓名列的表头改成「姓名」/「学生姓名」', 'warn'); return; }
      const idMap = new Map(state.students.map(s => [s.name, s.id]));
      state.students = names.map(n => ({ id: idMap.get(n) || uid(), name: n }));
      const idSet = new Set(state.students.map(s => s.id));
      for (const k of Object.keys(state.assignments)) {
        state.assignments[k] = state.assignments[k].filter(id => idSet.has(id));
        if (!state.assignments[k].length) delete state.assignments[k];
      }
      saveToStorage();
      renderStudentList();
      renderTable();
      updateCounts();
      ttToast(`✅ 成功导入 ${names.length} 名学生`, 'success');
    } catch (err) {
      console.error(err);
      ttToast('导入失败：' + (err.message || err), 'error');
    } finally { fileInput.value = ''; }
  });
}

/* ======================================================
 * 学生名单渲染：值日表里同一学生可以出现多次在不同值日里，
 * 因此名单区显示全部学生（不区分"已安排"）。
 * ====================================================== */
function renderStudentList() {
  const container = document.getElementById('studentList');
  container.innerHTML = '';
  if (state.students.length === 0) {
    container.innerHTML = '<div class="sp-empty-hint">点击"编辑名单"添加学生</div>';
    return;
  }
  // 收集已分配到任何值日单元格的学生 id
  const assignedIds = new Set();
  for (const ids of Object.values(state.assignments)) {
    for (const id of ids) assignedIds.add(id);
  }
  const showAll = !!state.showAllStudents;
  // 默认只显示未分配学生；开启"已分配"则全部显示
  const available = showAll ? state.students : state.students.filter(s => !assignedIds.has(s.id));

  if (available.length === 0) {
    container.innerHTML = showAll
      ? '<div class="sp-empty-hint">✅ 所有学生都已分配值日</div>'
      : '<div class="sp-empty-hint">✅ 所有学生都已分配值日（开启"📋 已分配"可查看）</div>';
    return;
  }
  const frag = document.createDocumentFragment();
  for (const s of available) {
    const card = makeStudentCard(s);
    if (assignedIds.has(s.id)) {
      // 已分配学生：视觉区分（灰色底），但仍可拖拽（值日表允许一个学生多岗位）
      card.classList.add('assigned');
    }
    if (mobileState.selectedStudentId === s.id) {
      card.classList.add('selected');
    }
    frag.appendChild(card);
  }
  container.appendChild(frag);
}

/** 创建学生 DOM 卡片：与座位表样式一致（号数徽标 + 姓名 span + 居中） */
function makeStudentCard(student, extraAttrs = {}) {
  const el = document.createElement('div');
  el.className = 'student-card';
  el.draggable = true;
  el.dataset.studentId = student.id;
  for (const [k, v] of Object.entries(extraAttrs || {})) {
    if (v != null && v !== '') el.dataset[k] = v;
  }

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

  // 手机端：点击学生卡片选中/取消
  el.addEventListener('click', (e) => {
    if (!isMobile()) return;
    if (el.closest('.dr-students-wrap')) return; // 单元格内的学生单独处理
    e.stopPropagation();
    selectStudent(student.id);
  });

  el.addEventListener('dragstart', e => {
    el.classList.add('dragging');
    const payload = Object.assign({ studentId: student.id }, extraAttrs || {});
    e.dataTransfer.effectAllowed = payload.fromR != null ? 'move' : 'copyMove';
    e.dataTransfer.setData('application/json', JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', student.id);
  });
  el.addEventListener('dragend', () => el.classList.remove('dragging'));
  return el;
}

/** 统计计数（升级：header 徽章 + footer 两栏）
 * 值日表中一个学生可被分配多次。"已上岗" = 至少出现在一个岗位日的学生数。
 */
function updateCounts() {
  const total = state.students.length;
  const assignedIds = new Set();
  for (const ids of Object.values(state.assignments)) {
    if (!ids) continue;
    for (const id of ids) assignedIds.add(id);
  }
  const assignedN = assignedIds.size;
  const unassignedN = Math.max(0, total - assignedN);
  const badge = document.getElementById('namesTotalBadge');
  if (badge) badge.textContent = `共 ${total} 人`;
  const uEl = document.getElementById('unassignedCount');
  if (uEl) uEl.textContent = `待分配：${unassignedN} 人`;
  const aEl = document.getElementById('assignedCount');
  if (aEl) aEl.textContent = `已上岗：${assignedN} 人`;
}

/* ======================================================
 * 合并：构建 coverage map（2D 逻辑坐标 -> 渲染信息）
 * 返回 Map，key = `r-c`，值：
 *   { type: 'origin', rowspan:N, colspan:M }  或
 *   { type: 'hidden', originR:r, originC:c }
 * 不存在（独立单元格）返回 null 视为 origin 1x1
 * ====================================================== */
function buildCoverage() {
  const map = new Map();
  for (const m of state.merges) {
    for (let r = m.startR; r < m.startR + m.rowspan; r++) {
      for (let c = m.startC; c < m.startC + m.colspan; c++) {
        const key = `${r}-${c}`;
        if (r === m.startR && c === m.startC) {
          map.set(key, { type: 'origin', rowspan: m.rowspan, colspan: m.colspan });
        } else {
          map.set(key, { type: 'hidden', originR: m.startR, originC: m.startC });
        }
      }
    }
  }
  return map;
}
/** 给定逻辑 r,c → 找实际存储 assignments 的 master(r,c) */
function toMaster(r, c, coverage) {
  const info = coverage.get(`${r}-${c}`);
  if (!info) return [r, c];
  if (info.type === 'origin') return [r, c];
  return [info.originR, info.originC];
}

/* ======================================================
 * 表格渲染
 * ====================================================== */
function renderTable() {
  const table = document.getElementById('dutyTable');
  const coverage = buildCoverage();
  const idToStudent = new Map(state.students.map(s => [s.id, s]));

  // ---------- thead ----------
  let html = '<thead><tr>';
  html += '<th class="dr-corner">值日岗位</th>';
  for (const d of DAYS) html += `<th class="dr-day">${d}</th>`;
  html += '</tr></thead>';

  // ---------- tbody（tbody 内部学生卡片通过 DOM 追加，保证号数徽标渲染） ----------
  html += '<tbody>';
  const pendingCells = []; // [{ wrapEl, sids, masterR, masterC }]
  state.posts.forEach((post, r) => {
    html += '<tr>';
    // 岗位行头（可编辑，可增删）
    html += `<td class="dr-post-cell" data-post-idx="${r}">
      <span class="dr-post-name">
        <span class="dr-post-text" contenteditable="true" data-post-edit="${post.id}" title="点击编辑岗位名称">${escapeHtml(post.name)}</span>
        <span class="dr-post-actions">
          <button title="上移" data-post-up="${post.id}">⬆</button>
          <button title="下移" data-post-down="${post.id}">⬇</button>
          <button title="删除" data-post-del="${post.id}">🗑️</button>
        </span>
      </span>
    </td>`;
    // 5 列数据
    for (let c = 0; c < 5; c++) {
      const info = coverage.get(`${r}-${c}`);
      if (info && info.type === 'hidden') continue; // 被合并覆盖的跳过
      const isOrigin = info && info.type === 'origin';
      const rs = isOrigin ? info.rowspan : 1;
      const cs = isOrigin ? info.colspan : 1;
      const masterR = r, masterC = c;
      const key = `${masterR}-${masterC}`;
      const sids = state.assignments[key] || [];
      const selected = isSelected(r, c);
      const cls = ['dr-data-cell'];
      if (selected) cls.push('dr-selected');
      const rsAttr = rs > 1 ? ` rowspan="${rs}"` : '';
      const csAttr = cs > 1 ? ` colspan="${cs}"` : '';
      html += `<td class="${cls.join(' ')}" data-r="${r}" data-c="${c}"${rsAttr}${csAttr}>`;
      html += `<div class="dr-students-wrap" data-wrap-r="${r}" data-wrap-c="${c}"></div></td>`;
      pendingCells.push({ r, c, masterR, masterC, sids });
    }
    html += '</tr>';
  });
  // ---------- 备注行 ----------
  html += `<tr class="dr-notes-row"><td colspan="6" class="dr-notes-cell">
    <div class="dr-notes-inner" contenteditable="true" data-notes-input>${escapeHtml(state.notes || '')}</div>
  </td></tr>`;
  html += '</tbody>';
  table.innerHTML = html;

  // ------ 追加值日单元格内学生卡片（DOM 节点方式，号数徽标渲染准确） ------
  for (const pc of pendingCells) {
    const wrap = table.querySelector(`.dr-students-wrap[data-wrap-r="${pc.r}"][data-wrap-c="${pc.c}"]`);
    if (!wrap) continue;
    for (const sid of pc.sids) {
      const stu = idToStudent.get(sid);
      if (!stu) continue;
      const card = makeStudentCard(stu, { fromR: pc.masterR, fromC: pc.masterC });
      // 手机端：点击单元格内的学生卡片
      card.addEventListener('click', (e) => {
        if (!isMobile()) return;
        e.stopPropagation();
        handleMobileStudentInCellClick(card, sid, pc.r, pc.c);
      });
      wrap.appendChild(card);
    }
  }

  // ------ 事件绑定（岗位操作） ------
  table.querySelectorAll('[data-post-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-post-del');
      const idx = state.posts.findIndex(p => p.id === id);
      if (idx < 0) return;
      const ok = await ttConfirm('删除岗位？', `确定删除岗位「${state.posts[idx].name}」吗？该行的值日安排也会一起被清空。`, { okText: '确定删除', cancelText: '保留', type: 'warn' });
      if (!ok) return;
      deletePostRow(idx);
    });
  });
  table.querySelectorAll('[data-post-up]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-post-up');
      const idx = state.posts.findIndex(p => p.id === id);
      if (idx <= 0) return;
      swapPostRows(idx, idx - 1);
    });
  });
  table.querySelectorAll('[data-post-down]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-post-down');
      const idx = state.posts.findIndex(p => p.id === id);
      if (idx < 0 || idx >= state.posts.length - 1) return;
      swapPostRows(idx, idx + 1);
    });
  });
  table.querySelectorAll('[data-post-edit]').forEach(el => {
    const id = el.getAttribute('data-post-edit');
    el.addEventListener('blur', () => {
      const p = state.posts.find(x => x.id === id);
      if (!p) return;
      const newName = el.textContent.trim() || '未命名';
      if (newName !== p.name) { p.name = newName; saveToStorage(); }
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    });
  });

  // ------ 备注区编辑：Enter 换行，失焦保存 ------
  const notesEl = table.querySelector('[data-notes-input]');
  if (notesEl) {
    notesEl.addEventListener('blur', () => {
      const v = notesEl.innerText.trim();
      if (v !== state.notes) { state.notes = v; saveToStorage(); }
    });
    notesEl.addEventListener('keydown', (e) => {
      // Enter 直接换行，Ctrl/Cmd+Enter 也换行
      // 失焦时自动保存，不需要快捷键
      if (e.key === 'Enter') {
        // contenteditable 原生就支持 Enter 换行，不需要额外处理
        // 但阻止默认行为避免某些浏览器把 div 转成 p
        document.execCommand('insertLineBreak');
        e.preventDefault();
      }
    });
  }

  // ------ 表格单元格拖放目标 & 选区 ------
  attachCellDragHandlers(table);
  attachAreaSelectionHandlers(table);

  // ------ 手机端单元格点击 ------
  attachMobileCellClickHandlers(table);

  // （值日表内部卡片的 dragstart 已由 makeStudentCard 统一注入，不再单独绑定）
}

/** 名单区作为"删除放置目标"：把一个学生从值日表拖回名单区 = 从那个单元格里移除该学生。
 *  studentList 是稳定 DOM，只在初始化时绑一次；放在 renderTable 内会随每次渲染重复绑定，导致 drop 触发 N 次。 */
function bindStudentListDrop() {
  const listEl = document.getElementById('studentList');
  if (!listEl) return;
  listEl.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; });
  listEl.addEventListener('drop', e => {
    e.preventDefault();
    const p = parsePayload(e);
    if (!p || p.fromR == null || p.fromC == null) return; // 只处理从值日表内部拖出来的
    const [mr, mc] = toMaster(p.fromR, p.fromC, buildCoverage());
    const key = `${mr}-${mc}`;
    if (state.assignments[key]) {
      state.assignments[key] = state.assignments[key].filter(id => id !== p.studentId);
      if (state.assignments[key].length === 0) delete state.assignments[key];
      saveToStorage();
      renderTable();
      renderStudentList(); // 拖回名单 → 重新出现在名单面板
      updateCounts();
    }
  });
}

/* ---------- 单元格作为 drop target ---------- */
function attachCellDragHandlers(table) {
  const coverage = buildCoverage();
  table.querySelectorAll('td.dr-data-cell').forEach(td => {
    td.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      td.classList.add('drag-over');
    });
    td.addEventListener('dragleave', () => td.classList.remove('drag-over'));
    td.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      td.classList.remove('drag-over');
      const p = parsePayload(e);
      if (!p) return;
      const r = parseInt(td.dataset.r, 10);
      const c = parseInt(td.dataset.c, 10);
      const [mr, mc] = toMaster(r, c, coverage);
      // 1. 来源是学生面板（未携带 fromR）→ 增加分配（值日表允许一个学生多岗位）
      if (p.fromR == null || p.fromC == null) {
        addStudentToCell(mr, mc, p.studentId);
        saveToStorage();
        renderTable();
        renderStudentList();
        updateCounts();
        return;
      }
      // 2. 来源是表格内另一个单元格（移动位置）
      const [sMr, sMc] = toMaster(p.fromR, p.fromC, coverage);
      if (sMr === mr && sMc === mc) return; // 拖到自己，忽略
      // 目标格子已有该学生 → 禁止重复
      const key = `${mr}-${mc}`;
      if (state.assignments[key] && state.assignments[key].includes(p.studentId)) return;
      removeStudentFromCell(sMr, sMc, p.studentId);
      addStudentToCell(mr, mc, p.studentId);
      saveToStorage();
      renderTable();
      updateCounts(); // 名单不变（始终未分配）
    });
  });
}

function addStudentToCell(mr, mc, sid) {
  const key = `${mr}-${mc}`;
  if (!state.assignments[key]) state.assignments[key] = [];
  if (!state.assignments[key].includes(sid)) state.assignments[key].push(sid);
}
function removeStudentFromCell(mr, mc, sid) {
  const key = `${mr}-${mc}`;
  if (!state.assignments[key]) return;
  state.assignments[key] = state.assignments[key].filter(id => id !== sid);
  if (state.assignments[key].length === 0) delete state.assignments[key];
}
/** 学生 sid 是否已分配到除目标格子 (mr,mc) 之外的任何值日岗位 */
function isStudentAssigned(sid, mr, mc) {
  const targetKey = `${mr}-${mc}`;
  for (const [key, ids] of Object.entries(state.assignments)) {
    if (key === targetKey) continue; // 同一格子不算"重复分配"
    if (ids.includes(sid)) return true;
  }
  return false;
}

/* ---------- 区域选择（鼠标拖拽，仅桌面端） ---------- */
function attachAreaSelectionHandlers(table) {
  if (isMobile()) return; // 手机端用点击分配/合并模式，不使用鼠标框选
  table.querySelectorAll('td.dr-data-cell').forEach(td => {
    td.addEventListener('mousedown', e => {
      if (e.button !== 0) return; // 仅左键
      // 不要在点击学生卡片内部时触发选区（学生卡片要给拖拽用）
      if (e.target.closest('.student-card')) return;
      e.preventDefault();
      const r = parseInt(td.dataset.r, 10);
      const c = parseInt(td.dataset.c, 10);
      selection.active = true;
      selection.startR = r; selection.startC = c;
      selection.endR = r;   selection.endC = c;
      applySelectionHighlight(table);
      updateSelectionHint();

      const mm = (ev) => {
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const cell = el?.closest?.('td.dr-data-cell');
        if (!cell || !table.contains(cell)) return;
        const r2 = parseInt(cell.dataset.r, 10);
        const c2 = parseInt(cell.dataset.c, 10);
        if (r2 !== selection.endR || c2 !== selection.endC) {
          selection.endR = r2; selection.endC = c2;
          applySelectionHighlight(table);
          updateSelectionHint();
        }
      };
      const mu = () => {
        selection.active = false;
        document.removeEventListener('mousemove', mm);
        document.removeEventListener('mouseup', mu);
      };
      document.addEventListener('mousemove', mm);
      document.addEventListener('mouseup', mu);
    });
  });
}
function getSelectionRange() {
  let r1 = Math.min(selection.startR, selection.endR);
  let r2 = Math.max(selection.startR, selection.endR);
  let c1 = Math.min(selection.startC, selection.endC);
  let c2 = Math.max(selection.startC, selection.endC);
  if (r1 < 0 || c1 < 0) return null;
  return { r1, r2, c1, c2 };
}
function isSelected(r, c) {
  const range = getSelectionRange();
  if (!range) return false;
  return r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2;
}
function applySelectionHighlight(table) {
  table.querySelectorAll('td.dr-data-cell').forEach(td => {
    const r = parseInt(td.dataset.r, 10);
    const c = parseInt(td.dataset.c, 10);
    td.classList.toggle('dr-selected', isSelected(r, c));
  });
}
function updateSelectionHint() {
  const range = getSelectionRange();
  const hint = document.getElementById('selectionHint');
  if (!range) { hint.style.display = 'none'; return; }
  hint.style.display = 'block';
  document.getElementById('selectionRange').textContent =
    `岗位${range.r1 + 1}~${range.r2 + 1} × ${DAYS[range.c1]}~${DAYS[range.c2]}`;
}
function clearSelection() {
  selection.startR = selection.startC = selection.endR = selection.endC = -1;
  const table = document.getElementById('dutyTable');
  table?.querySelectorAll('.dr-selected').forEach(el => el.classList.remove('dr-selected'));
  const hint = document.getElementById('selectionHint');
  if (hint) hint.style.display = 'none';
}

/* ---------- 手机端单元格点击 ---------- */
function attachMobileCellClickHandlers(table) {
  table.querySelectorAll('td.dr-data-cell').forEach(td => {
    td.addEventListener('click', (e) => {
      if (!isMobile()) return;
      // 如果点击的是单元格内的学生卡片，由卡片自己的 click 处理
      if (e.target.closest('.student-card')) return;
      const r = parseInt(td.dataset.r, 10);
      const c = parseInt(td.dataset.c, 10);
      handleMobileCellClick(r, c);
    });
  });
}

/* ======================================================
 * 合并 / 取消合并
 * ====================================================== */
function doMerge() {
  const range = getSelectionRange();
  if (!range) { ttToast('请先在表格上拖动选中要合并的区域', 'warn'); return; }
  const { r1, r2, c1, c2 } = range;
  const area = (r2 - r1 + 1) * (c2 - c1 + 1);
  if (area < 2) { ttToast('至少选择 2 个单元格才能合并', 'warn'); return; }

  // 先把涉及该范围的所有旧 merges 删除（并把所有覆盖区域的 assignments 合并到 origin）
  const coverageBefore = buildCoverage();
  // 1. 把矩形范围内各逻辑单元格的学生汇总到 (r1,c1)
  const collected = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const [mr, mc] = toMaster(r, c, coverageBefore);
      const key = `${mr}-${mc}`;
      if (state.assignments[key]) {
        for (const sid of state.assignments[key]) {
          if (!collected.includes(sid)) collected.push(sid);
        }
        // 非目标 master 的数据先删掉（后面统一放到 r1,c1）
        if (!(mr === r1 && mc === c1)) delete state.assignments[key];
      }
    }
  }
  // 2. 移除所有与这个矩形相交的 merges（或者那些 merge 的覆盖范围和矩形重叠）
  state.merges = state.merges.filter(m => {
    const m_r2 = m.startR + m.rowspan - 1;
    const m_c2 = m.startC + m.colspan - 1;
    const overlap = !(m_r2 < r1 || m.startR > r2 || m_c2 < c1 || m.startC > c2);
    return !overlap;
  });
  // 3. 新增目标 merge
  state.merges.push({ startR: r1, startC: c1, rowspan: r2 - r1 + 1, colspan: c2 - c1 + 1 });
  // 4. 写回合并后的数据到 r1,c1
  if (collected.length) state.assignments[`${r1}-${c1}`] = collected;
  else delete state.assignments[`${r1}-${c1}`];

  saveToStorage();
  clearSelection();
  renderTable();
  updateCounts();
}

function doUnmerge() {
  const range = getSelectionRange();
  if (!range) { ttToast('请先选中一个已合并的单元格或其所在区域', 'warn'); return; }
  const { r1, c1 } = range;
  // 找到包含 (r1,c1) 的 merge
  const cov = buildCoverage();
  const [mr, mc] = toMaster(r1, c1, cov);
  const info = cov.get(`${mr}-${mc}`);
  if (!info || info.type !== 'origin') { ttToast('这个单元格不是已合并的单元格，无需取消合并', 'warn'); return; }

  // 把 merge 从数组移除
  state.merges = state.merges.filter(m => !(m.startR === mr && m.startC === mc));
  // 数据保持在 (mr,mc)（左上角），其他格子空着——简单合理
  saveToStorage();
  clearSelection();
  renderTable();
  updateCounts();
}

/* ======================================================
 * 岗位操作
 * ====================================================== */
function deletePostRow(idx) {
  // 清理 assignments / merges 中引用该 idx 行的内容，并对 idx 后面的行号做 -1
  // 1) assignments：转 map 处理
  const newAssignments = {};
  for (const [key, val] of Object.entries(state.assignments)) {
    const [r, c] = key.split('-').map(Number);
    if (r === idx) continue; // 删掉该行的数据
    const nr = r > idx ? r - 1 : r;
    newAssignments[`${nr}-${c}`] = val;
  }
  state.assignments = newAssignments;
  // 2) merges：去掉包含 idx 行的 merge，其余跨 idx 的调整行号
  state.merges = state.merges
    .filter(m => {
      const m_r2 = m.startR + m.rowspan - 1;
      // 整个 merge 被删除行穿过去了 → 取消它
      if (m.startR <= idx && idx <= m_r2) return false;
      return true;
    })
    .map(m => ({
      ...m,
      startR: m.startR > idx ? m.startR - 1 : m.startR
    }));
  state.posts.splice(idx, 1);
  if (state.posts.length === 0) state.posts.push({ id: pid(), name: '新岗位' });
  saveToStorage();
  renderTable();
  updateCounts();
}
function swapPostRows(i, j) {
  // 交换 posts
  const tmp = state.posts[i]; state.posts[i] = state.posts[j]; state.posts[j] = tmp;
  // 调整 assignments: 行 i 与行 j 的内容对调
  const a = {};
  for (const [k, v] of Object.entries(state.assignments)) {
    let [r, c] = k.split('-').map(Number);
    if (r === i) r = j;
    else if (r === j) r = i;
    a[`${r}-${c}`] = v;
  }
  state.assignments = a;
  // merges: 行 i 与行 j 的 merges 对调（只做简单平移：startR 在 i/j 行的互换，rowspan 跨两行的保持不变（如果没越过 i/j））
  state.merges = state.merges.map(m => {
    const r2 = m.startR + m.rowspan - 1;
    // 如果该 merge 同时包含 i 和 j，或是二者之一但跨区很大，保持原样不动（避免越界搞乱）
    if ((m.startR <= i && i <= r2) && (m.startR <= j && j <= r2)) return m;
    let startR = m.startR;
    if (startR === i) startR = j;
    else if (startR === j) startR = i;
    // 平移后如果越界（r2 超过原区域），不合法就跳过互换
    const newR2 = startR + m.rowspan - 1;
    if (newR2 >= state.posts.length) return m; // 不合法，放弃
    return { ...m, startR };
  });
  saveToStorage();
  clearSelection();
  renderTable();
  updateCounts();
}

/* ======================================================
 * 通用工具
 * ====================================================== */
function parsePayload(e) {
  try {
    const json = e.dataTransfer.getData('application/json');
    if (json) return JSON.parse(json);
    const sid = e.dataTransfer.getData('text/plain');
    return sid ? { studentId: sid } : null;
  } catch { return null; }
}
function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

/* ======================================================
 * 持久化
 * ====================================================== */
function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      students: state.students,
      posts: state.posts,
      assignments: state.assignments,
      merges: state.merges,
      showNumber: !!state.showNumber,
      showAllStudents: !!state.showAllStudents,
      notes: state.notes || '',
    }));
  } catch (err) { console.warn(err); }
}
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (Array.isArray(d.students)) state.students = d.students;
    if (Array.isArray(d.posts)) state.posts = d.posts;
    if (d.assignments && typeof d.assignments === 'object') state.assignments = d.assignments;
    if (Array.isArray(d.merges)) state.merges = d.merges;
    if (typeof d.showNumber === 'boolean') state.showNumber = d.showNumber;
    if (typeof d.showAllStudents === 'boolean') state.showAllStudents = d.showAllStudents;
    if (typeof d.notes === 'string') state.notes = d.notes;
  } catch (err) { console.warn(err); }
}

/* ======================================================
 * 导出 PDF
 * ====================================================== */
async function exportPdf() {
  const wrap = document.getElementById('tableWrap');
  const btn = document.getElementById('exportPdfBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="loading"></span> 生成中...';
  try {
    // 先把内容克隆到 body 顶层，防止滚动容器影响 html2canvas（参考你之前修复的 bug）
    const clone = wrap.cloneNode(true);
    // 标记为 PDF 导出模式，CSS 会隐藏提示文字、简化学生卡片样式
    clone.classList.add('pdf-exporting');
    // 固定宽度：不小于 min-width
    const origRect = wrap.getBoundingClientRect();
    clone.style.width = origRect.width + 'px';
    clone.style.position = 'absolute';
    clone.style.left = '-10000px';
    clone.style.top = '0';
    clone.style.background = '#fff';
    document.body.appendChild(clone);

    const canvas = await html2canvas(clone, {
      backgroundColor: '#ffffff', scale: 2, useCORS: true,
    });
    document.body.removeChild(clone);

    const imgData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const dw = canvas.width * ratio;
    const dh = canvas.height * ratio;
    pdf.addImage(imgData, 'PNG', (pageW - dw) / 2, (pageH - dh) / 2, dw, dh);
    pdf.save('值日表.pdf');
  } catch (err) {
    console.error(err);
    ttToast('导出 PDF 失败：' + (err.message || err), 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '📄 导出 PDF';
  }
}

/* ======================================================
 * 导出 Excel（HTML Table → .xls，带样式，与座位表方案一致）
 * ====================================================== */
function exportExcel() {
  const idToStudent = new Map(state.students.map(s => [s.id, s]));
  const coverage = buildCoverage();

  const fontFull = "'微软雅黑','Microsoft YaHei', SimHei, sans-serif";
  // 配色（与座位表 Excel 导出风格统一）
  const C_HEADER_BG  = '#6FAB45';   // 深草绿（表头）
  const C_HEADER_FG  = '#ffffff';   // 白字
  const C_POST_BG    = '#E7F1D8';   // 淡黄绿（岗位列底色）
  const C_ALT_BG     = '#F3F8EA';   // 奇偶交替浅绿
  const C_BORDER     = '#2f2f2f';
  const C_NOTES_BG   = '#F0F4F0';   // 备注行浅绿

  const borderThin = `border-top:1pt solid ${C_BORDER};border-bottom:1pt solid ${C_BORDER};border-left:1pt solid ${C_BORDER};border-right:1pt solid ${C_BORDER};`;
  const borderLeftThick = `border-left:2.5pt solid ${C_BORDER};`;

  const formatStudent = (sid) => {
    const stu = idToStudent.get(sid);
    if (!stu) return '';
    const name = escapeHtml(stu.name);
    if (state.showNumber) {
      const n = getStudentNumber(sid);
      if (n != null) {
        return `<span style="font-family:${fontFull};font-size:16pt;color:#3e6b2e;font-weight:700;">${n}.</span>
                <span style="font-family:${fontFull};font-size:18pt;color:#111;font-weight:600;">&nbsp;${name}</span>`;
      }
    }
    return `<span style="font-family:${fontFull};font-size:18pt;color:#111;font-weight:600;">${name}</span>`;
  };

  const formatCell = (sids) => {
    if (!sids || sids.length === 0) return '&nbsp;';
    return sids.map(formatStudent).join('<br>');
  };

  const trs = [];

  // 1) 表头行
  const headerTDs = [];
  headerTDs.push(`<td style="width:120pt;mso-width-source:userset;height:36pt;mso-height-source:userset;
                 text-align:center;vertical-align:middle;
                 font-family:${fontFull};font-size:16pt;font-weight:700;
                 color:${C_HEADER_FG};background:${C_HEADER_BG};
                 ${borderThin}border-left:2.5pt solid ${C_BORDER};">值日岗位</td>`);
  for (const d of DAYS) {
    headerTDs.push(`<td style="width:110pt;mso-width-source:userset;height:36pt;mso-height-source:userset;
                   text-align:center;vertical-align:middle;
                   font-family:${fontFull};font-size:16pt;font-weight:700;
                   color:${C_HEADER_FG};background:${C_HEADER_BG};
                   ${borderThin}">${d}</td>`);
  }
  trs.push(`<tr>${headerTDs.join('')}</tr>`);

  // 2) 数据行（带合并区域）
  const R = state.posts.length;
  for (let r = 0; r < R; r++) {
    const isAlt = (r % 2 === 1);
    const rowBg = isAlt ? C_ALT_BG : '#ffffff';
    const tds = [];
    // 岗位列
    tds.push(`<td style="width:120pt;mso-width-source:userset;height:48pt;mso-height-source:userset;
               text-align:center;vertical-align:middle;
               font-family:${fontFull};font-size:15pt;font-weight:600;
               color:#2a4020;background:${C_POST_BG};
               ${borderThin}border-left:2.5pt solid ${C_BORDER};">${escapeHtml(state.posts[r].name)}</td>`);
    // 5 天数据列
    for (let c = 0; c < 5; c++) {
      const info = coverage.get(`${r}-${c}`);
      if (info && info.type === 'hidden') continue; // 被合并覆盖的跳过
      const rs = info && info.type === 'origin' ? info.rowspan : 1;
      const cs = info && info.type === 'origin' ? info.colspan : 1;
      const key = `${r}-${c}`;
      const sids = state.assignments[key] || [];
      const rsAttr = rs > 1 ? ` rowspan="${rs}"` : '';
      const csAttr = cs > 1 ? ` colspan="${cs}"` : '';
      const widthPt = 110 * cs; // 合并列宽度累加
      tds.push(`<td${rsAttr}${csAttr} style="width:${widthPt}pt;mso-width-source:userset;height:48pt;mso-height-source:userset;
                 text-align:center;vertical-align:middle;
                 background:${rowBg};
                 ${borderThin}">${formatCell(sids)}</td>`);
    }
    trs.push(`<tr>${tds.join('')}</tr>`);
  }

  // 3) 备注行（跨6列合并）
  if (state.notes) {
    // 保留换行：把 \n 转成 <br>
    const notesHTML = escapeHtml(state.notes).replace(/\n/g, '<br>');
    trs.push(`<tr><td colspan="6" style="height:60pt;mso-height-source:userset;
               text-align:left;vertical-align:middle;
               font-family:${fontFull};font-size:13pt;
               background:${C_NOTES_BG};
               ${borderThin}border-left:2.5pt solid ${C_BORDER};">
               ${notesHTML}</td></tr>`);
  }

  // 列宽定义
  const colgroup = [
    '<col style="width:120pt;mso-width-source:userset;">',
    ...DAYS.map(() => '<col style="width:110pt;mso-width-source:userset;">'),
  ].join('');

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
      <x:Name>值日表</x:Name>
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
  ${trs.join('')}
</table>
</body>
</html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '值日表.xls';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ======================================================
 * 模板通用函数
 * ====================================================== */
/* 侧边栏切换 + Feedback 弹窗：均已由 js/app.js 统一接管
   - initSidebarToggle()        ：切换逻辑（默认展开、不记忆状态；锁定页强制展开）
   - initFeedbackModalAnyPage() ：未登录锁定拦截、统一 submitFeedback、关闭后清空输入框 */
