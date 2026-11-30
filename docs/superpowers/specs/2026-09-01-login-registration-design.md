# 登录注册功能上线 · 设计文档

- 日期：2026-09-01
- 状态：已与用户确认方案（Supabase + QQ 邮箱 SMTP）
- 关联文档：`README.md`（第一、二、三、七步）

## 1. 背景与目标

TeachTools 是纯前端静态站（HTML/CSS/vanilla JS），登录注册的前端代码已全部完成：

- `js/auth.js`（1391 行）：register / login / logout / requestPasswordReset / updateUserPassword / isQQEmail / evalPasswordStrength / translateSupabaseError / testSupabaseHealth 等
- `login.html`：登录 / 注册 / 忘记密码三 Tab
- `admin.html`：管理员审核页（配合 `status: pending → approved` 审核流）
- `js/supabase.js`：客户端封装，未配置时自动降级为访客模式

**缺口**：Supabase 云后台完全未搭建（无账号、无项目、无表、无触发器、无 RLS、无 SMTP），`supabase.js` 中 URL/anon key 为占位符。

**目标**：走通「注册 → 审核 → 登录 → 忘记密码重置」全链路。

## 2. 架构

```
浏览器（前端，逻辑零改动）
   │  SUPABASE_URL + ANON_KEY（公开，安全靠 RLS）
   ▼
Supabase 免费档（Auth 认证 + Postgres：profiles / feedback 表 + 触发器 + RLS）
   │
   └──→ 用户自己的 QQ 邮箱 SMTP（smtp.qq.com:465 SSL，发重置密码邮件）
```

关键策略：

- **关闭 Confirm email**：QQ 邮箱易吞 Supabase 默认发件人的确认邮件；且 QQ 域强校验 + 人工审核（pending→approved）已挡住无效用户，注册后可立即登录。
- **QQ 邮箱双保险**：前端 `isQQEmail()`（`^\d{5,12}@qq\.com$`）+ 数据库触发器 `enforce_qq_email_domain()` 兜底，防止绕过前端直调 Auth API。
- **anon key 写在前端是设计如此**：安全边界在数据库 RLS 策略层。

## 3. 实施步骤（六阶段）

### 阶段 1：注册 Supabase 并创建项目（用户操作，约 5 分钟）

1. 打开 https://supabase.com ，邮箱/GitHub 注册（免费）
2. New Project：起名 `teachtools`，设定数据库密码（记牢），选离用户最近的区域
3. 等待 1~2 分钟项目初始化完成

### 阶段 2：填入配置（用户复制，助手或用户填入）

1. Dashboard → **Settings → API**
2. 复制 **Project URL** 与 **anon public key**
3. 填入 `js/supabase.js` 的 `SUPABASE_URL` / `SUPABASE_ANON_KEY`（本设计唯一的前端改动）

### 阶段 3：执行一键 SQL 脚本（用户粘贴进 SQL Editor → Run）

对 README 的改进：建表不再用 Table Editor 手点字段，与触发器、QQ 兜底、RLS 合并为一段可重复执行的脚本（含 `if not exists` / `drop policy if exists` 幂等保护）：

