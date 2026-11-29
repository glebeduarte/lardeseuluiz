// Financeiro da Governança: painel, lançamentos, contas a pagar e a receber, doações, assinaturas,
// relatórios de prestação de contas, fechamento mensal, cadastros e histórico de alterações.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, CalendarClock, CheckCircle2, Gift, Loader2, Lock, Paperclip, Plus, Search, Wallet,
} from "lucide-react";
import AppLayout from "@/components/app/AppLayout";
import { CabecalhoPagina, type LinkLslProps } from "@/compartilhado";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import FormLancamento, { type Modelo } from "@/components/financeiro/FormLancamento";
import { Assinaturas, CadastrosFin, Fechamentos, Historico, Relatorios } from "@/components/financeiro/Gestao";
import {
  type Cadastros, type Lancamento, NATUREZAS, FORMAS, atrasado, baixarCSV, carregarCadastros, dataBR, erroAmigavel, fimDoMes, hoje,
  listarLancamentos, listarPendentes, mesAtual, mesExtenso, moeda, rpc, salvar, saldos, semAcento, situacao, somarMeses, valorEfetivo,
} from "@/lib/financeiro";

const LinkRR = ({ href, className, title, onClick, children }: LinkLslProps) => <Link to={href} className={className} title={title} onClick={onClick}>{children}</Link>;
const sel = "flex h-11 rounded-md border border-input bg-background px-3 text-sm";

function useAcesso() {
  return useQuery({
    queryKey: ["fin-acesso"],
    queryFn: async () => {
      const [e, v] = await Promise.all([rpc("pode_financeiro", {}), rpc("pode_ver_financeiro", {})]);
      return { editar: !!e, ver: !!v };
    },
  });
}

