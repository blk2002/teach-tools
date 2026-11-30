/* ========================================
   随机点名器 - 逻辑脚本
   名单来源：仅使用本工具自留名单，初始为空。
            可通过「从座位表同步」把座位表名单复制到本工具。
   三种模式：单抽 / 多抽 / 分组，纯随机 + 历史可删。
   动画：单抽轻量滚动 0.5~1.5s 后停下；多抽一次性出 N 个并排卡片；
        分组直接展示。
   ======================================== */

const STORAGE_KEY    = 'teachtools_random_picker_v1';
const SEAT_STORAGE   = 'teachtools_seat_planner_v1';   // 座位表清单来源

/** 本工具持久化数据结构：
 *  { students:[{id,name}], history:[{...}], settings:{mode, animMs, sound, showNumber, multiCount, groupCount} }
 */
const state = {
  students: [],          // 本工具自留名单 [{id, name}]
  history: [],            // [{id, mode, names:[name], pickedAt:ms}]
  settings: {
    mode: 'single',
    animMs: 800,
    sound: false,
    showNumber: false,
    multiCount: 3,
    groupCount: 4,
  },
  rolling: false,        // 是否正在滚动动画
  rollTimer: null,       // setInterval handle（单抽滚动）
  rollTimeout: null,     // setTimeout handle（单抽结束定时器）
  stopMulti: null,       // 多抽滚动揭晓的中途停止回调
};

/** 工具：生成唯一 id */
function uid() {
  return 's_' + Math.random().toString(36).slice(2, 9);
}

/** 当前用于点名的"活跃名单"（仅本工具自留名单） */
function activeStudents() {
  return state.students;
}

/** 读取座位表 localStorage 里的学生名单，返回 [{id,name}] 或 [] */
function readSeatStudents() {
  try {
    const raw = localStorage.getItem(SEAT_STORAGE);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data.students)) return [];
    return data.students
      .map(s => ({ id: s.id || uid(), name: String(s.name || '').trim() }))
      .filter(s => s.name);
  } catch (e) {
    console.warn('读取座位表名单失败', e);
    return [];
  }
}

/* ================= 初始化 ================= */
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

  loadFromStorage();
  bindToolbarEvents();
  bindNamesModal();
  bindImportExcel();
  bindShowNumberToggle();
  bindSyncFromSeat();

  // 恢复 UI 选择状态
  applySettingsToUI();
  renderStudentList();
  renderHistory();
  updateSourceBadge();
});

/* ================ localStorage ================ */
function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      students: state.students,
      history: state.history,
      settings: state.settings,
    }));
  } catch (err) { console.warn('保存失败', err); }
}
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.students)) state.students = data.students;
    if (Array.isArray(data.history)) state.history = data.history;
    if (data.settings && typeof data.settings === 'object') {
      Object.assign(state.settings, data.settings);
    }
  } catch (e) { console.warn('读取失败', e); }
}

/* ================ 工具栏事件 ================ */
function bindToolbarEvents() {
  // 模式 tab
  document.querySelectorAll('.rp-mode-tab').forEach(tab => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));
  });
  // 各模式选项（用 input 事件实时响应，无需失焦）
  const multiInput = document.getElementById('multiCount');
  const groupInput = document.getElementById('groupCount');
  multiInput.addEventListener('input', () => {
    state.settings.multiCount = clampInt(multiInput.value, 1, 999);
    saveToStorage();
  });
  groupInput.addEventListener('input', () => {
    state.settings.groupCount = clampInt(groupInput.value, 2, 20);
    saveToStorage();
  });
  // 动画时长
  document.getElementById('animDuration').addEventListener('change', e => {
    state.settings.animMs = parseInt(e.target.value, 10) || 800;
    saveToStorage();
  });
  // 声音开关
  document.getElementById('toggleSoundBtn').addEventListener('click', () => {
    state.settings.sound = !state.settings.sound;
    refreshSoundBtn();
    saveToStorage();
    if (state.settings.sound) playBeep();   // 点开时试一声
  });
  // 清空历史
  document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
    if (!state.history.length) return;
    const ok = await ttConfirm('确定清空历史记录？', '所有随机抽取的历史记录都会被清除且无法恢复，继续吗？', { okText: '清空历史', cancelText: '保留', type: 'warn' });
    if (!ok) return;
    state.history = [];
    saveToStorage();
    renderHistory();
  });

  // 点名按钮
  document.getElementById('startPickBtn').addEventListener('click', startPick);
  document.getElementById('stopPickBtn').addEventListener('click', stopRolling);
}

