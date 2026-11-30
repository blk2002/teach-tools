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
