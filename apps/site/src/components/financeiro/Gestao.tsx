// Partes do Financeiro: assinaturas, relatórios, fechamento mensal, cadastros e histórico.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Download, Lock, LockOpen, Pencil, Plus, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  type Assinatura, type Cadastros, type Lancamento, ACOES_AUDITORIA, FORMAS, PERIODICIDADES, TABELAS_AUDITORIA, TIPOS_CONTA,
  TIPOS_CONTRAPARTE, baixarCSV, dataBR, erroAmigavel, fimDoMes, lerValor, listarAssinaturas, listarAuditoria, listarFechamentos,
  listarLancamentos, mesAtual, mesExtenso, moeda, rpc, salvar, saldos, somarMeses, valorEfetivo, NATUREZAS, db,
} from "@/lib/financeiro";

const sel = "flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm";
const invalidar = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ["fin"] });

// =====================================================================
// Assinaturas
// =====================================================================
export function Assinaturas({ cad, podeEditar }: { cad: Cadastros; podeEditar: boolean }) {
  const qc = useQueryClient();
  const { data: lista = [], isLoading } = useQuery({ queryKey: ["fin", "assinaturas"], queryFn: listarAssinaturas });
  const [edit, setEdit] = useState<Partial<Assinatura> | null>(null);
  const [gerando, setGerando] = useState(false);
  const nome = (a: Assinatura) => cad.pessoas.find((p) => p.id === a.pessoa_id)?.full_name || cad.contrapartes.find((c) => c.id === a.contraparte_id)?.nome;

  const gerar = async () => {
    setGerando(true);
    try {
      const n = await rpc("fin_gerar_previstos", { p_ate: somarMeses(mesAtual(), 2) });
      toast.success(n ? `${n} lançamento(s) previsto(s) criados até ${mesExtenso(somarMeses(mesAtual(), 2))}.` : "Tudo em dia. Nenhum lançamento novo.");
      invalidar(qc);
    } catch (e) { toast.error(erroAmigavel(e)); } finally { setGerando(false); }
  };

  const ativas = lista.filter((a) => a.ativa);
  const mensal = (a: Assinatura) => Number(a.valor) / ({ mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 }[a.periodicidade] ?? 1);
  const recMes = ativas.filter((a) => a.tipo === "receita").reduce((s, a) => s + mensal(a), 0);
  const despMes = ativas.filter((a) => a.tipo === "despesa").reduce((s, a) => s + mensal(a), 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Compromissos que se repetem: contribuição mensal dos associados, aluguel, luz, água, internet, sistemas. O botão "Gerar previstos" cria as contas a pagar e a receber dos próximos meses, sem duplicar.</p>
      <div className="grid grid-cols-2 gap-3">
        <Card><CardContent className="py-4"><div className="text-xs text-muted-foreground">Receita recorrente por mês</div><div className="text-xl font-bold text-emerald-700">{moeda(recMes)}</div></CardContent></Card>
        <Card><CardContent className="py-4"><div className="text-xs text-muted-foreground">Despesa fixa por mês</div><div className="text-xl font-bold text-red-600">{moeda(despMes)}</div></CardContent></Card>
      </div>
      {podeEditar && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setEdit({ tipo: "despesa", periodicidade: "mensal", dia_vencimento: 10, inicio: mesAtual(), ativa: true })}><Plus className="w-4 h-4 mr-1" /> Nova assinatura</Button>
          <Button variant="outline" onClick={gerar} disabled={gerando}><RefreshCw className={`w-4 h-4 mr-1 ${gerando ? "animate-spin" : ""}`} /> Gerar previstos</Button>
        </div>
      )}
      {isLoading ? <p className="text-muted-foreground">Carregando...</p> : lista.length === 0 ? <p className="text-muted-foreground py-6 text-center">Nenhuma assinatura cadastrada.</p> : (
        <div className="grid gap-2">
          {lista.map((a) => (
            <Card key={a.id} className={a.ativa ? "" : "opacity-60"}>
              <CardContent className="py-3 flex items-center gap-3">
                <span className={`w-2 self-stretch rounded-full ${a.tipo === "receita" ? "bg-emerald-500" : "bg-red-400"}`} />
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{a.descricao}</div>
                  <div className="text-sm text-muted-foreground">{PERIODICIDADES[a.periodicidade]} · dia {a.dia_vencimento}{nome(a) ? ` · ${nome(a)}` : ""}{!a.ativa ? " · encerrada" : a.fim ? ` · até ${dataBR(a.fim)}` : ""}</div>
                </div>
                <div className={`font-semibold whitespace-nowrap ${a.tipo === "receita" ? "text-emerald-700" : "text-red-600"}`}>{moeda(a.valor)}</div>
                {podeEditar && <Button size="icon" variant="ghost" onClick={() => setEdit(a)}><Pencil className="w-4 h-4" /></Button>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {edit && <FormAssinatura cad={cad} a={edit} aoFechar={() => setEdit(null)} />}
    </div>
  );
}

function FormAssinatura({ cad, a, aoFechar }: { cad: Cadastros; a: Partial<Assinatura>; aoFechar: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    tipo: a.tipo ?? "despesa", descricao: a.descricao ?? "", valor: a.valor ? String(a.valor).replace(".", ",") : "",
    valor_variavel: a.valor_variavel ?? false, periodicidade: a.periodicidade ?? "mensal", dia_vencimento: String(a.dia_vencimento ?? 10),
    inicio: (a.inicio ?? mesAtual()).slice(0, 7), fim: a.fim ? a.fim.slice(0, 7) : "", categoria_id: a.categoria_id ?? "",
    centro_id: a.centro_id ?? "", conta_id: a.conta_id ?? "", pessoa_id: a.pessoa_id ?? "", contraparte_id: a.contraparte_id ?? "",
    forma_pagamento: a.forma_pagamento ?? "", ativa: a.ativa ?? true, observacoes: a.observacoes ?? "",
  });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const gravar = async () => {
    const valor = lerValor(f.valor);
    if (!f.descricao.trim() || !(valor > 0) || !f.categoria_id) return toast.error("Preencha descrição, valor e categoria.");
    try {
      await salvar("fin_assinaturas", {
        tipo: f.tipo, descricao: f.descricao.trim(), valor, valor_variavel: f.valor_variavel, periodicidade: f.periodicidade,
        dia_vencimento: Math.min(31, Math.max(1, parseInt(f.dia_vencimento) || 10)), inicio: `${f.inicio}-01`,
        fim: f.fim ? fimDoMes(`${f.fim}-01`) : null, categoria_id: f.categoria_id, centro_id: f.centro_id || null,
        conta_id: f.conta_id || null, pessoa_id: f.pessoa_id || null, contraparte_id: f.contraparte_id || null,
        forma_pagamento: f.forma_pagamento || null, ativa: f.ativa, observacoes: f.observacoes.trim() || null,
      }, a.id);
      toast.success("Assinatura salva. Use \"Gerar previstos\" para criar os lançamentos.");
      invalidar(qc); aoFechar();
    } catch (e) { toast.error(erroAmigavel(e)); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{a.id ? "Editar assinatura" : "Nova assinatura"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(["receita", "despesa"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setF((x) => ({ ...x, tipo: t, categoria_id: "" }))}
                className={`rounded-xl border-2 py-2 text-sm font-semibold ${f.tipo === t ? (t === "receita" ? "border-emerald-500 bg-emerald-50" : "border-red-400 bg-red-50") : "border-border text-muted-foreground"}`}>
                {t === "receita" ? "Entrada recorrente" : "Conta fixa"}
              </button>
            ))}
          </div>
          <div className="space-y-1.5"><Label>Descrição *</Label><Input value={f.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder={f.tipo === "receita" ? "Ex.: Contribuição mensal de Maria" : "Ex.: Conta de energia"} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label>Valor *</Label><Input inputMode="decimal" value={f.valor} onChange={(e) => set("valor", e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Repetição</Label><select className={sel} value={f.periodicidade} onChange={(e) => set("periodicidade", e.target.value)}>{Object.entries(PERIODICIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Dia</Label><Input type="number" min={1} max={31} value={f.dia_vencimento} onChange={(e) => set("dia_vencimento", e.target.value)} /></div>
          </div>
          <label className="flex items-center justify-between text-sm">Valor muda a cada mês (o previsto usa este valor como estimativa)<Switch checked={f.valor_variavel} onCheckedChange={(v) => set("valor_variavel", v)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Começa em</Label><Input type="month" value={f.inicio} onChange={(e) => set("inicio", e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Termina em (opcional)</Label><Input type="month" value={f.fim} onChange={(e) => set("fim", e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label>Categoria *</Label><select className={sel} value={f.categoria_id} onChange={(e) => set("categoria_id", e.target.value)}><option value="">Escolha</option>{cad.categorias.filter((c) => c.tipo === f.tipo && c.ativa).map((c) => <option key={c.id} value={c.id}>{c.grupo ? `${c.grupo} · ` : ""}{c.nome}</option>)}</select></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Pessoa da casa</Label><select className={sel} value={f.pessoa_id} onChange={(e) => set("pessoa_id", e.target.value)}><option value="">Nenhuma</option>{cad.pessoas.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Fornecedor ou doador</Label><select className={sel} value={f.contraparte_id} onChange={(e) => set("contraparte_id", e.target.value)}><option value="">Nenhum</option>{cad.contrapartes.filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Conta</Label><select className={sel} value={f.conta_id} onChange={(e) => set("conta_id", e.target.value)}><option value="">Escolher na baixa</option>{cad.contas.filter((c) => c.ativa).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
            <div className="space-y-1.5"><Label>Forma de pagamento</Label><select className={sel} value={f.forma_pagamento} onChange={(e) => set("forma_pagamento", e.target.value)}><option value="">Não informada</option>{Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>Centro de custo</Label><select className={sel} value={f.centro_id} onChange={(e) => set("centro_id", e.target.value)}><option value="">Casa (geral)</option>{cad.centros.filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
          </div>
          <Textarea rows={2} placeholder="Observações" value={f.observacoes} onChange={(e) => set("observacoes", e.target.value)} />
          <label className="flex items-center justify-between text-sm">Ativa<Switch checked={f.ativa} onCheckedChange={(v) => set("ativa", v)} /></label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={aoFechar}>Fechar</Button><Button onClick={gravar}>Salvar</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Relatórios e prestação de contas
// =====================================================================
export function Relatorios({ cad }: { cad: Cadastros }) {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [mes, setMes] = useState<string>(""); // "" = ano todo
  const de = mes ? `${ano}-${mes}-01` : `${ano}-01-01`;
  const ate = mes ? fimDoMes(`${ano}-${mes}-01`) : `${ano}-12-31`;
  const { data: lancs = [], isLoading } = useQuery({ queryKey: ["fin", "relatorio", de, ate], queryFn: () => listarLancamentos(de, ate) });
  const { data: saldoIni = [] } = useQuery({ queryKey: ["fin", "saldos", de], queryFn: () => saldos(fimDoMes(somarMeses(de, -1))) });
  const { data: saldoFim = [] } = useQuery({ queryKey: ["fin", "saldos", ate], queryFn: () => saldos(ate) });

  const pagos = lancs.filter((l) => l.status === "pago" && l.tipo !== "transferencia");
  const catNome = (id: string | null) => cad.categorias.find((c) => c.id === id)?.nome ?? "Sem categoria";
  const catGrupo = (id: string | null) => cad.categorias.find((c) => c.id === id)?.grupo ?? "Outras";
  const centroNome = (id: string | null) => cad.centros.find((c) => c.id === id)?.nome ?? "Casa (geral)";

  const porCategoria = (tipo: string) => {
    const m = new Map<string, { grupo: string; nome: string; total: number }>();
    pagos.filter((l) => l.tipo === tipo).forEach((l) => {
      const k = l.categoria_id ?? "-";
      const x = m.get(k) ?? { grupo: catGrupo(l.categoria_id), nome: catNome(l.categoria_id), total: 0 };
      x.total += valorEfetivo(l); m.set(k, x);
    });
    return [...m.values()].sort((a, b) => a.grupo.localeCompare(b.grupo) || b.total - a.total);
  };
  const rec = porCategoria("receita"), desp = porCategoria("despesa");
  const tRec = rec.reduce((s, x) => s + x.total, 0), tDesp = desp.reduce((s, x) => s + x.total, 0);
  const sIni = saldoIni.reduce((s, x) => s + Number(x.saldo), 0), sFim = saldoFim.reduce((s, x) => s + Number(x.saldo), 0);

  const porCentro = useMemo(() => {
    const m = new Map<string, { r: number; d: number }>();
    pagos.forEach((l) => { const k = centroNome(l.centro_id); const x = m.get(k) ?? { r: 0, d: 0 }; if (l.tipo === "receita") x.r += valorEfetivo(l); else x.d += valorEfetivo(l); m.set(k, x); });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagos.length, de]);

  const porMes = useMemo(() => {
    const m = new Map<string, { r: number; d: number }>();
    pagos.forEach((l) => { const k = l.competencia.slice(0, 7); const x = m.get(k) ?? { r: 0, d: 0 }; if (l.tipo === "receita") x.r += valorEfetivo(l); else x.d += valorEfetivo(l); m.set(k, x); });
    return [...m.entries()].sort();
  }, [pagos]);

  const doacoesVinculadas = pagos.filter((l) => l.natureza === "doacao" && l.doacao_destinacao === "vinculada");
  const periodo = mes ? mesExtenso(de) : `ano de ${ano}`;

  const exportar = () => {
    const nomeP = (l: Lancamento) => l.doacao_anonima ? "Anônimo" : cad.pessoas.find((p) => p.id === l.pessoa_id)?.full_name ?? cad.contrapartes.find((c) => c.id === l.contraparte_id)?.nome ?? "";
    baixarCSV(`financeiro-${mes ? `${ano}-${mes}` : ano}.csv`, [
      ["Nº", "Tipo", "Natureza", "Descrição", "Categoria", "Centro de custo", "Competência", "Vencimento", "Pagamento", "Situação", "Valor", "Valor efetivo", "Conta", "Forma", "Pessoa/Fornecedor", "Documento", "Comprovantes", "Observações"],
      ...lancs.map((l) => [l.numero, l.tipo, NATUREZAS[l.natureza] ?? l.natureza, l.descricao, l.tipo === "transferencia" ? "" : catNome(l.categoria_id), centroNome(l.centro_id),
        l.competencia.slice(0, 7), dataBR(l.vencimento), dataBR(l.data_pagamento), l.status, Number(l.valor), l.valor_pago != null ? Number(l.valor_pago) : null,
        cad.contas.find((c) => c.id === l.conta_id)?.nome ?? "", l.forma_pagamento ? FORMAS[l.forma_pagamento] : "", nomeP(l), l.documento_numero ?? "",
        l.fin_anexos?.length ?? 0, l.status === "cancelado" ? `Cancelado: ${l.cancelado_motivo}` : l.observacoes ?? ""]),
    ]);
  };

  const Linhas = ({ itens, cor }: { itens: { grupo: string; nome: string; total: number }[]; cor: string }) => {
    let g = "";
    return <>{itens.map((x, i) => { const cab = x.grupo !== g; g = x.grupo; return (
      <div key={i}>
        {cab && <div className="text-xs uppercase tracking-wide text-muted-foreground mt-3 mb-1">{x.grupo}</div>}
        <div className="flex justify-between py-1 border-b border-dashed text-sm"><span>{x.nome}</span><span className={cor}>{moeda(x.total)}</span></div>
      </div>); })}</>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <div className="space-y-1"><Label>Ano</Label><Input type="number" className="w-28 h-11" value={ano} onChange={(e) => setAno(Number(e.target.value) || ano)} /></div>
        <div className="space-y-1"><Label>Mês</Label>
          <select className={`${sel} w-44`} value={mes} onChange={(e) => setMes(e.target.value)}>
            <option value="">Ano todo</option>
            {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => <option key={m} value={m}>{mesExtenso(`${ano}-${m}-01`).split(" de ")[0]}</option>)}
          </select>
        </div>
        <Button variant="outline" onClick={exportar}><Download className="w-4 h-4 mr-1" /> Planilha (CSV)</Button>
        <Button variant="outline" onClick={() => window.print()}><Printer className="w-4 h-4 mr-1" /> Imprimir ou salvar PDF</Button>
      </div>

      {isLoading ? <p className="text-muted-foreground">Carregando...</p> : (
        <div className="space-y-4 print:text-black">
          <div className="hidden print:block text-center">
            <div className="text-lg font-bold">Associação Lar de Seu Luiz</div>
            <div>Demonstrativo de receitas e despesas · {periodo}</div>
          </div>
          <Card>
            <CardHeader><CardTitle className="text-lg">Resumo do {periodo}</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div><div className="text-muted-foreground">Saldo inicial</div><div className="font-bold text-lg">{moeda(sIni)}</div></div>
              <div><div className="text-muted-foreground">Receitas</div><div className="font-bold text-lg text-emerald-700">{moeda(tRec)}</div></div>
              <div><div className="text-muted-foreground">Despesas</div><div className="font-bold text-lg text-red-600">{moeda(tDesp)}</div></div>
              <div><div className="text-muted-foreground">Saldo final</div><div className="font-bold text-lg">{moeda(sFim)}</div></div>
              <div className="col-span-2 sm:col-span-4 text-muted-foreground">Resultado do período: <b className={tRec - tDesp >= 0 ? "text-emerald-700" : "text-red-600"}>{moeda(tRec - tDesp)}</b>. Os valores consideram só o que foi efetivamente recebido ou pago, pelo mês de competência.</div>
            </CardContent>
          </Card>

          <div className="grid md:grid-cols-2 gap-4">
            <Card><CardHeader><CardTitle className="text-base">Receitas por categoria</CardTitle></CardHeader><CardContent>{rec.length ? <Linhas itens={rec} cor="text-emerald-700" /> : <p className="text-sm text-muted-foreground">Sem receitas.</p>}<div className="flex justify-between pt-2 font-bold"><span>Total</span><span>{moeda(tRec)}</span></div></CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Despesas por categoria</CardTitle></CardHeader><CardContent>{desp.length ? <Linhas itens={desp} cor="text-red-600" /> : <p className="text-sm text-muted-foreground">Sem despesas.</p>}<div className="flex justify-between pt-2 font-bold"><span>Total</span><span>{moeda(tDesp)}</span></div></CardContent></Card>
          </div>

          {!mes && porMes.length > 0 && (
            <Card><CardHeader><CardTitle className="text-base">Mês a mês</CardTitle></CardHeader><CardContent className="overflow-x-auto">
              <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-1">Mês</th><th className="text-right">Receitas</th><th className="text-right">Despesas</th><th className="text-right">Resultado</th></tr></thead>
                <tbody>{porMes.map(([m, x]) => <tr key={m} className="border-t"><td className="py-1.5 capitalize">{mesExtenso(m + "-01")}</td><td className="text-right text-emerald-700">{moeda(x.r)}</td><td className="text-right text-red-600">{moeda(x.d)}</td><td className="text-right font-medium">{moeda(x.r - x.d)}</td></tr>)}</tbody></table>
            </CardContent></Card>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <Card><CardHeader><CardTitle className="text-base">Por centro de custo</CardTitle></CardHeader><CardContent>
              {porCentro.map(([n, x]) => <div key={n} className="flex justify-between py-1 border-b border-dashed text-sm"><span>{n}</span><span><span className="text-emerald-700">{moeda(x.r)}</span> · <span className="text-red-600">{moeda(x.d)}</span></span></div>)}
              {!porCentro.length && <p className="text-sm text-muted-foreground">Sem movimento.</p>}
            </CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Saldo por conta em {dataBR(ate)}</CardTitle></CardHeader><CardContent>
              {saldoFim.map((s) => <div key={s.conta_id} className="flex justify-between py-1 border-b border-dashed text-sm"><span>{s.nome}</span><span className="font-medium">{moeda(s.saldo)}</span></div>)}
            </CardContent></Card>
          </div>

          {doacoesVinculadas.length > 0 && (
            <Card><CardHeader><CardTitle className="text-base">Doações vinculadas a finalidades</CardTitle></CardHeader><CardContent>
              {Object.entries(doacoesVinculadas.reduce<Record<string, number>>((m, l) => { const k = l.doacao_finalidade || "Sem finalidade"; m[k] = (m[k] ?? 0) + valorEfetivo(l); return m; }, {}))
                .map(([k, v]) => <div key={k} className="flex justify-between py-1 border-b border-dashed text-sm"><span>{k}</span><span>{moeda(v)}</span></div>)}
              <p className="text-xs text-muted-foreground mt-2">Valores recebidos com destino definido pelo doador. A casa deve aplicá-los na finalidade indicada.</p>
            </CardContent></Card>
          )}

          <div className="hidden print:grid grid-cols-2 gap-12 pt-16 text-center text-sm">
            <div className="border-t pt-1">Secretaria Financeira</div>
            <div className="border-t pt-1">Conselho Fiscal</div>
          </div>
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Fechamento mensal
// =====================================================================
export function Fechamentos({ podeEditar }: { podeEditar: boolean }) {
  const qc = useQueryClient();
  const { data: lista = [] } = useQuery({ queryKey: ["fin", "fechamentos"], queryFn: listarFechamentos });
  const [comp, setComp] = useState(somarMeses(mesAtual(), -1).slice(0, 7));
  const [obs, setObs] = useState("");
  const [reabrir, setReabrir] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const pendentesDoMes = useQuery({
    queryKey: ["fin", "pend-mes", comp],
    queryFn: async () => {
      const { count } = await db.from("fin_lancamentos").select("id", { count: "exact", head: true }).eq("competencia", `${comp}-01`).eq("status", "previsto");
      const { count: semComp } = await db.from("fin_lancamentos").select("id, fin_anexos!left(id)", { count: "exact", head: true }).eq("competencia", `${comp}-01`).eq("status", "pago").is("fin_anexos", null);
      return { previstos: count ?? 0, semComprovante: semComp ?? 0 };
    },
  });

  const fechar = async () => {
    try { await rpc("fin_fechar_mes", { p_comp: `${comp}-01`, p_obs: obs || null }); toast.success(`Mês de ${mesExtenso(comp + "-01")} fechado.`); setObs(""); invalidar(qc); }
    catch (e) { toast.error(erroAmigavel(e)); }
  };
  const confirmarReabrir = async () => {
    try { await rpc("fin_reabrir_mes", { p_comp: reabrir, p_motivo: motivo }); toast.success("Mês reaberto. A reabertura fica registrada."); setReabrir(null); setMotivo(""); invalidar(qc); }
    catch (e) { toast.error(erroAmigavel(e)); }
  };
  const aprovar = async (c: string) => {
    try { const { error } = await db.from("fin_fechamentos").update({ aprovado_conselho_em: new Date().toISOString().slice(0, 10) }).eq("competencia", c); if (error) throw error; toast.success("Aprovação do Conselho Fiscal registrada."); invalidar(qc); }
    catch (e) { toast.error(erroAmigavel(e)); }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Fechar o mês congela os lançamentos daquele período: ninguém inclui nem altera sem reabrir, e a reabertura exige motivo. Os meses fechados aparecem no resumo público de Transparência do site.</p>
      {podeEditar && (
        <Card><CardContent className="py-4 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1"><Label>Mês</Label><Input type="month" className="h-11 w-44" value={comp} onChange={(e) => setComp(e.target.value)} /></div>
            <Button onClick={fechar}><Lock className="w-4 h-4 mr-1" /> Fechar mês</Button>
          </div>
          {pendentesDoMes.data && (pendentesDoMes.data.previstos > 0 || pendentesDoMes.data.semComprovante > 0) && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm space-y-1">
              {pendentesDoMes.data.previstos > 0 && <div>Há {pendentesDoMes.data.previstos} lançamento(s) ainda em aberto neste mês. Dê baixa, transfira o vencimento ou cancele antes de fechar.</div>}
              {pendentesDoMes.data.semComprovante > 0 && <div>Há {pendentesDoMes.data.semComprovante} lançamento(s) pagos sem comprovante anexado.</div>}
            </div>
          )}
          <Textarea rows={2} placeholder="Observações do fechamento (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
        </CardContent></Card>
      )}
      <div className="grid gap-2">
        {lista.map((f) => (
          <Card key={f.competencia}><CardContent className="py-3 space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-semibold capitalize flex items-center gap-2">{f.fechado ? <Lock className="w-4 h-4" /> : <LockOpen className="w-4 h-4 text-amber-600" />}{mesExtenso(f.competencia)}</div>
              <div className="flex gap-1">
                {f.fechado && !f.aprovado_conselho_em && <Button size="sm" variant="outline" onClick={() => aprovar(f.competencia)}><CheckCircle2 className="w-4 h-4 mr-1" /> Conselho aprovou</Button>}
                {f.fechado && podeEditar && <Button size="sm" variant="ghost" onClick={() => setReabrir(f.competencia)}>Reabrir</Button>}
              </div>
            </div>
            <div className="text-sm text-muted-foreground">
              {f.fechado ? `Fechado em ${new Date(f.fechado_em).toLocaleDateString("pt-BR")}` : `Reaberto em ${f.reaberto_em ? new Date(f.reaberto_em).toLocaleDateString("pt-BR") : ""}: ${f.reaberto_motivo}`}
              {f.aprovado_conselho_em && ` · Aprovado pelo Conselho Fiscal em ${dataBR(f.aprovado_conselho_em)}`}
            </div>
            <div className="text-sm">Receitas <b className="text-emerald-700">{moeda(f.total_receitas)}</b> · Despesas <b className="text-red-600">{moeda(f.total_despesas)}</b> · Saldo final <b>{moeda(f.saldo_final)}</b></div>
            {f.observacoes && <div className="text-sm text-muted-foreground">{f.observacoes}</div>}
          </CardContent></Card>
        ))}
        {!lista.length && <p className="text-muted-foreground text-center py-6">Nenhum mês fechado ainda.</p>}
      </div>
      <Dialog open={!!reabrir} onOpenChange={(o) => !o && setReabrir(null)}>
        <DialogContent><DialogHeader><DialogTitle>Reabrir {reabrir ? mesExtenso(reabrir) : ""}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">A aprovação do Conselho Fiscal desse mês será desfeita e o mês precisará ser fechado de novo.</p>
          <Textarea rows={3} placeholder="Motivo da reabertura *" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setReabrir(null)}>Voltar</Button><Button variant="destructive" onClick={confirmarReabrir} disabled={!motivo.trim()}>Reabrir</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// =====================================================================
// Cadastros
// =====================================================================
type CampoCad = { k: string; rotulo: string; tipo?: "texto" | "numero" | "data" | "select" | "bool"; opcoes?: Record<string, string>; obrig?: boolean };

const CADASTROS: { tabela: string; titulo: string; ajuda: string; campos: CampoCad[]; resumo: (r: Record<string, unknown>) => string; chave: keyof Cadastros }[] = [
  { tabela: "fin_contas", titulo: "Contas e caixa", chave: "contas", ajuda: "Onde o dinheiro fica: caixa em espécie, contas bancárias, poupança. O saldo inicial é o valor na data em que a conta passou a ser controlada aqui.",
    campos: [{ k: "nome", rotulo: "Nome", obrig: true }, { k: "tipo", rotulo: "Tipo", tipo: "select", opcoes: TIPOS_CONTA }, { k: "banco", rotulo: "Banco" }, { k: "agencia", rotulo: "Agência" }, { k: "numero", rotulo: "Número da conta" }, { k: "chave_pix", rotulo: "Chave PIX" }, { k: "saldo_inicial", rotulo: "Saldo inicial (R$)", tipo: "numero" }, { k: "data_saldo_inicial", rotulo: "Data do saldo inicial", tipo: "data" }, { k: "ordem", rotulo: "Ordem", tipo: "numero" }, { k: "ativa", rotulo: "Ativa", tipo: "bool" }],
    resumo: (r) => [TIPOS_CONTA[r.tipo as string], r.banco, `saldo inicial ${moeda(r.saldo_inicial as number)} em ${dataBR(r.data_saldo_inicial as string)}`].filter(Boolean).join(" · ") },
  { tabela: "fin_categorias", titulo: "Categorias", chave: "categorias", ajuda: "Organizam receitas e despesas na prestação de contas. Categoria em uso não se apaga: desative.",
    campos: [{ k: "nome", rotulo: "Nome", obrig: true }, { k: "tipo", rotulo: "Tipo", tipo: "select", opcoes: { receita: "Receita", despesa: "Despesa" }, obrig: true }, { k: "grupo", rotulo: "Grupo" }, { k: "ordem", rotulo: "Ordem", tipo: "numero" }, { k: "ativa", rotulo: "Ativa", tipo: "bool" }],
    resumo: (r) => `${r.tipo === "receita" ? "Receita" : "Despesa"}${r.grupo ? ` · ${r.grupo}` : ""}` },
  { tabela: "fin_centros", titulo: "Centros de custo", chave: "centros", ajuda: "Mostram quanto cada frente da casa recebe e gasta.",
    campos: [{ k: "nome", rotulo: "Nome", obrig: true }, { k: "descricao", rotulo: "Descrição" }, { k: "ordem", rotulo: "Ordem", tipo: "numero" }, { k: "ativo", rotulo: "Ativo", tipo: "bool" }],
    resumo: (r) => (r.descricao as string) ?? "" },
  { tabela: "fin_contrapartes", titulo: "Fornecedores e doadores", chave: "contrapartes", ajuda: "Empresas, prestadores e doadores de fora da casa. Pessoas da casa já vêm do cadastro de Pessoas.",
    campos: [{ k: "nome", rotulo: "Nome", obrig: true }, { k: "tipo", rotulo: "Tipo", tipo: "select", opcoes: TIPOS_CONTRAPARTE }, { k: "documento", rotulo: "CPF ou CNPJ" }, { k: "telefone", rotulo: "Telefone" }, { k: "email", rotulo: "E-mail" }, { k: "chave_pix", rotulo: "Chave PIX" }, { k: "observacoes", rotulo: "Observações" }, { k: "ativo", rotulo: "Ativo", tipo: "bool" }],
    resumo: (r) => [TIPOS_CONTRAPARTE[r.tipo as string], r.documento, r.telefone].filter(Boolean).join(" · ") },
];

export function CadastrosFin({ cad, podeEditar }: { cad: Cadastros; podeEditar: boolean }) {
  const [aba, setAba] = useState(0);
  const [edit, setEdit] = useState<Record<string, unknown> | null>(null);
  const qc = useQueryClient();
  const def = CADASTROS[aba];
  const itens = cad[def.chave] as unknown as Record<string, unknown>[];

  const gravar = async () => {
    if (!edit) return;
    for (const c of def.campos) if (c.obrig && !String(edit[c.k] ?? "").trim()) return toast.error(`Preencha ${c.rotulo.toLowerCase()}.`);
    const v: Record<string, unknown> = {};
    def.campos.forEach((c) => {
      const x = edit[c.k];
      v[c.k] = c.tipo === "numero" ? (typeof x === "number" ? x : lerValor(String(x ?? "")) || 0) : c.tipo === "bool" ? x !== false : x === "" ? null : x ?? null;
    });
    try { await salvar(def.tabela, v, edit.id as string | undefined); toast.success("Salvo."); setEdit(null); invalidar(qc); qc.invalidateQueries({ queryKey: ["fin-cad"] }); }
    catch (e) { toast.error(erroAmigavel(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {CADASTROS.map((c, i) => <button key={c.tabela} onClick={() => setAba(i)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm border ${i === aba ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>{c.titulo}</button>)}
      </div>
      <p className="text-sm text-muted-foreground">{def.ajuda}</p>
      {podeEditar && <Button onClick={() => setEdit(Object.fromEntries(def.campos.filter((c) => c.tipo === "bool").map((c) => [c.k, true])))}><Plus className="w-4 h-4 mr-1" /> Incluir</Button>}
      <div className="grid gap-2">
        {itens.map((r) => (
          <Card key={r.id as string} className={(r.ativa ?? r.ativo) === false ? "opacity-60" : ""}><CardContent className="py-3 flex items-center gap-3">
            <div className="flex-1 min-w-0"><div className="font-medium">{r.nome as string}</div><div className="text-sm text-muted-foreground truncate">{def.resumo(r)}</div></div>
            {podeEditar && <Button size="icon" variant="ghost" onClick={() => setEdit({ ...r })}><Pencil className="w-4 h-4" /></Button>}
          </CardContent></Card>
        ))}
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle>{edit?.id ? "Editar" : "Incluir"} · {def.titulo}</DialogTitle></DialogHeader>
          {edit && <div className="space-y-3">
            {def.campos.map((c) => c.tipo === "bool" ? (
              <label key={c.k} className="flex items-center justify-between text-sm">{c.rotulo}<Switch checked={edit[c.k] !== false} onCheckedChange={(v) => setEdit({ ...edit, [c.k]: v })} /></label>
            ) : (
              <div key={c.k} className="space-y-1.5"><Label>{c.rotulo}{c.obrig ? " *" : ""}</Label>
                {c.tipo === "select" ? (
                  <select className={sel} value={(edit[c.k] as string) ?? ""} onChange={(e) => setEdit({ ...edit, [c.k]: e.target.value })}><option value="">Escolha</option>{Object.entries(c.opcoes!).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                ) : (
                  <Input type={c.tipo === "data" ? "date" : "text"} inputMode={c.tipo === "numero" ? "decimal" : undefined} value={edit[c.k] == null ? "" : String(edit[c.k])} onChange={(e) => setEdit({ ...edit, [c.k]: e.target.value })} />
                )}
              </div>
            ))}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEdit(null)}>Fechar</Button><Button onClick={gravar}>Salvar</Button></div>
          </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// =====================================================================
// Histórico (auditoria)
// =====================================================================
export function Historico() {
  const { data = [], isLoading } = useQuery({ queryKey: ["fin", "auditoria"], queryFn: () => listarAuditoria() });
  const resumo = (h: (typeof data)[number]) => {
    const d = (h.depois ?? h.antes ?? {}) as Record<string, unknown>;
    if (h.tabela === "fin_lancamentos") return `nº ${d.numero} · ${d.descricao} · ${moeda(d.valor as number)}${h.acao === "cancelamento" ? ` · motivo: ${d.cancelado_motivo}` : ""}`;
    if (h.tabela === "fin_fechamentos") return `${mesExtenso(String(d.competencia))}${d.reaberto_motivo && !d.fechado ? ` · reaberto: ${d.reaberto_motivo}` : ""}`;
    return String(d.nome ?? d.descricao ?? "");
  };
  const mudou = (h: (typeof data)[number]) => {
    if (h.acao === "insert" || !h.antes || !h.depois) return [];
    const ign = new Set(["atualizado_em", "atualizado_por"]);
    return Object.keys(h.depois).filter((k) => !ign.has(k) && JSON.stringify(h.antes![k]) !== JSON.stringify(h.depois![k]));
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Tudo o que foi incluído, alterado, baixado ou cancelado no financeiro, com quem fez e quando. Este registro não pode ser editado nem apagado. Mostra as 300 ações mais recentes.</p>
      {isLoading && <p className="text-muted-foreground">Carregando...</p>}
      <ul className="space-y-1.5">
        {data.map((h) => (
          <li key={h.id} className="rounded-lg border px-3 py-2 text-sm">
            <div><b>{ACOES_AUDITORIA[h.acao] ?? h.acao}</b> {TABELAS_AUDITORIA[h.tabela]?.toLowerCase() ?? h.tabela} · {resumo(h)}</div>
            <div className="text-muted-foreground text-xs">{h.usuario_nome || "Sistema"} · {new Date(h.em).toLocaleString("pt-BR")}{mudou(h).length > 0 && ` · campos: ${mudou(h).join(", ")}`}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
