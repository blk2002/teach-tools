/**
 * 课后评语助手 - 登录状态检查组件
 * 
 * 复用项目 js/auth.js 提供的 getCurrentUser() / requireLogin()
 * （supabase.js 未配置时自动降级为访客模式，与项目行为一致）
 */

const LOGIN_URL = '../../login.html';

// 导出管理对象
const commentAuth = {
  user: null,
  authLevel: 'guest',
  isLoggedIn: false,

  /**
   * 初始化认证检查
   */
  async init() {
    // 优先用项目 requireLogin（能区分 approved / pending / rejected / guest）
    if (typeof requireLogin === 'function') {
      try {
        const r = await requireLogin();
        this.user = r.user || null;
        this.authLevel = r.authLevel || 'guest';
        // pending / rejected 也算「已登录」（与项目「永不踢人」策略一致），
        // 但完整数据功能只对 approved / admin 开放
        this.isLoggedIn = r.ok && r.mode === 'authed' &&
          (r.authLevel === 'approved' || r.authLevel === 'admin');
        return this;
      } catch (e) {
        console.warn('requireLogin 失败，降级为访客模式:', e);
      }
    }

    // 兜底：直接查用户
    if (typeof getCurrentUser === 'function') {
      this.user = await getCurrentUser();
      this.isLoggedIn = !!this.user;
    }
    return this;
  },

  /**
   * 是否已登录（approved / admin）
   */
  isAuthenticated() {
    return this.isLoggedIn;
  },

  /**
   * 获取用户信息
   */
  getUser() {
    return this.user;
  },

  /**
   * 获取权限级别（approved / pending / rejected / guest / admin）
   */
  getAuthLevel() {
    return this.authLevel;
  },

  /**
   * 退出登录（顶部导航「退出」由项目 app.js 处理，此处备用）
   */
  async logout() {
    if (typeof getSupabase === 'function') {
      const sb = getSupabase();
      if (sb && sb.auth) {
        try {
          await sb.auth.signOut();
        } catch (e) {
          console.error('退出失败:', e);
        }
      }
    }
    window.location.reload();
  },

  /**
   * 要求登录（未登录时提示并跳转登录页）
   */
  requireAuth(message = '请先登录') {
    if (!this.isLoggedIn) {
      if (confirm(`${message}，是否前往登录？`)) {
        window.location.href = LOGIN_URL;
      }
      return false;
    }
    return true;
  }
};

// 导出到全局
window.commentAuth = commentAuth;
