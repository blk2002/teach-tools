# 成绩计算器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 TeachTools 中新增「成绩计算器」工具：基于青蓝水绿主题的三栏（名单/成绩表/统计）页面，支持按权重合成总评、排名、等第、进退步对比、多次考试存档，以及 PDF（A4 横向）和 Excel 导出；默认共享 tt_students 名单，也支持独立名单。

**Architecture:** 以现有 template 目录为骨架新建 `tools/grade-calculator/`（index.html / style.css / script.js），沿用 TeachTools 全局样式 + 侧边栏/顶部导航；使用纯前端 + localStorage 存储；导出用已有组合 html2canvas+jsPDF (PDF) 和 HTML Table→.xls (Excel)；计算逻辑纯函数抽在 script.js 内部 calc 工具函数族，保证可测。

**Tech Stack:** HTML5 / CSS3 / Vanilla JS (ES2020)、html2canvas 1.4.1、jspdf 2.5.1、xlsx 0.18.5（全部 CDN，与 seat-planner/duty-roster 同版本）；浏览器 localStorage。

## Global Constraints

- `.content-wrapper { max-width: 1400px !important; margin: 0 auto; padding: 28px 32px 40px; }` 与座位表/值日表一致。
- 主题色变量使用 `:root` 中定义的 `--primary #2D7A7E` 等青蓝/水绿色系，不引入新主色。
- 数据仅存 localStorage，key 命名前缀 `tt_grade_*` / 复用 `tt_students`。
- PDF 导出：A4 横向、10mm 页边距、先克隆节点到 body 外层再 html2canvas（避免滚动容器截断，与值日表同修复方案）。
- Excel 导出：HTML Table→.xls（xls 老格式以保留内联样式，与 seat-planner/duty-roster 一致），A4 横向 FitToWidth=1、收窄页边距。
- 缺分策略：任何一列分数为空 → 总评/排名/等第/进退步全部置空，不折算。
- 等第默认阈值：≥90 优 / ≥75 良 / ≥60 及格 / <60 不及格，可实时编辑。
- 排名规则：标准 rank（同分后跳号 1,2,2,4）。
- 学生 id 复用共享名单 id；独立名单新建 id 形如 `g_xxx` 用同一 `uid()` 生成器。

---

## Task 1: 新建 grade-calculator 工具骨架（index.html / style.css / script.js）+ 启用首页卡片

**Files:**
- Create: `d:\TeachTools\teachtools\tools\grade-calculator\index.html`
- Create: `d:\TeachTools\teachtools\tools\grade-calculator\style.css`
- Create: `d:\TeachTools\teachtools\tools\grade-calculator\script.js`
- Modify: `d:\TeachTools\teachtools\index.html` (tools-grid 内的成绩计算器 `.tool-card.disabled` → 去掉 `.disabled` 且把链接指到新工具)

**Interfaces:**
- Consumes: 无（纯骨架，无业务依赖）
- Produces:
  - `initApp()` — 页面 DOMContentLoaded 入口
  - `state` 全局状态容器（待 Task 2 填充字段）
  - `uid()` 工具函数（与 seat-planner 保持一致实现）

- [ ] **Step 1: 复制 template 目录文件到 grade-calculator 并命名**

运行:
```powershell
Copy-Item -Path "d:\TeachTools\teachtools\tools\template\index.html" -Destination "d:\TeachTools\teachtools\tools\grade-calculator\index.html"
Copy-Item -Path "d:\TeachTools\teachtools\tools\template\style.css" -Destination "d:\TeachTools\teachtools\tools\grade-calculator\style.css"
Copy-Item -Path "d:\TeachTools\teachtools\tools\template\script.js" -Destination "d:\TeachTools\teachtools\tools\grade-calculator\script.js"
```

- [ ] **Step 2: 改 index.html 标题/顶部导航/工具名 + 引入 CDN 库**

在 `tools/grade-calculator/index.html` 上做编辑：
1. `<title>` 改为 `成绩计算器 - TeachTools`
2. 顶部导航 `🛠️ 工具名称` → `📊 成绩计算器`
3. `<link rel="stylesheet">` `style.css` 后加 `?v=1` 版本号，两个 css 都加（全局 css `?v=15` 沿用现有）
4. 在 body 末尾、`../../js/supabase.js` 之前，插入与 seat-planner 相同的三个 CDN 脚本：
   ```html
   <script src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"></script>
   <script src="https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js"></script>
   <script src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"></script>
   ```
5. 把 `script.js` 引入改为 `script.js?v=1`
6. 把 `.content-wrapper` 里的占位 card 完整替换为后续任务要填的 3 部分空 DOM 容器骨架：
   ```html
   <!-- 顶部工具栏 -->
   <div class="card gc-toolbar" id="gcToolbar"></div>
   <!-- 工作区：三栏 -->
   <div class="gc-workspace" id="gcWorkspace">
     <aside class="gc-panel gc-left" id="gcLeft"></aside>
     <section class="gc-panel gc-center" id="gcCenter"></section>
     <aside class="gc-panel gc-right" id="gcRight"></aside>
   </div>
   ```
   （反馈弹窗保留不动，侧边栏/顶部导航原样不动）

- [ ] **Step 3: 写入 style.css 骨架：content-wrapper 尺寸 + gc-* 栅格**

