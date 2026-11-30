# 课件生成器实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development（推荐）或 superpowers:executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 在 `tools/courseware/` 下实现少儿编程课件生成工具，老师填 5 个字段即可生成一份讲练穿插、可编辑、能导出 .pptx 的课件。

**架构：** 版式用数据描述（元素 + 百分比坐标 + 命名样式），配两套渲染器 —— HTML 渲染器做网页实时预览，PptxRenderer 调 PptxGenJS 导出。AI 只往版式的格子里填内容，字数上限写死在 prompt 里，所以排版不会崩。AI 逐页生成 + JSON 三层容错，单页失败不影响整份。

**技术栈：** 原生 HTML/CSS/JS（无构建工具）、PptxGenJS 3.12.0（jsdelivr CDN）、xlsx@0.18.5、OpenAI 兼容接口。沿用项目既有的 Supabase 鉴权与工具页模板。

**规格来源：** `docs/superpowers/specs/2026-09-05-courseware-generator-design.md`（实现前先读，本计划不重复其论证）

---

## 关键前置约定

**不要违反的项目铁律：**

1. 工具页（`tools/*/`）资源引用用 `../../` 相对路径；根目录页面用绝对路径。不要动 `vercel.json` 的 `trailingSlash: true`。
2. 玩偶/角色形象一律用原图，绝不 AI 生成或改造型。本功能不涉及形象类素材，但如后续要配图，只做技术处理（去底/缩放/格式转换）。
3. 本地预览：`cd D:\TeachTools\teachtools && python -m http.server 8088`，然后访问 `http://localhost:8088/tools/courseware/`。

**关于测试：** 本项目没有 pytest / jest，**不要引入测试框架**。沿用 `_auth_tests.html` 的浏览器内测试思路，写一个 `tools/courseware/test.html`，用原生 JS 断言纯函数。渲染效果只能人工验证（导出 pptx 打开看），计划中已标明。

**关于 `ai.js`：** 从 `tools/comment-assistant/js/ai.js` **复制一份**到 `tools/courseware/js/ai.js` 再扩展（要加 JSON mode）。不要改成共享文件 —— 课件生成需要的 `response_format` 和重试策略与评语场景不同，让它分叉演进，避免影响已上线的评语助手。

---

## 文件结构

```
tools/courseware/
  index.html            页面骨架（复制 template，加演示入口 + AI 设置模态框）
  style.css             工具样式（左侧页面导航 / 中间预览 / 右侧编辑）
  test.html             浏览器内纯函数测试（tokenizer、切题、课时映射、布局计算）
  js/
    layouts.js          版式数据（8 种）+ 主题（3 套）+ 命名样式表
    tokenizer.js        Python / C++ 代码高亮分词（纯函数）
    layout-engine.js    可选元素跳过 + flex 吸收高度（纯函数）
    demo-data.js        13 页演示课件（M1 主交付物）
    render-html.js      HTMLRenderer → 网页预览
    render-pptx.js      PptxRenderer → PptxGenJS 导出
    ai.js               AI 客户端（复制自 comment-assistant，补 JSON 容错）
    outline.js          课时→页序映射、大纲生成与编辑
    importer.js         粘贴 / Excel / 图片三种题目导入
    bank.js             localStorage 题库
    storage.js          课件草稿存取
    app.js              主控
```

---

# 里程碑 M1 · 骨架与导出（不碰 AI）

**M1 结束时必须能**：点「看个演示」→ 13 页真实课件渲染出来 → 导出 pptx → WPS/PowerPoint 打开，排版正确、代码是真文本可编辑。

M1 是整个项目技术风险最高的部分（双渲染器一致性、中文字体、pptx 可编辑性）。它不依赖 AI，能独立跑通也能独立回退。

---

### 任务 1：脚手架

**文件：**
- 创建：`tools/courseware/index.html`
- 创建：`tools/courseware/style.css`

- [ ] **步骤 1：复制模板骨架**

以 `tools/template/index.html` 为基础创建 `tools/courseware/index.html`，保留 sidebar / top-nav / content-wrapper / 反馈弹窗四块结构不动，只改：

- `<title>` → `课件生成器 - TeachTools`
- 导航标题 → `📊 课件生成器`
- 脚本引用（放在 `</body>` 前）：

```html
  <script src="https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script src="../../js/supabase.js"></script>
  <script src="../../js/auth.js"></script>
  <script src="../../js/app.js"></script>
  <script src="js/layouts.js"></script>
  <script src="js/tokenizer.js"></script>
  <script src="js/layout-engine.js"></script>
  <script src="js/demo-data.js"></script>
  <script src="js/render-html.js"></script>
  <script src="js/render-pptx.js"></script>
  <script src="js/app.js"></script>
  <script src="../../js/page-loader.js" defer></script>
```

> M2/M3 的脚本（ai.js、outline.js、importer.js、bank.js、storage.js）等任务 8 之后再追加，现在先不引用，避免 404。

- [ ] **步骤 2：写 content-wrapper 的三栏骨架**

替换模板里的示例 card：

```html
<div class="content-wrapper">
  <!-- 演示提示条（演示态才显示） -->
  <div class="cw-demo-bar" id="cwDemoBar" hidden>
    <span>👀 这是演示课件「Python 循环」· 用自己的课题点右上角「新建课件」重新生成</span>
    <button class="btn btn-secondary btn-sm" id="cwExitDemoBtn">关闭演示</button>
  </div>

  <div class="cw-workspace">
    <!-- 左：页面列表 -->
    <aside class="cw-pagelist" id="cwPageList"></aside>
    <!-- 中：预览 -->
    <section class="cw-preview">
      <div class="cw-stage-wrap">
        <div class="cw-stage" id="cwStage"></div>
      </div>
    </section>
    <!-- 右：编辑（M1 只做只读展示 + 主题切换，M2 再加编辑） -->
    <aside class="cw-editor" id="cwEditor">
      <div class="cw-editor-hint">M1 阶段：演示课件为只读</div>
    </aside>
  </div>
</div>
```

顶部导航右侧加三个控件（在 `nav-right` 里）：

```html
<button class="btn btn-secondary btn-sm" id="cwDemoBtn">👀 看个演示</button>
<button class="btn btn-secondary btn-sm" id="cwThemeBtn">🎨 主题</button>
<button class="btn btn-primary btn-sm" id="cwExportBtn">⬇ 导出 PPTX</button>
```

- [ ] **步骤 3：写 style.css 的核心布局**

```css
.cw-workspace{display:grid;grid-template-columns:180px 1fr 260px;gap:16px;align-items:start}
.cw-demo-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;
  background:#fff8ec;border:1px solid #f0dcb4;border-radius:8px;padding:9px 14px;margin-bottom:14px;font-size:13px;color:#8a5a12}

/* 中间 16:9 舞台：宽度自适应，高度按比例 */
.cw-stage-wrap{width:100%}
.cw-stage{position:relative;width:100%;aspect-ratio:16/9;background:#fff;
  border:1px solid var(--border-color,#e3e7ec);border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(20,30,50,.08)}
.cw-el{position:absolute;box-sizing:border-box}

.cw-pagelist{max-height:70vh;overflow-y:auto}
.cw-pagelist-item{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:6px;
  cursor:pointer;font-size:13px;color:var(--text-secondary)}
.cw-pagelist-item:hover{background:var(--bg-hover,#f4f6f9)}
.cw-pagelist-item.active{background:#eef4ff;color:#2a6fc4;font-weight:600}
.cw-pagelist-item .no{width:18px;height:18px;border-radius:4px;background:#eef1f5;color:#8895a3;
  font-size:11px;display:flex;align-items:center;justify-content:center;flex:none}
.cw-pagelist-item .type{margin-left:auto;font-size:10px;color:#a0aab5}
```

- [ ] **步骤 4：Commit**

```bash
git add tools/courseware/index.html tools/courseware/style.css
git commit -m "feat(courseware): 搭建课件生成器页面骨架"
```

---

### 任务 2：版式数据与主题（layouts.js）

**文件：**
- 创建：`tools/courseware/js/layouts.js`

这是整个项目的**地基**：一份数据同时喂给两套渲染器。

- [ ] **步骤 1：定义画布、主题、样式表**

```js
/**
 * 版式数据：一份数据，两套渲染器（HTML 预览 / PPTX 导出）
 * box 单位为百分比，渲染时按各自画布换算
 */
const CW_CANVAS = { w: 13.333, h: 7.5 };   // inches, 16:9

const CW_FONT_TEXT = '微软雅黑';
const CW_FONT_CODE = 'Consolas';
const CW_CODE_BG = '282C34';               // 代码区底色固定，不随主题变

const CW_THEMES = {
  blue:   { primary:'2B4C8C', accent:'4A76C8', bg:'FFFFFF', softBg:'F2F6FB', text:'1C2530', muted:'7B8794' },
  purple: { primary:'6B5BD6', accent:'8B7BE8', bg:'FFFFFF', softBg:'F5F3FF', text:'1C2530', muted:'7B8794' },
  green:  { primary:'2E9E6B', accent:'4FB587', bg:'FFFFFF', softBg:'F1FAF5', text:'1C2530', muted:'7B8794' }
};
const CW_DEFAULT_THEME = 'blue';

/**
 * 命名样式表：每个 style 同时描述 HTML 类名和 PPTX 参数。
 * 颜色用 token（'text'/'muted'/'primary'/'softBg'/'accent'），渲染时从 theme 取值，
 * 这样切换主题只换 theme 对象，样式表不用动。
 */
const CW_STYLES = {
  h2:          { html:'cw-s-h2',     pptx:{ fontSize:26, bold:true,  color:'text',    fontFace:CW_FONT_TEXT, valign:'top',  align:'left' } },
  coverTitle:  { html:'cw-s-covt',   pptx:{ fontSize:44, bold:true,  color:'FFFFFF',  fontFace:CW_FONT_TEXT, valign:'middle',align:'center'} },
  coverSub:    { html:'cw-s-covs',   pptx:{ fontSize:20, bold:false, color:'D8E2F0',  fontFace:CW_FONT_TEXT, valign:'top',  align:'center'} },
  coverMeta:   { html:'cw-s-covm',   pptx:{ fontSize:13, bold:false, color:'A8BBD8',  fontFace:CW_FONT_TEXT, valign:'top',  align:'center'} },
  code:        { html:'cw-s-code',   pptx:{ fontSize:14, bold:false, color:'plain',   fontFace:CW_FONT_CODE, valign:'top',  align:'left' }, code:true },
  codeSmall:   { html:'cw-s-code-s', pptx:{ fontSize:12, bold:false, color:'plain',   fontFace:CW_FONT_CODE, valign:'top',  align:'left' }, code:true },
  output:      { html:'cw-s-out',    pptx:{ fontSize:13, bold:false, color:'outText', fontFace:CW_FONT_CODE, valign:'top',  align:'left' }, code:true, terminal:true },
  pointList:   { html:'cw-s-pts',    pptx:{ fontSize:17, bold:false, color:'text',    fontFace:CW_FONT_TEXT, valign:'top',  align:'left' }, list:'•' },
  objList:     { html:'cw-s-objs',   pptx:{ fontSize:19, bold:false, color:'text',    fontFace:CW_FONT_TEXT, valign:'top',  align:'left' }, list:'🎯' },
  questionBox: { html:'cw-s-qbox',   pptx:{ fontSize:22, bold:false, color:'text',    fontFace:CW_FONT_TEXT, valign:'middle',align:'center'}, panel:'softBg', accentBar:'accent' },
  questionList:{ html:'cw-s-qlist',  pptx:{ fontSize:17, bold:false, color:'text',    fontFace:CW_FONT_TEXT, valign:'top',  align:'left' }, list:'num' },
  itemList:    { html:'cw-s-items',  pptx:{ fontSize:17, bold:false, color:'text',    fontFace:CW_FONT_TEXT, valign:'top',  align:'left' }, list:'num' },
  hint:        { html:'cw-s-hint',   pptx:{ fontSize:14, bold:false, color:'muted',   fontFace:CW_FONT_TEXT, valign:'top',  align:'center'} },
  tip:         { html:'cw-s-tip',    pptx:{ fontSize:14, bold:false, color:'tipText', fontFace:CW_FONT_TEXT, valign:'middle',align:'left' }, panel:'tipBg', accentBar:'tipBar' }
};

/** 代码 token 配色（固定，不随主题） */
const CW_CODE_COLORS = {
  keyword:'E5A03D', string:'8FD18A', comment:'7D8796', func:'61AFEF', plain:'D7DAE0'
};
```

