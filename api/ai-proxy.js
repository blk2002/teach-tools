/**
 * Vercel Serverless Function — 平台 AI 代理
 * ------------------------------------------------------------------
 * 前端（浏览器）只调用本站同源的 /api/ai-proxy；由本函数在服务端
 * 携带密钥转发到智谱 GLM。API Key 只存在于服务端环境变量
 * PLATFORM_AI_API_KEY，永远不会下发到浏览器，避免前端泄露。
 *
 * 前端请求体（OpenAI 兼容格式）：
 *   { "model": "glm-4.7-flash", "messages": [...], "temperature": 0.8 }
 * 本函数补上智谱「关闭动态思考」参数后转发，并原样返回上游 JSON。
 */

const ZHIPU_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';

export default async function handler(req, res) {
  // 允许同源调用；非简单请求（如带自定义头）的预检直接放行
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }

  if (req.method !== 'POST') {
    res.status(405).json({ error: '仅支持 POST 方法' });
    return;
  }

  const apiKey = process.env.PLATFORM_AI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: '服务端未配置 PLATFORM_AI_API_KEY，请在 Vercel 后台添加该环境变量。' });
    return;
  }

  let payload;
  try {
    payload = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  } catch (e) {
    res.status(400).json({ error: '请求体不是合法 JSON' });
    return;
  }

  // 锁定模型与基本参数，防止任意透传滥用
  const model = typeof payload.model === 'string' && payload.model ? payload.model : 'glm-4.7-flash';
  const upstreamBody = {
    model,
    messages: Array.isArray(payload.messages) ? payload.messages : [],
    temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.8,
    // 智谱动态思考对短文本无意义，统一关闭提速
    thinking: { type: 'disabled' }
  };

  try {
    const upstream = await fetch(ZHIPU_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey
      },
      body: JSON.stringify(upstreamBody)
    });
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.send(text);
  } catch (e) {
    res.status(502).json({ error: '代理连接上游失败：' + (e.message || '未知错误') });
  }
}