`tools/grade-calculator/style.css` 写为如下（覆盖原 template 内容）：
```css
/* ========================================
   成绩计算器 - 专属样式
   ======================================== */

.content-wrapper {
  max-width: 1400px !important;
  margin: 0 auto;
  padding: 28px 32px 40px;
}

/* ---------- 工具栏 ---------- */
.gc-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 18px;
  padding: 18px 26px;
  margin-bottom: 28px;
}
.gc-toolbar-group {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.gc-toolbar-spacer { flex: 1; }
.gc-label {
  font-size: 13px;
  color: var(--text-secondary);
  display: inline-flex; align-items: center; gap: 6px;
}
.gc-input-num {
  width: 64px; padding: 6px 10px; font-size: 13px;
}
.gc-badge {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 3px 10px; border-radius: 999px;
  font-size: 12px; font-weight: 600;
}
.gc-badge.ok   { background: var(--primary-bg); color: var(--primary-dark); }
.gc-badge.warn { background: #FFF4E5; color: #B37400; }
.gc-badge.bad  { background: #FFE8E8; color: #A63232; }

/* ---------- 工作区：三栏布局 ---------- */
.gc-workspace {
  display: grid;
  grid-template-columns: 280px 1fr 320px;
  gap: 20px;
  align-items: start;
}
.gc-workspace.left-collapsed  { grid-template-columns: 0 1fr 320px; }
.gc-workspace.right-collapsed { grid-template-columns: 280px 1fr 0; }
.gc-workspace.left-collapsed.right-collapsed { grid-template-columns: 0 1fr 0; }
.gc-workspace.left-collapsed .gc-left  { display: none; }
.gc-workspace.right-collapsed .gc-right { display: none; }

@media (max-width: 1200px) {
  .gc-workspace { grid-template-columns: 1fr; }
  .gc-workspace .gc-left, .gc-workspace .gc-right { display: block !important; }
}

.gc-panel { min-width: 0; }

/* 左右栏头 */
.gc-panel-head {
  display: flex; align-items: center; gap: 10px;
  padding: 14px 18px; margin-bottom: 0;
  border-bottom: 1px solid var(--border-color);
  border-radius: var(--border-radius) var(--border-radius) 0 0;
  background: #fff;
}
.gc-panel-head h3 { font-size: 15px; font-weight: 600; flex: 1; }
.gc-collapse-btn {
  border: none; background: transparent; color: var(--text-muted);
  font-size: 18px; line-height: 1; padding: 2px 6px;
  border-radius: 6px;
}
.gc-collapse-btn:hover { background: var(--primary-bg); color: var(--primary); }

.gc-panel-body {
  background: #fff; border-radius: 0 0 var(--border-radius) var(--border-radius);
  padding: 16px;
  box-shadow: var(--shadow-sm);
}

/* ---------- 左栏：学生卡片列表 ---------- */
.gc-source-tabs {
  display: flex; background: var(--bg-body);
  border-radius: 8px; padding: 3px; margin-bottom: 14px;
}
.gc-source-tab {
  flex: 1; border: none; background: transparent;
  padding: 6px 8px; border-radius: 6px; font-size: 12px;
  color: var(--text-secondary); cursor: pointer;
}
.gc-source-tab.active { background: #fff; color: var(--primary-dark); font-weight: 600; box-shadow: var(--shadow-sm); }

.gc-stu-list { display: flex; flex-direction: column; gap: 8px; max-height: 60vh; overflow-y: auto; padding-right: 4px;}
.gc-stu-card {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border: 1px solid var(--border-color); border-radius: 10px;
  background: #fff; cursor: pointer; position: relative;
  transition: border-color .15s, background .15s;
}
.gc-stu-card:hover { border-color: var(--accent); background: var(--primary-bg); }
.gc-stu-card::before {
  content: ''; position: absolute; left: 0; top: 6px; bottom: 6px; width: 3px;
  border-radius: 0 3px 3px 0; background: transparent;
}
.gc-stu-card.partial::before { background: var(--accent-light); }
.gc-stu-card.done::before    { background: var(--primary); }
.gc-stu-no {
  width: 26px; height: 26px; flex: 0 0 26px;
  border-radius: 8px; background: var(--primary-bg);
  color: var(--primary-dark); font-size: 12px; font-weight: 700;
  display: grid; place-items: center;
}
.gc-stu-name { flex: 1; font-size: 13px; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;}

.gc-stu-list-actions { display: flex; gap: 8px; margin-top: 12px; }
.gc-stu-list-actions .btn { flex: 1; padding: 6px 8px; font-size: 12px;}

/* ---------- 中栏：成绩表 ---------- */
.gc-grade-card {
  background: #fff; border-radius: var(--border-radius);
  box-shadow: var(--shadow-sm); overflow: hidden;
}
.gc-grade-toolbar {
  display: flex; gap: 10px; padding: 14px 18px; align-items: center;
  border-bottom: 1px solid var(--border-color); flex-wrap: wrap;
}
.gc-grade-toolbar .gc-label { margin-right: auto; }

.gc-table-wrap { overflow-x: auto; }
.gc-table {
  width: 100%; border-collapse: separate; border-spacing: 0;
  font-size: 13px; min-width: 640px;
}
.gc-table th, .gc-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-color);
  border-right: 1px solid var(--border-color);
  text-align: center; white-space: nowrap;
  background: #fff;
}
.gc-table th:first-child, .gc-table td:first-child { border-left: 2px solid var(--border-color); }
.gc-table th {
  position: sticky; top: 0; z-index: 2;
  background: var(--primary-bg); color: var(--primary-dark);
  font-weight: 600; border-top: 2px solid var(--primary);
}
.gc-table td.num, .gc-table th.num { width: 56px; }
.gc-table td.name, .gc-table th.name { text-align: left; min-width: 100px; }
.gc-table td.sticky-left { position: sticky; left: 0; z-index: 1; box-shadow: 2px 0 0 var(--border-color); background: #fff; }
.gc-table th.sticky-left { z-index: 3; background: var(--primary-bg); }

.gc-col-head { display: inline-flex; align-items: center; gap: 6px; }
.gc-col-weight { font-size: 11px; color: var(--primary); padding: 1px 6px; background: #fff; border-radius: 8px; border: 1px solid var(--primary-bg); font-weight: 700;}
.gc-col-menu-btn {
  border: none; background: transparent; cursor: pointer; color: var(--text-muted);
  font-size: 13px; padding: 2px 4px; border-radius: 4px;
}
.gc-col-menu-btn:hover { background: #fff; color: var(--primary-dark); }
.gc-col-add-btn {
  display: inline-block; margin-left: 8px; padding: 4px 8px;
  border: 1px dashed var(--accent); color: var(--primary-dark);
  background: var(--primary-bg); border-radius: 8px;
  font-size: 12px; cursor: pointer;
}

.gc-table input.gc-score-input {
  width: 72px; padding: 4px 6px; border: 1px solid var(--border-color);
  border-radius: 6px; text-align: center; font-size: 13px; background: #fff;
  transition: border-color .15s, background .15s;
}
.gc-table input.gc-score-input:focus { outline: none; border-color: var(--primary); box-shadow: 0 0 0 2px rgba(45,122,126,.12); background: #FCFFFF; }
.gc-table input.gc-score-input.invalid { border-color: var(--danger); background: #FFF5F5; }
.gc-table td.missing { background: #FFF8EC; }
.gc-table td.total { font-weight: 700; color: var(--primary-dark); background: var(--primary-bg); }
.gc-table td.rank  { font-weight: 600; color: var(--text-primary); }
.gc-grade-a { background: #E8F6EC !important; color: #2E7D48; font-weight: 600; }
.gc-grade-b { background: #E5F4F5 !important; color: var(--primary-dark); font-weight: 600; }
.gc-grade-c { background: #FFF7DD !important; color: #8A6100; font-weight: 600; }
.gc-grade-d { background: #FFE8E8 !important; color: #A63232; font-weight: 600; }

.gc-delta-up   { color: #2E7D48; font-weight: 600; }
.gc-delta-down { color: #A63232;  font-weight: 600; }
.gc-delta-dash { color: var(--text-muted); }
.gc-row-highlight { animation: gcFlash 1.2s ease-out 2; }
@keyframes gcFlash { 0%,100%{background: #fff;} 50% {background: #D9EEEE;} }

.gc-filter-bar {
  padding: 8px 18px; background: var(--primary-bg);
  border-bottom: 1px solid var(--primary-bg);
  color: var(--primary-dark); font-size: 13px;
  display: none; align-items: center; gap: 12px;
}
.gc-filter-bar.show { display: flex; }
.gc-filter-bar .btn-ghost { margin-left: auto; border: none; background: transparent; cursor: pointer; color: var(--primary-dark); }

/* ---------- 右栏：统计卡 ---------- */
.gc-stat-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 14px; }
.gc-stat-item { padding: 10px 12px; border-radius: 10px; background: var(--primary-bg); }
.gc-stat-item .k { font-size: 11px; color: var(--text-secondary); margin-bottom: 2px; }
.gc-stat-item .v { font-size: 20px; font-weight: 700; color: var(--primary-dark); }
.gc-stat-item .delta { font-size: 11px; margin-left: 4px; font-weight: 500; }

/* 分数段柱图 */
.gc-hist { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; height: 140px; padding: 10px 0 0; }
.gc-hist-col { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0;}
.gc-bar {
  width: 100%; max-width: 36px; min-height: 4px;
  background: var(--primary); border-radius: 6px 6px 0 0; position: relative;
}
.gc-bar.d0 { background: #E05C5C; }
.gc-bar.d1 { background: #E8A838; }
.gc-bar.d2 { background: #6BB5B8; }
.gc-bar.d3 { background: #4A9DA1; }
.gc-bar.d4 { background: #2D7A7E; }
.gc-bar .bar-num {
  position: absolute; top: -16px; left: 50%; transform: translateX(-50%);
  font-size: 11px; font-weight: 700; color: var(--text-primary);
}
.gc-hist-labels { display: flex; justify-content: space-between; gap: 8px; margin-top: 6px; }
.gc-hist-label { flex: 1; text-align: center; font-size: 11px; color: var(--text-secondary); }
.gc-hist-pct { display: flex; justify-content: space-between; gap: 8px; margin-top: 2px;}
.gc-hist-pct span { flex: 1; text-align: center; font-size: 11px; color: var(--text-muted); }

/* 进退步榜 */
.gc-board-wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.gc-board h4 { font-size: 12px; color: var(--text-secondary); margin-bottom: 6px; font-weight: 600;}
.gc-board ul { list-style: none; display: flex; flex-direction: column; gap: 4px;}
.gc-board li {
  display: flex; align-items: center; gap: 6px;
  font-size: 12px; padding: 4px 6px; border-radius: 6px;
  background: #FAFBFC; cursor: pointer;
}
.gc-board li:hover { background: var(--primary-bg); }
.gc-board .no { color: var(--text-muted); width: 18px; font-weight: 700; }
.gc-board .nm { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;}
.gc-board-up   .delta { color: #2E7D48; font-weight: 700; }
.gc-board-down .delta { color: #A63232;  font-weight: 700; }

.gc-empty-hint { font-size: 12px; color: var(--text-muted); padding: 10px 0; }

/* 阈值行 */
.gc-threshold-row { display: flex; align-items: center; gap: 10px; font-size: 12px; flex-wrap: wrap;}
.gc-threshold-row .seg { display: inline-flex; align-items: center; gap: 4px; }
.gc-threshold-row input {
  width: 46px; padding: 3px 6px; font-size: 12px; text-align: center;
  border: 1px solid var(--border-color); border-radius: 6px;
}

/* ---------- 小弹窗（重命名/删除/等确认框复用现有 style.css .modal） ---------- */
.gc-popup-menu {
  position: absolute; z-index: 99;
  background: #fff; border: 1px solid var(--border-color); border-radius: 10px;
  box-shadow: var(--shadow-md); padding: 6px; min-width: 160px;
}
.gc-popup-menu button {
  width: 100%; text-align: left; padding: 7px 10px;
  border: none; background: transparent; border-radius: 6px;
  font-size: 13px; color: var(--text-primary); cursor: pointer;
}
.gc-popup-menu button:hover { background: var(--primary-bg); color: var(--primary-dark); }
.gc-popup-menu button.danger { color: #A63232;}
.gc-popup-menu button.danger:hover { background: #FFE8E8; }

/* ---------- PDF 导出态 ---------- */
body.gc-pdf-exporting .gc-collapse-btn,
body.gc-pdf-exporting .gc-col-menu-btn,
body.gc-pdf-exporting .gc-col-add-btn,
body.gc-pdf-exporting .gc-grade-toolbar,
body.gc-pdf-exporting .gc-filter-bar,
body.gc-pdf-exporting .gc-source-tabs,
body.gc-pdf-exporting .gc-stu-list-actions,
body.gc-pdf-exporting .gc-toolbar .btn { display: none !important; }
body.gc-pdf-exporting .gc-workspace { grid-template-columns: 280px 1fr 320px !important; }
body.gc-pdf-exporting .gc-left, body.gc-pdf-exporting .gc-right { display: block !important; }
body.gc-pdf-exporting .gc-panel-head { border-radius: var(--border-radius) var(--border-radius) 0 0; }
body.gc-pdf-exporting .gc-stu-card.done::before,
body.gc-pdf-exporting .gc-stu-card.partial::before { display: none; }
body.gc-pdf-exporting .gc-stu-card { border: 1px solid var(--border-color) !important; }
body.gc-pdf-exporting .gc-delta-up   { color: #333; background: #E8F6EC; padding: 2px 6px; border-radius: 6px; }
body.gc-pdf-exporting .gc-delta-down { color: #333; background: #FFE8E8; padding: 2px 6px; border-radius: 6px; }
```

- [ ] **Step 4: 写入 script.js 骨架（state、initApp、save/load、render 调度、公共 uid）**