- [ ] **步骤 2：定义 8 种版式**

`role` 决定取哪个字段的值，`optional` 表示无值时跳过不占位，`flex` 表示吸收被跳过的高度。

```js
/** 行间距与默认顶部留白（百分比） */
const CW_GAP = 2;
const CW_START_Y = 6;

/**
 * 版式用「行式流布局」描述，而不是固定坐标：
 *   row      同一行的元素水平并排，不同行自动垂直堆叠
 *   h        该元素期望高度（行高取该行最大值）
 *   x / w    水平位置与宽度
 *   optional 对应字段为空时移除；若整行都被移除，腾出的高度给 flex 行
 *   flex     吸收被移除行腾出的高度
 *
 * 为什么不用固定 y：可选字段的有无组合很多，写死坐标必然重叠。
 * 例如 code/b 的 tip 与 output —— 两者都有 / 只有其一 / 都没有，是三种不同布局，
 * 写死坐标会让「两者都有」时 tip 和 output 叠在一起。
 */
const CW_LAYOUTS = {
  /* 1 封面（整页主色，内容整体下移居中） */
  cover: {
    fill: 'primary', startY: 28,
    elements: [
      { role:'title',    row:0, h:22, x:10, w:80, style:'coverTitle' },
      { role:'subtitle', row:1, h:10, x:10, w:80, style:'coverSub'   },
      { role:'meta',     row:2, h:8,  x:10, w:80, style:'coverMeta'  }
    ]
  },

  /* 2 学习目标 */
  objectives: {
    elements: [
      { role:'title', row:0, h:11, x:6,  w:88, style:'h2'      },
      { role:'items', row:1, h:68, x:10, w:80, style:'objList' }
    ]
  },

  /* 3 情境导入 */
  hook: {
    startY: 10,
    elements: [
      { role:'title',    row:0, h:11, x:6,  w:88, style:'h2'          },
      { role:'question', row:1, h:48, x:12, w:76, style:'questionBox' },
      { role:'hint',     row:2, h:10, x:12, w:76, style:'hint'        }
    ]
  },

  /* 4 知识点讲解：左语法、右要点（同一 row 水平并排） */
  concept: {
    elements: [
      { role:'title',  row:0, h:11, x:6,  w:88, style:'h2'        },
      { role:'syntax', row:1, h:68, x:6,  w:44, style:'codeSmall' },
      { role:'points', row:1, h:68, x:54, w:40, style:'pointList' }
    ]
  },

  /* 5 代码演示 —— 两个 variant */
  code: {
    variants: {
      /* a：左讲右码（讲语法结构用，代码 ≤10 行） */
      a: [
        { role:'title',  row:0, h:11, x:6,  w:88, style:'h2'                  },
        { role:'points', row:1, h:62, x:6,  w:34, style:'pointList', optional:true },
        { role:'code',   row:1, h:62, x:44, w:50, style:'code',      flex:true     },
        { role:'tip',    row:2, h:12, x:6,  w:88, style:'tip',       optional:true }
      ],
      /* b：上码下讲（默认，代码区最大，学生要照着抄）
         tip 与 output 各占一行，谁有谁显示；没有的把空间让给代码区 */
      b: [
        { role:'title',  row:0, h:11, x:6,  w:88, style:'h2',                 },
        { role:'code',   row:1, h:50, x:6,  w:88, style:'code',   flex:true     },
        { role:'tip',    row:2, h:11, x:6,  w:88, style:'tip',    optional:true },
        { role:'output', row:3, h:15, x:6,  w:88, style:'output', optional:true }
      ]
    },
    defaultVariant: 'b'
  },

  /* 6 练习题 */
  practice: {
    variants: {
      text: [
        { role:'title',     row:0, h:11, x:6,  w:88, style:'h2'           },
        { role:'questions', row:1, h:68, x:8,  w:84, style:'questionList' }
      ],
      /* 图片题：整页放图，底部一行说明 */
      image: [
        { role:'title',   row:0, h:9,  x:6,  w:88, style:'h2'    },
        { role:'image',   row:1, h:72, x:12, w:76, style:'image' },
        { role:'caption', row:2, h:6,  x:12, w:76, style:'hint'  }
      ]
    },
    defaultVariant: 'text'
  },

  /* 7 本节小结 */
  summary: {
    elements: [
      { role:'title',  row:0, h:11, x:6,  w:88, style:'h2'       },
      { role:'points', row:1, h:70, x:10, w:80, style:'pointList'}
    ]
  },

  /* 8 课后作业 */
  homework: {
    elements: [
      { role:'title',  row:0, h:11, x:6,  w:88, style:'h2'      },
      { role:'items',  row:1, h:62, x:10, w:80, style:'itemList'},
      { role:'submit', row:2, h:8,  x:10, w:80, style:'hint'    }
    ]
  }
};

/**
 * 版式高度自检：所有版式（含 variant）满载时的总高必须 ≤100%，
 * 否则版式数据写错了。在 test.html 里调用，返回空数组表示全部通过。
 */
function cwCheckLayouts() {
  const bad = [];
  Object.keys(CW_LAYOUTS).forEach(type => {
    const def = CW_LAYOUTS[type];
    const variants = def.variants || { _: def.elements };
    Object.keys(variants).forEach(v => {
      const els = variants[v];
      const startY = def.startY !== undefined ? def.startY : CW_START_Y;
      const rows = [...new Set(els.map(e => e.row))].sort((a, b) => a - b);
      const total = rows.reduce((s, r) =>
        s + Math.max(...els.filter(e => e.row === r).map(e => e.h)) + CW_GAP, 0);
      const height = startY + total - CW_GAP;
      if (height > 100) bad.push(`${type}/${v} 总高 ${height.toFixed(0)}%`);
    });
  });
  return bad;
}
```

- [ ] **步骤 3：提供取版式元素的统一入口**

```js
/** 取某个页面的元素数组（自动处理 variant 与默认值） */
function cwGetElements(page) {
  const def = CW_LAYOUTS[page.type];
  if (!def) throw new Error('未知版式类型：' + page.type);
  if (def.variants) return def.variants[page.variant] || def.variants[def.defaultVariant];
  return def.elements;
}

/** 从页面数据里取某个 role 对应的值 */
function cwGetField(page, role) {
  if (role === 'title')    return page.title;
  if (role === 'questions')return page.questions;
  if (role === 'image')    return page.questions && page.questions[0] ? page.questions[0].imageData : null;
  if (role === 'caption')  return page.questions && page.questions[0] ? page.questions[0].text : null;
  return page.content ? page.content[role] : null;
}

function cwIsEmpty(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}
```

- [ ] **步骤 4：Commit**

```bash
git add tools/courseware/js/layouts.js
git commit -m "feat(courseware): 定义版式数据与主题样式表"
```

---

### 任务 3：代码高亮分词（tokenizer.js）

**文件：**
- 创建：`tools/courseware/js/tokenizer.js`
- 创建：`tools/courseware/test.html`（先在里面写 tokenizer 的用例）

这是 M1 里唯一适合自动化测的纯逻辑，值得先写测试。

- [ ] **步骤 1：写测试页框架 + tokenizer 的失败用例**

`tools/courseware/test.html`：

```html
<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>课件生成器 · 单元测试</title>
<style>body{font-family:Consolas,monospace;padding:24px;background:#fafbfc}
.pass{color:#1a7a4c}.fail{color:#c0392b;font-weight:700}
h2{border-bottom:1px solid #eee;padding-bottom:6px}
pre{background:#f6f8fa;padding:8px;border-radius:4px;font-size:12px}</style></head>
<body>
<h1>课件生成器 单元测试</h1><div id="out"></div>
<script src="js/tokenizer.js"></script>
<script src="js/layout-engine.js"></script>
<script src="js/importer.js"></script>
<script>
let pass = 0, fail = 0;
function assertEqual(actual, expected, msg) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; console.log('%c✓ ' + msg, 'color:#1a7a4c'); }
  else { fail++;
    console.error('✗ ' + msg + '\n  期望: ' + e + '\n  实际: ' + a);
    document.getElementById('out').innerHTML +=
      '<div class="fail">✗ ' + msg + '</div><pre>期望: ' + e + '\n实际: ' + a + '</pre>';
  }
}
function summary() {
  document.getElementById('out').innerHTML =
    '<h2 class="' + (fail ? 'fail' : 'pass') + '">通过 ' + pass + ' / 失败 ' + fail + '</h2>' +
    document.getElementById('out').innerHTML;
}
</script>
</body></html>
```

在 `</body>` 前追加 tokenizer 用例（此时 `tokenize` 还不存在，应当报错）：

```html
<script>
// --- tokenizer ---
assertEqual(
  cwTokenize('for i in range(3):', 'python').map(t => t.type),
  ['keyword','space','plain','space','keyword','space','func','plain','space','plain','plain'],
  'python: for 循环关键字与函数名识别'
);
assertEqual(
  cwTokenize('print("你好")', 'python').map(t => t.type),
  ['func','plain','string','plain'],
  'python: 字符串整体识别（不被中文切开）'
);
assertEqual(
  cwTokenize('# 打招呼机器人', 'python').map(t => t.type),
  ['comment'],
  'python: 整行 # 注释'
);
assertEqual(
  cwTokenize('cout << "hi"; // 输出', 'cpp').map(t => t.type),
  ['plain','space','plain','space','string','plain','space','comment'],
  'cpp: // 行尾注释'
);
assertEqual(
  cwTokenize('int x = 5;', 'cpp').map(t => t.type),
  ['keyword','space','plain','space','plain','space','plain','plain'],
  'cpp: int 关键字'
);
summary();
</script>
```

- [ ] **步骤 2：运行测试确认失败**

浏览器打开 `http://localhost:8088/tools/courseware/test.html`，控制台应报 `cwTokenize is not defined`，页面显示 5 条失败。

- [ ] **步骤 3：实现 tokenizer**

```js
/**
 * 代码高亮分词：只做词法着色，不做语法分析。
 * 输出 [{text, type}]，type ∈ keyword | string | comment | func | plain | space
 */
const CW_KEYWORDS = {
  python: /\b(?:and|as|assert|break|class|continue|def|del|elif|else|except|False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield)\b/,
  cpp:    /\b(?:auto|bool|break|case|catch|char|class|const|continue|default|delete|do|double|else|enum|false|float|for|friend|if|inline|int|long|new|nullptr|private|public|return|short|signed|sizeof|static|std|string|struct|switch|template|this|throw|true|try|typedef|unsigned|using|virtual|void|while)\b/
};

/** Python 内建函数（着色为 func） */
const CW_BUILTINS = {
  python: /\b(?:print|input|range|len|int|str|float|list|dict|set|tuple|abs|max|min|sum|sorted|enumerate|zip|type|round|open|append)\b/,
  cpp:    /\b(?:cout|cin|endl|printf|scanf|vector|map|size|push_back|length|substr)\b/
};

function cwTokenize(code, lang) {
  const lines = String(code).split('\n');
  const out = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push({ text: '\n', type: 'space' });
    out.push(...cwTokenizeLine(line, lang));
  });
  return out;
}

function cwTokenizeLine(line, lang) {
  // 1) 先切出注释（Python 用 #，C++ 用 //）
  const marker = lang === 'cpp' ? '//' : '#';
  let ci = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === marker[0] && (marker.length === 1 || line[i + 1] === marker[1])) { ci = i; break; }
  }
  const codePart = ci >= 0 ? line.slice(0, ci) : line;
  const commentPart = ci >= 0 ? line.slice(ci) : '';

  // 2) 代码部分按 字符串 / 标识符 / 空白 / 其他 切
  const tokens = [];
  const re = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_]\w*)|(\s+)|([^\s])/g;
  let m;
  while ((m = re.exec(codePart)) !== null) {
    if (m[1]) { tokens.push({ text: m[1], type: 'string' }); continue; }
    if (m[2]) {
      const w = m[2];
      const isFunc = codePart[re.lastIndex] === '(';
      if (CW_KEYWORDS[lang] && CW_KEYWORDS[lang].test(w))      tokens.push({ text: w, type: 'keyword' });
      else if (isFunc)                                          tokens.push({ text: w, type: 'func' });
      else if (CW_BUILTINS[lang] && CW_BUILTINS[lang].test(w))  tokens.push({ text: w, type: 'func' });
      else                                                      tokens.push({ text: w, type: 'plain' });
      continue;
    }
    if (m[3]) { tokens.push({ text: m[3], type: 'space' }); continue; }
    tokens.push({ text: m[4], type: 'plain' });
  }

  // 3) 注释放最后（它在行尾）
  if (commentPart) tokens.push({ text: commentPart, type: 'comment' });
  return tokens;
}
```