function applySettingsToUI() {
  // 模式
  switchMode(state.settings.mode);
  // 动画
  document.getElementById('animDuration').value = String(state.settings.animMs);
  // 多抽/分组输入
  document.getElementById('multiCount').value = state.settings.multiCount;
  document.getElementById('groupCount').value = state.settings.groupCount;
  // 声音 + 号数
  refreshSoundBtn();
  refreshShowNumberButton();
}

function switchMode(mode) {
  if (!['single', 'multi', 'group'].includes(mode)) return;
  // 切模式时如果正在滚动，先停止（多抽会立即揭晓剩余，单抽会立即出结果）
  if (state.rolling) stopRolling();
  state.settings.mode = mode;
  // tab 高亮
  document.querySelectorAll('.rp-mode-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.mode === mode);
  });
  // 显示对应选项
  document.querySelectorAll('.rp-option').forEach(opt => {
    opt.style.display = opt.dataset.mode === mode ? 'inline-flex' : 'none';
  });
  // 清空结果区，回到"待开始"状态，让用户直观看到模式已切换
  resetStage();
  saveToStorage();
}

/** 把点名舞台重置到初始空状态（保留历史记录） */
function resetStage() {
  const empty = document.getElementById('pickEmpty');
  const rolling = document.getElementById('pickRolling');
  const result = document.getElementById('pickResult');
  if (empty) empty.style.display = 'block';
  if (rolling) { rolling.style.display = 'none'; rolling.textContent = ''; }
  if (result) {
    result.style.display = 'none';
    result.innerHTML = '';
    result.className = 'rp-pick-result';
  }
}

function refreshSoundBtn() {
  const btn = document.getElementById('toggleSoundBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', state.settings.sound ? 'true' : 'false');
  btn.classList.toggle('active', !!state.settings.sound);
}

function clampInt(v, min, max) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

/* ================ 显示号数 开关 ================ */
function bindShowNumberToggle() {
  document.getElementById('toggleShowNumberBtn').addEventListener('click', () => {
    state.settings.showNumber = !state.settings.showNumber;
    refreshShowNumberButton();
    saveToStorage();
    renderStudentList();
  });
}
function refreshShowNumberButton() {
  const btn = document.getElementById('toggleShowNumberBtn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', state.settings.showNumber ? 'true' : 'false');
  btn.classList.toggle('active', !!state.settings.showNumber);
}

/* ================ 从座位表同步 ================ */
function bindSyncFromSeat() {
  document.getElementById('syncFromSeatBtn').addEventListener('click', () => {
    const seat = readSeatStudents();
    if (!seat.length) {
      ttToast('座位表里还没有学生名单，请先在「班级座位表」工具里导入学生。', 'warn');
      return;
    }
    // 保留 id 拷贝（同一个人 id 不变，避免重复同步时丢失身份）
    const oldIds = new Set(state.students.map(s => s.id));
    let added = 0;
    for (const s of seat) {
      if (!oldIds.has(s.id)) {
        state.students.push({ id: s.id, name: s.name });
        added++;
      } else {
        // 已有同名 id → 更新名字（防止改名）
        const ex = state.students.find(x => x.id === s.id);
        if (ex && ex.name !== s.name) ex.name = s.name;
      }
    }
    saveToStorage();
    renderStudentList();
    updateSourceBadge();
    ttToast(`✅ 已从座位表同步 ${seat.length} 人（新增 ${added} 人）。之后即使删除座位表，本工具也能继续使用这份名单。`, 'success', 3600);
  });
}

function updateSourceBadge() {
  const badge = document.getElementById('sourceBadge');
  if (!badge) return;
  badge.textContent = '📋 本工具名单';
  badge.classList.remove('from-seat');
}

