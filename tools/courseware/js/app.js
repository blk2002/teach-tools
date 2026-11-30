/**
 * 课件生成器主逻辑（重做版）
 * - 三视图：单页预览 / 缩略图流 / 全屏放映
 * - 左侧缩略图侧栏，点击跳转
 * - 右侧编辑面板（A.3 编辑模式）：直接改文字，即时同步预览与缩略图
 * - 键盘左右翻页、Esc 退出放映
 */
const CW = {
  deck: null, theme: 'blue', pageIndex: 0, isDemo: false, view: 'single'
};

/* ============ 数据加载 ============ */
function cwLoadDemo() {
  CW.deck = JSON.parse(JSON.stringify(CW_DEMO));
  // 校验 meta.theme 是有效主题 key，否则 fallback 到默认主题
  CW.theme = CW_THEMES[CW.deck.meta.theme] ? CW.deck.meta.theme : CW_DEFAULT_THEME;
  CW.pageIndex = 0; CW.isDemo = true; CW.view = 'single';
  document.getElementById('cwDemoBar').hidden = false;
  cwSetView('single');
  cwRenderAll();
}
function cwExitDemo() {
  CW.deck = null; CW.isDemo = false;
  document.getElementById('cwDemoBar').hidden = true;
  document.getElementById('cwStage').innerHTML =
    '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#9aa4b0">' +
    '点右上角「看个演示」先看效果，或「新建课件」开始生成</div>';
  document.getElementById('cwThumbsList').innerHTML = '';
  document.getElementById('cwThumbsFoot').innerHTML = '';
  document.getElementById('cwGrid').innerHTML = '';
  document.getElementById('cwEditor').innerHTML = '<div class="cw-editor-h">编辑面板</div>' +
    '<div class="cw-ed-hint">演示态下可直接编辑预览；正式生成后内容会写入你自己的课件。</div>';
  document.getElementById('cwPager').innerHTML = '';
  document.getElementById('cwTotalInfo').textContent = '';
}

/* ============ 渲染总入口 ============ */
function cwRenderAll() {
  cwRenderThumbs();
  cwRenderThumbsFoot();
  cwRenderGrid();
  cwRenderCurrentPage();
  cwRenderEditor();
  cwRenderTotal();
}
function cwRenderTotal() {
  if (!CW.deck) { document.getElementById('cwTotalInfo').textContent = ''; return; }
  const total = CW.deck.pages.reduce((s, p) => s + (p.minutes || 0), 0);
  document.getElementById('cwTotalInfo').textContent = `共 ${CW.deck.pages.length} 页 · 约 ${total} 分钟`;
}

/* ============ 缩略图侧栏 ============ */
function cwRenderThumbs() {
  const box = document.getElementById('cwThumbsList');
  if (!CW.deck) { box.innerHTML = ''; return; }
  box.innerHTML = CW.deck.pages.map((p, i) =>
    `<div class="cw-thumb" data-idx="${i}">
       <div class="cap"><span class="n">${i + 1}</span><span class="t">${cwEscapeHtml(p.title || '')}</span><span class="m">${p.minutes || 0}′</span></div>
       <div class="cell" data-cell="${i}"></div>
     </div>`
  ).join('');
  box.querySelectorAll('.cw-thumb').forEach(el => {
    el.addEventListener('click', () => {
      CW.pageIndex = +el.dataset.idx;
      cwSetView('single');
      cwRenderCurrentPage(); cwRenderEditor(); cwMarkActiveThumb();
    });
  });
  CW.deck.pages.forEach((p, i) => {
    const cell = box.querySelector(`[data-cell="${i}"]`);
    cell.innerHTML = cwRenderPageHtml(p, CW.theme);
    cwScalePage(cell.firstChild, cell.clientWidth);
  });
  cwMarkActiveThumb();
}

/* 左侧底部：课程概览 + 页面级操作 */
function cwRenderThumbsFoot() {
  const box = document.getElementById('cwThumbsFoot');
  if (!CW.deck) { box.innerHTML = ''; return; }
  let total = 0, code = 0, prac = 0;
  CW.deck.pages.forEach(p => {
    total += (p.minutes || 0);
    if (p.type === 'code') code++;
    else if (p.type === 'practice') prac++;
  });
  const teach = CW.deck.pages.length - code - prac;
  box.innerHTML = `
    <div class="cw-thumb-stat">共 <b>${CW.deck.pages.length}</b> 页 · 约 <b>${total}</b> 分钟</div>
    <div class="cw-thumb-stat">讲 <b>${teach}</b> · 代码 <b>${code}</b> · 练 <b>${prac}</b></div>
    <div class="cw-thumb-acts">
      <button id="cwAddPage">+ 新增</button>
      <button id="cwDupPage">复制本页</button>
      <button id="cwDelPage">删除本页</button>
      <button id="cwUpPage">↑ 上移</button>
      <button id="cwDownPage">↓ 下移</button>
    </div>`;
  document.getElementById('cwAddPage').onclick = cwAddPage;
  document.getElementById('cwDupPage').onclick = cwDuplicatePage;
  document.getElementById('cwDelPage').onclick = cwDeletePage;
  document.getElementById('cwUpPage').onclick = () => cwMovePage(-1);
  document.getElementById('cwDownPage').onclick = () => cwMovePage(1);
}

