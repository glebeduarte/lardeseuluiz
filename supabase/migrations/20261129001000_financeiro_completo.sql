-- Financeiro completo da Governança.
-- Substitui as tabelas simples "contributions" e "expenses" (vazias no sistema novo) por um livro de lançamentos único,
-- com contas (caixa e banco), categorias, centros de custo, fornecedores e doadores, assinaturas (recorrências de
-- receita e de despesa), contas a pagar e a receber, doações, comprovantes, fechamento mensal e trilha de auditoria.
--
-- Regras de transparência:
-- * Nenhum lançamento é apagado depois de pago: corrige-se cancelando (com motivo) e lançando de novo.
-- * Mês fechado não aceita inclusão nem alteração. Reabrir exige motivo e fica registrado.
-- * Toda inclusão, alteração e cancelamento fica na auditoria, com quem fez, quando e o antes e o depois.
-- * O site mostra o resumo dos meses fechados (governanca.fin_resumo_publico), sem nomes de doadores.
--
-- Acesso: editar = admin, gestão ou permissão de financeiro (módulo Financeiro ou cargo na Secretaria Financeira).
--         ver   = quem edita e a direção (inclui Conselho Fiscal quando tiver a função Direção ou a permissão).

-- ---------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------
create or replace function governanca.pode_financeiro()
returns boolean language sql stable security definer set search_path = governanca, public
as $$
  select auth.uid() is not null and (
    coalesce(governanca.has_role(auth.uid(), 'admin'), false)
    or coalesce(governanca.eh_gestao(), false)
    or coalesce(governanca.current_user_has_permission('modulo_financeiro'), false)
    or coalesce(public.tem_permissao('governanca.financeiro'), false)
  )
$$;

create or replace function governanca.pode_ver_financeiro()
returns boolean language sql stable security definer set search_path = governanca, public
as $$
  select governanca.pode_financeiro() or (auth.uid() is not null and coalesce(governanca.eh_direcao(), false))
$$;
revoke all on function governanca.pode_financeiro(), governanca.pode_ver_financeiro() from public;
grant execute on function governanca.pode_financeiro(), governanca.pode_ver_financeiro() to authenticated;

-- ---------------------------------------------------------------------
-- Cadastros
-- ---------------------------------------------------------------------
create table if not exists governanca.fin_contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'banco' check (tipo in ('caixa', 'banco', 'poupanca', 'aplicacao', 'carteira_digital')),
  banco text,
  agencia text,
  numero text,
  chave_pix text,
  saldo_inicial numeric(12,2) not null default 0,
  data_saldo_inicial date not null default current_date,
  ativa boolean not null default true,
  ordem int not null default 100,
  observacoes text,
  criado_em timestamptz not null default now()
);

create table if not exists governanca.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null check (tipo in ('receita', 'despesa')),
  grupo text,
  ativa boolean not null default true,
  ordem int not null default 100,
  unique (tipo, nome)
);

create table if not exists governanca.fin_centros (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  descricao text,
  ativo boolean not null default true,
  ordem int not null default 100
);

-- Fornecedores, prestadores, doadores externos e outras pessoas ou empresas sem cadastro na casa.
create table if not exists governanca.fin_contrapartes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'fornecedor' check (tipo in ('fornecedor', 'prestador', 'doador', 'orgao_publico', 'outro')),
  documento text,
  telefone text,
  email text,
  chave_pix text,
  pessoa_id uuid references governanca.people(id) on delete set null,
  ativo boolean not null default true,
  observacoes text,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Assinaturas: compromissos que se repetem (contribuição mensal de associado, aluguel, luz, internet, software...)
