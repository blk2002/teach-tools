-- ============================================================
-- 课表考勤云端同步 - M1 建表脚本
-- 对应设计文档：docs/superpowers/specs/2026-09-05-cloud-sync-design.md
-- 在 Supabase Dashboard → SQL Editor 中一次性执行（幂等，可重复执行）
--
-- 设计要点：
--   · 一份 schedules = 一个学期，新学期新建/重新上传
--   · 考勤只存 {studentId: status}，姓名靠关联 students 表取
--   · 学生/班级/课表删除一律软删除（deleted_at），不物理删，不授 delete 权限
--   · 每张表都带 user_id / updated_at / deleted_at 三件套
-- ============================================================

-- ------------------------------------------------------------
-- 0) 前置：确认 gen_random_uuid 扩展可用（Supabase 默认已启用 pgcrypto）
-- ------------------------------------------------------------
create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) 课表 schedules
-- ------------------------------------------------------------
create table if not exists public.schedules (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null,
  term_label    text,                  -- 例如「2026 秋季」，用于学期归档
  archived_at   timestamptz,           -- 归档后只读
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- ------------------------------------------------------------
-- 2) 班级 classes
-- ------------------------------------------------------------
create table if not exists public.classes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  schedule_id   uuid not null references public.schedules(id) on delete cascade,
  name          text not null,
  day_of_week   smallint,              -- 0=周日 … 6=周六
  start_time    text,
  end_time      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- ------------------------------------------------------------
-- 3) 学生 students（软删除，历史考勤仍需能关联到姓名）
-- ------------------------------------------------------------
create table if not exists public.students (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  class_id      uuid not null references public.classes(id) on delete cascade,
  name          text not null,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- ------------------------------------------------------------
-- 4) 考勤 attendance（某班某天的一次点名 = 一行）
-- ------------------------------------------------------------
create table if not exists public.attendance (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  schedule_id   uuid not null references public.schedules(id) on delete cascade,
  class_id      uuid not null references public.classes(id) on delete cascade,
  class_name    text not null,         -- 冗余，课表改名后历史仍可读
  date          date not null,
  students      jsonb not null default '{}',  -- { studentId: "present"|"absent"|"makeup" }
  reasons       jsonb not null default '{}',  -- { studentId: 请假原因 }
  extras        jsonb not null default '[]',  -- 调课/补课/体验生 [{id,name,kind,status,reason}]
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  constraint uq_attendance_class_date unique (class_id, date)
);

-- ------------------------------------------------------------
-- 5) 索引
-- ------------------------------------------------------------
create index if not exists idx_attendance_user_date  on public.attendance (user_id, date);
create index if not exists idx_attendance_user_sched on public.attendance (user_id, schedule_id);
create index if not exists idx_students_class        on public.students (class_id);
create index if not exists idx_classes_schedule      on public.classes (schedule_id);

-- ------------------------------------------------------------
-- 6) RLS：四张表统一模式（行级隔离 auth.uid() = user_id）
-- ------------------------------------------------------------
alter table public.schedules  enable row level security;
alter table public.classes    enable row level security;
alter table public.students   enable row level security;
alter table public.attendance enable row level security;

-- 统一「仅本人可见」策略（幂等）
drop policy if exists "own rows" on public.schedules;
create policy "own rows" on public.schedules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own rows" on public.classes;
create policy "own rows" on public.classes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own rows" on public.students;
create policy "own rows" on public.students
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own rows" on public.attendance;
create policy "own rows" on public.attendance
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ------------------------------------------------------------
-- 7) 表级权限：只授 select/insert/update，不授 delete（强制软删除）
-- ------------------------------------------------------------
grant select, insert, update on public.schedules  to authenticated;
grant select, insert, update on public.classes    to authenticated;
grant select, insert, update on public.students   to authenticated;
grant select, insert, update on public.attendance to authenticated;

-- ------------------------------------------------------------
-- 8) updated_at 触发器
--
-- ⚠️ 语义（关键，勿改回「无条件 now()」）：
--    updated_at = **客户端数据变更时间**，由同步引擎显式写入，
--    服务端**不得覆盖**。
--
--    若这里无条件执行 new.updated_at = now()，则每次同步都会把
--    updated_at 刷成「同步发生的时刻」，LWW 判定时云端永远比本地新
--    → 本地改动永远推不上去，反而被云端反向覆盖（真丢数据）。
--
--    因此只在「客户端没传值」时兜底。
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger as $$
begin
  if new.updated_at is null then
    new.updated_at = now();
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_schedules_updated_at  on public.schedules;
create trigger trg_schedules_updated_at  before update on public.schedules
  for each row execute function public.set_updated_at();

drop trigger if exists trg_classes_updated_at  on public.classes;
create trigger trg_classes_updated_at  before update on public.classes
  for each row execute function public.set_updated_at();

drop trigger if exists trg_students_updated_at  on public.students;
create trigger trg_students_updated_at  before update on public.students
  for each row execute function public.set_updated_at();

drop trigger if exists trg_attendance_updated_at  on public.attendance;
create trigger trg_attendance_updated_at  before update on public.attendance
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- 9) 配额守卫：单用户 attendance 数据量超阈值时拒绝写入
--    正常用量约 0.25MB/年/人，阈值 8MB 软提醒 / 12MB 硬拒绝，留足余量
-- ------------------------------------------------------------

-- 9.1 计算单用户 attendance 表占用（含 jsonb 与索引近似）
create or replace function public.user_attendance_size(uid uuid)
returns bigint as $$
  select coalesce(sum(pg_column_size(a.*)), 0) from public.attendance a where a.user_id = uid;
$$ language sql stable;

-- 9.2 插入守卫：超过硬上限时抛出可读错误
create or replace function public.guard_attendance_quota()
returns trigger as $$
declare
  total bigint;
begin
  total := public.user_attendance_size(new.user_id);
  if total > 12 * 1024 * 1024 then  -- 12MB 硬拒绝
    raise exception '考勤数据量已达上限，请导出并清理历史学期后重试';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_attendance_quota on public.attendance;
create trigger trg_attendance_quota
  before insert or update on public.attendance
  for each row execute function public.guard_attendance_quota();
