create table if not exists public.equipment (
  id bigint generated always as identity primary key,
  name text not null,
  type text not null,
  status text not null check (status in ('Available', 'Deployed', 'Maintenance', 'Offline')),
  updated_by text not null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.equipment_logs (
  id bigint generated always as identity primary key,
  equipment_id bigint,
  equipment_name text not null,
  action text not null,
  from_status text,
  to_status text,
  actor text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_equipment_status on public.equipment(status);
create index if not exists idx_equipment_type on public.equipment(type);
create index if not exists idx_equipment_logs_created_at on public.equipment_logs(created_at desc);

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.equipment to authenticated;
grant select, insert on table public.equipment_logs to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.equipment enable row level security;
alter table public.equipment_logs enable row level security;

drop policy if exists "Authenticated users can read equipment" on public.equipment;
create policy "Authenticated users can read equipment"
  on public.equipment for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can insert equipment" on public.equipment;
create policy "Authenticated users can insert equipment"
  on public.equipment for insert
  to authenticated
  with check (true);

drop policy if exists "Authenticated users can update equipment" on public.equipment;
create policy "Authenticated users can update equipment"
  on public.equipment for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated users can delete equipment" on public.equipment;
create policy "Authenticated users can delete equipment"
  on public.equipment for delete
  to authenticated
  using (true);

drop policy if exists "Authenticated users can read logs" on public.equipment_logs;
create policy "Authenticated users can read logs"
  on public.equipment_logs for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can insert logs" on public.equipment_logs;
create policy "Authenticated users can insert logs"
  on public.equipment_logs for insert
  to authenticated
  with check (true);

insert into public.equipment (name, type, status, updated_by)
select v.name, v.type, v.status, 'system'
from (values
  ('EyeROV TUNA-01', 'ROV', 'Deployed'),
  ('EyeROV TUNA-02', 'ROV', 'Available'),
  ('EyeROV TUNA-Mini', 'ROV', 'Available'),
  ('Waterlinked DVL A50', 'Sensor', 'Deployed'),
  ('Valeport MiniIPS2 Depth Sensor', 'Sensor', 'Available'),
  ('Blueprint Oculus M750d', 'Sonar', 'Available'),
  ('Tritech Micron Scanning Sonar', 'Sonar', 'Maintenance'),
  ('Subsea Low-Light Cam 4K', 'Camera', 'Deployed'),
  ('Lumen Subsea LED Array 10K', 'Lighting', 'Available'),
  ('Kevlar Tether Reel 300m', 'Tether', 'Maintenance'),
  ('Fiber Optic Umbilical 500m', 'Tether', 'Available'),
  ('Topside Power Unit 48V', 'Power', 'Available'),
  ('Subsea Li-Ion Battery Pod', 'Power', 'Deployed'),
  ('5-Function Grabber Arm', 'Tooling', 'Offline'),
  ('Waterlinked UBL Positioning', 'Navigation', 'Deployed'),
  ('Topside Pilot Console MK3', 'Control', 'Available'),
  ('Subsea Ethernet Telemetry Mux', 'Telemetry', 'Available')
) as v(name, type, status)
where not exists (
  select 1 from public.equipment e where e.name = v.name
);

insert into public.equipment_logs (equipment_id, equipment_name, action, from_status, to_status, actor)
select e.id, e.name, 'created', null, e.status, 'system'
from public.equipment e
where not exists (
  select 1 from public.equipment_logs l where l.equipment_id = e.id
);
