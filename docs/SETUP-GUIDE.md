# TeachTools 设置指南

跟着下面的步骤操作，大概 20-30 分钟就能让你的网站上线，别人也能访问。

---

## 第一步：注册 Supabase 并创建项目

Supabase 是我们的后端服务，负责用户登录、数据库、数据存储。

### 1.1 注册账号
1. 打开 https://supabase.com
2. 点击右上角 "Start your project"
3. 用 GitHub 账号或邮箱注册（免费）

### 1.2 创建项目
1. 登录后点击 "New Project"
2. 填写项目信息：
   - **Name**: TeachTools（或你喜欢的名字）
   - **Database Password**: 设一个强密码，记下来（后面可能用得到）
   - **Region**: 选 Singapore（新加坡，国内访问最快）
   - **Pricing Plan**: Free（免费版）
3. 点击 "Create new project"
4. 等待项目初始化（大约 1-2 分钟）

### 1.3 获取 API 配置
1. 项目创建好后，点击左侧菜单的 **Settings**（齿轮图标）→ **API**
2. 你会看到两个重要信息：
   - **Project URL**：形如 `https://xxxxx.supabase.co`
   - **anon public** key：一长串字符
3. 把这两个值复制下来，后面要用

---

## 第二步：配置项目

### 2.1 填入 Supabase 配置
打开 `teachtools/js/supabase.js` 文件，把刚才复制的两个值填进去：

```javascript
const SUPABASE_URL = 'https://你的项目.supabase.co';
const SUPABASE_ANON_KEY = '你的anon-key';
```

### 2.2 创建数据库表

在 Supabase 后台操作：

1. 点击左侧菜单 **Table Editor**
2. 点击 **Create a new table**

#### 表一：profiles（用户信息表）

| 字段名 | 类型 | 说明 | 默认值 |
|--------|------|------|--------|
| id | uuid | 用户ID（关联 auth.users） | - |
| name | text | 用户姓名/昵称 | NULL |
| email | text | 用户邮箱 | NULL |
| role | text | 角色：admin / user | 'user' |
| status | text | 审核状态：pending / approved / rejected | 'pending' |
| created_at | timestamptz | 创建时间 | now() |

- **Table name**: `profiles`
- **Primary key**: `id`
- 填好字段后，点击 **Save**

#### 表二：feedback（反馈留言表）

| 字段名 | 类型 | 说明 | 默认值 |
|--------|------|------|--------|
| id | int8 | 自增ID | - |
| name | text | 留言者称呼 | NULL |
| email | text | 留言者邮箱 | NULL |
| message | text | 留言内容 | - |
| created_at | timestamptz | 创建时间 | now() |

- **Table name**: `feedback`
- **Primary key**: `id`（勾选 "Is identity" 让它自增）
- 填好字段后，点击 **Save**

### 2.3 创建触发器（自动创建 profile）

当用户注册时，需要自动在 profiles 表里创建一条记录。我们用数据库触发器来实现。

1. 点击左侧菜单 **SQL Editor**
2. 点击 **New query**
3. 粘贴下面的 SQL 代码，然后点击 **Run**

```sql
-- 创建触发器函数
create or replace function public.handle_new_user() 
returns trigger as $$
begin
  insert into public.profiles (id, name, email, role, status)
  values (
    new.id,
    new.raw_user_meta_data->>'name',
    new.email,
    'user',
    'pending'
  );
  return new;
end;
$$ language plpgsql security definer;

-- 绑定触发器到 auth.users 表
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

> 看到 "Success. No rows returned" 就说明成功了。

### 2.4 设置行级安全策略（RLS）

为了保证数据安全，每个用户只能看到和修改自己的数据。

#### 开启 RLS

1. 进入 **Table Editor**
2. 选择 `profiles` 表
3. 点击右侧 **Add policy** 或找到 **RLS enabled** 开关并开启
4. 对 `feedback` 表也做同样操作（开启 RLS）

#### 添加策略（SQL 方式更快捷）

在 **SQL Editor** 中新建一个 query，运行以下代码：

```sql
-- profiles 表策略：用户只能查看自己的资料，管理员可以看全部
create policy "Users can view their own profile"
  on profiles for select
  using (auth.uid() = id or exists (
    select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'
  ));