// ---------------------------------------------------------------- item de lista
function Linha({ l, cad, abrir, baixar }: { l: Lancamento; cad: Cadastros; abrir: () => void; baixar?: () => void }) {
  const s = situacao(l);
  const quem = l.doacao_anonima ? "Anônimo" : cad.pessoas.find((p) => p.id === l.pessoa_id)?.full_name ?? cad.contrapartes.find((c) => c.id === l.contraparte_id)?.nome;
  const cat = l.tipo === "transferencia"
    ? `${cad.contas.find((c) => c.id === l.conta_id)?.nome} → ${cad.contas.find((c) => c.id === l.conta_destino_id)?.nome}`
    : cad.categorias.find((c) => c.id === l.categoria_id)?.nome;
  const Icone = l.tipo === "receita" ? (l.natureza === "doacao" ? Gift : ArrowUpCircle) : l.tipo === "despesa" ? ArrowDownCircle : ArrowLeftRight;
  const cor = l.tipo === "receita" ? "text-emerald-700" : l.tipo === "despesa" ? "text-red-600" : "text-sky-700";
  const data = l.status === "pago" ? l.data_pagamento : l.vencimento;
  return (
    <div className={`flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 ${l.status === "cancelado" ? "opacity-50" : ""}`}>
      <button onClick={abrir} className="flex flex-1 min-w-0 items-center gap-3 text-left">
        <Icone className={`w-6 h-6 shrink-0 ${cor}`} />
        <div className="min-w-0 flex-1">
          <div className={`font-medium truncate ${l.status === "cancelado" ? "line-through" : ""}`}>{l.descricao}</div>
          <div className="text-xs text-muted-foreground truncate">
            nº {l.numero} · {cat}{quem ? ` · ${quem}` : ""}{data ? ` · ${l.status === "pago" ? "" : "vence "}${dataBR(data)}` : ""}
            {(l.fin_anexos?.length ?? 0) > 0 && <Paperclip className="inline w-3 h-3 ml-1" />}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className={`font-semibold ${cor}`}>{l.tipo === "despesa" ? "-" : ""}{moeda(valorEfetivo(l))}</div>
          <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${s.cor}`}>{s.rotulo}</span>
        </div>
      </button>
      {baixar && l.status === "previsto" && (
        <Button size="sm" variant="outline" className="shrink-0" onClick={baixar}><CheckCircle2 className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">{l.tipo === "receita" ? "Recebi" : "Paguei"}</span></Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- baixa rápida
function useBaixaRapida(cad: Cadastros) {
  const qc = useQueryClient();
  return async (l: Lancamento) => {
    const conta = l.conta_id ?? cad.contas.find((c) => c.ativa && (l.forma_pagamento === "dinheiro" ? c.tipo === "caixa" : c.tipo !== "caixa"))?.id;
    if (!conta) return toast.error("Abra o lançamento e escolha a conta.");
    try {
      await salvar("fin_lancamentos", { status: "pago", data_pagamento: hoje(), conta_id: conta, valor_pago: null }, l.id);
      toast.success(`${l.tipo === "receita" ? "Recebimento" : "Pagamento"} registrado em ${cad.contas.find((c) => c.id === conta)?.nome}. Anexe o comprovante abrindo o lançamento.`);
      qc.invalidateQueries({ queryKey: ["fin"] });
    } catch (e) { toast.error(erroAmigavel(e)); }
  };
}

// ---------------------------------------------------------------- painel
function Painel({ cad, abrir, baixar }: { cad: Cadastros; abrir: (m: Modelo) => void; baixar: (l: Lancamento) => void }) {
  const mes = mesAtual();
  const { data: s = [] } = useQuery({ queryKey: ["fin", "saldos", "hoje"], queryFn: () => saldos() });
  const { data: doMes = [] } = useQuery({ queryKey: ["fin", "lanc", mes, fimDoMes(mes)], queryFn: () => listarLancamentos(mes, fimDoMes(mes)) });
  const { data: pend = [] } = useQuery({ queryKey: ["fin", "pendentes"], queryFn: listarPendentes });
  const { data: ant = [] } = useQuery({ queryKey: ["fin", "lanc", somarMeses(mes, -1), fimDoMes(somarMeses(mes, -1))], queryFn: () => listarLancamentos(somarMeses(mes, -1), fimDoMes(somarMeses(mes, -1))) });

  const pagos = doMes.filter((l) => l.status === "pago");
  const rec = pagos.filter((l) => l.tipo === "receita").reduce((a, l) => a + valorEfetivo(l), 0);
  const desp = pagos.filter((l) => l.tipo === "despesa").reduce((a, l) => a + valorEfetivo(l), 0);
  const doacoes = pagos.filter((l) => l.natureza === "doacao").reduce((a, l) => a + valorEfetivo(l), 0);
  const recAnt = ant.filter((l) => l.status === "pago" && l.tipo === "receita").reduce((a, l) => a + valorEfetivo(l), 0);
  const despAnt = ant.filter((l) => l.status === "pago" && l.tipo === "despesa").reduce((a, l) => a + valorEfetivo(l), 0);
  const total = s.reduce((a, x) => a + Number(x.saldo), 0);
  const limite = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const atrasados = pend.filter(atrasado);
  const proximos = pend.filter((l) => !atrasado(l) && l.vencimento && l.vencimento <= limite);
  const aPagar = pend.filter((l) => l.tipo === "despesa").reduce((a, l) => a + Number(l.valor), 0);
  const aReceber = pend.filter((l) => l.tipo === "receita").reduce((a, l) => a + Number(l.valor), 0);
  const semComprovante = pagos.filter((l) => l.tipo === "despesa" && !(l.fin_anexos?.length)).length;

  const Kpi = ({ t, v, cor, sub }: { t: string; v: number; cor?: string; sub?: string }) => (
    <Card><CardContent className="py-4"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t}</div><div className={`text-xl sm:text-2xl font-bold mt-1 ${cor ?? ""}`}>{moeda(v)}</div>{sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}</CardContent></Card>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Button className="h-14 bg-emerald-600 hover:bg-emerald-700" onClick={() => abrir({ tipo: "receita", natureza: "doacao" })}><Gift className="w-5 h-5 mr-2" /> Doação</Button>
        <Button className="h-14" variant="outline" onClick={() => abrir({ tipo: "receita", natureza: "contribuicao_associado" })}><ArrowUpCircle className="w-5 h-5 mr-2 text-emerald-600" /> Entrada</Button>
        <Button className="h-14" variant="outline" onClick={() => abrir({ tipo: "despesa" })}><ArrowDownCircle className="w-5 h-5 mr-2 text-red-500" /> Saída</Button>
        <Button className="h-14" variant="outline" onClick={() => abrir({ tipo: "transferencia" })}><ArrowLeftRight className="w-5 h-5 mr-2 text-sky-600" /> Transferir</Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi t="Saldo em caixa e bancos" v={total} cor={total >= 0 ? "text-primary" : "text-red-600"} sub="hoje, todas as contas" />
        <Kpi t={`Receitas de ${mesExtenso(mes).split(" de ")[0]}`} v={rec} cor="text-emerald-700" sub={`mês anterior: ${moeda(recAnt)}`} />
        <Kpi t={`Despesas de ${mesExtenso(mes).split(" de ")[0]}`} v={desp} cor="text-red-600" sub={`mês anterior: ${moeda(despAnt)}`} />
        <Kpi t="Doações no mês" v={doacoes} cor="text-emerald-700" sub={`resultado do mês: ${moeda(rec - desp)}`} />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Wallet className="w-4 h-4" /> Saldo por conta</CardTitle></CardHeader>
          <CardContent>{s.map((c) => <div key={c.conta_id} className="flex justify-between py-1.5 border-b border-dashed last:border-0 text-sm"><span>{c.nome}</span><span className="font-semibold">{moeda(c.saldo)}</span></div>)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><CalendarClock className="w-4 h-4" /> Em aberto</CardTitle></CardHeader>
          <CardContent className="text-sm space-y-1.5">
            <div className="flex justify-between"><span>A receber</span><b className="text-emerald-700">{moeda(aReceber)}</b></div>
            <div className="flex justify-between"><span>A pagar</span><b className="text-red-600">{moeda(aPagar)}</b></div>
            <div className="flex justify-between"><span>Saldo previsto após tudo</span><b>{moeda(total + aReceber - aPagar)}</b></div>
            {semComprovante > 0 && <div className="flex items-center gap-1.5 text-amber-700 pt-1"><Paperclip className="w-4 h-4" /> {semComprovante} despesa(s) do mês sem comprovante</div>}
          </CardContent>
        </Card>
      </div>

      {atrasados.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold flex items-center gap-2 text-red-700"><AlertTriangle className="w-4 h-4" /> Atrasados ({atrasados.length})</h2>
          {atrasados.slice(0, 10).map((l) => <Linha key={l.id} l={l} cad={cad} abrir={() => abrir(l)} baixar={() => baixar(l)} />)}
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">Vencem nos próximos 7 dias</h2>
        {proximos.length ? proximos.map((l) => <Linha key={l.id} l={l} cad={cad} abrir={() => abrir(l)} baixar={() => baixar(l)} />) : <p className="text-sm text-muted-foreground">Nada vencendo nesta semana.</p>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- lista com filtros
function ListaLancamentos({ cad, abrir, baixar, so }: { cad: Cadastros; abrir: (m: Modelo) => void; baixar: (l: Lancamento) => void; so?: "doacoes" }) {
  const [comp, setComp] = useState(mesAtual().slice(0, 7));
  const [periodo, setPeriodo] = useState<"mes" | "ano">("mes");
  const [tipo, setTipo] = useState("");
  const [status, setStatus] = useState("");
  const [categoria, setCategoria] = useState("");
  const [conta, setConta] = useState("");
  const [busca, setBusca] = useState("");
  const de = periodo === "mes" ? `${comp}-01` : `${comp.slice(0, 4)}-01-01`;
  const ate = periodo === "mes" ? fimDoMes(`${comp}-01`) : `${comp.slice(0, 4)}-12-31`;
  const { data = [], isLoading } = useQuery({ queryKey: ["fin", "lanc", de, ate], queryFn: () => listarLancamentos(de, ate) });
  const { data: fechado } = useQuery({ queryKey: ["fin", "fechado", comp], enabled: periodo === "mes", queryFn: () => rpc("fin_mes_fechado", { p_comp: `${comp}-01` }) });

  const filtrados = useMemo(() => {
    const b = semAcento(busca);
    return data.filter((l) => {
      if (so === "doacoes" && l.natureza !== "doacao") return false;
      if (tipo && l.tipo !== tipo) return false;
      if (status === "atrasado" ? !atrasado(l) : status && l.status !== status) return false;
      if (categoria && l.categoria_id !== categoria) return false;
      if (conta && l.conta_id !== conta && l.conta_destino_id !== conta) return false;
      if (b) {
        const quem = cad.pessoas.find((p) => p.id === l.pessoa_id)?.full_name ?? cad.contrapartes.find((c) => c.id === l.contraparte_id)?.nome ?? "";
        if (!semAcento(`${l.numero} ${l.descricao} ${quem} ${l.documento_numero ?? ""} ${l.doacao_finalidade ?? ""}`).includes(b)) return false;
      }
      return true;
    });
  }, [data, so, tipo, status, categoria, conta, busca, cad]);

  const validos = filtrados.filter((l) => l.status !== "cancelado");
  const somaR = validos.filter((l) => l.tipo === "receita").reduce((a, l) => a + valorEfetivo(l), 0);
  const somaD = validos.filter((l) => l.tipo === "despesa").reduce((a, l) => a + valorEfetivo(l), 0);

  const exportar = () => baixarCSV(`${so === "doacoes" ? "doacoes" : "lancamentos"}-${periodo === "mes" ? comp : comp.slice(0, 4)}.csv`, [
    ["Nº", "Tipo", "Natureza", "Descrição", "Categoria", "Competência", "Vencimento", "Pagamento", "Situação", "Valor", "Conta", "Forma", "Pessoa/Fornecedor", "Destinação", "Finalidade", "Em bens", "Documento"],
    ...filtrados.map((l) => [l.numero, l.tipo, NATUREZAS[l.natureza] ?? "", l.descricao, cad.categorias.find((c) => c.id === l.categoria_id)?.nome ?? "", l.competencia.slice(0, 7), dataBR(l.vencimento), dataBR(l.data_pagamento), situacao(l).rotulo, valorEfetivo(l),
      cad.contas.find((c) => c.id === l.conta_id)?.nome ?? "", l.forma_pagamento ? FORMAS[l.forma_pagamento] : "",
      l.doacao_anonima ? "Anônimo" : cad.pessoas.find((p) => p.id === l.pessoa_id)?.full_name ?? cad.contrapartes.find((c) => c.id === l.contraparte_id)?.nome ?? "",
      l.doacao_destinacao ?? "", l.doacao_finalidade ?? "", l.doacao_bens ?? "", l.documento_numero ?? ""]),
  ]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <select className={sel} value={periodo} onChange={(e) => setPeriodo(e.target.value as "mes" | "ano")}><option value="mes">Mês</option><option value="ano">Ano</option></select>
        <Input type="month" className="h-11 w-44" value={comp} onChange={(e) => e.target.value && setComp(e.target.value)} />
        {!so && <select className={sel} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Entradas e saídas</option><option value="receita">Só entradas</option><option value="despesa">Só saídas</option><option value="transferencia">Transferências</option></select>}
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas as situações</option><option value="pago">Pagos/recebidos</option><option value="previsto">Em aberto</option><option value="atrasado">Atrasados</option><option value="cancelado">Cancelados</option></select>
        <select className={sel} value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Todas as categorias</option>{cad.categorias.filter((c) => !so || c.tipo === "receita").map((c) => <option key={c.id} value={c.id}>{c.tipo === "receita" ? "↑" : "↓"} {c.nome}</option>)}</select>
        <select className={sel} value={conta} onChange={(e) => setConta(e.target.value)}><option value="">Todas as contas</option>{cad.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1"><Search className="w-4 h-4 absolute left-3 top-3.5 text-muted-foreground" /><Input className="pl-9 h-11" placeholder="Buscar por descrição, nome, número ou documento" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <Button variant="outline" className="h-11" onClick={exportar}>Exportar</Button>
      </div>
      {fechado && <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm"><Lock className="w-4 h-4" /> Mês fechado. Os lançamentos podem ser consultados, mas não alterados.</div>}
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span>{filtrados.length} lançamento(s)</span>
        <span>Entradas <b className="text-emerald-700">{moeda(somaR)}</b></span>
        {so !== "doacoes" && <span>Saídas <b className="text-red-600">{moeda(somaD)}</b></span>}
        {so !== "doacoes" && <span>Resultado <b>{moeda(somaR - somaD)}</b></span>}
      </div>
      {isLoading ? <p className="text-muted-foreground">Carregando...</p> : filtrados.length === 0 ? <p className="text-center text-muted-foreground py-10">Nenhum lançamento com esses filtros.</p> : (
        <div className="space-y-2">{filtrados.map((l) => <Linha key={l.id} l={l} cad={cad} abrir={() => abrir(l)} baixar={() => baixar(l)} />)}</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- a pagar e a receber
function Pendentes({ cad, abrir, baixar, tipo }: { cad: Cadastros; abrir: (m: Modelo) => void; baixar: (l: Lancamento) => void; tipo: "receita" | "despesa" }) {
  const { data = [], isLoading } = useQuery({ queryKey: ["fin", "pendentes"], queryFn: listarPendentes });
  const itens = data.filter((l) => l.tipo === tipo);
  const grupos: [string, Lancamento[]][] = [
    ["Atrasados", itens.filter(atrasado)],
    ["Vencem neste mês", itens.filter((l) => !atrasado(l) && (!l.vencimento || l.vencimento <= fimDoMes(mesAtual())))],
    ["Próximos meses", itens.filter((l) => l.vencimento && l.vencimento > fimDoMes(mesAtual()))],
  ];
  const total = itens.reduce((a, l) => a + Number(l.valor), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">Total em aberto: <b className={tipo === "receita" ? "text-emerald-700" : "text-red-600"}>{moeda(total)}</b> em {itens.length} lançamento(s)</div>
        <Button onClick={() => abrir({ tipo, status: "previsto", natureza: tipo === "receita" ? "contribuicao_associado" : "conta_fixa" })}><Plus className="w-4 h-4 mr-1" /> {tipo === "receita" ? "Novo a receber" : "Nova conta a pagar"}</Button>
      </div>
      {isLoading && <p className="text-muted-foreground">Carregando...</p>}
      {grupos.map(([t, ls]) => ls.length > 0 && (
        <section key={t} className="space-y-2">
          <h3 className={`font-semibold ${t === "Atrasados" ? "text-red-700" : ""}`}>{t} · {moeda(ls.reduce((a, l) => a + Number(l.valor), 0))}</h3>
          {ls.map((l) => <Linha key={l.id} l={l} cad={cad} abrir={() => abrir(l)} baixar={() => baixar(l)} />)}
        </section>
      ))}
      {!isLoading && itens.length === 0 && <p className="text-center text-muted-foreground py-10">Nada em aberto.</p>}
      <p className="text-xs text-muted-foreground">Contribuições mensais e contas fixas entram aqui sozinhas quando cadastradas em Assinaturas.</p>
    </div>
  );
}

// ---------------------------------------------------------------- página
const Financeiro = () => {
  const acesso = useAcesso();
  const cadQ = useQuery({ queryKey: ["fin", "cadastros"], queryFn: carregarCadastros, enabled: !!acesso.data?.ver });
  const [aba, setAba] = useState("painel");
  const [modelo, setModelo] = useState<Modelo | null>(null);
  const cad = cadQ.data;
  const baixar = useBaixaRapida(cad ?? { contas: [], categorias: [], centros: [], contrapartes: [], pessoas: [] });
  const podeEditar = !!acesso.data?.editar;
  const abrir = (m: Modelo) => {
    if (!podeEditar && !m.id) return toast.error("Você pode consultar o financeiro, mas não lançar.");
    setModelo(m);
  };

  if (acesso.isLoading || (acesso.data?.ver && cadQ.isLoading)) {
    return <AppLayout><div className="flex items-center justify-center py-32 text-muted-foreground gap-2"><Loader2 className="w-5 h-5 animate-spin" /> Carregando...</div></AppLayout>;
  }
  if (!acesso.data?.ver) {
    return <AppLayout><div className="max-w-xl mx-auto text-center py-20 space-y-3 px-4"><Lock className="w-10 h-10 mx-auto text-muted-foreground" /><h1 className="font-['Playfair_Display'] text-2xl font-bold">Área da Secretaria Financeira</h1><p className="text-muted-foreground">O financeiro fica disponível para a Secretaria Financeira, a gestão e a direção da casa.</p></div></AppLayout>;
  }
  if (!cad) return <AppLayout><p className="py-20 text-center text-red-600">{erroAmigavel(cadQ.error)}</p></AppLayout>;

  const abas: [string, string][] = [
    ["painel", "Painel"], ["lancamentos", "Lançamentos"], ["pagar", "A pagar"], ["receber", "A receber"], ["doacoes", "Doações"],
    ["assinaturas", "Assinaturas"], ["relatorios", "Prestação de contas"], ["fechamento", "Fechamento"], ["cadastros", "Cadastros"], ["historico", "Histórico"],
  ];

  return (
    <AppLayout>
      <CabecalhoPagina titulo="Financeiro" Link={LinkRR}
        descricao={podeEditar ? "Entradas, saídas, doações, contas a pagar e a receber e prestação de contas da casa." : "Consulta do financeiro da casa. Somente leitura."}
        acoes={podeEditar ? <Button onClick={() => abrir({ tipo: "despesa" })}><Plus className="w-4 h-4 mr-1" /> Lançar</Button> : undefined} />
      <Tabs value={aba} onValueChange={setAba}>
        <div className="overflow-x-auto -mx-4 px-4 mb-4 print:hidden">
          <TabsList className="w-max">{abas.map(([k, v]) => <TabsTrigger key={k} value={k}>{v}</TabsTrigger>)}</TabsList>
        </div>
        <TabsContent value="painel"><Painel cad={cad} abrir={abrir} baixar={baixar} /></TabsContent>
        <TabsContent value="lancamentos"><ListaLancamentos cad={cad} abrir={abrir} baixar={baixar} /></TabsContent>
        <TabsContent value="pagar"><Pendentes cad={cad} abrir={abrir} baixar={baixar} tipo="despesa" /></TabsContent>
        <TabsContent value="receber"><Pendentes cad={cad} abrir={abrir} baixar={baixar} tipo="receita" /></TabsContent>
        <TabsContent value="doacoes">
          <div className="space-y-3">
            {podeEditar && <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={() => abrir({ tipo: "receita", natureza: "doacao" })}><Gift className="w-4 h-4 mr-1" /> Registrar doação</Button>}
            <ListaLancamentos cad={cad} abrir={abrir} baixar={baixar} so="doacoes" />
          </div>
        </TabsContent>
        <TabsContent value="assinaturas"><Assinaturas cad={cad} podeEditar={podeEditar} /></TabsContent>
        <TabsContent value="relatorios"><Relatorios cad={cad} /></TabsContent>
        <TabsContent value="fechamento"><Fechamentos podeEditar={podeEditar} /></TabsContent>
        <TabsContent value="cadastros"><CadastrosFin cad={cad} podeEditar={podeEditar} /></TabsContent>
        <TabsContent value="historico"><Historico /></TabsContent>
      </Tabs>
      <FormLancamento aberto={!!modelo} aoFechar={() => setModelo(null)} cad={cad} lancamento={modelo} podeEditar={podeEditar} />
    </AppLayout>
  );
};

export default Financeiro;
