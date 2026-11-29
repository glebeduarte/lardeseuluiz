-- Formação: cursos com pré-requisito. Quem não foi aprovado nos cursos exigidos não consegue se inscrever.
-- Aprovado = 70% de presença (link ou aula concluída) e aprovação em todas as avaliações publicadas do curso.

alter table formacao.courses add column if not exists prerequisitos uuid[] not null default '{}';

create or replace function formacao.aprovado_no_curso(p_user uuid, p_course uuid)
returns boolean
language sql stable security definer set search_path = formacao, public as $$
  with total as (
    select count(*)::int as n from formacao.lessons l join formacao.modules m on m.id = l.module_id where m.course_id = p_course
  ),
  pres as (
    select count(*)::int as n from formacao.presencas_efetivas(p_course) pe where pe.user_id = p_user
  ),
  avals as (
    select a.id from formacao.assessments a where a.course_id = p_course and a.status::text = 'published'
  ),
  aprov as (
    select count(distinct t.assessment_id)::int as n from formacao.assessment_attempts t
    where t.user_id = p_user and t.passed and t.assessment_id in (select id from avals)
  )
  select t.n > 0 and p.n * 100 >= 70 * t.n and ap.n >= (select count(*) from avals)
  from total t, pres p, aprov ap
$$;
revoke all on function formacao.aprovado_no_curso(uuid, uuid) from public, anon, authenticated;

-- Cursos exigidos em que a pessoa logada ainda não foi aprovada.
create or replace function formacao.requisitos_pendentes(p_course uuid)
returns table (course_id uuid, title text)
language sql stable security definer set search_path = formacao, public as $$
  select c.id, c.title
  from formacao.courses alvo
  cross join lateral unnest(alvo.prerequisitos) as r(id)
  join formacao.courses c on c.id = r.id
  where alvo.id = p_course
    and (auth.uid() is null or not formacao.aprovado_no_curso(auth.uid(), c.id))
  order by c.title
$$;
revoke all on function formacao.requisitos_pendentes(uuid) from public;
grant execute on function formacao.requisitos_pendentes(uuid) to anon, authenticated;

-- Barreira no banco: a inscrição feita pelo próprio aluno é recusada se faltar pré-requisito.
-- Admin e operações internas (sem usuário logado) passam.
create or replace function formacao.checar_prerequisitos()
returns trigger
language plpgsql security definer set search_path = formacao, public as $$
begin
  if auth.uid() is null or formacao.is_admin(auth.uid()) then
    return new;
  end if;
  if exists (
    select 1 from formacao.courses alvo cross join lateral unnest(alvo.prerequisitos) as r(id)
    where alvo.id = new.course_id and not formacao.aprovado_no_curso(new.user_id, r.id)
  ) then
    raise exception 'requisitos_pendentes' using hint = 'É preciso estar aprovado nos cursos exigidos.';
  end if;
  return new;
end;
$$;
drop trigger if exists enrollments_prerequisitos on formacao.enrollments;
create trigger enrollments_prerequisitos before insert on formacao.enrollments
  for each row execute function formacao.checar_prerequisitos();

-- ESDE III exige aprovação no ESDE I e no ESDE II; inscrições abertas pela página do curso.
update formacao.courses
set prerequisitos = array['348d7a02-2159-4fee-9aa6-a92cbdc9696f', 'eae5c3e3-16f2-42ef-b595-6665b055a04a']::uuid[],
    enrollment_open = true,
    registration_page_enabled = true
where id = '7050e62e-4ff4-4a50-a002-ad03884eed7e';
