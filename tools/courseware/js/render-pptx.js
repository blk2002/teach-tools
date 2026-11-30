/**
 * 把代码转成 PptxGenJS 的 runs（逐行构建）。
 *
 * 不能把 tokenizer 的结果直接逐个当 run 传进去：
 *   - PptxGenJS 会丢掉「纯空白」的 run → 缩进和词间空格全没了
 *   - 它也不把 \n 当换行 → 整段代码被压成一整行
 * 所以这里逐行处理：空白并入下一段有内容的 run，换行统一用 breakLine 表达。
 *
 * @param {string} value       代码或运行结果
 * @param {string} lang        语言（python / cpp）
 * @param {boolean} monochrome 运行结果块用单色（终端绿），不做语法着色
 */
function cwCodeRuns(value, lang, monochrome) {
  const lines = String(value == null ? '' : value).split('\n');
  const runs = [];
  lines.forEach((line, li) => {
    const tokens = cwTokenizeLine(line, lang);
    let pending = '';                     // 待并入的空白（缩进、词间空格）
    tokens.forEach(t => {
      if (t.type === 'space') { pending += t.text; return; }
      const color = monochrome ? '98C379' : (CW_CODE_COLORS[t.type] || CW_CODE_COLORS.plain);
      const last = runs[runs.length - 1];
      if (last && !last.options.breakLine && last.options.color === color && !pending) {
        last.text += t.text;              // 同色且没有待并入的空白 → 合并，减少 run 数
      } else {
        runs.push({ text: pending + t.text, options: { color } });
        pending = '';
      }
    });
    if (runs.length) runs[runs.length - 1].options.breakLine = true;
    // 空行要单独补一个不换行空格，否则这一行会被丢掉
    if (li < lines.length - 1 && line.trim() === '') {
      runs.push({ text: '\u00A0', options: { color: monochrome ? '98C379' : CW_CODE_COLORS.plain, breakLine: true } });
    }
  });
  return runs;
}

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
  if (def.fill === 'primary') cwPptxCoverDeco(slide, theme);

  cwLayoutElements(cwGetElements(page), page, def.startY).forEach(el => {
    const value = cwGetField(page, el.role);
    if (el.style === 'image') { cwPptxImage(slide, value, el.box); return; }
    const st = CW_STYLES[el.style];
    const box = cwBoxToInches(el.box);
    if (st.card) { cwPptxCards(slide, st, box, value, theme); return; }
    // 语言取页面自己的 language（生成时按 meta 写入），否则 C++ 课件会被当成 Python 着色
    cwPptxElement(slide, st, box, value, theme, { lang: page.language || (meta && meta.lang) || 'python' });
  });
}