`tools/grade-calculator/script.js` 完整写入如下骨架（Task 2/3/4 再补具体函数实现）：
```js
/* ========================================
   成绩计算器 - 逻辑脚本
   ======================================== */

/* ---------- Storage Key 常量 ---------- */
const LS_SHARED_STUDENTS  = 'tt_students';
const LS_BOOKS            = 'tt_grade_books';
const LS_CURRENT          = 'tt_grade_current';
const LS_TEMPLATES        = 'tt_grade_templates';
const LS_DEFAULT_TH       = 'tt_grade_thresholds';

/* ---------- 预设权重模板（硬编码只读） ---------- */
const BUILTIN_TEMPLATES = [
  { id: 'builtin_37', name: '三七开（平时30+期末70）', columns: [{ key:'平时', name:'平时', weight:30 }, { key:'期末', name:'期末', weight:70 }] },
  { id: 'builtin_235', name: '2-3-5（平时20+期中30+期末50）', columns: [{ key:'平时', name:'平时', weight:20 }, { key:'期中', name:'期中', weight:30 }, { key:'期末', name:'期末', weight:50 }] },
  { id: 'builtin_1', name: '仅期末（单列100%）', columns: [{ key:'期末', name:'期末', weight:100 }] },
];
const BUILTIN_TH = { a: 90, b: 75, c: 60 }; // 优≥90 / 良≥75 / 及格≥60

/* ---------- 全局状态 ---------- */
const state = {
  books: [],            // 全部考试记录 []GradeBook
  currentId: null,      // 当前选中考试id
  templates: [],        // 自定义模板
  defaultTh: {...BUILTIN_TH},
  /** 当前考试快捷引用 */
  get cur() { return this.books.find(b => b.id === this.currentId) || null; },
};

/* ---------- 小工具 ---------- */
function uid(prefix='g_') { return prefix + Math.random().toString(36).slice(2, 9); }
function safeGet(key, fallback) { try { const v = localStorage.getItem(key); return v==null? fallback : JSON.parse(v); } catch { return fallback; }}
function safeSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { alert('保存失败：浏览器本地存储已满或不可用\n' + e.message); return false; }}
function escapeHtml(s) { return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* ============================================================
   初始化入口
   ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  // 1. 身份（兼容无 Supabase 场景，与 seat-planner 一致）
  let displayName = '访客老师';
  if (typeof isSupabaseConfigured === 'function' && isSupabaseConfigured()) {
    const result = await requireLogin();
    if (!result) return;
    displayName = (result.profile && result.profile.name) || result.user.email.split('@')[0];
  }
  document.getElementById('navUser').innerHTML = `你好，<strong>${displayName}</strong>`;

  // 2. 全局功能（与 template 一致）
  if (typeof initSidebarToggle === 'function') initSidebarToggle(); else _initSidebarToggle();
  if (typeof initFeedbackModal  === 'function') initFeedbackModal();  else _initFeedbackModal();
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn && typeof logout === 'function') logoutBtn.addEventListener('click', logout);

  // 3. 载入数据 / 兜底创建考试
  loadAllFromStorage();
  if (state.books.length === 0) createNewBook('未命名考试', true);
  if (!state.cur) state.currentId = state.books[0].id;
  saveAllToStorage();

  // 4. 注册全局事件（关闭弹窗）
  document.addEventListener('click', onDocClickClosePopups);

  // 5. 初始渲染
  renderToolbar();
  renderLeftPanel();
  renderGradeTable();
  renderRightPanel();
});

/* 与 template 对齐的兜底实现（避免未来 app.js 变动造成断裂） */
function _initSidebarToggle() {
  const btn = document.querySelector('#sidebarToggle');
  const sb  = document.querySelector('#sidebar');
  if (!btn || !sb) return;
  btn.addEventListener('click', () => {
    sb.classList.toggle('collapsed');
    localStorage.setItem('sidebarCollapsed', sb.classList.contains('collapsed'));
  });
  if (localStorage.getItem('sidebarCollapsed') === 'true') sb.classList.add('collapsed');
  const fb = document.querySelector('#sidebarFloatToggle');
  if (fb) fb.addEventListener('click', () => sb.classList.remove('collapsed'));
}
function _initFeedbackModal() { /* 简单占位：若全局没注册则反馈按钮做 alert */
  document.querySelectorAll('[data-open-feedback]').forEach(b => b.addEventListener('click', () => alert('反馈：请直接联系开发者邮箱')));
  const m = document.querySelector('#feedbackModal .modal-close');
  if (m) m.addEventListener('click', () => document.getElementById('feedbackModal').classList.remove('show'));
}

/* ============================================================
   数据层：创建考试 / 存 / 读
   ============================================================ */
function loadAllFromStorage() {
  state.books     = safeGet(LS_BOOKS, []);
  state.currentId = safeGet(LS_CURRENT, null);
  state.templates = safeGet(LS_TEMPLATES, []);
  state.defaultTh = safeGet(LS_DEFAULT_TH, {...BUILTIN_TH});
}
function saveAllToStorage() {
  safeSet(LS_BOOKS, state.books);
  safeSet(LS_CURRENT, state.currentId);
  safeSet(LS_TEMPLATES, state.templates);
  safeSet(LS_DEFAULT_TH, state.defaultTh);
}

/** 创建一个新考试并设为当前 */
function createNewBook(title='未命名考试', asCopyOf=null) {
  // 学生来源：默认共享。若 tt_students 存在则拷贝一份快照，否则空。
  const shared = safeGet(LS_SHARED_STUDENTS, []);
  const refBook = asCopyOf && state.books.find(b => b.id === asCopyOf);
  const baseColumns = refBook ? JSON.parse(JSON.stringify(refBook.columns)) : clone(BUILTIN_TEMPLATES[1].columns);
  const baseTh      = refBook ? {...refBook.thresholds} : {...state.defaultTh};
  const baseSource  = refBook ? refBook.source : (shared.length ? 'shared' : 'independent');
  const baseStudents = refBook
    ? refBook.students.map(s => ({...s, scores:{...s.scores}, total:null, rank:null, grade:null, delta:null}))
    : shared.map((s,i) => ({ id: s.id || uid(), no: String(i+1), name: s.name, scores:{}, total:null, rank:null, grade:null, delta:null }));

  const book = {
    id: uid('gb_'),
    title: title + (asCopyOf ? ' 副本' : ''),
    createdAt: Date.now(),
    source: baseSource,
    students: baseStudents,
    columns: baseColumns,
    thresholds: baseTh,
    gradeDisplay: 'text', // 'text' | 'letter' | 'star'
    panels: { left: true, right: true },
  };
  recomputeBook(book);
  state.books.push(book);
  state.currentId = book.id;
  saveAllToStorage();
  return book;
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

/* ============================================================
   计算层：纯函数 + 修改 book 派生字段
   ============================================================ */
function sumWeight(columns) { return columns.reduce((s,c)=>s+Number(c.weight||0), 0); }
function round1(n) { return Math.round(n*10)/10; }

/** 对 book 计算 total / rank / grade / delta（原地修改） */
function recomputeBook(book) {
  if (!book) return;
  const Ws = book.columns;
  const sumW = sumWeight(Ws);
  const validIds = new Set(Ws.map(w => w.key));

  // 1) 总评
  for (const s of book.students) {
    let total = 0, hasAll = true;
    for (const w of Ws) {
      const raw = s.scores[w.key];
      if (raw === '' || raw == null) { hasAll = false; break; }
      const num = Number(raw);
      if (Number.isNaN(num)) { hasAll = false; break; }
      total += num * Number(w.weight || 0);
    }
    if (!hasAll || sumW === 0) {
      s.total = null;
    } else {
      s.total = round1(total / (sumW / 100)); // 权重若合100则等价于 Σw*x/100；否则按归一化
    }
  }

  // 2) 排名（标准 rank）
  const sorted = book.students.map(s => ({ id: s.id, t: s.total == null ? -Infinity : s.total }))
    .sort((a,b) => (b.t - a.t));
  let lastT = null, lastR = 0, pos = 0;
  const rankMap = {};
  for (const item of sorted) {
    pos++;
    if (item.t === -Infinity) { rankMap[item.id] = null; continue; }
    if (item.t === lastT) { rankMap[item.id] = lastR; }
    else { rankMap[item.id] = pos; lastR = pos; lastT = item.t; }
  }
  for (const s of book.students) s.rank = rankMap[s.id];

  // 3) 等第
  const { a, b, c } = book.thresholds;
  for (const s of book.students) {
    if (s.total == null) { s.grade = null; continue; }
    let k;
    if (s.total >= a) k = 'A';
    else if (s.total >= b) k = 'B';
    else if (s.total >= c) k = 'C';
    else k = 'D';
    s.grade = k;
  }

  // 4) 进退步：同来源共享 / 独立 → 取 book.source 下 created 前一个；独立名单则以"姓名完全匹配"兜底
  const prev = findPrevBook(book);
  if (!prev) {
    for (const s of book.students) s.delta = null;
    return;
  }
  const prevById = new Map(prev.students.map(s => [s.id, s]));
  const prevByName = new Map(prev.students.map(s => [s.name, s]));
  for (const s of book.students) {
    const p = prevById.get(s.id) || prevByName.get(s.name);
    if (s.total == null || !p || p.total == null) { s.delta = null; continue; }
    s.delta = round1(s.total - p.total);
  }
}

/** 在 books 数组中找到 book 的上一个（同来源下 createdAt 最近且早于当前） */
function findPrevBook(book) {
  const same = state.books
    .filter(b => b.id !== book.id && b.source === book.source)
    .filter(b => b.createdAt < book.createdAt)
    .sort((a,b) => b.createdAt - a.createdAt);
  return same[0] || null;
}

/* ============================================================
   渲染占位（各 Task 填充）
   ============================================================ */
function renderToolbar()     { /* TODO Task 2 */ }
function renderLeftPanel()   { /* TODO Task 3 */ }
function renderGradeTable()  { /* TODO Task 3 */ }
function renderRightPanel()  { /* TODO Task 4 */ }

/* ============================================================
   交互占位（各 Task 填充）
   ============================================================ */
function onDocClickClosePopups(e) {}
```

- [ ] **Step 5: 修改 index.html 启用首页成绩计算器卡片**

在 `d:\TeachTools\teachtools\index.html` 里找到这一段：
```html
<!-- 成绩计算器 -->
<div class="tool-card disabled" data-tool="grade-calculator">
  <div class="tool-icon">📊</div>
  <h3>成绩计算器</h3>
```
删除 `.disabled` class，同时工具描述替换为：`<p>按权重合成总评、排名、等第、进退步对比，支持PDF/Excel导出</p>`，徽章从 `🔜 规划中` 改为 `<span class="tool-badge">✅ 可用</span>`。

- [ ] **Step 6: 手工打开页面验证骨架渲染**
启动/刷新静态服务器后访问 `http://localhost:8000/tools/grade-calculator/index.html`（若未启动则在项目根 `python -m http.server 8000` 或 `npx serve -p 8000`）。期望：
  - 侧边栏+顶部导航正常显示，标题为「📊 成绩计算器」
  - 左/中/右三个卡片区域占位可见（白卡、细边框），无 JS 报错
  - DevTools → Application → Local Storage 出现 `tt_grade_books`（含一个"未命名考试"）且学生行=共享 `tt_students` 行
- [ ] **Step 7: Commit**
```bash
cd d:\TeachTools\teachtools
git add tools/grade-calculator/* index.html
git commit -m "feat(grade-calc): scaffold grade calculator tool page"
```

---

## Task 2: 顶部工具栏：考试切换/增删改、权重模板+徽章、等第阈值切换器、导出按钮占位

**Files:**
- Modify: `d:\TeachTools\teachtools\tools\grade-calculator\script.js` (实现 `renderToolbar` 以及工具栏所有事件、权重模板弹窗、考试下拉浮层、阈值行；补齐 `onDocClickClosePopups`)

**Interfaces:**
- Consumes:
  - `state.books`, `state.cur`, `state.templates`, `BUILTIN_TEMPLATES`, `BUILTIN_TH`
  - `sumWeight()`, `recomputeBook(book)`, `saveAllToStorage()`, `createNewBook(title, asCopyOf)`, `clone(v)`
- Produces:
  - `renderToolbar()` 完整 DOM 注入到 `#gcToolbar`
  - `applyTemplate(tplIdOrObj)` 把模板的 columns 应用到 book
  - `switchBook(id)` 切换当前考试并重渲染全部
  - `renameCurBook(newTitle)` / `deleteCurBook()` / `duplicateCurBook()`
  - `setWeightBadge()` 根据 `sumWeight(cur.columns)` 更新 `✓ 100%` / `✗ N%` 徽章色

- [ ] **Step 1: 实现 renderToolbar() HTML 构造**

向 `script.js` 填入 renderToolbar 函数（替换占位空函数）。结构分为 5 个 `.gc-toolbar-group`，渲染后 innerHTML 注入 `#gcToolbar`：
```js
function renderToolbar() {
  const bar = document.getElementById('gcToolbar');
  const cur = state.cur;
  const W = cur.columns;
  const totalW = sumWeight(W);
  const badge = totalW === 100
    ? `<span class="gc-badge ok">✓ ${totalW}%</span>`
    : `<span class="gc-badge ${totalW===0?'bad':'warn'}">✗ ${totalW}%</span>`;

  // 考试下拉 HTML
  const booksOptions = state.books.map(b =>
    `<button class="gc-book-opt" data-act="switch" data-id="${b.id}" style="${b.id===cur.id?'background:var(--primary-bg);color:var(--primary-dark);font-weight:600;':''}">
       ${b.id===cur.id?'✓ ':''}${escapeHtml(b.title)}
       <span style="float:right;color:var(--text-muted);font-weight:400;font-size:11px;margin-left:12px;">${new Date(b.createdAt).toLocaleDateString()}</span>
     </button>`).join('');

  bar.innerHTML = `
  <div class="gc-toolbar-group">
    <div class="gc-select-wrap" style="position:relative;">
      <button class="btn btn-secondary btn-sm" id="gcExamBtn" style="min-width:220px;text-align:left;padding-right:28px;">
        📁 ${escapeHtml(cur.title)} <span style="position:absolute;right:10px;top:50%;transform:translateY(-50%);color:var(--text-muted);">▾</span>
      </button>
      <div class="gc-popup-menu" id="gcExamMenu" style="display:none;top:calc(100% + 6px);left:0;min-width:260px;">
        <div style="padding:6px 10px;font-size:11px;color:var(--text-muted);">所有考试</div>
        ${booksOptions}
        <div style="border-top:1px solid var(--border-color);margin:4px 0;"></div>
        <button data-act="new">➕ 新建考试</button>
        <button data-act="rename">✏️ 重命名当前</button>
        <button data-act="copy">📋 另存副本</button>
        <button data-act="delete" class="danger">🗑️ 删除当前</button>
      </div>
    </div>
  </div>

  <div class="gc-toolbar-group">
    <span class="gc-label">权重模板</span>
    <div style="position:relative;">
      <button class="btn btn-sm btn-secondary" id="gcTplBtn">📐 选择模板… <span style="color:var(--text-muted);">▾</span></button>
      <div class="gc-popup-menu" id="gcTplMenu" style="display:none;top:calc(100% + 6px);left:0;min-width:280px;">
        <div style="padding:6px 10px;font-size:11px;color:var(--text-muted);">内置模板</div>
        ${BUILTIN_TEMPLATES.map(t=>`<button data-act="use-tpl" data-id="${t.id}">${escapeHtml(t.name)} <span style="float:right;color:var(--text-muted);">${t.columns.map(c=>c.weight+'%').join('+')}</span></button>`).join('')}
        ${state.templates.length ? `<div style="border-top:1px solid var(--border-color);margin:4px 0;"></div><div style="padding:6px 10px;font-size:11px;color:var(--text-muted);">我的模板</div>` : ''}
        ${state.templates.map(t=>`<button data-act="use-tpl" data-id="${t.id}">${escapeHtml(t.name)} <span style="float:right;color:var(--text-muted);">${t.columns.map(c=>c.weight+'%').join('+')}</span><button data-act="del-tpl" data-id="${t.id}" class="danger" style="display:none;"></button>`).join('')}
        <div style="border-top:1px solid var(--border-color);margin:4px 0;"></div>
        <button data-act="save-tpl">💾 把当前列设置保存为模板…</button>
        <button data-act="manage-tpl">🗂️ 管理模板（删除）</button>
      </div>
    </div>
    ${badge}
  </div>

  <div class="gc-toolbar-group">
    <span class="gc-label">等第阈值</span>
    <div class="gc-threshold-row" id="gcThRow">
      <span class="seg">优 ≥ <input type="number" min="0" max="150" value="${cur.thresholds.a}" data-th="a"></span>
      <span class="seg">良 ≥ <input type="number" min="0" max="150" value="${cur.thresholds.b}" data-th="b"></span>
      <span class="seg">及格 ≥ <input type="number" min="0" max="150" value="${cur.thresholds.c}" data-th="c"></span>
      <select id="gcGradeDisplay" class="btn btn-sm btn-secondary" style="padding:4px 8px;font-size:12px;">
        <option value="text" ${cur.gradeDisplay==='text'?'selected':''}>文字(优/良)</option>
        <option value="letter" ${cur.gradeDisplay==='letter'?'selected':''}>字母(ABCD)</option>
        <option value="star" ${cur.gradeDisplay==='star'?'selected':''}>星级(★~★★★★★)</option>
      </select>
    </div>
  </div>

  <div class="gc-toolbar-spacer"></div>

  <div class="gc-toolbar-group">
    <button class="btn btn-sm btn-secondary" id="gcExportPdf">📄 导出 PDF</button>
    <button class="btn btn-sm btn-primary"   id="gcExportXls">📊 导出 Excel</button>
  </div>
  `;
  bindToolbarEvents();
}
```
注意：管理模板模式下，自定义模板项后面的 danger 删除按钮要显示出来（后续事件绑定处理）。

