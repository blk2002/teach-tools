/* ============================================================
   成绩分析器 · 核心脚本（全新版本，按用户新需求重写）
   主流程：导入 Excel/CSV → 识别学号/姓名/分数列 → 号数升序展示
           → 9 指标卡 + 等级柱图 + 等级饼图 + 等级汇总表
           → 列 hover 气泡、搜索跳行、阈值联动、导出 PDF/Excel
   ============================================================ */

'use strict';

/* ---------- 通用工具：safe localstorage + 通用弹窗 ---------- */
const safeGet = (k, fallback) => {
  try { const v = localStorage.getItem(k); if (!v) return fallback; return JSON.parse(v); }
  catch { return fallback; }
};
const safeSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// 通用 gcAlert / gcConfirm / gcPrompt —— 预览 iframe 环境禁止原生
function gcDialogReset() {
  const wrap = document.getElementById('gcDialogPromptWrap');
  wrap.style.display = 'none';
  document.getElementById('gcDialogPromptInput').value = '';
  document.getElementById('gcDialogPromptErr').textContent = '';
}
function gcOpenDialog(title, msg, mode, opts) {
  document.getElementById('gcDialogTitle').textContent = title || '提示';
  document.getElementById('gcDialogMsg').textContent = msg || '';
  gcDialogReset();
  const modal = document.getElementById('gcDialogModal');
  const cancelBtn = document.getElementById('gcDialogCancel');
  const okBtn = document.getElementById('gcDialogOk');
  cancelBtn.style.display = (mode === 'alert') ? 'none' : '';
  if (mode === 'prompt') {
    document.getElementById('gcDialogPromptWrap').style.display = '';
    const inp = document.getElementById('gcDialogPromptInput');
    inp.value = (opts && opts.defaultValue != null) ? String(opts.defaultValue) : '';
    inp.placeholder = (opts && opts.placeholder) || '请输入';
    setTimeout(() => inp.focus(), 30);
  }
  modal.classList.add('show');
  document.body.style.overflow = 'hidden';
  return new Promise(resolve => {
    const close = (val) => {
      modal.classList.remove('show');
      document.body.style.overflow = '';
      okBtn.removeEventListener('click', okHandler);
      cancelBtn.removeEventListener('click', cancelHandler);
      document.querySelectorAll('[data-close-gc-dialog]').forEach(el => el.removeEventListener('click', cancelHandler));
      if (inpForPrompt) inpForPrompt.removeEventListener('keydown', onEnter);
      resolve(val);
    };
    const inpForPrompt = (mode === 'prompt') ? document.getElementById('gcDialogPromptInput') : null;
    const errEl = document.getElementById('gcDialogPromptErr');
    const okHandler = () => {
      if (mode === 'alert') { close(true); return; }
      if (mode === 'confirm') { close(true); return; }
      // prompt
      const v = (inpForPrompt.value || '').trim();
      const valid = (opts && typeof opts.validate === 'function') ? opts.validate(v) : true;
      if (valid === true) { close(v); return; }
      errEl.textContent = (typeof valid === 'string') ? valid : '输入不合法';
      inpForPrompt && inpForPrompt.focus();
    };
    const cancelHandler = () => close((mode === 'confirm') ? false : null);
    const onEnter = (e) => { if (e.key === 'Enter') okHandler(); };
    okBtn.addEventListener('click', okHandler);
    cancelBtn.addEventListener('click', cancelHandler);
    document.querySelectorAll('[data-close-gc-dialog]').forEach(el => el.addEventListener('click', cancelHandler));
    if (inpForPrompt) inpForPrompt.addEventListener('keydown', onEnter);
  });
}
const gcAlert = (msg, title) => gcOpenDialog(title || '提示', msg, 'alert', {});
const gcConfirm = (msg, title) => gcOpenDialog(title || '请确认', msg, 'confirm', {});
const gcPrompt = (msg, placeholder, validate, defaultValue, title) =>
  gcOpenDialog(title || '请输入', msg, 'prompt', { placeholder, validate, defaultValue });

/* ---------- 失败档（<最低阈值线）常量 ---------- */
/**
 * FAIL_TIER 对象作为"对外导出容器"：3 个可见属性 id / name / color 全部走 getter：
 *   - id   ：固定 '__fail__'
 *   - color：固定 #A63232（红色不及格档）
 *   - name ：动态读 state.failName（用户可改并持久化）
 * 注意：这里**不能 Object.freeze**，因为 freeze 会 preventExtensions，
 *       之后无法用 Object.defineProperty 新增 id/name/color 三个属性。
 *       改为把 defaultName / _color 两个内部字段设 writable=false / configurable=false
 *       来达到"内部常量不可改"的同等效果。
 */
const FAIL_TIER = {
  // 用户改过名并清空后回退的默认显示名（不可写/不可重配）
  defaultName: '不及格',
  _color: '#A63232',
};
Object.defineProperty(FAIL_TIER, 'defaultName', {
  configurable: false, writable: false, enumerable: true, value: '不及格',
});
Object.defineProperty(FAIL_TIER, '_color', {
  configurable: false, writable: false, enumerable: false, value: '#A63232',
});
Object.defineProperty(FAIL_TIER, 'id', {
  configurable: true, enumerable: true,
  get() { return '__fail__'; },
});
Object.defineProperty(FAIL_TIER, 'color', {
  configurable: true, enumerable: true,
  get() { return '#A63232'; },
});
Object.defineProperty(FAIL_TIER, 'name', {
  configurable: true, enumerable: true,
  get() {
    // 在 state 对象初始化之前（脚本第一次加载过程中）也可能被访问，
    // 此时返回默认值，避免 "Cannot access 'state' before initialization"
    try {
      const s = typeof state !== 'undefined' && state;
      if (s && s.failName && String(s.failName).trim()) {
        return String(s.failName).trim();
      }
    } catch (_) {}
    return FAIL_TIER.defaultName;
  },
});
/**
 * 返回"不及格档"的运行时对象：
 *   id/color 使用 FAIL_TIER 常量；name 使用 state.failName（用户自定义）
 * 凡是需要 FAIL_TIER.id/name/color 的地方都走这个函数，
 * 保证用户改了不及格名称后图表/表格/列显示/PDF 全部实时同步。
 */
function getFailTier() {
  return {
    id: FAIL_TIER.id,
    name: FAIL_TIER.name,
    color: FAIL_TIER.color,
  };
}

/* ---------- 默认调色板：新增等级时循环取用 ---------- */
const DEFAULT_THRESHOLD_PALETTE = [
  '#1aa26a', // 深绿 — 优
  '#1e5a5e', // 青绿 — 良
  '#e0a800', // 金黄 — 中
  '#2f7ed8', // 蓝
  '#8e44ad', // 紫
  '#d6773a', // 橙
  '#0d7f7f', // 墨绿
  '#bc478f', // 玫红
];

/* ---------- 全局状态 ---------- */
const state = {
  // 结构:
  // { no: number|string, name: string, scores: {colId: number|null} }
  students: [],
  scoreCols: [
    // { id, label, isAnalyze }
  ],
  // 阈值：从旧的 {a,b,c} 迁移成数组（按 min 从高到低 = 等级从高到低）
  // 数组中的每一项 = 一条「及格线以上」的等级：
  //   { id, name, min, color }
  // 「不及格」档不放在数组里，统一用 FAIL_TIER 常量自动追加到末尾
  thresholds: normalizeThresholdsFromInput(safeGet('tt_gc_thresholds', { a: 90, b: 75, c: 60 })),
  analyzeColId: '',
  fileName: '',
  // 不及格档自定义名称（用户可改，默认"不及格"；写 tt_gc_failName localStorage 持久化）
  failName: (String(safeGet('tt_gc_failName', FAIL_TIER.defaultName) || '')).trim() || FAIL_TIER.defaultName,
  // 搜索: hits = [sortedStudents 下标]
  search: { text: '', hits: [], i: 0 },
  // 当前聚焦的学生（查找后设置，null 表示未聚焦）：{no, name, scoreIdxInSorted}
  // 用于指标卡/柱图/饼图/汇总表中显示该生对照信息
  focusedStudent: null,
  // 成绩明细排序：null=按号数升序（默认）；否则 { key, dir }
  //   key : 'no' | 'name' | `score:${colId}` | 'rank' | 'grade'
  //   dir : 'asc' | 'desc'
  tableSort: null,
};

/* ---------- 阈值格式兼容 & 规范化 ---------- */
/**
 * 兼容两种输入：
 *   旧版：{ a:90, b:75, c:60 }
 *   新版：[{ id, name, min, color }, ...]
 * 始终返回「按 min 降序」排列的标准数组，并自动补 id/name/color 缺失项。
 */
