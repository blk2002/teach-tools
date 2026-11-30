/**
 * 课后评语助手 - AI 生成接入
 * 
 * 方案：OpenAI 兼容接口（/chat/completions），支持自定义 Base URL / Key / 模型名，
 * 可对接 OpenAI、DeepSeek、通义千问、Kimi 或各类 OpenAI 兼容中转服务。
 * 配置保存在 localStorage（仅本机），静态站无需后端。
 * 
 * 依赖：无（原生 fetch）
 */

/**
 * 平台默认 AI 配置（走服务端代理，密钥不暴露在前端）。
 * 前端只调用同源 /api/ai-proxy，由该函数在服务端携带密钥访问智谱。
 * 密钥来自服务端环境变量 PLATFORM_AI_API_KEY（在 Vercel 后台配置），
 * 不要写进前端代码。
 */
const PLATFORM_AI_DEFAULT = {
  viaProxy: true,
  proxyUrl: '/api/ai-proxy',                              // 同源代理地址（浏览器调这个，看不到密钥）
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',       // 仅用于判断服务商，不直连
  model: 'glm-4.7-flash'
};

/** 常用服务商预设（选完只需填密钥，模型升级到当前主流版本） */
const AI_PROVIDERS = [
  { id: 'zhipu', name: '智谱 GLM（免费）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.7-flash', free: true },
  { id: 'zhipu-new', name: '智谱 GLM-5.3', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-5.3' },
  { id: 'zhipu-vision', name: '智谱 GLM-4.6V（视觉·免费）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.6v', free: true },
  { id: 'deepseek', name: 'DeepSeek V4', baseUrl: 'https://api.deepseek.com', model: 'deepseek-v4-flash' },
  { id: 'deepseek-pro', name: 'DeepSeek V4-Pro（旗舰）', baseUrl: 'https://api.deepseek.com', model: 'deepseek-v4-pro' },
  { id: 'kimi', name: 'Kimi K3（2.8T 旗舰）', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3' },
  { id: 'kimi-k2', name: 'Kimi K2.6（推荐·多模态）', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k2.6' },
  { id: 'qwen', name: '通义千问 Qwen3.8-Flash', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3.8-flash' },
  { id: 'qwen-max', name: '通义千问 Qwen3-Max', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3-max' },
  { id: 'qwen-free', name: '通义千问 Qwen3（编程·免费）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3-coder-flash', free: true },
  { id: 'openai', name: 'OpenAI GPT-5.6', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5.6-sol' },
  { id: 'openai-mini', name: 'OpenAI GPT-5-mini', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5-mini' }
];

/**
 * 「我的要求」可用的占位符。用户写规则时可用 {姓名} 之类指代学生信息，
 * 生成前会被替换成真实内容。
 */
const AI_VAR_HINT = '可用占位符：{姓名} {学段} {学科} {亮点} {成长} {目标}';

const AIConfig = (function () {
  const STORAGE_KEY = 'teachtools_ai_config';

  const DEFAULTS = {
    // 默认使用平台提供的 AI；false 则使用用户自己填的配置
    usePlatformAI: true,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    apiKey: '',
    model: 'glm-4.7-flash',
    // 默认模板版本号。升级面向家长的默认模板时递增，用于自动覆盖用户本地旧模板。
    templateVersion: 1,
    // 面向家长的默认「我的要求」。老师打开即可用，也可自行修改。
    extraRules: [
      '称呼用「{姓名}爸爸/妈妈」或「{姓名}家长」，语气亲切，像老师在和家长单独沟通。',
      '每段必须以「{姓名}」开头。',
      '第一段写孩子本节课的具体表现，必须结合「{亮点}」和「{学科}」内容，用真实行为表扬，不用「很棒」「很聪明」这类空泛词。',
      '第二段给出一个温和、可操作的成长建议，用「我们可以一起……」或「下次试着……」的句式，不使用「粗心」「不认真」「差」「弱」等负面词。',
      '第三段给家长一句在家就能做的具体陪伴建议，30字以内。',
      '全文不超过120字，分3段。'
    ].join('\n'),
    // 面向家长的默认范文。AI 会模仿它的称呼、语气和节奏。
    sampleComment: '{姓名}爸爸/妈妈您好，今天这节{学科}课上，{姓名}表现得特别投入。{亮点}，老师看到{姓名}对{学科}内容有自己的思考，特别棒。接下来我们可以一起鼓励{姓名}{成长}，只要多练习几次，会越来越顺。回家后您可以请{姓名}当小老师，把今天的{目标}讲给您听，这样能帮TA巩固得更好。'
  };

  function get() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        const cfg = { ...DEFAULTS, ...saved };
        // 默认模板升级时自动覆盖 extraRules / sampleComment，避免用户一直停留在旧模板
        if ((cfg.templateVersion || 0) < DEFAULTS.templateVersion) {
          cfg.extraRules = DEFAULTS.extraRules;
          cfg.sampleComment = DEFAULTS.sampleComment;
          cfg.templateVersion = DEFAULTS.templateVersion;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
        }
        return cfg;
      }
    } catch (e) { /* ignore */ }
    return { ...DEFAULTS };
  }

  function save(cfg) {
    const merged = { ...get(), ...cfg };
    // baseUrl 去尾部斜杠，统一格式
    merged.baseUrl = String(merged.baseUrl || '').trim().replace(/\/+$/, '');
    merged.apiKey = String(merged.apiKey || '').trim();
    merged.model = String(merged.model || '').trim();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  }

  function clear() {
    localStorage.removeItem(STORAGE_KEY);
  }

  /**
   * 获取实际生效的 AI 配置：
   * - 若用户选择「平台默认」且平台配置已填好，返回平台配置（仍保留 extraRules/sampleComment）
   * - 否则返回用户自定义配置
   */
  function getEffectiveConfig() {
    const cfg = get();
    const pd = PLATFORM_AI_DEFAULT;
    // 平台模式：经服务端代理访问，前端不持有密钥
    if (cfg.usePlatformAI !== false && pd.viaProxy && pd.proxyUrl && pd.model) {
      return {
        viaProxy: true,
        proxyUrl: pd.proxyUrl,
        baseUrl: pd.baseUrl,
        model: pd.model,
        extraRules: cfg.extraRules || '',
        sampleComment: cfg.sampleComment || '',
        usePlatformAI: true
      };
    }
    return cfg;
  }

  function isConfigured() {
    const cfg = getEffectiveConfig();
    if (cfg.viaProxy) return !!(cfg.proxyUrl && cfg.model);
    return !!(cfg.baseUrl && cfg.apiKey && cfg.model);
  }

  return { get, save, clear, isConfigured, DEFAULTS, PLATFORM_AI_DEFAULT, getEffectiveConfig };
})();

const AIClient = (function () {

  const STYLE_GUIDE = {
    kindergarten: '面向家长，称呼「{姓名}家长」，用词简单、亲切、活泼，像老师和家长聊孩子在园的表现。',
    'primary-low': '面向家长，称呼「{姓名}爸爸/妈妈」或「{姓名}家长」，温暖鼓励，像老师在和家长单独沟通，具体指出孩子做得好的地方。',
    'primary-high': '面向家长，称呼「{姓名}家长」，亲切肯定之余适度提出挑战，开始引入「方法」「习惯」等概念，给家长具体陪伴建议。',
    junior: '面向家长，称呼「{姓名}家长」，理性、建设性，可直接说明学科优势和改进方向，给出家长在家督促的具体方法。',
    senior: '面向家长，称呼「{姓名}家长」，简洁、高效、目标导向，强调学习策略与效率，尊重学生自主性，给出家庭支持建议。'
  };

  const AUDIENCE_NAMES = {
    kindergarten: '幼儿园',
    'primary-low': '小学低年级（1-3年级）',
    'primary-high': '小学高年级（4-6年级）',
    junior: '初中（7-9年级）',
    senior: '高中（10-12年级）'
  };
  const SUBJECT_NAMES = {
    math: '数学', chinese: '语文', english: '英语', coding: '少儿编程', science: '科学',
    art: '美术', music: '音乐', pe: '体育', robot: '乐高/机器人', chess: '围棋/棋类', general: '综合'
  };

  /** 亮点分类（闪光帽），growth 之外均为亮点 */
  const HIGHLIGHT_CATS = ['performance', 'ability', 'habit', 'attitude', 'personality', 'progress'];

  /**
   * 基础对话调用（OpenAI 兼容）
   * @param {Array<{role,content}>} messages
   */
  async function chat(messages, { temperature = 0.8, timeoutMs = 45000 } = {}) {
    const cfg = AIConfig.getEffectiveConfig();
    if (cfg.viaProxy) {
      return await chatViaProxy(cfg, messages, { temperature, timeoutMs });
    }
    if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) {
      throw new Error('AI 尚未配置，请先在「AI 设置」中填写接口地址与密钥');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const body = { model: cfg.model, messages, temperature };
    if (/bigmodel\.cn/i.test(cfg.baseUrl)) {
      body.thinking = { type: 'disabled' };
    }

    let resp;
    try {
      resp = await fetch(cfg.baseUrl + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + cfg.apiKey
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('请求超时，请检查网络或稍后重试');
      throw new Error('网络请求失败：' + (e.message || '无法连接到 AI 服务'));
    } finally {
      clearTimeout(timer);
    }

    if (!resp.ok) {
      let detail = '';
      try {
        const err = await resp.json();
        detail = err.error?.message || err.message || '';
      } catch (_) { /* 忽略解析失败 */ }
      // 常见错误友好化
      if (resp.status === 401) throw new Error('API 密钥无效（401），请检查 AI 设置中的密钥');
      if (resp.status === 403) throw new Error('无访问权限（403），请确认账户可用或密钥有该模型权限');
      if (resp.status === 429) throw new Error('请求频率超限（429），请稍后重试');
      if (resp.status === 404) throw new Error('接口或模型不存在（404），请检查接口地址与模型名');
      throw new Error(`AI 请求失败（${resp.status}）${detail ? '：' + detail : ''}`);
    }

    const data = await resp.json();
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('AI 返回内容为空，请重试');
    return text;
  }

  /**
   * 平台代理模式：前端只调用同源 /api/ai-proxy，由服务端携带密钥访问智谱。
   * 前端不持有任何密钥，避免泄露。
   */
  async function chatViaProxy(cfg, messages, { temperature, timeoutMs }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const body = { model: cfg.model, messages, temperature };
    // thinking 由服务端代理统一关闭，这里不再加

    let resp;
    try {
      resp = await fetch(cfg.proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('请求超时，请检查网络或稍后重试');
      throw new Error('网络请求失败：' + (e.message || '无法连接到 AI 服务（/api/ai-proxy）'));
    } finally {
      clearTimeout(timer);
    }

    if (!resp.ok) {
      let detail = '';
      try {
        const err = await resp.json();
        detail = err.error?.message || err.message || (typeof err === 'string' ? err : '');
      } catch (_) { /* 忽略解析失败 */ }
      if (resp.status === 401) throw new Error('平台 AI 未授权（401），可能是服务端密钥未配置，请联系管理员');
      if (resp.status === 403) throw new Error('平台 AI 无访问权限（403），请联系管理员');
      if (resp.status === 404) throw new Error('代理接口不存在（404），请确认部署包含 /api/ai-proxy');
      if (resp.status === 500) throw new Error('服务端未配置密钥（500），请联系管理员在 Vercel 后台添加 PLATFORM_AI_API_KEY');
      throw new Error(`AI 请求失败（${resp.status}）${detail ? '：' + detail : ''}`);
    }

    const data = await resp.json();
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('AI 返回内容为空，请重试');
    return text;
  }

  /**
   * 把用户写的 {姓名} 之类占位符替换成真实内容
   * @param {string} text
   * @param {Object} vars 键为占位符原文（含花括号）
   */
  function fillVars(text, vars) {
    return String(text || '').replace(/\{(姓名|学段|学科|亮点|成长|目标)\}/g, (m, k) => {
      const v = vars['{' + k + '}'];
      return v === undefined || v === '' ? m : v;
    });
  }

  /**
   * 构建单条评语生成的 messages
   * @param {Object} ctx { studentName, audience, subject, tags:[{name,category}], goal, extraRules?, sampleComment? }
   *                     extraRules / sampleComment 不传时自动读取 AIConfig 中保存的值
   */
  function buildCommentMessages(ctx) {
    const tags = ctx.tags || [];
    const highlight = tags.filter(t => HIGHLIGHT_CATS.includes(t.category)).map(t => t.name);
    const growth = tags.filter(t => t.category === 'growth').map(t => t.name);
    const goal = (ctx.goal || '').trim() || '（未提供，请围绕课堂内容写一句目标相关描述）';

    const vars = {
      '{姓名}': ctx.studentName || '',
      '{学段}': AUDIENCE_NAMES[ctx.audience] || '小学',
      '{学科}': SUBJECT_NAMES[ctx.subject] || '综合',
      '{亮点}': highlight.join('、') || '（未选）',
      '{成长}': growth.join('、') || '（未选）',
      '{目标}': goal
    };

    const styleForAudience = fillVars(
      STYLE_GUIDE[ctx.audience] || STYLE_GUIDE['primary-low'],
      vars
    );

    const systemLines = [
      '你是一位经验丰富、善于与家长沟通的教培机构老师，擅长为家长写学生的课后评语。',
      '请根据提供的信息，为' + ctx.studentName + '写一段面向家长的课后评语。要求：',
      '1. 只输出评语正文，不要任何解释、引号、前缀或标记；',
      '2. 这段评语面向家长，称呼亲切自然，像老师亲笔给家长写的反馈；',
      '3. ' + styleForAudience,
      '4. 采用「先肯定亮点、再给成长建议、最后给家长陪伴建议」的结构：先具体表扬孩子的优点，再委婉地给出一个可提升的方向，最后给家长一句在家就能做的具体建议；',
      '5. 语气委婉正面，不使用「粗心」「差」「弱」「不认真」「畏难」等直白负面词；',
      '6. 长度 80~150 字，分成 2~4 行更易读。'
    ];

    // 用户自定义要求：优先级最高，放在最后并明确「与前面冲突时以此为准」
    const cfg = AIConfig.getEffectiveConfig();
    const extraRules = ctx.extraRules !== undefined ? ctx.extraRules : (cfg.extraRules || '');
    if (String(extraRules).trim()) {
      systemLines.push(
        '',
        '【老师的额外要求】以下要求优先级最高，与上面任何一条冲突时，一律以下面为准：',
        fillVars(String(extraRules).trim(), vars)
      );
    }

    let system = systemLines.join('\n');

    // 范文示例：few-shot，让 AI 照着语气/句式/长度写，比描述规则更管用
    const sample = ctx.sampleComment !== undefined ? ctx.sampleComment : (cfg.sampleComment || '');
    if (String(sample).trim()) {
      system += '\n\n【参考范文】下面这位老师写的一段评语，请严格模仿它的语气、句式节奏和长度风格来写（内容另写，不要照抄）：\n---\n' +
        fillVars(String(sample).trim(), vars) + '\n---';
    }

    const user = [
      `学生姓名：${ctx.studentName}`,
      `学段：${AUDIENCE_NAMES[ctx.audience] || '小学'}`,
      `学科：${SUBJECT_NAMES[ctx.subject] || '综合'}`,
      `亮点（表扬的依据）：${highlight.join('、') || '（未选，可自由发挥）'}`,
      `成长机会（委婉的下一步方向）：${growth.join('、') || '（未选，可不写或写通用鼓励）'}`,
      `本节课目标：${goal}`
    ].join('\n');

    return [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ];
  }

  /** 预览：把最终发给 AI 的完整提示词拼成纯文本，便于老师核对 */
  function previewCommentPrompt(ctx) {
    const msgs = buildCommentMessages(ctx);
    return msgs.map(m => `【${m.role === 'system' ? '系统提示' : '学生信息'}】\n${m.content}`).join('\n\n');
  }

  /**
   * 生成单条评语
   */
  async function generateComment(ctx) {
    const raw = await chat(buildCommentMessages(ctx));
    // 清理可能的包裹符号/前缀
    return String(raw)
      .replace(/^[\s"'「『【（(]*(课后)?评语[:：]?[\s"'」』】）)]*/i, '')
      .replace(/[\s]+$/, '')
      .trim();
  }

  /**
   * 测试连接：发送极小请求验证配置
   */
  async function testConnection() {
    const reply = await chat(
      [{ role: 'user', content: '请只回复两个字：连接成功'.slice(0, 4) }],
      { temperature: 0, timeoutMs: 20000 }
    );
    return reply.trim().slice(0, 50);
  }

  return { chat, buildCommentMessages, previewCommentPrompt, generateComment, testConnection, fillVars };
})();

window.AIConfig = AIConfig;
window.AIClient = AIClient;
window.AI_PROVIDERS = AI_PROVIDERS;
window.AI_VAR_HINT = AI_VAR_HINT;
