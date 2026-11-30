# 🧰 TeachTools — 教师工具箱

> 专注教学场景的在线工具箱。全部教学工具**无需登录**即可使用；QQ 邮箱注册并通过审核后，可解锁在线留言与个人仪表盘。

**🔗 在线访问**：[https://www.bailukuan.bond](https://www.bailukuan.bond)

![Version](https://img.shields.io/badge/version-v1.2-2D7A7E) ![Static](https://img.shields.io/badge/前端-原生_JS-2D7A7E) ![Backend](https://img.shields.io/badge/后端-Supabase-3ECF8E) ![Hosting](https://img.shields.io/badge/部署-Vercel-000000)

---

## ✨ 功能特性

### 🛠️ 七大教学工具（免登录直接用）

| 工具 | 说明 |
|------|------|
| 🪑 座位表生成器 | 拖拽排座、按列分组留过道，支持导出 PDF / Excel |
| 🧹 值日表生成器 | 自定义岗位、拖拽分配学生、单元格合并，导出 PDF / Excel |
| 🎲 随机点名器 | 导入名单后一键随机抽取，公平透明 |
| ⏱️ 课堂计时器 | 倒计时 / 正计时切换，全屏提醒 |
| 📊 成绩分析器 | 导入 Excel 成绩，自动统计均分 / 等级柱图 / 饼图，等级分数线可自由编辑，支持导出报告 |
| 📝 课后评语助手 | 上传 Excel 课表自动识别班级学生，考勤确认后 AI + 模板双模式生成评语，支持周/月统计报表与明细查看 |
| 📐 课件生成器 | 少儿编程课件一键生成，AI 逐页产出讲练内容，网页预览 + 导出可编辑 .pptx（代码为真文本） |

> 📌 **课件生成器**目前处于「进行中」：已落地演示课件、8 种版式、3 套主题、HTML/PPTX 双渲染与导出（可编辑）；AI 大纲生成与逐页生成正在接入中。

### 📊 个人仪表盘（登录后）

实时时钟 · 当月日历 · 今日黄历（农历宜忌）· 12 小时天气与降水提醒 · 互动小橘助教

### 🔐 账号体系

- **QQ 邮箱注册**（前端正则 + 数据库触发器双重校验）
- **审核制**：新用户注册后待管理员审核，通过后解锁留言与个人中心
- **角色权限**：`admin` / `user`，行级安全（RLS）隔离数据
- **忘记密码**：QQ 邮箱自定义 SMTP 发送重置链接

---

## 🚀 本地开发

### 方式一：只看前端界面（最快）

如果你只改 HTML / CSS / JS 界面，不需要跑 AI 代理，用任意静态服务器即可：

```bash
# Python
python -m http.server 8000

# 或 Node
npx serve .
```

浏览器打开 `http://localhost:8000` 即可。使用 VS Code 的话，装 **Live Server** 插件右键 `index.html` 打开更方便。

> 💡 依赖只有 `xlsx`（Excel 解析），已锁在 `package.json`；前端通过 CDN 加载 Supabase JS。

### 方式二：本地也要测试平台 AI（推荐，无需 Vercel CLI）

课后评语助手、课件生成器里的「平台默认 AI」走的是 `api/ai-proxy.js`。`python` 静态服务器跑不了它，会报 501。

项目内置了一个本地开发服务器，**不用装 Vercel CLI、不用登录**，就能同时托管页面和运行 AI 代理：

```bash
# 1. 确保项目根目录有 .env.local，内容如下：
# PLATFORM_AI_API_KEY=你的智谱密钥
#（.env.local 已加入 .gitignore，不会提交）

# 2. 启动本地开发服务器
node dev-server.mjs
```

浏览器打开 `http://127.0.0.1:8099/tools/comment-assistant/`，改前端文件保存后刷新即可；改 `api/ai-proxy.js` 保存后需要重启 `node dev-server.mjs`。

> ⚠️ `.env.local` 里有明文 API 密钥，**不要提交到 Git**，已写入 `.gitignore`。

### 方式三：用 Vercel CLI（官方方案）

如果你偏好官方工具链：

```bash
npx vercel login
npx vercel env pull .env.local
npx vercel dev
```

然后打开 `http://localhost:3000` 即可。

---

## ☁️ 部署

托管在 **Vercel**，绑定自定义域名 **www.bailukuan.bond**（裸域 `bailukuan.bond` 301 跳转过来）。

```bash
git push        # 推送即自动部署，约 30 秒生效
```

配置要点：Framework Preset = `None`，Build command 留空，输出目录 `/`（纯静态站，无需构建）。

### 🌐 域名与 DNS

| 位置 | 记录 | 类型 | 值 |
|------|------|------|-----|
| 阿里云 DNS | `www` | CNAME | `cname.vercel-dns.com`（以 Vercel Domains 页显示的值为准） |
| 阿里云 DNS | `@` | A | `76.76.21.21` |

`vercel.json` 已配置：cleanUrls、保留尾斜杠、裸域与旧 `*.vercel.app` 域名 301 跳转、安全响应头与分层缓存策略。

> ⚠️ `trailingSlash: true` 不能改成 `false`：`tools/` 下各页用的是相对路径（`src="script.js"`），去掉尾斜杠会导致相对路径基准上移一级而 404。

### 🔗 更换域名时要同步改的地方

1. **Supabase** → Authentication → URL Configuration：Site URL 与 Redirect URLs 都要加上新域名
   （代码里用的是 `location.origin` 动态拼接，无需改代码）
2. `vercel.json` 里的两条 redirect 目标
3. 本文开头的"在线访问"链接

---

## 🔧 后端配置（Supabase）

项目使用 Supabase 提供认证 + 数据库，开箱需要完成一次性配置：

1. 创建 Supabase 项目，填入 `js/supabase.js` 的 URL 与 anon key
2. 运行建表 SQL（`profiles` / `feedback` 表 + 注册触发器 + 行级安全策略）
3. 配置 QQ 邮箱自定义 SMTP（忘记密码邮件依赖）

**详细图文步骤、SQL 全文、健康检查与故障排查见：[docs/SETUP-GUIDE.md](docs/SETUP-GUIDE.md)**

---

## 📁 项目结构

```
teachtools/
├── index.html              # 主页（仪表盘 + 工具箱入口）
├── login.html              # 登录 / 注册 / 忘记密码
├── admin.html              # 管理员用户审核
├── profile.html            # 个人中心
├── css/style.css           # 全局样式
├── js/
│   ├── supabase.js         # Supabase 配置（填 URL / key）
│   ├── auth.js             # 认证逻辑（登录注册、审核态、密码重置）
│   ├── dashboard.js        # 仪表盘（时钟/日历/黄历/天气/玩偶）
│   ├── app.js              # 全站主控（表单交互、弹窗、工具跳转）
│   └── page-loader.js      # 页面加载遮罩
├── api/
│   └── ai-proxy.js         # Vercel Function（平台默认 AI 服务端代理）
├── tools/
│   ├── seat-planner/       # 座位表生成器
│   ├── duty-roster/        # 值日表生成器
│   ├── random-picker/      # 随机点名器
│   ├── timer/              # 课堂计时器
│   ├── grade-calculator/   # 成绩分析器
│   ├── comment-assistant/  # 课后评语助手
│   ├── courseware/         # 课件生成器
│   └── template/           # 新工具模板（复制即可加新工具）
├── assets/                 # 图片资源（头像、玩偶立绘）
├── docs/
│   ├── SETUP-GUIDE.md      # Supabase / QQ 邮箱详细配置指南
│   ├── local-dev.md        # 本地开发与平台 AI 联调说明
│   ├── *.sql               # 数据库迁移脚本（profiles / 课表考勤云端同步建表）
│   └── superpowers/        # 设计稿（specs）与实施计划（plans）
└── README.md
```

---

## ➕ 如何添加新工具

1. 复制 `tools/template` 文件夹，改名为新工具（如 `tools/random-picker`）
2. 修改其中的 `index.html` / `style.css` / `script.js`
3. 在 `index.html` 工具箱区加一张卡片，并在 `js/app.js` 的 `toolPaths` 白名单里注册路径

---

## 🗺️ 版本

| 版本 | 说明 |
|------|------|
| **v1.2** | 新增课件生成器（M1 骨架与导出：8 版式 / 3 主题 / HTML 预览 / 可编辑 .pptx）；课后评语助手课表考勤云端同步（建表 + 同步引擎） |
| **v1.1** | 新增课后评语助手工具；仪表盘个性签名轮播；随机点名器名单逻辑重构；认证显示名优化 |
| **v1.0** | 首个正式版：五大工具 + 认证体系 + 仪表盘；成绩分析器与座位表交互优化 |

---

## 👤 作者

**路宽** —— AI 教学从业者，专注把人工智能带进真实课堂。

GitHub：[@blk2002](https://github.com/blk2002)
