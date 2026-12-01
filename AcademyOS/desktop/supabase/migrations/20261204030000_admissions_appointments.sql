begin;

create table public.academyos_admission_appointments (
 id uuid primary key default gen_random_uuid(),
 admission_id uuid not null references public.academyos_admissions(id) on delete cascade,
 kind text not null check (kind in ('interview','entrance_test')),
 starts_at timestamp not null check (isfinite(starts_at)),
 location text not null default '' check (length(location)<=160),
 outcome text check (outcome in ('recommended','not_recommended','no_show')),
 notes text not null default '' check (length(notes)<=1000),
 outcome_recorded_at timestamptz,
 updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid references auth.users(id) on delete set null,
 check ((outcome is null and outcome_recorded_at is null and notes='') or
        (outcome is not null and outcome_recorded_at is not null))
);
create index academyos_admission_appointments_application on public.academyos_admission_appointments(admission_id,starts_at);
create index academyos_admission_appointments_upcoming on public.academyos_admission_appointments(starts_at,id) where outcome is null;
create unique index academyos_admission_appointments_current on public.academyos_admission_appointments(admission_id,kind)
 where outcome is distinct from 'no_show';

alter table public.academyos_admission_appointments enable row level security;
revoke all on public.academyos_admission_appointments from public,anon,authenticated;
grant select,insert,update on public.academyos_admission_appointments to service_role;

create function public.academyos_require_admission_outcomes()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if not exists (select 1 from public.academyos_admission_appointments
   where admission_id=new.id and outcome in ('recommended','not_recommended'))
  or exists (select 1 from public.academyos_admission_appointments where admission_id=new.id and outcome is null) then
  raise exception using errcode='22023',message='Record an outcome for all scheduled appointments and complete at least one interview or entrance test before making an offer.';
 end if;
 return new;
end;
$$;

revoke all on function public.academyos_require_admission_outcomes() from public,anon,authenticated;
grant execute on function public.academyos_require_admission_outcomes() to service_role;

create trigger academyos_require_admission_outcomes before update of stage on public.academyos_admissions
 for each row when (new.stage='offered' and old.stage is distinct from new.stage)
 execute function public.academyos_require_admission_outcomes();

create function public.academyos_save_admission_appointment(
 p_workspace uuid,p_setup_revision integer,p_admission uuid,p_revision integer,p_actor uuid,
 p_action text,p_timezone text,p_values jsonb
)
returns void language plpgsql security invoker set search_path=''
as $$
declare
 application public.academyos_admissions;
 appointment public.academyos_admission_appointments;
 appointment_id uuid := (p_values->>'appointmentId')::uuid;
 appointment_kind text := p_values->>'kind';
 appointment_time timestamp := (p_values->>'startsAt')::timestamp;
 appointment_location text := coalesce(btrim(p_values->>'location'),'');
 result text := p_values->>'outcome';
 outcome_notes text := coalesce(btrim(p_values->>'notes'),'');
 local_now timestamp;
begin
 -- Match the admissions update lock order, including when a staff member makes an offer.
 perform 1 from public.academyos_workspaces where id=p_workspace and revision=p_setup_revision for update;
 if not found then
  raise exception using errcode='40001',message='School setup changed. Reload admissions and try again.';
 end if;
 select * into application from public.academyos_admissions
  where id=p_admission and workspace_id=p_workspace and revision=p_revision for update;
 if not found or application.stage not in ('applied','interaction') then
  raise exception using errcode='40001',message='This application changed. Reload admissions and try again.';
 end if;

 if appointment_id is not null then
  select * into appointment from public.academyos_admission_appointments
   where id=appointment_id and admission_id=application.id and outcome is null for update;
  if not found then
   raise exception using errcode='40001',message='This appointment changed. Reload admissions and try again.';
  end if;
  appointment_kind:=appointment.kind;
 end if;

 if not coalesce(appointment_kind in ('interview','entrance_test'),false) then
  raise exception using errcode='22023',message='Choose an interview or entrance test.';
 end if;
 if appointment_id is null and exists (select 1 from public.academyos_admission_appointments
   where admission_id=application.id and kind=appointment_kind and outcome is distinct from 'no_show') then
  raise exception using errcode='40001',message='This application already has an appointment of that type.';
 end if;

 local_now:=timezone(p_timezone,clock_timestamp());
 if p_action='schedule_appointment' then
  if not coalesce(isfinite(appointment_time) and appointment_time>local_now,false) or length(appointment_location)>160 then
   raise exception using errcode='22023',message='Choose a future appointment time in the school’s timezone.';
  end if;
  if appointment_id is null then
   insert into public.academyos_admission_appointments(admission_id,kind,starts_at,location,updated_by)
   values(application.id,appointment_kind,appointment_time,appointment_location,p_actor);
  else
   update public.academyos_admission_appointments
   set starts_at=appointment_time,location=appointment_location,updated_at=clock_timestamp(),updated_by=p_actor
   where id=appointment_id;
  end if;
 elsif p_action='record_appointment_outcome' then
  if not coalesce(result in ('recommended','not_recommended','no_show'),false) or length(outcome_notes)>1000 then
   raise exception using errcode='22023',message='Choose an appointment outcome and use at most 1,000 characters for notes.';
  end if;
  appointment_time:=coalesce(appointment.starts_at,appointment_time);
  if not coalesce(isfinite(appointment_time) and appointment_time<=local_now,false) or length(appointment_location)>160 then
   raise exception using errcode='22023',message='Record an outcome after the appointment has started.';
  end if;
  if appointment_id is null then
   insert into public.academyos_admission_appointments
    (admission_id,kind,starts_at,location,outcome,notes,outcome_recorded_at,updated_by)
   values(application.id,appointment_kind,appointment_time,appointment_location,result,outcome_notes,clock_timestamp(),p_actor);
  else
   update public.academyos_admission_appointments
   set outcome=result,notes=outcome_notes,outcome_recorded_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=p_actor
   where id=appointment_id;
  end if;
 else
  raise exception using errcode='22023',message='Choose an available appointment action.';
 end if;

 update public.academyos_admissions set stage='interaction',revision=revision+1 where id=application.id;
 if application.stage='applied' then
  insert into public.academyos_admission_events(admission_id,revision,stage,actor)
  values(application.id,p_revision+1,'interaction',p_actor);
 end if;
end;
$$;

revoke all on function public.academyos_save_admission_appointment(uuid,integer,uuid,integer,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.academyos_save_admission_appointment(uuid,integer,uuid,integer,uuid,text,text,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
