/**
 * 本地开发服务器（替代 python http.server）
 * 既能托管静态页面，又能执行 /api/ai-proxy 代理函数，
 * 方便本地修改代码并实时预览 AI 功能。
 *
 * 用法：
 *   node dev-server.mjs
 *
 * 平台 AI 密钥读取优先级：
 *   1. 环境变量 PLATFORM_AI_API_KEY
 *   2. 本地 .env.local 文件中的 PLATFORM_AI_API_KEY
 *
 * 注意：.env.local 已在 .gitignore 中，不会提交。
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8099;
const PROXY_TARGET = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';

// 简单解析 .env.local（只处理 KEY=VALUE 行）
function loadEnvLocal() {
  const envPath = path.join(__dirname, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const [, key, value] = m;
    if (process.env[key] === undefined) process.env[key] = value.trim();
  }
}
loadEnvLocal();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function serveStatic(req, res) {
  let url = decodeURIComponent(req.url.split('?')[0]);
  // 去掉尾斜杠，指向 index.html
  if (url.endsWith('/')) url += 'index.html';
  if (url === '/') url = '/index.html';

  const filePath = path.join(__dirname, url);
  const ext = path.extname(filePath).toLowerCase();

  // 防止越界访问
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found: ' + req.url);
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handleProxy(req, res) {
  const apiKey = process.env.PLATFORM_AI_API_KEY;
  if (!apiKey) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'PLATFORM_AI_API_KEY not configured in .env.local or environment' }));
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString('utf8');

  try {
    const upstream = await fetch(PROXY_TARGET, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body,
    });

    const text = await upstream.text();
    res.writeHead(upstream.status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end(text);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Proxy error: ' + err.message }));
  }
}

const server = http.createServer((req, res) => {
  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (req.method === 'POST' && req.url.startsWith('/api/ai-proxy')) {
    return handleProxy(req, res);
  }

  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`Dev server running at http://127.0.0.1:${PORT}`);
  console.log(`Press Ctrl+C to stop`);
});