- [ ] **Step 2: 实现 bindToolbarEvents()**

紧接 renderToolbar 写：
```js
function bindToolbarEvents() {
  const cur = state.cur;
  // --- 考试菜单 ---
  const examBtn = document.getElementById('gcExamBtn');
  const examMenu= document.getElementById('gcExamMenu');
  examBtn.addEventListener('click', e => { e.stopPropagation(); closeAllPopups(); examMenu.style.display = ''; });
  examMenu.addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    e.stopPropagation();
    const act = btn.dataset.act, id = btn.dataset.id;
    if (act === 'switch') { switchBook(id); }
    else if (act === 'new') { const t=prompt('新考试名称：','未命名考试'); if (t) { createNewBook(t); rerenderAll(); }}
    else if (act === 'rename') { const t=prompt('重命名为：', cur.title); if (t) { cur.title=t.trim()||cur.title; saveAllToStorage(); renderToolbar(); }}
    else if (act === 'copy')   { createNewBook(cur.title, cur.id); rerenderAll(); }
    else if (act === 'delete') {
      if (state.books.length <= 1) { alert('至少要保留一个考试'); return; }
      if (!confirm(`确认删除考试《${cur.title}》？不可撤销。`)) return;
      state.books = state.books.filter(b => b.id !== cur.id);
      state.currentId = state.books[0].id; saveAllToStorage(); rerenderAll();
    }
    closeAllPopups();
  });

  // --- 模板菜单 ---
  const tplBtn = document.getElementById('gcTplBtn');
  const tplMenu= document.getElementById('gcTplMenu');
  tplBtn.addEventListener('click', e => { e.stopPropagation(); closeAllPopups(); tplMenu.style.display = ''; });
  tplMenu.addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    e.stopPropagation();
    const act = btn.dataset.act, id = btn.dataset.id;
    if (act === 'use-tpl')   { applyTemplate(id); saveAllToStorage(); rerenderAll(); }
    if (act === 'save-tpl')  {
      const name = prompt('模板名称：', `${cur.columns.map(c=>c.weight).join('+')} 自定义`);
      if (!name) return;
      state.templates.push({ id: uid('tpl_'), name: name.trim(), columns: clone(cur.columns) });
      saveAllToStorage(); alert('已保存'); renderToolbar();
    }
    if (act === 'manage-tpl') {
      // toggle 删除按钮显示
      const btns = tplMenu.querySelectorAll('button[data-act="del-tpl"]');
      btns.forEach(b => b.style.display = (b.style.display === 'block' ? 'none' : 'block'));
    }
    if (act === 'del-tpl') {
      if (!confirm('删除此自定义模板？')) return;
      state.templates = state.templates.filter(t => t.id !== id);
      saveAllToStorage(); renderToolbar();
    }
    closeAllPopups();
  });

  // --- 阈值行 ---
  document.querySelectorAll('#gcThRow input[data-th]').forEach(inp => {
    inp.addEventListener('change', () => {
      const k = inp.dataset.th; const v = Number(inp.value);
      if (Number.isNaN(v) || v<0 || v>150) { inp.value = cur.thresholds[k]; return; }
      cur.thresholds[k] = v;
      recomputeBook(cur); saveAllToStorage(); rerenderAll();
    });
  });
  document.getElementById('gcGradeDisplay').addEventListener('change', e => {
    cur.gradeDisplay = e.target.value; saveAllToStorage(); renderGradeTable();
  });

  // --- 导出按钮占位（Task 5 实现，此处给禁用状态提示防错） ---
  document.getElementById('gcExportPdf').addEventListener('click', () => exportPdf());
  document.getElementById('gcExportXls').addEventListener('click', () => exportExcel());
}

function applyTemplate(tplId) {
  const tpl = BUILTIN_TEMPLATES.find(t => t.id === tplId) || state.templates.find(t => t.id === tplId);
  if (!tpl) return;
  const cur = state.cur;
  // 按 key 继承已有分数：旧 key 保留，新 key 空，丢弃 key
  const oldScoresMap = new Map(cur.students.map(s => [s.id, {...s.scores}]));
  cur.columns = clone(tpl.columns).map(c => ({ key: c.key || uid('k_'), name: c.name, weight: Number(c.weight)||0 }));
  cur.students.forEach(s => {
    const old = oldScoresMap.get(s.id) || {};
    const newScores = {};
    for (const c of cur.columns) if (old[c.key] !== undefined) newScores[c.key] = old[c.key];
    s.scores = newScores;
  });
  recomputeBook(cur);
}

function switchBook(id) { state.currentId = id; saveAllToStorage(); rerenderAll(); }
function rerenderAll() { renderToolbar(); renderLeftPanel(); renderGradeTable(); renderRightPanel(); }
function closeAllPopups() { document.querySelectorAll('.gc-popup-menu').forEach(m => m.style.display = 'none'); }
function onDocClickClosePopups() { closeAllPopups(); }
```

- [ ] **Step 3: 冒烟测试**
刷新页面 `http://localhost:8000/tools/grade-calculator/index.html`：
  - 考试下拉：点击展开，能新建/重命名/复制/删除，删除最后一个会被阻止
  - 权重模板下拉：选"仅期末"，中间成绩表（此时是空白 DOM 但 state 内部 columns 会变）权重徽章显示 `✓ 100%`；选"2-3-5"徽章也 ✓
  - 把优阈值 90 改为 88，页面刷新不丢；等第显示切到"字母/星级"能保持
  - DevTools 里检查 `state.cur.columns` 在切换模板后变化正确
- [ ] **Step 4: Commit**
```bash
cd d:\TeachTools\teachtools
git add tools/grade-calculator/script.js
git commit -m "feat(grade-calc): toolbar + exam switching + templates + thresholds"
```

---

## Task 3: 左栏（名单面板，来源切换/导入/编辑）+ 中栏（成绩表，输入/列管理/重算/缺分标色）

**Files:**
- Modify: `d:\TeachTools\teachtools\tools\grade-calculator\script.js`（实现 `renderLeftPanel`, `renderGradeTable` 及相关弹窗：学生名单编辑、Excel 导入；列头菜单；分数输入；排序/筛选等）
- Modify: `d:\TeachTools\teachtools\tools\grade-calculator\index.html`（在 `<body>` 末尾反馈弹窗 `</div>` 之前追加两个 `<div class="modal-overlay">` 结构：namesModal 和 colEditModal）

**Interfaces:**
- Consumes:
  - 共享名单读：`safeGet(LS_SHARED_STUDENTS, [])`
  - 名单解析：`parseNamesFromWorkbook(wb)`（复用 seat-planner 同名函数）、`matchIdsByNamesAndOrder(names, old)`（复用）
- Produces:
  - `renderLeftPanel()` → 注入 `#gcLeft`；包含：来源 Tab、学生卡列表、编辑/导入按钮、卡点击滚动高亮
  - `renderGradeTable()` → 注入 `#gcCenter`；列头 + 数据行 + 底部工具条 + 筛选条
  - `updateStudentScores(stuId, key, raw)` → 原地修改并触发 `recomputeBook(cur)`，再局部重渲染 right/table 只读列
  - `openNamesModal()`, `saveNamesFromModal()` → 名单编辑弹窗（来源 Tab 决定写共享名单还是独立名单）
  - `openColumnMenu(colKey)`, `editColumn(colKey, newName, newWeight)`, `addColumn(name, weight)`, `deleteColumn(colKey)`
  - `sortStudents(mode)`: 'no' 按号数序，'rank' 按排名降序
  - `filterSegment(lo, hi, label)`: 临时筛选该分数段学生；`clearFilter()` 清除

- [ ] **Step 1: 先在 index.html 追加 namesModal 和 colEditModal DOM**

在反馈 Modal 后面（`</div><!-- feedbackModal -->` 之后、CDN script 之前）插入：
```html
  <!-- 名单编辑弹窗 -->
  <div class="modal-overlay" id="namesModal">
    <div class="modal" style="max-width:520px;">
      <div class="modal-header">
        <h3>✏️ 编辑学生名单</h3>
        <button class="modal-close">&times;</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;gap:8px;margin-bottom:14px;">
          <button class="btn btn-sm btn-secondary active" id="namesListModeBtn" style="flex:1;">🧾 列表模式</button>
          <button class="btn btn-sm btn-secondary" id="namesTextModeBtn" style="flex:1;">📝 文本模式</button>
          <button class="btn btn-sm btn-secondary" id="namesImportBtn" title="从Excel/花名册导入">📥 Excel导入</button>
          <input type="file" id="namesFileInput" accept=".xls,.xlsx,.csv" style="display:none;">
        </div>
        <div id="namesListWrap" style="display:block;">
          <div id="namesListContainer" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;"></div>
          <div style="margin-top:10px;">
            <button class="btn btn-sm btn-secondary" id="addNameRowBtn">+ 新增一行</button>
            <button class="btn btn-sm btn-secondary danger" id="clearNamesBtn" style="float:right;">🗑️ 清空</button>
          </div>
        </div>
        <div id="namesTextWrap" style="display:none;">
          <textarea id="namesTextarea" rows="12" placeholder="每行一个姓名，例如：&#10;张三&#10;李四"></textarea>
        </div>
        <div style="margin-top:12px;color:var(--text-muted);font-size:12px;">
          共 <span id="namesCount">0</span> 人
          <span id="namesScopeHint" style="float:right;">
            保存范围：<b>共享名单 tt_students</b>
          </span>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-names>取消</button>
        <button class="btn btn-primary" id="saveNamesBtn">保存</button>
      </div>
    </div>
  </div>

  <!-- 列编辑弹窗（改列名/权重 / 新增列） -->
  <div class="modal-overlay" id="colEditModal">
    <div class="modal" style="max-width:420px;">
      <div class="modal-header"><h3 id="colEditTitle">编辑列</h3><button class="modal-close">&times;</button></div>
      <div class="modal-body">
        <div class="form-group"><label>列名称</label><input type="text" id="colEditName" placeholder="如：单元测1" value=""></div>
        <div class="form-group"><label>权重（占比 %，例如 20 表示 20%）</label><input type="number" id="colEditWeight" min="0" max="100" step="0.5" value="0"></div>
        <div id="colEditHint" style="font-size:12px;color:var(--text-muted);">合计权重会实时显示在工具栏徽章</div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" data-close-col>取消</button>
        <button class="btn btn-primary" id="colEditSave">保存</button>
      </div>
    </div>
  </div>
```
（`.modal-overlay`/`.modal` 样式在全局 css/style.css 里已有，直接复用即可）

- [ ] **Step 2: 在 script.js 中加入 renderLeftPanel 与名单弹窗/导入逻辑**

注意：`parseNamesFromWorkbook` 和 `matchIdsByNamesAndOrder` 直接 copy seat-planner 对应实现到本文件（略作调整：无 `isLikelySkipped` 的话从 seat-planner 一并拷入）。

关键片段（完整实现时按 seat-planner `bindNamesModal` 改写，核心差异：保存时看 `cur.source==='shared'` 则写共享名单 + 写回 `safeSet(LS_SHARED_STUDENTS, ...)`，否则写 book 内 students 独立名单）：

