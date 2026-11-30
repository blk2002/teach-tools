/**
/ * 版式数据：一份数据，两套渲染器（HTML 预览 / PPTX 导出）
 * box 单位为百分比，渲染时按各自画布换算
 */
const CW_CANVAS = { w: 13.333, h: 7.5 };   // inches, 16:9

const CW_CODE_BG = '282C34';               // 代码区底色固定，不随主题变
const CW_DEFAULT_THEME = 'clean';

/**
 * 主题：每个主题是一套完整设计语言（配色 + 字体 + 圆角 + 卡片风格 + 装饰）
 * 切换主题会同时联动整套视觉，不只是换色。
 */
const CW_THEMES = {
  clean: {
    name: '简洁',
    primary: '1A4D8C',  accent: '2563EB',  accentDark: '185FA5',
    bg: 'FFFFFF', softBg: 'F2F6FB',
    text: '1C2530', muted: '6B7585',
    onPrimary: 'FFFFFF', onPrimaryMuted: 'C8D6E8',
    titleFace: '微软雅黑', bodyFace: '微软雅黑', codeFace: 'Consolas',
    radius: 6, cardStyle: 'filled', deco: 'sidebar'
  },
  warm: {
    name: '温暖',
    primary: '6B4423',  accent: 'B5651D',  accentDark: '854F0B',
    bg: 'F8F4EC', softBg: 'EFE6D6',
    text: '3D2817', muted: '8B6F4E',
    onPrimary: 'FFFFFF', onPrimaryMuted: 'E6D8C0',
    titleFace: '楷体', bodyFace: '楷体', codeFace: 'Consolas',
    radius: 10, cardStyle: 'filled', deco: 'topline'
  },
  modern: {
    name: '现代',
    primary: '534AB7',  accent: '7C3AED',  accentDark: '534AB7',
    bg: 'F5F6F8', softBg: 'FFFFFF',
    text: '0F172A', muted: '64748B',
    onPrimary: 'FFFFFF', onPrimaryMuted: 'CECBF6',
    titleFace: '微软雅黑', bodyFace: '微软雅黑', codeFace: 'Consolas',
    radius: 16, cardStyle: 'shadow', deco: 'bullet'
  }
};

/**
 * 命名样式表：每个 style 同时描述 HTML 类名和 PPTX 参数。
 * 颜色用 token（'text'/'muted'/'softBg'/'accent'/'onPrimary'...），渲染时从 theme 取值。
 * fontRole 决定渲染时用 titleFace/bodyFace/codeFace 哪个字体。
 */
const CW_STYLES = {
  h2:          { html:'cw-s-h2',     pptx:{ fontSize:30, bold:true,  color:'text',         valign:'top',    align:'left'  }, fontRole:'title', weight:700 },
  coverTitle:  { html:'cw-s-covt',   pptx:{ fontSize:52, bold:true,  color:'onPrimary',    valign:'middle', align:'center' }, fontRole:'title', weight:800 },
  coverSub:    { html:'cw-s-covs',   pptx:{ fontSize:22, bold:false, color:'onPrimaryMuted',valign:'top',    align:'center' }, fontRole:'title', weight:400 },
  coverMeta:   { html:'cw-s-covm',   pptx:{ fontSize:14, bold:false, color:'onPrimaryMuted',valign:'top',    align:'center' }, fontRole:'body' },
  code:        { html:'cw-s-code',   pptx:{ fontSize:15, bold:false, color:'plain',        valign:'top',    align:'left'   }, fontRole:'code', code:true, window:true },
  codeSmall:   { html:'cw-s-code-s', pptx:{ fontSize:12, bold:false, color:'plain',        valign:'top',    align:'left'   }, fontRole:'code', code:true, window:true },
  output:      { html:'cw-s-out',    pptx:{ fontSize:14, bold:false, color:'outText',      valign:'top',    align:'left'   }, fontRole:'code', terminal:true, window:true },
  pointList:   { html:'cw-s-pts',    pptx:{ fontSize:19, bold:false, color:'text',         valign:'middle', align:'left'   }, list:'dot', card:true,  fontRole:'body' },
  objList:     { html:'cw-s-objs',   pptx:{ fontSize:20, bold:false, color:'text',         valign:'middle', align:'left'   }, list:'num', card:true,  fontRole:'body' },
  questionBox: { html:'cw-s-qbox',   pptx:{ fontSize:24, bold:false, color:'text',         valign:'middle', align:'center' }, panel:'softBg', accentBar:'accent', fontRole:'body' },
  questionList:{ html:'cw-s-qlist',  pptx:{ fontSize:19, bold:false, color:'text',         valign:'middle', align:'left'   }, list:'num', card:true,  fontRole:'body' },
  itemList:    { html:'cw-s-items',  pptx:{ fontSize:19, bold:false, color:'text',         valign:'middle', align:'left'   }, list:'num', card:true,  fontRole:'body' },
  hint:        { html:'cw-s-hint',   pptx:{ fontSize:14, bold:false, color:'muted',        valign:'top',    align:'center' }, fontRole:'body' },
  tip:         { html:'cw-s-tip',    pptx:{ fontSize:14, bold:false, color:'tipText',      valign:'middle', align:'left'   }, panel:'tipBg', accentBar:'tipBar', fontRole:'body' }
};