create policy "Users can update their own profile"
  on profiles for update
  using (auth.uid() = id);

create policy "Admins can update any profile"
  on profiles for update
  using (exists (
    select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'
  ));

-- feedback 表：任何人可以插入，只有管理员能看
create policy "Anyone can submit feedback"
  on feedback for insert
  with check (true);

create policy "Admins can view feedback"
  on feedback for select
  using (exists (
    select 1 from profiles p where p.id = auth.uid() and p.role = 'admin'
  ));
```

> 如果提示策略已存在，可以先忽略，或者把 `create policy` 改成 `drop policy if exists "策略名" on 表名; create policy ...`

---

## 第三步：设置管理员账号

### 3.1 注册一个账号
1. 先打开 `index.html`（双击本地文件也行，或者用本地服务器打开）
2. 注册一个你自己的账号（用你的邮箱）
3. 注册后会提示"正在审核中"，先不管它

### 3.2 把自己设为管理员
回到 Supabase 后台：

1. 点击 **Table Editor** → 选择 `profiles` 表
2. 找到你刚注册的那条记录
3. 点击编辑（铅笔图标）
4. 把 `role` 改成 `admin`
5. 把 `status` 改成 `approved`
6. 保存

现在你用这个账号登录，就是管理员了，可以审核其他用户。

---

## 第四步：部署上线（让别人能访问）

我们用 Vercel 免费部署，几分钟搞定。

### 4.1 把代码传到 GitHub

1. 注册 GitHub 账号（如果没有的话）
2. 创建一个新仓库，比如叫 `teachtools`
3. 把 `teachtools` 文件夹里的所有文件上传到这个仓库

> 小提示：你也可以直接在 GitHub 网页上拖拽文件上传，不一定非要用 Git 命令。

### 4.2 用 Vercel 部署

1. 打开 https://vercel.com
2. 点击 "Sign Up"，用 GitHub 账号登录（免费）
3. 登录后点击 "Add New..." → "Project"
4. 找到你刚创建的 `teachtools` 仓库，点击 "Import"
5. 配置页面直接点 "Deploy"（默认设置就行）
6. 等待部署完成（大约 1-2 分钟）

部署成功后，你会得到一个网址，形如 `https://teachtools-xxxx.vercel.app`

**把这个网址发给别人，他们就能访问你的 TeachTools 了！** 🎉

### 4.2.1 绑定自己的域名（可选）

项目已绑定 `www.bailukuan.bond`。若你要绑自己的域名，三步：

**① Vercel 侧**：项目 → Settings → Domains → 输入域名 → Add。
添加后 Vercel 会显示它期望的 DNS 记录值——**以它显示的为准**（可能是 `cname.vercel-dns.com`，也可能是 `cname-china.vercel-dns.com`）。

**② 域名商侧**：添加 DNS 解析记录。

| 主机记录 | 类型 | 记录值 |
|----------|------|--------|
| `www` | CNAME | Vercel 显示的 CNAME 值 |
| `@` | A | `76.76.21.21` |

**③ Supabase 侧（必做，否则登录会挂）**：
Authentication → URL Configuration：
- **Site URL** 改为 `https://你的域名`
- **Redirect URLs** 追加 `https://你的域名/**`

> 💡 代码里登录回调与重置密码链接都用 `location.origin` 动态拼接（`js/auth.js`），所以**改域名不用改代码**，只需改 Supabase 的白名单。
>
> ⚠️ 生效需要时间：DNS 通常 1–10 分钟，最长 48 小时。SSL 证书由 Vercel 自动签发，DNS 生效后约 1 分钟内完成。

### 4.3 以后更新代码

以后你改了代码，推送到 GitHub，Vercel 会自动重新部署，不用手动操作。

---

## 第五步：本地预览（开发时用）

直接双击 `index.html` 也能打开，但有些功能（比如 Supabase）可能会因为浏览器安全策略出问题。推荐用本地服务器：