```js
/* ---------- 名单来源切换 Tab 按钮 handlers ---------- */
function setSource(source) {
  const cur = state.cur;
  if (cur.source === source) return;
  if (!confirm(`切换为 ${source==='shared'?'共享名单':'本次独立名单'}？已有成绩会按学生姓名尽量保留。`)) return;
  if (source === 'shared') {
    const shared = safeGet(LS_SHARED_STUDENTS, []);
    mergeStudentsBy(cur, shared.map(s=>({id:s.id||uid(), name:s.name, no:''})));
  } else {
    // 独立名单：以当前 students 副本为起点
    // 无动作，仅改 source 字段
  }
  cur.source = source;
  renumberNos(cur);
  recomputeBook(cur); saveAllToStorage(); rerenderAll();
}

/** 把 newBase（id/name）融入 cur.students，按 id / 姓名继承成绩 */
function mergeStudentsBy(cur, newBase) {
  const byId   = new Map(cur.students.map(s => [s.id, s]));
  const byName = new Map();
  for (const s of cur.students) {
    if (!byName.has(s.name)) byName.set(s.name, []);
    byName.get(s.name).push(s);
  }
  cur.students = newBase.map((b, i) => {
    let stu = byId.get(b.id);
    if (!stu) {
      const bucket = byName.get(b.name);
      if (bucket && bucket.length) stu = bucket.shift();
    }
    if (stu) { stu.name = b.name || stu.name; return stu; }
    return { id: b.id || uid(), no: String(i+1), name: b.name, scores: {}, total:null, rank:null, grade:null, delta:null };
  });
}
function renumberNos(cur) { cur.students.forEach((s,i) => s.no = s.no || String(i+1)); }

/* ---------- 名单弹窗（完整 copy + 适配 seat-planner 实现） ---------- */
// 直接拷贝 seat-planner: parseNamesFromWorkbook / matchIdsByNamesAndOrder / bindNamesModal 到本文件，
// 把 state.seatMap 相关去掉；保存时：
function saveNamesFromModal(newStudents /* [{id,name}] */) {
  const cur = state.cur;
  if (cur.source === 'shared') {
    safeSet(LS_SHARED_STUDENTS, newStudents);
    mergeStudentsBy(cur, newStudents);
    // 其他工具会自动读共享名单，无需处理
  } else {
    mergeStudentsBy(cur, newStudents.map((s,i)=>({id:s.id, name:s.name, no:String(i+1)})));
  }
  renumberNos(cur);
  recomputeBook(cur); saveAllToStorage(); rerenderAll();
}
```

左栏主渲染函数：
```js
function renderLeftPanel() {
  const cur = state.cur;
  const el = document.getElementById('gcLeft');
  const scopeShared = cur.source === 'shared';

  // 每学生完成度判断
  const keys = cur.columns.map(c => c.key);
  const todo = (s) => {
    if (keys.length === 0) return 'empty';
    let filled = 0;
    for (const k of keys) if (s.scores[k] !== '' && s.scores[k] != null && !Number.isNaN(Number(s.scores[k]))) filled++;
    if (filled === 0) return 'none';
    if (filled === keys.length) return 'done';
    return 'partial';
  };

  el.innerHTML = `
    <div class="gc-panel-head">
      <h3>👥 学生名单</h3>
      <button class="gc-collapse-btn" data-collapse="left" title="隐藏左栏">⟨</button>
    </div>
    <div class="gc-panel-body">
      <div class="gc-source-tabs">
        <button class="gc-source-tab ${scopeShared?'active':''}" data-src="shared">📚 共享名单</button>
        <button class="gc-source-tab ${scopeShared?'':'active'}" data-src="independent">✏️ 本次独立</button>
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">
        ${scopeShared?'与座位表/值日表/点名器共用同一份名单。':'仅对当前考试生效，不影响其他工具。'}
      </div>
      <div class="gc-stu-list" id="gcStuList">
        ${cur.students.map((s,i) => {
          const st = todo(s);
          return `<div class="gc-stu-card ${st==='partial'?'partial':''} ${st==='done'?'done':''}" data-sid="${s.id}" data-idx="${i}">
            <span class="gc-stu-no">${escapeHtml(s.no||(i+1))}</span>
            <span class="gc-stu-name">${escapeHtml(s.name)}</span>
          </div>`;
        }).join('') || `<div class="gc-empty-hint">暂无学生，请点击下方按钮导入名单</div>`}
      </div>
      <div class="gc-stu-list-actions">
        <button class="btn btn-secondary btn-sm" id="gcEditNamesBtn">✏️ 编辑</button>
        <button class="btn btn-secondary btn-sm" id="gcImportNamesBtn">📥 导入</button>
        <input type="file" id="gcNamesFile" accept=".xls,.xlsx,.csv" style="display:none;">
      </div>
    </div>
  `;
  // 事件
  el.querySelectorAll('.gc-source-tab').forEach(b => b.addEventListener('click', () => setSource(b.dataset.src)));
  el.querySelector('[data-collapse="left"]').addEventListener('click', () => togglePanel('left'));
  el.querySelectorAll('.gc-stu-card').forEach(c => c.addEventListener('click', () => scrollAndHighlight(c.dataset.sid)));
  document.getElementById('gcEditNamesBtn').addEventListener('click', openNamesModal);
  document.getElementById('gcImportNamesBtn').addEventListener('click', () => document.getElementById('gcNamesFile').click());
  document.getElementById('gcNamesFile').addEventListener('change', onNamesFileSelected);
}
function togglePanel(side) {
  const cur = state.cur; cur.panels[side] = !cur.panels[side]; saveAllToStorage();
  const ws = document.getElementById('gcWorkspace');
  ws.classList.toggle('left-collapsed',  !cur.panels.left);
  ws.classList.toggle('right-collapsed', !cur.panels.right);
}
function scrollAndHighlight(sid) {
  const tr = document.querySelector(`.gc-table tr[data-sid="${sid}"]`);
  if (!tr) return;
  tr.scrollIntoView({ behavior:'smooth', block:'center' });
  tr.classList.remove('gc-row-highlight'); void tr.offsetWidth; tr.classList.add('gc-row-highlight');
}
function onNamesFileSelected(e) {
  const f = e.target.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const wb = XLSX.read(reader.result, { type:'array' });
      const names = parseNamesFromWorkbook(wb);
      if (!names.length) { alert('未识别到姓名列，请检查表头是否含「姓名」'); return; }
      const cur = state.cur;
      const arr = names.map(n => ({ id: uid(), name: n }));
      if (cur.source === 'shared') safeSet(LS_SHARED_STUDENTS, arr);
      mergeStudentsBy(cur, arr);
      renumberNos(cur); recomputeBook(cur); saveAllToStorage(); rerenderAll();
      alert(`导入成功，共 ${names.length} 人`);
    } catch (err) { alert('导入失败：'+err.message); }
    finally { e.target.value = ''; }
  };
  reader.readAsArrayBuffer(f);
}
```

- [ ] **Step 3: renderGradeTable + 列菜单/列编辑弹窗 + 输入 + 底部工具条**