/* ================ 渲染：学生名单 ================ */
function renderStudentList() {
  const container = document.getElementById('studentList');
  const list = activeStudents();
  container.innerHTML = '';

  const total = document.getElementById('namesTotalBadge');
  if (total) total.textContent = `共 ${list.length} 人`;

  if (!list.length) {
    container.innerHTML = '<div class="rp-empty-hint">点击「编辑」添加学生，或「从座位表同步」</div>';
    return;
  }

  list.forEach((s, idx) => {
    const card = document.createElement('div');
    card.className = 'student-card';
    card.dataset.studentId = s.id;
    if (state.settings.showNumber) {
      const num = document.createElement('span');
      num.className = 'student-number';
      num.textContent = idx + 1;
      card.appendChild(num);
    }
    const name = document.createElement('span');
    name.className = 'student-name';
    name.textContent = s.name;
    card.appendChild(name);
    container.appendChild(card);
  });
}

/* ================ 编辑名单弹窗（与 seat-planner 一致） ================ */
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
  let currentMode = 'list';
  // 切换到文本模式时缓存列表姓名→id，切回按"姓名+次序"匹配
  let lastListStudents = [];

  function matchIdsByNamesAndOrder(names, oldStudents) {
    const buckets = new Map();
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
      lastListStudents = collectStudentsFromList();
      textarea.value = lastListStudents.map(s => s.name).join('\n');
    } else {
      textMode.style.display = 'none';
      listMode.style.display = '';
      switchBtn.textContent = '📝 文本模式';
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
    if (id) input.dataset.id = id;
    input.addEventListener('input', updateCountHint);
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'names-row-del';
    delBtn.title = '删除此行';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      row.remove();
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

  // 打开弹窗 → 回填当前本工具自留名单
  document.getElementById('editNamesBtn').addEventListener('click', () => {
    // 警告：当名单来自座位表时，编辑会切到本工具自留名单
    const list = activeStudents();
    const arr = list.map(s => ({ name: s.name, id: s.id }));
    textarea.value = arr.map(s => s.name).join('\n');
    lastListStudents = arr.slice();
    renderNamesList(arr);
    setMode('list');
    // 每次打开重置提示文字，避免上次的覆盖残留
    const hint = modal.querySelector('.names-modal-toolbar > div:first-child');
    if (hint) {
      hint.innerHTML = '💡 按号数逐个编辑，或切到「文本模式」粘贴整段名单（每行一个姓名）';
    }
    modal.classList.add('show');
  });

  switchBtn.addEventListener('click', () => setMode(currentMode === 'list' ? 'text' : 'list'));
  clearBtn.addEventListener('click', async () => {
    const ok = await ttConfirm('确定清空全部学生名单？', '本工具自留名单会被清空；历史记录不受影响。继续吗？', { okText: '全部清空', cancelText: '再想想', type: 'danger' });
    if (!ok) return;
    // 清本工具自留名单
    state.students = [];
    lastListStudents = [];
    saveToStorage();
    renderStudentList();
    updateSourceBadge();
    modal.classList.remove('show');
  });
  addBtn.addEventListener('click', () => {
    const row = addNameRow('', '');
    updateCountHint();
    row.querySelector('.names-row-input')?.focus();
  });
  textarea.addEventListener('input', updateCountHint);
  modal.querySelectorAll('[data-close-names]').forEach(btn => {
    btn.addEventListener('click', () => modal.classList.remove('show'));
  });
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('show'); });

  document.getElementById('saveNamesBtn').addEventListener('click', () => {
    let newStudents;
    if (currentMode === 'list') {
      newStudents = collectStudentsFromList().map(s => ({ name: s.name, id: s.id || uid() }));
    } else {
      const names = textarea.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      newStudents = matchIdsByNamesAndOrder(names, state.students);
    }
    if (newStudents.length === 0) { ttToast('名单不能为空', 'warn'); return; }
    state.students = newStudents;
    saveToStorage();
    renderStudentList();
    updateSourceBadge();
    modal.classList.remove('show');
  });
}