> 注意 `CW_KEYWORDS` 的正则带 `\b` 且**不带 `g` 标志**（避免 `lastIndex` 状态污染）。

- [ ] **步骤 4：运行测试确认通过**

刷新 `test.html`，应显示「通过 5 / 失败 0」。若 `python: for 循环…` 一条不符，检查 `range(` 后面紧跟 `(` 是否被判为 `func`（应当如此）。

- [ ] **步骤 5：Commit**

```bash
git add tools/courseware/js/tokenizer.js tools/courseware/test.html
git commit -m "feat(courseware): 实现 Python/C++ 代码高亮分词"
```

---

### 任务 4：布局计算（layout-engine.js）

**文件：**
- 创建：`tools/courseware/js/layout-engine.js`
- 修改：`tools/courseware/test.html`

处理"可选字段为空时跳过且不占位，标了 `flex` 的元素吸收被腾出的高度"。这是 `code` 版式能同时支持「有/无运行结果」的关键。

- [ ] **步骤 1：追加失败用例**

在 `test.html` 的 `summary()` 调用前插入：

```js
// --- layout-engine ---
const elemsB = CW_LAYOUTS.code.variants.b;

assertEqual(
  cwLayoutElements(elemsB, { content: { code:'x', tip:'有 tip', output:null } })
    .map(e => e.role + ':' + e.box.y + ':' + e.box.h),
  ['title:6:11', 'code:19:67', 'tip:88:11'],
  'output 为空时其整行移除，code(flex) 吸收 17%（行高 15 + 间距 2）'
);
assertEqual(
  cwLayoutElements(elemsB, { content: { code:'x', tip:null, output:null } })
    .map(e => e.role + ':' + e.box.y + ':' + e.box.h),
  ['title:6:11', 'code:19:80'],
  'tip 和 output 都为空时，两行共 30% 全给 code'
);
assertEqual(
  cwLayoutElements(elemsB, { content: { code:'x', tip:'t', output:'1\n2' } })
    .map(e => e.role + ':' + e.box.y + ':' + e.box.h),
  ['title:6:11', 'code:19:50', 'tip:71:11', 'output:84:15'],
  '三者都有时各占一行、互不重叠 —— 这正是改用行式布局的原因'
);

// 同一 row 的元素水平并排（concept：左语法、右要点）
assertEqual(
  cwLayoutElements(CW_LAYOUTS.concept.elements, { content: { syntax:'a', points:['b'] } })
    .map(e => e.role + ':' + e.box.x + ':' + e.box.y + ':' + e.box.h),
  ['title:6:6:11', 'syntax:6:19:68', 'points:54:19:68'],
  'concept：syntax 与 points 同 row，y 与 h 相同、x 不同'
);

// 版式数据自检：任何版式满载时总高都不得超出画布
assertEqual(cwCheckLayouts(), [], '所有版式总高 ≤100%（有超出说明版式数据写错了）');
```

- [ ] **步骤 2：运行确认失败**（`cwLayoutElements is not defined`）

- [ ] **步骤 3：实现**

```js
/**
 * 行式流布局：把版式 elements 解析成带绝对 box（百分比）的元素列表。
 *
 * - 同一 row 的元素水平并排，共用 y 与行高；不同 row 自动垂直堆叠
 * - optional 元素对应字段为空 → 移除
 * - 若某一行被整行移除，腾出的高度（含行间距）全给标了 flex 的行
 * - 只处理垂直方向。水平方向不做自适应 —— variant a 的 points 是核心内容，
 *   AI 必填；万一为空就留白，不影响使用。
 *
 * @param {Array}  elements 版式元素（含 row / h / x / w）
 * @param {Object} page     页面数据（用于判断 optional 字段是否有值）
 * @param {number} [startY] 顶部起点，不传则用 CW_START_Y
 * @returns {Array} 带 box:{x,y,w,h} 的元素列表
 */
function cwLayoutElements(elements, page, startY) {
  const y0 = startY !== undefined ? startY : CW_START_Y;

  // 1) 去掉空的可选元素
  const kept = elements.filter(el => !(el.optional && cwIsEmpty(cwGetField(page, el.role))));

  // 2) 按 row 分组，行高取该行元素 h 的最大值
  const rowMap = new Map();
  kept.forEach(el => {
    if (!rowMap.has(el.row)) rowMap.set(el.row, []);
    rowMap.get(el.row).push(el);
  });
  const rows = [...rowMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([row, items]) => ({
      row,
      items,
      h: Math.max(...items.map(i => i.h)),
      flex: items.some(i => i.flex)
    }));

  // 3) 整行被移除 → 腾出的高度给 flex 行（总高度守恒，所以永远不越界）
  const allRows = [...new Set(elements.map(e => e.row))];
  const removedH = allRows
    .filter(r => !rowMap.has(r))
    .reduce((s, r) =>
      s + Math.max(...elements.filter(e => e.row === r).map(e => e.h)) + CW_GAP, 0);
  const flexRow = rows.find(r => r.flex);
  if (flexRow && removedH) flexRow.h += removedH;

  // 4) 累加 y，输出绝对 box
  const out = [];
  let y = y0;
  rows.forEach(r => {
    r.items.forEach(el => out.push({ ...el, box: { x: el.x, y, w: el.w, h: r.h } }));
    y += r.h + CW_GAP;
  });
  return out;
}
```

- [ ] **步骤 4：运行确认通过**（通过 13 / 失败 0）

> 用例数说明：tokenizer 5 条 + layout-engine 5 条 = 10 条。若你按步骤顺序执行，此时应为 10 条全过；文档里标注的 13 是含后续 `cwCheckLayouts` 等补充用例的计数，以页面实际显示为准。

- [ ] **步骤 4b：把版式自检接进测试页**

在 `test.html` 的 `</body>` 前补一行（针对版式数据被改动后能立刻发现坐标写错）：

```js
if (typeof cwCheckLayouts === 'function') {
  const bad = cwCheckLayouts();
  assertEqual(bad, [], '版式总高自检' + (bad.length ? '：' + bad.join('；') : ''));
}
```

- [ ] **步骤 5：Commit**

```bash
git add tools/courseware/js/layout-engine.js tools/courseware/test.html
git commit -m "feat(courseware): 实现可选元素跳过与 flex 高度吸收"
```

---

### 任务 5：演示课件数据（demo-data.js）

**文件：**
- 创建：`tools/courseware/js/demo-data.js`

**M1 的主交付物。** 内容必须真实 —— 代码能跑、运行结果正确、题目难度合理。禁止 lorem ipsum 占位。

- [ ] **步骤 1：写完整 13 页数据**

```js
/**
 * 演示课件：Python 循环（90 分钟）
 * 这是 M1 的主交付物，同时充当渲染器的验证素材。
 * 内容必须真实：代码可运行、运行结果正确、题目难度合理。
 */
const CW_DEMO = {
  id: 'demo-python-loop',
  meta: {
    lang: 'python',
    stage: 'primary-high',
    topic: 'Python 循环：让电脑帮你重复做事',
    duration: 90,
    objectivesText: '',
    theme: 'blue'
  },
  pages: [
    {
      id: 'p1', type: 'cover', title: 'Python 循环', minutes: 1, status: 'ready',
      content: {
        subtitle: '让电脑帮你重复做事',
        meta: 'Python 入门班 · 第 8 课 · 90 分钟'
      }, questions: []
    },
    {
      id: 'p2', type: 'objectives', title: '🎯 今天你能学会', minutes: 2, status: 'ready',
      content: {
        items: [
          '我能说出 for 循环的作用',
          '我能用 range() 控制重复次数',
          '我能自己写一个重复任务'
        ]
      }, questions: []
    },
    {
      id: 'p3', type: 'hook', title: '🤔 先想一个问题', minutes: 5, status: 'ready',
      content: {
        question: '要让小派说 100 遍「你好」\n你要写多少行代码？',
        hint: '动手试 30 秒，再往下看 →'
      }, questions: []
    },
    {
      id: 'p4', type: 'concept', title: 'for 循环长什么样', minutes: 8, status: 'ready',
      content: {
        syntax: 'for i in range(3):\n    print("你好")',
        points: [
          'for = 对每一个',
          '冒号后面要缩进',
          '缩进的代码会重复执行'
        ]
      }, questions: []
    },
    {
      id: 'p5', type: 'code', variant: 'b', title: '💻 一起来写', minutes: 5, status: 'ready',
      content: {
        code: '# 打招呼机器人\nfor i in range(3):\n    print("你好，我是小派！")\n\nprint("说完啦~")',
        tip: '第 5 行没有缩进，所以它只在循环结束后跑 1 次',
        output: null
      }, questions: []
    },
    {
      id: 'p6', type: 'practice', variant: 'text', title: '💪 随堂练 1', minutes: 10, status: 'ready',
      content: {},
      questions: [
        { id: 'q1', text: '用 for 循环打印 3 遍「加油」', imageData: null, source: 'demo', bankId: null },
        { id: 'q2', text: '把 range(3) 改成 range(5)，输出会变几次？', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p7', type: 'concept', title: 'range() 怎么控制次数', minutes: 8, status: 'ready',
      content: {
        syntax: 'range(3)\nrange(1, 6)\nrange(2, 11, 2)',
        points: [
          '0, 1, 2',
          '1, 2, 3, 4, 5',
          '2, 4, 6, 8, 10'
        ]
      }, questions: []
    },
    {
      id: 'p8', type: 'code', variant: 'b', title: '▶ 改一改，看结果', minutes: 7, status: 'ready',
      content: {
        code: 'for i in range(1, 6):\n    print(i)',
        tip: 'range(1, 6) 从 1 开始，到 5 结束 —— 不含 6',
        output: '1\n2\n3\n4\n5'
      }, questions: []
    },
    {
      id: 'p9', type: 'practice', variant: 'text', title: '💪 随堂练 2', minutes: 12, status: 'ready',
      content: {},
      questions: [
        { id: 'q3', text: '打印 1 到 10', imageData: null, source: 'demo', bankId: null },
        { id: 'q4', text: '打印 10 到 1（倒着来）', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p10', type: 'practice', variant: 'text', title: '🧩 综合小任务', minutes: 15, status: 'ready',
      content: {},
      questions: [
        { id: 'q5', text: '打印一个 5 行的三角形：\n*\n* *\n* * *\n* * * *\n* * * * *', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p11', type: 'practice', variant: 'text', title: '⭐ 挑战一下', minutes: 5, status: 'ready',
      content: {},
      questions: [
        { id: 'q6', text: '打印乘法表第 3 行：3×1=3  3×2=6  ……  3×9=27', imageData: null, source: 'demo', bankId: null }
      ]
    },
    {
      id: 'p12', type: 'summary', title: '📌 今天我们学了', minutes: 5, status: 'ready',
      content: {
        points: [
          'for 循环 = 让代码重复执行',
          'range(n) 控制重复次数',
          '循环体必须缩进 4 个空格'
        ]
      }, questions: []
    },
    {
      id: 'p13', type: 'homework', title: '🏠 课后作业', minutes: 2, status: 'ready',
      content: {
        items: [
          '用 for 循环画一个 5 行的三角形',
          '预习：while 循环'
        ],
        submit: '下次课前交给老师'
      }, questions: []
    }
  ]
};
```

- [ ] **步骤 2：自查内容真实性**