/** 代码 token 配色（固定，不随主题） */
const CW_CODE_COLORS = {
  keyword:'E5A03D', string:'8FD18A', comment:'7D8796', func:'61AFEF', plain:'D7DAE0'
};

/** 行间距与默认顶部留白（百分比）
 *  默认 9%：标题从 9% 起，配合各行高让内容块大致垂直居中 */
const CW_GAP = 2;
const CW_START_Y = 9;

/**
 * 版式用「行式流布局」描述（row/h/x/w/optional/flex），见布局引擎。
 */
/* ==============================================================
   版式坐标约定（改坐标时请守着这几条，否则页面会失衡）
   - 内容栏统一 x:14 / w:72（左右各留 14%，内容居中收拢，不顶满）
   - 代码页整体略宽：x:12 / w:76（代码行更长，多给一点横向空间）
   - 短内容块（情境问题、提示语）再收一档：x:18 / w:64，视觉上更聚焦
   - 标题与同级内容栏同宽同 x，保证翻页时标题左边线对齐
   - startY + 各行高 + 行距 ≈ 92，让内容块在页面上大致垂直居中
   ============================================================== */
const CW_LAYOUTS = {
  /* 封面（fill=primary 整页主色，内容整体居中） */
  cover: {
    fill: 'primary', startY: 26,
    elements: [
      { role:'title',    row:0, h:26, x:14, w:72, style:'coverTitle' },
      { role:'subtitle', row:1, h:10, x:14, w:72, style:'coverSub'   },
      { role:'meta',     row:2, h:8,  x:14, w:72, style:'coverMeta'  }
    ]
  },

  /* 学习目标 */
  objectives: {
    elements: [
      { role:'title', row:0, h:10, x:14, w:72, style:'h2'      },
      { role:'items', row:1, h:72, x:14, w:72, style:'objList' }
    ]
  },

  /* 情境导入 */
  hook: {
    elements: [
      { role:'title',    row:0, h:10, x:14, w:72, style:'h2'          },
      { role:'question', row:1, h:59, x:18, w:64, style:'questionBox' },
      { role:'hint',     row:2, h:10, x:18, w:64, style:'hint'        }
    ]
  },

  /* 知识点讲解：左语法、右要点（同一 row 水平并排） */
  concept: {
    elements: [
      { role:'title',  row:0, h:10, x:14, w:72, style:'h2'        },
      { role:'syntax', row:1, h:70, x:14, w:33, style:'codeSmall' },
      { role:'points', row:1, h:70, x:51, w:35, style:'pointList' }
    ]
  },

  /* 代码演示 —— 两个 variant */
  code: {
    variants: {
      /* a：左讲右码 */
      a: [
        { role:'title',  row:0, h:10, x:12, w:76, style:'h2',                  },
        { role:'points', row:1, h:59, x:12, w:32, style:'pointList', optional:true },
        { role:'code',   row:1, h:59, x:48, w:40, style:'code',      flex:true     },
        { role:'tip',    row:2, h:10, x:12, w:76, style:'tip',       optional:true }
      ],
      /* b：上码下结果（默认）—— 代码与运行结果紧邻成一组，易错提示排到最外侧
         高度分配：代码 40% / 结果 19% / 提示 8%。标签栏+内边距会占掉约 46 个设计单位，
         所以结果块至少要 19% 才够放 2-3 行输出，否则字号会被压到 9px 下限。 */
      b: [
        { role:'title',  row:0, h:10, x:12, w:76, style:'h2',                 },
        { role:'code',   row:1, h:40, x:12, w:76, style:'code',   flex:true     },
        { role:'output', row:2, h:19, x:12, w:76, style:'output', optional:true },
        { role:'tip',    row:3, h:8,  x:12, w:76, style:'tip',    optional:true }
      ]
    },
    defaultVariant: 'b'
  },

  /* 练习题 */
  practice: {
    variants: {
      text: [
        { role:'title',     row:0, h:10, x:14, w:72, style:'h2'           },
        { role:'questions', row:1, h:72, x:14, w:72, style:'questionList' }
      ],
      image: [
        { role:'title',   row:0, h:10, x:14, w:72, style:'h2'    },
        { role:'image',   row:1, h:60, x:18, w:64, style:'image' },
        { role:'caption', row:2, h:9,  x:18, w:64, style:'hint'  }
      ]
    },
    defaultVariant: 'text'
  },

  /* 本节小结 */
  summary: {
    elements: [
      { role:'title',  row:0, h:10, x:14, w:72, style:'h2'       },
      { role:'points', row:1, h:72, x:14, w:72, style:'pointList'}
    ]
  },

  /* 课后作业 */
  homework: {
    elements: [
      { role:'title',  row:0, h:10, x:14, w:72, style:'h2'      },
      { role:'items',  row:1, h:60, x:14, w:72, style:'itemList'},
      { role:'submit', row:2, h:9,  x:14, w:72, style:'hint'    }
    ]
  }
};

