/**
 * 把一页渲染成 HTML，塞进 .cw-stage（16:9 容器，内部用百分比绝对定位）
 * 字体/卡片圆角/封面装饰都从主题派生，切换主题会联动整套视觉
 */
function cwRenderPageHtml(page, themeName) {
  const theme = CW_THEMES[themeName] || CW_THEMES[CW_DEFAULT_THEME];
  const def = CW_LAYOUTS[page.type];
  const els = cwLayoutElements(cwGetElements(page), page, def.startY);
  const radius = theme.radius || 6;

  const parts = els.map(el => {
    const value = cwGetField(page, el.role);
    if (el.style === 'image') return cwHtmlImage(value, el.box, theme);

    const st = CW_STYLES[el.style];
    const pos = `left:${el.box.x}%;top:${el.box.y}%;width:${el.box.w}%;height:${el.box.h}%`;
    const fontFamily = `"${cwFontOf(theme, st.fontRole || 'body')}",sans-serif`;

    // 代码块 / 运行结果块：统一走 IDE 窗口样式（顶部标签栏 + 深色正文）
    // 标签分别为「demo.py」与「运行结果」，让两块一眼可辨，不再糊在一起
    if (st.window && (st.code || st.terminal)) {
      const lang = page.language || (page.meta && page.meta.lang) || 'python';
      const tokens = cwTokenize(value, lang);
      const body = tokens.map(t =>
        t.type === 'space' ? cwEscapeHtml(t.text)
                           : `<span class="cw-t-${t.type}">${cwEscapeHtml(t.text)}</span>`
      ).join('');
      const codeFont = `"${theme.codeFace || 'Consolas'}","Courier New", monospace`;
      const barCls = st.terminal ? 'cw-code-bar cw-out-bar' : 'cw-code-bar';
      const label = st.terminal ? '运行结果' : `demo.${lang === 'cpp' ? 'cpp' : 'py'}`;
      // 字号按行数/行宽自适应：放不下的长代码会被裁掉，这里先缩到放得下
      const fit = cwFitCodeFont(value, el.box, st.pptx.fontSize);
      return `<div class="cw-el ${st.html}" style="${pos};font-family:${codeFont};font-size:calc(var(--cw-scale) * ${fit}px)">
        <div class="${barCls}"><span class="cw-dot cw-dot-r"></span><span class="cw-dot cw-dot-y"></span><span class="cw-dot cw-dot-g"></span><span class="cw-code-lang">${label}</span></div>
        <div class="cw-code-body">${body}</div>
      </div>`;
    }

    // 卡片样式根据 theme.cardStyle 区分 filled / outlined / shadow
    let extraStyle = `font-family:${fontFamily};border-radius:${radius}px;`;
    if (st.card && theme.cardStyle === 'shadow') {
      extraStyle += `background:#fff;box-shadow:0 2px 6px rgba(15,23,42,.08);`;
    } else if (st.card && theme.cardStyle === 'outlined') {
      extraStyle += `background:transparent;border:0.5px solid #${theme.muted};`;
    }

    return `<div class="cw-el ${st.html}" style="${pos};${extraStyle}">${cwHtmlValue(value, st, page.meta, theme)}</div>`;
  });

  const bg = def.fill === 'primary'
    ? `background:#${theme.primary}`
    : `background:#${theme.bg}`;

  // 封面装饰：根据 theme.deco 输出不同元素
  let deco = '';
  if (def.fill === 'primary') {
    deco = cwCoverDeco(theme);
  }

  return `<div class="cw-page" style="${bg};font-family:'${cwFontOf(theme, 'title')}',sans-serif;position:absolute;inset:0">${deco}${parts.join('')}</div>`;
}

/** 封面装饰：根据主题 deco 输出 sidebar/topline/bullet 三种风格 */
function cwCoverDeco(theme) {
  const a = theme.accent;
  if (theme.deco === 'sidebar') {
    return `<div class="cw-deco cw-deco-sidebar" style="left:0;top:0;bottom:0;width:6px;background:#${a}"></div>`;
  }
  if (theme.deco === 'topline') {
    return `<div class="cw-deco cw-deco-topline" style="left:6%;top:18%;right:6%;height:1px;background:#${theme.muted};opacity:.4"></div>
            <div class="cw-deco cw-deco-topline2" style="left:6%;bottom:18%;right:6%;height:1px;background:#${theme.muted};opacity:.4"></div>`;
  }
  // bullet：标题前大圆点 + 右下小圆
  return `<div class="cw-deco cw-deco-bullet" style="left:8%;top:50%;width:18px;height:18px;border-radius:50%;background:#${a};transform:translateY(-50%)"></div>
          <div class="cw-deco cw-deco-bullet2" style="right:10%;bottom:14%;width:80px;height:80px;border-radius:50%;background:#${a};opacity:.12"></div>`;
}

function cwHtmlValue(value, st, meta, theme) {
  if (cwIsEmpty(value)) return '';
  if (st.list) {
    const arr = Array.isArray(value) ? value : [value];
    const marker = st.list === 'num' ? 'num' : (st.list === '•' ? 'dot' : (st.list === 'emoji' ? 'emoji' : 'dot'));
    const a = theme.accent;
    return arr.map((t, i) => {
      const text = (t && typeof t === 'object' && t.text !== undefined) ? t.text : t;
      const mk = marker === 'num' ? (i + 1) : (marker === 'dot' ? '' : st.list);
      return `<div class="cw-card"><span class="cw-card-mark cw-card-mark-${marker}" style="background:#${a}">${mk}</span><span class="cw-card-text">${cwEscapeHtml(text)}</span></div>`;
    }).join('');
  }
  if (st.code) {
    const lang = (meta && meta.lang) || 'python';
    return cwTokenize(value, lang).map(t =>
      t.type === 'space' ? cwEscapeHtml(t.text)
                         : `<span class="cw-t-${t.type}">${cwEscapeHtml(t.text)}</span>`
    ).join('');
  }
  return cwEscapeHtml(String(value)).replace(/\n/g, '<br>');
}

function cwHtmlImage(dataUrl, box, theme) {
  if (!dataUrl) return `<div class="cw-el cw-s-img-empty" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%">（无图片）</div>`;
  return `<div class="cw-el" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%">
    <img src="${dataUrl}" style="width:100%;height:100%;object-fit:contain"></div>`;
}

function cwEscapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}