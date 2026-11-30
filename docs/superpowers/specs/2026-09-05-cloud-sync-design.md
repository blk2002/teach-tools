# 课表考勤云端同步设计

> 日期：2026-09-05
> 状态：待评审
> 目标：让课表与考勤跟随账号跨设备可用，评语保留在本地

---

## 1. 背景与约束

### 1.1 现状问题

当前课后评语助手的全部业务数据存在浏览器本地（`storage.js`，key 为
`teachtools_comment_assistant`），与登录账号零关联。Supabase 侧只用了
`profiles`（用户资料）与 `feedback`（意见反馈）两张表。

由此产生的问题：

| 问题 | 影响 |
| --- | --- |
| 换设备看不到数据 | 办公室电脑建的课表，教室手机上是空的 |
| 清缓存即丢失 | 期末导报表时才发现数据没了 |
| 写入失败无感知 | `save()` 只 `console.error` 并返回 false，调用方未检查返回值，界面照常提示"已保存" |
| 版本不匹配直接清空 | `storage.js:241-244` 在版本号不一致时丢弃全部数据重置为默认值 |
| 容量上限 5MB | 按 1.4MB/学期的评语体量，约 3 个学期撞墙 |

### 1.2 硬约束

- Supabase 数据库总量 **500MB**（免费版配额），含表数据与索引
- 评语**不上云**，完全保留本地
- 云端考勤最多保留 **1 年（约 2 个学期）**，支持导出后清理

### 1.3 容量测算

| 数据 | 位置 | 单条 | 一学期（8班×12人×18周） |
| --- | --- | --- | --- |
| 课表 + 班级 + 学生 | 云端 | — | ≈ 20 KB |
| 考勤记录 | 云端 | ≈ 0.7 KB | 144 条 ≈ 100 KB |
| **云端小计** | | | **≈ 0.12 MB / 人 / 学期** |
| 评语记录 | 本地 | ≈ 0.8 KB | 1728 条 ≈ 1.4 MB |

结论：

- 保留 1 年（2 学期）：**≈ 0.25 MB / 人**，500MB 可承载 **约 2000 名老师**
- 去掉评语后比全量上云方案（2 MB/人/学期）**节省约 94%**
- 容量不再是瓶颈，配额守卫的目的是防止个别异常账号灌数据

---

## 2. 数据分层

### 2.1 上云（跨设备、需持久）

- 课表 `schedules`：一个课表 = 一个学期
- 班级 `classes`
- 学生 `students`（软删除，保证历史可关联姓名）
- 考勤 `attendance`

### 2.2 留本地（临时、体量大）

- 评语 `comments`：业务上当天发给家长，本地最多存一两天
- 标签体系 `tags`、模板 `templates`、偏好 `settings`

**评语历史功能保留**（可按日期查、批量编辑、导出 Word），但必须配套容量提醒：
本地占用超过阈值时提示导出备份并清理旧评语。评语虽是临时数据，
但一学期仍可达 1.4MB，不清迟早撞 5MB 上限。

### 2.3.1 学生变动的边界情况

数据模型里，正式学生只存 `{studentId: status}`，姓名靠关联 `students` 表取得；
而临时学生（调课 / 补课 / 体验）走 `extras`，结构为
`{id, name, kind, status, reason}`，**姓名已冗余在记录内，不需要关联**。

由此，四种学生变动的影响各不相同：

| 场景 | 是否影响历史姓名 | 处理方式 |
| --- | --- | --- |
| 请假后补课（销假） | ❌ 无影响 | 同班销假只改状态值；跨班补课走 extras，自带 name |
| 换班（跨班级调动） | ⚠️ 会，可解 | 见下方 A |
| 退课（学生离开） | ⚠️ 会，可解 | 见下方 B |
| 清空课表重建 | 🔴 严重 | 见下方 C |

**A. 换班：姓名查找必须跨班级**

学生从 A 班调到 B 班后，`studentId` 不变，但他已不在 A 班的名单里。
若姓名查找限定在「本条考勤记录的 classId 对应班级」，A 班的历史考勤会查不到姓名。

> **规定：姓名查找按 `studentId` 在整个课表范围内查找，不限制在当前班级。**
> studentId 全局唯一，只要在课表范围内能找到，无论学生被调到哪个班都能正常显示。

**B. 退课：靠软删除兜住，统计口径为「退课前算、退课后不算」**

要求：学生软删除（`deleted_at`），不物理删除；且不授予 delete 权限，从数据库层面强制。

统计口径：**退课之前的考勤计入出勤率，退课之后不计入。**

该口径在实现上天然成立——软删除后学生不再出现在点名列表，后续考勤记录
根本不会包含他，无需编写额外过滤逻辑。但必须同时满足三条约束：

1. 点名列表渲染时**过滤掉** `deleted_at` 非空的学生（否则会继续产生考勤记录）
2. 历史考勤记录**保留不动**，统计时照常计入
3. 姓名查找范围**包含**软删除的学生（否则历史记录查不到名字）

另需注意：**复课应恢复原记录**（清空 `deleted_at`）而不是新建一条，
否则同一学生会因 id 变化被算成两个人，历史轨迹断开。