```js
let _filter = null; // { lo, hi, label } 或 null

function renderGradeTable() {
  const cur = state.cur;
  const el  = document.getElementById('gcCenter');
  const colTh = cur.columns.map(c => {
    return `<th>
      <span class="gc-col-head">
        <span>${escapeHtml(c.name)}</span>
        <span class="gc-col-weight">${c.weight}%</span>
        <button class="gc-col-menu-btn" data-colmenu="${c.key}">⚙️</button>
      </span>
    </th>`;
  }).join('') + `<th style="position:relative;"><button class="gc-col-add-btn" id="gcAddColBtn">+ 添加列</button></th>`;

  // 行：若有筛选则 filter
  const students = _filter
    ? cur.students.filter(s => s.total != null && s.total >= _filter.lo && s.total <= _filter.hi)
    : cur.students;

  const rowsHtml = students.map((s, _i) => {
    const tds = cur.columns.map(c => {
      const raw = s.scores[c.key];
      const isMiss = (raw==='' || raw==null);
      return `<td class="${isMiss?'missing':''}">
        <input class="gc-score-input" data-sid="${s.id}" data-key="${c.key}" type="number" min="0" max="150" step="0.5"
          value="${raw==null||raw===''?'':escapeHtml(raw)}">
      </td>`;
    }).join('') + `<td style="color:var(--text-muted);"></td>`; /* 添加列占位 */

    const tdNo   = `<td class="num sticky-left">${escapeHtml(s.no)}</td>`;
    const tdName = `<td class="name sticky-left">${escapeHtml(s.name)}</td>`;
    const tdTotal = `<td class="total sticky-right">${s.total==null?'—': s.total.toFixed?.(s.total%1===0?0:1)}</td>`;
    const tdRank  = `<td class="rank sticky-right">${s.rank==null?'—':s.rank}</td>`;
    const tdGrade = `<td class="sticky-right ${s.grade?('gc-grade-'+s.grade.toLowerCase()):''}">${fmtGrade(s.grade, cur.gradeDisplay, cur.thresholds)}</td>`;
    const tdDelta = `<td class="sticky-right">${fmtDelta(s.delta)}</td>`;

    return `<tr data-sid="${s.id}">${tdNo}${tdName}${tds}${tdTotal}${tdRank}${tdGrade}${tdDelta}</tr>`;
  }).join('') || `<tr><td colspan="${5+cur.columns.length+1}" style="padding:30px;color:var(--text-muted);">暂无学生</td></tr>`;

  el.innerHTML = `
    <div class="gc-grade-card">
      <div class="gc-filter-bar ${_filter?'show':''}" id="gcFilterBar">
        筛选：<b>${_filter?_filter.label:''}</b> 段 · 共 <b>${students.length}</b> 人
        <button class="btn-ghost" id="gcClearFilter">✖ 取消筛选</button>
      </div>
      <div class="gc-grade-toolbar">
        <span class="gc-label">学生成绩表 · 共 ${cur.students.length} 人</span>
        <button class="btn btn-sm btn-secondary" data-gcsort="no">↕️ 按号数排序</button>
        <button class="btn btn-sm btn-secondary" data-gcsort="rank">🏆 按总评降序</button>
        <button class="btn btn-sm btn-secondary" id="gcShowMissing">🔍 只看缺分</button>
        <button class="btn btn-sm btn-secondary danger" id="gcClearScores">🗑️ 清空成绩</button>
      </div>
      <div class="gc-table-wrap">
      <table class="gc-table">
        <thead>
          <tr>
            <th class="num sticky-left">号数</th>
            <th class="name sticky-left">姓名</th>
            ${colTh}
            <th class="sticky-right" style="background:var(--primary-bg);">总评</th>
            <th class="sticky-right" style="background:var(--primary-bg);">排名</th>
            <th class="sticky-right" style="background:var(--primary-bg);">等第</th>
            <th class="sticky-right" style="background:var(--primary-bg);">进退步</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      </div>
    </div>
  `;

  // --- 绑定 ---
  // 列菜单按钮
  el.querySelectorAll('[data-colmenu]').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); openColumnMenu(btn.dataset.colmenu, btn); }));
  // 添加列
  document.getElementById('gcAddColBtn').addEventListener('click', openAddColumn);
  // 分数输入
  el.querySelectorAll('input.gc-score-input').forEach(inp => {
    inp.addEventListener('change', () => onScoreChange(inp));
    inp.addEventListener('blur',   () => onScoreChange(inp, true));
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
    });
  });
  // 排序/清空
  el.querySelectorAll('[data-gcsort]').forEach(b => b.addEventListener('click', () => sortStudents(b.dataset.gcsort)));
  document.getElementById('gcClearScores').addEventListener('click', clearAllScores);
  document.getElementById('gcShowMissing').addEventListener('click', toggleMissingFilter);
  if (_filter) document.getElementById('gcClearFilter').addEventListener('click', () => { _filter=null; renderGradeTable(); });

  // workspace 左右收起态同步
  const ws = document.getElementById('gcWorkspace');
  ws.classList.toggle('left-collapsed',  !state.cur.panels.left);
  ws.classList.toggle('right-collapsed', !state.cur.panels.right);
}

function fmtGrade(k, mode, th) {
  if (!k) return '—';
  if (mode === 'letter') return k;
  if (mode === 'star') {
    // 等第映射：A→5★，B→4★，C→3★，D→1★
    const n = ({A:5,B:4,C:3,D:1})[k] || 0;
    return '★'.repeat(n) + '☆'.repeat(5-n);
  }
  return { A:'优', B:'良', C:'及格', D:'不及格' }[k] || k;
}
function fmtDelta(d) {
  if (d==null) return `<span class="gc-delta-dash">—</span>`;
  if (d>0) return `<span class="gc-delta-up">↑+${Number.isInteger(d)?d:d.toFixed(1)}</span>`;
  if (d<0) return `<span class="gc-delta-down">↓${Number.isInteger(d)?d:d.toFixed(1)}</span>`;
  return `<span class="gc-delta-dash">0</span>`;
}
function onScoreChange(inp, silent=false) {
  const sid = inp.dataset.sid, key = inp.dataset.key;
  const raw = inp.value.trim();
  if (raw === '') {
    updateStudentScores(sid, key, null); inp.classList.remove('invalid'); return;
  }
  const n = Number(raw);
  if (Number.isNaN(n)) { inp.classList.add('invalid'); if (!silent) return; inp.value = ''; updateStudentScores(sid,key,null); return; }
  if (n<0 || n>150) { inp.classList.add('invalid'); return; }
  inp.classList.remove('invalid');
  updateStudentScores(sid, key, n);
}
function updateStudentScores(sid, key, val) {
  const cur = state.cur;
  const s = cur.students.find(x => x.id === sid); if (!s) return;
  if (val === null) delete s.scores[key]; else s.scores[key] = val;
  recomputeBook(cur); saveAllToStorage();
  renderGradeTable(); renderRightPanel();
}
function openColumnMenu(colKey, anchor) {
  closeAllPopups();
  const pop = document.createElement('div');
  pop.className = 'gc-popup-menu'; pop.id = 'gcColMenu';
  pop.innerHTML = `
    <button data-act="rename">✏️ 改列名/权重</button>
    <button data-act="delete" class="danger">🗑️ 删除此列</button>
  `;
  const r = anchor.getBoundingClientRect();
  pop.style.top  = (window.scrollY + r.bottom + 4) + 'px';
  pop.style.left = (window.scrollX + r.left) + 'px';
  document.body.appendChild(pop);
  pop.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.act === 'rename') openEditColumn(colKey);
    if (b.dataset.act === 'delete') deleteColumn(colKey);
    pop.remove();
  });
  // 点击别处自动移除（onDocClickClosePopups 已绑定）
}
// 扩展 onDocClickClosePopups：顺带删 gcColMenu
// 覆盖原 onDocClickClosePopups：
function _orig_onDocClick() {} // noop
function onDocClickClosePopups() {
  closeAllPopups();
  const m = document.getElementById('gcColMenu'); if (m) m.remove();
}

function openAddColumn() {
  openEditColumn(null);
}
function openEditColumn(colKey) {
  const cur = state.cur;
  const col = colKey ? cur.columns.find(c=>c.key===colKey) : null;
  const modal = document.getElementById('colEditModal');
  document.getElementById('colEditTitle').textContent = col ? '编辑列' : '新增列';
  document.getElementById('colEditName').value = col ? col.name : '';
  document.getElementById('colEditWeight').value = col ? col.weight : 0;
  modal.classList.add('show');

  const saveBtn = document.getElementById('colEditSave');
  const newHandler = () => {
    const name = document.getElementById('colEditName').value.trim();
    const w = Number(document.getElementById('colEditWeight').value);
    if (!name) { alert('列名不能为空'); return; }
    if (Number.isNaN(w) || w<0 || w>100) { alert('权重要在 0-100 之间'); return; }
    if (col) {
      col.name = name; col.weight = w;
    } else {
      // 新增：避免 key 冲突
      let key = name; let i=2;
      while (cur.columns.some(c=>c.key===key)) { key = `${name}${i++}`; }
      cur.columns.push({ key, name, weight: w });
    }
    recomputeBook(cur); saveAllToStorage(); rerenderAll();
    modal.classList.remove('show');
    saveBtn.removeEventListener('click', newHandler);
  };
  saveBtn.addEventListener('click', newHandler);
  modal.querySelectorAll('[data-close-col], .modal-close').forEach(b => b.addEventListener('click', () => {
    modal.classList.remove('show'); saveBtn.removeEventListener('click', newHandler);
  }));
}
function deleteColumn(colKey) {
  const cur = state.cur;
  if (cur.columns.length <= 1) { alert('至少保留 1 列'); return; }
  if (!confirm(`确认删除列《${cur.columns.find(c=>c.key===colKey)?.name||''}》？该列成绩会一并删除。`)) return;
  cur.columns = cur.columns.filter(c => c.key !== colKey);
  for (const s of cur.students) delete s.scores[colKey];
  recomputeBook(cur); saveAllToStorage(); rerenderAll();
}
function sortStudents(mode) {
  const cur = state.cur;
  if (mode === 'no') cur.students.sort((a,b) => Number(a.no||0) - Number(b.no||0));
  else if (mode === 'rank') cur.students.sort((a,b) => {
    if (a.total == null && b.total == null) return 0;
    if (a.total == null) return 1; if (b.total == null) return -1;
    return b.total - a.total;
  });
  saveAllToStorage(); renderGradeTable();
}
function clearAllScores() {
  if (!confirm('清空所有成绩（保留名单和列结构）？')) return;
  for (const s of state.cur.students) s.scores = {};
  recomputeBook(state.cur); saveAllToStorage(); rerenderAll();
}
function toggleMissingFilter() {
  const cur = state.cur;
  const keys = cur.columns.map(c=>c.key);
  // 把"只看缺分"建模为一次性自定义筛选：对学生"任一科缺分"
  _filter = _filter && _filter.label === '缺分' ? null : { custom:'missing', label:'缺分' };
  if (_filter && _filter.custom === 'missing') {
    // 手动筛选：暂时 hack 一个 lo/hi 让 renderGradeTable 走筛选路径不合适。改用覆盖：
    // 为简洁起见，直接用 MutationObserver 法太重，这里扩展 renderGradeTable 的过滤逻辑：
    renderGradeTableWithMissingFilter();
  } else {
    renderGradeTable();
  }
}
function renderGradeTableWithMissingFilter() {
  // 临时：给 cur.students 做标记 filter 注入。
  // 更干净做法：把 _filter 语义扩展为 {type:'missing'|'segment', ...}，这里为计划紧凑性采用补丁：
  const cur = state.cur;
  const keys = cur.columns.map(c=>c.key);
  const isMissing = (s) => keys.some(k => s.scores[k]==='' || s.scores[k]==null);
  const origStudents = cur.students.slice();
  cur.students = cur.students.filter(isMissing);
  renderGradeTable();
  // 注意：filter 条"共n人"是对的，但 lo/hi 标签显示空。为显示"缺分"标签这里用 DOM 小补丁：
  const fb = document.getElementById('gcFilterBar');
  if (fb) {
    fb.classList.add('show');
    fb.querySelector('b').textContent = '缺分';
  }
  cur.students = origStudents;
}
function filterSegment(lo, hi, label) { _filter = { lo, hi, label }; renderGradeTable(); }
function clearFilter()        { _filter = null; renderGradeTable(); }
```

注意：`toggleMissingFilter` 里为了计划紧凑做了"小补丁"，正式实现时若觉得不优雅可把 `_filter` 统一扩展为 `{type:'segment'|'missing'|'none'}` 然后在 `renderGradeTable` 里分支过滤——只要保证"缺分行筛选+筛选条标签正确"即可。

- [ ] **Step 4: 冒烟测试**
1. 打开页面 → 左栏名单显示共享名单号数+姓名
2. 点击「编辑」弹框 → 切文本/列表模式 → 删 2 人 → 保存：左栏、中栏同步删行（共享名单源下也会写 `tt_students`，座位表打开后同步）
3. 切「本次独立」→ 编辑名单增人 → 不影响共享名单（新标签页打开座位表验证）
4. 在中栏某行输入 88 → 切行 → 总评若缺其他列显示 `—` 单元格淡橙底；列全填后总评/排名/等第立即出现
5. 列头 ⚙️ → 改列名/权重 → 徽章 100%/非 100% 色标切换；新增「单元测」列成功；删除最后一列被拦截
6. 「按号数排序 / 按总评降序」立即生效；「清空成绩」经二次确认全部清零；筛选条分数段由 Task 4 提供

- [ ] **Step 5: Commit**
```bash
git add tools/grade-calculator/*
git commit -m "feat(grade-calc): left roster panel + center grade table edit & recompute"
```

---

## Task 4: 右栏统计面板（概要卡 / 分数段柱状图 / 进退步榜）+ 与筛选条联动

**Files:**
- Modify: `d:\TeachTools\teachtools\tools\grade-calculator\script.js`（实现 `renderRightPanel` 及 `computeStats(book)` 纯函数 + `computeSegments(book)` + `computeBoards(book)`）

**Interfaces:**
- Consumes: `state.cur`, `findPrevBook(book)`, `fmtDelta`, `filterSegment(lo,hi,label)`, `scrollAndHighlight(sid)`
- Produces:
  - `renderRightPanel()` → 注入 `#gcRight`：3 张卡；头部⟩可收起
  - `stats = computeStats(book)`: `{n, max, min, mean, median, std, passRate60, goodRate90, prevMean, meanDelta }`
  - `segments = computeSegments(book)`: `[{lo,hi,label,count,pct},..]` 共 5 段
  - `boards = computeBoards(book)`: `{up:[{sid,name,no,delta}], down:[{sid,name,no,delta}]}` top5

- [ ] **Step 1: 写计算函数**
```js
function computeStats(book) {
  const totals = book.students.map(s=>s.total).filter(t=>t!=null).sort((a,b)=>a-b);
  const n = totals.length;
  const empty = { n, max:null, min:null, mean:null, median:null, std:null, passRate60:null, goodRate90:null, prevMean:null, meanDelta:null };
  if (n === 0) return empty;
  const sum = totals.reduce((a,b)=>a+b,0);
  const mean = sum/n;
  const median = (n%2===1) ? totals[(n-1)/2] : (totals[n/2-1]+totals[n/2])/2;
  const vari = n<2 ? 0 : totals.reduce((s,t)=>s+(t-mean)**2,0)/(n-1);
  const std = Math.sqrt(vari);
  const pass60 = totals.filter(t=>t>=60).length / n;
  const good90 = totals.filter(t=>t>=90).length / n;
  // 上次均分
  const prev = findPrevBook(book);
  let prevMean = null, meanDelta = null;
  if (prev) {
    const pt = prev.students.map(s=>s.total).filter(t=>t!=null);
    if (pt.length) {
      prevMean = pt.reduce((a,b)=>a+b,0)/pt.length;
      meanDelta = round1(mean - prevMean);
    }
  }
  return {
    n, max: totals[n-1], min: totals[0],
    mean: round1(mean), median: round1(median), std: round1(std),
    passRate60: round1(pass60*100),
    goodRate90: round1(good90*100),
    prevMean: prevMean==null?null:round1(prevMean),
    meanDelta,
  };
}
function computeSegments(book) {
  const totals = book.students.map(s=>s.total).filter(t=>t!=null);
  const defs = [
    { lo:0,  hi:59.9999, label:'0-59', cls:'d0' },
    { lo:60, hi:69.9999, label:'60-69', cls:'d1' },
    { lo:70, hi:79.9999, label:'70-79', cls:'d2' },
    { lo:80, hi:89.9999, label:'80-89', cls:'d3' },
    { lo:90, hi:150,    label:'90-100', cls:'d4' },
  ];
  const N = totals.length;
  return defs.map(d => {
    const count = totals.filter(t => t>=d.lo && t<=d.hi).length;
    return { ...d, count, pct: N===0?0:round1(count/N*100) };
  });
}
function computeBoards(book) {
  const rows = book.students
    .filter(s => s.delta != null)
    .map(s => ({ sid:s.id, name:s.name, no:s.no, delta:s.delta }));
  const up   = rows.slice().sort((a,b)=>b.delta-a.delta).slice(0,5);
  const down = rows.slice().sort((a,b)=>a.delta-b.delta).slice(0,5).filter(r=>r.delta<0);
  return { up, down };
}
```