### 方法一：VS Code 插件（最简单）
如果你用 VS Code，装一个叫 "Live Server" 的插件，右键 `index.html` → "Open with Live Server" 就行。

### 方法二：Python 一行命令
```bash
cd teachtools
python -m http.server 8000
```
然后浏览器打开 http://localhost:8000

---

## 第六步：自定义域名（可选，后期再说）

等你想让网站更专业，可以买个域名（比如 `teachtools.com`），然后在 Vercel 里绑定：

1.  Vercel 项目页面 → Settings → Domains
2.  输入你的域名，按提示配置 DNS
3.  配置好后，别人输入你的域名就能访问了

域名一年大约 50-100 元，看你选什么后缀。

---

## 第七步：QQ 邮箱体系搭建 3 件事（必须做，否则登录/注册/忘记密码不可用）

TeachTools 只允许 **QQ 邮箱**（`5~12 位纯数字@qq.com`）注册与登录，并要求忘记密码走邮件重置。
三件事分别是：**① SQL 触发器（注册时自动建 profiles 行）+ QQ 域数据库级兜底 ② 配置 SMTP 发信（忘记密码邮件）+ 关闭邮箱首次确认 ③ 在首页点 🔍 运行健康检查**，全部通过后体系就 ready 了。

---

### 7.1 ① 运行 SQL 触发器 + QQ 域兜底（SQL Editor 一键粘贴执行）

> 说明：前端已经有 `isQQEmail()` 正则 `^\d{5,12}@qq\.com$` 做了第一道校验。为了防止懂一点技术的人绕开前端直接调 Supabase Auth 注册非 QQ 邮箱，这里在数据库层再加一道兜底（双保险：应用端 + DB 端）。

进入 Supabase 后台 → 左侧菜单 **SQL Editor** → **New query**，粘贴下面整段 SQL，点 **Run**：

```sql
-- =====================================================
-- TeachTools · QQ 邮箱体系 SQL（触发器 + RLS 补丁 + QQ 域兜底）
-- 执行顺序：pgcrypto → 触发器函数 → 绑定触发器 → QQ 域约束 → feedback 表补丁 → RLS 补丁
-- =====================================================

-- 0) 如果数据库还没装 pgcrypto 扩展（个别 Free Plan 新库默认不带），先装上
create extension if not exists pgcrypto;

-- 1) 触发器函数：用户注册后自动往 public.profiles 插一条记录
--    - name 取自注册表单的昵称（raw_user_meta_data->>'name'）
--    - 邮箱取自 auth.users.email
--    - 默认 role='user'、status='pending'（老师手动去 admin.html 审核通过）
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, name, email, role, status)
  values (
    new.id,
    new.raw_user_meta_data->>'name',
    new.email,
    'user',
    'pending'
  );
  return new;
end;
$$ language plpgsql security definer;

-- 2) 绑定触发器到 auth.users（每次 insert 后触发）
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =====================================================
-- 3) ★ QQ 邮箱数据库兜底（双保险：防止绕过前端直接调 Supabase Auth）
--    规则：必须 5~12 位纯数字 @qq.com（域名大小写都 pass）
--    正则与前端 js/auth.js _QQ_EMAIL_RE 保持一致：^\d{5,12}@qq\.com$
-- =====================================================
create or replace function public.enforce_qq_email_domain()
returns trigger as $$
declare
  qq_re text := '^\d{5,12}@qq\.com$';
begin
  if new.email is null or lower(new.email) !~* qq_re then
    raise exception 'QQ邮箱格式不正确：必须为 5~12 位纯数字 @qq.com（收到：%）', coalesce(new.email, 'NULL');
  end if;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_enforce_qq on auth.users;
create trigger on_auth_user_enforce_qq
  before insert on auth.users
  for each row execute function public.enforce_qq_email_domain();

-- 4) 如果 feedback 表还没开启 RLS，给它开一下（补补丁）
alter table if exists public.feedback enable row level security;
alter table if exists public.profiles enable row level security;
```

> 看到 `Success. No rows returned` 就成功了。如果某条语句提示「已存在」可以忽略（SQL 已经写了 `drop if exists` / `if not exists`）。

---

