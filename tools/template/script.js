/* ========================================
   工具模板脚本
   在这个文件里写工具的逻辑
   ======================================== */

document.addEventListener('DOMContentLoaded', async () => {
  // ========== 1. 认证初始化：requireLogin 永远不踢人，教学工具始终可用 ==========
  let authResult = null;
  try {
    authResult = (typeof requireLogin === 'function') ? (await requireLogin()) : null;
  } catch (e) {
    console.error('[TT] requireLogin failed:', e);
    authResult = null;
  }
  const authLevel = (authResult && authResult.authLevel) || 'guest';
  const user      = (authResult && authResult.user) || null;
  const profile   = (authResult && authResult.profile) || null;

  // ========== 2. 渲染顶栏身份（renderIdentityByLevel 自动找 #pg_navuser / #pg_logout） ==========
  try {
    if (typeof renderIdentityByLevel === 'function') {
      renderIdentityByLevel(authLevel, user, profile);
    }
  } catch (e) { console.error('[TT] renderIdentityByLevel error:', e); }

  // ========== 3. 反馈按钮锁态（未登录/未审核 → 锁；已审核 → 解锁） ==========
  try {
    if (typeof lockFeedbackIfNotLoggedIn === 'function') {
      lockFeedbackIfNotLoggedIn(authLevel);
    }
  } catch (e) { console.error('[TT] lockFeedback error:', e); }

  // ========== 4. 反馈弹窗：选项视图 + 留言提交（app.js 提供） ==========
  try {
    if (typeof initFeedbackModalAnyPage === 'function') {
      initFeedbackModalAnyPage();
    }
  } catch (e) { console.error('[TT] initFeedbackModalAnyPage error:', e); }

  // ========== 5. 监听 Supabase 登录态变化（保持顶栏/锁态实时更新） ==========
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

  // ========== 7. 工具逻辑 ==========
  initTool();
});

// ========== 工具逻辑 ==========

function initTool() {
  console.log('工具已加载');
  // 在这里写你的工具逻辑
}