-- ---------------------------------------------------------------------
create table if not exists governanca.fin_assinaturas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('receita', 'despesa')),
  descricao text not null,
  valor numeric(12,2) not null check (valor > 0),
  valor_variavel boolean not null default false,
  periodicidade text not null default 'mensal' check (periodicidade in ('mensal', 'bimestral', 'trimestral', 'semestral', 'anual')),
  dia_vencimento int not null default 10 check (dia_vencimento between 1 and 31),
  inicio date not null default date_trunc('month', current_date)::date,
  fim date,
  categoria_id uuid references governanca.fin_categorias(id) on delete set null,
  centro_id uuid references governanca.fin_centros(id) on delete set null,
  conta_id uuid references governanca.fin_contas(id) on delete set null,
  pessoa_id uuid references governanca.people(id) on delete set null,
  contraparte_id uuid references governanca.fin_contrapartes(id) on delete set null,
  forma_pagamento text,
  ativa boolean not null default true,
  observacoes text,
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Lançamentos: um livro só para receitas, despesas e transferências entre contas.
-- Status: previsto (a pagar ou a receber), pago (liquidado), cancelado.
-- "Atrasado" é calculado: previsto com vencimento passado.
-- ---------------------------------------------------------------------
create sequence if not exists governanca.fin_lancamentos_numero_seq;

create table if not exists governanca.fin_lancamentos (
  id uuid primary key default gen_random_uuid(),
  numero bigint not null default nextval('governanca.fin_lancamentos_numero_seq') unique,
  tipo text not null check (tipo in ('receita', 'despesa', 'transferencia')),
  natureza text not null default 'outra' check (natureza in (
    'doacao', 'contribuicao_associado', 'rifa', 'evento', 'venda', 'convenio', 'rendimento', 'outra_receita',
    'conta_fixa', 'compra', 'servico', 'imposto_taxa', 'reembolso', 'outra')),
  descricao text not null,
  valor numeric(12,2) not null check (valor > 0),
  valor_pago numeric(12,2) check (valor_pago is null or valor_pago >= 0),
  juros_multa numeric(12,2) not null default 0,
  desconto numeric(12,2) not null default 0,
  status text not null default 'previsto' check (status in ('previsto', 'pago', 'cancelado')),
  competencia date not null default date_trunc('month', current_date)::date,
  vencimento date,
  data_pagamento date,
  categoria_id uuid references governanca.fin_categorias(id) on delete restrict,
  centro_id uuid references governanca.fin_centros(id) on delete restrict,
  conta_id uuid references governanca.fin_contas(id) on delete restrict,
  conta_destino_id uuid references governanca.fin_contas(id) on delete restrict,
  pessoa_id uuid references governanca.people(id) on delete set null,
  contraparte_id uuid references governanca.fin_contrapartes(id) on delete set null,
  forma_pagamento text check (forma_pagamento is null or forma_pagamento in ('pix', 'dinheiro', 'transferencia', 'boleto', 'cartao_debito', 'cartao_credito', 'debito_automatico', 'cheque', 'outro')),
  documento_numero text,
  -- Doações
  doacao_anonima boolean not null default false,
  doacao_destinacao text check (doacao_destinacao is null or doacao_destinacao in ('livre', 'vinculada')),
  doacao_finalidade text,
  doacao_em_especie boolean not null default false,
  doacao_bens text,
  recibo_emitido_em timestamptz,
  -- Origem
  assinatura_id uuid references governanca.fin_assinaturas(id) on delete set null,
  parcela_numero int,
  parcela_total int,
  grupo_parcelas uuid,
  observacoes text,
  -- Cancelamento
  cancelado_motivo text,
  cancelado_por uuid references auth.users(id) on delete set null,
  cancelado_em timestamptz,
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users(id) on delete set null,
  atualizado_em timestamptz not null default now(),
  constraint fin_lanc_transferencia check (
    (tipo = 'transferencia' and conta_destino_id is not null and conta_id is not null and conta_destino_id <> conta_id)
    or (tipo <> 'transferencia' and conta_destino_id is null)),
  constraint fin_lanc_pago check (status <> 'pago' or (data_pagamento is not null and conta_id is not null)),
  constraint fin_lanc_cancelado check (status <> 'cancelado' or coalesce(trim(cancelado_motivo), '') <> ''),
  constraint fin_lanc_competencia check (competencia = date_trunc('month', competencia)::date)
);
create index if not exists fin_lanc_competencia_idx on governanca.fin_lancamentos (competencia desc);
create index if not exists fin_lanc_vencimento_idx on governanca.fin_lancamentos (vencimento) where status = 'previsto';
create index if not exists fin_lanc_pagamento_idx on governanca.fin_lancamentos (data_pagamento desc);
create index if not exists fin_lanc_pessoa_idx on governanca.fin_lancamentos (pessoa_id);
create unique index if not exists fin_lanc_assinatura_comp_idx on governanca.fin_lancamentos (assinatura_id, competencia) where assinatura_id is not null;

