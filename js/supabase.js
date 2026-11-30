/* ========================================
   Supabase 配置文件
   ========================================
   使用说明：
   1. 注册 Supabase 账号并创建项目
   2. 在项目设置中找到 API URL 和 anon key
   3. 填到下面两个变量里
   ======================================== */

// ========== 请填入你的 Supabase 配置 ==========
const SUPABASE_URL = 'https://yvxkcfxzpyevocsngaie.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_4CCl_FzMhNbGIHICG81cAw_J-KhFllm';
// ==============================================

// 初始化 Supabase 客户端（通过 CDN 加载的 supabase-js）
let _supabase = null;
let _warned = false;

function getSupabase() {
  if (!_supabase) {
    // 未配置 Supabase → 静默返回 null（访客模式）
    if (!isSupabaseConfigured()) return null;
    // 已配置但 CDN 没加载 → 只警告一次
    if (typeof supabase === 'undefined') {
      if (!_warned) {
        console.error('Supabase 库未加载，请在 index.html 中添加 CDN：<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>');
        _warned = true;
      }
      return null;
    }
    _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return _supabase;
}

// 检查是否已配置 Supabase
function isSupabaseConfigured() {
  return SUPABASE_URL !== 'https://your-project.supabase.co' &&
         SUPABASE_ANON_KEY !== 'your-anon-key-here';
}
