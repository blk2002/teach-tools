/* 全站加载动画控制器
 * - 页面 <body> 开头放置 #pageLoader 遮罩（结构见各页面 HTML）
 * - 样式已在 css/style.css 中定义（.page-loader 系列）
 * - 这里只负责：页面就绪后淡出遮罩并移除，并保证动画至少展示一小段时间
 */
(function () {
  'use strict';

  var MIN_SHOW = 600; // 加载动画至少展示 600ms，避免一闪而过
  var start = Date.now();

  function hide() {
    var el = document.getElementById('pageLoader');
    if (!el || el.classList.contains('is-hidden')) return;
    var wait = Math.max(0, MIN_SHOW - (Date.now() - start));
    setTimeout(function () {
      el.classList.add('is-hidden');
      // 与 CSS transition 时长一致后移除节点
      setTimeout(function () {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      }, 500);
    }, wait);
  }

  // DOM 解析完成即可认为"加载得差不多了"（首屏结构 + 同步 CSS 已就绪）
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hide);
  } else {
    hide();
  }

  // 双保险：load 事件与超时兜底，防止个别慢资源导致遮罩常驻
  window.addEventListener('load', hide);
  setTimeout(hide, 4000);
})();