/* 页面级操作 */
function cwAddPage() {
  if (!CW.deck) return;
  const np = { id: 'p' + Date.now(), type: 'summary', title: '新页面', minutes: 5, status: 'edited', content: {} };
  CW.deck.pages.splice(CW.pageIndex + 1, 0, np);
  CW.pageIndex++;
  cwRenderAll();
}
function cwDuplicatePage() {
  if (!CW.deck) return;
  const cp = JSON.parse(JSON.stringify(CW.deck.pages[CW.pageIndex]));
  cp.id = 'p' + Date.now(); cp.status = 'edited';
  CW.deck.pages.splice(CW.pageIndex + 1, 0, cp);
  CW.pageIndex++;
  cwRenderAll();
}
function cwDeletePage() {
  if (!CW.deck) return;
  if (CW.deck.pages.length <= 1) { alert('至少保留一页'); return; }
  CW.deck.pages.splice(CW.pageIndex, 1);
  if (CW.pageIndex >= CW.deck.pages.length) CW.pageIndex = CW.deck.pages.length - 1;
  cwRenderAll();
}
function cwMovePage(dir) {
  if (!CW.deck) return;
  const i = CW.pageIndex, j = i + dir;
  if (j < 0 || j >= CW.deck.pages.length) return;
  const arr = CW.deck.pages;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  CW.pageIndex = j;
  cwRenderAll();
}
function cwMarkActiveThumb() {
  document.querySelectorAll('#cwThumbs .cw-thumb').forEach(el =>
    el.classList.toggle('active', +el.dataset.idx === CW.pageIndex));
}

/* ============ 缩略图流（大网格） ============ */
function cwRenderGrid() {
  const box = document.getElementById('cwGrid');
  if (!CW.deck) { box.innerHTML = ''; return; }
  box.innerHTML = CW.deck.pages.map((p, i) =>
    `<div class="cw-thumb" data-idx="${i}">
       <div class="cap"><span class="n">${i + 1}</span><span class="t">${cwEscapeHtml(p.title || '')}</span><span class="m">${p.minutes || 0}′</span></div>
       <div class="cell" data-cell="${i}"></div>
     </div>`
  ).join('');
  box.querySelectorAll('.cw-thumb').forEach(el => {
    el.addEventListener('click', () => {
      CW.pageIndex = +el.dataset.idx;
      cwSetView('single');
      cwRenderCurrentPage(); cwRenderEditor(); cwMarkActiveThumb();
    });
  });
  CW.deck.pages.forEach((p, i) => {
    const cell = box.querySelector(`[data-cell="${i}"]`);
    cell.innerHTML = cwRenderPageHtml(p, CW.theme);
    cwScalePage(cell.firstChild, cell.clientWidth);
  });
}

/* 设置缩略图内页面的字号缩放（基于格子宽度 / 960 设计基准） */
function cwScalePage(pageEl, cellWidth) {
  if (pageEl) pageEl.style.setProperty('--cw-scale', ((cellWidth || 130) / 960).toFixed(4));
}

/* ============ 当前页大预览 ============ */
function cwRenderCurrentPage() {
  const page = CW.deck.pages[CW.pageIndex];
  document.getElementById('cwStage').innerHTML = cwRenderPageHtml(page, CW.theme);
  cwUpdateScale();
  cwRenderPager();
}
function cwRenderPager() {
  const n = CW.deck.pages.length;
  const pg = document.getElementById('cwPager');
  pg.innerHTML =
    `<button id="cwPrev" ${CW.pageIndex === 0 ? 'disabled' : ''}>← 上一页</button>
     <span class="pg-info">第 ${CW.pageIndex + 1} / ${n} 页</span>
     <button id="cwNext" ${CW.pageIndex === n - 1 ? 'disabled' : ''}>下一页 →</button>
     <span class="spacer"></span>
     <button id="cwFsFromPager">⛶ 放映这一页</button>`;
  document.getElementById('cwPrev').addEventListener('click', cwPrev);
  document.getElementById('cwNext').addEventListener('click', cwNext);
  document.getElementById('cwFsFromPager').addEventListener('click', () => cwOpenFullscreen());
}

function cwPrev() { if (CW.pageIndex > 0) { CW.pageIndex--; cwRenderCurrentPage(); cwRenderEditor(); cwMarkActiveThumb(); if (CW.fsOpen) cwRenderFs(); } }
function cwNext() { if (CW.pageIndex < CW.deck.pages.length - 1) { CW.pageIndex++; cwRenderCurrentPage(); cwRenderEditor(); cwMarkActiveThumb(); if (CW.fsOpen) cwRenderFs(); } }

/** 舞台宽度变化 → 字号缩放，保证预览所见即所得 */
function cwUpdateScale() {
  const stage = document.getElementById('cwStage');
  if (!stage) return;
  const scale = stage.clientWidth / 960;
  stage.style.setProperty('--cw-scale', scale.toFixed(4));
}
window.addEventListener('resize', () => { cwUpdateScale(); cwRescaleThumbs(); });
function cwRescaleThumbs() {
  if (!CW.deck) return;
  document.querySelectorAll('#cwThumbs .cell').forEach((cell, i) => cwScalePage(cell.firstChild, cell.clientWidth));
  document.querySelectorAll('#cwGrid .cell').forEach((cell, i) => cwScalePage(cell.firstChild, cell.clientWidth));
}