-- Comprovantes e anexos (nota fiscal, recibo, boleto, foto do comprovante PIX)
create table if not exists governanca.fin_anexos (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references governanca.fin_lancamentos(id) on delete cascade,
  caminho text not null,
  nome text not null,
  tamanho bigint,
  tipo_documento text not null default 'comprovante' check (tipo_documento in ('comprovante', 'nota_fiscal', 'recibo', 'boleto', 'contrato', 'outro')),
  enviado_por uuid default auth.uid() references auth.users(id) on delete set null,
  enviado_em timestamptz not null default now()
);
create index if not exists fin_anexos_lanc_idx on governanca.fin_anexos (lancamento_id);

-- Fechamento mensal (balancete). Aprovação do Conselho Fiscal registrada no próprio fechamento.
create table if not exists governanca.fin_fechamentos (
  competencia date primary key check (competencia = date_trunc('month', competencia)::date),
  fechado boolean not null default true,
  fechado_por uuid default auth.uid() references auth.users(id) on delete set null,
  fechado_em timestamptz not null default now(),
  total_receitas numeric(12,2),
  total_despesas numeric(12,2),
  saldo_final numeric(12,2),
  observacoes text,
  aprovado_conselho_em date,
  aprovado_conselho_obs text,
  reaberto_motivo text,
  reaberto_por uuid references auth.users(id) on delete set null,
  reaberto_em timestamptz
);

-- Trilha de auditoria
create table if not exists governanca.fin_auditoria (
  id bigserial primary key,
  tabela text not null,
  registro_id text not null,
  acao text not null,
  antes jsonb,
  depois jsonb,
  usuario uuid default auth.uid(),
  usuario_nome text,
  em timestamptz not null default now()
);
create index if not exists fin_auditoria_registro_idx on governanca.fin_auditoria (tabela, registro_id);
create index if not exists fin_auditoria_em_idx on governanca.fin_auditoria (em desc);

-- ---------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------
create or replace function governanca.fin_mes_fechado(p_comp date)
returns boolean language sql stable security definer set search_path = governanca, public
as $$ select exists (select 1 from governanca.fin_fechamentos f where f.competencia = date_trunc('month', p_comp)::date and f.fechado) $$;

create or replace function governanca.fin_lancamentos_regras()
returns trigger language plpgsql security definer set search_path = governanca, public
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'pago' then
      raise exception 'Lançamento pago não pode ser apagado. Cancele com o motivo.';
    end if;
    if governanca.fin_mes_fechado(old.competencia) then
      raise exception 'O mês % está fechado.', to_char(old.competencia, 'MM/YYYY');
    end if;
    return old;
  end if;

  new.competencia := date_trunc('month', new.competencia)::date;

  if tg_op = 'INSERT' and governanca.fin_mes_fechado(new.competencia) then
    raise exception 'O mês % está fechado. Peça a reabertura para lançar.', to_char(new.competencia, 'MM/YYYY');
  end if;

  if tg_op = 'UPDATE' then
    if governanca.fin_mes_fechado(old.competencia) or governanca.fin_mes_fechado(new.competencia) then
      raise exception 'O mês % está fechado. Peça a reabertura para alterar.', to_char(old.competencia, 'MM/YYYY');
    end if;
    if old.status = 'cancelado' then
      raise exception 'Lançamento cancelado não pode ser alterado.';
    end if;
    if new.status = 'cancelado' and old.status <> 'cancelado' then
      new.cancelado_por := auth.uid();
      new.cancelado_em := now();
    end if;
    new.numero := old.numero;
    new.criado_por := old.criado_por;
    new.criado_em := old.criado_em;
    new.atualizado_por := auth.uid();
    new.atualizado_em := now();
  end if;

  if new.status = 'pago' and new.valor_pago is null then
    new.valor_pago := new.valor + new.juros_multa - new.desconto;
  end if;
  if new.status = 'previsto' then
    new.data_pagamento := null;
    new.valor_pago := null;
  end if;
  if new.tipo = 'transferencia' then
    new.categoria_id := null;
  end if;
  return new;
