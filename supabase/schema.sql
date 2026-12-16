create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  category text not null,
  section text not null check (section in ('Morning', 'Afternoon', 'Evening', 'Anytime')),
  preferred_time text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  priority text not null check (priority in ('essential', 'recommended', 'bonus')),
  frequency text not null,
  weekly_target integer not null default 3 check (weekly_target between 1 and 7),
  weekdays integer[] not null default '{}',
  reminder_time text,
  reminder_message text not null default '',
  reminder_enabled boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.habit_schedules (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  effective_from date not null,
  effective_until date,
  frequency text not null,
  weekdays integer[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.habit_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  unique (user_id, name)
);

create table if not exists public.daily_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null,
  scheduled_date date not null,
  habit_name text not null,
  description text not null default '',
  category text not null,
  section text not null,
  scheduled_time text not null,
  duration_minutes integer not null,
  priority text not null,
  status text not null check (status in ('complete', 'skipped', 'incomplete')),
  updated_at timestamptz not null default now(),
  unique (user_id, habit_id, scheduled_date)
);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  gratitude text not null default '',
  reflection text not null default '',
  intention text not null default '',
  mood text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, entry_date)
);

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  timezone text not null default 'UTC',
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create table if not exists public.push_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_key text not null,
  kind text not null check (kind in ('habit', 'routine')),
  title text not null,
  body text not null,
  local_time time not null,
  timezone text not null default 'UTC',
  weekdays smallint[] not null default array[0, 1, 2, 3, 4, 5, 6]::smallint[],
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_key)
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_id uuid not null references public.push_reminders(id) on delete cascade,
  scheduled_for timestamptz not null,
  status text not null check (status in ('sending', 'sent', 'failed', 'skipped')),
  sent_count integer not null default 0,
  error_message text not null default '',
  created_at timestamptz not null default now(),
  unique (reminder_id, scheduled_for)
);

alter table public.habits enable row level security;
alter table public.habit_schedules enable row level security;
alter table public.habit_categories enable row level security;
alter table public.daily_completions enable row level security;
alter table public.journal_entries enable row level security;
alter table public.user_preferences enable row level security;
alter table public.notification_subscriptions enable row level security;
alter table public.push_reminders enable row level security;
alter table public.notification_deliveries enable row level security;

create policy "Users manage their habits" on public.habits for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage schedules for their habits" on public.habit_schedules for all using (
  exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid())
) with check (
  exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid())
);
create policy "Users manage their categories" on public.habit_categories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their completion history" on public.daily_completions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their journal" on public.journal_entries for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their preferences" on public.user_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their notification subscriptions" on public.notification_subscriptions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their push reminders" on public.push_reminders for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.notification_subscriptions to authenticated;
grant select, insert, update, delete on public.push_reminders to authenticated;
revoke all on public.notification_subscriptions from anon;
revoke all on public.push_reminders from anon;
revoke all on public.notification_deliveries from anon, authenticated;

create index if not exists push_reminders_due_idx
  on public.push_reminders (enabled, local_time);
create index if not exists notification_subscriptions_user_idx
  on public.notification_subscriptions (user_id);
