-- =============================================
-- profiles 表新增个人中心字段 + RLS 策略补充
-- 在 Supabase SQL Editor 中一次性执行
-- =============================================

-- 1) 新增列（幂等，已存在则跳过）
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS nickname text DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS tagline text DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bio text DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS skills text DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS teaching_stage text DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS teaching_subject text DEFAULT '';

-- 2) 补充 RLS 策略：允许已登录用户插入和更新自己的资料行
--    （原有策略只有 "read own profile" / "admin read all profiles" / "admin update profiles"）

-- 用户插入自己的资料行（upsert 在行不存在时会走 INSERT）
DROP POLICY IF EXISTS "insert own profile" ON public.profiles;
CREATE POLICY "insert own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- 用户更新自己的资料行
DROP POLICY IF EXISTS "update own profile" ON public.profiles;
CREATE POLICY "update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

-- 3) 补充表级权限：INSERT 之前没有授给 authenticated
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