/* ============ 右侧编辑面板（A.3 编辑模式） ============ */
function cwEditSchema(page) {
  const sch = [{ key: '__title', label: '标题', kind: 'text' }];
  switch (page.type) {
    case 'cover':      sch.push({ key: 'subtitle', label: '副标题', kind: 'text' }, { key: 'meta', label: '课程信息', kind: 'text' }); break;
    case 'objectives': sch.push({ key: 'items', label: '学习目标（每行一条）', kind: 'list' }); break;
    case 'hook':       sch.push({ key: 'question', label: '情境问题', kind: 'area' }, { key: 'hint', label: '提示语', kind: 'text' }); break;
    case 'concept':    sch.push({ key: 'syntax', label: '示例代码', kind: 'code' }, { key: 'points', label: '要点（每行一条）', kind: 'list' }); break;
    case 'code':       sch.push({ key: 'code', label: '代码', kind: 'code' }, { key: 'tip', label: '批注 / 易错点', kind: 'area' }, { key: 'output', label: '运行结果', kind: 'area' }); break;
    case 'practice':   sch.push({ key: 'questions', label: '题目（每行一道）', kind: 'list' }); break;
    case 'summary':    sch.push({ key: 'points', label: '小结要点（每行一条）', kind: 'list' }); break;
    case 'homework':   sch.push({ key: 'items', label: '作业项（每行一条）', kind: 'list' }, { key: 'submit', label: '提交方式', kind: 'text' }); break;
  }
  return sch;
}
function cwSchemaValue(page, key) {
  if (key === '__title') return page.title || '';
  if (key === 'questions') {
    const arr = page.questions || [];
    return arr.map(x => (x && x.text) ? x.text : x).join('\n');
  }
  const v = page.content ? page.content[key] : null;
  if (Array.isArray(v)) return v.map(x => (x && x.text) ? x.text : x).join('\n');
  return v || '';
}
function cwSchemaSet(page, key, raw) {
  const val = (raw === undefined ? '' : String(raw));
  if (key === '__title') { page.title = val; return; }
  if (!page.content) page.content = {};
  // 题目数组需要保留对象结构（与 cwGetField 保持一致，存于 page.questions 顶层）
  if (key === 'questions') {
    page.questions = val.split('\n').map((t, i) => ({ id: 'q' + (i + 1), text: t.trim(), imageData: null, source: 'manual', bankId: null })).filter(q => q.text);
    return;
  }
  if (cwEditSchema(page).find(f => f.key === key && f.kind === 'list')) {
    page.content[key] = val.split('\n').map(s => s.trim()).filter(s => s);
    return;
  }
  page.content[key] = val;
  if (key === 'code' || key === 'syntax') page.content[key] = val; // 保留换行
  page.status = 'edited';
}
function cwRenderEditor() {
  const box = document.getElementById('cwEditor');
  if (!CW.deck) return;
  const page = CW.deck.pages[CW.pageIndex];
  const def = CW_LAYOUTS[page.type];

  // 分组 1：页面信息
  let html = `<div class="cw-ed-section">
    <div class="cw-ed-section-h">页面信息</div>
    <div class="cw-ed-meta-line"><span>页：</span><b>第 ${CW.pageIndex + 1} / ${CW.deck.pages.length} 页</b></div>
    <div class="cw-ed-meta-line"><span>版式：</span><b>${page.type}</b>${page.variant ? ' / ' + page.variant : ''}</div>
    <div class="cw-ed-meta-line"><span>建议时长：</span><b>${page.minutes || 0}</b> 分钟${CW.isDemo ? ' · 演示态' : ''}</div>
  </div>`;
  if (CW.isDemo) html += '<div class="cw-ed-hint">演示态：编辑只影响当前预览，不会写入你的永久课件。点「新建课件」后内容才会保存。</div>';

  // 分组 2：版式切换（仅对含 variant 的版式显示）
  if (def.variants) {
    const keys = Object.keys(def.variants);
    if (keys.length > 1) {
      html += `<div class="cw-ed-section">
        <div class="cw-ed-section-h">版式切换</div>
        <div class="cw-variant-btns" id="cwVariantBtns">`;
      keys.forEach(k => {
        html += `<button data-v="${k}" class="${page.variant === k ? 'active' : ''}">${k === 'a' ? '左讲右码' : k === 'b' ? '上码下讲' : k}</button>`;
      });
      html += `</div></div>`;
    }
  }

  // 分组 3：内容编辑
  html += `<div class="cw-ed-section"><div class="cw-ed-section-h">内容编辑</div>`;
  cwEditSchema(page).forEach(f => {
    const val = cwSchemaValue(page, f.key);
    const id = 'cwf_' + f.key;
    html += `<div class="cw-ed-row"><label for="${id}">${f.label}</label>`;
    if (f.kind === 'area' || f.kind === 'list' || f.kind === 'code') {
      const rows = f.kind === 'list' || f.kind === 'code' ? 4 : 3;
      const cls = f.kind === 'code' ? 'cw-ed-code' : '';
      html += `<textarea id="${id}" class="${cls}" rows="${rows}">${cwEscapeHtml(val)}</textarea>`;
    } else {
      html += `<input id="${id}" type="text" value="${cwEscapeAttr(val)}">`;
    }
    html += '</div>';
  });
  html += `</div>`;

  box.innerHTML = html;

  // 版式切换按钮
  const vb = document.getElementById('cwVariantBtns');
  if (vb) vb.querySelectorAll('button').forEach(b => {
    b.addEventListener('click', () => {
      page.variant = b.dataset.v;
      page.status = 'edited';
      cwRenderCurrentPage(); cwRenderThumbs(); cwRenderGrid(); cwRenderEditor(); cwMarkActiveThumb();
    });
  });

  // 内容输入：编辑即同步，但不重建编辑器本身（保留焦点）
  cwEditSchema(page).forEach(f => {
    const el = document.getElementById('cwf_' + f.key);
    el.addEventListener('input', () => {
      cwSchemaSet(page, f.key, el.value);
      cwRenderCurrentPage();
      cwRenderThumbs();
      cwRenderGrid();
      cwMarkActiveThumb();
    });
  });
}

/* ============ 主题 ============ */
function cwCycleTheme() {
  const keys = Object.keys(CW_THEMES);
  CW.theme = keys[(keys.indexOf(CW.theme) + 1) % keys.length];
  if (CW.deck) cwRenderAll();
}