/* ================ Excel 导入（与 seat-planner 一致） ================ */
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
          if (header[sc] && ['序号', '学号', 'No', 'NO'].includes(header[sc])) { seqCols[c] = sc; break; }
        }
      }
    }
    if (nameCols.length === 0) headerRow = -1;
    else {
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
      if (hasAnySeq) withSeq.sort((a, b) => a.seq - b.seq);
      return withSeq.map(x => x.name);
    }
  }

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
    if (sample < 3) numericCol[c] = false;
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
      if (v.length < 2 || v.length > 15) continue;
      if (/[@http\/]/.test(v)) continue;
      if (!seen.has(v)) { seen.add(v); names.push(v); }
    }
  }
  return names;

  function isLikelySkipped(v, list) {
    const s = String(v || '').trim();
    if (!s) return true;
    return list.some(k => s === k || (s.includes(k) && s.length <= 8));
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
      saveToStorage();
      renderStudentList();
      updateSourceBadge();
      ttToast(`✅ 成功导入 ${names.length} 名学生`, 'success');
    } catch (err) {
      console.error(err);
      ttToast('导入失败：' + (err.message || err), 'error');
    } finally {
      fileInput.value = '';
    }
  });
}

/* ================ 点名核心 ================ */
function startPick() {
  if (state.rolling) return;
  const list = activeStudents();
  if (!list.length) {
    ttToast('名单为空，请先添加学生或从座位表同步。', 'warn');
    return;
  }
  const mode = state.settings.mode;

  if (mode === 'single') {
    // 单抽：先滚动动画，结束后定一个
    startRollingAnimation(list, (finalIdx) => {
      const picked = list[finalIdx];
      showSingleResult(picked);
      addHistory('single', [picked.name]);
    });
  } else if (mode === 'multi') {
    // 多抽：依次滚动揭晓 N 个（和单抽一样的滚动效果）
    const n = clampInt(state.settings.multiCount, 1, list.length);
    startMultiRolling(list, n);
  } else if (mode === 'group') {
    // 分组：直接展示
    const groups = clampInt(state.settings.groupCount, 2, list.length);
    const grouped = splitIntoGroups(list, groups);
    showGroupResult(grouped);
    addHistory('group', grouped.map((g, i) => `第${i+1}组: ${g.map(s => s.name).join('、')}`));
  }
}

/** 单抽滚动动画：每 ~80ms 切一个名字，animMs 后停下 */
function startRollingAnimation(list, onDone) {
  state.rolling = true;
  const stage = document.getElementById('pickStage');
  const empty = document.getElementById('pickEmpty');
  const rolling = document.getElementById('pickRolling');
  const result = document.getElementById('pickResult');

  empty.style.display = 'none';
  result.style.display = 'none';
  rolling.style.display = 'flex';
  rolling.textContent = list[0].name;

  // 切换按钮
  document.getElementById('startPickBtn').style.display = 'none';
  document.getElementById('stopPickBtn').style.display = 'inline-flex';

  let lastIdx = 0;
  state.rollTimer = setInterval(() => {
    let next;
    // 避免连续两个一样
    do { next = Math.floor(Math.random() * list.length); } while (list.length > 1 && next === lastIdx);
    lastIdx = next;
    rolling.textContent = list[next].name;
  }, 80);

  const ms = state.settings.animMs;
  state.rollTimeout = setTimeout(() => {
    stopRolling();
    // 用最后的滚动索引作为"抽中结果"（不另抽，保持视觉一致）
    onDone(lastIdx);
  }, ms);
}

function stopRolling() {
  // 多抽滚动：调专用停止回调（内部已处理按钮切换、历史、state）
  if (state.stopMulti) { state.stopMulti(); return; }
  // 单抽滚动
  if (state.rollTimer) { clearInterval(state.rollTimer); state.rollTimer = null; }
  if (state.rollTimeout) { clearTimeout(state.rollTimeout); state.rollTimeout = null; }
  state.rolling = false;
  document.getElementById('startPickBtn').style.display = 'inline-flex';
  document.getElementById('stopPickBtn').style.display = 'none';
}

