create table if not exists public.notification_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

alter table public.notification_subscriptions
  add column if not exists timezone text not null default 'UTC',
  add column if not exists user_agent text not null default '',
  add column if not exists updated_at timestamptz not null default now();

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

alter table public.notification_subscriptions enable row level security;
alter table public.push_reminders enable row level security;
alter table public.notification_deliveries enable row level security;

drop policy if exists "Users manage their notification subscriptions" on public.notification_subscriptions;
create policy "Users manage their notification subscriptions"
  on public.notification_subscriptions for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage their push reminders" on public.push_reminders;
create policy "Users manage their push reminders"
  on public.push_reminders for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.notification_subscriptions to authenticated;
grant select, insert, update, delete on public.push_reminders to authenticated;
revoke all on public.notification_subscriptions from anon;
revoke all on public.push_reminders from anon;
revoke all on public.notification_deliveries from anon, authenticated;

create index if not exists push_reminders_due_idx
  on public.push_reminders (enabled, local_time);
create index if not exists notification_subscriptions_user_idx
  on public.notification_subscriptions (user_id);