**C. 清空课表重建：最危险，需在交互上规避**

若老师清空现有课表后重新上传，所有 `studentId` 会重新生成，
历史考勤将成片悬空，比单个学生退课严重得多。

规避手段：

- 一份课表 = 一个学期，新学期**新建**一份课表，旧课表的考勤与旧课表的学生绑定，
  新课表是全新 id 空间，两者互不干扰
- 界面引导老师使用「新建课表」，而不是「清空后重传」

### 2.4 新学期课表：两种入口都支持

1. **重新上传 Excel**：保持现有做法
2. **从历史课表复制**：一键复制上学期的班级与学生名单，老师只改变动的部分。
   复用现有 `saveSchedule` 逻辑，复制时重新生成 id，避免与原课表纠缠

两种入口并存，后者是省去重复录入名单的关键（老师最烦这个）。

### 2.3 详情展示的姓名关联

考勤记录**只存 `{studentId: status}`**，不冗余姓名。查看详情（谁出勤/请假/补课）
或导出时，用 `studentId` 关联 `students` 表取姓名。

前置条件（必须同时满足，否则历史数据会出现"认不出人"）：

1. 课表与考勤在同一存储（云端），关联随时可做
2. **学生删除改为软删除**（`deleted_at`），不得物理删除
3. 导出时若关联不到姓名，降级显示为「已移除的学生」而非空白

---

## 3. 表结构设计

```sql
-- 课表：一份课表对应一个学期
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

create table if not exists public.students (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  class_id      uuid not null references public.classes(id) on delete cascade,
  name          text not null,
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz           -- 软删除，历史考勤仍需能关联到姓名
);

-- 考勤：某班某天的一次点名 = 一行
create table if not exists public.attendance (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  schedule_id   uuid not null references public.schedules(id) on delete cascade,
  class_id      uuid not null references public.classes(id) on delete cascade,
  class_name    text not null,         -- 冗余，课表改名后历史仍可读
  date          date not null,
  students      jsonb not null default '{}',  -- { studentId: "present"|"absent"|"makeup" }
  reasons       jsonb not null default '{}',  -- { studentId: 请假原因 }
  extras        jsonb not null default '[]',  -- 调课/补课/体验生
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (class_id, date)              -- 同一班级同一天只允许一条
);

create index if not exists idx_attendance_user_date on public.attendance (user_id, date);
create index if not exists idx_attendance_user_sched on public.attendance (user_id, schedule_id);
create index if not exists idx_students_class on public.students (class_id);
```

### 3.1 同步必需字段

每张表都必须带 `user_id` / `updated_at` / `deleted_at`，缺一不可：

- `user_id`：RLS 行级隔离的唯一依据
- `updated_at`：冲突判定（last-write-wins）
- `deleted_at`：**软删除**。物理删除无法同步——A 设备删了，B 设备不知道，
  下次同步会把已删记录重新传回云端

### 3.2 RLS 策略

```sql
alter table public.schedules  enable row level security;
alter table public.classes    enable row level security;
alter table public.students   enable row level security;
alter table public.attendance enable row level security;

-- 四张表统一模式（以 attendance 为例，其余同）
create policy "own rows" on public.attendance
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on public.schedules  to authenticated;
grant select, insert, update on public.classes    to authenticated;
grant select, insert, update on public.students   to authenticated;
grant select, insert, update on public.attendance to authenticated;
```

> 不授予 delete 权限，从数据库层面强制软删除。

### 3.3 配额守卫

在 `attendance` 上用触发器统计单用户数据量，超过阈值时拒绝插入并给出明确错误。
初版阈值：单用户 **8 MB 软提醒 / 12 MB 硬拒绝**（正常用量 0.25 MB/年，留足余量）。

---

## 4. 同步引擎

### 4.1 原则：本地优先

所有读写先落本地，再由同步引擎与云端对齐。好处：

- 断网可用（教室没信号照样点名）
- 界面零延迟
- 同步失败不影响当次使用

### 4.2 记录级增量同步

不做整块覆盖。整块覆盖会导致：手机点完名同步到云端后，电脑上仍开着旧页面，
一旦同步就把手机的记录整体冲掉。

同步流程：

1. **推**：把本地 `updated_at > lastSyncedAt` 的记录批量 upsert 到云端
2. **拉**：把云端 `updated_at > lastSyncedAt` 的记录拉回本地
3. **冲突**：同一条记录两端都改过 → 取 `updated_at` 较新的一方（LWW），
   被覆盖的一方记入冲突日志，界面提示"此记录在其他设备上有更新"
4. **删除**：一律走 `deleted_at` 标记，同步时下发删除标记

### 4.3 触发时机（已定：立刻同步 + 离线自动恢复）

**已拍板的决策（2026-09-06 与路宽确认）：**

