-- ====================================================================
-- MIGRACIÓN 005: TELEMETRÍA DE USO Y BIOMETRÍA ADAPTATIVA (WATCH / HEALTH CONNECT)
-- ====================================================================

-- 1. EVENTOS DE TELEMETRÍA DE USO (Recorrido, permanencia, abandonos, correcciones IA)
create table if not exists public.user_telemetry_events (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  created_at timestamptz default now() not null,
  event_type text check (
    event_type in ('screen_view', 'action_completed', 'action_abandoned', 'ai_correction', 'check_in')
  ) not null,
  screen_name text not null,
  feature_name text not null,
  duration_ms int default 0,
  metadata jsonb default '{}'::jsonb
);

alter table public.user_telemetry_events enable row level security;

create policy "Los usuarios insertan su propia telemetría" on public.user_telemetry_events
  for insert with check (auth.uid() = user_id);

create policy "Los usuarios consultan su propia telemetría" on public.user_telemetry_events
  for select using (
    auth.uid() = user_id
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and (p.is_admin = true or p.role = 'admin')
    )
  );

create index if not exists idx_telemetry_user_date
  on public.user_telemetry_events(user_id, created_at desc);

create index if not exists idx_telemetry_feature
  on public.user_telemetry_events(user_id, feature_name, event_type);

-- 2. BIOMETRÍA DIARIA Y CALIBRACIÓN ADAPTATIVA (Nothing Watch / Health Connect / Apple Health)
create table if not exists public.daily_biometrics (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  date date not null default current_date,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,

  -- Datos crudos del reloj / sensores
  steps int default 0,
  distance_km numeric(6,2) default 0,
  active_calories_watch numeric(7,1) default 0,
  total_calories_watch numeric(7,1) default 0,
  resting_hr int,
  avg_hr int,
  sleep_minutes int,

  -- Valores calibrados por el algoritmo adaptativo de Carga
  calibrated_active_calories numeric(7,1),
  watch_calibration_factor numeric(4,3) default 1.000,
  ewma_weight_kg numeric(5,2),
  estimated_real_tdee int,
  readiness_score int,

  -- Micro check-in subjetivo (1-5) para calibración de fatiga y hambre
  subjective_energy int check (subjective_energy between 1 and 5),
  subjective_hunger int check (subjective_hunger between 1 and 5),

  source text default 'pedometer',
  raw_metrics jsonb default '{}'::jsonb,

  constraint unique_user_date_biometrics unique (user_id, date)
);

alter table public.daily_biometrics enable row level security;

create policy "Los usuarios gestionan sus propios datos biométricos" on public.daily_biometrics
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create index if not exists idx_daily_biometrics_user_date
  on public.daily_biometrics(user_id, date desc);

create trigger update_daily_biometrics_updated_at
  before update on public.daily_biometrics
  for each row execute procedure public.update_updated_at_column();
