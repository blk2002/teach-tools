# 本地开发（vercel dev）

## 为什么要这样做

项目的「平台默认 AI」走的是服务端代理 `api/ai-proxy.js`（Vercel Serverless Function）。
普通的静态服务器（如 `python -m http.server`）**只托管文件、不执行函数**，所以本地访问 `/api/ai-proxy` 会返回 `501 Not Implemented`，平台 AI 在本地测不了。

`vercel dev` 会在本机模拟 Vercel 运行环境：**页面 + api 函数一起跑**，改完代码保存即生效，平台 AI 也能在本地真正调用。

---

## 两种本地模式对照

| 场景 | 用什么 | 能否测平台 AI | 命令 |
|---|---|---|---|
| 只改前端（弹窗/样式/提示词） | 静态服务器 | ❌（会 501） | `python -m http.server 8099` |
| 要改代理或本地真测 AI 生成 | vercel dev | ✅ | `npx vercel dev` |

> 纯前端改动用 `python` 就够了，浏览器 `Ctrl+Shift+R` 强刷即可看到，不必装 CLI。

---

## vercel dev 完整步骤

在**项目根目录**（`D:/TeachTools/teachtools`）的终端执行：

```bash
# 1. 安装并登录 CLI（首次会弹浏览器授权，用部署账号登录）
npx vercel login

# 2. 把线上环境变量（含 PLATFORM_AI_API_KEY）拉到本地 .env.local
npx vercel env pull .env.local
#   注意：.env.local 已被 .gitignore 排除，不会提交到仓库

# 3. 启动本地开发服务器（默认端口 3000）
npx vercel dev
```

启动后打开：

- 课后评语助手：`http://localhost:3000/tools/comment-assistant/`
- 课件生成器：`http://localhost:3000/tools/courseware/`

改 `ai.js` / `app.js` / `index.html` / `api/ai-proxy.js` 任意文件，保存后刷新即生效；`api/` 下的改动 vercel dev 会自动重载函数。

---

## 首次运行注意

- `vercel dev` 第一次会问「是否关联已有项目」，选 **teach-tools**（或列出的那个 Vercel 项目）。
- 如果提示找不到项目，先确认当前目录有 `vercel.json` 且已 `git` 关联。
- 端口被占用可在命令后加 `--port 4000` 之类自定义。

---

## 常见问题

**Q：本地测试连接还是 501？**
A：确认你用的是 `vercel dev` 而不是 `python -m http.server`。501 就是静态服务器不认 api 函数的表现。

**Q：env pull 报错 / 拉不到变量？**
A：先 `npx vercel login` 完成登录；确认 Vercel 后台该项目已添加 `PLATFORM_AI_API_KEY`（Production 环境）。

**Q：改了前端没生效？**
A：浏览器强刷 `Ctrl+Shift+R`；微信内置浏览器无法清缓存，长按链接选「在浏览器中打开」。