/* ============ 视图切换 ============ */
function cwSetView(v) {
  CW.view = v;
  document.querySelectorAll('#cwViewSeg button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  const ws = document.getElementById('cwWorkspace');
  const gridView = document.getElementById('cwGridView');
  if (v === 'grid') {
    ws.hidden = true; gridView.hidden = false;
    document.getElementById('cwGridInfo').textContent = `${CW.deck ? CW.deck.pages.length : 0} 页 · 点击任意页回到单页编辑`;
    cwRenderGrid();
  } else {
    ws.hidden = false; gridView.hidden = true;
    if (v === 'single') { cwRenderCurrentPage(); cwRenderEditor(); cwMarkActiveThumb(); }
  }
}

/* ============ 全屏放映 ============ */
CW.fsOpen = false;
function cwOpenFullscreen() {
  CW.fsOpen = true;
  const fs = document.getElementById('cwFs');
  fs.classList.add('show');
  cwRenderFs();
}
function cwCloseFullscreen() {
  CW.fsOpen = false;
  document.getElementById('cwFs').classList.remove('show');
}
function cwRenderFs() {
  const page = CW.deck.pages[CW.pageIndex];
  const frame = document.getElementById('cwFsFrame');
  frame.innerHTML = cwRenderPageHtml(page, CW.theme);
  const w = frame.clientWidth;
  frame.firstChild.style.setProperty('--cw-scale', (w / 960).toFixed(4));
  document.getElementById('cwFsTitle').textContent =
    `${CW.pageIndex + 1} / ${CW.deck.pages.length} · ${page.title || ''}`;
}

/* ============ 导出 ============ */
async function cwExport() {
  if (!CW.deck) { alert('请先打开演示课件或新建课件'); return; }
  const btn = document.getElementById('cwExportBtn');
  btn.disabled = true; btn.textContent = '导出中…';
  try {
    await cwExportPptx(CW.deck, CW.theme);
  } catch (e) {
    console.error(e);
    alert('导出失败：' + (e.message || e));
  } finally {
    btn.disabled = false; btn.textContent = '⬇ 导出 PPTX';
  }
}

/* ============ 工具 ============ */
function cwEscapeAttr(s) { return cwEscapeHtml(s).replace(/"/g, '&quot;'); }

/* ============ 新建课件向导 ============ */
const cwGen = { meta: null, outline: null, result: null };

function cwGenOpen() {
  cwGen.meta = null; cwGen.outline = null; cwGen.result = null;
  // 每次打开清理上次的输入（保留主题与学段）
  document.getElementById('cwGenTopic').value = '';
  document.getElementById('cwGenTextbook').value = '';
  document.getElementById('cwGenGoal').value = '';
  document.getElementById('cwGenMinutes').value = '90';
  cwSylSetSrc('free');
  cwGenShowStep(1);
  cwGenUpdateAiStatus();
  document.getElementById('cwGenModal').classList.add('show');
}
function cwGenClose() {
  document.getElementById('cwGenModal').classList.remove('show');
}
function cwGenShowStep(n) {
  ['cwGenStep1','cwGenStep2','cwGenStep3'].forEach((id, i) => {
    document.getElementById(id).hidden = (i + 1 !== n);
  });
  document.getElementById('cwGenFinishBtn').hidden = true;
}
function cwGenCollectMeta() {
  const syl = cwSylCollect();
  return {
    topic: syl ? syl.topicName : document.getElementById('cwGenTopic').value.trim(),
    stage: document.getElementById('cwGenStage').value,
    subject: document.getElementById('cwGenSubject').value,
    minutes: parseInt(document.getElementById('cwGenMinutes').value, 10) || 90,
    lessonType: document.getElementById('cwGenLessonType').value,
    textbook: document.getElementById('cwGenTextbook').value.trim(),
    goal: syl ? '' : document.getElementById('cwGenGoal').value.trim(),
    syllabus: syl,
    theme: CW_THEMES[CW.theme] ? CW.theme : CW_DEFAULT_THEME
};
}
function cwGenUpdateAiStatus() {
  const el = document.getElementById('cwGenAiStatus');
  if (!el) return;
  if (CW_AI.isConfigured()) {
    const cfg = CW_AI.getEffectiveConfig();
    const mode = cfg.usePlatformAI ? '平台默认' : '自定义';
    el.textContent = `已配置（${mode} · ${cfg.model}）✓`;
    el.style.color = '#0F6E56';
  } else {
    el.textContent = '未配置（点击右侧「配置）';
    el.style.color = '#993C1D';
  }
}
/** 从设置表单收集全部字段（含课件生成要求、AI 来源） */
function cwGenReadCfgForm() {
  return {
    usePlatformAI: document.getElementById('cwAiModePlatform').checked,
    baseUrl: document.getElementById('cwAiCfgBaseUrl').value.trim(),
    apiKey: document.getElementById('cwAiCfgKey').value.trim(),
    model: cwGenReadModel(),
    [CW_AI.FIELD_EXTRA]: (document.getElementById('cwAiCfgExtraRules').value || '').trim()
  };
}

/** 切换课件 AI 来源时显示/隐藏自定义配置区 */
function cwGenToggleAiMode() {
  const isCustom = document.getElementById('cwAiModeCustom').checked;
  document.getElementById('cwAiCustomConfigArea').style.display = isCustom ? 'block' : 'none';
  document.getElementById('cwAiPlatformInfo').style.display = isCustom ? 'none' : 'block';
  cwGenUpdatePlatformInfo();

  // 选中态高亮卡片边框
  const platformLabel = document.getElementById('cwAiModePlatformLabel');
  const customLabel = document.getElementById('cwAiModeCustomLabel');
  const activeBorder = '2px solid var(--color-primary, #6366f1)';
  const inactiveBorder = '1px solid var(--border-color, #ddd)';
  if (isCustom) {
    customLabel.style.border = activeBorder;
    customLabel.style.background = 'var(--color-background-secondary, #f8f8fb)';
    platformLabel.style.border = inactiveBorder;
    platformLabel.style.background = '';
  } else {
    platformLabel.style.border = activeBorder;
    platformLabel.style.background = 'var(--color-background-secondary, #f8f8fb)';
    customLabel.style.border = inactiveBorder;
    customLabel.style.background = '';
  }
}

/** 更新课件平台默认 AI 的可用状态提示 */
function cwGenUpdatePlatformInfo() {
  const pd = CW_PLATFORM_AI_DEFAULT;
  document.getElementById('cwAiPlatformModel').textContent = pd.model || '—';
  const ok = !!(pd.viaProxy && pd.proxyUrl && pd.model);
  document.getElementById('cwAiPlatformStatusIcon').textContent = ok ? '✅' : '⚠️';
  document.getElementById('cwAiPlatformStatusText').textContent = ok ? '平台 AI 可用' : '平台 AI 未配置';
  document.getElementById('cwAiPlatformWarning').style.display = ok ? 'none' : 'inline';
}

function cwGenOpenCfg() {
  const cfg = CW_AI.getConfig() || {};
  const usePlatform = cfg.usePlatformAI !== false;
  document.getElementById('cwAiModePlatform').checked = usePlatform;
  document.getElementById('cwAiModeCustom').checked = !usePlatform;

  // 自定义模式下，如果用户从未明确保存过自定义配置，则清空输入框，避免把平台默认地址/模型误填进去
  const hasSavedCustom = cfg.usePlatformAI === false;
  document.getElementById('cwAiCfgBaseUrl').value = hasSavedCustom ? (cfg.baseUrl || '') : '';
  document.getElementById('cwAiCfgKey').value = hasSavedCustom ? (cfg.apiKey || '') : '';
  document.getElementById('cwAiCfgExtraRules').value = CW_AI.getExtraRules();
  // 把保存的模型名映射到 select 的 option；不在预设里则切到「自定义」
  const sel = document.getElementById('cwAiCfgModel');
  const custom = document.getElementById('cwAiCfgModelCustom');
  const saved = hasSavedCustom ? (cfg.model || '').trim() : '';
  if (saved) {
    const matched = Array.from(sel.options).find(o => o.value === saved);
    if (matched) {
      sel.value = saved;
      custom.style.display = 'none';
    } else {
      sel.value = '__custom__';
      custom.style.display = '';
      custom.value = saved;
    }
  } else {
    // 首次使用自定义模式：select 回到第一个默认 option，不预填平台模型
    sel.value = sel.options[0] ? sel.options[0].value : '';
    custom.style.display = 'none';
    custom.value = '';
  }
  document.getElementById('cwAiCfgTestResult').textContent = '';
  cwGenSyncModelToBaseUrl();
  cwGenUpdatePlatformInfo();
  cwGenToggleAiMode();
  document.getElementById('cwAiCfgModal').classList.add('show');
}
/** select 改变时：选预设则同步 Base URL；选「自定义」则显示输入框 */
function cwGenSyncModelToBaseUrl() {
  const sel = document.getElementById('cwAiCfgModel');
  const custom = document.getElementById('cwAiCfgModelCustom');
  const opt = sel.options[sel.selectedIndex];
  if (!opt) return;
  if (opt.value === '__custom__') {
    custom.style.display = '';
  } else {
    custom.style.display = 'none';
    if (opt.dataset.url) document.getElementById('cwAiCfgBaseUrl').value = opt.dataset.url;
  }
}
/** 读取最终模型名（从 select 或 custom input） */
function cwGenReadModel() {
  const sel = document.getElementById('cwAiCfgModel');
  const custom = document.getElementById('cwAiCfgModelCustom');
  if (sel.value === '__custom__') return custom.value.trim();
  return sel.value;
}
function cwGenCloseCfg() { document.getElementById('cwAiCfgModal').classList.remove('show'); }
function cwGenSaveCfg() {
  const cfg = cwGenReadCfgForm();
  if (!cfg.usePlatformAI && (!cfg.baseUrl || !cfg.apiKey || !cfg.model)) {
    alert('请填写完整三项（接口地址 / 密钥 / 模型）'); return;
  }
  CW_AI.saveConfig(cfg);
  cwGenCloseCfg();
  cwGenUpdateAiStatus();
  const mode = cfg.usePlatformAI ? '平台默认' : '自定义';
  alert(`已保存（${mode} · ${CW_AI.getEffectiveConfig().model}）` + (cfg[CW_AI.FIELD_EXTRA] ? '，课件生成要求已生效' : ''));
}
async function cwGenTestCfg() {
  const cfg = cwGenReadCfgForm();
  if (!cfg.usePlatformAI && (!cfg.baseUrl || !cfg.apiKey || !cfg.model)) {
    alert('请填写完整三项'); return;
  }
  CW_AI.saveConfig(cfg); // 临时保存以便测试
  const el = document.getElementById('cwAiCfgTestResult');
  el.textContent = '测试中…'; el.style.color = 'var(--text-secondary)';
  try {
    await CW_AI.chat([{ role: 'user', content: '回复 ok' }], { temperature: 0, timeoutMs: 15000 });
    el.textContent = '连接成功 ✓'; el.style.color = '#0F6E56';
  } catch (e) {
    el.textContent = '失败：' + e.message; el.style.color = '#993C1D';
  }
}

/** 「转圈 + 文案」，用于所有等待 AI 返回的按钮与进度区 */
function cwSpinText(text, large) {
  return `<span class="cw-spin${large ? ' cw-spin--lg' : ''}"></span>${cwEscapeHtml(text)}`;
}
/** 按钮切到等待态：禁用 + 转圈文案 */
function cwBtnBusy(btn, text) {
  btn.disabled = true;
  btn.dataset.idleText = btn.dataset.idleText || btn.textContent;
  btn.innerHTML = cwSpinText(text);
}
/** 按钮恢复常态 */
function cwBtnIdle(btn) {
  btn.disabled = false;
  if (btn.dataset.idleText) btn.textContent = btn.dataset.idleText;
}

async function cwGenStart() {
  const meta = cwGenCollectMeta();
  if (!meta.topic) { alert('请填写课题'); return; }
  if (!CW_AI.isConfigured()) { alert('请先配置 AI'); cwGenOpenCfg(); return; }
  cwGen.meta = meta;
  const btn = document.getElementById('cwGenStartBtn');
  cwBtnBusy(btn, '正在生成大纲…');
  try {
    const outline = await cwGenerateOutline(meta);
    cwGen.outline = outline;
    cwGenRenderOutline(outline);
    cwGenShowStep(2);
  } catch (e) {
    alert('生成大纲失败：' + e.message);
  } finally {
    cwBtnIdle(btn);
  }
}
/** 大纲条目渲染为可编辑列表：每行 序号/拖拽手柄/类型徽标/标题输入/分钟输入/目的输入/删除按钮 */
const CW_TYPE_BADGE = {
  cover: '封面', objectives: '目标', hook: '导入', concept: '讲解', code: '代码',
 summary: '小结', homework: '作业', practice: '练习'
};
function cwGenRenderOutline() {
  const outline = cwGen.outline;
  const meta = document.getElementById('cwGenOutlineMeta');
  if (meta) {
    const totalMin = outline.reduce((s, p) => s + (parseInt(p.minutes, 10) || 0), 0);
    const m = cwGen.meta || {};
    meta.innerHTML = `<span>课题：<b>${cwEscapeHtml(m.topic || '未命名')}</b></span>
      <span>${STAGE_GUIDE[m.stage] || ''} · ${SUBJECT_GUIDE[m.subject] || ''}</span>
      <span>课时 <b>${m.minutes || 90} 分钟</b></span>
      <span>已规划 <b style="color:${Math.abs(totalMin - (m.minutes || 90)) > 10 ? '#993C1D' : '#0F6E56'}">${totalMin} 分钟</b>（${outline.length} 页）</span>`;
  }
  const box = document.getElementById('cwGenOutline');
  box.innerHTML = outline.map((it, i) => `
    <div class="cw-gen-row-item" draggable="true" data-idx="${i}">
      <span class="cw-gen-num">${i + 1}</span>
      <span class="cw-gen-drag" title="拖拽排序">≡</span>
      <span class="cw-gen-type cw-gen-type-${it.type}">${CW_TYPE_BADGE[it.type] || it.type}</span>
      <input class="cw-gen-title" type="text" value="${cwEscapeAttr(it.title)}" placeholder="本页标题">
      <input class="cw-gen-min" type="number" value="${it.minutes}" min="1" max="20" title="分钟数">
      <input class="cw-gen-reason" type="text" value="${cwEscapeAttr(it.reason || '')}" placeholder="本页目的（可空）">
      <button class="cw-gen-del" title="删除这一页">×</button>
    </div>`).join('');
  cwGenBindOutlineHandlers();
}
/** 在大纲末尾新增一页（默认小结/概念页，让用户编辑） */
function cwGenAddPage() {
  if (!cwGen.outline) return;
  if (cwGen.outline.length >= 20) { alert('大纲最多 20 页'); return; }
  // 默认 type 从上一页接（更自然），或回落 concept
  const last = cwGen.outline[cwGen.outline.length - 1];
  const type = last ? last.type : 'concept';
  const newItem = {
    type,
    title: '新页面',
    minutes: 5,
    reason: '',
    points: [],
    variant: CW_TYPE_VARIANT[type],
    language: last ? last.language : 'python'
  };
  cwGen.outline.push(newItem);
  cwGenRenderOutline();
  // 自动聚焦到新行标题
  setTimeout(() => {
    const inputs = document.querySelectorAll('#cwGenOutline .cw-gen-title');
    const last = inputs[inputs.length - 1];
    if (last) { last.focus(); last.select(); }
  }, 50);
}
/** 重置大纲：回到 AI 刚生成的状态（删掉手动增删排序） */
async function cwGenResetOutline() {
  if (!cwGen.meta || !cwGen.meta.topic) { alert('元数据丢失，无法重置'); return; }
  if (!confirm('确定要恢复到 AI 生成的大纲吗？当前修改会丢失。')) return;
  const btn = document.getElementById('cwGenResetBtn');
  cwBtnBusy(btn, '重新生成中…');
  try {
    const outline = await cwGenerateOutline(cwGen.meta);
    cwGen.outline = outline;
    cwGenRenderOutline();
  } catch (e) {
    alert('重置失败：' + e.message);
  } finally {
    cwBtnIdle(btn);
  }
}
function cwGenBindOutlineHandlers() {
  const box = document.getElementById('cwGenOutline');
  // 输入即同步数据
  box.querySelectorAll('.cw-gen-title').forEach((el, idx) => {
    el.addEventListener('input', () => { cwGen.outline[idx].title = el.value; });
  });
  box.querySelectorAll('.cw-gen-min').forEach((el, idx) => {
    el.addEventListener('input', () => {
      const v = Math.max(1, Math.min(20, parseInt(el.value, 10) || 5));
      cwGen.outline[idx].minutes = v;
      cwGenRefreshOutlineMeta();
    });
  });
  box.querySelectorAll('.cw-gen-reason').forEach((el, idx) => {
    el.addEventListener('input', () => { cwGen.outline[idx].reason = el.value; });
  });
  // 删除
  box.querySelectorAll('.cw-gen-del').forEach((el, idx) => {
    el.addEventListener('click', () => {
      if (cwGen.outline.length <= 3) { alert('大纲至少保留 3 页'); return; }
      cwGen.outline.splice(idx, 1);
      cwGenRenderOutline();
    });
  });
  // 拖拽排序
  let draggingIdx = null;
  box.querySelectorAll('.cw-gen-row-item').forEach(el => {
    el.addEventListener('dragstart', (e) => {
      draggingIdx = parseInt(el.dataset.idx, 10);
      el.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(draggingIdx));
    });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); cwGenRenderOutline(); });
    el.addEventListener('dragover', (e) => {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const overIdx = parseInt(el.dataset.idx, 10);
      if (draggingIdx === null || overIdx === draggingIdx) return;
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      const from = draggingIdx, to = parseInt(el.dataset.idx, 10);
      if (from === null || from === to) return;
      const item = cwGen.outline.splice(from, 1)[0];
      cwGen.outline.splice(to, 0, item);
      draggingIdx = null;
      cwGenRenderOutline();
    });
  });
}
/** 只刷新元信息条（分钟变化时无需重渲染整个列表） */
function cwGenRefreshOutlineMeta() {
  const meta = document.getElementById('cwGenOutlineMeta');
  if (!meta || !cwGen.meta) return;
  const totalMin = cwGen.outline.reduce((s, p) => s + (parseInt(p.minutes, 10) || 0), 0);
  const m = cwGen.meta;
  meta.innerHTML = `<span>课题：<b>${cwEscapeHtml(m.topic || '未命名')}</b></span>
    <span>${STAGE_GUIDE[m.stage] || ''} · ${SUBJECT_GUIDE[m.subject] || ''}</span>
    <span>课时 <b>${m.minutes || 90} 分钟</b></span>
    <span>已规划 <b style="color:${Math.abs(totalMin - (m.minutes || 90)) > 10 ? '#993C1D' : '#0F6E56'}">${totalMin} 分钟</b>（${cwGen.outline.length} 页）</span>`;
}