```sql
-- =====================================================
-- TeachTools 一键初始化脚本（可重复执行，幂等）
-- 顺序：扩展 → 建表 → 触发器 → QQ域兜底 → RLS → 授权
-- =====================================================

-- 0) 扩展
create extension if not exists pgcrypto;

-- 1) profiles 表（用户档案，主键关联 auth.users）
--    auth.js 的 _calcAuthLevel() 读取 status + role，auth_level 保留作冗余
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  status      text not null default 'pending'
                check (status in ('pending', 'approved', 'rejected')),
  role        text default null
                check (role in ('admin', 'user')),
  auth_level  text default 'pending',
  created_at  timestamptz not null default now()
);

-- 2) feedback 表（留言反馈，id 自增；与 auth.js submitFeedback 字段对齐）
create table if not exists public.feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users(id) on delete set null,
  name       text,
  email      text,
  message    text not null,
  created_at timestamptz not null default now()
);

-- 3) 安全函数：判断当前用户是否为管理员 / 已审核用户
--    必须用 security definer，否则 RLS 策略里查 profiles 会触发自身，造成无限递归
create or replace function public.is_admin()
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  return exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved' and p.role = 'admin'
  );
end;
$$;

create or replace function public.is_approved()
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  return exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved'
  );
end;
$$;

-- 4) 触发器：注册后自动建 profile（status='pending'）
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, status)
  values (new.id, new.email, 'pending')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5) QQ 邮箱域数据库兜底（与前端 isQQEmail 正则一致）
create or replace function public.enforce_qq_email_domain()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  qq_re text := '^\d{5,12}@qq\.com$';
begin
  if new.email is null or lower(new.email) !~* qq_re then
    raise exception 'QQ邮箱格式不正确：必须为 5~12 位纯数字 @qq.com（收到：%）', coalesce(new.email, 'NULL');
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_enforce_qq on auth.users;
create trigger on_auth_user_enforce_qq
  before insert on auth.users
  for each row execute function public.enforce_qq_email_domain();

-- 6) RLS：开启 + 策略（admin 相关策略使用 is_admin() 安全函数，避免递归）
alter table if exists public.profiles enable row level security;
alter table if exists public.feedback enable row level security;

-- profiles
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "admin read all profiles" on public.profiles;
create policy "admin read all profiles"
  on public.profiles for select
  using (public.is_admin());

drop policy if exists "admin update profiles" on public.profiles;
create policy "admin update profiles"
  on public.profiles for update
  using (public.is_admin());

-- feedback
drop policy if exists "read own feedback" on public.feedback;
create policy "read own feedback"
  on public.feedback for select
  using (auth.uid() = user_id);

drop policy if exists "approved insert feedback" on public.feedback;
create policy "approved insert feedback"
  on public.feedback for insert
  with check (auth.uid() = user_id and public.is_approved());

drop policy if exists "admin read all feedback" on public.feedback;
create policy "admin read all feedback"
  on public.feedback for select
  using (public.is_admin());

-- 7) 角色授权（写操作由 RLS 策略控制）
grant select, update on public.profiles to authenticated;
grant select, insert on public.feedback to authenticated;
```

成功标志：`Success. No rows returned`（个别语句提示「已存在」可忽略）。

### 阶段 4：SMTP + 关闭邮箱确认（用户操作）

**A. 获取 QQ 邮箱授权码**：mail.qq.com → 设置 → 账户 → 开启 IMAP/SMTP 服务 → 生成 16 位授权码（记下，只显示一次）。

**B. Supabase 后台配置**：

1. **Authentication → Providers → Email**：**Confirm email 设为 OFF**
2. 同页 **Custom SMTP** 开启并填写：

| 字段 | 值 |
|---|---|
| Sender name | `TeachTools 教师工具箱` |
| Sender email | 你的 QQ 邮箱完整地址 |
| Host | `smtp.qq.com` |
| Port | `465` |
| Username | 你的 QQ 邮箱完整地址 |
| Password | 16 位授权码（**不是** QQ 登录密码） |
| SSL/TLS | 勾选 |

3. Save。

**C. 检查 Email Templates → Reset Password** 模板含 `{{ .ConfirmationURL }}` 占位符（默认就有，勿删）。

### 阶段 5：创建管理员（用户操作）

1. 本地打开 `index.html`（本地服务器方式），注册自己的 QQ 邮箱账号 → 提示「审核中」
2. Supabase **Table Editor → profiles** → 编辑自己那行：`role = admin`、`status = approved` → 保存
3. 重新登录即为管理员，可访问 `admin.html` 审核他人

### 阶段 6：验收（一起）

1. 首页 🔍 **运行健康检查**（`testSupabaseHealth()`，7 项：cfg / sql / feedback / smtp / confirm / trigger / qqDomain）全绿
2. 手动全链路：注册新号（pending 提示）→ admin.html 审核通过 → 该号登录成功 → 忘记密码 → QQ 邮箱收到重置邮件 → 重置 → 新密码登录成功

## 4. 错误处理

排查表沿用 README 7.4（QQ 格式被挡 / 401 403 / profiles 不自动插入 / 收不到重置邮件 / 卡「请先验证邮箱」/ 非管理员被弹回），每项均有明确「立即排查」动作。

## 5. 测试

- 前端逻辑已有 `_auth_tests.html` 测试页可跑
- 数据库层：健康检查的匿名 SELECT 探测（sql / feedback 项）
- 端到端：阶段 6 的手动全链路

## 6. 范围外（YAGNI）

- 不加邮箱验证码登录、第三方 OAuth 登录
- 不改动任何前端认证逻辑
- 不做 Vercel 部署（登录注册本地即可验收，部署另行处理）
