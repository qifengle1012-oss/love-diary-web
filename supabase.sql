-- 恋爱日记 · Supabase 建表脚本
-- 在 Supabase 项目里打开 SQL Editor，整段粘贴运行一次即可。

-- 1) 日记本（每对情侣一本，id 就是链接里的「钥匙」）
create table if not exists diaries (
  id uuid primary key,
  me text not null,
  partner text not null,
  start_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 日记条目
create table if not exists entries (
  id uuid primary key,
  diary_id uuid not null references diaries(id) on delete cascade,
  date date not null,
  mood text,
  title text,
  body text,
  created_at timestamptz not null default now()
);

create index if not exists entries_diary_idx on entries (diary_id, date desc, created_at desc);

-- 3) 安全模型：能力链接（capability URL）
-- 不要求登录。diary 的 id 是一个 128 位随机 UUID，无法被枚举，
-- 所以「知道 id 才能读写」等价于「拿到链接才有钥匙」。anon 全放行。
alter table diaries enable row level security;
alter table entries enable row level security;

drop policy if exists "diaries anon read" on diaries;
create policy "diaries anon read" on diaries for select using (true);
drop policy if exists "diaries anon insert" on diaries;
create policy "diaries anon insert" on diaries for insert with check (true);
drop policy if exists "diaries anon update" on diaries;
create policy "diaries anon update" on diaries for update using (true) with check (true);

drop policy if exists "entries anon read" on entries;
create policy "entries anon read" on entries for select using (true);
drop policy if exists "entries anon insert" on entries;
create policy "entries anon insert" on entries for insert with check (true);
drop policy if exists "entries anon delete" on entries;
create policy "entries anon delete" on entries for delete using (true);

-- 4) 实时同步（可选）：两人同时在线时，对方新增的日记会即时出现
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'entries'
  ) then
    alter publication supabase_realtime add table entries;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'diaries'
  ) then
    alter publication supabase_realtime add table diaries;
  end if;
end $$;