async function cwGenConfirm() {
  const meta = cwGen.meta, outline = cwGen.outline;
  if (!meta || !outline) return;
  cwGenShowStep(3);
  document.getElementById('cwGenFinishBtn').hidden = true;
  const bar = document.getElementById('cwGenProgressBar');
  const msg = document.getElementById('cwGenProgressMsg');
  const result = document.getElementById('cwGenResult');
  result.innerHTML = '';
  // 每次进入都重置进度区，避免上一次失败留下的红色文案与进度残留
  bar.style.width = '0%';
  msg.style.color = '';
  msg.innerHTML = cwSpinText('准备生成…', true);
  try {
    const on = ({ phase, current, total, message }) => {
      bar.style.width = Math.round(current / total * 100) + '%';
      // 生成中显示转圈，全部完成时换成静态文案
      if (phase === 'done') msg.textContent = message;
      else msg.innerHTML = cwSpinText(message, true);
    };
    const generated = await cwGenerateAll(meta, on, outline);
    cwGen.result = generated;
    const success = generated.pages.filter(p => p.status !== 'failed').length;
    const failed = generated.pages.length - success;
    const failedList = generated.pages.filter(p => p.status === 'failed');
    let summary = `生成完成：成功 <b>${success}</b> 页`;
    if (failed) summary += `，失败 <b style="color:#993C1D">${failed}</b> 页（可稍后在右侧手动填写）`;
    if (failedList.length) {
      summary += '<br><span style="color:var(--text-secondary);font-size:12px">失败原因：</span><ul style="margin:4px 0 0;padding-left:18px">';
      failedList.forEach((p, i) => {
        const idx = generated.pages.indexOf(p) + 1;
        summary += `<li>第 ${idx} 页「${cwEscapeHtml(p.title)}」：${cwEscapeHtml(p.error || '')}</li>`;
      });
      summary += '</ul>';
    }
    result.innerHTML = summary;
    document.getElementById('cwGenFinishBtn').hidden = false;
  } catch (e) {
    msg.textContent = '生成失败：' + e.message;
    msg.style.color = '#993C1D';
  }
}