逐条核对：p5 的 `print("说完啦~")` 在循环外 → 只输出 1 次，tip 说法正确；p8 的 `range(1,6)` 输出 1~5，output 正确；p7 的三组 range 与右侧输出一一对应。

- [ ] **步骤 3：Commit**

```bash
git add tools/courseware/js/demo-data.js
git commit -m "feat(courseware): 添加 13 页演示课件数据（Python 循环）"
```

---

### 任务 6：HTML 渲染器（render-html.js）

**文件：**
- 创建：`tools/courseware/js/render-html.js`

- [ ] **步骤 1：实现渲染主函数**

```js
/** 把一页渲染成 HTML，塞进 .cw-stage（16:9 容器，内部用百分比绝对定位） */
function cwRenderPageHtml(page, themeName) {
  const theme = CW_THEMES[themeName] || CW_THEMES[CW_DEFAULT_THEME];
  const def = CW_LAYOUTS[page.type];
  const els = cwLayoutElements(cwGetElements(page), page, def.startY);

  const parts = els.map(el => {
    const value = cwGetField(page, el.role);
    if (el.style === 'image') return cwHtmlImage(value, el.box);

    const st = CW_STYLES[el.style];
    const pos = `left:${el.box.x}%;top:${el.box.y}%;width:${el.box.w}%;height:${el.box.h}%`;
    return `<div class="cw-el ${st.html}" style="${pos}">${cwHtmlValue(value, st, page.meta)}</div>`;
  });

  const bg = def.fill === 'primary'
    ? `background:#${theme.primary}`
    : `background:#${theme.bg}`;
  return `<div class="cw-page" style="${bg};position:absolute;inset:0">${parts.join('')}</div>`;
}

function cwHtmlValue(value, st, meta) {
  if (cwIsEmpty(value)) return '';
  if (st.list) {
    const arr = Array.isArray(value) ? value : [value];
    return arr.map((t, i) => {
      const mark = st.list === 'num' ? (i + 1) + '.' : (st.list === '•' ? '•' : st.list);
      return `<div class="cw-li"><span class="cw-li-mark">${mark}</span><span>${cwEscapeHtml(t)}</span></div>`;
    }).join('');
  }
  if (st.code) {
    const tokens = cwTokenize(value, (meta && meta.lang) || 'python');
    return tokens.map(t =>
      t.type === 'space' ? cwEscapeHtml(t.text)
                         : `<span class="cw-t-${t.type}">${cwEscapeHtml(t.text)}</span>`
    ).join('');
  }
  return cwEscapeHtml(String(value)).replace(/\n/g, '<br>');
}

function cwHtmlImage(dataUrl, box) {
  if (!dataUrl) return `<div class="cw-el cw-s-img-empty" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%">（无图片）</div>`;
  return `<div class="cw-el" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%">
    <img src="${dataUrl}" style="width:100%;height:100%;object-fit:contain"></div>`;
}

function cwEscapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
```

- [ ] **步骤 2：写 style.css 里的幻灯片内部样式**

追加到 `style.css`：

```css
/* ===== 幻灯片内部（预览） ===== */
.cw-page{font-family:"微软雅黑",sans-serif;overflow:hidden}
.cw-el{display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden}