function normalizeThresholdsFromInput(raw) {
  let list = [];
  if (raw && Array.isArray(raw)) {
    list = raw;  // 新版
  } else if (raw && typeof raw === 'object' && ('a' in raw || 'b' in raw || 'c' in raw)) {
    // 旧版 {a,b,c} 迁移
    list = [
      { id: 't_a', name: '优', min: Number(raw.a), color: DEFAULT_THRESHOLD_PALETTE[0] },
      { id: 't_b', name: '良', min: Number(raw.b), color: DEFAULT_THRESHOLD_PALETTE[1] },
      { id: 't_c', name: '中', min: Number(raw.c), color: DEFAULT_THRESHOLD_PALETTE[2] },
    ];
  }
  if (!list.length) {
    list = [
      { id: 't_a', name: '优', min: 90, color: DEFAULT_THRESHOLD_PALETTE[0] },
      { id: 't_b', name: '良', min: 75, color: DEFAULT_THRESHOLD_PALETTE[1] },
      { id: 't_c', name: '中', min: 60, color: DEFAULT_THRESHOLD_PALETTE[2] },
    ];
  }
  // 规范化每一项
  const usedIds = new Set();
  const now = Date.now();
  list = list.map((t, idx) => {
    let id = (t && t.id) ? String(t.id) : '';
    if (!id || usedIds.has(id)) {
      id = `t_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    }
    usedIds.add(id);
    const name = (t && t.name != null && String(t.name).trim()) ? String(t.name).trim() : `等级${idx + 1}`;
    let min = (t && Number.isFinite(+t.min)) ? +t.min : (idx === 0 ? 90 : (idx === 1 ? 75 : (idx === 2 ? 60 : (60 - (idx - 2) * 10))));
    min = Math.max(0, Math.min(300, Math.round(min)));
    const color = (t && t.color && /^#([0-9a-f]{3,8})$/i.test(String(t.color))) ? String(t.color) : DEFAULT_THRESHOLD_PALETTE[idx % DEFAULT_THRESHOLD_PALETTE.length];
    return { id, name, min, color };
  });
  // 按 min 降序（高等级 → 低等级）
  list.sort((x, y) => (y.min - x.min) || (String(x.id).localeCompare(String(y.id))));
  return list;
}

/* ---------- 数字 / 阈值 / 等级工具 ---------- */
const num0 = (x) => {
  if (x == null) return null;
  if (typeof x === 'number') { if (Number.isFinite(x)) return x; return null; }
  if (typeof x === 'string') {
    const s = x.trim();
    if (s === '' || /^(缺考|缺|—|--|-|\/|\\|N\/A|na)$/i.test(s)) return null;
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const rnd = (x, n=1) => {
  if (x == null || !Number.isFinite(x)) return '-';
  const f = Math.pow(10, n);
  return (Math.round(x * f) / f).toFixed(n);
};
const pct = (x, tot) => {
  if (!tot) return '0.0%';
  return (Math.round(x / tot * 1000) / 10).toFixed(1) + '%';
};
function clampThresholds() {
  // 先把当前 state.thresholds 做一次规范化（兼容旧格式 + 0-300 钳制 + 降序）
  state.thresholds = normalizeThresholdsFromInput(state.thresholds);
  safeSet('tt_gc_thresholds', state.thresholds);
}

/**
 * 取「所有用户自定义等级 + 不及格档」合并后的完整分段（按分数从高到低）。
 * 所有渲染/判定都从这一个入口取值，避免写死 A/B/C/D。
 *   返回项：{ key, name, min, color, seg }
 *     key   : tier.id 或 FAIL_TIER.id（用于计数、饼图扇区唯一键）
 *     name  : 显示名（用户可改）
 *     min   : 本档的下限（含）；不及格档记为 -Infinity
 *     color : 色值（十六进制，直接 inline style 用）
 *     seg   : 区间文本 如 "≥90" / "75~89" / "<60"
 */
function allTiersWithFail(dontSortForEdit) {
  // 编辑过程中不强制重排序（避免用户正在改 min 被瞬间调换位置），使用原顺序副本
  const userList = dontSortForEdit
    ? state.thresholds.slice()
    : state.thresholds.slice().sort((x, y) => y.min - x.min);

  const N = userList.length;
  const result = userList.map((tier, i) => {
    let seg;
    if (i === 0) {
      // 最高档：≥ 当前 tier.min
      seg = `≥${tier.min}`;
    } else {
      const higher = userList[i - 1];
      const hi = higher.min - 1;
      const lo = tier.min;
      if (hi >= lo) {
        seg = `${lo}~${hi}`;
      } else if (hi + 1 === lo) {
        // 完全贴合："刚好 higher.min" 那一档，写成离散文本 "≥lo 且 <higher.min"
        seg = `${lo}–${higher.min - 1 < lo ? lo : higher.min - 1}`;
      } else {
        seg = `≥${lo}`;
      }
    }
    return {
      key: tier.id,
      name: tier.name,
      min: tier.min,
      color: tier.color,
      seg,
    };
  });
  // 追加不及格档
  const lowestUser = userList[userList.length - 1];
  const failMin = (lowestUser && Number.isFinite(lowestUser.min)) ? lowestUser.min : 0;
  result.push({
    key: FAIL_TIER.id,
    name: FAIL_TIER.name,
    min: -Infinity,
    color: FAIL_TIER.color,
    seg: `<${failMin}`,
  });
  return result;
}

function gradeOf(s, forEdit) {
  if (s == null) return null;
  const tiers = allTiersWithFail(forEdit);
  // tiers[0..-2] 是用户自定义等级（已经降序排好），tiers[-1] 是不及格
  for (let i = 0; i < tiers.length - 1; i++) {
    if (s >= tiers[i].min) {
      return { key: tiers[i].key, name: tiers[i].name, color: tiers[i].color };
    }
  }
  return { key: FAIL_TIER.id, name: FAIL_TIER.name, color: FAIL_TIER.color };
}

function gradeRanges() {
  return allTiersWithFail(false);
}

/**
 * 帮助函数：取用户阈值的「最低线 / 次高线 / 最高线」用于通用化及格/优良/优秀率
 *   lines.pass    = state.thresholds 中 min 最小那一项（≥最低分就算「及格线以上」）
 *   lines.good    = 第二项（如果有），min 倒数第二小 → 优良线
 *   lines.exc     = 第一项，min 最大 → 优秀线
 */
function getThresholdLines() {
  const list = state.thresholds.slice().sort((x, y) => y.min - x.min);
  const exc  = list[0] ? list[0].min : null;
  const good = list[1] ? list[1].min : null;
  const pass = list.length ? list[list.length - 1].min : null;
  return { exc, good, pass };
}

/* ---------- 统计核心 ---------- */
function collectAnalyzeScores() {
  const arr = [];
  state.students.forEach((s, i) => {
    const v = (state.analyzeColId && s.scores != null) ? num0(s.scores[state.analyzeColId]) : null;
    if (v != null) arr.push({ i, v });
  });
  return arr;
}
function computeStats() {
  const arr = collectAnalyzeScores();
  const total = state.students.length;
  const scored = arr.length;
  const missing = total - scored;
  if (!scored) {
    return { total, scored, missing, valid:false, min:null, max:null, mean:null, median:null, std:null,
             passRate:null, goodRate:null, excellentRate:null,
             passCnt:0, goodCnt:0, excCnt:0,
             lines: getThresholdLines() };
  }
  const vs = arr.map(x => x.v);
  const sum = vs.reduce((a,b)=>a+b,0);
  const min = Math.min(...vs), max = Math.max(...vs);
  const mean = sum / scored;
  const sorted = [...vs].sort((a,b)=>a-b);
  const mid = Math.floor(scored/2);
  const median = (scored % 2) ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
  const s2 = vs.reduce((a,b)=>a+(b-mean)*(b-mean),0) / Math.max(1, scored-1);
  const std = Math.sqrt(s2);

  // 通用化：
  //   及格线 → 用户自定义等级里最低的那一条 tier.min（getThresholdLines().pass）
  //   优良线 → 用户自定义等级里倒数第二小 tier.min（.good，如果只有 1 条就退化为 pass）
  //   优秀线 → 最高 tier.min（.exc）
  const lines = getThresholdLines();
  const excCnt  = (lines.exc  != null) ? vs.filter(v => v >= lines.exc).length  : 0;
  const goodCnt = (lines.good != null) ? vs.filter(v => v >= lines.good).length : excCnt;  // 退化：只有 1 档就和优秀率用同一条线
  const passCnt = (lines.pass != null) ? vs.filter(v => v >= lines.pass).length : excCnt;
  return {
    total, scored, missing, valid:true, min, max, mean, median, std,
    passCnt, goodCnt, excCnt, lines,
    passRate: passCnt / scored, goodRate: goodCnt / scored, excellentRate: excCnt / scored,
  };
}
function computeGradeCounts() {
  // 通用化：初始空对象，按 tier.id 计数（自动覆盖 3/4/5 档 + 不及格）
  const cnt = {};
  allTiersWithFail(false).forEach(t => { cnt[t.key] = 0; });
  const arr = collectAnalyzeScores();
  arr.forEach(x => { const g = gradeOf(x.v); if (g && typeof cnt[g.key] === 'number') cnt[g.key]++; });
  return cnt;
}
function perColStats(colId) {
  const arr = [];
  state.students.forEach(s => {
    const v = num0((s.scores||{})[colId]);
    if (v != null) arr.push(v);
  });
  if (!arr.length) return null;
  return {
    scored: arr.length,
    missing: state.students.length - arr.length,
    min: Math.min(...arr),
    max: Math.max(...arr),
    mean: arr.reduce((a,b)=>a+b,0) / arr.length,
  };
}

/* ---------- 导入层 ---------- */
const NUM_KEY_RE = new RegExp('(学号|号数|考号|编号|序号|座位号|(^|\\s)(no\\.?|id)(\\s|$))', 'i');
const NAME_KEY_RE = new RegExp('(姓名|名字|学生名|学生|同学)', 'i');
const TOTAL_KEY_RE = new RegExp('(总分|总成绩|总评|合计|总计)');
const BAD_LABEL_RE = new RegExp('^(列|成绩列)\\s*\\d+$');
function findIdIdx(headers) {
  for (let i = 0; i < headers.length; i++) {
    const h = String(headers[i] || '').trim();
    if (!h) continue;
    if (NUM_KEY_RE.test(h)) return i;
    if (/^学号?|号数|考号|编号|序号|座位号$/.test(h)) return i;
    if (h.toLowerCase() === 'no.' || h.toLowerCase() === 'id' || h.toLowerCase() === 'no') return i;
  }
  // 兜底：第一列通常都是学号
  return 0;
}
function findNameIdx(headers) {
  for (let i = 0; i < headers.length; i++) {
    const h = String(headers[i] || '').trim();
    if (!h) continue;
    if (NAME_KEY_RE.test(h)) return i;
  }
  // 兜底：学号列右边一列
  const id = findIdIdx(headers);
  return id + 1 < headers.length ? id + 1 : (headers.length - 1 >= 0 ? headers.length - 1 : -1);
}
function detectScoreColumns(headers, idIdx, nameIdx, rows) {
  // ① 候选列：非 idIdx、非 nameIdx、列名不为 BAD_LABEL_RE 的列（优先保留具名列）
  const namedCols = [];
  for (let i = 0; i < headers.length; i++) {
    if (i === idIdx || i === nameIdx) continue;
    const lbl = String(headers[i] || '').trim();
    if (!lbl) continue;
    if (BAD_LABEL_RE.test(lbl)) continue;
    namedCols.push({ i, label: lbl });
  }
  if (namedCols.length > 0) {
    // 过滤：至少有一行能解析出数值的具名列
    const valid = namedCols.filter(c => (rows || []).some(r => num0(r[c.i]) != null));
    if (valid.length) return valid;
  }
  // ② 若具名列没数值，就从所有非 id/name 列里挑"数值占比最高的若干列"（通常这是"只有1列实际成绩"的打印版）
  const scoreCols = [];
  let k = 1;
  for (let i = 0; i < headers.length; i++) {
    if (i === idIdx || i === nameIdx) continue;
    const rawLbl = String(headers[i] || '').trim();
    // 只保留：在 rows 里至少有 1 个数值的列
    const hasNum = (rows || []).some(r => num0(r[i]) != null);
    if (!hasNum) continue;
    scoreCols.push({ i, label: BAD_LABEL_RE.test(rawLbl) || !rawLbl ? `成绩列${k++}` : rawLbl });
  }
  if (scoreCols.length) return scoreCols;
  // ③ 兜底：全是空名 + 没数值，保留所有非 id/name 列（后续会被全空过滤抛错，避免这里返回空导致抛"没有任何列"更迷惑）
  const cols = [];
  let j = 1;
  for (let i = 0; i < headers.length; i++) {
    if (i === idIdx || i === nameIdx) continue;
    cols.push({ i, label: `成绩列${j++}` });
  }
  return cols;
}
function autoPickAnalyze(cols, rows, idIdx, nameIdx) {
  // 优先：列名包含「总/总分/总成绩/合计/总评」
  for (const c of cols) if (TOTAL_KEY_RE.test(c.label)) return c.label;
  // 否则：列均值最高 / 最靠右且能转数字的列（语文/语基+作文 场景里最后一列通常是合计）
  let best = cols[0]?.label || '';
  for (let i = cols.length - 1; i >= 0; i--) {
    const col = cols[i];
    let num = 0, n = 0;
    for (const r of rows) {
      const raw = r[col.i];
      const v = num0(raw);
      if (v != null) { num += v; n++; }
    }
    if (n > 0) { best = col.label; break; }
  }
  return best;
}
function importWorkbookToState(wb, fileName) {
  // 为了兼容类似「打印双列」的成绩表（同一行出现 [序号,姓名,成绩, ... , 序号,姓名,成绩] 的多组学生），
  // 先把原始 sheet 归一化为「单行单生」的 rows：
  //   headers: ["学号","姓名","成绩A","成绩B"...]
  //   rows:    每个学生一行
  const sheets = wb.SheetNames.map(n => ({ name: n, sheet: wb.Sheets[n] }));
  const picks = sheets
    .map(s => ({ ...s, arr: XLSX.utils.sheet_to_json(s.sheet, { header: 1, defval: '', raw: true }) }))
    .filter(s => Array.isArray(s.arr) && s.arr.length > 0)
    .map(s => {
      const norm = normalizeDoubleColumnPrint(s.arr);
      const score = scoreTable(norm.headers, norm.rows);
      // 单 anchor + 多 pair（打印双列拼接常见）时，列名通常为占位 BAD_LABEL；
      // 这里提前"真正识别成绩列的数量"作为修正分：实际有数值的非空成绩列数量 / 名义列数量，
      // 避免 7 列里只有 1 列有数据导致 scoreTable 被大量空占位列拉低到 0。
      let patch = 0;
      try {
        const idIdx = findIdIdx(norm.headers);
        const nameIdx = findNameIdx(norm.headers);
        if (idIdx >= 0 && nameIdx >= 0) {
          const rows = norm.rows || [];
          if (rows.length) {
            let nonEmptyScoreCols = 0, totalCandidateCols = 0;
            for (let j = 0; j < norm.headers.length; j++) {
              if (j === idIdx || j === nameIdx) continue;
              totalCandidateCols++;
              if (rows.some(r => num0((r || [])[j]) != null)) nonEmptyScoreCols++;
            }
            if (totalCandidateCols > 0 && nonEmptyScoreCols > 0) {
              // 实际得分密度：非空列数 / 候选列数，奖励到 0.3（原 bestFill 的上限空间一般还有余裕，不会爆>1 太多，但这里只在 0.1 以下时 patch 到 0.15 即可）
              const density = nonEmptyScoreCols / totalCandidateCols;
              // 如果 score 太低（<0.1）且 density>0 ：追加 patch = min(0.25, density * 0.35)
              if (score.score < 0.15) patch = Math.min(0.3, density * 0.4);
            }
          }
        }
      } catch (_) {}
      return { ...s, ...norm, ...score, score: Math.min(1, (score.score || 0) + patch) };
    })
    .sort((a,b) => b.score - a.score);
  const best = picks[0];
  if (!best || !best.headers.length) throw new Error('Excel 内没有任何数据');
  if (best.score < 0.1) {
    throw new Error(
      `没能从工作表里识别出有效的学号/姓名/成绩结构。\n` +
      `可能原因：表头含有「序号/学生姓名/成绩」但被跳过了，或数据为空。\n` +
      `（已扫描工作表：${sheets.map(s=>s.name).join('、') || '无'}）`
    );
  }
  const headers = best.headers.map(h => String(h || '').trim());
  const dataRows = best.rows;
  if (!dataRows.length) throw new Error(`识别出表头 [${headers.join(' | ')}]，但下面没有学生数据行。`);

  const idIdx = findIdIdx(headers);
  const nameIdx = findNameIdx(headers);
  if (idIdx < 0) throw new Error(`无法识别学号列，请确认表头至少包含「学号/号数/考号/编号/序号」之一。\n当前表头：${headers.join(' | ')}`);
  if (nameIdx < 0) throw new Error(`无法识别姓名列，请确认表头包含「姓名/名字」。\n当前表头：${headers.join(' | ')}`);

  // 学生 + 成绩列
  const colsProto = detectScoreColumns(headers, idIdx, nameIdx, dataRows);
  if (!colsProto.length) {
    // 再兜底：把所有非学号/姓名列里"有任何数值可解析"的全部当成分数列
    const fallbacks = [];
    for (let i = 0; i < headers.length; i++) {
      if (i === idIdx || i === nameIdx) continue;
      const headerName = String(headers[i] || '').trim() || `成绩列${i+1}`;
      const hasNum = dataRows.some(r => num0(r[i]) != null);
      if (hasNum) fallbacks.push({ i, label: headerName });
    }
    if (!fallbacks.length) throw new Error(`没有找到可用的分数字段（学号列「${headers[idIdx]}」、姓名列「${headers[nameIdx]}」之外没有其他数值列）。`);
    colsProto.push(...fallbacks);
  }

  const students = [];
  const noMap = new Map();
  let generatedNo = 0;
  for (const r of dataRows) {
    const noRaw = r[idIdx], nameRaw = r[nameIdx];
    const noTrim = String(noRaw || '').trim();
    const nameTrim = String(nameRaw || '').trim();
    const noLooksLikeId = (num0(noRaw) != null) || /^\s*[0-9０-９一二三四五六七八九十百]+\s*号?\s*$/.test(noTrim);
    // 过滤：姓名列像班级名/学校名/标题，且学号列不是数字的纯序号 → 丢弃（常见打印页"跨页重复班级大标题"）
    if (nameTrim === '') {
      if (!noLooksLikeId) continue;
    } else {
      // 姓名列像标题（含 班级/实验小学/中学/年级）且学号并不像号数 → 丢弃
      const nameLooksTitle = /实验小学|实验中学|中学|小学|第.*[级班]|年级|班$|班级/.test(nameTrim) ||
                            /^(.*学校.*班.*|.*班.*)$/.test(nameTrim);
      if (nameLooksTitle && !noLooksLikeId) continue;
    }
    if (!noTrim && !nameTrim) continue;
    let no = num0(noRaw);
    if (no == null) {
      no = noTrim;
      if (!no) { generatedNo += 1; no = generatedNo; }
    } else if (Number.isInteger(no)) { no = Math.round(no); }
    const name = nameTrim || '(未填姓名)';
    const scores = {};
    colsProto.forEach(col => { scores[col.label] = num0(r[col.i]); });

    const key = String(no);
    if (noMap.has(key)) {
      const old = noMap.get(key);
      Object.keys(scores).forEach(k => {
        if (scores[k] != null && (old.scores[k] == null)) old.scores[k] = scores[k];
      });
      if (old.name === '(未填姓名)' && name !== '(未填姓名)') old.name = name;
    } else {
      const rec = { no, name, scores };
      students.push(rec);
      noMap.set(key, rec);
    }
  }
  if (!students.length) throw new Error(`没有解析到任何学生记录，请检查数据是否在表头行之后。`);

  const validCols = colsProto.filter(col => {
    return students.some(s => s.scores[col.label] != null);
  });
  if (!validCols.length) throw new Error('所有分数字段都是空的，无法进行分析。');
  // 友好化：若只剩 1 列分数，且其原名为「分数X / 成绩列X」这种 BAD_LABEL，统一改名为更直观的「成绩」
  if (validCols.length === 1) {
    const rawLbl = validCols[0].label;
    if (BAD_LABEL_RE.test(rawLbl) || /^分数\d+$/.test(rawLbl)) {
      const friendly = '成绩';
      // 更新所有学生里的键名（保留旧值）
      students.forEach(s => {
        if (s.scores && rawLbl in s.scores) {
          s.scores[friendly] = s.scores[rawLbl];
          delete s.scores[rawLbl];
        }
      });
      validCols[0] = { ...validCols[0], label: friendly };
    }
  }

  // 按号数升序
  students.sort((a,b) => {
    const ta = typeof a.no, tb = typeof b.no;
    if (ta === 'number' && tb === 'number') return a.no - b.no;
    return String(a.no).localeCompare(String(b.no), 'zh-Hans-CN', { numeric: true });
  });
  students.forEach(s => {
    const kept = {};
    validCols.forEach(c => { kept[c.label] = (s.scores[c.label] == null ? null : s.scores[c.label]); });
    s.scores = kept;
  });

  const analyzeLabel = autoPickAnalyze(validCols, dataRows.map(r => r), idIdx, nameIdx) || validCols[0].label;
  const scoreCols = validCols.map(c => ({ id: c.label, label: c.label, isAnalyze: c.label === analyzeLabel }));
  state.students = students;
  state.scoreCols = scoreCols;
  state.analyzeColId = analyzeLabel;
  state.fileName = fileName || '';
}

/* ============== 导入兼容：打印双列/多段表头 归一化 ============== */
/**
 * 把常见"打印版成绩表"（同一张表 上/下 各放一份名单 或 左右双列拼在一起）解析成统一的 rows。
 * 规则：
 *  1) 扫描前若干行，寻找"表头块"：一行里包含至少一个【学号/序号/号数】且至少一个【姓名/学生】，称为 anchor header row。
 *  2) 一行里如果有多个这样的 (id col -> name col -> score cols) 块（典型：7 列后又出现 序号/学生姓名），
 *     就把每块拆成独立组分别抽取数据行，最后 concat 成一份 rows。
 *  3) 如果一份 sheet 里出现多次 anchor header row（典型：上半部分有成绩，下半部分是空白签到名单），
 *     取 分数列非空比例最大 的那一段（若相等取第一段）。
 * 返回 { headers: [col1, col2, ...], rows: [[],[],...] } —— 单层学生表，每行一个学生。
 */
function normalizeDoubleColumnPrint(rawArr) {
  const arr = (rawArr || []).map(r => (r == null ? [] : r.slice()));
  const isNumHeader = (t) => NUM_KEY_RE.test(String(t || '').trim());
  const isNameHeader = (t) => NAME_KEY_RE.test(String(t || '').trim());

  const anchors = [];
  for (let i = 0; i < arr.length; i++) {
    const row = arr[i] || [];
    const numIdxs = [];
    const nameIdxs = [];
    for (let j = 0; j < row.length; j++) {
      const t = String(row[j] || '').trim();
      if (isNumHeader(t)) numIdxs.push(j);
      if (isNameHeader(t)) nameIdxs.push(j);
    }
    const pairs = [];
    const used = new Set();
    for (const ni of numIdxs) {
      let best = -1;
      for (const mi of nameIdxs) {
        if (mi > ni && !used.has(mi)) { if (best < 0 || mi < best) best = mi; }
      }
      if (best >= 0) { pairs.push({ idCol: ni, nameCol: best }); used.add(best); }
    }
    if (pairs.length > 0) anchors.push({ rowIdx: i, pairs });
  }
  if (anchors.length === 0) {
    // 没找到 anchor：扫描前 10 行找第一个含学号/姓名/成绩关键字的行
    let start = -1;
    for (let i = 0; i < Math.min(10, arr.length); i++) {
      const row = arr[i] || [];
      const s = row.map(x => String(x || '').trim()).join(' | ');
      if (NUM_KEY_RE.test(s) || NAME_KEY_RE.test(s) || /成绩|分数|得分|语文|数学|英语|总分|总评/.test(s)) { start = i; break; }
    }
    if (start < 0) start = 0;
    return {
      headers: (arr[start] || []).map(x => String(x || '').trim()),
      rows: arr.slice(start + 1).filter(r => Array.isArray(r) && r.some(c => String(c || '').trim() !== '')),
    };
  }

  const blocks = anchors.map((a, idx) => {
    const nextAnchorRow = (anchors[idx + 1] ? anchors[idx + 1].rowIdx : arr.length);
    const dataRange = arr.slice(a.rowIdx + 1, nextAnchorRow);
    // 每个 pair 在 dataRange 上抽取一个子段，列范围 [idCol, next idCol)，若没有下一个就到 max(各 row.length)
    // 为了让成绩列能占全该块剩余列（通常 pair.idCol 后到下一个 pair 之间），我们取 "next pair.idCol（若存在）或 maxRowLen"
    const rowLens = dataRange.reduce((m, r) => Math.max(m, (r || []).length), (arr[a.rowIdx] || []).length);
    const rowsPerPair = a.pairs.map(pair => {
      const nextStart = (a.pairs.find(x => x.idCol > pair.idCol) || {}).idCol;
      const end = nextStart != null ? nextStart : rowLens;
      return dataRange.map(r => {
        const row = r || [];
        const sub = [];
        for (let j = pair.idCol; j < end; j++) sub.push(row[j] == null ? '' : row[j]);
        return sub;
      });
    });
    const maxCols = rowsPerPair.reduce((m, subRows) => {
      return Math.max(m, subRows.reduce((mm, r) => Math.max(mm, r.length), 0));
    }, 0);
    rowsPerPair.forEach(sub => sub.forEach(r => { while (r.length < maxCols) r.push(''); }));
    const allRows = rowsPerPair.flatMap(x => x);
    const rows = allRows.filter(r => r.some(c => String(c || '').trim() !== ''));

    const headerRow = arr[a.rowIdx] || [];
    const pair0 = a.pairs[0];
    const end0 = (a.pairs.find(x => x.idCol > pair0.idCol) || {}).idCol ?? headerRow.length;
    const headers = [];
    for (let j = pair0.idCol; j < end0; j++) headers.push(String(headerRow[j] || '').trim());
    while (headers.length < maxCols) headers.push(`列${headers.length + 1}`);

    // 去除重复/占位列名：列2/列3 这种 BAD_LABEL 若实际有数据也保留，但要给它保留一个不重复的名字
    const seen = new Map();
    for (let j = 0; j < headers.length; j++) {
      let h = headers[j] || '';
      if (!h) h = `成绩列${j + 1}`;
      // BAD_LABEL: 若对应列真的是"成绩列"，就把它命名为更合理的 "分数" 开头
      if (BAD_LABEL_RE.test(h)) h = `分数${j + 1 - (pair0 ? pair0.idCol : 0)}`;
      if (seen.has(h)) {
        let k = 2;
        while (seen.has(`${h}${k}`)) k++;
        h = `${h}${k}`;
      }
      seen.set(h, 1);
      headers[j] = h;
    }

    return { headers, rows, anchorRowIdx: a.rowIdx };
  });

  if (blocks.length === 1) return blocks[0];
  blocks.forEach(b => {
    let totalScoreCells = 0, filledScoreCells = 0;
    const idIdx = findIdIdx(b.headers);
    const nameIdx = findNameIdx(b.headers);
    b.rows.forEach(r => {
      for (let j = 0; j < b.headers.length; j++) {
        if (j === idIdx || j === nameIdx) continue;
        if (j >= r.length) continue;
        totalScoreCells++;
        if (num0(r[j]) != null) filledScoreCells++;
      }
    });
    b._fillRate = totalScoreCells > 0 ? filledScoreCells / totalScoreCells : 0;
    b._hasData = b.rows.length;
  });
  blocks.sort((a, bl) => (bl._fillRate - a._fillRate) || (bl._hasData - a._hasData) || (a.anchorRowIdx - bl.anchorRowIdx));
  return blocks[0];
}

/** 粗略衡量 (headers, rows) 是一张学号/姓名/成绩表的可信度：越高越可能是正确识别段 */
function scoreTable(headers, rows) {
  const idIdx = findIdIdx(headers);
  const nameIdx = findNameIdx(headers);
  if (idIdx < 0 || nameIdx < 0) return { score: -1 };
  if (!rows.length) return { score: 0 };
  // ① 学号/姓名完整度（基础分 0~0.7）
  let idOk = 0, nameOk = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    if (num0(r[idIdx]) != null || String(r[idIdx] || '').trim()) idOk++;
    if (String(r[nameIdx] || '').trim()) nameOk++;
  }
  const base = (idOk / rows.length) * 0.35 + (nameOk / rows.length) * 0.35;
  // ② 分数列非空率（候选列取"非空比例最高的那一列"代表成绩质量）：0~0.3
  let bestFill = 0;
  for (let j = 0; j < headers.length; j++) {
    if (j === idIdx || j === nameIdx) continue;
    let filled = 0;
    for (let i = 0; i < rows.length; i++) {
      if (num0((rows[i] || [])[j]) != null) filled++;
    }
    const ratio = filled / rows.length;
    if (ratio > bestFill) bestFill = ratio;
  }
  return { score: base + bestFill * 0.3 };
}


/* ---------- 示例数据 ---------- */
function loadDemo() {
  // 示例姓名均为虚构，不对应真实学生
  const boys = [
    '陈昊然', '林嘉豪', '黄子轩', '张宇航', '李泽辰', '王浩然', '刘俊熙', '周明轩', '吴梓涵', '徐嘉乐',
    '孙一鸣', '马晨曦', '朱俊杰', '胡博文', '郭天佑', '何思远', '高子墨', '罗宇辰', '郑凯文', '谢承泽',
    '蒋昊宇', '邓子睿', '韩泽宇', '唐嘉诚', '冯浩宇'
  ];
  const girls = [
    '陈雨桐', '林诗涵', '黄欣怡', '张梦琪', '李思颖', '王佳宁', '刘语嫣', '周若曦', '吴静怡', '徐嘉怡',
    '孙悦宁', '马晓萱', '朱婉清', '胡可欣', '郭雅琪', '何雨欣', '高梦洁', '罗诗琪', '郑心怡', '谢欣然',
    '许诗琪', '邓雨欣', '韩佳琪', '唐婉婷', '冯思妍'
  ];
  const cols = [
    { id:'语文', label:'语文' },
    { id:'数学', label:'数学' },
    { id:'英语', label:'英语' },
    { id:'总分', label:'总分', isAnalyze:true },
  ];
  const rnd = function (seed) {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };
  const clamp = function (v, min, max) { return Math.max(min, Math.min(max, v)); };
  const names = [];
  for (let i = 0; i < 25; i++) { names.push(boys[i], girls[i]); }

  state.students = names.map(function (name, i) {
    // 用三条均匀分布近似正态，生成有高有低、带学科差异的成绩
    const z = (rnd(i * 3 + 1) + rnd(i * 3 + 2) + rnd(i * 3 + 3) - 1.5) * 2.0;
    const chinese = Math.round(clamp(76 + 9 * z + (rnd(i + 11) - 0.5) * 8, 35, 100));
    const math = Math.round(clamp(74 + 12 * z + (rnd(i + 23) - 0.5) * 12, 30, 100));
    const english = Math.round(clamp(78 + 10 * z + (rnd(i + 37) - 0.5) * 8, 35, 100));
    return {
      no: i + 1,
      name: name,
      scores: { '语文': chinese, '数学': math, '英语': english, '总分': chinese + math + english }
    };
  });
  state.scoreCols = cols;
  state.analyzeColId = '总分';
  state.fileName = '四年级2班_期中考试成绩.xlsx';
  state.thresholds = [
    { id: 't_a', name: '优秀', min: 270, color: DEFAULT_THRESHOLD_PALETTE[0] },
    { id: 't_b', name: '良好', min: 240, color: DEFAULT_THRESHOLD_PALETTE[1] },
    { id: 't_c', name: '中等', min: 210, color: DEFAULT_THRESHOLD_PALETTE[2] },
    { id: 't_d', name: '及格', min: 180, color: DEFAULT_THRESHOLD_PALETTE[3] },
  ];
  state.failName = '不及格';
  clampThresholds();
  syncThresholdInputs();
  renderAll();
}

/* ---------- 渲染：9 张指标卡 ---------- */
function renderStatCards() {
  const s = computeStats();
  const lines = s.lines || {};
  // 通用化：及格/优良/优秀 名与线直接从 state.thresholds（已降序）的最后/倒数第二/第一个 tier 取
  const tiersDesc = state.thresholds.slice().sort((x, y) => y.min - x.min);
  const excTier  = tiersDesc[0];            // 最高档 → 优秀
  const goodTier = tiersDesc[1] || excTier; // 倒数第二（如果只有 1 档则退化为最高档）→ 优良
  const passTier = tiersDesc[tiersDesc.length - 1] || excTier; // 最低线以上 → 及格
  const subTxt = s.valid
    ? `(≥${passTier.min} ${passTier.name}) · 优秀 ${pct(s.excCnt, s.scored)} · 优良 ${pct(s.goodCnt, s.scored)}`
    : '';

  // ===== 聚焦学生：计算 9 张卡各自的对照文案 =====
  const focused = getFocusedStudent();
  const fScore = getFocusedScore();     // number | null
  const fRank  = getFocusedRank();      // number | null (1-based, same-score tied)
  const fGrade = getFocusedGrade();     // {key,name,color} | null
  const fPerc  = getFocusedPercentile();// number 0~100 | null
  let focusHtml = {}; // key 是 9 张卡的 lbl，value 是要附在 .sub 下面的 html
  if (focused && fScore != null) {
    const diffMean = s.valid ? (fScore - s.mean) : null;
    const signed = (n, digits=1, suffix='') => {
      if (n == null || Number.isNaN(n)) return '';
      const v = Number(n).toFixed(digits);
      if (n > 0) return `+${v}${suffix}`;
      if (n < 0) return `${v}${suffix}`;
      return `0${suffix}`;
    };
    const pctStr = (fPerc == null) ? '' : `超过全班 ${fPerc.toFixed(1)}%`;
    const rankStr = (fRank == null) ? '' : `排名第 ${fRank}${s.scored ? ` / 共 ${s.scored}` : ''}`;
    const gradeStr = fGrade ? `${fGrade.name} 档` : '';
    focusHtml = {
      '总人数':   `<span class="gc-focus-row"><b>💠 ${focused.name}</b>（号数 ${focused.no}）${gradeStr ? ' · '+gradeStr : ''}</span>`,
      '实考人数': `<span class="gc-focus-row">💠 ${rankStr} · ${pctStr}</span>`,
      '缺考人数': `<span class="gc-focus-row">💠 ${focused.name}：${fScore == null ? '缺考' : '有成绩'}</span>`,
      '最高分':   `<span class="gc-focus-row">💠 分数 ${fScore}${s.valid && fScore === s.max ? ' · 就是最高分 ✓' : (s.valid ? ' · 距最高 ' + signed(s.max - fScore, 0, ' 分') : '')}</span>`,
      '最低分':   `<span class="gc-focus-row">💠 ${s.valid && fScore === s.min ? '就是最低分' : (s.valid ? '高于最低 ' + signed(fScore - s.min, 0, ' 分') : '')}</span>`,
      '平均分':   `<span class="gc-focus-row">💠 ${s.valid ? '距均分 ' + signed(diffMean, 1, ' 分') : ''}</span>`,
      '中位数':   `<span class="gc-focus-row">💠 ${s.valid ? (fScore >= s.median ? '≥ 中位数 · 中上' : '< 中位数 · 中下') : ''}</span>`,
      '标准差':   `<span class="gc-focus-row">💠 ${s.valid && s.std != null ? (Math.abs(fScore - s.mean) <= s.std ? '在均分 ±1σ 内' : Math.abs(fScore - s.mean) <= 2*s.std ? '在均分 ±2σ 内' : '偏离均分较多') : ''}</span>`,
      '及格率':   `<span class="gc-focus-row">💠 等级：${fGrade ? `<span style="color:${fGrade.color};font-weight:600;">${fGrade.name}</span>` : '—'}${fGrade && fGrade.key !== FAIL_TIER.id ? ` · 已达 ${passTier.name} 线 ✓` : (fGrade && fGrade.key === FAIL_TIER.id ? ' · 未达及格线' : '')}</span>`,
    };
  }

  const cards = [
    { lbl:'平均分',   val: s.valid ? rnd(s.mean, 1) : '-', sub: '分析列：' + (state.analyzeColId || '—'), type:'ex' },
    { lbl:'及格率',   val: s.valid ? pct(s.passCnt, s.scored) : '-', sub: `≥${passTier.min} ${passTier.name}`, type:'ex' },
    { lbl:'优秀率',   val: s.valid ? pct(s.excCnt, s.scored) : '-', sub: `≥${excTier.min} ${excTier.name}`, type:'hi' },
    { lbl:'不及格率', val: s.valid ? pct(s.scored - s.passCnt, s.scored) : '-', sub: `<${passTier.min} 分`, type:'lo' },
    { lbl:'最高分',   val: s.valid ? s.max : '-', sub: '', type:'hi' },
    { lbl:'最低分',   val: s.valid ? s.min : '-', sub: '', type:'lo' },
  ];
  document.getElementById('gcStatCards').innerHTML = cards.map(c => `
    <div class="gc-stat ${c.type ? 'type-' + c.type : ''}">
      <div class="lbl">${c.lbl}</div>
      <div class="val">${c.val}</div>
      <div class="sub">${c.sub || '&nbsp;'}</div>
    </div>`).join('');

  const more = document.getElementById('gcMoreStats');
  if (more) {
    more.innerHTML = s.valid
      ? `实考 <b>${s.scored}</b> · 缺考 <b>${s.missing}</b> · 中位数 <b>${rnd(s.median,1)}</b> · 标准差 <b>${rnd(s.std,2)}</b> · 优良率 <b>${pct(s.goodCnt, s.scored)}</b>`
      : '暂无数据，先导入成绩表或加载示例。';
  }
}

/* ---------- 渲染：等级柱图 ---------- */
function renderBarChart() {
  const cnt = computeGradeCounts();
  const segs = gradeRanges();
  const total = segs.reduce((a,s)=>a+cnt[s.key],0);
  const max = Math.max(1, ...segs.map(s => cnt[s.key]));

  // 聚焦学生 → 找对应 seg.key
  const focused = getFocusedStudent();
  const fScore = getFocusedScore();
  const fGrade = getFocusedGrade();
  const fRank  = getFocusedRank();
  const fPerc  = getFocusedPercentile();    // 超过全班百分之几
  const fKey = fGrade ? fGrade.key : null;

  // 算"升到下一档还差多少分"（如果已经是最高档就显示"已是最高档"）
  const nextGap = (() => {
    if (fScore == null || !fGrade) return null;
    const keys = segs.map(s => s.key);
    const idx = keys.indexOf(fKey);
    // 档位在 gradeRanges 里顺序 = 从高分档 -> 低分档（特优 -> 优 -> ... -> 不及格）
    // 高分档 idx=0（最好），idx 越大越低
    if (idx <= 0) return { best: true, text: '已是最高档 🎉', delta: null };
    // 上一档（更好）的 seg.min 就是本档要越过的门槛分
    const up = segs[idx - 1];
    if (!up || typeof up.min !== 'number') return null;
    const delta = Math.max(0, up.min - fScore);
    return { best: false, text: delta === 0 ? `刚好达线「${up.name}」` : `到「${up.name}」还差 ${delta} 分`, delta };
  })();

  const html = `
    <div class="gc-bar">
      ${segs.map(s => {
        const n = cnt[s.key];
        const hPct = Math.max(3, Math.round(n / max * 100 * 0.86));
        const isFocus = focused && fKey === s.key;
        let focusLabel = '';
        if (isFocus && focused && fScore != null) {
          const percTxt = fPerc != null
            ? `<span>超 ${(fPerc).toFixed(0)}% 同学</span>`
            : '';
          const rankTxt = fRank != null ? `<span>班级第 ${fRank}/${total || '—'} 名</span>` : '';
          const gradeTxt = fGrade ? `<span>等级「<b style="color:${fGrade.color}">${fGrade.name}</b>」</span>` : '';
          const gapTxt = nextGap ? `<span>${nextGap.text}</span>` : '';
          focusLabel = `
          <div class="gc-bar-focus-tag" role="note" aria-label="${focused.name} 的班级位次">
            <div class="gc-focus-head">
              <span class="gc-focus-name">💠 <b>${focused.name}</b>（学号 ${String(focused.no).replace(/\s/g,'')}）</span>
              <span class="gc-focus-score">${Number.isInteger(fScore) ? fScore : fScore.toFixed(1)} 分</span>
            </div>
            <div class="gc-focus-sub">${[rankTxt, gradeTxt, percTxt, gapTxt].filter(Boolean).join('')}</div>
          </div>`;
        }
        const focusCls = isFocus ? ' gc-bar-col--focus' : '';
        const focusOutline = isFocus
          ? 'outline:2px solid #1e5a5e;outline-offset:1px;border-radius:inherit;'
          : '';
        return `
        <div class="gc-bar-col${focusCls}">
          ${focusLabel}
          <div class="gc-bar-rect" data-count="${n} 人（${total ? Math.round(n/total*1000)/10 : 0}%）" style="height:${hPct}%;background:${s.color};${focusOutline}"></div>
          <div class="gc-bar-name">${isFocus ? '💠 ' : ''}${s.name}</div>
          <div class="gc-bar-range">${s.seg} 分</div>
        </div>`;
      }).join('')}
    </div>`;
  document.getElementById('gcBarWrap').innerHTML = html;

  // ── 兜底：💠 聚焦卡片在极左 / 极右列时，translateX(-50%) 会把卡片推出 gc-bar 容器外。
  //    我们把它水平拉回到容器内（保持 2px 安全 padding），保证左右竖线 & 圆角 4 个都完整可见。
  //    这是「用户要求的『任何情况都要有完整 4 条边框线』」规范的最后一道闸门。
  (function clampFocusTag() {
    const tag = document.querySelector('.gc-bar-focus-tag');
    if (!tag) return;
    const host = tag.closest('.gc-bar');
    if (!host) return;
    const tagRect = tag.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const pad = 2;   // 留 2px 视觉 buffer，不贴死父容器线
    let dx = 0;
    if (tagRect.left < hostRect.left + pad)      dx += (hostRect.left + pad - tagRect.left);
    if (tagRect.right > hostRect.right - pad)    dx -= (tagRect.right - (hostRect.right - pad));
    if (dx !== 0) {
      // 保持"菱形指示器仍在柱列中央"——给卡片整体位移 dx，再用相对偏移给菱形反向调 dx 指回柱子
      tag.style.transform = `translateX(calc(-50% + ${dx}px))`;
      // 菱形通过 after 伪元素的 translate 再"反向补偿 dx"，让它仍旧指向柱列中心
      tag.style.setProperty('--fdx', `${-dx}px`);
    } else {
      tag.style.transform = 'translateX(-50%)';
      tag.style.setProperty('--fdx', '0px');
    }
  })();
}

/* ---------- 渲染：等级饼图（SVG） ---------- */
function polarToCartesian(cx, cy, r, angleDeg) {
  const a = (angleDeg - 90) * Math.PI / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}
function describeArc(cx, cy, r, startDeg, endDeg) {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArcFlag = (endDeg - startDeg) <= 180 ? 0 : 1;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
}
function renderPieChart() {
  const cnt = computeGradeCounts();
  const segs = gradeRanges();
  const total = segs.reduce((a,s)=>a+cnt[s.key],0);
  const wrap = document.getElementById('gcPieWrap');
  // 新的栅格化布局：左SVG饼（+中心实考人数）/ 右 N 行带数值和占比的图例
  wrap.setAttribute('data-pie-body', '');
  if (!total) {
    wrap.removeAttribute('data-pie-body');
    wrap.innerHTML = `<div style="padding:14px;text-align:center;color:var(--text-muted);font-size:13px;">暂无实考数据，无法绘制等级饼图</div>`;
    return;
  }
  const cx = 100, cy = 100, r = 84, rInner = 52;
  // 聚焦学生：找对应 seg，并计算该 seg 的"中心方向"以弹出扇区
  const focused = getFocusedStudent();
  const fGrade = getFocusedGrade();
  const fKey = fGrade ? fGrade.key : null;
  const fScore = getFocusedScore();
  const fPerc = getFocusedPercentile();
  const fRank = getFocusedRank();   // 浮标文字用到（"班级第X名"）
  // 先过一遍：记录每段 [start, end] 和是否 focus
  let acc = 0;
  const segAngles = segs.map(s => {
    const n = cnt[s.key];
    const start = acc / total * 360;
    acc += n;
    const end = acc / total * 360;
    return { s, n, start, end, isFocus: focused && fKey === s.key, mid: (start + end) / 2 };
  });
  const focusInfo = segAngles.find(x => x.isFocus);
  // 弹出方向偏移：沿该段"中心角度"往外推 10px
  let dx = 0, dy = 0;
  if (focusInfo) {
    const rad = (focusInfo.mid - 90) * Math.PI / 180;
    dx = Math.cos(rad) * 10;
    dy = Math.sin(rad) * 10;
  }
  const paths = segAngles.map(x => {
    const { s, n, start, end, isFocus } = x;
    if (n === 0) return '';
    const shift = isFocus ? [dx, dy] : [0, 0];
    // 用 g transform 平移，同时描边加深（外圈 3px 主色）
    if (n === total) {
      const strokeW = r - rInner;
      return `<g transform="translate(${shift[0]} ${shift[1]})">
        <circle cx="${cx}" cy="${cy}" r="${(r+rInner)/2}" fill="none" stroke="${s.color}" stroke-width="${strokeW}"></circle>
        ${isFocus ? `<circle cx="${cx}" cy="${cy}" r="${r+2}" fill="none" stroke="#1e5a5e" stroke-width="2"></circle>` : ''}
      </g>`;
    }
    const outer = describeArc(cx, cy, r, start, end);
    const inner = describeArc(cx, cy, rInner, start, end);
    return `<g transform="translate(${shift[0]} ${shift[1]})">
      <path d="${outer}" fill="${s.color}" opacity=".94" ${isFocus ? 'stroke="#1e5a5e" stroke-width="2" stroke-linejoin="round"' : ''}></path>
      <path d="${inner}" fill="#ffffff"></path>
    </g>`;
  }).join('');
  // "你在这里 💠"浮标位置：沿该段中心方向推出饼外，指引线 + 气泡矩形 + 两行文字
  let floatTag = '';
  if (focusInfo && focused && fScore != null) {
    const rad = (focusInfo.mid - 90) * Math.PI / 180;
    const cosR = Math.cos(rad), sinR = Math.sin(rad);
    // 扇区圆周上的起点（饼外边界 r 处）
    const p1x = cx + r * cosR, p1y = cy + r * sinR;
    // 从圆周向外拉 6px 的"短柄起点"
    const p2x = cx + (r + 6) * cosR, p2y = cy + (r + 6) * sinR;
    // 文本对齐方向：右半边标签在右，文字 start 对齐；左半边反之
    const rightSide = cosR >= 0;

    // 两行文字字号（用户明确反馈：⑤聚焦浮标字太小看不清）
    const HEAD_FS = 16;   // 原 12.5 → +3.5
    const SUB_FS  = 14;   // 原 11   → +3
    const rankTotal = (() => { const { scored } = computeStats(); return scored || total || 0; })();
    const headText = `💠 ${focused.name}（学号 ${String(focused.no).replace(/\s/g,'')}）· ${Number.isInteger(fScore)?fScore:fScore.toFixed(1)}分`;
    const subParts = [];
    if (fRank != null) subParts.push(`班级第${fRank}/${rankTotal}名`);
    if (fGrade) subParts.push(fGrade.name);
    if (fPerc != null) subParts.push(`超 ${fPerc.toFixed(0)}% 同学`);
    const subText = subParts.join(' · ');

    // 估算行宽（中文按 HEAD_FS 估，英文/数字按 75%；字变宽 → rectW 一并变大才不冲框）
    const headAvgW = HEAD_FS * 0.96;  // 约 15.4 px / 汉字（含 emoji 预留）
    const subAvgW  = SUB_FS  * 0.96;  // 约 13.4 px / 汉字
    const headPerChar = c => (/[\u4e00-\u9fa5]/.test(c) ? headAvgW : headAvgW * 0.62);
    const subPerChar  = c => (/[\u4e00-\u9fa5]/.test(c) ? subAvgW  : subAvgW  * 0.62);
    // emoji 💠 单独按 1 个汉字宽估算
    const headW = Math.max(180, [...headText].reduce((a,c)=> a + (c==='💠'?headAvgW:headPerChar(c)), HEAD_FS));
    const subW  = Math.max(180, [...subText ].reduce((a,c)=> a + subPerChar(c), SUB_FS ));
    // padding 左右各 11（原 8 太小），上下两行：text1(headFS) + 行间距 6 + text2(subFS)
    const rectW = Math.max(220, Math.min(320, Math.max(headW, subW) + 22));
    const rectH = HEAD_FS + 8 + SUB_FS + 14;  // ~ 行顶距 headFS+8 + subFS + 底 padding → ≈ 52

    // 气泡中心的 X：右方正 cos 时，气泡在饼右边 rectW/2 再 + 8 gap；左方反之
    const gap = 16;  // 字号变大 → 饼外缘与气泡间距离也同步松 2px，引导线不挤
    // viewBox 内可绘制区域：饼 g 在 <g transform="translate(130 20)"> 内，中心=(cx+130, cy+20)=(230,120)，viewBox 大小 420×260。
    // 换算回 g 内部坐标（-130..290 x，-20..240 y）后，给气泡 rect 留 12px 的安全 padding，保证不贴边。
    const SAFE_PAD = 12;
    const MIN_X_INSIDE_G = -130 + SAFE_PAD;     // 左边允许 rectX 最小值（=-118）
    const MAX_X_INSIDE_G = 290 - rectW - SAFE_PAD; // 右边允许 rectX 最大值（= 290 - w - 12）
    const MIN_Y_INSIDE_G = -20 + SAFE_PAD;
    const MAX_Y_INSIDE_G = 240 - rectH - SAFE_PAD;

    const bendX = cx + (r + 20) * cosR;             // 字号变大 → 拐点离饼再多 2px 引导
    let bubbleCx = rightSide
      ? Math.max(cx + (r + 20) + gap + rectW/2, bendX + gap + rectW/2)
      : Math.min(cx - (r + 20) - gap - rectW/2, bendX - gap - rectW/2);
    let bubbleCy = cy + (r + 12) * sinR;
    let rectX = bubbleCx - rectW / 2;
    let rectY = bubbleCy - rectH / 2;
    if (rectX < MIN_X_INSIDE_G) { rectX = MIN_X_INSIDE_G; bubbleCx = rectX + rectW / 2; }
    if (rectX > MAX_X_INSIDE_G) { rectX = MAX_X_INSIDE_G; bubbleCx = rectX + rectW / 2; }
    if (rectY < MIN_Y_INSIDE_G) { rectY = MIN_Y_INSIDE_G; bubbleCy = rectY + rectH / 2; }
    if (rectY > MAX_Y_INSIDE_G) { rectY = MAX_Y_INSIDE_G; bubbleCy = rectY + rectH / 2; }

    // 折线：P1（饼边）→ P2（柄）→ P3（气泡边同一 X）→ P4（气泡边 Y 中点）
    const p3x = rightSide ? rectX : (rectX + rectW);
    const p3y = p2y;
    const p4x = p3x;
    const p4y = bubbleCy;

    const linePath = `M ${p1x} ${p1y} L ${p2x} ${p2y} L ${p3x} ${p3y} L ${p4x} ${p4y}`;
    const textAnchor = rightSide ? 'start' : 'end';
    const textX = rightSide ? rectX + 11 : (rectX + rectW - 11);
    // 两行文字在 rect 内垂直居中：text y 用 baseline 中心算，HEAD_FS=16 时 basline≈1/3 从顶，+6 居中
    const textY1 = rectY + Math.round((rectH - (HEAD_FS + 4 + SUB_FS)) / 2) + HEAD_FS - 2;
    const textY2 = textY1 + SUB_FS + 4;

    const colorStroke = fGrade ? fGrade.color : '#1e5a5e';
    floatTag = `
      <!-- 指引线：圆角折线段 + 气泡入口小圆点 -->
      <path d="${linePath}" fill="none" stroke="${colorStroke}" stroke-width="1.6"
            stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="0" opacity="0.92"></path>
      <circle cx="${p4x}" cy="${p4y}" r="2.6" fill="${colorStroke}"></circle>
      <!-- 气泡矩形（白底 + 同色描边），rx/ry 与字号同步放大到 11 -->
      <g>
        <rect x="${rectX}" y="${rectY}" width="${rectW}" height="${rectH}" rx="11" ry="11"
              fill="#ffffff" stroke="${colorStroke}" stroke-width="1.8"
              style="filter: drop-shadow(0 4px 10px rgba(30,90,94,0.16));"></rect>
        <text x="${textX}" y="${textY1}" font-size="${HEAD_FS}" font-weight="800" fill="${colorStroke}" text-anchor="${textAnchor}" style="font-family:-apple-system, \"PingFang SC\", \"Microsoft YaHei\", \"Helvetica Neue\", Arial, sans-serif;">${headText}</text>
        <text x="${textX}" y="${textY2}" font-size="${SUB_FS}" font-weight="600" fill="#2f6a6e" text-anchor="${textAnchor}" style="font-family:-apple-system, \"PingFang SC\", \"Microsoft YaHei\", \"Helvetica Neue\", Arial, sans-serif;">${subText}</text>
      </g>
    `;
  }
  const legend = segs.map(s => {
    const n = cnt[s.key];
    const isFocus = focused && fKey === s.key;
    const pctV = total ? (n / total * 100).toFixed(1) + '%' : '0%';
    const pctScored = (() => {
      const scored = (state.students || []).filter(st => {
        const v = (st.scores || {})[state.analyzeColId];
        return typeof v === 'number' && Number.isFinite(v);
      }).length;
      if (!scored) return '-';
      return (n / scored * 100).toFixed(1) + '%';
    })();
    const focusDot = isFocus ? '💠 ' : '';
    const focusCls = isFocus ? ' pie-legend-row--focus' : '';
    return `<div class="pie-legend-row${focusCls}">
      <div class="seg-label">
        <i class="gc-seg-dot" style="background:${s.color};${isFocus ? 'outline:2px solid #1e5a5e;outline-offset:1px;' : ''}"></i>
        <span class="seg-name">${focusDot}${s.name}</span>
        <span class="seg-range">${s.seg}</span>
      </div>
      <div class="seg-num">
        <b>${n}</b><small>占比 ${pctV} · 参考 ${pctScored}</small>
      </div>
    </div>`;
  }).join('');
  // viewBox 扩到 420×260（饼+浮标都不切），饼 g 的平移把圆心放在 (130+100, 20+100)=(230, 120)：左右各留 ~130/50 给浮标 + 左侧 130 空间
  wrap.innerHTML = `
    <div class="gc-pie-svg-wrap">
      <svg viewBox="0 0 420 260" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <g transform="translate(130 20)">
          ${paths}
          <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#ffffff"></circle>
        </g>
        <g transform="translate(130 20)">
          ${floatTag}
        </g>
      </svg>
      <div class="gc-pie-center">
        <div class="num">${total}</div>
        <div class="lbl">实考总人数</div>
      </div>
    </div>
    <div class="gc-pie-legend">${legend}</div>
  `;
}


/* ---------- 渲染：聚焦学生个人分析面板（柱图下方空白区） ----------
   聚焦某同学后：
   · 左侧：各科成绩条（含颜色、班级均分竖线、超/低于均分 ±X 分着色）
   · 右侧：班级位次 3 小卡（排名/百分位/同等级人数） + 差分行（升到下一档/距优良及格线差多少）
   未聚焦：显示「💡 请在上方"查找学生"输入学号/姓名，聚焦后这里显示专属的分数分析 + 班级位次」占位指引。
*/
function renderFocusedStudentPanel() {
  const host = document.getElementById('gcFocusedStudentPanel');
  if (!host) return;
  const focused = getFocusedStudent();
  const fScore = getFocusedScore();
  const fGrade = getFocusedGrade();
  const fRank  = getFocusedRank();
  const fPerc  = getFocusedPercentile();

  if (!focused || fScore == null) {
    host.innerHTML = `
      <div class="gc-empty-focus">
        💡 请使用上方 <b>🔍 查找学生</b>，输入学号或全名（如"小明"）定位到该同学，
        这里会自动显示 <b>个人分数分析</b> 与 <b>班级位次分析</b>，包含各科相对均分的强弱项、在全班的百分位、距上一等级还差几分。
      </div>`;
    return;
  }

  const stats = computeStats();
  const segs  = gradeRanges();
  const fKey  = fGrade ? fGrade.key : null;
  const fIdx  = fKey ? segs.findIndex(s => s.key === fKey) : -1;
  const total = segs.reduce((a, s) => a + (computeGradeCounts()[s.key] || 0), 0);

  // 头部：姓名 / 学号徽章 / 等级药丸 / 分析分 · 排名 · 超X%
  const gradeChip = fGrade
    ? `<span class="chip-grade" style="background:${fGrade.color};">${fGrade.name}</span>`
    : '';
  const headMeta = [
    fRank != null && stats.scored ? `<span>班级排名 <b>${fRank}</b> / ${stats.scored}</span>` : '',
    fPerc != null ? `<span>超过 <b>${fPerc.toFixed(0)}%</b> 的同学</span>` : '',
    stats.scored ? `<span>分析列 <b>${state.analyzeColId || '—'}</b> 分 <b>${Number.isInteger(fScore)?fScore:fScore.toFixed(1)}</b></span>` : '',
  ].filter(Boolean).join('');

  // 左：各科分数条
  const cols = state.scoreCols || [];
  // 找出所有分数列的最大值（用于 bar 宽度归一化，不是 100 分制时也好看）
  const rangeMax = Math.max(100, ...cols.map(c => {
    const st = perColStats(c.id);
    return st ? Math.max(st.max || 0, 100) : 100;
  }));
  const subjList = cols.map(c => {
    const v = num0((focused.scores || {})[c.id]);
    const st = perColStats(c.id);
    const mean = st ? st.mean : null;
    const pctW = (v != null) ? Math.max(2, Math.min(100, (v / rangeMax) * 100)) : 0;
    const avgPct = (mean != null) ? Math.max(0, Math.min(100, (mean / rangeMax) * 100)) : -1;
    const color = c.isAnalyze ? (fGrade ? fGrade.color : '#1e5a5e') : '#1e5a5e';
    let deltaCls = '', deltaTxt = '';
    if (v != null && mean != null) {
      const d = v - mean;
      if (Math.abs(d) >= 0.05) {
        deltaCls = d > 0 ? 'delta-pos' : 'delta-neg';
        deltaTxt = (d > 0 ? '高 ' : '低 ') + (Number.isInteger(d) ? d : d.toFixed(1)) + ' 分';
      } else {
        deltaTxt = '与均分持平';
      }
    }
    const labelClass = 'gc-subj__name' + (c.isAnalyze ? ' is-analyze' : '');
    return `
      <div class="gc-subj">
        <div class="${labelClass}" title="${c.label}${c.isAnalyze?'（当前分析列 ★）':''}">${c.label}</div>
        <div class="gc-subj__bar" title="${st?`班级均分 ${Number.isInteger(mean)?mean:mean?.toFixed(1)??'—'}`:'暂无数据'}">
          ${v!=null?`<div class="fill" style="width:${pctW}%;background:${color};"></div>`:''}
          ${avgPct>=0?`<div class="avg-mark" style="left:${avgPct}%;"></div>`:''}
        </div>
        <div class="gc-subj__score ${deltaCls}">
          ${v==null?'—':(Number.isInteger(v)?v:v.toFixed(1))}
          <small>${st?`均${Number.isInteger(mean)?mean:mean.toFixed(1)}${deltaTxt?' · '+deltaTxt:''}`:'—'}</small>
        </div>
      </div>`;
  }).join('');

  // 右：位次 3 卡 + 差分行
  const rankTotal = stats.scored || total || 0;
  const sameTierCnt = fKey ? (computeGradeCounts()[fKey] || 0) : 0;
  const belowCnt = fPerc != null && stats.scored ? Math.min(stats.scored, Math.round(fPerc / 100 * stats.scored)) : 0;
  const aboveCnt = fRank != null ? Math.max(0, fRank - 1) : 0;

  const cards = [
    { num: fRank != null && rankTotal ? `${fRank}/${rankTotal}` : '—',
      lbl: '班级位次',
      cls: fRank != null && fRank <= Math.ceil(rankTotal * 0.2) ? 'high' : (fRank != null && fRank >= rankTotal * 0.8 ? 'tight' : '') },
    { num: fPerc != null ? `超 ${fPerc.toFixed(0)}%` : '—',
      lbl: `领先 ${belowCnt} 人 / 落后 ${aboveCnt} 人`,
      cls: fPerc != null && fPerc >= 80 ? 'high' : (fPerc != null && fPerc <= 20 ? 'tight' : '') },
    { num: sameTierCnt ? `${sameTierCnt}人` : '—',
      lbl: fGrade ? `同属「${fGrade.name}」` : '同等级',
      cls: '' },
  ].map(c => `<div class="gc-rank-card${c.cls?' '+c.cls:''}"><div class="num">${c.num}</div><div class="lbl">${c.lbl}</div></div>`).join('');

  // 差分：升到上一档差多少分；若不及格/刚及格/优秀，显示到"及格/优良/优秀门槛线"还需多少分
  const gaps = [];
  if (fScore != null && stats.lines) {
    const L = stats.lines;
    if (L.pass  != null && fScore < L.pass)  gaps.push({ label: '及格线', val: L.pass  - fScore, good:false });
    if (L.good  != null && fScore < L.good && fScore >= (L.pass ?? -Infinity)) gaps.push({ label: '优良线', val: L.good - fScore, good:false });
    if (L.exc   != null && fScore < L.exc  && fScore >= (L.good ?? L.pass ?? -Infinity)) gaps.push({ label: '优秀线', val: L.exc - fScore, good:false });
  }
  if (fIdx > 0) {
    const up = segs[fIdx - 1];
    if (up && typeof up.min === 'number' && fScore < up.min) {
      gaps.push({ label: `「${up.name}」门槛`, val: up.min - fScore, good:false });
    }
  }
  // 已是最高档，做一条"恭喜领先 N 人"绿色差分
  let gapHtml = '';
  if (fIdx === 0 && fScore != null) {
    gapHtml = `<div class="gc-gap-row pos">✅ 你已在 <b>最高档「${segs[0]?.name ?? ''}」</b>，距 <b>班级最高分 ${stats.max ?? '—'} 分</b> 还差 <b>${(stats.max ?? 0) - fScore} 分</b>，再冲一冲拿第一！</div>`;
  } else if (gaps.length) {
    const sorted = gaps.slice().sort((a,b)=> a.val - b.val);
    const near = sorted[0];
    const rest = sorted.slice(1).map(g => `到${g.label}还需 <b>${g.val}</b> 分`).join('；');
    gapHtml = `<div class="gc-gap-row">🎯 再 <b>${near.val} 分</b> 跨过${near.label}${rest?`（${rest}）`:''}，下一步就升级啦！</div>`;
  }

  host.innerHTML = `
    <div class="gc-focus-panel" role="region" aria-label="聚焦学生个人分析">
      <div class="gc-focus-panel__head">
        <div class="gc-focus-panel__id">
          💠 <b style="font-size:15px;">${focused.name}</b>
          <span class="badge-no">学号 ${String(focused.no).replace(/\s/g,'')}</span>
          ${gradeChip}
        </div>
        <div class="gc-focus-panel__meta">${headMeta}</div>
      </div>
      <div class="gc-focus-panel__body">
        <div>
          <h4>📈 个人各科与班级均分对比</h4>
          <div class="gc-subject-list">${subjList || '<div style="font-size:12px;color:var(--text-muted);">暂无可展示的分数列</div>'}</div>
        </div>
        <div>
          <h4>🏆 班级位次 &amp; 升级距离</h4>
          <div class="gc-rank-grid">${cards}</div>
          ${gapHtml}
        </div>
      </div>
    </div>`;
}

/* ---------- 渲染：等级汇总表 ---------- */
function renderSummaryTable() {
  const cnt = computeGradeCounts();
  const segs = gradeRanges();
  const total = segs.reduce((a,s)=>a+cnt[s.key],0);
  const s = computeStats();
  const tiersDesc = state.thresholds.slice().sort((x, y) => y.min - x.min);
  const excTier  = tiersDesc[0];
  const goodTier = tiersDesc[1] || excTier;
  const passTier = tiersDesc[tiersDesc.length - 1] || excTier;

  // 聚焦学生
  const focused = getFocusedStudent();
  const fScore = getFocusedScore();
  const fRank  = getFocusedRank();
  const fGrade = getFocusedGrade();
  const fPerc  = getFocusedPercentile();
  const fKey = fGrade ? fGrade.key : null;

  const body = segs.map(seg => {
    const n = cnt[seg.key];
    const isFocus = focused && fKey === seg.key;
    const focusCls = isFocus ? ' class="gc-seg-row--focus"' : '';
    const focusMark = isFocus ? '💠 ' : '';
    return `<tr${focusCls}>
      <td><span class="seg-chip" style="${isFocus ? 'outline:2px solid #1e5a5e;outline-offset:1px;' : ''}"><i class="gc-seg-dot" style="background:${seg.color};"></i>${focusMark}${seg.name} ${seg.seg}分</span></td>
      <td class="${n===0?'zero-cell':''}">${n}</td>
      <td class="${n===0?'zero-cell':''}">${total ? (n/total*100).toFixed(1) + '%' : '-'}</td>
      <td class="${n===0?'zero-cell':''}">${s.scored ? (n/s.scored*100).toFixed(1) + '%' : '-'}</td>
    </tr>`;
  }).join('');
  // 合计前插一行：聚焦学生个人对照
  let focusRow = '';
  if (focused && fScore != null) {
    const color = fGrade ? fGrade.color : 'var(--text-secondary)';
    const name  = fGrade ? `<span style="color:${color};font-weight:600;">${fGrade.name}</span>` : '—';
    const percTxt = fPerc != null ? `超过全班 <b>${fPerc.toFixed(1)}%</b>` : '';
    const rankTxt = fRank != null ? (s.scored ? `排名 <b>第 ${fRank}/${s.scored}</b>` : `排名 <b>${fRank}</b>`) : '';
    focusRow = `<tr class="gc-summary-focus-row">
      <td colspan="4" style="padding:10px 14px;background:rgba(30,90,94,0.06);border-top:1.5px dashed #1e5a5e;border-bottom:1.5px dashed #1e5a5e;">
        💠 <b>${focused.name}</b>（号数 ${focused.no}）· 总分 <b>${fScore}</b> 分 · ${rankTxt}${rankTxt && percTxt ? ' · ' : ''}${percTxt} · 处于 ${name} 档
      </td>
    </tr>`;
  }
  const foot = `<tfoot><tr>
    <td>合计 / 参考</td>
    <td>${total}</td>
    <td>${total ? '100.0%' : '-'}</td>
    <td>${s.scored ? '100.0%' : '-'}</td>
  </tr></tfoot>`;
  const passRateTxt = s.valid ? `${(s.passRate*100).toFixed(1)}%` : '-';
  const goodRateTxt = s.valid ? `${(s.goodRate*100).toFixed(1)}%` : '-';
  const excRateTxt  = s.valid ? `${(s.excellentRate*100).toFixed(1)}%` : '-';
  document.getElementById('gcSummaryTableWrap').innerHTML = `
    <table class="gc-summary-table">
      <thead><tr>
        <th>等级（区间）</th><th>人数</th><th>占比（总人数）</th><th>占比（参考）</th>
      </tr></thead>
      <tbody>${body}${focusRow}</tbody>
      ${foot}
    </table>
    <div style="margin-top:10px;padding:10px 12px;background:rgba(30,90,94,0.04);border-radius:8px;font-size:12px;color:var(--text-secondary);">
      <b>及格率</b>：${passRateTxt}（≥${passTier.min} ${passTier.name}）&nbsp;·&nbsp;
      <b>优良率</b>：${goodRateTxt}（≥${goodTier.min} ${goodTier.name}）&nbsp;·&nbsp;
      <b>优秀率</b>：${excRateTxt}（≥${excTier.min} ${excTier.name}）
    </div>`;
}

/* ---------- 渲染：按号数成绩表 + 列 hover 气泡 + 搜索命中 + 列头点击排序（升/降切换） ---------- */
/**
 * 按 state.tableSort 返回学生行"渲染顺序"的 {origIdx, student} 数组，
 * 不改动 state.students 本身（图表/排名/统计都基于 state.students 的号数序）。
 *   origIdx = 在 state.students 里的真实下标，保证 rankOf(idx) / 搜索命中 / 聚焦匹配全部精确。
 */
function getSortedRenderRows() {
  // 无排序 → 按号数升序（原始顺序，号数升序本来就是 import/loadDemo 时写入的顺序）
  const base = state.students.map((s, origIdx) => ({ origIdx, s }));
  const sort = state.tableSort;
  if (!sort) return base;

  const key = sort.key;
  const mul = sort.dir === 'desc' ? -1 : 1;

  const analyzeId = state.analyzeColId;
  // 等级排序的序：用户自定义等级（按 min 降序 = 高→低） 在前，FAIL_TIER（不及格/用户改名）在最后
  const tierOrder = new Map();
  const allTiers = allTiersWithFail(false);
  allTiers.forEach((t, i) => tierOrder.set(String(t.key), i));

  const cmp = (a, b) => {
    const A = a.s, B = b.s;
    let va = null, vb = null;
    switch (key) {
      case 'no': {
        va = A.no; vb = B.no;
        const na = Number(va), nb = Number(vb);
        if (Number.isFinite(na) && Number.isFinite(nb)) return (na - nb) * mul;
        return String(va).localeCompare(String(vb), 'zh-Hans-CN') * mul;
      }
      case 'name': {
        va = A.name || ''; vb = B.name || '';
        return String(va).localeCompare(String(vb), 'zh-Hans-CN', { sensitivity: 'variant' }) * mul;
      }
      case 'rank': {
        // 非分析列无 rank，全部视为同值 → 按号数稳序
        va = analyzeId ? rankOf(a.origIdx) : 0;
        vb = analyzeId ? rankOf(b.origIdx) : 0;
        return (va - vb) * mul;
      }
      case 'grade': {
        const aAv = (analyzeId && A.scores) ? num0(A.scores[analyzeId]) : null;
        const bAv = (analyzeId && B.scores) ? num0(B.scores[analyzeId]) : null;
        const gA = gradeOf(aAv);
        const gB = gradeOf(bAv);
        const oA = gA ? tierOrder.get(String(gA.key)) ?? -1 : 9999;
        const oB = gB ? tierOrder.get(String(gB.key)) ?? -1 : 9999;
        if (oA !== oB) return (oA - oB) * mul;
        // 同等级：按分数高低（不分升/降，按数值分从高到低 = 自然次序）
        return (num0(aAv ?? 0) - num0(bAv ?? 0));
      }
      default:
        if (String(key).startsWith('score:')) {
          const colId = String(key).slice(6);
          va = num0((A.scores || {})[colId]);
          vb = num0((B.scores || {})[colId]);
        } else return 0;
    }
    // 分数比较规则：缺分(缺/null) 永远排末尾（无论升序/降序），不参与数字排序
    const aMiss = va == null;
    const bMiss = vb == null;
    if (aMiss && bMiss) return 0;
    if (aMiss) return 1;   // 缺 → 最后
    if (bMiss) return -1;  // 有 → 前
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mul;
    return String(va).localeCompare(String(vb), 'zh-Hans-CN') * mul;
  };

  // 稳排序：同值按 origIdx（号数升序）兜底，避免抖动
  base.sort((a, b) => {
    const c = cmp(a, b);
    return c !== 0 ? c : (a.origIdx - b.origIdx);
  });
  return base;
}
/** 列头点击后的三态切换：没选→升序(asc)→降序(desc)→没选(按号数) */
function cycleTableSort(nextKey) {
  const cur = state.tableSort;
  if (!cur || cur.key !== nextKey) {
    // 换列 → 从升序开始
    state.tableSort = { key: nextKey, dir: 'asc' };
  } else if (cur.dir === 'asc') {
    state.tableSort = { key: nextKey, dir: 'desc' };
  } else {
    // desc → 回到默认（按号数升序，无箭头）
    state.tableSort = null;
  }
  renderTable();
}
function renderTable() {
  const meta = document.getElementById('gcTableMeta');
  if (!state.students.length) {
    meta.textContent = '请先导入数据';
    document.getElementById('gcTableWrap').innerHTML = `
      <div style="padding:32px;text-align:center;color:var(--text-muted);font-size:13px;">
        暂无数据：请点击上方「📥 选择文件」导入成绩表 Excel，或点「🔬 加载示例」直接看效果。
      </div>`;
    return;
  }
  const cols = state.scoreCols;
  const colBubbles = cols.map(c => {
    const st = perColStats(c.id);
    if (!st) return '';
    return `<div class="gc-col-bubble">
      最高：<b>${st.max}</b> · 最低：<b>${st.min}</b><br>
      均分：<b>${rnd(st.mean, 1)}</b> · 实考 <b>${st.scored}</b> / 缺考 <b>${st.missing}</b>
    </div>`;
  });
  const analyzeId = state.analyzeColId;
  const showGrade = !!analyzeId;

  // 排序状态：取当前 key/dir
  const curSort = state.tableSort;
  const arrowHtml = (key) => {
    if (!curSort || curSort.key !== key) return '';
    return `<span class="gc-sort-arrow gc-sort-arrow--${curSort.dir === 'desc' ? 'desc' : 'asc'}"></span>`;
  };
  const sortActiveAttr = (key) => (curSort && curSort.key === key) ? ' data-sort-active="true"' : '';

  const headThs = cols.map((c, idx) => {
    const key = `score:${c.id}`;
    return `
    <th class="gc-col-header gc-score-col ${c.isAnalyze ? 'is-analyze' : ''}"
        data-sort-key="${key}"${sortActiveAttr(key)}
        title="点击表头可排序（升序→降序→默认）${c.isAnalyze ? ' · 本列=当前分析列（用于图表与统计）' : ' · 该列不参与等级/指标，仅展示'}">
      ${c.label}${colBubbles[idx]}${arrowHtml(key)}
    </th>`;
  }).join('');

  const hits = state.search.hits;
  const hitSet = new Set(hits);
  const currentHitIdx = (hits.length && state.search.i >= 0) ? hits[state.search.i % hits.length] : -1;

  // 使用"渲染专用排序"数组（不修改 state.students 的原始号数序）
  const renderRows = getSortedRenderRows();

  const rowsHtml = renderRows.map(({ origIdx, s }) => {
    const hit = hitSet.has(origIdx);
    const cur = origIdx === currentHitIdx;
    const analyzeVal = (analyzeId && s.scores) ? num0(s.scores[analyzeId]) : null;
    const g = showGrade ? gradeOf(analyzeVal) : null;
    const isFocused = (() => {
      const fs = state.focusedStudent;
      if (!fs) return false;
      return String(fs.no) === String(s.no) && String(fs.name) === String(s.name);
    })();
    const tdCells = cols.map(c => {
      const v = num0((s.scores||{})[c.id]);
      if (v == null) return `<td class="gc-score-col missing gc-editable-cell" contenteditable="true" tabindex="0" spellcheck="false" data-field="score" data-col="${c.id}" data-orig-idx="${origIdx}" title="双击或直接输入可修改分数，回车保存，Esc取消">缺</td>`;
      let styleExtra = '';
      if (c.isAnalyze && g) {
        styleExtra = `color:${g.color};font-weight:600;`;
      }
      return `<td class="gc-score-col gc-editable-cell" contenteditable="true" tabindex="0" spellcheck="false" data-field="score" data-col="${c.id}" data-orig-idx="${origIdx}" title="双击或直接输入可修改分数，回车保存，Esc取消" ${styleExtra ? `style="${styleExtra}"` : ''}>${Number.isInteger(v) ? v : v.toFixed(1)}</td>`;
    }).join('');
    const gradeTd = showGrade
      ? `<td style="text-align:center;font-weight:600;">${g ? `<span style="color:${g.color};">${g.name}</span>` : '<span style="color:var(--text-muted);">—</span>'}</td>`
      : '';
    const rankTd = showGrade
      ? `<td style="text-align:right;color:var(--text-secondary);">${analyzeVal != null ? rankOf(origIdx) : '—'}</td>`
      : '';
    const hitRowClass = cur ? 'search-hit' : (hit ? 'search-hit-other' : '');
    const focusRowCls = isFocused ? ' focused-row' : '';
    return `<tr data-idx="${origIdx}" data-student-no="${s.no}" data-student-name="${s.name}" class="${hitRowClass}${focusRowCls}">
      <td class="gc-editable-cell" contenteditable="true" tabindex="0" spellcheck="false" data-field="no" data-orig-idx="${origIdx}" style="text-align:center;color:var(--primary-dark);font-weight:600;" title="直接输入可修改学号，回车保存，Esc取消">${isFocused ? '💠 ' : ''}${s.no}</td>
      <td class="gc-editable-cell" contenteditable="true" tabindex="0" spellcheck="false" data-field="name" data-orig-idx="${origIdx}" style="text-align:left;font-weight:${isFocused ? '700' : '400'};" title="直接输入可修改姓名，回车保存，Esc取消">${s.name}</td>
      ${tdCells}
      ${rankTd}
      ${gradeTd}
    </tr>`;
  }).join('');

  const extraHeads = showGrade
    ? `<th class="gc-col-header" data-sort-key="rank"  style="text-align:right;"${sortActiveAttr('rank')}  title="点击可按排名排序（升序→降序→默认）">排名${arrowHtml('rank')}</th>
       <th class="gc-col-header" data-sort-key="grade" style="text-align:center;"${sortActiveAttr('grade')} title="点击可按等级排序（优秀→不及格 高→低；降序反之）">等级${arrowHtml('grade')}</th>`
    : '';
  const thead = `<thead><tr>
    <th class="gc-col-header" data-sort-key="no"   style="min-width:88px;text-align:center;"${sortActiveAttr('no')}   title="点击可按学号排序（升序→降序→默认）">学号${arrowHtml('no')}</th>
    <th class="gc-col-header" data-sort-key="name" style="min-width:110px;text-align:left;"${sortActiveAttr('name')} title="点击可按姓名排序（升序→降序→默认）">姓名${arrowHtml('name')}</th>
    ${headThs}
    ${extraHeads}
  </tr></thead>`;
  document.getElementById('gcTableWrap').innerHTML = `
    <table class="gc-table">${thead}<tbody>${rowsHtml}</tbody></table>`;

  // ---- 列头点击排序事件绑定（三态：无→升↑→降↓→无） ----
  const ths = document.querySelectorAll('#gcTableWrap .gc-table thead th.gc-col-header');
  ths.forEach(th => {
    const key = th.getAttribute('data-sort-key');
    if (!key) return;
    th.addEventListener('click', (e) => {
      // 点到气泡/按钮上时不触发（虽然气泡 pointer-events:none，保险起见）
      const tag = (e.target && e.target.tagName) ? e.target.tagName : '';
      if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT') return;
      cycleTableSort(key);
    });
  });

  const sortTip = (() => {
    if (!curSort) return '';
    const dirTxt = curSort.dir === 'asc' ? '升序 ↑' : '降序 ↓';
    let by = '';
    switch (curSort.key) {
      case 'no':    by = '学号'; break;
      case 'name':  by = '姓名'; break;
      case 'rank':  by = '排名'; break;
      case 'grade': by = '等级'; break;
      default:
        if (String(curSort.key).startsWith('score:')) {
          const colId = String(curSort.key).slice(6);
          const c = state.scoreCols.find(x => x.id === colId);
          by = c ? `分数列「${c.label}」` : '分数';
        }
    }
    return by ? `<span style="color:var(--primary);margin-left:14px;">🗂️ 当前排序：${by} · ${dirTxt}</span><span style="color:var(--text-muted);font-size:12px;">（再点同一列：切换升/降 → 取消）</span>` : '';
  })();

  meta.innerHTML = `
    <span style="margin-right:6px;">共 <b>${state.students.length}</b> 人 · 分数列 <b>${cols.length}</b> 个：${cols.map(c=>c.isAnalyze?`<b style="color:var(--accent-orange)">${c.label}★</b>`:c.label).join(' / ')}</span>
    ${state.fileName ? `<span style="color:var(--text-muted);">数据源：${state.fileName}</span>` : ''}
    ${state.search.text ? `<span style="color:var(--primary);margin-left:14px;">🔍 匹配 ${hits.length} 条${hits.length ? `，当前第 ${state.search.i+1}/${hits.length} 条` : ''}</span>` : ''}
    ${sortTip || !curSort ? `<span style="color:var(--text-muted);margin-left:14px;font-size:12px;">💡 点击列头可排序：升序 ↑ → 降序 ↓ → 默认（再点同一列可切换/取消）</span>` : ''}
    ${sortTip}
  `;

  // 为可编辑单元格绑定失焦/回车/Esc/粘贴事件，实时写回 state 并重算
  bindCellEditableEvents();
}
/** 单元格直接输入修改：学号 / 姓名 / 分数列 可改；排名/等级为计算列不改
 *  交互：失焦 blur → 保存；Enter → 保存并跳到下一格；Shift+Enter → 换行文本；Esc → 撤销恢复原值 */
function bindCellEditableEvents() {
  const cells = document.querySelectorAll('#gcTableWrap td.gc-editable-cell');
  cells.forEach(cell => {
    // 点击即聚焦：不用双击也能直接输入
    cell.addEventListener('click', () => {
      if (document.activeElement !== cell) {
        cell.focus();
        // 光标全选文字，快速覆盖
        const range = document.createRange();
        range.selectNodeContents(cell);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    });
    // 进入编辑前缓存原值，Esc 可撤销
    cell.addEventListener('focus', () => {
      cell._orig = cell.innerText.replace(/\u00a0/g,' ').trim();
    });
    // Enter 保存 / Esc 撤销
    cell.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        cell.blur();
        // 回车后移动到同列下一行 / 下一列同位置，方便连续录入
        moveEditFocusNext(cell);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (cell._orig != null) cell.innerText = cell._orig;
        cell.blur();
      }
    });
    // 粘贴：清除富文本格式，仅保留纯文本
    cell.addEventListener('paste', e => {
      e.preventDefault();
      const text = (e.clipboardData || window.clipboardData).getData('text');
      document.execCommand('insertText', false, text);
    });
    // 失焦 → 校验并写回 state
    cell.addEventListener('blur', () => commitCellEdit(cell));
  });
}
function commitCellEdit(cell) {
  if (!cell || !cell.isConnected) return;
  const tr = cell.closest('tr');
  if (!tr || tr.dataset.idx == null) return;
  const idx = +tr.dataset.idx;
  const s = state.students[idx];
  if (!s) return;
  const field = cell.dataset.field;            // no / name / score
  const colId = cell.dataset.col;              // 仅 score 有意义
  let raw = (cell.innerText || '').replace(/\u00a0/g,' ').trim();
  let changed = false;
  if (field === 'no') {
    // 学号：保留原始文本（支持数字/字母学号），非空即可
    if (!raw) { cell.innerText = s.no; return; }
    if (raw !== String(s.no)) { s.no = raw; changed = true; }
    // 写回 td 显示（防止用户输入多余换行/空格）
    cell.innerText = s.no;
  } else if (field === 'name') {
    if (!raw) { cell.innerText = s.name; return; }
    if (raw !== String(s.name)) { s.name = raw; changed = true; }
    cell.innerText = s.name;
  } else if (field === 'score') {
    // 分数：空 → 视为缺分；其他 → 转数字；非法数字 → 撤销
    if (raw === '' || raw === '缺' || raw === '—' || raw === '-') {
      s.scores = s.scores || {};
      if (s.scores[colId] !== null && s.scores[colId] !== undefined) {
        delete s.scores[colId];
        changed = true;
      }
      cell.innerText = '缺';
      cell.classList.add('missing');
    } else {
      const n = +raw;
      if (!Number.isFinite(n)) {
        // 非法 → 撤销原值提示
        const orig = cell._orig;
        cell.innerText = orig == null ? (s.scores?.[colId] ?? '缺') : orig;
        if (cell._flashTimer) clearTimeout(cell._flashTimer);
        cell.style.transition = 'background .2s';
        cell.style.background = 'rgba(166,50,50,.14)';
        cell._flashTimer = setTimeout(()=>{ cell.style.background = ''; }, 420);
        return;
      }
      s.scores = s.scores || {};
      const prev = s.scores[colId];
      s.scores[colId] = n;
      if (prev !== n) changed = true;
      // 写回：整数直接显示，小数保留 1 位
      cell.innerText = Number.isInteger(n) ? n : n.toFixed(1);
      cell.classList.remove('missing');
    }
  }
  if (changed) {
    saveStateSafe();
    renderStatsAndCharts();
    renderTable();
  }
}
/** Enter 保存后，光标移动到「下一格」方便连续录入：同列下一行；若到底则同下一列首行 */
function moveEditFocusNext(cell) {
  const tr = cell.closest('tr');
  if (!tr) return;
  const tbody = tr.parentElement;
  if (!tbody) return;
  const cellIdx = Array.from(tr.children).indexOf(cell);
  const rows = Array.from(tbody.children);
  const rowIdx = rows.indexOf(tr);
  let next = null;
  if (rowIdx < rows.length - 1) {
    // 同列下一行
    next = rows[rowIdx + 1].children[cellIdx];
  } else if (cellIdx < tr.children.length - 1) {
    // 已到末行 → 下一列首行（若是计算列排名/等级列不可编辑则跳过）
    for (let c = cellIdx + 1; c < tr.children.length && !next; c++) {
      const td = rows[0].children[c];
      if (td && td.classList.contains('gc-editable-cell')) next = td;
    }
  }
  if (next && next.classList && next.classList.contains('gc-editable-cell')) {
    next.focus();
    setTimeout(() => {
      const r = document.createRange(); r.selectNodeContents(next);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }, 0);
  }
}
/** 将修改后的 students / scoreCols / analyzeColId 持久化到 localStorage，刷新不丢失 */
function saveStateSafe() {
  try {
    localStorage.setItem('tt_gc_students', JSON.stringify(state.students));
    localStorage.setItem('tt_gc_scoreCols', JSON.stringify(state.scoreCols));
    localStorage.setItem('tt_gc_analyzeColId', JSON.stringify(state.analyzeColId));
    if (state.fileName) localStorage.setItem('tt_gc_fileName', JSON.stringify(state.fileName));
    if (state.failName) localStorage.setItem('tt_gc_failName', JSON.stringify(state.failName));
  } catch (_) {}
}
function rankOf(studentIdx) {
  const arr = state.students.map((s, i) => ({
    i, v: num0((s.scores||{})[state.analyzeColId])
  }));
  arr.sort((a,b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
  let rank = 1;
  for (let k = 0; k < arr.length; k++) {
    if (k > 0) {
      const pv = arr[k-1].v, cv = arr[k].v;
      if (pv == null && cv == null) { /* same */ }
      else if (pv == null) { rank = k+1; }
      else if (cv == null) { rank = k+1; }
      else if (cv !== pv) { rank = k+1; }
    }
    if (arr[k].i === studentIdx) return arr[k].v == null ? '—' : rank;
  }
  return '—';
}

/* ---------- 聚焦学生辅助函数 ---------- */
/** 取 state.focusedStudent 对应的学生对象；没找到/没聚焦返回 null */
function getFocusedStudent() {
  const fs = state.focusedStudent;
  if (!fs) return null;
  const stu = state.students.find(s =>
    String(s.no) === String(fs.no) && String(s.name) === String(fs.name)
  );
  return stu || null;
}
/** 取该生当前分析列的分数（number|null） */
function getFocusedScore() {
  const stu = getFocusedStudent();
  if (!stu) return null;
  return num0((stu.scores || {})[state.analyzeColId]);
}
/** 取该生在所有有分学生中的排名（1-based，相同分数并列） */
function getFocusedRank() {
  const stu = getFocusedStudent();
  if (!stu) return null;
  const idx = state.students.indexOf(stu);
  if (idx < 0) return null;
  const r = rankOf(idx);
  return (r === '—' || r == null) ? null : Number(r);
}
/** 返回 { key, name, color } — 该生所属等级（含不及格档） */
function getFocusedGrade() {
  const sc = getFocusedScore();
  if (sc == null) return null;
  return gradeOf(sc);
}
/** 该生"超过全班百分之几"：(实考人数 − 该生排名 + 1) / 实考人数 × 100 */
function getFocusedPercentile() {
  const { scored } = computeStats();
  const rank = getFocusedRank();
  if (scored <= 0 || rank == null) return null;
  return Math.max(0, Math.min(100, (scored - rank + 1) / scored * 100));
}

/* ---------- 搜索跳行 + 聚焦学生 ---------- */
/**
 * 精确匹配学号/姓名（用户会打全名），命中后聚焦该学生并重绘全部组件。
 * 清空输入时取消聚焦并还原界面。
 */
function runSearch() {
  const q = (document.getElementById('gcSearchInput').value || '').trim();
  const tip = document.getElementById('gcSearchTip');
  state.search = { text: q, hits: [], i: 0 };

  // 情况 1：空输入 → 取消聚焦
  if (!q) {
    state.focusedStudent = null;
    tip.style.color = '';
    tip.textContent = '输入全名或学号查找；回车 = 查找并聚焦。清空输入即可取消聚焦。';
    renderAll();
    return;
  }

  // 情况 2：精确匹配（学号 or 姓名完全相等）
  const idx = state.students.findIndex(s =>
    String(s.no).trim() === q || String(s.name).trim() === q
  );

  if (idx === -1) {
    state.focusedStudent = null;
    tip.style.color = '#A63232';
    tip.textContent = `未找到学生「${q}」（请输入完整学号或全名）`;
    renderAll();
    return;
  }

  // 情况 3：命中 → 聚焦 + 重绘 + 明细表滚动定位
  const stu = state.students[idx];
  state.focusedStudent = { no: stu.no, name: stu.name };
  tip.style.color = '#1e5a5e';
  const score = state.analyzeColId ? num0((stu.scores || {})[state.analyzeColId]) : null;
  const scTxt = (score == null) ? '—' : `${score} 分`;
  tip.textContent = `已聚焦：${stu.name}（学号 ${stu.no}，${scTxt}）。清空输入即可取消。`;

  renderAll();

  // 明细表滚动到该学生（sortedStudents 中靠分数排名后的行号）
  // 在 renderTable 之后，tr 的 data-student-no 属性已经写上
  requestAnimationFrame(() => {
    const target = document.querySelector(`.gc-table tbody tr[data-student-no="${CSS.escape ? CSS.escape(String(stu.no)) : String(stu.no)}"]`);
    const wrap = document.getElementById('gcTableWrap');
    if (target && wrap) {
      const top = target.offsetTop - wrap.clientHeight / 2 + target.clientHeight / 2;
      wrap.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
    // 再闪一下高亮条
    if (target) {
      target.animate(
        [
          { boxShadow: 'inset 0 0 0 2px #1e5a5e' },
          { boxShadow: 'inset 0 0 0 2px rgba(30,90,94,0)' },
        ],
        { duration: 1200, easing: 'ease-out' }
      );
    }
  });
}

/* ---------- 阈值联动 + 分析列下拉 ---------- */
/**
 * 根据 state.thresholds 动态重建 DOM 上的阈值条目
 * （每次增删等级、重置、加载初始数据时调用）
 * 条目结构：
 *   <div class="gc-th-item" data-tier-id="...">
 *     <span class="gc-th-dot" style="background:#..."></span>
 *     <input  class="gc-th-name" value="优">
 *     <span  class="gc-th-ge">≥</span>
 *     <input  class="gc-th-min" type="number" min="0" max="300" step="1" value="90">
 *     <button class="gc-th-del" title="删除该等级">×</button>
 *   </div>
 */
function renderThresholdUI() {
  const host = document.getElementById('gcThresholdList');
  if (!host) return;
  host.innerHTML = '';
  const frag = document.createDocumentFragment();

  state.thresholds.forEach((tier, idx) => {
    const row = document.createElement('div');
    row.className = 'gc-th-item';
    row.setAttribute('data-tier-id', String(tier.id));

    // 色点
    const dot = document.createElement('span');
    dot.className = 'gc-th-dot';
    dot.style.background = tier.color;
    row.appendChild(dot);

    // 名字输入框（用户可改）
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'gc-th-name';
    nameInput.value = tier.name;
    nameInput.maxLength = 10;
    nameInput.title = '点击可修改等级名称';
    nameInput.addEventListener('input', () => {
      const t = state.thresholds.find(x => String(x.id) === String(tier.id));
      if (!t) return;
      const v = nameInput.value;
      t.name = (v && v.trim()) ? v.trim() : t.name;
      // 中间输入时不强制重排序，避免用户刚打一个字行就跳了
      safeSet('tt_gc_thresholds', state.thresholds);
      renderStatsAndCharts();
      renderTable();
    });
    nameInput.addEventListener('change', () => {
      const t = state.thresholds.find(x => String(x.id) === String(tier.id));
      if (!t) return;
      const v = nameInput.value;
      t.name = (v && v.trim()) ? v.trim() : `等级${state.thresholds.indexOf(t) + 1}`;
      nameInput.value = t.name;
      clampThresholds();
      renderStatsAndCharts();
      renderTable();
    });
    // 聚焦自动全选名字（方便直接覆盖）
    nameInput.addEventListener('focus', () => {
      try { setTimeout(() => { try { nameInput.select(); } catch (_){} }, 0); } catch(_){}
    });
    row.appendChild(nameInput);

    // "≥"
    const ge = document.createElement('span');
    ge.className = 'gc-th-ge';
    ge.textContent = '≥';
    row.appendChild(ge);

    // 分数输入框（type=number + 单步闸门 patch stepUp/stepDown）
    const minInput = document.createElement('input');
    minInput.type = 'number';
    minInput.className = 'gc-th-min';
    minInput.min = '0';
    minInput.max = '300';
    minInput.step = '1';
    minInput.value = String(tier.min);
    minInput.title = `${tier.name}线：≥此分为${tier.name}`;

    // ------- 单步闸门（和原先 3 个 gcThA/B/C 上的逻辑一致）-------
    minInput._stepGateActive = false;
    minInput._stepGatePassed = false;
    minInput.addEventListener('mousedown', () => {
      minInput._stepGateActive = true;
      minInput._stepGatePassed = false;
    });
    const _releaseGate = () => {
      minInput._stepGateActive = false;
      minInput._stepGatePassed = false;
    };
    minInput.addEventListener('mouseup',    _releaseGate);
    minInput.addEventListener('mouseleave', _releaseGate);
    minInput.addEventListener('blur',       _releaseGate);

    (function patchStep(){
      const proto = HTMLInputElement.prototype;
      const nUp   = proto.stepUp;
      const nDown = proto.stepDown;
      minInput.stepUp = function(n){
        if (minInput._stepGateActive) {
          if (minInput._stepGatePassed) return;
          minInput._stepGatePassed = true;
        }
        nUp.call(minInput, n);
        minInput.dispatchEvent(new Event('input', { bubbles: true }));
      };
      minInput.stepDown = function(n){
        if (minInput._stepGateActive) {
          if (minInput._stepGatePassed) return;
          minInput._stepGatePassed = true;
        }
        nDown.call(minInput, n);
        minInput.dispatchEvent(new Event('input', { bubbles: true }));
      };
    })();

    minInput.addEventListener('input', (e) => onThresholdChange(e, tier.id, 'min'));
    minInput.addEventListener('change',(e) => onThresholdChange(e, tier.id, 'min'));
    // 聚焦自动全选数字
    minInput.addEventListener('focus', () => {
      try { setTimeout(() => { try { minInput.select(); } catch (_){} }, 0); } catch(_){}
    });
    row.appendChild(minInput);

    // 删除按钮（只剩下最后一条时禁用：灰色+hover提示）
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'gc-th-del';
    del.title = '删除该等级';
    del.innerHTML = '×';
    if (state.thresholds.length <= 1) {
      del.disabled = true;
      del.style.opacity = '0.3';
      del.style.cursor = 'not-allowed';
      del.title = '至少保留 1 条等级线';
      del.addEventListener('click', (e) => { e.preventDefault(); });
    } else {
      del.addEventListener('click', (e) => {
        e.preventDefault();
        state.thresholds = state.thresholds.filter(x => String(x.id) !== String(tier.id));
        clampThresholds();
        renderThresholdUI();
        renderStatsAndCharts();
        renderTable();
      });
    }
    row.appendChild(del);

    frag.appendChild(row);
  });

  // ---------- 不及格档条目：可改名称 + 可改分数线（不能删；分数 = 最低用户阈值线，改后全局联动重算） ----------
  (function appendFailRow() {
    const failTier = getFailTier();
    // 取用户自定义等级里最低的那条阈值线 = 不及格线（输入框初始值）
    const sortedTiers = state.thresholds.slice().sort((x,y)=>y.min-x.min);
    const lowest = sortedTiers[sortedTiers.length - 1];

    const row = document.createElement('div');
    row.className = 'gc-th-item gc-th-item--fail';
    row.setAttribute('data-tier-id', String(failTier.id));
    row.title = `不及格档：可修改名称与分数线；本档不能删除`;

    const dot = document.createElement('span');
    dot.className = 'gc-th-dot';
    dot.style.background = failTier.color;
    row.appendChild(dot);

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'gc-th-name gc-th-name--fail';
    nameInput.value = failTier.name;
    nameInput.maxLength = 10;
    nameInput.title = '点击可修改"不及格档"的显示名称（例：待加强 / 加油 / D档 / 需补考 等）';
    nameInput.addEventListener('input', () => {
      const v = nameInput.value;
      state.failName = (v && v.trim()) ? v.trim() : FAIL_TIER.defaultName;
      safeSet('tt_gc_failName', state.failName);
      // 同步写回 FAIL_TIER 对象（实时让所有读 FAIL_TIER.name 的地方生效）
      renderStatsAndCharts();
      renderTable();
    });
    nameInput.addEventListener('change', () => {
      const v = nameInput.value;
      state.failName = (v && v.trim()) ? v.trim() : FAIL_TIER.defaultName;
      nameInput.value = state.failName;
      safeSet('tt_gc_failName', state.failName);
      renderStatsAndCharts();
      renderTable();
    });
    nameInput.addEventListener('focus', () => {
      try { setTimeout(() => { try { nameInput.select(); } catch(_){} }, 0); } catch(_){}
    });
    row.appendChild(nameInput);

    const lt = document.createElement('span');
    lt.className = 'gc-th-ge';
    lt.textContent = '<';
    lt.title = '本档区间：分数低于右侧分数线';
    row.appendChild(lt);

    // 分数输入框（不及格线 = 最低用户阈值线，可直接修改；改后柱图/饼图/汇总表/等级判定实时重算）
    const minInput = document.createElement('input');
    minInput.type = 'number';
    minInput.className = 'gc-th-min';
    minInput.min = '0';
    minInput.max = '300';
    minInput.step = '1';
    minInput.value = String(lowest && Number.isFinite(lowest.min) ? lowest.min : 0);
    minInput.title = '不及格线：低于此分为不及格；修改后所有统计实时重算';

    function applyFailMin(raw, isChange) {
      const trimmed = (raw == null ? '' : String(raw)).trim();
      const numeric = +trimmed;
      const ok = (trimmed !== '') && Number.isFinite(numeric);
      if (!ok) {
        // 空值 / 非法：input 期间不强制回填；change 事件才回退到当前合法值
        if (isChange) {
          const s2 = state.thresholds.slice().sort((x,y)=>y.min-x.min);
          const lo2 = s2[s2.length-1];
          minInput.value = String(lo2 && Number.isFinite(lo2.min) ? lo2.min : 0);
        }
        return;
      }
      const v = Math.max(0, Math.min(300, Math.round(numeric)));
      // 写回最低阈值线（不及格线 = 最低用户等级的下限，两处始终同值）
      const sorted = state.thresholds.slice().sort((x,y)=>y.min-x.min);
      const lo = sorted[sorted.length-1];
      if (!lo) return;
      lo.min = v;
      clampThresholds();               // 持久化 + 规范化重排
      renderStatsAndCharts();
      renderTable();
      // input 期间不重建 DOM（保留焦点），只同步上面等级条目的分数输入框显示
      syncThresholdTierInput(lo.id, v);
      if (isChange) minInput.value = String(v);
    }
    minInput.addEventListener('input',  () => applyFailMin(minInput.value, false));
    minInput.addEventListener('change', () => applyFailMin(minInput.value, true));
    // 聚焦自动全选数字
    minInput.addEventListener('focus', () => {
      try { setTimeout(() => { try { minInput.select(); } catch(_){} }, 0); } catch(_){}
    });
    row.appendChild(minInput);

    // 占位：和其他条目"× 删除按钮"宽度对齐 —— 同样视觉禁用灰底（not-allowed 提示）
    const lock = document.createElement('button');
    lock.type = 'button';
    lock.className = 'gc-th-del gc-th-del--lock';
    lock.disabled = true;
    lock.title = '不及格档始终保留，不能删除';
    lock.innerHTML = '🔒';
    row.appendChild(lock);

    frag.appendChild(row);
  })();

  host.appendChild(frag);
}

function syncThresholdInputs() {
  // 数组化后直接重绘（也包含名字、颜色、数量）
  renderThresholdUI();
}

/** 同步指定等级条目的分数输入框显示（不重建 DOM、不抢焦点） */
function syncThresholdTierInput(tierId, value) {
  const rowEl = document.querySelector('#gcThresholdList [data-tier-id="' + String(tierId) + '"]');
  const inp = rowEl ? rowEl.querySelector('.gc-th-min') : null;
  if (inp && document.activeElement !== inp) inp.value = String(value);
}

/** 同步不及格档的分数输入框（= 最低阈值线；在用户改上面等级分数线时调用） */
function syncFailRowMin() {
  const failRow = document.querySelector('.gc-th-item--fail');
  if (!failRow) return;
  const sorted = state.thresholds.slice().sort((x,y)=>y.min-x.min);
  const lo = sorted[sorted.length-1];
  const inp = failRow.querySelector('.gc-th-min');
  if (inp && lo && document.activeElement !== inp) inp.value = String(lo.min);
}

function rebuildAnalyzeSelect() {
  const sel = document.getElementById('gcAnalyzeCol');
  sel.innerHTML = '';
  if (!state.scoreCols.length) {
    sel.innerHTML = `<option value="">（导入后自动选分析列）</option>`;
    state.analyzeColId = '';
    return;
  }
  const cur = state.analyzeColId;
  const opts = state.scoreCols.map(c => {
    const picked = (cur && cur === c.id) ? 'selected' : '';
    return `<option value="${c.id}" ${picked}>${c.label}${c.isAnalyze ? ' (★当前分析列)' : ''}</option>`;
  }).join('');
  sel.innerHTML = opts;
}

/**
 * 通用阈值变更入口
 *   evt：浏览器事件（input / change），undefined 代表「代码主动提交」如重置按钮 / 新增等级
 *   tierId：当是某个具体条目的分数变更时传入对应 tier.id
 *   field：'min' 对应分数输入框
 * 说明：
 *   旧版是从 gcThA/B/C 三个输入框取 a/b/c 三个值；
 *   新版因为 tier 数量是动态的，所以事件发生时我们直接：
 *     1) 只把当前输入框所在 tier 的最新值写到 state
 *     2) 其他 tier 的值保持 state 中的历史值
 *   这样点一个 tier 的箭头时，不会读到其他 tier 输入框里"用户还没提交的半拉文本"
 */
function onThresholdChange(evt, tierId, field) {
  const kind = evt && evt.type;   // 'input' | 'change' | undefined

  // ---- 代码主动调用 / 重置按钮 / 增删等级 / 初次 renderAll ----
  if (kind === undefined) {
    clampThresholds();
    syncThresholdInputs();  // 重建 DOM
    renderStatsAndCharts();
    renderTable();
    return;
  }

  // ---- 用户交互事件（某个 tier 的 input/change）----
  if (tierId != null) {
    const el = evt && evt.target;
    const raw = el ? (el.value == null ? '' : String(el.value)) : '';
    const trimmed = raw.trim();
    const numeric = +trimmed;
    const ok = (trimmed !== '') && Number.isFinite(numeric);
    const tierIndex = state.thresholds.findIndex(x => String(x.id) === String(tierId));
    if (tierIndex < 0) return;

    if (!ok) {
      // 空值 / 非法：input 期间不强制回填；change 事件才回退到 state 里的旧合法值
      if (kind === 'change') {
        // 回退 DOM 中当前输入框的 value 为 state 中对应 tier 的 min
        if (el) el.value = String(state.thresholds[tierIndex].min);
      }
      return;
    }

    // 合法数字：写进 state（注意：写的是数组对应索引，不影响其他 tier）
    state.thresholds[tierIndex].min = Math.max(0, Math.min(300, Math.round(numeric)));
    clampThresholds();  // 持久化，必要时重排顺序（但不会改 min 值本身）
    renderStatsAndCharts();
    renderTable();
    syncFailRowMin();   // 不及格线 = 最低阈值线，同步不及格档的分数输入框显示

    // change 时如果 clamp 把边界钳到 0 或 300，就把结果同步回 DOM
    if (kind === 'change') {
      const refreshedTier = state.thresholds.find(x => String(x.id) === String(tierId));
      if (el && refreshedTier) {
        el.value = String(refreshedTier.min);
        // 如果用户刚好改了名字但没按回车提交就切了分，也顺手同步一下名字输入框
        const host = document.getElementById('gcThresholdList');
        if (host) {
          const row = host.querySelector(`.gc-th-item[data-tier-id="${CSS.escape ? CSS.escape(String(tierId)) : String(tierId)}"]`);
          if (row) {
            const nameEl = row.querySelector('.gc-th-name');
            if (nameEl && refreshedTier.name) nameEl.value = refreshedTier.name;
          }
        }
      }
    }
    return;
  }

  // 兜底：没带 tierId 就直接当做整体提交式事件（比如未来批量表单 change）
  if (kind === 'change') {
    clampThresholds();
    syncThresholdInputs();
    renderStatsAndCharts();
    renderTable();
  }
}

function onAnalyzeChange(e) {
  const newId = e.target.value;
  if (!newId) return;
  state.analyzeColId = newId;
  state.scoreCols.forEach(c => c.isAnalyze = (c.id === newId));
  rebuildAnalyzeSelect();
  renderAll();
}

/* ---------- 一键重渲染 ---------- */
/* ---------- 新版：一分一段 / 学科对比 / 学科短板 / 临界生 ---------- */
function subjectCols() {
  return (state.scoreCols || []).filter(function (c) {
    return !/总|合计|总成绩/.test(c.label);
  });
}

function subjectFullMark() {
  const el = document.getElementById('gcSubjectFullMark');
  const v = el ? Number(el.value) : 100;
  return (v > 0 ? v : 100);
}

function buildSubjectTableHtml() {
  const cols = subjectCols();
  if (!cols.length) return '<div class="gc-empty">成绩表没有分科列，无法做学科对比</div>';
  const full = subjectFullMark();
  const rows = cols.map(function (c) {
    const vals = state.students.map(function (s) { return num0((s.scores || {})[c.id]); }).filter(function (v) { return v != null; });
    if (!vals.length) return '<tr><td><b>' + c.label + '</b></td><td colspan="5" class="gc-muted">无数据</td></tr>';
    const sum = vals.reduce(function (a, b) { return a + b; }, 0);
    const avg = sum / vals.length;
    const max = Math.max.apply(null, vals);
    const min = Math.min.apply(null, vals);
    const pass = vals.filter(function (v) { return v >= full * 0.6; }).length / vals.length * 100;
    const exc = vals.filter(function (v) { return v >= full * 0.85; }).length / vals.length * 100;
    return '<tr><td><b>' + c.label + '</b></td><td>' + avg.toFixed(1) + '</td><td>' + pass.toFixed(1) + '%</td><td>' + exc.toFixed(1) + '%</td><td>' + max + '</td><td>' + min + '</td></tr>';
  }).join('');
  return '<div class="gc-table-scroll"><table class="gc-subject-table"><thead><tr><th>科目</th><th>均分</th><th>及格率</th><th>优秀率</th><th>最高</th><th>最低</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<div class="gc-subject-note">及格率按 ≥' + Math.round(full * 0.6) + ' 分、优秀率按 ≥' + Math.round(full * 0.85) + ' 分计算；科目满分可在「学科」页签调整。</div>';
}

function buildSubjectBarsHtml() {
  const cols = subjectCols();
  const items = cols.map(function (c) {
    const vals = state.students.map(function (s) { return num0((s.scores || {})[c.id]); }).filter(function (v) { return v != null; });
    return { label: c.label, avg: vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null };
  }).filter(function (x) { return x.avg != null; });
  if (!items.length) return '';
  const max = Math.max.apply(null, items.map(function (x) { return x.avg; })) || 1;
  return '<div class="gc-subject-bars">' + items.map(function (x) {
    return '<div class="gc-subject-bar-row"><div class="gc-subject-bar-name">' + x.label + '</div>' +
      '<div class="gc-subject-bar-track"><div class="gc-subject-bar-fill" style="width:' + Math.max(3, Math.round(x.avg / max * 100)) + '%"></div></div>' +
      '<div class="gc-subject-bar-val">' + x.avg.toFixed(1) + '</div></div>';
  }).join('') + '</div>';
}

function renderSubjectOverview() {
  const cols = subjectCols();
  const multi = cols.length >= 2;
  const overviewCard = document.getElementById('gcSubjectOverviewCard');
  const tabCard = document.getElementById('gcSubjectTabCard');
  const weakCard = document.getElementById('gcWeakSubjectsCard');
  const subjectsBtn = document.querySelector('[data-gc-tab="subjects"]');
  if (overviewCard) overviewCard.hidden = !multi;
  if (tabCard) tabCard.hidden = !multi;
  if (weakCard) weakCard.hidden = !multi;
  if (subjectsBtn) subjectsBtn.hidden = !multi;
  if (!multi) {
    const active = document.querySelector('.gc-tab.active');
    if (active && active.getAttribute('data-gc-tab') === 'subjects') switchGcTab('overview');
    return;
  }
  const table = buildSubjectTableHtml();
  const overview = document.getElementById('gcSubjectOverviewWrap');
  if (overview) overview.innerHTML = table;
  const fullTable = document.getElementById('gcSubjectTableWrap');
  if (fullTable) fullTable.innerHTML = table;
  const bars = document.getElementById('gcSubjectBarsWrap');
  if (bars) bars.innerHTML = buildSubjectBarsHtml();
}

function renderWeakSubjects() {
  const host = document.getElementById('gcWeakSubjectsWrap');
  if (!host) return;
  const cols = subjectCols();
  if (cols.length < 2) { host.innerHTML = ''; return; }
  host.innerHTML = '<div class="gc-weak-grid">' + cols.map(function (c) {
    const vals = state.students.map(function (s) { return { s: s, v: num0((s.scores || {})[c.id]) }; }).filter(function (x) { return x.v != null; });
    const avg = vals.length ? vals.reduce(function (a, b) { return a + b.v; }, 0) / vals.length : null;
    const rows = vals.slice().sort(function (a, b) { return a.v - b.v; }).slice(0, 5).map(function (x) {
      return '<div class="gc-weak-row"><span>' + x.s.name + '</span><b>' + x.v + '</b></div>';
    }).join('');
    return '<div class="gc-weak-card"><h4>' + c.label + '</h4><div class="gc-weak-avg">班均 ' + (avg == null ? '—' : avg.toFixed(1)) + '</div>' + (rows || '<div class="gc-muted">暂无数据</div>') + '</div>';
  }).join('') + '</div>';
}

function renderScoreDistribution() {
  const host = document.getElementById('gcSegDistWrap');
  if (!host) return;
  const scores = state.students.map(function (s) { return num0((s.scores || {})[state.analyzeColId]); }).filter(function (v) { return v != null; });
  if (!scores.length) { host.innerHTML = '<div class="gc-empty">暂无数据</div>'; return; }
  const stepEl = document.getElementById('gcSegStep');
  const step = stepEl ? (Number(stepEl.value) || 20) : 20;
  const max = Math.max.apply(null, scores);
  const top = Math.ceil(max / step) * step;
  const buckets = [];
  for (let start = 0; start <= top; start += step) {
    buckets.push({ start: start, end: Math.min(top, start + step - 1), count: 0 });
  }
  scores.forEach(function (v) {
    let idx = Math.floor(v / step);
    if (idx >= buckets.length) idx = buckets.length - 1;
    buckets[idx].count++;
  });
  const total = scores.length;
  const maxCnt = Math.max.apply(null, buckets.map(function (b) { return b.count; })) || 1;
  let cum = 0;
  const rows = buckets.map(function (b) {
    cum += b.count;
    const w = Math.max(0, Math.round(b.count / maxCnt * 100));
    return '<div class="gc-seg-row"><div class="gc-seg-range">' + b.start + '-' + b.end + '</div>' +
      '<div class="gc-seg-track"><div class="gc-seg-fill" style="width:' + w + '%"></div></div>' +
      '<div class="gc-seg-count">' + b.count + '人</div>' +
      '<div class="gc-seg-cum">累计 ' + Math.round(cum / total * 100) + '%</div></div>';
  }).join('');
  host.innerHTML = '<div class="gc-seg-head"><span>分数段</span><span>人数分布</span><span>人数</span><span>累计</span></div>' + rows;
}

function renderCriticalStudents() {
  const host = document.getElementById('gcCriticalWrap');
  if (!host) return;
  const s = computeStats();
  if (!s.valid) { host.innerHTML = '<div class="gc-empty">暂无数据</div>'; return; }
  const tiers = state.thresholds.slice().sort(function (a, b) { return b.min - a.min; });
  const exc = tiers.length ? tiers[0].min : null;
  const pass = tiers.length ? tiers[tiers.length - 1].min : null;
  const near = 5;
  const rows = [];
  state.students.forEach(function (st) {
    const v = num0((st.scores || {})[state.analyzeColId]);
    if (v == null) return;
    if (pass != null && v >= pass - near && v <= pass + near) rows.push({ st: st, v: v, type: '及格临界', line: pass });
    if (exc != null && v >= exc - near && v <= exc + near) rows.push({ st: st, v: v, type: '优秀临界', line: exc });
    if (pass != null && v < pass - near && v >= pass - 20) rows.push({ st: st, v: v, type: '待提升', line: pass });
  });
  const seen = {};
  const unique = [];
  rows.forEach(function (r) {
    const key = String(r.st.no) + '|' + r.type;
    if (seen[key]) return;
    seen[key] = true;
    unique.push(r);
  });
  unique.sort(function (a, b) { return Math.abs(a.v - a.line) - Math.abs(b.v - b.line); });
  if (!unique.length) { host.innerHTML = '<div class="gc-empty">暂无明显临界生</div>'; return; }
  host.innerHTML = '<table class="gc-critical-table"><thead><tr><th>学生</th><th>总分</th><th>类型</th><th>距线</th><th></th></tr></thead><tbody>' +
    unique.slice(0, 12).map(function (r) {
      const d = r.v - r.line;
      return '<tr><td>' + r.st.name + '</td><td>' + r.v + '</td><td><span class="gc-critical-tag">' + r.type + '</span></td><td>' + (d > 0 ? '+' : '') + d + ' 分</td><td><button class="gc-link" data-gc-focus-no="' + r.st.no + '">查看</button></td></tr>';
    }).join('') + '</tbody></table>';
}

function switchGcTab(name) {
  document.querySelectorAll('.gc-tab').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-gc-tab') === name);
  });
  document.querySelectorAll('[data-gc-panel]').forEach(function (panel) {
    panel.hidden = panel.getAttribute('data-gc-panel') !== name;
  });
}

function focusStudentByNo(no) {
  const stu = state.students.find(function (s) {
    return String(s.no).replace(/\s/g, '') === String(no).replace(/\s/g, '');
  });
  if (!stu) return;
  state.focusedStudent = { no: stu.no, name: stu.name };
  const input = document.getElementById('gcSearchInput');
  if (input) input.value = String(stu.no);
  switchGcTab('students');
  renderAll();
}

function renderGradeListSimple() {
  const host = document.getElementById('gcBarWrap');
  if (!host) return;
  const cnt = computeGradeCounts();
  const segs = gradeRanges();
  const total = segs.reduce(function (a, s) { return a + cnt[s.key]; }, 0);
  const s = computeStats();
  if (!total) { host.innerHTML = '<div class="gc-empty">暂无数据</div>'; return; }
  const max = Math.max.apply(null, segs.map(function (x) { return cnt[x.key]; })) || 1;
  const rows = segs.map(function (x) {
    const n = cnt[x.key] || 0;
    const p = total ? Math.round(n / total * 100) : 0;
    const w = Math.max(2, Math.round(n / max * 100));
    return '<div class="gc-grade-row"><div class="gc-grade-name"><i style="background:' + x.color + '"></i><span>' + x.name + '</span><small>' + x.seg + '分</small></div>' +
      '<div class="gc-grade-track"><div class="gc-grade-fill" style="width:' + w + '%;background:' + x.color + '"></div></div>' +
      '<div class="gc-grade-count">' + n + '人 · ' + p + '%</div></div>';
  }).join('');
  host.innerHTML = '<div class="gc-grade-list">' + rows + '</div>' +
    '<div class="gc-grade-total">共 ' + total + ' 人 · 及格率 ' + (s.valid ? ((s.passRate * 100).toFixed(1) + '%') : '—') +
    ' · 优秀率 ' + (s.valid ? ((s.excellentRate * 100).toFixed(1) + '%') : '—') + '</div>';
}

function renderStatsAndCharts() {
  renderStatCards();
  renderGradeListSimple();
  renderPieChart();
  renderFocusedStudentPanel();
}
/* ---------- 导入状态提示：始终根据实际数据状态显示（未导入 → 引导文案；有数据 → 文件名+人数+列数） ---------- */
function updateImportHint() {
  const hint = document.getElementById('gcImportHint');
  if (!hint) return;
  if (!state.students.length) {
    hint.textContent = '📄 未导入文件';
    return;
  }
  const name = state.fileName || '数据';
  hint.textContent = `✅ 已导入 ${name} · ${state.students.length} 人 · ${state.scoreCols.length} 列分数`;
}

function renderAll() {
  clampThresholds();
  syncThresholdInputs();
  rebuildAnalyzeSelect();
  renderStatsAndCharts();
  renderScoreDistribution();
  renderSubjectOverview();
  renderWeakSubjects();
  renderCriticalStudents();
  renderTable();
  updateImportHint();
  const kpiCol = document.getElementById('gcKpiCol');
  if (kpiCol) kpiCol.textContent = state.analyzeColId || '—';
  const reportHint = document.getElementById('gcReportHint');
  if (reportHint) {
    reportHint.textContent = (state.focusedStudent && state.focusedStudent.name)
      ? '当前学生：' + state.focusedStudent.name + '，可直接导出学生报告。'
      : '学生报告需要先在「学生」页签查找一名学生。';
  }
}

/* ---------- 导出 ---------- */
function sanitizeFilename(s) {
  const base = (s || '成绩分析').replace(/[\\/:*?"<>|]+/g, '_').trim() || '成绩分析';
  return base.slice(0, 80);
}
function exportExcel() {
  if (!state.students.length) { gcAlert('暂无数据，先导入或加载示例再导出。'); return; }
  const cols = state.scoreCols;
  const analyzeId = state.analyzeColId;
  const headers = ['学号', '姓名', ...cols.map(c => c.label)];
  if (analyzeId) { headers.push('分析分(' + analyzeId + ')', '排名', '等级'); }
  const rows = [headers];
  state.students.forEach(s => {
    const row = [s.no, s.name, ...cols.map(c => {
      const v = num0((s.scores||{})[c.id]);
      return (v == null) ? '' : (Number.isInteger(v) ? v : v.toFixed(1));
    })];
    if (analyzeId) {
      const av = num0((s.scores||{})[analyzeId]);
      const g = gradeOf(av);
      row.push(av == null ? '' : (Number.isInteger(av) ? av : av.toFixed(1)));
      row.push(av == null ? '' : rankOf(state.students.indexOf(s)));
      row.push(g ? g.name : '');
    }
    rows.push(row);
  });
  const stats = computeStats();
  const cnt = computeGradeCounts();
  const segs = gradeRanges();
  const total = segs.reduce((a,s)=>a+cnt[s.key],0);
  const sheet2 = [
    ['指标', '数值'],
    ['分析列', analyzeId || '（未设置）'],
    ['总人数', stats.total],
    ['实考人数', stats.scored],
    ['缺考人数', stats.missing],
    ['最高分', stats.valid ? stats.max : ''],
    ['最低分', stats.valid ? stats.min : ''],
    ['平均分', stats.valid ? Number(rnd(stats.mean,1)) : ''],
    ['中位分', stats.valid ? Number(rnd(stats.median,1)) : ''],
    ['标准差', stats.valid ? Number(rnd(stats.std,2)) : ''],
    ['及格率', stats.valid ? ((stats.passRate*100).toFixed(1) + '%') : ''],
    ['优良率', stats.valid ? ((stats.goodRate*100).toFixed(1) + '%') : ''],
    ['优秀率', stats.valid ? ((stats.excellentRate*100).toFixed(1) + '%') : ''],
    [],
    ['等级', '区间', '人数', '占比(参考)'],
    ...segs.map(s => [s.name, s.seg + '分', cnt[s.key], stats.scored ? (cnt[s.key]/stats.scored*100).toFixed(1)+'%' : '-']),
    [],
    ['进步榜（当前不支持基线对比，本表仅占位）', ''],
  ];
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(rows);
  const ws2 = XLSX.utils.aoa_to_sheet(sheet2);
  XLSX.utils.book_append_sheet(wb, ws1, '成绩明细');
  XLSX.utils.book_append_sheet(wb, ws2, '统计分析');
  const base = (state.fileName ? state.fileName.replace(/\.(xlsx|xls|csv)$/i,'') : '') || '成绩分析';
  XLSX.writeFile(wb, `${sanitizeFilename(base)}-成绩.xlsx`);
}
function buildPrintRoot(includeDetail = true) {
  // 两栏 grid：左指标+柱图+汇总表 / 右饼图+完整成绩表，用于 html2canvas
  // includeDetail=false：仅导出概览（9指标卡 + 柱图 + 饼图 + 等级汇总表），不输出成绩明细大表
  const cols = state.scoreCols;
  const analyzeId = state.analyzeColId;
  const stats = computeStats();
  const cnt = computeGradeCounts();
  const segs = gradeRanges();
  const total = segs.reduce((a,s)=>a+cnt[s.key],0);
  const max = Math.max(1, ...segs.map(s => cnt[s.key]));
  // 通用化：从 state.thresholds（降序）取 优秀/优良/及格线对应 tier
  const tiersDesc = state.thresholds.slice().sort((x, y) => y.min - x.min);
  const excTier  = tiersDesc[0];
  const goodTier = tiersDesc[1] || excTier;
  const passTier = tiersDesc[tiersDesc.length - 1] || excTier;
  // 指标卡 6-8 个（左栏铺满：总人数 + 最高/最低/平均 + 中位/标准差 + 及格率/优秀率/优良率，不够 6 就留白不影响）
  const cardSpecs = [
    ['总人数', stats.total, `实考 ${stats.scored} · 缺考 ${stats.missing}`],
    ['最高分', stats.valid ? stats.max : '-', ''],
    ['最低分', stats.valid ? stats.min : '-', ''],
    ['平均分', stats.valid ? rnd(stats.mean,1) : '-', ''],
    ['中位数', stats.valid ? rnd(stats.median,1) : '-', ''],
    ['标准差', stats.valid ? rnd(stats.std,2) : '-', ''],
    ['及格率', stats.valid ? ((stats.passRate*100).toFixed(1)+'%') : '-', `≥${passTier.min} ${passTier.name}`],
    ['优秀率', stats.valid ? ((stats.excellentRate*100).toFixed(1)+'%') : '-', `≥${excTier.min} ${excTier.name}`],
  ];
  const cardsHtml = cardSpecs.map(c => `<div style="padding:10px 12px;border-radius:10px;border:1px solid #d7e5e6;background:#fff;">
    <div style="font-size:11px;color:#729294;">${c[0]}</div>
    <div style="font-size:18px;font-weight:700;color:#1e5a5e;margin-top:2px;">${c[1]}</div>
    <div style="font-size:10px;color:#729294;margin-top:2px;">${c[2] || '&nbsp;'}</div>
  </div>`).join('');
  // 柱状图：列数量根据等级数自适应（segs.length 含不及格档）
  const segCount = Math.max(segs.length, 1);
  const barHtml = `<div style="display:grid;grid-template-columns:repeat(${segCount},1fr);gap:12px;align-items:end;height:150px;padding:4px 4px 24px;border-bottom:1px solid #d7e5e6;">
    ${segs.map(s => {
      const n = cnt[s.key];
      const hp = Math.max(5, Math.round(n / max * 100 * 0.82));
      return `<div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;position:relative;">
        <div style="font-size:11px;font-weight:600;color:#1e5a5e;margin-bottom:2px;">${n}</div>
        <div style="width:80%;height:${hp}%;background:${s.color};border-radius:8px 8px 3px 3px;"></div>
        <div style="position:absolute;bottom:-22px;font-size:12px;font-weight:600;">${s.name}</div>
      </div>`;
    }).join('')}
  </div>`;
  // 饼图 SVG
  let acc = 0;
  const paths = segs.map(s => {
    const n = cnt[s.key]; if (n === 0) return '';
    const start = acc/total*360, end = (acc+=n)/total*360;
    if (n === total) return `<circle cx="100" cy="100" r="60" fill="none" stroke="${s.color}" stroke-width="32"></circle>`;
    return `<path d="${describeArc(100,100,76,start,end)}" fill="${s.color}"></path><path d="${describeArc(100,100,44,start,end)}" fill="#fff"></path>`;
  }).join('');
  const legendPie = segs.map(s => {
    const n = cnt[s.key]; const pctV = total ? (n/total*100).toFixed(1)+'%' : '0%';
    return `<div style="display:inline-flex;align-items:center;gap:4px;font-size:10px;margin:2px 6px 2px 0;"><i style="width:8px;height:8px;border-radius:50%;background:${s.color};display:inline-block;"></i>${s.name} ${s.seg} ${n}(${pctV})</div>`;
  }).join('');
  const pieHtml = `<div style="display:flex;flex-direction:column;align-items:center;">
    <svg viewBox="0 0 200 200" width="180" height="180">
      <circle cx="100" cy="100" r="44" fill="#ffffff"></circle>${paths}
      <text x="100" y="100" text-anchor="middle" font-size="14" font-weight="700" fill="#1e5a5e">${total}</text>
      <text x="100" y="118" text-anchor="middle" font-size="9" fill="#729294">参考人数</text>
    </svg>
    <div style="margin-top:6px;">${legendPie}</div>
  </div>`;
  // 汇总表
  const sumHtml = `<table style="width:100%;border-collapse:collapse;font-size:11px;">
    <thead><tr style="background:#e6f0f1;">
      <th style="padding:6px 8px;text-align:left;border:1px solid #d7e5e6;">等级</th>
      <th style="padding:6px 8px;text-align:right;border:1px solid #d7e5e6;">区间</th>
      <th style="padding:6px 8px;text-align:right;border:1px solid #d7e5e6;">人数</th>
      <th style="padding:6px 8px;text-align:right;border:1px solid #d7e5e6;">占比</th>
    </tr></thead>
    <tbody>${segs.map(s => `<tr>
      <td style="padding:4px 8px;text-align:left;border:1px solid #d7e5e6;"><b>${s.name}</b></td>
      <td style="padding:4px 8px;text-align:right;border:1px solid #d7e5e6;">${s.seg}分</td>
      <td style="padding:4px 8px;text-align:right;border:1px solid #d7e5e6;">${cnt[s.key]}</td>
      <td style="padding:4px 8px;text-align:right;border:1px solid #d7e5e6;">${stats.scored?(cnt[s.key]/stats.scored*100).toFixed(1)+'%':'-'}</td>
    </tr>`).join('')}</tbody>
  </table>`;
  // 成绩表
  const headTds = `<th style="padding:5px 8px;border:1px solid #d7e5e6;background:#e6f0f1;text-align:center;">学号</th>
    <th style="padding:5px 8px;border:1px solid #d7e5e6;background:#e6f0f1;text-align:left;">姓名</th>
    ${cols.map(c => `<th style="padding:5px 8px;border:1px solid #d7e5e6;background:#e6f0f1;text-align:right;">${c.label}</th>`).join('')}
    ${analyzeId ? `<th style="padding:5px 8px;border:1px solid #d7e5e6;background:#e6f0f1;text-align:right;">排名</th>
                   <th style="padding:5px 8px;border:1px solid #d7e5e6;background:#e6f0f1;text-align:center;">等级</th>` : ''}`;
  const rowsTds = state.students.map(s => {
    const av = analyzeId ? num0((s.scores||{})[analyzeId]) : null;
    const g = analyzeId ? gradeOf(av) : null;
    return `<tr>
      <td style="padding:4px 8px;border:1px solid #d7e5e6;text-align:center;">${s.no}</td>
      <td style="padding:4px 8px;border:1px solid #d7e5e6;text-align:left;">${s.name}</td>
      ${cols.map(c => {
        const v = num0((s.scores||{})[c.id]);
        const miss = v == null;
        let styleExtra = '';
        if (!miss && c.isAnalyze && g) {
          styleExtra = `color:${g.color};font-weight:600;`;
        }
        return `<td style="padding:4px 8px;border:1px solid #d7e5e6;text-align:right;${miss?'background:rgba(237,113,75,0.06);color:#729294;':''}${styleExtra}">${miss?'缺':(Number.isInteger(v)?v:v.toFixed(1))}</td>`;
      }).join('')}
      ${analyzeId ? `<td style="padding:4px 8px;border:1px solid #d7e5e6;text-align:right;">${av==null?'':rankOf(state.students.indexOf(s))}</td>
                     <td style="padding:4px 8px;border:1px solid #d7e5e6;text-align:center;color:${g?g.color:'inherit'};font-weight:600;">${g?g.name:'—'}</td>` : ''}
    </tr>`;
  }).join('');
  const tblHtml = `<table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr>${headTds}</tr></thead><tbody>${rowsTds}</tbody></table>`;

  const title = state.fileName ? state.fileName.replace(/\.(xlsx|xls|csv)$/i,'') : '成绩分析报告';
  const root = document.createElement('div');
  root.id = 'gcPrintRoot';
  root.style.cssText = `
    position: absolute; left: -10000px; top: 0;
    width: 1120px; padding: 24px; background: #ffffff; color: #1e5a5e;
    font-family: -apple-system, "Helvetica Neue", "Microsoft YaHei", "PingFang SC", sans-serif;
    box-sizing: border-box;
  `;
  const analyzeColLabel = (analyzeId ? (state.scoreCols.find(c=>c.id===analyzeId)?.label || analyzeId) : '（未选）');
  root.innerHTML = `
    <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;border-bottom:2px solid #1e5a5e;padding-bottom:10px;">
      <div>
        <div style="font-size:22px;font-weight:700;color:#1e5a5e;">📊 ${title}</div>
        <div style="font-size:11px;color:#729294;margin-top:4px;">分析列：${analyzeColLabel}</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#729294;">TeachTools · 成绩分析器</div>
    </div>

    <div style="margin-top:16px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
      ${cardsHtml}
    </div>

    <div style="margin-top:22px;display:grid;grid-template-columns:1.1fr 1fr;gap:20px;">
      <div style="padding:14px;border:1px solid #d7e5e6;border-radius:10px;">
        <div style="font-size:13px;font-weight:600;color:#1e5a5e;margin-bottom:10px;">等级分布柱状图</div>
        ${barHtml}
      </div>
      <div style="padding:14px;border:1px solid #d7e5e6;border-radius:10px;">
        <div style="font-size:13px;font-weight:600;color:#1e5a5e;margin-bottom:10px;">等级占比饼图</div>
        ${pieHtml}
      </div>
    </div>

    <div style="margin-top:20px;padding:14px;border:1px solid #d7e5e6;border-radius:10px;">
      <div style="font-size:13px;font-weight:600;color:#1e5a5e;margin-bottom:8px;">等级汇总表</div>
      ${sumHtml}
    </div>

    ${includeDetail ? `
    <div style="margin-top:20px;padding:14px;border:1px solid #d7e5e6;border-radius:10px;">
      <div style="font-size:13px;font-weight:600;color:#1e5a5e;margin-bottom:8px;">成绩明细（按号数升序 · 共 ${state.students.length} 人）</div>
      <div style="overflow:hidden;">${tblHtml}</div>
    </div>` : ''}
  `;
  document.body.appendChild(root);
  return root;
}
async function exportPdf() {
  if (!state.students.length) { await gcAlert('暂无数据，先导入或加载示例再导出。'); return; }
  // 1) 文件名自定义（默认 xxx-成绩报告，不需要用户写 .pdf）
  const defaultName = ((state.fileName ? state.fileName.replace(/\.(xlsx|xls|csv)$/i,'') : '') || '成绩分析') + '-成绩报告';
  const userInput = await gcPrompt(
    '请输入 PDF 文件名（无需写 .pdf 后缀）：',
    '如：高二(3)班-期中数学',
    null,
    defaultName,
    '导出 PDF · 命名文件'
  );
  if (userInput == null) return; // 用户取消
  const filename = sanitizeFilename(userInput).replace(/\.pdf$/i, '') + '.pdf';

  // 2) 询问是否包含成绩明细大表（默认包含；取消 = 仅导出概览，PDF 更短）
  const includeDetail = await gcConfirm(
    '是否在 PDF 中包含【成绩明细】表格？\n\n✅ 确认 = 包含概览 + 每位学生成绩单（页数多）\n❌ 取消 = 仅导出概览（指标卡 + 柱图 + 饼图 + 汇总表，页数少）',
    '导出 PDF · 内容选择'
  );

  const old = document.getElementById('gcPrintRoot');
  if (old) old.remove();
  const root = buildPrintRoot(Boolean(includeDetail));
  try {
    const canvas = await html2canvas(root, {
      scale: 1.8, backgroundColor: '#ffffff', useCORS: false, logging: false
    });
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 16;
    const aw = pw - margin * 2;
    const ah = ph - margin * 2;
    const scaleByW = aw / canvas.width;
    const w = canvas.width * scaleByW;
    const h = canvas.height * scaleByW;
    // 分页逻辑：一页居中 / 多页切片（无页脚：用户不希望显示时间/来源/页号）
    if (h <= ah) {
      // 一页放得下：垂直居中，上下均匀留白
      const topY = margin + (ah - h) / 2;
      pdf.addImage(imgData, 'JPEG', margin, topY, w, h, undefined, 'FAST');
    } else {
      // 太长真分页：每页按 canvas 像素高度切片，续页自动衔接不截断
      const pagePxH = Math.round(ah / scaleByW);
      const totalPages = Math.ceil(canvas.height / pagePxH);
      const sliceCanvas = document.createElement('canvas');
      const sctx = sliceCanvas.getContext('2d');
      sliceCanvas.width = canvas.width;
      for (let i = 0; i < totalPages; i++) {
        if (i > 0) pdf.addPage();
        const yStart = i * pagePxH;
        const hSlice = Math.min(pagePxH, canvas.height - yStart);
        sliceCanvas.height = hSlice;
        sctx.clearRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sctx.drawImage(canvas, 0, yStart, canvas.width, hSlice, 0, 0, canvas.width, hSlice);
        const sliceData = sliceCanvas.toDataURL('image/jpeg', 0.93);
        const slicePdfH = hSlice * scaleByW;
        pdf.addImage(sliceData, 'JPEG', margin, margin, w, slicePdfH, undefined, 'FAST');
      }
    }
    pdf.save(filename);
  } catch (err) {
    await gcAlert(`导出 PDF 失败：${(err && err.message) || err}\n请检查浏览器是否允许 canvas 导出。`, '错误');
  } finally {
    const r = document.getElementById('gcPrintRoot'); if (r) r.remove();
  }
}

/* ---------- 学生报告 PDF ---------- */
async function exportStudentReport() {
  const stu = getFocusedStudent();
  const score = getFocusedScore();
  if (!stu || score == null) {
    await gcAlert('请先在「学生」页签查找并选择一名学生。');
    return;
  }
  const ok = await gcConfirm('确定导出「' + stu.name + '」的学生成绩报告 PDF 吗？', '导出学生报告');
  if (!ok) return;
  if (typeof window.html2canvas === 'undefined' || !window.jspdf) {
    await gcAlert('PDF 导出库没有加载成功，请刷新页面后重试。');
    return;
  }
  const stats = computeStats();
  const rank = getFocusedRank();
  const perc = getFocusedPercentile();
  const grade = getFocusedGrade();
  const cols = state.scoreCols || [];
  const rows = cols.map(function (c) {
    const v = num0((stu.scores || {})[c.id]);
    const ps = perColStats(c.id);
    const diff = (v != null && ps && ps.mean != null) ? (v - ps.mean) : null;
    return '<tr><td>' + c.label + '</td><td>' + (v == null ? '—' : v) + '</td><td>' +
      (ps && ps.mean != null ? ps.mean.toFixed(1) : '—') + '</td><td>' +
      (diff == null ? '—' : (diff > 0 ? '+' : '') + diff.toFixed(1)) + '</td></tr>';
  }).join('');
  const cls = (state.fileName || '成绩分析').replace(/\.(xlsx|xls|csv)$/i, '');
  const root = document.createElement('div');
  root.id = 'gcStudentPrintRoot';
  root.style.cssText = 'position:fixed;left:-10000px;top:0;width:760px;background:#fff;padding:36px 40px;font-family:"Microsoft YaHei",sans-serif;color:#1f2933;';
  root.innerHTML =
    '<div style="border-bottom:2px solid #1e5a5e;padding-bottom:12px;margin-bottom:18px;">' +
      '<div style="font-size:12px;color:#6b7c85;">' + cls + '</div>' +
      '<h1 style="margin:6px 0 0;font-size:24px;color:#1e5a5e;">学生成绩报告</h1>' +
    '</div>' +
    '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:18px;">' +
      '<div style="flex:1;min-width:160px;padding:14px 16px;background:#f3f8f8;border-radius:10px;"><div style="font-size:12px;color:#6b7c85;">学生</div><div style="font-size:20px;font-weight:700;margin-top:4px;">' + stu.name + '</div><div style="font-size:12px;color:#6b7c85;margin-top:2px;">学号 ' + String(stu.no).replace(/\s/g, '') + '</div></div>' +
      '<div style="flex:1;min-width:160px;padding:14px 16px;background:#f3f8f8;border-radius:10px;"><div style="font-size:12px;color:#6b7c85;">总分</div><div style="font-size:20px;font-weight:700;margin-top:4px;">' + (Number.isInteger(score) ? score : score.toFixed(1)) + '</div><div style="font-size:12px;color:#6b7c85;margin-top:2px;">' + (grade ? grade.name : '—') + ' · 班级第 ' + (rank == null ? '—' : rank) + ' 名</div></div>' +
      '<div style="flex:1;min-width:160px;padding:14px 16px;background:#f3f8f8;border-radius:10px;"><div style="font-size:12px;color:#6b7c85;">班级位置</div><div style="font-size:20px;font-weight:700;margin-top:4px;">' + (perc == null ? '—' : '超过 ' + perc.toFixed(0) + '%') + '</div><div style="font-size:12px;color:#6b7c85;margin-top:2px;">实考 ' + stats.scored + ' 人</div></div>' +
    '</div>' +
    '<h3 style="font-size:15px;margin:0 0 8px;">各科成绩与班级均分</h3>' +
    '<table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr style="background:#eef5f5;"><th style="padding:8px;border:1px solid #d9e4e4;text-align:left;">科目</th><th style="padding:8px;border:1px solid #d9e4e4;">个人</th><th style="padding:8px;border:1px solid #d9e4e4;">班均</th><th style="padding:8px;border:1px solid #d9e4e4;">与班均差</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div style="margin-top:18px;padding:12px 14px;background:#f7faf9;border-radius:9px;font-size:12px;color:#5b6b72;line-height:1.7;">说明：本报告由浏览器本地生成，数据仅来自当前导入的成绩表。' + (grade ? '当前等级：<b style="color:#1e5a5e;">' + grade.name + '</b>。' : '') + '</div>';
  document.body.appendChild(root);
  try {
    const canvas = await window.html2canvas(root, { scale: 2, backgroundColor: '#ffffff', useCORS: false, logging: false });
    const img = canvas.toDataURL('image/jpeg', 0.92);
    const jsPDF = window.jspdf.jsPDF;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const aw = pw - margin * 2, ah = ph - margin * 2;
    const ratio = Math.min(aw / canvas.width, ah / canvas.height);
    const w = canvas.width * ratio, h = canvas.height * ratio;
    pdf.addImage(img, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h, undefined, 'FAST');
    const safe = (stu.name || '学生').replace(/[\\/:*?"<>|]+/g, '_');
    pdf.save(cls + '-' + safe + '-成绩报告.pdf');
  } catch (err) {
    await gcAlert('导出学生报告失败：' + ((err && err.message) || err));
  } finally {
    root.remove();
  }
}

/* ---------- 事件绑定 ---------- */
async function bindGlobalEvents() {
  /* ---------- 统一认证初始化（requireLogin 永远不踢人，工具始终可用） ---------- */
  // 1. requireLogin
  let authResult = null;
  try {
    authResult = (typeof requireLogin === 'function') ? (await requireLogin()) : null;
  } catch (e) { console.error('[TT] requireLogin failed:', e); authResult = null; }
  const authLevel = (authResult && authResult.authLevel) || 'guest';
  const user      = (authResult && authResult.user) || null;
  const profile   = (authResult && authResult.profile) || null;

  // 2. 渲染顶栏身份
  try { if (typeof renderIdentityByLevel === 'function') renderIdentityByLevel(authLevel, user, profile); }
  catch (e) { console.error('[TT] renderIdentityByLevel error:', e); }

  // 3. 反馈按钮锁态
  try { if (typeof lockFeedbackIfNotLoggedIn === 'function') lockFeedbackIfNotLoggedIn(authLevel); }
  catch (e) { console.error('[TT] lockFeedback error:', e); }

  // 4. 反馈弹窗
  try { if (typeof initFeedbackModalAnyPage === 'function') initFeedbackModalAnyPage(); }
  catch (e) { console.error('[TT] initFeedbackModalAnyPage error:', e); }

  // 5. 监听登录态变化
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

  // 6. 侧栏切换：已由 js/app.js 的 initSidebarToggle() 统一接管

  // 上传按钮 → file input
  document.getElementById('gcPickFileBtn').addEventListener('click', () => document.getElementById('gcFileInput').click());
  document.getElementById('gcFileInput').addEventListener('change', onFileChange);
  document.getElementById('gcDemoBtn').addEventListener('click', loadDemo);

  // 阈值：重置按钮（回到默认 3 档：优90 / 良75 / 中60）
  const gcResetThEl = document.getElementById('gcResetTh');
  if (gcResetThEl) {
    gcResetThEl.addEventListener('click', () => {
      state.thresholds = [
        { id: 't_a', name: '优', min: 90, color: DEFAULT_THRESHOLD_PALETTE[0] },
        { id: 't_b', name: '良', min: 75, color: DEFAULT_THRESHOLD_PALETTE[1] },
        { id: 't_c', name: '中', min: 60, color: DEFAULT_THRESHOLD_PALETTE[2] },
      ];
      clampThresholds();
      onThresholdChange();  // 代码主动式提交：会 clamp + 重建 DOM + 重渲染
    });
  }
  // 阈值：添加等级按钮（在最低线下方追加一个默认新档）
  const gcAddThBtn = document.getElementById('gcAddThresholdBtn');
  if (gcAddThBtn) {
    gcAddThBtn.addEventListener('click', () => {
      const list = state.thresholds.slice().sort((x, y) => y.min - x.min);
      const lowest = list.length ? list[list.length - 1].min : 60;
      const nextMin = Math.max(0, Math.min(300, Math.round(lowest - 10)));
      const nextIdx = list.length;
      const nextColor = DEFAULT_THRESHOLD_PALETTE[nextIdx % DEFAULT_THRESHOLD_PALETTE.length];
      const nowT = Date.now();
      state.thresholds = [
        ...state.thresholds,
        { id: `t_new_${nowT}_${Math.random().toString(36).slice(2, 6)}`, name: `等级${nextIdx + 1}`, min: nextMin, color: nextColor },
      ];
      clampThresholds();
      onThresholdChange();
    });
  }
  document.getElementById('gcAnalyzeCol').addEventListener('change', onAnalyzeChange);

  // 搜索（点击"查找" / 回车 / 输入框清空 触发）
  //  1) 输入为空：取消聚焦 → 重绘所有组件去掉对照信息
  //  2) 输入非空：学号/姓名 精确匹配（用户会打全名）
  //     · 命中 → focusedStudent = {no, name} + renderAll（指标卡/柱/饼/汇总/明细全部重绘对照）
  //     · 未命中 → 取消聚焦 + 红色提示
  const sInput = document.getElementById('gcSearchInput');
  const doLookup = () => runSearch();
  sInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); doLookup(); }
  });
  let sTimer = null;
  sInput.addEventListener('input', () => {
    clearTimeout(sTimer);
    sTimer = setTimeout(() => {
      // 仅当输入清空时立即取消聚焦，其他情况等用户点击查找或回车
      if (!(sInput.value || '').trim()) doLookup();
    }, 180);
  });
  document.getElementById('gcSearchNext').addEventListener('click', doLookup);

  // 四页签
  document.querySelectorAll('[data-gc-tab]').forEach(function (btn) {
    btn.addEventListener('click', function () { switchGcTab(btn.getAttribute('data-gc-tab')); });
  });
  // 一分一段步长
  const segStep = document.getElementById('gcSegStep');
  if (segStep) segStep.addEventListener('change', renderScoreDistribution);
  // 学科满分
  const subjectFull = document.getElementById('gcSubjectFullMark');
  if (subjectFull) subjectFull.addEventListener('change', renderSubjectOverview);
  // 临界生“查看” → 定位学生
  const critWrap = document.getElementById('gcCriticalWrap');
  if (critWrap) critWrap.addEventListener('click', function (e) {
    if (!(e.target instanceof Element)) return;
    const btn = e.target.closest('[data-gc-focus-no]');
    if (!btn) return;
    focusStudentByNo(btn.getAttribute('data-gc-focus-no'));
  });
  // 学生报告
  const stuPdfBtn = document.getElementById('gcExportStudentPdf');
  if (stuPdfBtn) stuPdfBtn.addEventListener('click', exportStudentReport);

  // 导出（Excel 按钮已按用户要求删除，故仅当 DOM 存在时才绑定，避免报错）
  const pdfBtn = document.getElementById('gcExportPdf');
  if (pdfBtn) pdfBtn.addEventListener('click', exportPdf);
  const xlsBtn = document.getElementById('gcExportXls');
  if (xlsBtn) xlsBtn.addEventListener('click', exportExcel);
}

/* ---------- 导入处理 ---------- */
async function onFileChange(e) {
  const file = (e.target.files && e.target.files[0]);
  e.target.value = '';
  if (!file) return;
  document.getElementById('gcImportHint').textContent = `正在解析 ${file.name}…`;
  try {
    const wb = await readWorkbookAsync(file);
    importWorkbookToState(wb, file.name);
    renderAll();   // 内部 updateImportHint() 统一同步「已导入」提示（文件名/人数/列数取自实际 state）
  } catch (err) {
    document.getElementById('gcImportHint').textContent = '❌ 导入失败，请检查文件格式';
    await gcAlert(`导入失败：${(err && err.message) || err}\n\n支持格式：.xlsx / .xls / .csv\n期望表头：学号/号数 | 姓名 | 若干分数列。`, '导入失败');
  }
}
function readWorkbookAsync(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.onload = (ev) => {
      try {
        const data = new Uint8Array(ev.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        resolve(wb);
      } catch (e) { reject(e); }
    };
    reader.readAsArrayBuffer(file);
  });
}

/* ============== 工具通用函数 ==============
   侧边栏切换 + Feedback 弹窗均已由 js/app.js 统一接管：
   - initSidebarToggle()        ：切换逻辑（默认展开、不记忆状态；锁定页强制展开）
   - initFeedbackModalAnyPage() ：未登录锁定拦截、统一 submitFeedback、关闭后清空输入框 */

/* ---------- DOM Ready ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  await bindGlobalEvents();
  clampThresholds();
  syncThresholdInputs();
  // 如果 localStorage 里有上次手动修改后保存的学生/列数据，优先恢复（避免手动改的东西被刷新冲掉）
  try {
    const saved = safeGet('tt_gc_students', null);
    const savedCols = safeGet('tt_gc_scoreCols', null);
    if (Array.isArray(saved) && saved.length && Array.isArray(savedCols) && savedCols.length) {
      state.students = saved;
      state.scoreCols = savedCols;
      state.analyzeColId = safeGet('tt_gc_analyzeColId', state.analyzeColId);
      const fn = safeGet('tt_gc_fileName', null);
      if (fn) state.fileName = fn;
    }
  } catch (_) {}
  rebuildAnalyzeSelect();
  renderAll();
});