| 决策点 | 选择 | 说明 |
| --- | --- | --- |
| 同步时机 | **保存后立刻同步** | 点完保存考勤即上传云端，实时性优先；数据量小（每次几十条）不会卡 |
| 离线恢复 | **自动同步** | 网络恢复后后台自动补传，不靠老师手动点按钮 |
| 冲突处理 | **LWW（后保存赢）** | 同一条记录两端都改过，取 `updated_at` 较新的一方；被覆盖方记冲突日志 |
| 老数据迁移 | **手动迁移** | 首次登录后检测本地有历史数据，显示显眼提示条「检测到本地历史数据，点击迁移到云端」，老师点确认才上传 |

具体触发点：

- 页面加载后自动同步一次（拉取云端最新）
- 每次保存考勤后**立即**同步（不做延迟，实时优先）
- 网络从离线恢复时自动同步（`online` 事件触发）
- 保留「立即同步」手动入口作为兜底

### 4.4 状态可见

界面右上角常驻同步状态：已同步 / 同步中 / 离线（N 条待同步）/ 同步失败。
避免出现"老师以为存了其实没传上去"。

---

## 5. 对现有代码的影响

### 5.1 保持 commentStorage 接口不变

关键设计：**保留 `commentStorage` 现有全部方法签名**，
只把内部数据源从本地改为「本地缓存 + 云端同步」。

- `getSchedules` / `saveSchedule` / `deleteSchedule` → 云端
- `getAttendanceRecords` / `saveAttendanceRecord` → 云端
- `getStatistics` → 仍是前端聚合（一学期仅 144 条记录，前端足够快，
  无需写服务端聚合函数，业务逻辑零改动）

**统计只做班级维度**（每个班的上课次数、出勤人次、请假人次、销假、
调课、补课、体验生、评语数、出勤率），不做学生维度汇总，也不做趋势曲线。
因此 `getStatistics` 现有实现**完全不动**，只需保证它读到的数据来自同一个数据源。
- `getCommentRecords` / `saveCommentRecord` → 保持本地
- `getTags` / `getTemplates` / `settings` → 保持本地

上层 `app.js` 的考勤、统计、导出逻辑基本不动。

### 5.2 必须同时修掉的本地隐患

评语留本地，因此以下问题依然存在，需独立修复：

1. **`save()` 静默失败**：改为返回明确结果，失败时弹醒目提示而不是只打日志；
   所有调用点检查返回值
2. **容量水位**：本地数据超过 3MB 时提示导出备份
3. **版本迁移**：`version` 不匹配时执行迁移而不是直接清空

---

## 6. 学期归档与导出

- 一份 `schedules` 记录 = 一个学期，新学期即新建/重新上传课表
- 旧学期标记 `archived_at`，保留只读
- 云端最多保留 **1 年**：超过 1 年的数据，在老师登录时提示
  「N 个学期的考勤已到期，建议导出后清理」
- 导出格式沿用现有 Excel 报表能力，并补充 JSON 原始备份

---

## 7. 实施里程碑

| 阶段 | 内容 | 预估 |
| --- | --- | --- |
| M1 | 建表 SQL + RLS + 配额守卫，在 Supabase 执行并验证（脚本已产出：`docs/cloud-sync-migration.sql`，**已执行并验证通过 2026-09-06**） | 0.5 天 |
| M2 | 修本地隐患：静默失败提示、容量水位、版本迁移 | 0.5 天 |
| M3 | 同步引擎：本地优先、记录级增量、软删除、冲突 LWW | 3 天 |
| M4 | 接入 commentStorage，课表/考勤改走云端，统计与导出回归 | 2 天 |
| M5 | 同步状态 UI、学期归档提示、老数据一键上传迁移、多设备联调 | 2 天 |

合计约 8 个工作日。

**建议顺序**：先做 M2（纯止血，当天可上线，不依赖云端），再做 M1 + M3。

### 7.1 当前进度（2026-09-06）

| 阶段 | 状态 |
| --- | --- |
| M1 建表 + RLS + 配额守卫 | ✅ 已执行并验证（RLS 隔离 A/B 互不可见、软删除 delete 被拒） |
| M2 修本地隐患 | ✅ 代码完成（版本迁移备份、静默失败提示、容量水位），**未 git push** |
| M3 同步引擎 | ⬜ 未开始（四个决策点已定：立刻同步 + 离线自动 + LWW + 手动迁移） |
| M4 接入 commentStorage | ⬜ 未开始 |
| M5 UI + 归档 + 迁移 + 联调 | ⬜ 未开始 |

---

## 8. 风险与未决问题

1. **多设备并发冲突**：采用 LWW，极端情况下会覆盖。当前场景（电脑为主、
   偶尔手机点名）冲突概率低，可接受。若后续出现高频并发，需升级为
   字段级合并或操作日志（CRDT）
2. **学生隐私合规**：学生姓名与出勤属于未成年人个人信息，上云后需在
   隐私说明中明确告知存储位置与用途
3. **老数据迁移**：现有老师本地已有课表与考勤，需提供「一键上传到云端」；
   本地 `id_xxx` 格式的字符串 id 需映射为云端 uuid
4. **未决**：课表是否需要支持多名老师共享（机构场景）？当前设计按
   单老师独占设计，如需共享要额外引入成员表与角色权限