/** 单抽结果展示 */
function showSingleResult(picked) {
  const stage = document.getElementById('pickStage');
  const rolling = document.getElementById('pickRolling');
  const result = document.getElementById('pickResult');
  rolling.style.display = 'none';
  result.style.display = 'flex';
  result.className = 'rp-pick-result';
  result.innerHTML = '';
  result.appendChild(makeResultCard(picked, 1));
  if (state.settings.sound) playBeep();
}

/** 多抽滚动揭晓：先抽好 N 个，然后 N 张卡依次滚动后定下，每张独立揭晓。
 *  总时长 ≈ animMs，每张约 animMs/N ms，已揭晓的保持显示。 */
function startMultiRolling(list, n) {
  state.rolling = true;
  const picked = shuffleAndPick(list, n);
  const empty = document.getElementById('pickEmpty');
  const rolling = document.getElementById('pickRolling');
  const result = document.getElementById('pickResult');
  empty.style.display = 'none';
  rolling.style.display = 'none';
  result.style.display = 'flex';
  result.className = 'rp-pick-result';
  result.innerHTML = '';

  // 先创建 N 张占位卡（显示 "···" 并带 pulse 动画）
  const cards = picked.map((s, i) => {
    const card = makeResultCard({ name: '···' }, i + 1);
    card.classList.add('rolling');
    result.appendChild(card);
    return { card, finalName: s.name, timer: null, done: false };
  });

  document.getElementById('startPickBtn').style.display = 'none';
  document.getElementById('stopPickBtn').style.display = 'inline-flex';

  let finished = false;
  let activeIdx = 0;
  // 每张卡片滚动时长：animMs / n，最少 250ms 保证看得到滚动
  const perCardMs = Math.max(250, Math.floor(state.settings.animMs / n));
  // 卡片之间的揭晓间隔（150ms），让节奏分明
  const gapMs = 150;

  // 完成回调：把所有未揭晓的卡一次性定下来，加历史，恢复按钮
  const finish = () => {
    if (finished) return;
    finished = true;
    cards.forEach(c => {
      if (c.timer) { clearInterval(c.timer); c.timer = null; }
      if (!c.done) {
        const nameEl = c.card.querySelector('.rp-pick-result-name');
        if (nameEl) nameEl.textContent = c.finalName;
        c.card.classList.remove('rolling');
        c.card.classList.add('done');
        c.done = true;
      }
    });
    state.rolling = false;
    state.stopMulti = null;
    document.getElementById('startPickBtn').style.display = 'inline-flex';
    document.getElementById('stopPickBtn').style.display = 'none';
    if (state.settings.sound) playBeep();
    addHistory('multi', picked.map(s => s.name));
  };
  state.stopMulti = finish;

  // 启动第 i 张卡片的滚动揭晓
  const startCardRoll = (i) => {
    if (finished || i >= n) {
      if (i >= n) finish();
      return;
    }
    const c = cards[i];
    let lastJ = 0;
    c.timer = setInterval(() => {
      let j;
      do { j = Math.floor(Math.random() * list.length); } while (list.length > 1 && j === lastJ);
      lastJ = j;
      const nameEl = c.card.querySelector('.rp-pick-result-name');
      if (nameEl) nameEl.textContent = list[j].name;
    }, 80);

    setTimeout(() => {
      if (finished) return;
      clearInterval(c.timer);
      c.timer = null;
      const nameEl = c.card.querySelector('.rp-pick-result-name');
      if (nameEl) nameEl.textContent = c.finalName;
      c.card.classList.remove('rolling');
      c.card.classList.add('done');
      c.done = true;
      const next = i + 1;
      if (next >= n) {
        finish();
      } else {
        setTimeout(() => startCardRoll(next), gapMs);
      }
    }, perCardMs);
  };

  startCardRoll(0);
}