### 7.2 ② 开启自定义 SMTP + 关闭「邮箱确认」（忘记密码必须）

QQ 邮箱 **重置密码** 需要 Supabase 给用户发邮件。Supabase 默认的共享发信 IP 经常被 QQ 垃圾箱吞掉，所以我们需要用**自己的 QQ 邮箱**做自定义 SMTP：

#### 步骤 A：获取 QQ 邮箱「授权码」（不是 QQ 密码！）

1. 打开 https://mail.qq.com → 登录你的 QQ 邮箱
2. 顶部 **设置** → **账户**
3. 找到 **POP3/IMAP/SMTP/Exchange/CardDAV/CalDAV 服务**
4. 开启 **IMAP/SMTP 服务**（若已开可跳过）
5. 点 **生成授权码**，按提示短信验证，**复制生成的 16 位授权码**（形如 `abcdefghijklmnop`，只显示一次，记下来）

> 如果 QQ 提示需要扫码或腾讯手机管家验证，按流程走即可；授权码是后续 SMTP 的 password 字段。

#### 步骤 B：Supabase 后台配置自定义 SMTP + 关闭 Confirm email

回到 Supabase Dashboard：

1. 左侧菜单 **Authentication** → **Providers** → 点 **Email**
2. 做两处开关：
   - ✅ **Confirm email** 设为 **OFF（关闭）** —— 原因：QQ 垃圾箱经常吞「首次登录确认邮件」，而且我们已经通过 QQ 域名强校验了身份，关掉之后用户注册完立刻能登录，不会被卡在「待确认」。
   - ✅ **Secure email change** 保持默认即可。
3. 滚动到底部，找到 **Custom SMTP** 区域，开关打开，填入以下值：

| 字段 | 填什么 | 示例 |
|------|--------|------|
| **Sender name** | 发件人显示名（随便写） | `TeachTools 教师工具箱` |
| **Sender email** | 你的 QQ 邮箱（完整地址） | `12345678@qq.com` |
| **Host / SMTP server** | QQ 的 SMTP 服务器 | `smtp.qq.com` |
| **Port** | 465（SSL） | `465` |
| **Username** | 你的 QQ 邮箱（完整地址，与上面一致） | `12345678@qq.com` |
| **Password** | 上面 A 步骤生成的**16 位授权码**（不是 QQ 登录密码） | `abcdefghijklmnop` |
| **Enable SSL / TLS** | 勾上（必须，QQ 只接受 SSL 465） | ✅ |

4. 点 **Save**。

#### 步骤 C：顺便看一眼 Email Templates（重置密码链接正常就不用改）

**Authentication** → **Email Templates** → **Reset Password** 模板：
- 确保模板里有 `{{ .ConfirmationURL }}` 占位符（Supabase 默认就有），**不要删**，否则用户收到的邮件里没有「点我重置密码」链接。
- 其余正文可以按自己喜欢改成中文，比如标题改成「TeachTools · 重置密码邮件」。

重置密码调用链（对一下名、确保链路一致）：
- 忘记密码 Tab 提交 → `js/auth.js::requestPasswordReset(email)`（内部先校验 `isQQEmail`）
- 用户点邮件链接 → 首页带 `?token=xxx` 打开 → 弹出重置密码弹窗 → `js/auth.js::updateUserPassword(newPassword)` 提交新密码

---

### 7.3 ③ 一键健康检查：首页点 🔍 运行健康检查

三件事配完后，打开 TeachTools 首页 `index.html`，往下滚动就能看到配置引导卡下方的 **🔍 运行健康检查** 按钮。点击后会逐项跑：