end $$;

drop trigger if exists fin_lancamentos_regras on governanca.fin_lancamentos;
create trigger fin_lancamentos_regras before insert or update or delete on governanca.fin_lancamentos
  for each row execute function governanca.fin_lancamentos_regras();

create or replace function governanca.fin_auditar()
returns trigger language plpgsql security definer set search_path = governanca, public
as $$
declare
  v_nome text;
  v_id text;
  v_acao text := lower(tg_op);
begin
  select full_name into v_nome from governanca.people where user_id = auth.uid() limit 1;
  v_id := coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id', to_jsonb(new)->>'competencia', to_jsonb(old)->>'competencia');
  if tg_op = 'UPDATE' and tg_table_name = 'fin_lancamentos' then
    if old.status <> 'cancelado' and new.status = 'cancelado' then v_acao := 'cancelamento';
    elsif old.status = 'previsto' and new.status = 'pago' then v_acao := 'baixa';
    elsif old.status = 'pago' and new.status = 'previsto' then v_acao := 'estorno_baixa';
    end if;
  end if;
  insert into governanca.fin_auditoria (tabela, registro_id, acao, antes, depois, usuario_nome)
  values (tg_table_name, v_id, v_acao,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          v_nome);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['fin_lancamentos', 'fin_assinaturas', 'fin_contas', 'fin_categorias', 'fin_centros', 'fin_contrapartes', 'fin_anexos', 'fin_fechamentos']
  loop
    execute format('drop trigger if exists %I on governanca.%I', t || '_auditar', t);
    execute format('create trigger %I after insert or update or delete on governanca.%I for each row execute function governanca.fin_auditar()', t || '_auditar', t);
  end loop;
end $$;

create or replace function governanca.fin_assinaturas_alteracao()
returns trigger language plpgsql set search_path = governanca, public
as $$ begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists fin_assinaturas_alteracao on governanca.fin_assinaturas;
create trigger fin_assinaturas_alteracao before update on governanca.fin_assinaturas
  for each row execute function governanca.fin_assinaturas_alteracao();

-- ---------------------------------------------------------------------
-- Funções de operação
-- ---------------------------------------------------------------------

-- Gera os lançamentos previstos das assinaturas ativas até a data informada (não duplica).
create or replace function governanca.fin_gerar_previstos(p_ate date default (date_trunc('month', current_date) + interval '1 month')::date)
returns int language plpgsql security definer set search_path = governanca, public
as $$
declare
  a record;
  v_comp date;
  v_passo int;
  v_venc date;
  v_total int := 0;
  v_n int;