/** 分组结果展示：分好直接展示 */
function showGroupResult(grouped) {
  const empty = document.getElementById('pickEmpty');
  const rolling = document.getElementById('pickRolling');
  const result = document.getElementById('pickResult');
  empty.style.display = 'none';
  rolling.style.display = 'none';
  result.style.display = 'block';
  result.className = 'rp-pick-result-group';
  result.innerHTML = '';
  grouped.forEach((members, i) => {
    const card = document.createElement('div');
    card.className = 'rp-group-card';
    const title = document.createElement('div');
    title.className = 'rp-group-card-title';
    title.innerHTML = `<span class="num">${i + 1}</span> 第 ${i + 1} 组 · 共 ${members.length} 人`;
    const ml = document.createElement('div');
    ml.className = 'rp-group-card-members';
    members.forEach(s => {
      const tag = document.createElement('span');
      tag.className = 'rp-group-member';
      tag.textContent = s.name;
      ml.appendChild(tag);
    });
    card.appendChild(title);
    card.appendChild(ml);
    result.appendChild(card);
  });
  if (state.settings.sound) playBeep();
}

/** 结果卡片 DOM */
function makeResultCard(student, idx) {
  const card = document.createElement('div');
  card.className = 'rp-pick-result-card';
  if (state.settings.showNumber) {
    const num = document.createElement('div');
    num.className = 'rp-pick-result-num';
    num.textContent = `# ${idx}`;
    card.appendChild(num);
  }
  const name = document.createElement('div');
  name.className = 'rp-pick-result-name';
  name.textContent = student.name;
  card.appendChild(name);
  return card;
}

/** Fisher-Yates 洗牌后取前 n 个 */
function shuffleAndPick(list, n) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, n);
}

/** 随机分成 k 组（尽量平均） */
function splitIntoGroups(list, k) {
  const shuffled = shuffleAndPick(list, list.length);
  const groups = Array.from({ length: k }, () => []);
  shuffled.forEach((s, i) => groups[i % k].push(s));
  return groups;
}

/* ================ 历史记录 ================ */
function addHistory(mode, names) {
  const item = {
    id: 'h_' + Math.random().toString(36).slice(2, 9),
    mode,
    names,
    pickedAt: Date.now(),
  };
  state.history.unshift(item);
  // 限制最多 200 条，避免 localStorage 膨胀
  if (state.history.length > 200) state.history = state.history.slice(0, 200);
  saveToStorage();
  renderHistory();
}

function renderHistory() {
  const container = document.getElementById('historyList');
  const countEl = document.getElementById('historyCount');
  if (countEl) countEl.textContent = `${state.history.length} 条`;
  container.innerHTML = '';
  if (!state.history.length) {
    container.innerHTML = '<div class="rp-history-empty">还没有点名记录</div>';
    return;
  }
  const modeLabel = { single: '单抽', multi: '多抽', group: '分组' };
  state.history.forEach(h => {
    const row = document.createElement('div');
    row.className = 'rp-history-item';
    const time = document.createElement('span');
    time.className = 'rp-history-time';
    time.textContent = formatTime(h.pickedAt);
    const mode = document.createElement('span');
    mode.className = `rp-history-mode ${h.mode}`;
    mode.textContent = modeLabel[h.mode] || h.mode;
    const names = document.createElement('span');
    names.className = 'rp-history-names';
    names.textContent = h.names.join('；');
    const del = document.createElement('button');
    del.className = 'rp-history-del';
    del.title = '删除';
    del.textContent = '✕';
    del.addEventListener('click', () => {
      state.history = state.history.filter(x => x.id !== h.id);
      saveToStorage();
      renderHistory();
    });
    row.appendChild(time);
    row.appendChild(mode);
    row.appendChild(names);
    row.appendChild(del);
    container.appendChild(row);
  });
}

function formatTime(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ================ 侧边栏 + 反馈弹窗：均已由 js/app.js 统一接管 ================
   - initSidebarToggle()        ：切换逻辑（默认展开、不记忆状态；锁定页强制展开）
   - initFeedbackModalAnyPage() ：未登录锁定拦截、统一 submitFeedback、关闭后清空输入框 */

/* ================ 提示音（Web Audio API，无外部文件） ================ */
let audioCtx = null;
function playBeep() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.start();
    o.stop(ctx.currentTime + 0.2);
  } catch (e) { /* 静默失败 */ }
}