| 检查项 id | 对应什么 | 绿色通过条件 |
|-----------|----------|-------------|
| `cfg` | `js/supabase.js` 配置 | `SUPABASE_URL` 与 `SUPABASE_ANON_KEY` 都填了且能实例化 Supabase 客户端 |
| `sql` | profiles 表 + SQL 连通 | 匿名 `SELECT profiles LIMIT 1` 不报错（说明表存在 + 触发器已跑过 + RLS 允许） |
| `feedback` | feedback 表存在 | 匿名 `SELECT feedback LIMIT 1` 不报错 |
| `smtp` | 自定义 SMTP 开启（手动勾选项） | 无法匿名探测，请你肉眼确认 7.2 B 项已保存 → 自行在引导卡上打勾 |
| `confirm` | 关闭 Confirm email（手动勾选项） | 请你肉眼确认 7.2 B 项已 OFF → 自行在引导卡上打勾 |
| `trigger` | profiles 触发器已运行（手动勾选项） | 请你肉眼确认 7.1 段 SQL 执行成功 → 自行在引导卡上打勾 |
| `qqDomain` | 前端 QQ 域强制校验 | 自动 green，代码 `js/auth.js::isQQEmail()` + `qqEmailHint()` 已到位 |

> 函数名对齐：这个按钮的实现对应 `js/auth.js::testSupabaseHealth()`，返回 `{ ok, configured, checklist:[{id,name,ok,note}] }`，和 README 表格 id 一一对应。

---

### 7.4 三件事失败？快速自检清单

| 症状 | 最可能原因 | 立即排查 |
|------|-----------|----------|
| 注册提示「QQ邮箱格式不正确」 | 前端正则是 `^\d{5,12}@qq\.com$`，输入的邮箱不符合（含字母/vip/foxmail/163/@qq.com.cn/少于5位/多于12位 全都会挡） | 用纯 QQ 号重新填，如 `12345678@qq.com` |
| 注册/登录按钮点了没反应，控制台报 Supabase 401/403 | `js/supabase.js` 的 URL / ANON_KEY 填错了 | 去 Supabase **Settings → API** 重新复制 Project URL 和 anon public key |
| 注册成功但管理员后台看不到新用户（profiles 表没自动插入） | 7.1 SQL 触发器没跑成功，或建表时 profiles.id 没勾「Foreign key → auth.users.id」 | 重新执行 7.1 的 SQL；检查 Table Editor 里 profiles.id 的 FK 关联 |
| 忘记密码按钮点了提示成功，但 QQ 邮箱收不到邮件 | 自定义 SMTP 没开启 / 授权码填成了 QQ 登录密码 / Port 不是 465 SSL | 回到 7.2 B 项重填一遍；授权码必须是 QQ 邮箱「账户设置」里生成的 16 位码 |
| 新用户首次登录卡在「请先验证邮箱」 | Confirm email 没关 | 回到 7.2 B 项，Confirm email 开关 OFF → Save |
| 管理员页面访问提示「您不是管理员」且 1.2 秒后跳回首页 | 初次注册的账号 `role='user' status='pending'`，需要手动把自己改成 admin | Supabase **Table Editor → profiles**，把你自己那行的 `role=admin`、`status=approved`，保存后重新登录 |

---

## 常见问题

### Q: Supabase 免费版够用吗？
A: 完全够用。免费版包含 500MB 数据库、1GB 文件存储、每月 5GB 带宽。几十上百个用户用没问题。

### Q: 数据安全吗？
A: 安全。Supabase 是正规公司，数据有多副本备份。而且我们开了行级安全，用户只能访问自己的数据。

### Q: 以后用户多了怎么办？
A: Supabase 可以升级付费版，Vercel 也可以升级。或者你学到更多后端知识后，也可以迁移到自己的服务器。

### Q: 怎么添加新工具？
A: 复制 `tools/template` 文件夹，改个名字（比如 `tools/random-picker`），然后修改里面的内容。最后在 `index.html` 里加一张工具卡片，把 `onclick` 里的路径指向新工具就行了。

---

## 项目结构回顾

```
teachtools/
├── index.html              # 主页（登录页+工具箱）
├── admin.html              # 管理员用户管理页
├── css/
│   └── style.css           # 全局样式
├── js/
│   ├── supabase.js         # Supabase 配置（需要你填 key）
│   ├── auth.js             # 登录注册等认证逻辑
│   └── app.js              # 主页交互逻辑
├── tools/
│   └── template/           # 工具模板（复制这个创建新工具）
│       ├── index.html
│       ├── style.css
│       └── script.js
└── README.md               # 本文件
```

---

有任何问题随时问我，祝你搭建顺利！ 🎉
