-- Atendimento: remoção manual de um consulente de uma maca, pela ficha.
-- Serve para corrigir lançamentos errados (designação duplicada, maca trocada por engano).
-- atendimento.remover_da_maca(designação, motivo)
--   Fecha a designação como "cancelada" (closure_reason 'removido_manual'), sem mexer nas outras
--   macas do consulente nem na alta. As presenças já lançadas continuam no histórico.
-- Quem pode: dialogador, administrador ou o médium da maca.

create or replace function atendimento.remover_da_maca(p_designacao uuid, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = atendimento, public as $$
declare
  v_uid uuid := auth.uid();
  d atendimento.designacoes;
  m atendimento.macas;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_txt text;
begin
  if v_uid is null then raise exception 'Entre na plataforma.'; end if;

  select * into d from atendimento.designacoes where id = p_designacao for update;
  if d.id is null then raise exception 'Passagem por maca não encontrada.'; end if;
  if d.status <> 'ativa' then raise exception 'O consulente já não está ativo nesta maca.'; end if;

  if not (atendimento.is_dialogador_or_admin(v_uid)
          or (atendimento.has_role(v_uid, 'medium'::atendimento.app_role) and atendimento.is_medium_of_maca(v_uid, d.maca_id))) then
    raise exception 'Só o dialogador, o administrador ou o médium da maca removem o consulente.';
  end if;

  select * into m from atendimento.macas where id = d.maca_id;

  update atendimento.designacoes
     set status = 'cancelada', closed_at = now(), closure_reason = 'removido_manual',
         observacoes = concat_ws(' · ', nullif(observacoes, ''), 'Removido manualmente' || coalesce('. Motivo: ' || v_motivo, ''))
   where id = d.id;

  v_txt := 'Removido da Maca ' || m.numero || ' · ' || m.nome
        || ' (' || d.sessoes_realizadas || ' de ' || d.sessoes_totais || ' sessões).';
  if v_motivo is not null then v_txt := v_txt || ' Motivo: ' || v_motivo; end if;
  insert into atendimento.consulente_observacoes (consulente_id, autor_id, conteudo) values (d.consulente_id, v_uid, v_txt);

  return jsonb_build_object('mensagem', 'Removido da Maca ' || m.numero || '.');
end $$;

revoke all on function atendimento.remover_da_maca(uuid, text) from public, anon;
grant execute on function atendimento.remover_da_maca(uuid, text) to authenticated;