/** 取主题实际字体名（用于 PPT fontFace / HTML inline） */
function cwFontOf(theme, role) {
  if (role === 'code') return theme.codeFace || 'Consolas';
  if (role === 'title') return theme.titleFace || '微软雅黑';
  return theme.bodyFace || theme.titleFace || '微软雅黑';
}

/**
 * 代码块字号自适应。
 *
 * 版式高度是固定的，代码行数一多就放不下：
 *   - 预览里会被 .cw-code-body 的 overflow:hidden 直接裁掉（右下角出现小三角）
 *   - 导出 PPT 时更糟，文字溢出形状、和下一块叠在一起，看起来就是「格式错乱」
 * 这里按「行数 + 最长行宽」反算一个放得下的字号，预览与 PPT 共用同一套计算，两边字号天然一致。
 *
 * 单位说明：设计画布 960×540，正好等于 PPT 的 960pt×540pt，
 * 所以算出来的数字既是 CSS 的 px、也是 PPT 的 pt。
 */
const CW_CODE_FONT = {
  max: 15,          // 上限，与 CW_STYLES.code 的 pptx.fontSize 一致
  min: 8,           // 下限：prompt 允许最多 12 行，8px 能保证这个行数也不被裁掉
  lineFactor: 1.5,  // 行高倍数，与 .cw-code-body 的 line-height 对齐
  charRatio: 0.58,  // 等宽字体单字符宽度 / 字号
  barH: 24,         // 顶部标签栏高度（略大于 CSS 实际值，留安全余量）
  padV: 22,         // 正文上下内边距合计（略大于 CSS 实际值）
  padH: 36          // 正文左右内边距合计
};

function cwFitCodeFont(value, box, maxSize) {
  const lines = String(value == null ? '' : value).split('\n');
  const lineCount = Math.max(1, lines.length);
  const maxChars = lines.reduce((m, l) => Math.max(m, l.length), 1);
  const bodyH = box.h / 100 * 540 - CW_CODE_FONT.barH - CW_CODE_FONT.padV;
  const bodyW = box.w / 100 * 960 - CW_CODE_FONT.padH;
  const byH = bodyH / (lineCount * CW_CODE_FONT.lineFactor);   // 竖向能容纳的字号
  const byW = bodyW / (maxChars * CW_CODE_FONT.charRatio);     // 横向不被截断的字号
  const size = Math.min(maxSize || CW_CODE_FONT.max, byH, byW);
  return Math.max(CW_CODE_FONT.min, Math.round(size * 10) / 10);
}

/** 取 token 解析后的颜色（用于 PPT 渲染） */
function cwColorOf(theme, token) {
  if (!token) return '000000';
  if (/^[0-9A-Fa-f]{6}$/.test(token)) return token;
  const map = {
    text: theme.text, muted: theme.muted, primary: theme.primary, accent: theme.accent,
    accentDark: theme.accentDark, softBg: theme.softBg, bg: theme.bg,
    onPrimary: theme.onPrimary, onPrimaryMuted: theme.onPrimaryMuted,
    tipBg: 'FFF8EC', tipText: '8A5A12', tipBar: 'E0A03C',
    outText: '98C379'
  };
  return map[token] || '000000';
}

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