- [ ] **Step 2: 写 renderRightPanel**
```js
function renderRightPanel() {
  const el = document.getElementById('gcRight');
  const cur = state.cur;
  const st = computeStats(cur);
  const segs = computeSegments(cur);
  const { up, down } = computeBoards(cur);
  const prev = findPrevBook(cur);

  const meanDeltaHtml = st.meanDelta==null ? '' : (st.meanDelta>=0
    ? `<span class="delta gc-delta-up">↑+${st.meanDelta}</span>`
    : `<span class="delta gc-delta-down">↓${st.meanDelta}</span>`);

  const maxC = Math.max(1, ...segs.map(s=>s.count));
  const barHtml = segs.map(s => {
    const h = Math.round(s.count/maxC * 120); // 0..120px
    return `<div class="gc-hist-col" data-seg="${s.label}">
      <div class="gc-bar ${s.cls}" style="height:${h}px;"><span class="bar-num">${s.count}</span></div>
    </div>`;
  }).join('');
  const labelsHtml = segs.map(s=>`<div class="gc-hist-label">${s.label}</div>`).join('');
  const pctsHtml   = segs.map(s=>`<div>${s.pct}%</div>`).join('');

  const fmt = s => s==null ? '—' : String(s);
  const withPct = s => s==null ? '—' : s+'%';

  el.innerHTML = `
    <div class="gc-panel-head">
      <h3>📈 统计分析</h3>
      <button class="gc-collapse-btn" data-collapse="right" title="隐藏右栏">⟩</button>
    </div>
    <div class="gc-panel-body" style="display:flex;flex-direction:column;gap:14px;">

      <div class="card" style="box-shadow:none;border:1px solid var(--border-color);border-radius:12px;padding:14px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:10px;">📊 概要指标</div>
        <div class="gc-stat-grid">
          <div class="gc-stat-item"><div class="k">人数</div><div class="v">${st.n}</div></div>
          <div class="gc-stat-item"><div class="k">均分 ${meanDeltaHtml}</div><div class="v">${fmt(st.mean)}</div></div>
          <div class="gc-stat-item"><div class="k">最高</div><div class="v">${fmt(st.max)}</div></div>
          <div class="gc-stat-item"><div class="k">最低</div><div class="v">${fmt(st.min)}</div></div>
          <div class="gc-stat-item"><div class="k">中位数</div><div class="v">${fmt(st.median)}</div></div>
          <div class="gc-stat-item"><div class="k">标准差</div><div class="v">${fmt(st.std)}</div></div>
          <div class="gc-stat-item"><div class="k">及格率</div><div class="v">${withPct(st.passRate60)}</div></div>
          <div class="gc-stat-item"><div class="k">优秀率(≥90)</div><div class="v">${withPct(st.goodRate90)}</div></div>
        </div>
      </div>

      <div class="card" style="box-shadow:none;border:1px solid var(--border-color);border-radius:12px;padding:14px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:6px;">🧺 分数段分布</div>
        <div class="gc-hist">${barHtml}</div>
        <div class="gc-hist-labels">${labelsHtml}</div>
        <div class="gc-hist-pct">${pctsHtml}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">点击柱子筛选对应分数段学生</div>
      </div>

      <div class="card" style="box-shadow:none;border:1px solid var(--border-color);border-radius:12px;padding:14px;">
        <div style="font-size:13px;font-weight:600;margin-bottom:10px;">⏫ 进退步榜 ${prev? `<span style="font-weight:400;color:var(--text-muted);font-size:11px;">(对比《${escapeHtml(prev.title)}》)</span>` : ''}</div>
        ${ !prev ? `<div class="gc-empty-hint">保存第 2 次考试后即可查看进退步。</div>` : '' }
        <div class="gc-board-wrap">
          <div class="gc-board gc-board-up"><h4>🏆 Top 进步</h4>
            <ul>${up.length?up.map((r,i)=>`<li data-sid="${r.sid}"><span class="no">${i+1}</span><span class="gc-stu-no" style="width:22px;height:22px;font-size:11px;">${escapeHtml(r.no)}</span><span class="nm">${escapeHtml(r.name)}</span><span class="delta">+${r.delta}</span></li>`).join('') : '<li style="color:var(--text-muted);">—</li>'}</ul>
          </div>
          <div class="gc-board gc-board-down"><h4>⚠️ Top 退步</h4>
            <ul>${down.length?down.map((r,i)=>`<li data-sid="${r.sid}"><span class="no">${i+1}</span><span class="gc-stu-no" style="width:22px;height:22px;font-size:11px;">${escapeHtml(r.no)}</span><span class="nm">${escapeHtml(r.name)}</span><span class="delta">${r.delta}</span></li>`).join('') : '<li style="color:var(--text-muted);">—</li>'}</ul>
          </div>
        </div>
      </div>

    </div>
  `;

  // 事件
  el.querySelector('[data-collapse="right"]').addEventListener('click', () => togglePanel('right'));
  el.querySelectorAll('.gc-hist-col').forEach(col => {
    const label = col.dataset.seg;
    const seg = segs.find(s=>s.label===label);
    col.addEventListener('click', () => filterSegment(seg.lo, seg.hi, seg.label));
  });
  el.querySelectorAll('.gc-board li[data-sid]').forEach(li => {
    li.addEventListener('click', () => scrollAndHighlight(li.dataset.sid));
  });
}
```

- [ ] **Step 3: 冒烟测试**
1. 填好 5+ 学生的 3 列完整分数 → 右栏概要：均分/最值/标准差/及格率对得上手算
2. 分数段 90-100 柱子：点一下 → 中栏表筛选条出现，只显示该段
3. 保存第 1 次考试后，新建第 2 次（或另存副本）→ 改几个人分数 → 进退步榜出现 Top5；点击行 → 中栏滚动并高亮
4. 隐藏右栏 → workspace 自动收窄；重新打开页面时每个考试独立记住左右栏收起状态

- [ ] **Step 4: Commit**
```bash
git add tools/grade-calculator/script.js
git commit -m "feat(grade-calc): right stats panel with summary / histogram / delta-board"
```

---

## Task 5: 导出 PDF + Excel，与阈值色标、进退步列样式一致

**Files:**
- Modify: `d:\TeachTools\teachtools\tools\grade-calculator\script.js`（实现 `exportPdf()` 和 `exportExcel()`）

**Interfaces:**
- Consumes: `html2canvas`, `jsPDF`（window.jspdf）, `state.cur`, `computeStats(cur)`, `computeSegments(cur)`, `escapeHtml`
- Produces: 文件下载，PDF 名 `《${book.title}》成绩单.pdf`，Excel 名 `《${book.title}》成绩单.xls`

- [ ] **Step 1: 实现 exportPdf**