begin
  if not governanca.pode_financeiro() then raise exception 'Sem permissão.'; end if;
  for a in select * from governanca.fin_assinaturas where ativa loop
    v_passo := case a.periodicidade when 'mensal' then 1 when 'bimestral' then 2 when 'trimestral' then 3 when 'semestral' then 6 else 12 end;
    v_comp := date_trunc('month', a.inicio)::date;
    while v_comp <= date_trunc('month', p_ate)::date and (a.fim is null or v_comp <= a.fim) loop
      if not governanca.fin_mes_fechado(v_comp) then
        v_venc := least(v_comp + (a.dia_vencimento - 1), (v_comp + interval '1 month - 1 day')::date);
        insert into governanca.fin_lancamentos (tipo, natureza, descricao, valor, status, competencia, vencimento,
          categoria_id, centro_id, conta_id, pessoa_id, contraparte_id, forma_pagamento, assinatura_id)
        values (a.tipo,
          case when a.tipo = 'receita' then case when a.pessoa_id is not null then 'contribuicao_associado' else 'outra_receita' end else 'conta_fixa' end,
          a.descricao, a.valor, 'previsto', v_comp, v_venc, a.categoria_id, a.centro_id, a.conta_id, a.pessoa_id,
          a.contraparte_id, a.forma_pagamento, a.id)
        on conflict (assinatura_id, competencia) where assinatura_id is not null do nothing;
        get diagnostics v_n = row_count;
        v_total := v_total + v_n;
      end if;
      v_comp := (v_comp + make_interval(months => v_passo))::date;
    end loop;
  end loop;
  return v_total;
end $$;

-- Saldo de cada conta numa data (saldo inicial + entradas pagas - saídas pagas +/- transferências).
create or replace function governanca.fin_saldos(p_data date default current_date)
returns table (conta_id uuid, nome text, tipo text, saldo numeric)
language sql stable security definer set search_path = governanca, public
as $$
  select c.id, c.nome, c.tipo,
    c.saldo_inicial + coalesce((
      select sum(case
        when l.tipo = 'receita' and l.conta_id = c.id then coalesce(l.valor_pago, l.valor)
        when l.tipo = 'despesa' and l.conta_id = c.id then -coalesce(l.valor_pago, l.valor)
        when l.tipo = 'transferencia' and l.conta_id = c.id then -l.valor
        when l.tipo = 'transferencia' and l.conta_destino_id = c.id then l.valor
        else 0 end)
      from governanca.fin_lancamentos l
      where l.status = 'pago' and l.data_pagamento <= p_data and l.data_pagamento >= c.data_saldo_inicial
        and (l.conta_id = c.id or l.conta_destino_id = c.id)), 0)
  from governanca.fin_contas c
  where governanca.pode_ver_financeiro()
  order by c.ordem, c.nome
$$;

-- Fecha o mês, gravando os totais do balancete.
create or replace function governanca.fin_fechar_mes(p_comp date, p_obs text default null)
returns void language plpgsql security definer set search_path = governanca, public
as $$
declare
  v_comp date := date_trunc('month', p_comp)::date;
  v_rec numeric; v_desp numeric; v_saldo numeric;
begin
  if not governanca.pode_financeiro() then raise exception 'Sem permissão.'; end if;
  select coalesce(sum(coalesce(valor_pago, valor)) filter (where tipo = 'receita'), 0),
         coalesce(sum(coalesce(valor_pago, valor)) filter (where tipo = 'despesa'), 0)
    into v_rec, v_desp
    from governanca.fin_lancamentos where status = 'pago' and competencia = v_comp;
  select coalesce(sum(saldo), 0) into v_saldo from governanca.fin_saldos((v_comp + interval '1 month - 1 day')::date);
  insert into governanca.fin_fechamentos (competencia, fechado, fechado_por, fechado_em, total_receitas, total_despesas, saldo_final, observacoes)
  values (v_comp, true, auth.uid(), now(), v_rec, v_desp, v_saldo, p_obs)
  on conflict (competencia) do update set fechado = true, fechado_por = auth.uid(), fechado_em = now(),
    total_receitas = excluded.total_receitas, total_despesas = excluded.total_despesas,
    saldo_final = excluded.saldo_final, observacoes = coalesce(excluded.observacoes, governanca.fin_fechamentos.observacoes);
end $$;