function cwGenFinish() {
  const generated = cwGen.result;
  if (!generated) return;
  // 把生成结果转成 CW.deck 可用格式（补 id、status）
  CW.deck = {
    id: 'gen-' + Date.now(),
    meta: generated.meta,
    pages: generated.pages.map((p, i) => ({ id: 'p' + (i + 1), ...p }))
  };
  CW.theme = CW_THEMES[generated.meta.theme] ? generated.meta.theme : CW_DEFAULT_THEME;
  CW.pageIndex = 0; CW.isDemo = false; CW.view = 'single';
  document.getElementById('cwDemoBar').hidden = true;
  cwGenClose();
  cwSetView('single');
  cwRenderAll();
  // 提示成功
  alert(`课件生成完成 ✓\n共 ${generated.pages.length} 页，可点页进入预览并导出 PPTX。`);
}

/* ============ 从考纲生成 ============ */
const CW_SYLLABUS = { list: [], src: 'free' };

/** 装配考纲数据（GESP + CSP）；数据缺失时禁用入口，降级为自由主题 */
function cwSylInit() {
  if (typeof CW_GESP_SYLLABUS !== 'undefined') CW_SYLLABUS.list.push(CW_GESP_SYLLABUS);
  if (typeof CW_CSP_SYLLABUS !== 'undefined') CW_SYLLABUS.list.push(CW_CSP_SYLLABUS);
  if (!CW_SYLLABUS.list.length) {
    document.querySelector('#cwGenSrcSeg [data-src="syllabus"]').disabled = true;
    return;
  }
  const examSel = document.getElementById('cwGenExam');
  examSel.innerHTML = CW_SYLLABUS.list.map(s =>
    `<option value="${s.id}">${s.name}　${s.fullName}</option>`).join('');
  examSel.addEventListener('change', cwSylRenderLevels);
  document.getElementById('cwGenLevel').addEventListener('change', cwSylRenderTopics);
  document.getElementById('cwGenTopicSel').addEventListener('change', cwSylApply);
  cwSylRenderLevels();
}