/** 封面装饰：根据 theme.deco 输出 sidebar / topline / bullet */
function cwPptxCoverDeco(slide, theme) {
  if (theme.deco === 'sidebar') {
    // 左侧色条 + 底部细带
    slide.addShape('rect', { x: 0, y: 0, w: 0.5, h: CW_CANVAS.h, fill: { color: theme.accent }, line: { width: 0 } });
    slide.addShape('rect', { x: 0, y: CW_CANVAS.h - 0.3, w: CW_CANVAS.w, h: 0.3, fill: { color: theme.muted }, line: { width: 0 } });
  } else if (theme.deco === 'topline') {
    // 上下细线 + 居中小圆
    slide.addShape('rect', { x: 1.0, y: 1.2, w: CW_CANVAS.w - 2.0, h: 0.02, fill: { color: theme.muted, transparency: 50 }, line: { width: 0 } });
    slide.addShape('rect', { x: 1.0, y: CW_CANVAS.h - 1.4, w: CW_CANVAS.w - 2.0, h: 0.02, fill: { color: theme.muted, transparency: 50 }, line: { width: 0 } });
    slide.addShape('ellipse', { x: CW_CANVAS.w / 2 - 0.15, y: 0.45, w: 0.3, h: 0.3, fill: { color: theme.accent }, line: { width: 0 } });
  } else {
    // bullet：标题前圆点 + 右下大圆（半透明）
    slide.addShape('ellipse', { x: 1.0, y: CW_CANVAS.h / 2 - 0.15, w: 0.3, h: 0.3, fill: { color: theme.accent }, line: { width: 0 } });
    slide.addShape('ellipse', { x: CW_CANVAS.w - 2.5, y: CW_CANVAS.h - 2.5, w: 2.0, h: 2.0, fill: { color: theme.accent, transparency: 80 }, line: { width: 0 } });
  }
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

/** 主题卡片圆角（CSS 像素 → inches，PPT 1 inch ≈ 96 px，rectRadius 直接用 in） */
function cwPptxRadius(theme) {
  const r = theme.radius || 6;
  return Math.max(0.04, r / 96); // 6px ≈ 0.06in
}

function cwPptxElement(slide, st, box, value, theme, meta) {
  if (cwIsEmpty(value)) return;
  const fontFace = cwFontOf(theme, st.fontRole || 'body');
  const radius = cwPptxRadius(theme);

  // 面板底色（questionBox / tip）
  // 注意：panel / accentBar 定义在样式层（st.panel），不在 st.pptx 里，
  // 之前误读成 st.pptx.panel 导致导出后这些底色整个没画出来
  if (st.panel) {
    slide.addShape('roundRect', {
      x: box.x, y: box.y, w: box.w, h: box.h, rectRadius: radius,
      fill: { color: cwColorOf(theme, st.panel) }, line: { width: 0 }
    });
  }
  if (st.accentBar) {
    slide.addShape('rect', {
      x: box.x, y: box.y, w: 0.07, h: box.h,
      fill: { color: cwColorOf(theme, st.accentBar) }, line: { width: 0 }
    });
  }

  // 代码块 / 运行结果块：统一 IDE 窗口风格（顶部标签栏 + 深色正文）
  // 原来只有 code 走这条分支，导致 output 退化成「白底绿字」，导出后和代码糊在一起
  if (st.window && (st.code || st.terminal)) {
    const lang = (meta && meta.lang) || 'python';
    const headerH = Math.min(0.34, box.h * 0.18);
    const bodyY = box.y + headerH;
    const bodyH = box.h - headerH;
    // 标签栏：代码块标文件名，结果块标「运行结果」
    slide.addShape('rect', { x: box.x, y: box.y, w: box.w, h: headerH, fill: { color: '0F172A' }, line: { width: 0 } });
    slide.addText(st.terminal ? '运行结果' : ('demo.' + (lang === 'cpp' ? 'cpp' : 'py')), {
      x: box.x + 0.12, y: box.y, w: box.w - 0.24, h: headerH,
      fontSize: 9, color: st.terminal ? '98C379' : '94A3B8',
      align: 'left', valign: 'middle', fontFace: theme.codeFace
    });
    // 正文底色：结果块更深一档 + 左侧强调条，和代码块区分开
    slide.addShape('rect', { x: box.x, y: bodyY, w: box.w, h: bodyH, fill: { color: st.terminal ? '0F172A' : CW_CODE_BG }, line: { width: 0 } });
    if (st.terminal) {
      slide.addShape('rect', { x: box.x, y: bodyY, w: 0.05, h: bodyH, fill: { color: '98C379' }, line: { width: 0 } });
    }
    // 逐行构建 runs：空白并入相邻文本、换行用 breakLine 表达（见 cwCodeRuns 注释）
    const runs = cwCodeRuns(value, lang, st.terminal);
    // 字号按行数/行宽自适应：固定高度放不下的长代码会溢出形状、和下一块重叠
    const fit = cwFitCodeFont(value, { w: box.w / CW_CANVAS.w * 100, h: box.h / CW_CANVAS.h * 100 }, st.pptx.fontSize);
    slide.addText(runs, { x: box.x + 0.17, y: bodyY, w: box.w - 0.32, h: bodyH, fontSize: fit, fontFace: theme.codeFace, valign: 'top', align: 'left', inset: 0.1 });
    return;
  }

  // 列表（非卡片）：序号或项目符号 + 文本
  if (st.list) {
    const arr = Array.isArray(value) ? value : [value];
    const runs = [];
    arr.forEach((t, i) => {
      const text = (t && typeof t === 'object' && t.text !== undefined) ? t.text : t;
      const mark = st.list === 'num' ? `${i + 1}.  ` : (st.list === '•' ? '•  ' : st.list + '  ');
      runs.push({ text: mark, options: { color: st.list === 'num' ? theme.accent : cwColorOf(theme, st.pptx.color), bold: st.list === 'num' } });
      runs.push({ text: String(text), options: { color: cwColorOf(theme, st.pptx.color), breakLine: true } });
    });
    slide.addText(runs, {
      x: box.x, y: box.y, w: box.w, h: box.h,
      fontSize: st.pptx.fontSize, fontFace, valign: st.pptx.valign || 'top', align: st.pptx.align || 'left'
    });
    return;
  }

  slide.addText(String(value), {
    x: box.x + (st.panel ? 0.18 : 0), y: box.y,
    w: box.w - (st.panel ? 0.36 : 0), h: box.h,
    fontSize: st.pptx.fontSize, fontFace, color: cwColorOf(theme, st.pptx.color),
    bold: !!st.pptx.bold, align: st.pptx.align || 'left', valign: st.pptx.valign || 'top'
  });
}

/** 列表卡片渲染（目标 / 要点 / 题目） */
function cwPptxCards(slide, st, box, value, theme) {
  if (cwIsEmpty(value)) return;
  const arr = Array.isArray(value) ? value : [value];
  const n = arr.length;
  const gap = 0.14;
  const cardH = (box.h - gap * (n - 1)) / n;
  const radius = cwPptxRadius(theme);
  const badge = st.list === 'num' ? 'num' : (st.list === '•' ? 'dot' : 'emoji');
  const fontFace = cwFontOf(theme, st.fontRole || 'body');
  arr.forEach((t, i) => {
    const y = box.y + i * (cardH + gap);
    // 卡片底色根据主题卡片风格（注意 cwColorOf 的签名是 (theme, token)，参数别传反）
    let fillColor = cwColorOf(theme, 'softBg');
    let extraOpts = { line: { width: 0 } };
    if (theme.cardStyle === 'shadow') {
      fillColor = 'FFFFFF';
      extraOpts.shadow = { type: 'outer', color: '0F172A', opacity: 0.1, blur: 6, offset: 0, angle: 0 };
    } else if (theme.cardStyle === 'outlined') {
      fillColor = 'FFFFFF';
      extraOpts.line = { color: theme.muted, width: 0.5 };
    }
    slide.addShape('roundRect', {
      x: box.x, y, w: box.w, h: cardH, rectRadius: radius,
      fill: { color: fillColor }, ...extraOpts
    });
    // 左侧强调条
    slide.addShape('rect', { x: box.x, y, w: 0.08, h: cardH, fill: { color: theme.accent }, line: { width: 0 } });
    // 序号徽标
    const mk = badge === 'num' ? String(i + 1) : (badge === 'dot' ? '' : st.list);
    const cx = box.x + 0.22, cy = y + cardH / 2 - 0.16, cd = 0.32;
    if (badge !== 'dot') {
      slide.addShape('ellipse', { x: cx, y: cy, w: cd, h: cd, fill: { color: theme.accent }, line: { width: 0 } });
      slide.addText(mk, { x: cx, y: cy, w: cd, h: cd, fontSize: 12, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', fontFace: theme.bodyFace });
    }
    // 文本
    const tx = badge === 'dot' ? box.x + 0.22 : box.x + 0.66;
    const cardText = (t && typeof t === 'object' && t.text !== undefined) ? t.text : t;
    slide.addText(String(cardText), {
      x: tx, y, w: box.w - (tx - box.x) - 0.15, h: cardH,
      fontSize: st.pptx.fontSize, fontFace, color: cwColorOf(theme, 'text'),
      valign: 'middle', align: 'left'
    });
  });
}

function cwPptxImage(slide, dataUrl, box) {
  if (!dataUrl) return;
  const b = cwBoxToInches(box);
  slide.addImage({ data: dataUrl, x: b.x, y: b.y, w: b.w, h: b.h });
}