create or replace function governanca.fin_reabrir_mes(p_comp date, p_motivo text)
returns void language plpgsql security definer set search_path = governanca, public
as $$
begin
  if not governanca.pode_financeiro() then raise exception 'Sem permissão.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo da reabertura.'; end if;
  update governanca.fin_fechamentos
     set fechado = false, reaberto_motivo = p_motivo, reaberto_por = auth.uid(), reaberto_em = now(), aprovado_conselho_em = null
   where competencia = date_trunc('month', p_comp)::date;
end $$;

-- Resumo público para a página de Transparência: só meses fechados, por categoria, sem nomes.
create or replace function governanca.fin_resumo_publico(p_ano int)
returns table (competencia date, tipo text, categoria text, total numeric, aprovado_conselho_em date)
language sql stable security definer set search_path = governanca, public
as $$
  select l.competencia, l.tipo, coalesce(c.nome, 'Sem categoria'), sum(coalesce(l.valor_pago, l.valor)), f.aprovado_conselho_em
  from governanca.fin_lancamentos l
  join governanca.fin_fechamentos f on f.competencia = l.competencia and f.fechado
  left join governanca.fin_categorias c on c.id = l.categoria_id
  where l.status = 'pago' and l.tipo in ('receita', 'despesa') and extract(year from l.competencia) = p_ano
  group by 1, 2, 3, 5
  order by 1, 2, 4 desc
$$;

revoke all on function governanca.fin_gerar_previstos(date), governanca.fin_saldos(date), governanca.fin_fechar_mes(date, text),
  governanca.fin_reabrir_mes(date, text), governanca.fin_mes_fechado(date) from public;
grant execute on function governanca.fin_gerar_previstos(date), governanca.fin_saldos(date), governanca.fin_fechar_mes(date, text),
  governanca.fin_reabrir_mes(date, text), governanca.fin_mes_fechado(date) to authenticated;
grant execute on function governanca.fin_resumo_publico(int) to anon, authenticated;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['fin_contas', 'fin_categorias', 'fin_centros', 'fin_contrapartes', 'fin_assinaturas', 'fin_lancamentos', 'fin_anexos']
  loop
    execute format('alter table governanca.%I enable row level security', t);
    execute format('drop policy if exists "Financeiro: ver" on governanca.%I', t);
    execute format('create policy "Financeiro: ver" on governanca.%I for select to authenticated using (governanca.pode_ver_financeiro())', t);
    execute format('drop policy if exists "Financeiro: editar" on governanca.%I', t);
    execute format('create policy "Financeiro: editar" on governanca.%I for all to authenticated using (governanca.pode_financeiro()) with check (governanca.pode_financeiro())', t);
    execute format('revoke all on governanca.%I from anon', t);
    execute format('grant select, insert, update, delete on governanca.%I to authenticated', t);
  end loop;
end $$;

-- Fechamentos: a direção registra a aprovação do Conselho Fiscal; abrir e fechar só pelas funções acima.
alter table governanca.fin_fechamentos enable row level security;
drop policy if exists "Financeiro: ver" on governanca.fin_fechamentos;
create policy "Financeiro: ver" on governanca.fin_fechamentos for select to authenticated using (governanca.pode_ver_financeiro());
drop policy if exists "Financeiro: aprovar" on governanca.fin_fechamentos;
create policy "Financeiro: aprovar" on governanca.fin_fechamentos for update to authenticated
  using (governanca.pode_ver_financeiro()) with check (governanca.pode_ver_financeiro());
revoke all on governanca.fin_fechamentos from anon;
grant select, update (aprovado_conselho_em, aprovado_conselho_obs, observacoes) on governanca.fin_fechamentos to authenticated;

-- Auditoria: só leitura, ninguém altera nem apaga.
alter table governanca.fin_auditoria enable row level security;
drop policy if exists "Financeiro: ver auditoria" on governanca.fin_auditoria;
create policy "Financeiro: ver auditoria" on governanca.fin_auditoria for select to authenticated using (governanca.pode_ver_financeiro());
revoke all on governanca.fin_auditoria from anon, authenticated;
grant select on governanca.fin_auditoria to authenticated;
grant usage on sequence governanca.fin_lancamentos_numero_seq to authenticated;