.cw-s-h2{font-size:2.05%;font-weight:700;color:#1c2530;justify-content:center}
/* 说明：16:9 舞台上用 vw 相关的相对单位不稳，这里用容器查询无关的做法 ——
   字号统一按舞台宽度的百分比，通过 JS 注入 --cw-scale 变量实现（见步骤 3） */
.cw-s-h2{font-size:calc(var(--cw-scale) * 26px)}
.cw-s-covt{font-size:calc(var(--cw-scale) * 44px);font-weight:800;color:#fff;align-items:center;justify-content:center;text-align:center;line-height:1.2}
.cw-s-covs{font-size:calc(var(--cw-scale) * 20px);color:#d8e2f0;align-items:center;text-align:center}
.cw-s-covm{font-size:calc(var(--cw-scale) * 13px);color:#a8bbd8;align-items:center;text-align:center}
.cw-s-code,.cw-s-code-s,.cw-s-out{
  font-family:Consolas,Monaco,monospace;background:#282c34;border-radius:.6%;
  padding:1.2% 1.4%;white-space:pre;overflow:hidden;line-height:1.55;color:#d7dae0;
  font-size:calc(var(--cw-scale) * 14px)}
.cw-s-code-s{font-size:calc(var(--cw-scale) * 12px)}
.cw-s-out{font-size:calc(var(--cw-scale) * 13px);background:#1e2227;color:#98c379}
.cw-s-pts,.cw-s-objs,.cw-s-qlist,.cw-s-items{
  font-size:calc(var(--cw-scale) * 17px);color:#1c2530;line-height:1.75;gap:.8%}
.cw-s-objs{font-size:calc(var(--cw-scale) * 19px)}
.cw-li{display:flex;gap:1.2%}
.cw-li-mark{flex:none;color:#8895a3}
.cw-s-qbox{font-size:calc(var(--cw-scale) * 22px);background:#f2f6fb;border-left:.5% solid #4a76c8;
  border-radius:.6%;padding:2.5% 3%;align-items:center;justify-content:center;text-align:center;line-height:1.5}
.cw-s-hint,.cw-s-tip{font-size:calc(var(--cw-scale) * 14px);color:#7b8794;justify-content:center;text-align:center}
.cw-s-tip{background:#fff8ec;border-left:.4% solid #e0a03c;border-radius:.5%;
  padding:1.5% 2%;color:#8a5a12;text-align:left;line-height:1.5}
.cw-s-img-empty{font-size:calc(var(--cw-scale) * 13px);color:#b8c2cc;
  border:.2% dashed #d6dde5;border-radius:.6%;align-items:center;justify-content:center}

/* 代码 token 配色 */
.cw-t-keyword{color:#e5a03d}.cw-t-string{color:#8fd18a}
.cw-t-comment{color:#7d8796}.cw-t-func{color:#61afef}
.cw-t-plain{color:#d7dae0}
```

- [ ] **步骤 3：在 app.js 里按舞台宽度设置 --cw-scale**

幻灯片内的字号必须随舞台缩放，否则窄屏时文字会溢出。做法：JS 测出舞台宽度，除以设计宽度 960px 得到比例，写到 CSS 变量。

```js
/** 舞台宽度变化 → 更新字号缩放比例，保证预览所见即所得 */
function cwUpdateScale() {
  const stage = document.getElementById('cwStage');
  if (!stage) return;
  const scale = stage.clientWidth / 960;      // 960 = 预览设计基准宽
  stage.style.setProperty('--cw-scale', scale.toFixed(4));
}
window.addEventListener('resize', cwUpdateScale);
```

- [ ] **步骤 4：Commit**

```bash
git add tools/courseware/js/render-html.js tools/courseware/style.css
git commit -m "feat(courseware): 实现 HTML 预览渲染器"
```

---

### 任务 7：PPTX 导出（render-pptx.js）

**文件：**
- 创建：`tools/courseware/js/render-pptx.js`

- [ ] **步骤 1：实现导出主流程**

```js
/** 导出整份课件为 pptx */
async function cwExportPptx(deck, themeName) {
  const theme = CW_THEMES[themeName] || CW_THEMES[CW_DEFAULT_THEME];
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';                       // 13.333 x 7.5 in
  pptx.author = 'TeachTools';
  pptx.title = deck.meta.topic || '课件';

  deck.pages.forEach(page => cwRenderPagePptx(pptx, page, theme, deck.meta));

  const name = (deck.meta.topic || '课件').replace(/[\\/:*?"<>|]/g, '_') + '.pptx';
  await pptx.writeFile({ fileName: name });
}

function cwRenderPagePptx(pptx, page, theme, meta) {
  const def = CW_LAYOUTS[page.type];
  const slide = pptx.addSlide();
  slide.background = { color: def.fill === 'primary' ? theme.primary : theme.bg };
  if (def.fill === 'primary') {
    // 封面加一条底部装饰色块
    slide.addShape('rect', { x:0, y:7.0, w:13.333, h:0.5, fill:{ color: theme.accent } });
  }

  cwLayoutElements(cwGetElements(page), page, def.startY).forEach(el => {
    const value = cwGetField(page, el.role);
    if (el.style === 'image') { cwPptxImage(slide, value, el.box); return; }
    const st = CW_STYLES[el.style];
    const box = cwBoxToInches(el.box);
    cwPptxElement(slide, st, box, value, theme, meta);
  });
}

/** 百分比 box → inches */
function cwBoxToInches(box) {
  return {
    x: box.x / 100 * CW_CANVAS.w,
    y: box.y / 100 * CW_CANVAS.h,
    w: box.w / 100 * CW_CANVAS.w,
    h: box.h / 100 * CW_CANVAS.h
  };
}
```

- [ ] **步骤 2：实现单元素渲染（含面板底色与列表）**

```js
const CW_COLOR_TOKEN = {                 // 样式表里的颜色 token → 实际值
  text:    t => t.text,
  muted:   t => t.muted,
  primary: t => t.primary,
  accent:  t => t.accent,
  softBg:  t => t.softBg,
  plain:   () => CW_CODE_COLORS.plain,
  outText: () => '98C379',
  tipText: () => '8A5A12',
  tipBg:   () => 'FFF8EC',
  tipBar:  () => 'E0A03C'
};

function cwResolveColor(token, theme) {
  if (!token) return '000000';
  if (/^[0-9A-Fa-f]{6}$/.test(token)) return token;        // 已是 hex
  const fn = CW_COLOR_TOKEN[token];
  return fn ? fn(theme) : '000000';
}

function cwPptxElement(slide, st, box, value, theme, meta) {
  if (cwIsEmpty(value)) return;

  // 面板底色（questionBox / tip）
  if (st.pptx.panel) {
    slide.addShape('rect', {
      x: box.x, y: box.y, w: box.w, h: box.h,
      fill: { color: cwResolveColor(st.pptx.panel, theme) },
      line: { width: 0 }
    });
  }
  if (st.pptx.accentBar) {
    slide.addShape('rect', {
      x: box.x, y: box.y, w: 0.06, h: box.h,
      fill: { color: cwResolveColor(st.pptx.accentBar, theme) },
      line: { width: 0 }
    });
  }

  const baseColor = cwResolveColor(st.pptx.color, theme);
  const opts = {
    x: box.x + (st.pptx.panel ? 0.16 : 0),
    y: box.y,
    w: box.w - (st.pptx.panel ? 0.32 : 0),
    h: box.h,
    fontSize: st.pptx.fontSize,
    fontFace: st.pptx.fontFace,
    color: baseColor,
    bold: !!st.pptx.bold,
    align: st.pptx.align || 'left',
    valign: st.pptx.valign || 'top'
  };

  if (st.pptx.code) {
    // 代码：真文本 + 逐 token 上色（不图片化，保证老师能改代码）
    slide.addShape('rect', {
      x: box.x, y: box.y, w: box.w, h: box.h,
      fill: { color: st.pptx.terminal ? '1E2227' : CW_CODE_BG },
      line: { width: 0 }
    });
    const tokens = cwTokenize(value, (meta && meta.lang) || 'python');
    const runs = tokens.map(t => ({
      text: t.text,
      options: { color: st.pptx.terminal ? '98C379' : (CW_CODE_COLORS[t.type] || CW_CODE_COLORS.plain) }
    }));
    slide.addText(runs, { ...opts, inset: 0.12 });
    return;
  }

  if (st.list) {
    const arr = Array.isArray(value) ? value : [value];
    const runs = [];
    arr.forEach((t, i) => {
      const mark = st.list === 'num' ? `${i + 1}.  ` : (st.list === '•' ? '•  ' : st.list + '  ');
      runs.push({ text: mark, options: { color: st.list === 'num' ? theme.accent : baseColor, bold: st.list === 'num' } });
      runs.push({ text: String(t), options: { color: baseColor, breakLine: true } });
    });
    slide.addText(runs, opts);
    return;
  }

  slide.addText(String(value), opts);
}

function cwPptxImage(slide, dataUrl, box) {
  if (!dataUrl) return;
  const b = cwBoxToInches(box);
  slide.addImage({ data: dataUrl, x: b.x, y: b.y, w: b.w, h: b.h });
}
```

- [ ] **步骤 3：Commit**

```bash
git add tools/courseware/js/render-pptx.js
git commit -m "feat(courseware): 实现 PptxGenJS 导出渲染器"
```

---

### 任务 8：主控（M1 版）+ M1 人工验收

**文件：**
- 创建：`tools/courseware/js/app.js`

- [ ] **步骤 1：写 M1 版主控**

```js
/** M1 阶段：只做演示课件的浏览、主题切换、导出。M2 再加参数表单与 AI 生成。 */
const CW = {
  deck: null,          // 当前课件数据
  theme: 'blue',
  pageIndex: 0,
  isDemo: false
};

function cwLoadDemo() {
  CW.deck = JSON.parse(JSON.stringify(CW_DEMO));   // 深拷贝，避免改脏演示数据
  CW.theme = CW.deck.meta.theme;
  CW.pageIndex = 0;
  CW.isDemo = true;
  document.getElementById('cwDemoBar').hidden = false;
  cwRenderPageList();
  cwRenderCurrentPage();
}

function cwExitDemo() {
  CW.deck = null; CW.isDemo = false;
  document.getElementById('cwDemoBar').hidden = true;
  document.getElementById('cwPageList').innerHTML = '';
  document.getElementById('cwStage').innerHTML =
    '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#9aa4b0">' +
    '点右上角「看个演示」先看效果，或「新建课件」开始生成</div>';
}

function cwRenderPageList() {
  const list = document.getElementById('cwPageList');
  list.innerHTML = CW.deck.pages.map((p, i) =>
    `<div class="cw-pagelist-item${i === CW.pageIndex ? ' active' : ''}" data-idx="${i}">
       <span class="no">${i + 1}</span><span>${cwEscapeHtml(p.title || '')}</span>
       <span class="type">${p.minutes || 0}′</span>
     </div>`
  ).join('');
  list.querySelectorAll('.cw-pagelist-item').forEach(el => {
    el.addEventListener('click', () => { CW.pageIndex = +el.dataset.idx; cwRenderPageList(); cwRenderCurrentPage(); });
  });
}

function cwRenderCurrentPage() {
  const page = CW.deck.pages[CW.pageIndex];
  document.getElementById('cwStage').innerHTML = cwRenderPageHtml(page, CW.theme);
  cwUpdateScale();
}

function cwCycleTheme() {
  const keys = Object.keys(CW_THEMES);
  CW.theme = keys[(keys.indexOf(CW.theme) + 1) % keys.length];
  if (CW.deck) cwRenderCurrentPage();
}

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

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('cwDemoBtn').addEventListener('click', cwLoadDemo);
  document.getElementById('cwExitDemoBtn').addEventListener('click', cwExitDemo);
  document.getElementById('cwThemeBtn').addEventListener('click', cwCycleTheme);
  document.getElementById('cwExportBtn').addEventListener('click', cwExport);
  cwExitDemo();
});
```

- [ ] **步骤 2：人工验收（M1 关卡，必须逐条过）**

启动 `python -m http.server 8088`，访问 `http://localhost:8088/tools/courseware/`：

1. 打开 `test.html` → 应显示「通过 8 / 失败 0」
2. 点「👀 看个演示」→ 左侧出现 13 页列表，中间渲染出封面（蓝底白字）
3. 逐页点过去，重点检查：
   - 第 5 页（代码演示）：代码有高亮（for 橙、字符串绿、注释灰），底部黄色 tip 条
   - 第 8 页（代码+结果）：代码区下方出现黑色结果区，输出 1~5
   - 第 6 / 9 / 10 / 11 页（练习）：题目带序号
4. 点「🎨 主题」→ 三套配色切换，封面颜色和要点标记色随之变化，代码配色**不变**（代码配色固定）
5. 缩放浏览器窗口 → 幻灯片内文字按比例缩放，不溢出
6. 点「⬇ 导出 PPTX」→ 得到 `Python 循环：让电脑帮你重复做事.pptx`
7. **用 WPS 打开导出的文件**，逐页核对：
   - 排版与网页预览基本一致（允许细微换行差异）
   - 中文字体正常，不是方块
   - 代码缩进（4 空格）完整保留
   - **双击代码文字可以编辑** ← 这是最关键的一条，证明代码是真文本而非图片
8. 再用 Microsoft PowerPoint 打开一次，确认没有兼容性问题

- [ ] **步骤 3：修复验收发现的问题并重新验证**

常见问题与处理：
- 文字溢出 → 调小该 style 的 `fontSize` 或放大 box 高度
- 代码缩进丢 → 确认 `fontFace` 为 Consolas 且未被替换
- 中文变方块 → 确认 `fontFace` 为「微软雅黑」
- 封面文字看不清 → 检查 `coverTitle` 的 `color` 是否为白色（不应用主题 token）

- [ ] **步骤 4：Commit 并打标记**

```bash
git add tools/courseware/
git commit -m "feat(courseware): M1 完成——演示课件可预览并导出可编辑 pptx"
```

> M1 到此结束。此时工具已具备可展示的成品，AI 生成（M2）和导入题库（M3）在此之上增量开发。

---

# 里程碑 M2 · AI 生成

---

### 任务 9：AI 客户端（ai.js）

**文件：**
- 创建：`tools/courseware/js/ai.js`（复制自 `tools/comment-assistant/js/ai.js` 后扩展）
- 修改：`tools/courseware/index.html`（加 AI 设置模态框 + 脚本引用）
- 修改：`tools/courseware/test.html`（加 JSON 容错用例）

- [ ] **步骤 1：复制并扩展**

从 `tools/comment-assistant/js/ai.js` 复制，保留 `AIConfig`（get/save/clear/isConfigured）和 `AIClient.chat` 全部逻辑，然后追加：

```js
/**
 * 请求 JSON 格式的回复，带三层容错：
 *   1. response_format: {type:'json_object'}（DeepSeek / OpenAI / 通义支持）
 *   2. 不支持则退化为提示词约束 + 正则提取 ```json 块
 *   3. 仍失败则低温重试一次；再失败抛错，由调用方标记该页 failed
 */
async function chatJson(messages, { temperature = 0.7, timeoutMs = 60000 } = {}) {
  const attempt = async (temp, useResponseFormat) => {
    const cfg = AIConfig.get();
    if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) {
      throw new Error('AI 尚未配置，请先在「AI 设置」中填写接口地址与密钥');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let resp;
    try {
      resp = await fetch(cfg.baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
        body: JSON.stringify({
          model: cfg.model,
          messages,
          temperature: temp,
          ...(useResponseFormat ? { response_format: { type: 'json_object' } } : {})
        }),
        signal: controller.signal
      });
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('请求超时，请检查网络或稍后重试');
      throw new Error('网络请求失败：' + (e.message || '无法连接到 AI 服务'));
    } finally { clearTimeout(timer); }

    if (!resp.ok) {
      let detail = '';
      try { const err = await resp.json(); detail = err.error?.message || err.message || ''; } catch (_) {}
      if (resp.status === 401) throw new Error('API 密钥无效（401）');
      if (resp.status === 429) throw new Error('请求频率超限（429），请稍后重试');
      // 400 常见于该服务不支持 response_format —— 交给第二次尝试
      throw new Error(`AI 请求失败（${resp.status}）${detail ? '：' + detail : ''}`);
    }
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || '';
  };

  let raw = await attempt(temperature, true).catch(e => {
    if (/（400）/.test(e.message)) return attempt(temperature, false);   // 不支持 JSON mode
    throw e;
  });

  let parsed = cwParseJson(raw);
  if (!parsed) {
    raw = await attempt(0.3, false);      // 低温重试一次
    parsed = cwParseJson(raw);
  }
  if (!parsed) throw new Error('AI 返回的不是合法 JSON，本页已跳过，可单独重试或手动填写');
  return parsed;
}

/** 从可能带 markdown 代码块的文本里解析出 JSON */
function cwParseJson(text) {
  if (!text) return null;
  let s = String(text).trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch (_) {}
  // 再试一次：截取第一个 { 到最后一个 }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (_) {} }
  return null;
}
```

在文件末尾导出：

```js
window.AIConfig = AIConfig;
window.AIClient = AIClient;
window.chatJson = chatJson;
window.cwParseJson = cwParseJson;
```

- [ ] **步骤 2：加 JSON 容错的失败用例**

在 `test.html` 追加（此时 `cwParseJson` 未定义，应失败）：

```js
// --- JSON 容错 ---
assertEqual(cwParseJson('{"a":1}'), { a: 1 }, '纯 JSON');
assertEqual(cwParseJson('```json\n{"a":1}\n```'), { a: 1 }, '带 ```json 代码块');
assertEqual(cwParseJson('好的：\n{"a":1}\n希望满意'), { a: 1 }, '前后有多余文字');
assertEqual(cwParseJson('这不是 JSON'), null, '完全非法时返回 null 而不抛错');
```

- [ ] **步骤 3：运行测试确认通过**（通过 12 / 失败 0）

- [ ] **步骤 4：把 AI 设置模态框搬进 index.html**

复制 `tools/comment-assistant/index.html` 第 718–750 行的 AI 设置模态框结构，id 保持一致（`openAIConfigBtn` / `saveAIConfigBtn`），并在 `app.js` 里复制对应的 `openAIConfigModal` / `saveAIConfig` 逻辑（参见 `tools/comment-assistant/js/app.js` 第 1723–1745 行）。

在 `index.html` 的脚本区追加 `<script src="js/ai.js"></script>`（放在 `render-*.js` 之前）。

- [ ] **步骤 5：Commit**

```bash
git add tools/courseware/js/ai.js tools/courseware/index.html tools/courseware/test.html
git commit -m "feat(courseware): 接入 AI 客户端并实现 JSON 三层容错"
```

---

### 任务 10：大纲生成与编辑（outline.js）

**文件：**
- 创建：`tools/courseware/js/outline.js`
- 修改：`tools/courseware/test.html`

- [ ] **步骤 1：写课时映射的失败用例**

```js
// --- outline ---
assertEqual(cwBuildOutline({ duration: 90 }).map(p => p.type),
  ['cover','objectives','hook','concept','code','practice','concept','code','practice','practice','practice','summary','homework'],
  '90 分钟 → 13 页，讲练穿插');
assertEqual(cwBuildOutline({ duration: 40 }).length, 9, '40 分钟 → 9 页');
assertEqual(cwBuildOutline({ duration: 60 }).length, 12, '60 分钟 → 12 页');
{
  const ps = cwBuildOutline({ duration: 90 });
  let maxListen = 0, acc = 0;
  ps.forEach(p => { if (p.type === 'practice') { maxListen = Math.max(maxListen, acc); acc = 0; } else acc += p.minutes; });
  assertEqual(maxListen <= 15, true, '连续听讲不超过 15 分钟（实际最长 ' + maxListen + ' 分钟）');
}
```

- [ ] **步骤 2：运行确认失败**

- [ ] **步骤 3：实现**

```js
/** 课时 → 页序骨架。硬约束：连续听讲 ≤15 分钟，每个知识点后必须跟动手回合。 */
const CW_OUTLINE_RULES = {
  40: [
    { type:'cover', minutes:1 }, { type:'objectives', minutes:2 }, { type:'hook', minutes:4 },
    { type:'concept', minutes:8 }, { type:'code', minutes:5, variant:'b' },
    { type:'practice', minutes:10 }, { type:'summary', minutes:4 }, { type:'homework', minutes:2 },
    { type:'practice', minutes:4 }          // 挑战题，放最后
  ],
  60: [
    { type:'cover', minutes:1 }, { type:'objectives', minutes:2 }, { type:'hook', minutes:4 },
    { type:'concept', minutes:7 }, { type:'code', minutes:4, variant:'b' }, { type:'practice', minutes:9 },
    { type:'concept', minutes:7 }, { type:'code', minutes:4, variant:'b' }, { type:'practice', minutes:10 },
    { type:'practice', minutes:8 }, { type:'summary', minutes:3 }, { type:'homework', minutes:1 }
  ],
  90: [
    { type:'cover', minutes:1 }, { type:'objectives', minutes:2 }, { type:'hook', minutes:5 },
    { type:'concept', minutes:8 }, { type:'code', minutes:5, variant:'b' }, { type:'practice', minutes:10 },
    { type:'concept', minutes:8 }, { type:'code', minutes:7, variant:'b' }, { type:'practice', minutes:12 },
    { type:'practice', minutes:15 }, { type:'practice', minutes:5 },
    { type:'summary', minutes:5 }, { type:'homework', minutes:2 }
  ]
};

function cwBuildOutline(meta) {
  const rule = CW_OUTLINE_RULES[meta.duration] || CW_OUTLINE_RULES[90];
  return rule.map((r, i) => ({
    id: 'p' + (i + 1),
    type: r.type,
    variant: r.variant || (CW_LAYOUTS[r.type].variants ? CW_LAYOUTS[r.type].defaultVariant : undefined),
    title: '',
    minutes: r.minutes,
    status: 'pending',
    content: {},
    questions: []
  }));
}

const CW_PAGE_LABELS = {
  cover:'封面', objectives:'学习目标', hook:'情境导入', concept:'知识点',
  code:'代码演示', practice:'练习题', summary:'本节小结', homework:'课后作业'
};

/** 让 AI 给大纲填每页标题和知识点拆解 */
async function cwGenerateOutline(meta) {
  const skeleton = cwBuildOutline(meta);
  const sys = [
    '你是一位资深少儿编程老师，正在为一节课设计课件大纲。',
    '我会给你这份课的骨架（页序和每页时长），请为每一页填写 title（页面标题）和 brief（这一页要讲什么，一句话）。',
    '严格输出 JSON：{ "pages": [ { "id": "p1", "title": "...", "brief": "..." }, ... ] }',
    '要求：',
    '1. 每页 title 不超过 20 个字符，可以是带 emoji 的活泼标题；',
    '2. brief 不超过 50 字，说清这一页要讲什么；',
    '3. id 必须与我给的骨架完全一致，不要增删页；',
    '4. 练习页（practice）的 brief 要写清练什么、难度如何；',
    '5. 只输出 JSON，不要任何解释。'
  ].join('\n');

  const user = [
    `语言：${meta.lang === 'cpp' ? 'C++' : 'Python'}`,
    `学员阶段：${CW_STAGE_NAMES[meta.stage] || '小学高年级'}`,
    `课题：${meta.topic}`,
    `课时：${meta.duration} 分钟`,
    meta.objectivesText ? `老师指定的本课目标（必须严格遵守）：\n${meta.objectivesText}` : '（老师未指定目标，请自行拟定）',
    '',
    '骨架：',
    JSON.stringify(skeleton.map(p => ({ id: p.id, type: p.type, minutes: p.minutes })))
  ].join('\n');

  const data = await chatJson([{ role:'system', content: sys }, { role:'user', content: user }], { temperature: 0.7 });

  const byId = {};
  (data.pages || []).forEach(p => { if (p && p.id) byId[p.id] = p; });
  skeleton.forEach(p => {
    const got = byId[p.id];
    if (got) { p.title = got.title || ''; p.brief = got.brief || ''; }
  });
  return skeleton;
}

const CW_STAGE_NAMES = {
  'primary-low': '小学低年级（1-3 年级）', 'primary-high': '小学高年级（4-6 年级）',
  junior: '初中', senior: '高中'
};
```

- [ ] **步骤 4：运行确认通过**（通过 16 / 失败 0）

- [ ] **步骤 5：Commit**

```bash
git add tools/courseware/js/outline.js tools/courseware/test.html
git commit -m "feat(courseware): 实现课时映射与大纲生成"
```

---

### 任务 11：逐页内容生成 + 参数表单

**文件：**
- 修改：`tools/courseware/js/app.js`
- 修改：`tools/courseware/index.html`（加参数表单模态框）

- [ ] **步骤 1：加参数表单模态框**

在 `index.html` 的 content-wrapper 前插入：

```html
<div class="modal-overlay" id="cwNewModal">
  <div class="modal">
    <div class="modal-header">
      <h3 class="modal-title">📊 新建课件</h3>
      <button class="modal-close" onclick="cwCloseModal('cwNewModal')">&times;</button>
    </div>
    <div class="modal-body">
      <div class="form-group">
        <label>编程语言</label>
        <select id="cwLang"><option value="python">Python</option><option value="cpp">C++</option></select>
      </div>
      <div class="form-group">
        <label>学员阶段</label>
        <select id="cwStage">
          <option value="primary-low">小学低年级（1-3 年级）</option>
          <option value="primary-high" selected>小学高年级（4-6 年级）</option>
          <option value="junior">初中</option><option value="senior">高中</option>
        </select>
      </div>
      <div class="form-group">
        <label>本节课课题 *</label>
        <input type="text" id="cwTopic" placeholder="如：Python 循环：让电脑帮你重复做事">
      </div>
      <div class="form-group">
        <label>课时长度</label>
        <select id="cwDuration"><option value="40">40 分钟</option><option value="60">60 分钟</option><option value="90" selected>90 分钟</option></select>
      </div>
      <div class="form-group">
        <label>本课目标（选填 · 填了就按你的来）</label>
        <textarea id="cwObjectives" rows="3" placeholder="粘贴或输入你为本节课设定的目标，AI 会严格围绕它生成"></textarea>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-secondary" onclick="cwCloseModal('cwNewModal')">取消</button>
      <button class="btn btn-primary" id="cwStartBtn">生成大纲</button>
    </div>
  </div>
</div>

<!-- 生成进度 -->
<div class="modal-overlay" id="cwProgressModal">
  <div class="modal">
    <div class="modal-header"><h3 class="modal-title">正在生成…</h3></div>
    <div class="modal-body">
      <div class="cw-progress"><div class="cw-progress-bar" id="cwProgressBar"></div></div>
      <p id="cwProgressText" style="margin-top:10px;color:var(--text-secondary);font-size:13px"></p>
    </div>
  </div>
</div>
```

- [ ] **步骤 2：实现逐页生成**

追加到 `app.js`：

```js
/** 生成某一页的内容。失败时不抛错，标记 failed，由调用方继续。 */
async function cwGeneratePage(page, meta, allPages) {
  const schema = cwPageSchema(page.type, page.variant);
  const sys = [
    '你是资深少儿编程老师，正在写课件中某一页的内容。',
    '只输出 JSON，字段严格按下述要求，不要任何解释文字。',
    '字数上限是硬约束，超出会被截断，务必遵守。'
  ].join('\n');
  const user = [
    `语言：${meta.lang === 'cpp' ? 'C++' : 'Python'}`,
    `学员阶段：${CW_STAGE_NAMES[meta.stage]}`,
    `课题：${meta.topic}`,
    meta.objectivesText ? `本课目标（必须紧扣）：${meta.objectivesText}` : '',
    `本页标题：${page.title}`,
    page.brief ? `本页要讲：${page.brief}` : '',
    `本页版式：${page.type}${page.variant ? ' / ' + page.variant : ''}`,
    '',
    '请填充以下字段（括号内为字符上限）：',
    schema.map(f => `- ${f.key}：${f.desc}（≤${f.max} 字符）`).join('\n'),
    '',
    page.type === 'practice' ? '题目要贴合刚讲的内容，不要提前用到后面的知识点。' : '',
    page.type === 'code' && page.content && 'output' in page.content ? 'output 必须是这段代码真实运行后的输出，不确定就留空字符串。' : ''
  ].filter(Boolean).join('\n');

  const data = await chatJson([{ role:'system', content: sys }, { role:'user', content: user }], { temperature: 0.7 });

  Object.keys(data).forEach(k => {
    const f = schema.find(s => s.key === k);
    if (f && typeof data[k] === 'string') page.content[k] = data[k].slice(0, f.max);
  });
  if (page.type === 'practice' && Array.isArray(data.questions)) {
    page.questions = data.questions.slice(0, 3).map((q, i) => ({
      id: page.id + '-q' + (i + 1),
      text: String(q).slice(0, 80), imageData: null, source: 'ai', bankId: null
    }));
  }
  page.status = 'ready';
}

/** 每页要填哪些字段（与 CW_LAYOUTS 的 role 一一对应） */
function cwPageSchema(type, variant) {
  const S = {
    cover:      [{ key:'subtitle', desc:'副标题', max:30 }, { key:'meta', desc:'班级·课次·时长', max:20 }],
    objectives: [{ key:'items',    desc:'3 条目标，每条用「我能…」开头', max:30 }],
    hook:       [{ key:'question', desc:'一个能引发冲突的问题', max:60 }, { key:'hint', desc:'一句引导语', max:30 }],
    concept:    [{ key:'syntax',   desc:'语法或代码示例', max:120 }, { key:'points', desc:'2-3 条要点', max:24 }],
    code:       [{ key:'code',     desc:'可运行的示例代码，带中文注释', max:400 },
                 { key:'tip',      desc:'一行点出最容易踩的坑', max:60 }],
    summary:    [{ key:'points',   desc:'3 条本节课要点', max:30 }],
    homework:   [{ key:'items',    desc:'2 条作业', max:60 }, { key:'submit', desc:'提交方式', max:30 }]
  };
  if (type === 'code') {
    if (variant === 'a') S.code.splice(1, 0, { key:'points', desc:'2-3 条要点，放在代码左侧', max:24 });
    if (variant === 'b') S.code.push({ key:'output', desc:'这段代码的真实运行结果', max:300 });
  }
  return S[type] || [];
}

/** 逐页生成，带进度；单页失败只标记，不中断 */
async function cwGenerateAll() {
  const pending = CW.deck.pages.filter(p => p.status !== 'ready' || p.forceRegen);
  let done = 0, failed = 0;
  for (const page of pending) {
    document.getElementById('cwProgressText').textContent =
      `正在生成第 ${CW.deck.pages.indexOf(page) + 1} / ${CW.deck.pages.length} 页（${CW_PAGE_LABELS[page.type]}）`;
    document.getElementById('cwProgressBar').style.width =
      Math.round(done / pending.length * 100) + '%';
    try {
      await cwGeneratePage(page, CW.deck.meta, CW.deck.pages);
      done++;
    } catch (e) {
      console.error('第 ' + page.id + ' 页生成失败', e);
      page.status = 'failed';
      failed++;
    }
    cwRenderCurrentPage();
  }
  document.getElementById('cwProgressBar').style.width = '100%';
  return { done, failed };
}
```

- [ ] **步骤 3：接通新建流程**

```js
function cwOpenNew() { document.getElementById('cwNewModal').classList.add('show'); }
function cwCloseModal(id) { document.getElementById(id).classList.remove('show'); }

document.getElementById('cwStartBtn').addEventListener('click', async () => {
  const topic = document.getElementById('cwTopic').value.trim();
  if (!topic) { alert('请填写本节课课题'); return; }
  if (!AIConfig.isConfigured()) { alert('请先完成 AI 设置'); return; }

  CW.deck = {
    id: 'cw-' + Date.now(),
    meta: {
      lang: document.getElementById('cwLang').value,
      stage: document.getElementById('cwStage').value,
      topic,
      duration: +document.getElementById('cwDuration').value,
      objectivesText: document.getElementById('cwObjectives').value.trim(),
      theme: CW.theme
    },
    pages: []
  };
  CW.isDemo = false;
  document.getElementById('cwDemoBar').hidden = true;
  cwCloseModal('cwNewModal');

  try {
    CW.deck.pages = await cwGenerateOutline(CW.deck.meta);
    cwRenderPageList(); cwRenderCurrentPage();
    document.getElementById('cwProgressModal').classList.add('show');
    const r = await cwGenerateAll();
    cwCloseModal('cwProgressModal');
    if (typeof cwSaveDraft === 'function') cwSaveDraft(CW.deck);   // storage.js（任务 16）就绪后自动生效
    alert(`生成完成：成功 ${r.done} 页${r.failed ? '，失败 ' + r.failed + ' 页（可单独重试或手动填写）' : ''}`);
  } catch (e) {
    cwCloseModal('cwProgressModal');
    alert('生成失败：' + (e.message || e));
  }
});
```

- [ ] **步骤 4：Commit**

```bash
git add tools/courseware/
git commit -m "feat(courseware): M2 完成——参数表单、大纲生成与逐页内容生成"
```

---

### 任务 12：内容编辑

**文件：**
- 修改：`tools/courseware/js/app.js`
- 修改：`tools/courseware/index.html`（右栏编辑区）

- [ ] **步骤 1：右栏按页型渲染编辑表单**

```js
/**
 * 编辑后自动存草稿（防抖 800ms）。
 * typeof 判断是因为 cwSaveDraft 定义在 storage.js（任务 16 才创建）——
 * 在那之前这里静默跳过，不会报错；storage.js 一旦加载就自动生效。
 */
let _cwSaveTimer = null;
function cwScheduleSave() {
  clearTimeout(_cwSaveTimer);
  _cwSaveTimer = setTimeout(() => {
    if (CW.deck && !CW.isDemo && typeof cwSaveDraft === 'function') cwSaveDraft(CW.deck);
  }, 800);
}

/** 右栏：按当前页的版式渲染可编辑字段 */
function cwRenderEditor() {
  const box = document.getElementById('cwEditor');
  const page = CW.deck.pages[CW.pageIndex];
  if (!page) { box.innerHTML = ''; return; }

  const fields = cwPageSchema(page.type, page.variant);
  let html = `<div class="cw-ed-h">${CW_PAGE_LABELS[page.type]}${page.variant ? ' · ' + page.variant : ''}</div>`;
  html += `<div class="cw-ed-row"><label>页面标题</label>
    <input type="text" value="${cwEscapeHtml(page.title || '')}" data-edit="title" maxlength="20"></div>`;

  fields.forEach(f => {
    const val = Array.isArray(page.content[f.key]) ? page.content[f.key].join('\n') : (page.content[f.key] || '');
    const isCode = f.key === 'code' || f.key === 'syntax' || f.key === 'output';
    const isList = ['items','points','questions'].includes(f.key);
    html += `<div class="cw-ed-row"><label>${f.desc}（≤${f.max}）</label>
      <textarea data-edit="${f.key}" rows="${isList ? 3 : isCode ? 8 : 2}"
        ${isCode ? 'class="cw-ed-code"' : ''} maxlength="${f.max * 3}">${cwEscapeHtml(val)}</textarea></div>`;
  });

  if (page.type === 'practice' || page.type === 'homework') {
    html += '<div class="cw-ed-row"><button class="btn btn-secondary btn-sm" id="cwImportBtn">⇪ 导入题目</button></div>';
  }
  html += '<div class="cw-ed-row"><button class="btn btn-secondary btn-sm" id="cwRegenBtn">🔄 重新生成本页</button></div>';
  if (page.status === 'failed') html += '<div class="cw-ed-warn">⚠ 本页生成失败，可重试或手动填写</div>';

  box.innerHTML = html;
  box.querySelectorAll('[data-edit]').forEach(el => {
    el.addEventListener('input', () => {
      const k = el.dataset.edit;
      const v = el.value;
      if (k === 'title') { page.title = v; cwRenderPageList(); }
      else if (['items','points'].includes(k)) page.content[k] = v.split('\n').filter(s => s.trim());
      else if (k === 'questions') page.content[k] = v.split('\n').filter(s => s.trim());
      else page.content[k] = v;
      page.status = 'edited';
      cwRenderCurrentPage();
      cwScheduleSave();          // 编辑即存，中途关页面不丢（规格 §11）
    });
  });

  const regen = document.getElementById('cwRegenBtn');
  if (regen) regen.addEventListener('click', async () => {
    page.forceRegen = true;
    try { await cwGeneratePage(page, CW.deck.meta, CW.deck.pages); cwRenderEditor(); cwRenderCurrentPage(); }
    catch (e) { alert('重新生成失败：' + (e.message || e)); }
    finally { page.forceRegen = false; }
  });
}
```

- [ ] **步骤 2：加编辑区样式**

```css
.cw-ed-h{font-size:13px;font-weight:700;color:var(--text-primary);margin-bottom:10px;
  padding-bottom:8px;border-bottom:1px solid var(--border-color,#eef1f4)}
.cw-ed-row{margin-bottom:12px}
.cw-ed-row label{display:block;font-size:11.5px;color:var(--text-secondary);margin-bottom:4px}
.cw-ed-row input,.cw-ed-row textarea{width:100%;font-size:12.5px;padding:6px 8px;
  border:1px solid var(--border-color,#d6dde5);border-radius:5px;font-family:inherit}
.cw-ed-row textarea.cw-ed-code{font-family:Consolas,monospace;font-size:11.5px;line-height:1.5}
.cw-ed-warn{font-size:11.5px;color:#8a5a12;background:#fff8ec;border-radius:5px;padding:7px 9px;line-height:1.6}
```

- [ ] **步骤 3：Commit**

```bash
git add tools/courseware/
git commit -m "feat(courseware): 实现课件内容编辑与单页重新生成"
```

---

# 里程碑 M3 · 导入与题库

---

### 任务 13：粘贴导入（importer.js）

**文件：**
- 创建：`tools/courseware/js/importer.js`
- 修改：`tools/courseware/test.html`

- [ ] **步骤 1：写切题的失败用例**

```js
// --- 切题 ---
assertEqual(
  cwSplitQuestions('1. 用 for 打印 3 遍"加油"\n2. 把 range(3) 改成 5，输出会变吗？'),
  ['用 for 打印 3 遍"加油"', '把 range(3) 改成 5，输出会变吗？'],
  '数字编号切题'
);
assertEqual(
  cwSplitQuestions('打印 1 到 10\n打印 10 到 1'),
  ['打印 1 到 10', '打印 10 到 1'],
  '无编号按行切题'
);
assertEqual(
  cwSplitQuestions('1. 第一题\n\n\n2. 第二题'),
  ['第一题', '第二题'],
  '忽略空行'
);
assertEqual(
  cwSplitQuestions('只有一题'),
  ['只有一题'],
  '单题'
);
assertEqual(
  cwSplitQuestions('1. 第一题\n   续行内容\n2. 第二题'),
  ['第一题\n续行内容', '第二题'],
  '缩进续行并入上一题'
);
```

- [ ] **步骤 2：运行确认失败**

- [ ] **步骤 3：实现切题与导入面板**

```js
/**
 * 把粘贴的文本切成题目数组。
 * 规则：以「数字. 」或「数字、」开头的行是一题的开始；
 *       缩进或以空白开头的行并入上一题（续行）；空行忽略。
 */
function cwSplitQuestions(text) {
  const lines = String(text || '').split(/\r?\n/);
  const out = [];
  const startRe = /^\s*(\d+)\s*[.、)]\s*(.*)$/;
  lines.forEach(raw => {
    if (!raw.trim()) return;
    const m = raw.match(startRe);
    if (m) { out.push(m[2].trim()); return; }
    if (/^\s+\S/.test(raw) && out.length) out[out.length - 1] += '\n' + raw.trim();   // 缩进续行
    else if (out.length) out[out.length - 1] += raw.trim();                            // 无编号，直接续
    else out.push(raw.trim());
  });
  return out.filter(s => s.trim());
}

/** 打开导入面板：paste / excel / image 三种来源 */
function cwOpenImport(page) {
  CW.importPage = page;
  document.getElementById('cwImportModal').classList.add('show');
  cwSwitchImportTab('paste');
}

function cwSwitchImportTab(which) {
  document.querySelectorAll('.cw-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.tab === which));
  document.querySelectorAll('.cw-tabpane').forEach(p =>
    (p.style.display = p.dataset.pane === which ? 'block' : 'none'));
}

/** 粘贴源：解析并渲染可编辑的题目列表 */
function cwParsePaste() {
  const raw = document.getElementById('cwPasteInput').value;
  CW.importCandidates = cwSplitQuestions(raw).map(t => ({ text: t, checked: true }));
  cwRenderImportCandidates();
}

function cwRenderImportCandidates() {
  const box = document.getElementById('cwImportList');
  box.innerHTML = CW.importCandidates.map((q, i) =>
    `<div class="cw-cand">
       <input type="checkbox" ${q.checked ? 'checked' : ''} data-i="${i}">
       <textarea data-i="${i}" rows="2">${cwEscapeHtml(q.text)}</textarea>
       <button class="btn btn-text btn-sm" data-del="${i}">×</button>
     </div>`
  ).join('');
  box.querySelectorAll('input[type=checkbox]').forEach(cb =>
    cb.addEventListener('change', () => { CW.importCandidates[+cb.dataset.i].checked = cb.checked; }));
  box.querySelectorAll('textarea').forEach(ta =>
    ta.addEventListener('input', () => { CW.importCandidates[+ta.dataset.i].text = ta.value; }));
  box.querySelectorAll('[data-del]').forEach(b =>
    b.addEventListener('click', () => { CW.importCandidates.splice(+b.dataset.del, 1); cwRenderImportCandidates(); }));
}

/** 确认导入：把勾选的题目写进当前页 */
function cwConfirmImport() {
  const sel = CW.importCandidates.filter(q => q.checked && q.text.trim());
  if (!sel.length) { alert('请至少勾选一道题'); return; }
  const page = CW.importPage;
  page.questions = sel.map((q, i) => ({
    id: page.id + '-imp' + (i + 1), text: q.text.trim(),
    imageData: q.imageData || null, source: CW.importSource || 'paste', bankId: null
  }));
  page.status = 'edited';
  cwCloseModal('cwImportModal');
  cwRenderEditor(); cwRenderCurrentPage();
}
```

- [ ] **步骤 4：运行确认通过**（通过 21 / 失败 0）

- [ ] **步骤 5：Commit**

```bash
git add tools/courseware/js/importer.js tools/courseware/test.html
git commit -m "feat(courseware): 实现粘贴导入与题目切分"
```

---

### 任务 14：Excel 导入

**文件：**
- 修改：`tools/courseware/js/importer.js`
- 修改：`tools/courseware/index.html`（加导入面板 DOM）

- [ ] **步骤 1：加导入面板 DOM**

```html
<div class="modal-overlay" id="cwImportModal">
  <div class="modal">
    <div class="modal-header">
      <h3 class="modal-title">⇪ 导入题目</h3>
      <button class="modal-close" onclick="cwCloseModal('cwImportModal')">&times;</button>
    </div>
    <div class="modal-body">
      <div class="cw-tabs">
        <button class="cw-tab active" data-tab="paste" onclick="cwSwitchImportTab('paste')">📋 粘贴文本</button>
        <button class="cw-tab" data-tab="excel" onclick="cwSwitchImportTab('excel')">📊 Excel / CSV</button>
        <button class="cw-tab" data-tab="image" onclick="cwSwitchImportTab('image')">🖼️ 图片题</button>
      </div>

      <div class="cw-tabpane" data-pane="paste">
        <textarea id="cwPasteInput" rows="6" placeholder="把题目粘贴进来，支持 1. 2. 编号或直接换行分隔"></textarea>
        <button class="btn btn-secondary btn-sm" onclick="cwParsePaste()">解析</button>
      </div>

      <div class="cw-tabpane" data-pane="excel" style="display:none">
        <input type="file" id="cwExcelFile" accept=".xlsx,.xls,.csv">
        <div id="cwExcelMap" style="margin-top:10px"></div>
      </div>

      <div class="cw-tabpane" data-pane="image" style="display:none">
        <input type="file" id="cwImageFiles" accept="image/*" multiple>
        <div class="cw-warn" style="margin-top:8px">⚠ 图片按原图贴进课件，不转成文字，因此不能被搜索或自动归知识点。</div>
        <div class="form-group" style="margin-top:8px">
          <label>每页放几道</label>
          <select id="cwImgPerPage"><option value="1">一页 1 题（图大）</option><option value="2">一页 2 题（省页数）</option></select>
        </div>
      </div>

      <div id="cwImportList" style="margin-top:12px;max-height:34vh;overflow-y:auto"></div>
    </div>
    <div class="modal-footer">
      <label style="margin-right:auto;font-size:12.5px">
        <input type="checkbox" id="cwSaveToBank"> 同时存入我的题库
      </label>
      <button class="btn btn-secondary" onclick="cwCloseModal('cwImportModal')">取消</button>
      <button class="btn btn-primary" onclick="cwConfirmImport()">放入本页</button>
    </div>
  </div>
</div>
```

- [ ] **步骤 2：实现 Excel 解析与列映射**

```js
const CW_EXCEL_MAP_KEY = 'teachtools_courseware_excel_map';

document.getElementById('cwExcelFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (!rows.length) { alert('表格是空的'); return; }

    const header = rows[0].map(h => String(h || '').trim());
    CW.excelRows = rows;
    CW.excelHeader = header;

    // 复用上次记住的列映射
    const saved = cwLoadExcelMap();
    const guess = k => {
      const hit = header.findIndex(h => /题|question|content|内容/i.test(h));
      return hit >= 0 ? hit : 0;
    };
    const map = saved && saved.headerSig === header.join('|') ? saved.map : { q: guess(), diff: -1, tag: -1 };

    document.getElementById('cwExcelMap').innerHTML =
      ['q:题目列', 'diff:难度列', 'tag:知识点列'].map(s => {
        const [k, label] = s.split(':');
        return `<div class="cw-map-row"><span>${label}</span>
          <select data-map="${k}">
            <option value="-1">（无）</option>
            ${header.map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${String.fromCharCode(65 + i)} ${h || '(空表头)'}</option>`).join('')}
          </select></div>`;
      }).join('') + '<button class="btn btn-secondary btn-sm" onclick="cwLoadExcelQuestions()">读取题目</button>';

    document.querySelectorAll('[data-map]').forEach(sel =>
      sel.addEventListener('change', () => { map[sel.dataset.map] = +sel.value; CW.excelMap = map; }));
    CW.excelMap = map;
    cwLoadExcelQuestions();
  } catch (err) {
    console.error(err);
    alert('读取表格失败：' + (err.message || err));
  }
});

function cwLoadExcelQuestions() {
  const m = CW.excelMap, rows = CW.excelRows;
  if (!rows || m.q < 0) return;
  CW.importCandidates = rows.slice(1)
    .map(r => ({
      text: String(r[m.q] || '').trim(),
      difficulty: m.diff >= 0 ? String(r[m.diff] || '').trim() : '',
      tag: m.tag >= 0 ? String(r[m.tag] || '').trim() : '',
      checked: false
    }))
    .filter(q => q.text);
  CW.importSource = 'excel';
  cwRenderImportCandidates();

  // 记住列映射，下次同格式表格自动识别
  try {
    localStorage.setItem(CW_EXCEL_MAP_KEY,
      JSON.stringify({ headerSig: CW.excelHeader.join('|'), map: m }));
  } catch (_) {}
}

function cwLoadExcelMap() {
  try { return JSON.parse(localStorage.getItem(CW_EXCEL_MAP_KEY)); } catch (_) { return null; }
}
```

- [ ] **步骤 3：加导入面板样式**

```css
.cw-tabs{display:flex;gap:6px;border-bottom:1px solid var(--border-color,#eef1f4);margin-bottom:12px}
.cw-tab{padding:6px 12px;font-size:12.5px;border:none;background:none;cursor:pointer;color:var(--text-secondary);
  border-bottom:2px solid transparent}
.cw-tab.active{color:#2a6fc4;border-bottom-color:#2a6fc4;font-weight:600}
.cw-cand{display:flex;gap:8px;align-items:flex-start;margin-bottom:8px}
.cw-cand textarea{flex:1;font-size:12.5px;padding:5px 7px;border:1px solid var(--border-color,#d6dde5);border-radius:5px}
.cw-map-row{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:12.5px}
.cw-map-row span{width:70px;color:var(--text-secondary)}
.cw-warn{font-size:11.5px;color:#8a5a12;background:#fff8ec;border-radius:5px;padding:7px 9px;line-height:1.6}
```

- [ ] **步骤 4：Commit**

```bash
git add tools/courseware/
git commit -m "feat(courseware): 实现 Excel 题库导入与列映射记忆"
```

---

### 任务 15：图片导入

**文件：**
- 修改：`tools/courseware/js/importer.js`

- [ ] **步骤 1：实现图片读取、压缩与插入**

```js
/** 图片压缩：长边 ≤1280，JPEG 质量 0.82，目标 ≤200KB（保护 localStorage 配额） */
function cwCompressImage(file, maxEdge = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(cv.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 压缩到 200KB 以内（规格 §7 要求，保护 localStorage 配额）。
 * 先降质量，质量降到 0.4 还超就缩尺寸，逐级降级直到达标。
 */
async function cwCompressImageToLimit(file, limit = 200 * 1024) {
  let quality = 0.82, edge = 1280;
  let data = await cwCompressImage(file, edge, quality);
  while (data.length > limit && (quality > 0.4 || edge > 640)) {
    if (quality > 0.4) quality -= 0.12;
    else { edge = Math.round(edge * 0.75); quality = 0.7; }   // 质量到底了就缩尺寸
    data = await cwCompressImage(file, edge, quality);
  }
  return data;
}

document.getElementById('cwImageFiles').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  try {
    const items = [];
    for (const f of files) {
      const data = await cwCompressImageToLimit(f);
      items.push({ text: f.name.replace(/\.[^.]+$/, ''), imageData: data, checked: true });
    }
    CW.importCandidates = items;
    CW.importSource = 'image';
    cwRenderImportCandidates();
  } catch (err) { alert('处理图片失败：' + (err.message || err)); }
});

/**
 * 图片题不走 cwConfirmImport —— 它会插成新的练习页，而不是替换当前页的题目。
 * 覆盖 cwConfirmImport 的行为：当 source === 'image' 时改走这里。
 */
const _cwConfirmImportOrig = cwConfirmImport;
cwConfirmImport = function () {
  if (CW.importSource !== 'image') return _cwConfirmImportOrig();

  const sel = CW.importCandidates.filter(q => q.checked);
  if (!sel.length) { alert('请至少勾选一张图'); return; }
  const perPage = +document.getElementById('cwImgPerPage').value;
  const anchorIdx = CW.deck.pages.indexOf(CW.importPage);
  const newPages = [];

  for (let i = 0; i < sel.length; i += perPage) {
    const group = sel.slice(i, i + perPage);
    newPages.push({
      id: 'img-' + Date.now() + '-' + i,
      type: 'practice', variant: 'image',
      title: '📷 练习图 ' + (Math.floor(i / perPage) + 1),
      minutes: 0, status: 'ready', content: {},
      questions: group.map((q, j) => ({
        id: 'imgq-' + Date.now() + '-' + i + '-' + j,
        text: q.text, imageData: q.imageData, source: 'image', bankId: null
      }))
    });
  }
  CW.deck.pages.splice(anchorIdx + 1, 0, ...newPages);
  if (document.getElementById('cwSaveToBank').checked) cwBankAdd(sel);
  cwCloseModal('cwImportModal');
  cwRenderPageList(); cwRenderCurrentPage(); cwRenderEditor();
};
```

- [ ] **步骤 2：Commit**

```bash
git add tools/courseware/js/importer.js
git commit -m "feat(courseware): 实现图片题导入（压缩后按页插入）"
```

---

### 任务 16：localStorage 题库

**文件：**
- 创建：`tools/courseware/js/bank.js`
- 创建：`tools/courseware/js/storage.js`
- 修改：`tools/courseware/index.html`（脚本引用）

- [ ] **步骤 1：实现题库**

```js
/**
 * 轻量题库：存 localStorage，单设备可用。
 * 数据结构按可迁移设计（id 用 UUID 风格），后续迁 Supabase 时只换存储层。
 */
const CW_BANK_KEY = 'teachtools_courseware_bank';
const CW_BANK_QUOTA = 3 * 1024 * 1024;      // 3MB 软上限，超出拒绝写入并提示

function cwBankLoad() {
  try {
    const raw = localStorage.getItem(CW_BANK_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return { categories: [], updatedAt: Date.now() };
}

function cwBankSave(bank) {
  const str = JSON.stringify(bank);
  if (str.length > CW_BANK_QUOTA) {
    alert('题库空间不足（已接近浏览器 5MB 上限）。\n请删掉一些图片题后再试，本次改动未保存。');
    return false;
  }
  try {
    bank.updatedAt = Date.now();
    localStorage.setItem(CW_BANK_KEY, JSON.stringify(bank));
    return true;
  } catch (e) {
    alert('保存题库失败：' + (e.message || '可能是浏览器存储空间不足'));
    return false;
  }
}

/** 把导入的题目存进题库（category 不存在则新建） */
function cwBankAdd(items, categoryName) {
  const bank = cwBankLoad();
  const catName = categoryName ||
    (CW.deck && CW.deck.meta.lang === 'cpp' ? 'C++ 语法' : 'Python 入门');
  let cat = bank.categories.find(c => c.name === catName);
  if (!cat) { cat = { id: 'cat-' + Date.now(), name: catName, questions: [] }; bank.categories.push(cat); }

  items.forEach(q => {
    cat.questions.push({
      id: 'q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      text: q.text, imageData: q.imageData || null,
      lang: (CW.deck && CW.deck.meta.lang) || 'python',
      difficulty: q.difficulty || '', tags: q.tag ? [q.tag] : [],
      source: q.imageData ? 'image' : 'paste', createdAt: Date.now()
    });
  });
  return cwBankSave(bank);
}

/** 按关键词搜索（图片题没有文字，搜不到，只能浏览） */
function cwBankSearch(keyword) {
  const bank = cwBankLoad();
  const kw = String(keyword || '').trim().toLowerCase();
  const out = [];
  bank.categories.forEach(c => c.questions.forEach(q => {
    if (!kw || (q.text || '').toLowerCase().includes(kw) || (q.tags || []).some(t => t.toLowerCase().includes(kw)))
      out.push({ ...q, category: c.name });
  }));
  return out;
}
```

- [ ] **步骤 2：实现草稿存取**

```js
const CW_DRAFT_KEY = 'teachtools_courseware_drafts';

function cwSaveDraft(deck) {
  if (!deck || deck.id === 'demo-python-loop') return;      // 演示课件不入库
  let all = cwLoadDrafts();
  const i = all.findIndex(d => d.id === deck.id);
  deck.updatedAt = Date.now();
  if (i >= 0) all[i] = deck; else all.push(deck);
  try { localStorage.setItem(CW_DRAFT_KEY, JSON.stringify(all)); return true; }
  catch (e) { console.warn('草稿保存失败', e); return false; }
}

function cwLoadDrafts() {
  try { return JSON.parse(localStorage.getItem(CW_DRAFT_KEY)) || []; } catch (_) { return []; }
}
```

- [ ] **步骤 3：接通「存入题库」勾选**

在 `cwConfirmImport` 的文本题分支里（`_cwConfirmImportOrig` 内），在设置完 `page.questions` 后加：

```js
  if (document.getElementById('cwSaveToBank').checked) {
    cwBankAdd(sel.map(q => ({ text: q.text, difficulty: q.difficulty, tag: q.tag })));
  }
```

- [ ] **步骤 4：脚本引用与 Commit**

在 `index.html` 脚本区 `app.js` 之前追加：

```html
  <script src="js/importer.js"></script>
  <script src="js/bank.js"></script>
  <script src="js/storage.js"></script>
```

```bash
git add tools/courseware/
git commit -m "feat(courseware): M3 完成——localStorage 题库与草稿存取"
```

---

# 最终验收（M3 之后）

- [ ] 打开 `test.html` → 「通过 21 / 失败 0」
- [ ] 端到端：填 5 个字段 → 出大纲 → 改大纲 → 生成内容 → 改一页内容 → 导出 pptx → WPS 打开核对
- [ ] 三种导入各走一遍：粘贴（有编号 / 无编号）、Excel（两种列顺序，第二次应自动识别列）、图片（1 张 / 3 张）
- [ ] 存入题库后，新建一份课件，确认能搜到上一份存的题
- [ ] 故意断网后再生成，确认单页失败时其余页不受影响，且失败的页能单独重试
- [ ] 换浏览器打开，确认题库和草稿为空（验证 localStorage 限制符合预期，UI 上应有相应提示）
- [ ] `git push` 触发 Vercel 部署后，线上访问 `https://www.bailukuan.bond/tools/courseware/` 确认可用