function cwSylExam() {
  const list = CW_SYLLABUS.list;
  return list.find(s => s.id === document.getElementById('cwGenExam').value) || list[0];
}
function cwSylLevel() {
  const exam = cwSylExam();
  return exam.groups.find(g => g.id === document.getElementById('cwGenLevel').value) || exam.groups[0];
}
function cwSylTopic() {
  const level = cwSylLevel();
  return level.topics.find(t => t.id === document.getElementById('cwGenTopicSel').value) || level.topics[0];
}

function cwSylRenderLevels() {
  const exam = cwSylExam();
  document.getElementById('cwGenLevel').innerHTML = exam.groups.map(g =>
    `<option value="${g.id}">${g.name}${g.brief ? '（' + g.brief + '）' : ''}</option>`).join('');
  cwSylRenderTopics();
}
function cwSylRenderTopics() {
  const level = cwSylLevel();
  document.getElementById('cwGenTopicSel').innerHTML = level.topics.map(t =>
    `<option value="${t.id}">${t.block ? t.block + ' · ' : ''}${t.name}</option>`).join('');
  cwSylApply();
}

/** 选中章节后：回填学段/学科，并渲染考纲要点预览 */
function cwSylApply() {
  const exam = cwSylExam(), level = cwSylLevel(), topic = cwSylTopic();
  if (!exam || !level || !topic) return;
  document.getElementById('cwGenStage').value = cwSylStageOf(exam, level);
  document.getElementById('cwGenSubject').value = 'coding';

  const points = (topic.points || []).map(p => `<li>${cwEscapeHtml(cwStripDiff(p))}</li>`).join('');
  document.getElementById('cwGenSylPreview').innerHTML = `
    <div><span class="cw-gen-syl-tag">${cwEscapeHtml(exam.name)}</span>
      <span class="cw-gen-syl-tag">${cwEscapeHtml(level.name)}</span>
      <b>${cwEscapeHtml(topic.name)}</b></div>
    ${level.goal ? `<div style="margin-top:4px">级别目标：${cwEscapeHtml(level.goal)}</div>` : ''}
    ${points ? `<div style="margin-top:6px">考纲要点：</div><ul>${points}</ul>` : ''}
    <div class="cw-gen-syl-note">${topic.code
      ? '该知识点已内置典型代码示例，生成时会一并提供给 AI 参考。'
      : '该知识点以理论讲解为主，生成时会侧重概念与练习。'}　课时与课型可继续调整。</div>`;
}

