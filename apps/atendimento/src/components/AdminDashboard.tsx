import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ClipboardCheck, MessageSquarePlus, Printer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { diaFromDate, diaLabel } from "@/lib/sessao";
import { formatDataExtenso, isDiaDeAtendimento } from "@/lib/atendimento-dates";

const QUICK_ACTIONS: { to: string; label: string; icon: LucideIcon; principal?: boolean }[] = [
  { to: "/medium", label: "Fazer a chamada", icon: ClipboardCheck, principal: true },
  { to: "/recepcao/imprimir", label: "Imprimir listas", icon: Printer },
  { to: "/dialogo/novo", label: "Novo diálogo", icon: MessageSquarePlus },
];

// Cor de reserva quando a maca não tem cor cadastrada
const COR_PADRAO = "var(--brand-blue)";

function toIso(d: Date) {
  return d.toISOString().slice(0, 10);
}
function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function AdminDashboard() {
  const { data: s, isLoading } = useQuery({
    queryKey: ["admin-dashboard-full"],
    queryFn: fetchAdminStats,
    staleTime: 30_000,
  });

  if (isLoading || !s) return <DashboardSkeleton />;

  const ref = s.sessaoRef;
  const p = s.presencasHoje;
  const faltas = p.ausente + p.falta_justificada;
  const aguardando = Math.max(s.esperadosHoje - p.total, 0);
  const futura = !ref.isToday && !ref.isPast;
  const tituloSessao = ref.isToday ? "Sessão de hoje" : ref.isPast ? "Última sessão" : "Próxima sessão";

  return (
    <div className="space-y-5 font-['DM_Sans',_var(--font-sans)]">
      {/* ===== Abertura ===== */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[15px] text-muted-foreground">{ref.extenso}</p>
          <h2 className="mt-1 font-['Playfair_Display'] text-[28px] font-bold leading-tight text-foreground sm:text-4xl">
            {tituloSessao}
          </h2>
          <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand-gold-muted px-3 py-1 text-sm font-semibold text-[#8a5a00]">
            <span className="h-2 w-2 rounded-full bg-brand-gold" />
            Atendimento de {s.macas.diaLabel.toLowerCase()}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_ACTIONS.map((a) => (
            <Link
              key={a.to}
              to={a.to}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 text-[15px] font-semibold transition active:scale-[.97]",
                a.principal
                  ? "border-primary bg-primary text-primary-foreground hover:bg-brand-blue-dark hover:border-brand-blue-dark"
                  : "border-border bg-card text-foreground hover:border-brand-blue-light hover:bg-brand-blue-muted",
              )}
            >
              <a.icon className="h-[18px] w-[18px]" />
              {a.label}
            </Link>
          ))}
        </div>
      </div>

      {/* ===== Chamada ===== */}
      <section
        aria-label="Chamada da sessão"
        className="grid gap-5 rounded-3xl bg-primary p-6 text-primary-foreground lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center lg:p-8"
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <p className="font-['Playfair_Display'] text-5xl font-bold leading-none sm:text-6xl">
              {futura ? s.esperadosHoje : p.presente}
              <span className="mt-2 block font-sans text-lg font-medium opacity-90">
                {ref.isToday ? `de ${plural(s.esperadosHoje, "esperado", "esperados")} já chegaram` : ref.isPast ? `de ${plural(s.esperadosHoje, "esperado", "esperados")} vieram` : "consulentes esperados"}
              </span>
            </p>
            {ref.isToday && (
              <p className="max-w-[34ch] text-base opacity-90">
                {aguardando > 0
                  ? `Faltam ${plural(aguardando, "consulente", "consulentes")} chegar.`
                  : "Todos os esperados já foram registrados."}
              </p>
            )}
          </div>
          <BarraPresenca presentes={p.presente} aguardando={aguardando} faltas={faltas} distancia={p.atendimento_distancia} />
        </div>
        {s.alertasAtivos > 0 ? (
          <Link
            to="/relatorios"
            search={{ aba: "alertas" } as never}
            className="flex items-start gap-3 rounded-2xl bg-card p-4 text-foreground transition hover:ring-[3px] hover:ring-brand-gold"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-red-muted text-destructive">
              <AlertTriangle className="h-[18px] w-[18px]" />
            </span>
            <span>
              <strong className="block">{plural(s.alertasAtivos, "consulente pede", "consulentes pedem")} cuidado</strong>
              <span className="text-sm text-muted-foreground">
                Têm alerta sensível na ficha e estão em passe. Veja quem são antes de começar.
              </span>
            </span>
          </Link>
        ) : (
          <div className="rounded-2xl bg-white/10 p-4 text-sm">
            <strong className="block text-base">Nenhum alerta sensível</strong>
            Nenhum consulente em passe tem alerta na ficha.
          </div>
        )}
      </section>

      {/* ===== Macas e consulentes ===== */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Bloco titulo={`Macas de ${s.macas.diaLabel.toLowerCase()}`} nota="Cada bolinha é um lugar. Toque na maca para ver a lista.">
          {s.macas.ocupacao.length === 0 ? (
            <Vazio texto={`Nenhuma maca ativa para ${s.macas.diaLabel.toLowerCase()}.`} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {s.macas.ocupacao.map((m) => (
                  <MacaCartao key={m.id} {...m} />
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
                <span>
                  <b className="text-xl">{s.macas.ocupadosDia}</b> de {s.macas.capacidadeDia} lugares ocupados ({s.macas.ocupacaoMediaPct}%)
                </span>
                <span className="text-muted-foreground">
                  <b className="text-xl text-emerald-700">{s.macas.vagasHoje}</b> vagas para novos consulentes
                </span>
              </div>
            </>
          )}
        </Bloco>

        <Bloco titulo="Consulentes">
          <div className="grid grid-cols-2 gap-3">
            <Numero valor={s.consulentes.emTratamento} rotulo="em passe agora" />
            <Numero valor={s.consulentes.novos7} rotulo="chegaram nos últimos 7 dias" />
            <Numero valor={s.dialogoPendente} rotulo="esperam o diálogo" tom="atencao" />
            <Numero valor={s.consulentes.proximosFim} rotulo="terminam o ciclo na próxima sessão" tom="atencao" />
            <Numero valor={s.consulentes.novos30} rotulo="novos em 30 dias" />
            <Numero valor={s.consulentes.canceladosMes} rotulo="saíram do passe este mês" tom="alerta" />
          </div>
        </Bloco>
      </div>

      {/* ===== Histórico e motivos ===== */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Bloco titulo="Últimas 8 sessões" nota={`Presença média de ${s.historico.presencaMediaPct}%`}>
          <Tendencia sessoes={s.historico.sessoes8} />
        </Bloco>
        <Bloco titulo="Por que procuram a casa">
          {s.motivos.length === 0 ? (
            <Vazio texto="Nenhum motivo registrado nos diálogos." />
          ) : (
            <>
              <ul className="grid gap-3">
                {s.motivos.map((m) => (
                  <li key={m.nome} className="grid grid-cols-[minmax(120px,40%)_1fr_32px] items-center gap-2.5 text-[15px]">
                    <span>{m.nome}</span>
                    <span className="h-3 overflow-hidden rounded-full bg-brand-blue-muted">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(m.qtd / s.motivos[0].qtd) * 100}%` }} />
                    </span>
                    <b className="text-right">{m.qtd}</b>
                  </li>
                ))}
              </ul>
              <p className="mt-3.5 text-sm text-muted-foreground">Motivos marcados no diálogo. Um consulente pode ter mais de um.</p>
            </>
          )}
        </Bloco>
      </div>

      {/* ===== Voluntários ===== */}
      <Bloco titulo="Voluntários do atendimento">
        <div className="flex flex-wrap gap-2">
          <Pessoa valor={s.equipe.mediuns} rotulo="médiuns" extra={s.equipe.mediunsSemMaca > 0 ? `${s.equipe.mediunsSemMaca} sem maca` : undefined} />
          <Pessoa valor={s.equipe.dialogadores} rotulo="dialogadores" />
          <Pessoa valor={s.equipe.acolhimento} rotulo="no acolhimento" />
          <Pessoa valor={s.equipe.admins} rotulo="administradores" />
          <Pessoa valor={s.equipe.dialogosMes} rotulo="diálogos no mês" />
        </div>
      </Bloco>
    </div>
  );
}

// ============ Peças ============

function Bloco({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border bg-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-['Playfair_Display'] text-2xl font-bold text-foreground">{titulo}</h3>
        {nota && <p className="text-sm text-muted-foreground">{nota}</p>}
      </div>
      {children}
    </section>
  );
}

function Vazio({ texto }: { texto: string }) {
  return <div className="grid min-h-[140px] place-items-center text-center text-sm text-muted-foreground">{texto}</div>;
}

function BarraPresenca({ presentes, aguardando, faltas, distancia }: { presentes: number; aguardando: number; faltas: number; distancia: number }) {
  const total = presentes + aguardando + faltas + distancia;
  const partes = [
    { n: presentes, rotulo: "presentes", cor: "#ffffff" },
    { n: aguardando, rotulo: "aguardando", cor: "var(--brand-gold)" },
    { n: faltas, rotulo: "faltas", cor: "#ff8a80" },
    { n: distancia, rotulo: "à distância", cor: "var(--brand-blue-light)" },
  ];
  return (
    <div>
      <div
        className="flex h-[18px] overflow-hidden rounded-full bg-white/20"
        role="img"
        aria-label={partes.map((x) => `${x.n} ${x.rotulo}`).join(", ")}
      >
        {total > 0 && partes.map((x) => <span key={x.rotulo} style={{ width: `${(x.n / total) * 100}%`, background: x.cor }} />)}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:flex sm:flex-wrap sm:gap-x-7">
        {partes.map((x) => (
          <li key={x.rotulo} className="flex items-baseline gap-1.5 text-[15px]">
            <span className="h-3 w-3 self-center rounded" style={{ background: x.cor }} />
            <b className="text-[22px]">{x.n}</b>
            {x.rotulo}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MacaCartao({ id, nome, ocupados, lotacao, cor }: { id: string; nome: string; ocupados: number; lotacao: number; cor: string | null }) {
  const livres = Math.max(lotacao - ocupados, 0);
  const c = cor || COR_PADRAO;
  return (
    <Link
      to="/recepcao/maca/$id"
      params={{ id }}
      className="block rounded-2xl border-t-[6px] bg-background px-3.5 pb-3 pt-3.5 transition hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(0,60,127,.12)]"
      style={{ borderTopColor: c }}
    >
      <div className="flex items-baseline justify-between gap-1.5">
        <strong className="truncate text-base">{nome}</strong>
        <span className="whitespace-nowrap text-[13px] text-muted-foreground">
          {ocupados} de {lotacao}
        </span>
      </div>
      <div className="my-3 grid grid-cols-5 gap-[5px]" aria-hidden>
        {Array.from({ length: Math.max(lotacao, ocupados) }).map((_, i) => (
          <i
            key={i}
            className="aspect-square rounded-full border-[1.5px]"
            style={i < ocupados ? { background: c, borderColor: c } : { background: "#fff", borderColor: "#cdd6e3" }}
          />
        ))}
      </div>
      <p
        className={cn(
          "text-[13px]",
          livres === 0 ? "font-semibold text-destructive" : livres >= 3 ? "font-semibold text-emerald-700" : "text-muted-foreground",
        )}
      >
        {livres === 0 ? "Lotada" : plural(livres, "lugar livre", "lugares livres")}
      </p>
    </Link>
  );
}

function Numero({ valor, rotulo, tom }: { valor: number; rotulo: string; tom?: "atencao" | "alerta" }) {
  return (
    <div
      className={cn(
        "rounded-2xl p-3.5",
        tom === "atencao" ? "bg-brand-gold-muted" : tom === "alerta" ? "bg-brand-red-muted" : "bg-background",
      )}
    >
      <b className={cn("block text-3xl leading-tight", tom === "atencao" && "text-[#8a5a00]", tom === "alerta" && "text-destructive")}>
        {valor}
      </b>
      <span className="text-sm text-muted-foreground">{rotulo}</span>
    </div>
  );
}

function Pessoa({ valor, rotulo, extra }: { valor: number; rotulo: string; extra?: string }) {
  return (
    <span className="flex items-center gap-2.5 rounded-full bg-background py-2 pl-2 pr-4 text-[15px]">
      <b className="grid h-9 min-w-9 place-items-center rounded-full bg-brand-blue-muted px-1.5 text-primary">{valor}</b>
      {rotulo}
      {extra && <em className="not-italic text-[13px] font-semibold text-[#8a5a00]">{extra}</em>}
    </span>
  );
}

function Tendencia({ sessoes }: { sessoes: { label: string; presentes: number; faltas: number; emergencia: number }[] }) {
  if (sessoes.length === 0) return <Vazio texto="Ainda não há sessões registradas." />;
  const max = Math.max(...sessoes.map((x) => x.presentes + x.faltas + x.emergencia), 1);
  const cols = { gridTemplateColumns: `repeat(${sessoes.length}, minmax(0,1fr))` };
  const desc = sessoes.map((x) => `${x.label}: ${x.presentes} presentes, ${x.faltas} faltas`).join("; ");
  return (
    <>
      <div className="mt-1.5 grid h-[170px] items-end gap-2" style={cols} role="img" aria-label={desc}>
        {sessoes.map((x) => (
          <div key={x.label} className="flex h-full flex-col justify-end gap-0.5" title={`${x.presentes} presentes, ${x.faltas} faltas, ${x.emergencia} emergências`}>
            {x.emergencia > 0 && <span className="rounded-[5px] bg-destructive" style={{ height: `${(x.emergencia / max) * 100}%` }} />}
            {x.faltas > 0 && <span className="rounded-[5px] bg-brand-gold" style={{ height: `${(x.faltas / max) * 100}%` }} />}
            <span className="rounded-[5px] bg-primary" style={{ height: `${(x.presentes / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 grid gap-2 text-center text-xs text-muted-foreground" style={cols}>
        {sessoes.map((x) => (
          <span key={x.label}>{x.label}</span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-primary" />Presentes</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-brand-gold" />Faltas</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-destructive" />Emergências</span>
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Carregando o painel">
      <div className="h-24 animate-pulse rounded-3xl bg-muted" />
      <div className="h-48 animate-pulse rounded-3xl bg-muted" />
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="h-72 animate-pulse rounded-3xl bg-muted" />
        <div className="h-72 animate-pulse rounded-3xl bg-muted" />
      </div>
    </div>
  );
}

// ----------------- Data fetching & aggregation -----------------

async function fetchAdminStats() {
  const today = new Date();
  const diaAtual = diaFromDate(today);
  const todayIso = toIso(today);
  const d7Iso = toIso(daysAgo(7));
  const d30Iso = toIso(daysAgo(30));
  const monthStartIso = toIso(startOfMonth(today));

  const [
    consulentesRes,
    designacoesRes,
    macasRes,
    sessoesRes,
    sessaoHojeRes,
    userRolesRes,
    macaMediunsRes,
  ] = await Promise.all([
    supabase
      .from("consulentes")
      .select(
        "id, created_at, ideias_suicidas, dialogo_pendente, motivo_saude_fisica, motivo_saude_mental, motivo_saude_espiritual, motivo_conflitos_familiares, indicacao_saude, indicacao_chakras, indicacao_harmonizacao, indicacao_mediunidade, indicacao_desobsessao_leve, indicacao_desobsessao, encaminhamento_passes",
      )
      .limit(5000),
    supabase
      .from("designacoes")
      .select("id, status, sessoes_realizadas, sessoes_totais, created_at, closed_at, maca_id, consulente_id")
      .limit(5000),
    supabase.from("macas").select("id, numero, nome, cor_hex, ativa, dia, lotacao_max"),
    supabase
      .from("sessoes")
      .select("id, data, tipo")
      .order("data", { ascending: false }),
    supabase.from("sessoes").select("id, data, tipo").eq("data", todayIso).maybeSingle(),
    supabase.from("user_roles").select("user_id, role"),
    supabase.from("maca_mediuns").select("user_id, maca_id"),
  ]);

  const consulentes = consulentesRes.data ?? [];
  const designacoes = designacoesRes.data ?? [];
  const macas = macasRes.data ?? [];
  const sessoes = sessoesRes.data ?? [];
  const sessaoHoje = sessaoHojeRes.data ?? null;
  const userRoles = userRolesRes.data ?? [];
  const macaMediuns = macaMediunsRes.data ?? [];

  // sessões passadas/hoje em ordem decrescente
  const sessoesPast = sessoes.filter((s) => s.data <= todayIso);
  const sessoesFuture = sessoes.filter((s) => s.data > todayIso).sort((a, b) => (a.data < b.data ? -1 : 1));

  // Sessão de referência: hoje > próxima futura > última passada
  const sessaoRefRow =
    sessaoHoje ?? sessoesFuture[0] ?? sessoesPast[0] ?? null;
  const sessaoRefIso = sessaoRefRow?.data ?? todayIso;
  const sessaoRefDate = new Date(sessaoRefIso + "T12:00:00");
  const sessaoRef = {
    iso: sessaoRefIso,
    label: sessaoRefDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    isToday: sessaoRefIso === todayIso,
    isPast: sessaoRefIso < todayIso,
    extenso: formatDataExtenso(sessaoRefIso),
    ehDiaDeAtendimento: isDiaDeAtendimento(today),
  };
  const diaReferencia: ReturnType<typeof diaFromDate> = sessaoRefRow
    ? (sessaoRefRow.tipo as ReturnType<typeof diaFromDate>)
    : diaAtual;

  const last8 = sessoesPast.slice(0, 8);
  const idsRelevantes = Array.from(
    new Set([sessaoRefRow?.id, ...last8.map((x) => x.id)].filter(Boolean) as string[]),
  );
  const presencasRes = idsRelevantes.length
    ? await supabase.from("presencas").select("sessao_id, status").in("sessao_id", idsRelevantes)
    : { data: [] as Array<{ sessao_id: string; status: string }> };
  const presencas = presencasRes.data ?? [];


  const macasDoDia = macas.filter((m) => m.ativa && m.dia === diaReferencia);
  const macasDoDiaIds = new Set(macasDoDia.map((m) => m.id));
  const designacoesAtivasDia = designacoes.filter(
    (d) => d.status === "ativa" && macasDoDiaIds.has(d.maca_id),
  );
  const ocupacaoPorMaca = new Map<string, number>();
  designacoesAtivasDia.forEach((d) => {
    ocupacaoPorMaca.set(d.maca_id, (ocupacaoPorMaca.get(d.maca_id) ?? 0) + 1);
  });

  const presencasRefArr = presencas.filter((p) => p.sessao_id === sessaoRefRow?.id);
  const presencasHoje = {
    presente: presencasRefArr.filter((p) => p.status === "presente").length,
    ausente: presencasRefArr.filter((p) => p.status === "ausente").length,
    falta_justificada: presencasRefArr.filter((p) => p.status === "falta_justificada").length,
    emergencia: presencasRefArr.filter((p) => p.status === "emergencia").length,
    atendimento_distancia: presencasRefArr.filter((p) => p.status === "atendimento_distancia").length,
    total: presencasRefArr.length,
  };


  const macasNoDiaLotadas = macasDoDia.filter(
    (m) => (ocupacaoPorMaca.get(m.id) ?? 0) >= (m.lotacao_max ?? 10),
  ).length;

  const consulentesEmTratamentoIds = new Set(
    designacoes.filter((d) => d.status === "ativa").map((d) => d.consulente_id),
  );
  const consulentesAlertaAtivos = consulentes.filter(
    (c) => c.ideias_suicidas && consulentesEmTratamentoIds.has(c.id),
  ).length;

  const novos7 = consulentes.filter((c) => c.created_at >= d7Iso).length;
  const novos30 = consulentes.filter((c) => c.created_at >= d30Iso).length;

  const proximosFim = designacoes.filter(
    (d) => d.status === "ativa" && (d.sessoes_totais ?? 0) - (d.sessoes_realizadas ?? 0) <= 1,
  ).length;

  const encerradosMes = designacoes.filter(
    (d) => d.status === "concluida" && d.closed_at && d.closed_at >= monthStartIso,
  ).length;
  const canceladosMes = designacoes.filter(
    (d) => d.status === "cancelada" && d.closed_at && d.closed_at >= monthStartIso,
  ).length;

  const concluidasComDuracao = designacoes.filter(
    (d) => d.status === "concluida" && d.closed_at && d.created_at,
  );
  const duracaoMediaDias =
    concluidasComDuracao.length === 0
      ? null
      : Math.round(
          concluidasComDuracao.reduce(
            (acc, d) =>
              acc +
              (new Date(d.closed_at!).getTime() - new Date(d.created_at).getTime()) /
                (1000 * 60 * 60 * 24),
            0,
          ) / concluidasComDuracao.length,
        );

  const cadastros30 = build30dSeries(consulentes.map((c) => c.created_at));

  const motivos = [
    { nome: "Saúde física", qtd: consulentes.filter((c) => c.motivo_saude_fisica).length },
    { nome: "Saúde mental", qtd: consulentes.filter((c) => c.motivo_saude_mental).length },
    { nome: "Saúde espiritual", qtd: consulentes.filter((c) => c.motivo_saude_espiritual).length },
    { nome: "Conflitos familiares", qtd: consulentes.filter((c) => c.motivo_conflitos_familiares).length },
  ]
    .filter((m) => m.qtd > 0)
    .sort((a, b) => b.qtd - a.qtd);

  const encaminhamentos = [
    { nome: "Passes", qtd: consulentes.filter((c) => c.encaminhamento_passes).length },
    { nome: "Saúde", qtd: consulentes.filter((c) => c.indicacao_saude).length },
    { nome: "Chakras", qtd: consulentes.filter((c) => c.indicacao_chakras).length },
    { nome: "Harmonização", qtd: consulentes.filter((c) => c.indicacao_harmonizacao).length },
    { nome: "Mediunidade", qtd: consulentes.filter((c) => c.indicacao_mediunidade).length },
    { nome: "Desobs. leve", qtd: consulentes.filter((c) => c.indicacao_desobsessao_leve).length },
    { nome: "Desobsessão", qtd: consulentes.filter((c) => c.indicacao_desobsessao).length },
  ]
    .filter((e) => e.qtd > 0)
    .sort((a, b) => b.qtd - a.qtd);

  const macasAtivas = macas.filter((m) => m.ativa).length;
  const macasInativas = macas.length - macasAtivas;
  const vagasHoje = macasDoDia.reduce(
    (acc, m) => acc + Math.max((m.lotacao_max ?? 10) - (ocupacaoPorMaca.get(m.id) ?? 0), 0),
    0,
  );
  const capacidadeDia = macasDoDia.reduce((acc, m) => acc + (m.lotacao_max ?? 10), 0);
  const ocupadosDia = macasDoDia.reduce((acc, m) => acc + (ocupacaoPorMaca.get(m.id) ?? 0), 0);
  const ocupacaoMediaPct = capacidadeDia === 0 ? 0 : Math.round((ocupadosDia / capacidadeDia) * 100);
  const ocupacao = macasDoDia
    .slice()
    .sort((a, b) => a.numero - b.numero)
    .map((m) => ({
      id: m.id,
      numero: m.numero,
      nome: m.nome || `Maca ${m.numero}`,
      lotacao: m.lotacao_max ?? 10,
      ocupados: ocupacaoPorMaca.get(m.id) ?? 0,
      cor: m.cor_hex,
    }));

  const rolesByUser = new Map<string, Set<string>>();
  userRoles.forEach((r) => {
    if (!rolesByUser.has(r.user_id)) rolesByUser.set(r.user_id, new Set());
    rolesByUser.get(r.user_id)!.add(r.role);
  });
  const mediuns = [...rolesByUser.values()].filter((s) => s.has("medium")).length;
  const dialogadores = [...rolesByUser.values()].filter((s) => s.has("dialogador")).length;
  const acolhimento = [...rolesByUser.values()].filter((s) => s.has("recepcao")).length;
  const admins = [...rolesByUser.values()].filter((s) => s.has("admin")).length;
  const mediunsComMaca = new Set(macaMediuns.map((m) => m.user_id));
  const mediunsSemMaca = [...rolesByUser.entries()].filter(
    ([uid, set]) => set.has("medium") && !mediunsComMaca.has(uid),
  ).length;

  const dialogos7 = consulentes.filter((c) => c.created_at >= d7Iso).length;
  const dialogosMes = consulentes.filter((c) => c.created_at >= monthStartIso).length;

  const sessoesMes = sessoes.filter((s) => s.data >= monthStartIso && s.data <= todayIso).length;
  const encerradasMes = designacoes.filter(
    (d) => (d.status === "concluida" || d.status === "cancelada") && d.closed_at && d.closed_at >= monthStartIso,
  ).length;
  const taxaConclusaoPct =
    encerradasMes === 0 ? 0 : Math.round((encerradosMes / encerradasMes) * 100);

  const sessoes8 = last8
    .slice()
    .reverse()
    .map((s) => {
      const ps = presencas.filter((p) => p.sessao_id === s.id);
      return {
        label: new Date(s.data + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        presentes: ps.filter((p) => p.status === "presente" || p.status === "atendimento_distancia").length,
        faltas: ps.filter((p) => p.status === "ausente" || p.status === "falta_justificada").length,
        emergencia: ps.filter((p) => p.status === "emergencia").length,
      };
    });
  const totalPres = sessoes8.reduce((a, x) => a + x.presentes + x.faltas + x.emergencia, 0);
  const totalPresent = sessoes8.reduce((a, x) => a + x.presentes, 0);
  const presencaMediaPct = totalPres === 0 ? 0 : Math.round((totalPresent / totalPres) * 100);

  return {
    diaAtual: diaReferencia,
    sessaoStatus: sessaoHoje ? "aberta" : "não aberta",
    sessaoAberta: !!sessaoHoje,
    sessaoRef,
    esperadosHoje: designacoesAtivasDia.length,

    presencasHoje,
    macasNoDia: macasDoDia.length,
    macasNoDiaLotadas,
    dialogoPendente: consulentes.filter((c) => c.dialogo_pendente).length,
    alertasAtivos: consulentesAlertaAtivos,
    consulentes: {
      total: consulentes.length,
      novos7,
      novos30,
      emTratamento: consulentesEmTratamentoIds.size,
      proximosFim,
      encerradosMes,
      canceladosMes,
      duracaoMediaDias,
    },
    cadastros30,
    motivos,
    macas: {
      ativas: macasAtivas,
      inativas: macasInativas,
      vagasHoje,
      capacidadeDia,
      ocupadosDia,
      limiteMax: Math.max(10, ...macasDoDia.map((m) => m.lotacao_max ?? 10)),
      diaLabel: diaLabel(diaReferencia),
      ocupacaoMediaPct,
      ocupacao,
    },
    equipe: {
      mediuns,
      mediunsSemMaca,
      dialogadores,
      acolhimento,
      admins,
      dialogos7,
      dialogosMes,
    },
    historico: {
      sessoesMes,
      taxaConclusaoPct,
      presencaMediaPct,
      sessoes8,
      encaminhamentos,
    },
  };
}

function build30dSeries(timestamps: string[]) {
  const buckets = new Map<string, number>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    buckets.set(toIso(d), 0);
  }
  timestamps.forEach((ts) => {
    const key = ts.slice(0, 10);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
  });
  return [...buckets.entries()].map(([d, qtd]) => ({
    dia: new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    qtd,
  }));
}