-- Comprovantes: bucket privado, até 20 MB por arquivo.
insert into storage.buckets (id, name, public, file_size_limit)
values ('financeiro', 'financeiro', false, 20971520)
on conflict (id) do nothing;
drop policy if exists "financeiro: ver" on storage.objects;
create policy "financeiro: ver" on storage.objects for select to authenticated
  using (bucket_id = 'financeiro' and governanca.pode_ver_financeiro());
drop policy if exists "financeiro: enviar" on storage.objects;
create policy "financeiro: enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'financeiro' and governanca.pode_financeiro());
drop policy if exists "financeiro: apagar" on storage.objects;
create policy "financeiro: apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'financeiro' and governanca.pode_financeiro());

-- ---------------------------------------------------------------------
-- Dados iniciais
-- ---------------------------------------------------------------------
insert into governanca.fin_contas (nome, tipo, ordem) values
  ('Caixa (dinheiro)', 'caixa', 10),
  ('Conta bancária principal', 'banco', 20)
on conflict do nothing;

insert into governanca.fin_categorias (tipo, grupo, nome, ordem) values
  ('receita', 'Contribuições', 'Contribuição de associados', 10),
  ('receita', 'Doações', 'Doações em dinheiro', 20),
  ('receita', 'Doações', 'Doações de bens e alimentos', 25),
  ('receita', 'Doações', 'Doações vinculadas a projeto', 30),
  ('receita', 'Campanhas', 'Rifas', 40),
  ('receita', 'Campanhas', 'Eventos e bazares', 50),
  ('receita', 'Campanhas', 'Venda de livros e itens', 60),
  ('receita', 'Outras', 'Convênios e parcerias', 70),
  ('receita', 'Outras', 'Rendimentos financeiros', 80),
  ('receita', 'Outras', 'Outras receitas', 90),
  ('despesa', 'Estrutura', 'Aluguel', 10),
  ('despesa', 'Estrutura', 'Energia elétrica', 20),
  ('despesa', 'Estrutura', 'Água', 30),
  ('despesa', 'Estrutura', 'Internet e telefone', 40),
  ('despesa', 'Estrutura', 'Manutenção e reparos', 50),
  ('despesa', 'Estrutura', 'Limpeza e higiene', 60),
  ('despesa', 'Atividades', 'Material de atendimento', 70),
  ('despesa', 'Atividades', 'Material de estudo e livros', 80),
  ('despesa', 'Atividades', 'Eventos', 90),
  ('despesa', 'Ações sociais', 'Cestas e doações a famílias', 100),
  ('despesa', 'Ações sociais', 'Projetos sociais', 110),
  ('despesa', 'Administração', 'Tarifas bancárias', 120),
  ('despesa', 'Administração', 'Contabilidade e cartório', 130),
  ('despesa', 'Administração', 'Impostos e taxas', 140),
  ('despesa', 'Administração', 'Assinaturas de sistemas', 150),
  ('despesa', 'Administração', 'Material de escritório', 160),
  ('despesa', 'Outras', 'Outras despesas', 200)
on conflict (tipo, nome) do nothing;

insert into governanca.fin_centros (nome, descricao, ordem) values
  ('Casa (geral)', 'Despesas e receitas comuns a toda a casa', 10),
  ('Linha espírita', 'Trabalhos de terça e sábado', 20),
  ('Linha de umbanda', 'Trabalhos de sexta', 30),
  ('Formação', 'ESDE, cursos e biblioteca', 40),
  ('Ações sociais', 'Projetos e atendimento a famílias', 50),
  ('Evangelização', 'Infância e juventude', 60)
on conflict (nome) do nothing;

update public.permissoes set descricao = 'Financeiro: lançamentos, contas a pagar e a receber, doações, assinaturas e prestação de contas'
  where chave = 'governanca.financeiro';