/** 按考纲级别推断学段（决定生成内容的语言难度与语气） */
function cwSylStageOf(exam, level) {
  if (exam.id === 'csp') return level.id === 'csp-s' ? 'senior' : 'junior';
  const n = parseInt(String(level.id).replace('gesp-', ''), 10) || 1;
  if (n <= 2) return 'primary-high';
  if (n <= 6) return 'junior';
  return 'senior';
}

/** 去掉考纲要点里的难度系数标记【X】，避免干扰 AI 理解 */
function cwStripDiff(s) { return String(s).replace(/【\d+】/g, '').trim(); }

/** 收集当前考纲选题；自由主题模式返回 null */
function cwSylCollect() {
  if (CW_SYLLABUS.src !== 'syllabus' || !CW_SYLLABUS.list.length) return null;
  const exam = cwSylExam(), level = cwSylLevel(), topic = cwSylTopic();
  if (!exam || !level || !topic) return null;
  return {
    examId: exam.id, examName: exam.name,
    levelId: level.id, levelName: level.name,
    topicId: topic.id, topicName: topic.name,
    topicBlock: topic.block || '',
    topicGoal: level.goal || '',
    topicPoints: (topic.points || []).map(cwStripDiff),
    topicCode: topic.code || ''
  };
}

/** 切换选题方式：自由主题 / 从考纲生成 */
function cwSylSetSrc(src) {
  if (src === 'syllabus' && !CW_SYLLABUS.list.length) src = 'free';
  CW_SYLLABUS.src = src;
  document.querySelectorAll('#cwGenSrcSeg button').forEach(b =>
    b.classList.toggle('active', b.dataset.src === src));
  const isSyl = src === 'syllabus';
  document.getElementById('cwGenSyllabus').hidden = !isSyl;
  document.getElementById('cwGenTopicRow').hidden = isSyl;
  document.getElementById('cwGenTextbookRow').hidden = isSyl;
  document.getElementById('cwGenGoalRow').hidden = isSyl;
  if (isSyl) cwSylApply();
}

/* ============ 事件绑定 ============ */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('cwDemoBtn').addEventListener('click', cwLoadDemo);
  document.getElementById('cwExitDemoBtn').addEventListener('click', cwExitDemo);
  document.getElementById('cwThemeBtn').addEventListener('click', cwCycleTheme);
  document.getElementById('cwExportBtn').addEventListener('click', cwExport);
  document.getElementById('cwNewBtn').addEventListener('click', cwGenOpen);
  document.querySelectorAll('#cwViewSeg button').forEach(b =>
    b.addEventListener('click', () => {
      const v = b.dataset.view;
      if (v === 'full') { if (CW.deck) cwOpenFullscreen(); else alert('请先打开演示课件'); }
      else cwSetView(v);
    }));
  document.getElementById('cwFsExit').addEventListener('click', cwCloseFullscreen);
  document.getElementById('cwGridBack').addEventListener('click', () => cwSetView('single'));
  document.getElementById('cwFsPrev').addEventListener('click', cwPrev);
  document.getElementById('cwFsNext').addEventListener('click', cwNext);

  // 生成器
  document.getElementById('cwGenClose').addEventListener('click', cwGenClose);
  document.getElementById('cwGenCancelBtn').addEventListener('click', cwGenClose);
  document.getElementById('cwGenOpenCfgBtn').addEventListener('click', cwGenOpenCfg);
  document.getElementById('cwGenStartBtn').addEventListener('click', cwGenStart);
  document.getElementById('cwGenBackBtn').addEventListener('click', () => cwGenShowStep(1));
  document.getElementById('cwGenConfirmBtn').addEventListener('click', cwGenConfirm);
  document.getElementById('cwGenFinishBtn').addEventListener('click', cwGenFinish);
  document.getElementById('cwGenAddPageBtn').addEventListener('click', cwGenAddPage);
  document.getElementById('cwGenResetBtn').addEventListener('click', cwGenResetOutline);
  document.querySelectorAll('#cwGenSrcSeg button').forEach(b =>
    b.addEventListener('click', () => cwSylSetSrc(b.dataset.src)));
  cwSylInit();
  document.getElementById('cwAiCfgClose').addEventListener('click', cwGenCloseCfg);
  document.getElementById('cwAiCfgCancel').addEventListener('click', cwGenCloseCfg);
  document.getElementById('cwAiCfgSave').addEventListener('click', cwGenSaveCfg);
  document.getElementById('cwAiCfgModel').addEventListener('change', cwGenSyncModelToBaseUrl);
  document.getElementById('cwAiCfgTestBtn').addEventListener('click', cwGenTestCfg);
  document.getElementById('cwAiModePlatform').addEventListener('change', cwGenToggleAiMode);
  document.getElementById('cwAiModeCustom').addEventListener('change', cwGenToggleAiMode);

  document.addEventListener('keydown', (e) => {
    if (CW.fsOpen) {
      if (e.key === 'Escape') cwCloseFullscreen();
      else if (e.key === 'ArrowLeft') cwPrev();
      else if (e.key === 'ArrowRight') cwNext();
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return; // 编辑时不抢键盘
    if (!CW.deck) return;
    if (e.key === 'ArrowLeft') cwPrev();
    else if (e.key === 'ArrowRight') cwNext();
  });

  cwExitDemo();
});
