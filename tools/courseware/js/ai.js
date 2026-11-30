/**
 * 课件生成器 - AI 接入（直接复用评语助手的 AIConfig / AIClient）
 * 配置存于 localStorage key=teachtools_ai_config，老师配一次两边通用
 */

/**
 * 平台默认 AI 配置（走服务端代理，密钥不暴露在前端）。
 * 前端只调用同源 /api/ai-proxy，由该函数在服务端携带密钥访问智谱。
 * 密钥来自服务端环境变量 PLATFORM_AI_API_KEY（在 Vercel 后台配置）。
 */
const CW_PLATFORM_AI_DEFAULT = {
  viaProxy: true,
  proxyUrl: '/api/ai-proxy',
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  model: 'glm-4.7-flash'
};

const CW_AI = {
  STORAGE_KEY: 'teachtools_ai_config',

  /**
   * 配置与课后评语助手共用一份（key 相同），
   * 但「课件生成要求」用独立字段 cwExtraRules，避免两边互相干扰
   */
  FIELD_EXTRA: 'cwExtraRules',

  getConfig() {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return null;
  },

  /** 老师对课件生成内容的额外硬性要求 */
  getExtraRules() {
    const cfg = this.getConfig();
    return (cfg && cfg[this.FIELD_EXTRA]) ? String(cfg[this.FIELD_EXTRA]).trim() : '';
  },

  /**
   * 获取实际生效的 AI 配置：
   * - 若用户选择「平台默认」且平台配置已填好，返回平台配置（仍保留 cwExtraRules）
   * - 否则返回用户自定义配置
   */
  getEffectiveConfig() {
    const cfg = this.getConfig() || {};
    const pd = CW_PLATFORM_AI_DEFAULT;
    if (cfg.usePlatformAI !== false && pd.viaProxy && pd.proxyUrl && pd.model) {
      return {
        viaProxy: true,
        proxyUrl: pd.proxyUrl,
        baseUrl: pd.baseUrl,
        model: pd.model,
        [this.FIELD_EXTRA]: cfg[this.FIELD_EXTRA] || '',
        usePlatformAI: true
      };
    }
    return cfg;
  },

  isConfigured() {
    const cfg = this.getEffectiveConfig();
    if (cfg && cfg.viaProxy) return !!(cfg.proxyUrl && cfg.model);
    return !!(cfg && cfg.baseUrl && cfg.apiKey && cfg.model);
  },

  async chat(messages, opts) {
    const cfg = this.getEffectiveConfig();
    if (cfg && cfg.viaProxy) {
      return await this._chatViaProxy(cfg, messages, opts);
    }
    if (!cfg || !cfg.baseUrl || !cfg.apiKey || !cfg.model) {
      throw new Error('AI 尚未配置。请点击工具栏「AI 设置」填写接口地址、密钥、模型');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), (opts && opts.timeoutMs) || 45000);

    const body = {
      model: cfg.model,
      messages,
      temperature: (opts && opts.temperature) || 0.7
    };
    // 智谱 GLM 默认开启动态思考，课件逐页生成本来就慢，关掉可明显提速
    if (/bigmodel\.cn/i.test(cfg.baseUrl)) body.thinking = { type: 'disabled' };

    try {
      const resp = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + cfg.apiKey
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        const msg = err.error?.message || err.message || '';
        if (resp.status === 401) throw new Error('API 密钥无效（401）');
        if (resp.status === 429) throw new Error('请求频率超限（429）');
        if (resp.status === 404) throw new Error('接口或模型不存在（404）');
        throw new Error(`AI 请求失败（${resp.status}）：${msg}`);
      }
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error('AI 返回内容为空');
      return text;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('请求超时');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  },

  /** 从 AI 回复中提取 JSON（兼容 ```json ... ``` 包裹） */
  extractJson(text) {
    const m = String(text).match(/```(?:json)?\s*([\s\S]*?)```/);
    if (m) return m[1].trim();
    return String(text).trim();
  },

  /**
   * 合并式保存：只覆盖传入的字段。
   * 注意不能整体覆盖——评语助手的 extraRules / sampleComment 存在同一个 key 里，
   * 全量覆盖会把老师在那边填的内容清空。
   */
  saveConfig(cfg) {
    const cur = this.getConfig() || {};
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify({ ...cur, ...cfg }));
  },

  /** 平台代理模式：经同源 /api/ai-proxy 访问，密钥由服务端保管 */
  async _chatViaProxy(cfg, messages, opts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), (opts && opts.timeoutMs) || 45000);
    const body = {
      model: cfg.model,
      messages,
      temperature: (opts && opts.temperature) || 0.7
    };
    try {
      const resp = await fetch(cfg.proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        const msg = err.error?.message || err.message || '';
        if (resp.status === 401) throw new Error('平台 AI 未授权（401），请联系管理员');
        if (resp.status === 500) throw new Error('服务端未配置密钥（500），请在 Vercel 后台添加 PLATFORM_AI_API_KEY');
        if (resp.status === 404) throw new Error('代理接口不存在（404），请确认部署包含 /api/ai-proxy');
        throw new Error(`AI 请求失败（${resp.status}）：${msg}`);
      }
      const data = await resp.json();
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error('AI 返回内容为空');
      return text;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('请求超时');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
};