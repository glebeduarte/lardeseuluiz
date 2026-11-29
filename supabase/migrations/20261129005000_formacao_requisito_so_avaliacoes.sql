-- Formação: por enquanto, o pré-requisito considera só a aprovação nas avaliações (as presenças
-- antigas não estão consistentes). Aprovado = aprovado em todas as avaliações publicadas do curso.
create or replace function formacao.aprovado_no_curso(p_user uuid, p_course uuid)
returns boolean
language sql stable security definer set search_path = formacao, public as $$
  with avals as (
    select a.id from formacao.assessments a where a.course_id = p_course and a.status::text = 'published'
  )
  select (select count(distinct t.assessment_id) from formacao.assessment_attempts t
          where t.user_id = p_user and t.passed and t.assessment_id in (select id from avals))
         >= (select count(*) from avals)
$$;
revoke all on function formacao.aprovado_no_curso(uuid, uuid) from public, anon, authenticated;