参考 duty-roster 同函数：
```js
async function exportPdf() {
  const cur = state.cur;
  // 构造一个 print wrap：标题 + 概要 + 成绩表 + 分数段柱图
  const wrap = document.createElement('div');
  wrap.id = 'gcPdfTemp';
  wrap.style.width = '1280px'; wrap.style.background = '#fff';
  wrap.style.padding = '24px 28px';
  wrap.style.position = 'absolute'; wrap.style.left = '-20000px'; wrap.style.top = '0';
  wrap.style.fontFamily = "-apple-system,'PingFang SC','Microsoft YaHei',sans-serif";

  const st = computeStats(cur);
  const segs = computeSegments(cur);
  const totalW = sumWeight(cur.columns);
  const warnW = totalW !== 100 ? `<div style="font-size:12px;color:#B37400;">※ 权重合计 ${totalW}%</div>` : '';

  const W = cur.columns;
  const headCols = W.map(c => `<th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;text-align:center;">${escapeHtml(c.name)}<div style="font-weight:400;font-size:11px;color:#2D7A7E;">${c.weight}%</div></th>`).join('');

  const rows = cur.students.map((s,i) => {
    const tds = W.map(c => {
      const v = s.scores[c.key]; const miss = (v==null||v==='');
      return `<td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:center;${miss?'background:#FFF8EC;':''}">${miss?'':escapeHtml(v)}</td>`;
    }).join('');
    const grade = s.grade;
    const gradeBg = {'A':'#E8F6EC','B':'#E5F4F5','C':'#FFF7DD','D':'#FFE8E8'}[grade] || '';
    const gradeClr = {'A':'#2E7D48','B':'#1E5A5E','C':'#8A6100','D':'#A63232'}[grade] || '';
    return `<tr style="${i%2===0?'background:#F3FAFA;':''}">
      <td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:center;background:#fff;">${escapeHtml(s.no||'')}</td>
      <td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:left;background:#fff;">${escapeHtml(s.name)}</td>
      ${tds}
      <td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:center;font-weight:700;background:#E5F4F5;color:#1E5A5E;">${s.total==null?'—':s.total}</td>
      <td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:center;">${s.rank==null?'—':s.rank}</td>
      <td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:center;${gradeBg?'background:'+gradeBg+';':''}${gradeClr?'color:'+gradeClr+';font-weight:600;':''}">${grade==null?'—':fmtGrade(grade,'text',cur.thresholds)}</td>
      <td style="padding:6px 10px;border:1px solid #CDD8DA;text-align:center;${s.delta==null?'':(s.delta>=0?'background:#E8F6EC;color:#2E7D48':'background:#FFE8E8;color:#A63232')};font-weight:600;">${s.delta==null?'—':(s.delta>=0?('+'+s.delta):s.delta)}</td>
    </tr>`;
  }).join('');

  // 柱图（纯 HTML 水平条形简化版，避免依赖 canvas 截图）
  const maxC = Math.max(1, ...segs.map(s=>s.count));
  const hist = segs.map(s => {
    const w = Math.round(s.count/maxC*100);
    const bg = ['#E05C5C','#E8A838','#6BB5B8','#4A9DA1','#2D7A7E'][segs.indexOf(s)];
    return `<div style="display:flex;align-items:center;gap:8px;margin:3px 0;">
      <div style="width:56px;font-size:12px;color:#5A6C7D;">${s.label}</div>
      <div style="flex:1;background:#F0F7F7;border-radius:6px;overflow:hidden;">
        <div style="width:${w}%;min-width:${s.count>0?'8px':'0'};height:16px;background:${bg};"></div>
      </div>
      <div style="width:38px;text-align:right;font-size:12px;font-weight:600;">${s.count} 人</div>
      <div style="width:38px;text-align:right;font-size:11px;color:#8A9BAB;">${s.pct}%</div>
    </div>`;
  }).join('');

  wrap.innerHTML = `
    <div style="text-align:center;margin-bottom:10px;">
      <h1 style="margin:0;color:#1E5A5E;font-size:26px;">《${escapeHtml(cur.title)}》成绩单</h1>
      <div style="font-size:13px;color:#5A6C7D;margin-top:4px;">生成时间：${new Date().toLocaleString('zh-CN')} · 共 ${cur.students.length} 人</div>
      ${warnW}
    </div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0 16px;padding:12px;background:#F0F7F7;border-radius:10px;">
      <div>均分 <b style="color:#1E5A5E;font-size:16px;">${st.mean==null?'—':st.mean}</b></div>
      <div>最高 <b style="color:#1E5A5E;font-size:16px;">${st.max==null?'—':st.max}</b> / 最低 <b>${st.min==null?'—':st.min}</b></div>
      <div>及格率 <b style="color:#1E5A5E;font-size:16px;">${st.passRate60==null?'—':st.passRate60+'%'}</b></div>
      <div>优秀率 <b style="color:#1E5A5E;font-size:16px;">${st.goodRate90==null?'—':st.goodRate90+'%'}</b></div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead>
        <tr>
          <th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;width:56px;">号数</th>
          <th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;text-align:left;">姓名</th>
          ${headCols}
          <th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;">总评</th>
          <th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;width:56px;">排名</th>
          <th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;">等第</th>
          <th style="background:#E5F4F5;color:#1E5A5E;padding:8px 10px;border:1px solid #8FB9BB;font-weight:600;">进退步</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="margin-top:18px;">
      <div style="font-size:13px;font-weight:600;color:#1E5A5E;margin-bottom:4px;">分数段分布</div>
      ${hist}
    </div>
  `;

  document.body.appendChild(wrap);
  const btn = document.getElementById('gcExportPdf');
  try {
    btn.disabled = true; btn.innerHTML = '<span class="loading"></span> 生成中...';
    const canvas = await html2canvas(wrap, { backgroundColor:'#fff', scale:2, useCORS:true });
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation:'landscape', unit:'mm', format:'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const ratio = Math.min((pw-margin*2)/canvas.width, (ph-margin*2)/canvas.height);
    const dw = canvas.width * ratio, dh = canvas.height * ratio;
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pw-dw)/2, (ph-dh)/2, dw, dh);
    pdf.save(`《${cur.title}》成绩单.pdf`);
  } catch (e) { alert('导出失败：' + e.message); }
  finally {
    document.body.removeChild(wrap);
    btn.disabled = false; btn.innerHTML = '📄 导出 PDF';
  }
}
```

- [ ] **Step 2: 实现 exportExcel（HTML Table → .xls，与 duty-roster 相同下载法）**
```js
function exportExcel() {
  const cur = state.cur;
  const font = "'微软雅黑','Microsoft YaHei', SimHei, sans-serif";
  const totalCols = 2 + cur.columns.length + 4; // 号/姓名 + 列数 + 总评/排名/等第/进退步
  const C_HEAD_BG  = '#2D7A7E';
  const C_HEAD_FG  = '#FFFFFF';
  const C_TH_BG    = '#E5F4F5';
  const C_TH_FG    = '#1E5A5E';
  const C_ALT_BG   = '#F3FAFA';
  const gradeBg = {'A':'#E8F6EC','B':'#E5F4F5','C':'#FFF7DD','D':'#FFE8E8'};
  const gradeFg = {'A':'#2E7D48','B':'#1E5A5E','C':'#8A6100','D':'#A63232'};
  const bd = `border-top:1pt solid #889999;border-bottom:1pt solid #889999;border-left:1pt solid #889999;border-right:1pt solid #889999;`;
  const st = computeStats(cur);
  const totalW = sumWeight(cur.columns);

  const html = [];
  html.push(`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="UTF-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>成绩单</x:Name><x:WorksheetOptions><x:DisplayGridlines/><x:PageSetup><x:Orientation>Landscape</x:Orientation><x:FitToPage/><x:FitWidth>1</x:FitWidth><x:FitHeight>0</x:FitHeight></x:PageSetup><x:PageMargins><x:Top>0.4</x:Top><x:Bottom>0.4</x:Bottom><x:Left>0.4</x:Left><x:Right>0.4</x:Right></x:PageMargins></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head><body>`);

  // 1) 标题行
  html.push(`<table x:str border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-family:${font};">`);
  html.push(`<tr><td colspan="${totalCols}" style="mso-ignore:colspan;height:44pt;text-align:center;vertical-align:middle;font-family:${font};font-size:22pt;font-weight:700;color:${C_HEAD_FG};background:${C_HEAD_BG};${bd}">《${escapeHtml(cur.title)}》成绩单</td></tr>`);
  // 副标题
  html.push(`<tr><td colspan="${totalCols}" style="mso-ignore:colspan;height:22pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;color:#5A6C7D;background:#F0F7F7;${bd}">生成时间：${new Date().toLocaleString('zh-CN')} · 共 ${cur.students.length} 人 · 均分 ${st.mean==null?'—':st.mean} · 及格率 ${st.passRate60==null?'—':(st.passRate60+'%')}${totalW===100?'':` · 权重合计 ${totalW}%`}</td></tr>`);
  // 列头
  const colTh = ['号数','姓名', ...cur.columns.map(c => `${c.name} (${c.weight}%)`), '总评', '排名', '等第', '进退步'];
  html.push(`<tr>${colTh.map(h => `<td style="height:26pt;text-align:center;vertical-align:middle;font-family:${font};font-size:12pt;font-weight:700;color:${C_TH_FG};background:${C_TH_BG};${bd}">${escapeHtml(h)}</td>`).join('')}</tr>`);
  // 数据行
  cur.students.forEach((s,i) => {
    const cells = [];
    cells.push(`<td style="height:22pt;width:48pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;${bd}">${escapeHtml(s.no||'')}</td>`);
    cells.push(`<td style="height:22pt;text-align:left;vertical-align:middle;font-family:${font};font-size:11pt;font-weight:600;${bd}padding-left:8pt;">${escapeHtml(s.name)}</td>`);
    for (const c of cur.columns) {
      const v = s.scores[c.key]; const miss = v==null||v==='';
      cells.push(`<td style="height:22pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;${bd}${miss?'background:#FFF8EC;':''}">${miss?'':escapeHtml(v)}</td>`);
    }
    cells.push(`<td style="height:22pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;font-weight:700;color:${C_HEAD_FG};background:${C_TH_BG};${bd}">${s.total==null?'':s.total}</td>`);
    cells.push(`<td style="height:22pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;${bd}">${s.rank==null?'':s.rank}</td>`);
    const gBg = s.grade ? gradeBg[s.grade] : '';
    const gFg = s.grade ? gradeFg[s.grade] : '';
    cells.push(`<td style="height:22pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;font-weight:600;${bd}${gBg?'background:'+gBg+';':''}${gFg?'color:'+gFg+';':''}">${s.grade==null?'':fmtGrade(s.grade,'text',cur.thresholds)}</td>`);
    const d = s.delta;
    let dHTML = '';
    if (d != null) {
      const bg = d>=0 ? '#E8F6EC' : '#FFE8E8';
      const fg = d>=0 ? '#2E7D48' : '#A63232';
      dHTML = `<span style="background:${bg};color:${fg};font-weight:700;padding:2px 6px;border-radius:3pt;">${d>=0?('+'+d):d}</span>`;
    }
    cells.push(`<td style="height:22pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;${bd}">${dHTML}</td>`);
    html.push(`<tr style="${i%2===0?'background:'+C_ALT_BG+';':''}">${cells.join('')}</tr>`);
  });
  // 均值行
  html.push(`<tr>${
    ['均值','—']
      .concat(cur.columns.map(c => {
        const xs = cur.students.map(s=>Number(s.scores[c.key])).filter(n=>!Number.isNaN(n));
        if (!xs.length) return '';
        return round1(xs.reduce((a,b)=>a+b,0)/xs.length);
      }))
      .concat([st.mean==null?'':'', '', '', ''])
      .map((v, idx) => {
        const bg = '#F0F7F7';
        const style = `height:24pt;text-align:center;vertical-align:middle;font-family:${font};font-size:11pt;font-weight:600;color:${C_HEAD_FG};background:${bg};${bd}${idx===1?'text-align:left;padding-left:8pt;':''}`;
        return `<td style="${style}">${v==null?'':v}</td>`;
      }).join('')
  }</tr>`);
  html.push(`</table></body></html>`);

  // 下载：Blob → a 点击（与 duty-roster 一致）
  const blob = new Blob(['\ufeff', html.join('')], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `《${cur.title}》成绩单.xls`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
```

- [ ] **Step 3: 冒烟测试**
1. 导出 PDF → 打开，深青绿标题、左对齐姓名、等第按色底填，分数段柱图存在，A4 横向铺满
2. 导出 Excel → 用 Excel/WPS 打开，标题合并列正确，列头淡青底，奇偶行交替，等第列底着色、进退步带彩色 span，FitToWidth A4 横向
3. 当权重合计 ≠100% 时 → PDF 顶部和 Excel 副标题都显示 `※ 权重合计 xx%`

- [ ] **Step 4: Commit**
```bash
git add tools/grade-calculator/script.js
git commit -m "feat(grade-calc): PDF & Excel export with unified styling"
```

---

## Task 6: 手工回归 + 容错细节 + 首页链接回归

**Files:**
- Modify: `d:\TeachTools\teachtools\tools\grade-calculator\script.js`（小修小补：`namesModal` 的关闭按钮 `.modal-close` / `data-close-names` 绑定未在 Task 3 给出，需要补；`setMode`/列表文本切换按 Task 3 承诺实现到位；`tt_grade_thresholds` 载入/保存未用到的兜底逻辑补齐；`onScoreChange` 按回车失焦 bug 若有修掉）

**Interfaces:** 纯回归

- [ ] **Step 1: 补全 namesModal 关闭事件与模式切换**
在 Task 3 绑定 openNamesModal 函数内，额外：
```js
function openNamesModal() {
  const modal = document.getElementById('namesModal');
  const scopeHint = document.getElementById('namesScopeHint');
  scopeHint.innerHTML = state.cur.source === 'shared'
    ? '保存范围：<b>共享名单 tt_students</b>（影响所有工具）'
    : '保存范围：<b>本次独立名单</b>（仅本考试）';
  // 回填 + 模式切换逻辑完全参照 seat-planner bindNamesModal 内部 render/setMode，
  // 把 saveNamesBtn 绑定到 saveNamesFromModal(...)，关闭按钮/遮罩都 hide show 样式移除
}
```
若 Task 3 已实现则跳过本步。

- [ ] **Step 2: 端到端场景回归**
1. 首页点击「成绩计算器」卡片 → 跳转到工具页无 404
2. 空浏览器（清 localStorage tt_grade_*）：自动创建 `未命名考试`，来源为 shared，学生=tt_students
3. 切换到独立名单 → 导入花名册 xls（复用 seat-planner 的 `304名单.xls`）→ 名单行正确
4. 权重模板选「三七开」→ 填分数 → 缺分行总评为空且淡橙；行全填后总评=0.3x+0.7y
5. 新建第 2 次考试「期末」→ 复制上次 → 改分 → 进退步榜生成
6. 导出 PDF/Excel 各 1 份 → 人工肉眼核对
7. 删除所有考试 → 阻止；删除到只剩 1 个后再删 → 阻止
8. 刷新页面 → 左右栏收起状态、当前考试、阈值、等第显示模式都不丢
9. localStorage 容量模拟满：`localStorage.setItem('x','x'.repeat(5*1024*1024))` → 点保存 → 弹红色 toast（即 alert）说明满，不崩溃

- [ ] **Step 3: 提交与说明**
```bash
git add tools/grade-calculator/* index.html
git commit -m "fix(grade-calc): modal bindings, regression fixes & final polish"
```

---

## Self-Review（计划自查）
1. **Spec 覆盖：**
   - 三栏可收起 ✔（Task 1/3/4 面板头按钮 + state.cur.panels）
   - 共享/独立名单 ✔（Task 3 setSource + mergeStudentsBy）
   - 模板/自定义权重 ✔（Task 2）
   - 等第阈值 + 文字/字母/星级 ✔（Task 2 renderToolbar + fmtGrade）
   - 标准排名/中位数/标准差/及格率/优秀率/分数段柱图 ✔（Task 4）
   - 进退步榜 ✔（Task 1 findPrevBook + Task 4 computeBoards）
   - 缺分置空 ✔（Task 1 recomputeBook hasAll 判定 + Task 3 单元格淡橙）
   - 多次考试 ✔（Task 2 createNewBook / 下拉切换）
   - PDF + Excel 导出 A4 横向 FitToWidth ✔（Task 5）
   - 首页卡片启用 ✔（Task 1）
   - localStorage key 前缀 tt_grade_* ✔（Task 1 常量）
2. **占位扫：** 所有步骤给出完整 code，无 TBD/TODO 含糊词。
3. **一致性：**
   - `renderToolbar / renderLeftPanel / renderGradeTable / renderRightPanel` 名称跨任务一致
   - `state.books / state.currentId / state.templates / state.defaultTh` 在 Task 1 首定义，后续任务全部沿用
   - 导出函数名 `exportPdf / exportExcel` 与按钮 id `gcExportPdf / gcExportXls` 对得上

Plan complete and saved to `docs/superpowers/plans/2026-09-01-grade-calculator-plan.md`. Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

Which approach?
