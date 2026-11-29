import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, FileText, Gift, History, Paperclip, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  type Cadastros, type Lancamento, type TipoLanc, NATUREZAS_RECEITA, NATUREZAS_DESPESA, FORMAS, TIPOS_ANEXO,
  db, salvar, enviarAnexo, abrirAnexo, listarAuditoria, lerValor, hoje, mesAtual, somarMeses, moeda, dataBR,
  erroAmigavel, situacao, ACOES_AUDITORIA,
} from "@/lib/financeiro";

const sel = "flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm";

export type Modelo = Partial<Lancamento> & { tipo: TipoLanc };

interface Props {
  aberto: boolean;
  aoFechar: () => void;
  cad: Cadastros;
  /** Lançamento existente (editar) ou modelo de um novo. */
  lancamento: Modelo | null;
  podeEditar: boolean;
}

const vazio = (m: Modelo) => ({
  tipo: m.tipo,
  natureza: m.natureza ?? (m.tipo === "receita" ? "doacao" : m.tipo === "despesa" ? "conta_fixa" : "outra"),
  descricao: m.descricao ?? "",
  valor: m.valor != null ? String(m.valor).replace(".", ",") : "",
  status: m.status ?? "pago",
  competencia: (m.competencia ?? mesAtual()).slice(0, 7),
  vencimento: m.vencimento ?? "",
  data_pagamento: m.data_pagamento ?? hoje(),
  categoria_id: m.categoria_id ?? "",
  centro_id: m.centro_id ?? "",
  conta_id: m.conta_id ?? "",
  conta_destino_id: m.conta_destino_id ?? "",
  pessoa_id: m.pessoa_id ?? "",
  contraparte_id: m.contraparte_id ?? "",
  forma_pagamento: m.forma_pagamento ?? "pix",
  documento_numero: m.documento_numero ?? "",
  juros_multa: m.juros_multa ? String(m.juros_multa).replace(".", ",") : "",
  desconto: m.desconto ? String(m.desconto).replace(".", ",") : "",
  doacao_anonima: m.doacao_anonima ?? false,
  doacao_destinacao: m.doacao_destinacao ?? "livre",
  doacao_finalidade: m.doacao_finalidade ?? "",
  doacao_em_especie: m.doacao_em_especie ?? false,
  doacao_bens: m.doacao_bens ?? "",
  observacoes: m.observacoes ?? "",
  parcelas: "1",
});

export default function FormLancamento({ aberto, aoFechar, cad, lancamento, podeEditar }: Props) {
  const qc = useQueryClient();
  const existente = !!lancamento?.id;
  const [f, setF] = useState(() => vazio(lancamento ?? { tipo: "receita" }));
  const [salvando, setSalvando] = useState(false);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [tipoAnexo, setTipoAnexo] = useState("comprovante");
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [verHistorico, setVerHistorico] = useState(false);

  useEffect(() => {
    if (aberto) {
      setF(vazio(lancamento ?? { tipo: "receita" }));
      setArquivos([]); setCancelando(false); setMotivo(""); setVerHistorico(false);
    }
  }, [aberto, lancamento]);

  const anexos = useQuery({
    queryKey: ["fin-anexos", lancamento?.id],
    enabled: aberto && existente,
    queryFn: async () => {
      const { data, error } = await db.from("fin_anexos").select("*").eq("lancamento_id", lancamento!.id).order("enviado_em");
      if (error) throw error;
      return data as { id: string; caminho: string; nome: string; tipo_documento: string }[];
    },
  });
  const historico = useQuery({
    queryKey: ["fin-auditoria", lancamento?.id],
    enabled: aberto && existente && verHistorico,
    queryFn: () => listarAuditoria(lancamento!.id),
  });

  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const tipo = f.tipo as TipoLanc;
  const somenteLeitura = !podeEditar || lancamento?.status === "cancelado";
  const ehDoacao = tipo === "receita" && f.natureza === "doacao";
  const naturezas = tipo === "receita" ? NATUREZAS_RECEITA : NATUREZAS_DESPESA;
  const categorias = useMemo(() => cad.categorias.filter((c) => c.tipo === tipo && (c.ativa || c.id === f.categoria_id)), [cad, tipo, f.categoria_id]);
  const grupos = useMemo(() => {
    const g = new Map<string, typeof categorias>();
    categorias.forEach((c) => g.set(c.grupo || "Outras", [...(g.get(c.grupo || "Outras") ?? []), c]));
    return [...g.entries()];
  }, [categorias]);
  const contas = cad.contas.filter((c) => c.ativa || c.id === f.conta_id || c.id === f.conta_destino_id);

  const titulo = existente
    ? `Lançamento nº ${lancamento!.numero}`
    : tipo === "receita" ? (ehDoacao ? "Registrar doação" : "Nova receita") : tipo === "despesa" ? "Nova despesa" : "Transferência entre contas";

  const gravar = async () => {
    const valor = lerValor(f.valor);
    if (!f.descricao.trim()) return toast.error("Escreva a descrição.");
    if (!(valor > 0)) return toast.error("Informe um valor maior que zero.");
    if (tipo !== "transferencia" && !f.categoria_id) return toast.error("Escolha a categoria. Ela organiza a prestação de contas.");
    if (f.status === "pago" && !f.conta_id) return toast.error("Escolha a conta onde o dinheiro entrou ou saiu.");
    if (tipo === "transferencia" && (!f.conta_id || !f.conta_destino_id || f.conta_id === f.conta_destino_id)) return toast.error("Escolha a conta de origem e a de destino, diferentes.");
    if (f.status === "previsto" && !f.vencimento) return toast.error("Informe o vencimento.");
    if (ehDoacao && f.doacao_destinacao === "vinculada" && !f.doacao_finalidade.trim()) return toast.error("Doação vinculada precisa da finalidade.");

    const base: Record<string, unknown> = {
      tipo, natureza: tipo === "transferencia" ? "outra" : f.natureza, descricao: f.descricao.trim(), valor,
      status: tipo === "transferencia" ? "pago" : f.status,
      competencia: `${f.competencia}-01`,
      vencimento: f.vencimento || null,
      data_pagamento: f.status === "pago" || tipo === "transferencia" ? f.data_pagamento || hoje() : null,
      valor_pago: null,
      juros_multa: lerValor(f.juros_multa) || 0,
      desconto: lerValor(f.desconto) || 0,
      categoria_id: tipo === "transferencia" ? null : f.categoria_id || null,
      centro_id: f.centro_id || null,
      conta_id: f.conta_id || null,
      conta_destino_id: tipo === "transferencia" ? f.conta_destino_id : null,
      pessoa_id: f.pessoa_id || null,
      contraparte_id: f.contraparte_id || null,
      forma_pagamento: f.forma_pagamento || null,
      documento_numero: f.documento_numero.trim() || null,
      doacao_anonima: ehDoacao && f.doacao_anonima,
      doacao_destinacao: ehDoacao ? f.doacao_destinacao : null,
      doacao_finalidade: ehDoacao && f.doacao_destinacao === "vinculada" ? f.doacao_finalidade.trim() : null,
      doacao_em_especie: ehDoacao && f.doacao_em_especie,
      doacao_bens: ehDoacao && f.doacao_em_especie ? f.doacao_bens.trim() || null : null,
      observacoes: f.observacoes.trim() || null,
    };

    setSalvando(true);
    try {
      const ids: string[] = [];
      const n = Math.max(1, Math.min(60, parseInt(f.parcelas) || 1));
      if (existente) {
        ids.push((await salvar("fin_lancamentos", base, lancamento!.id)).id);
      } else if (n > 1) {
        const grupo = crypto.randomUUID();
        const cada = Math.floor((valor / n) * 100) / 100;
        const ultima = Math.round((valor - cada * (n - 1)) * 100) / 100;
        for (let i = 0; i < n; i++) {
          const venc = f.vencimento ? somarMeses(f.vencimento.slice(0, 7) + "-01", i).slice(0, 8) + f.vencimento.slice(8) : null;
          const r = await salvar("fin_lancamentos", {
            ...base, valor: i === n - 1 ? ultima : cada,
            descricao: `${base.descricao} (${i + 1}/${n})`,
            competencia: somarMeses(`${f.competencia}-01`, i),
            vencimento: venc, status: i === 0 ? base.status : "previsto",
            data_pagamento: i === 0 ? base.data_pagamento : null,
            parcela_numero: i + 1, parcela_total: n, grupo_parcelas: grupo,
          });
          ids.push(r.id);
        }
      } else {
        ids.push((await salvar("fin_lancamentos", base)).id);
      }
      for (const a of arquivos) await enviarAnexo(ids[0], a, tipoAnexo);
      toast.success(existente ? "Lançamento atualizado." : n > 1 ? `${n} parcelas lançadas.` : "Lançamento registrado.");
      qc.invalidateQueries({ queryKey: ["fin"] });
      aoFechar();
    } catch (e) {
      toast.error(erroAmigavel(e));
    } finally {
      setSalvando(false);
    }
  };

  const cancelar = async () => {
    if (!motivo.trim()) return toast.error("Escreva o motivo do cancelamento.");
    setSalvando(true);
    try {
      await salvar("fin_lancamentos", { status: "cancelado", cancelado_motivo: motivo.trim() }, lancamento!.id);
      toast.success("Lançamento cancelado. Ele continua no histórico.");
      qc.invalidateQueries({ queryKey: ["fin"] });
      aoFechar();
    } catch (e) { toast.error(erroAmigavel(e)); } finally { setSalvando(false); }
  };

  const enviarSo = async () => {
    setSalvando(true);
    try {
      for (const a of arquivos) await enviarAnexo(lancamento!.id, a, tipoAnexo);
      setArquivos([]);
      anexos.refetch();
      qc.invalidateQueries({ queryKey: ["fin"] });
      toast.success("Comprovante anexado.");
    } catch (e) { toast.error(erroAmigavel(e)); } finally { setSalvando(false); }
  };

  const sit = existente ? situacao(lancamento as Lancamento) : null;

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            {ehDoacao && <Gift className="w-5 h-5 text-emerald-600" />}{titulo}
            {sit && <span className={`text-xs px-2 py-0.5 rounded-full ${sit.cor}`}>{sit.rotulo}</span>}
          </DialogTitle>
        </DialogHeader>

        {lancamento?.status === "cancelado" && (
          <div className="rounded-lg bg-gray-100 p-3 text-sm">Cancelado em {dataBR(lancamento.cancelado_em)}. Motivo: {lancamento.cancelado_motivo}</div>
        )}

        <fieldset disabled={somenteLeitura || salvando} className="space-y-4">
          {!existente && (
            <div className="grid grid-cols-3 gap-2">
              {(["receita", "despesa", "transferencia"] as TipoLanc[]).map((t) => (
                <button key={t} type="button" onClick={() => setF((x) => ({ ...vazio({ tipo: t }), descricao: x.descricao, valor: x.valor }))}
                  className={`rounded-xl border-2 py-2.5 text-sm font-semibold ${tipo === t ? (t === "receita" ? "border-emerald-500 bg-emerald-50 text-emerald-800" : t === "despesa" ? "border-red-400 bg-red-50 text-red-700" : "border-sky-400 bg-sky-50 text-sky-800") : "border-border text-muted-foreground"}`}>
                  {t === "receita" ? "Entrada" : t === "despesa" ? "Saída" : "Transferência"}
                </button>
              ))}
            </div>
          )}

          {tipo !== "transferencia" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Natureza</Label>
                <select className={sel} value={f.natureza} onChange={(e) => set("natureza", e.target.value)}>
                  {Object.entries(naturezas).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="space-y-1.5"><Label>Categoria *</Label>
                <select className={sel} value={f.categoria_id} onChange={(e) => set("categoria_id", e.target.value)}>
                  <option value="">Escolha</option>
                  {grupos.map(([g, cs]) => <optgroup key={g} label={g}>{cs.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1.5"><Label>Descrição *</Label>
            <Input value={f.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder={tipo === "despesa" ? "Ex.: Conta de luz de novembro" : tipo === "receita" ? "Ex.: Doação para a campanha do Natal" : "Ex.: Depósito do caixa no banco"} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5"><Label>Valor (R$) *</Label><Input inputMode="decimal" value={f.valor} onChange={(e) => set("valor", e.target.value)} placeholder="0,00" /></div>
            <div className="space-y-1.5"><Label>Mês de competência</Label><Input type="month" value={f.competencia} onChange={(e) => set("competencia", e.target.value)} /></div>
            {!existente && tipo !== "transferencia" && (
              <div className="space-y-1.5"><Label>Parcelas</Label><Input type="number" min={1} max={60} value={f.parcelas} onChange={(e) => set("parcelas", e.target.value)} /></div>
            )}
          </div>

          {tipo !== "transferencia" && (
            <div className="rounded-xl border p-3 space-y-3">
              <div className="flex gap-2">
                {(["pago", "previsto"] as const).map((s) => (
                  <button key={s} type="button" onClick={() => set("status", s)}
                    className={`flex-1 rounded-lg py-2 text-sm font-medium border ${f.status === s ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>
                    {s === "pago" ? (tipo === "receita" ? "Já recebido" : "Já pago") : (tipo === "receita" ? "A receber" : "A pagar")}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Vencimento{f.status === "previsto" ? " *" : ""}</Label><Input type="date" value={f.vencimento} onChange={(e) => set("vencimento", e.target.value)} /></div>
                {f.status === "pago" && <div className="space-y-1.5"><Label>Data do {tipo === "receita" ? "recebimento" : "pagamento"} *</Label><Input type="date" value={f.data_pagamento} onChange={(e) => set("data_pagamento", e.target.value)} /></div>}
              </div>
              {f.status === "pago" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5"><Label>Juros ou multa</Label><Input inputMode="decimal" value={f.juros_multa} onChange={(e) => set("juros_multa", e.target.value)} placeholder="0,00" /></div>
                  <div className="space-y-1.5"><Label>Desconto</Label><Input inputMode="decimal" value={f.desconto} onChange={(e) => set("desconto", e.target.value)} placeholder="0,00" /></div>
                </div>
              )}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>{tipo === "transferencia" ? "Conta de origem *" : f.status === "pago" ? "Conta *" : "Conta prevista"}</Label>
              <select className={sel} value={f.conta_id} onChange={(e) => set("conta_id", e.target.value)}>
                <option value="">Escolha</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            {tipo === "transferencia" ? (
              <div className="space-y-1.5"><Label>Conta de destino *</Label>
                <select className={sel} value={f.conta_destino_id} onChange={(e) => set("conta_destino_id", e.target.value)}>
                  <option value="">Escolha</option>
                  {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5"><Label>Forma de pagamento</Label>
                <select className={sel} value={f.forma_pagamento} onChange={(e) => set("forma_pagamento", e.target.value)}>
                  <option value="">Não informada</option>
                  {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            )}
          </div>

          {tipo !== "transferencia" && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>{tipo === "receita" ? "Quem contribuiu (pessoa da casa)" : "Pessoa da casa (reembolso)"}</Label>
                <select className={sel} value={f.pessoa_id} onChange={(e) => set("pessoa_id", e.target.value)}>
                  <option value="">Ninguém da casa</option>
                  {cad.pessoas.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5"><Label>{tipo === "receita" ? "Doador ou pagador externo" : "Fornecedor ou prestador"}</Label>
                <select className={sel} value={f.contraparte_id} onChange={(e) => set("contraparte_id", e.target.value)}>
                  <option value="">Nenhum</option>
                  {cad.contrapartes.filter((c) => c.ativo || c.id === f.contraparte_id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            </div>
          )}

          {ehDoacao && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-3">
              <div className="font-medium text-sm flex items-center gap-2"><Gift className="w-4 h-4" /> Dados da doação</div>
              <label className="flex items-center justify-between gap-3 text-sm">Doador pediu anonimato<Switch checked={f.doacao_anonima} onCheckedChange={(v) => set("doacao_anonima", v)} /></label>
              <label className="flex items-center justify-between gap-3 text-sm">Doação em bens (alimentos, móveis, material)<Switch checked={f.doacao_em_especie} onCheckedChange={(v) => set("doacao_em_especie", v)} /></label>
              {f.doacao_em_especie && <Textarea rows={2} value={f.doacao_bens} onChange={(e) => set("doacao_bens", e.target.value)} placeholder="O que foi doado, quantidade e valor estimado" />}
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Destinação</Label>
                  <select className={sel} value={f.doacao_destinacao} onChange={(e) => set("doacao_destinacao", e.target.value)}>
                    <option value="livre">Livre (uso geral da casa)</option>
                    <option value="vinculada">Vinculada a uma finalidade</option>
                  </select>
                </div>
                {f.doacao_destinacao === "vinculada" && <div className="space-y-1.5"><Label>Finalidade *</Label><Input value={f.doacao_finalidade} onChange={(e) => set("doacao_finalidade", e.target.value)} placeholder="Ex.: Reforma do telhado" /></div>}
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Centro de custo</Label>
              <select className={sel} value={f.centro_id} onChange={(e) => set("centro_id", e.target.value)}>
                <option value="">Casa (geral)</option>
                {cad.centros.filter((c) => c.ativo || c.id === f.centro_id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div className="space-y-1.5"><Label>Nº do documento</Label><Input value={f.documento_numero} onChange={(e) => set("documento_numero", e.target.value)} placeholder="Nota fiscal, recibo, boleto" /></div>
          </div>

          <div className="space-y-1.5"><Label>Observações</Label><Textarea rows={2} value={f.observacoes} onChange={(e) => set("observacoes", e.target.value)} /></div>
        </fieldset>

        {/* Comprovantes */}
        <div className="rounded-xl border p-3 space-y-2">
          <div className="font-medium text-sm flex items-center gap-2"><Paperclip className="w-4 h-4" /> Comprovantes</div>
          {(anexos.data ?? []).map((a) => (
            <button key={a.id} type="button" onClick={() => abrirAnexo(a.caminho).catch((e) => toast.error(erroAmigavel(e)))} className="flex items-center gap-2 text-sm text-primary hover:underline">
              <FileText className="w-4 h-4" /> {TIPOS_ANEXO[a.tipo_documento] ?? "Arquivo"}: {a.nome}
            </button>
          ))}
          {existente && !anexos.isLoading && (anexos.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhum comprovante anexado.</p>}
          {podeEditar && lancamento?.status !== "cancelado" && (
            <div className="flex flex-wrap items-center gap-2">
              <select className={`${sel} w-auto h-9`} value={tipoAnexo} onChange={(e) => setTipoAnexo(e.target.value)}>
                {Object.entries(TIPOS_ANEXO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <label className="inline-flex items-center gap-2 rounded-md border px-3 h-9 text-sm cursor-pointer hover:bg-muted">
                <Upload className="w-4 h-4" /> Escolher arquivos
                <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => setArquivos([...(e.target.files ?? [])])} />
              </label>
              {arquivos.length > 0 && <span className="text-sm text-muted-foreground">{arquivos.length} arquivo(s)</span>}
              {existente && arquivos.length > 0 && <Button size="sm" variant="secondary" onClick={enviarSo} disabled={salvando}>Anexar agora</Button>}
            </div>
          )}
        </div>

        {existente && (
          <div className="space-y-2">
            <button type="button" className="text-sm text-muted-foreground flex items-center gap-1.5 hover:text-foreground" onClick={() => setVerHistorico((v) => !v)}>
              <History className="w-4 h-4" /> {verHistorico ? "Esconder histórico" : "Ver histórico de alterações"}
            </button>
            {verHistorico && (
              <ul className="text-sm space-y-1 border-l-2 pl-3">
                {(historico.data ?? []).map((h) => (
                  <li key={h.id}><span className="font-medium">{ACOES_AUDITORIA[h.acao] ?? h.acao}</span> · {h.usuario_nome || "Sistema"} · {new Date(h.em).toLocaleString("pt-BR")}</li>
                ))}
                {historico.isLoading && <li className="text-muted-foreground">Carregando...</li>}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">Registrado em {new Date(lancamento!.criado_em!).toLocaleString("pt-BR")}{lancamento!.valor_pago != null && ` · Valor efetivo ${moeda(lancamento!.valor_pago)}`}</p>
          </div>
        )}

        {cancelando ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2">
            <Label>Motivo do cancelamento *</Label>
            <Textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: lançado em duplicidade" />
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => setCancelando(false)}>Voltar</Button>
              <Button variant="destructive" onClick={cancelar} disabled={salvando}>Confirmar cancelamento</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-between pt-1">
            {existente && podeEditar && lancamento?.status !== "cancelado" ? (
              <Button variant="ghost" className="text-red-600" onClick={() => setCancelando(true)}><Ban className="w-4 h-4 mr-1" /> Cancelar lançamento</Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={aoFechar}>Fechar</Button>
              {!somenteLeitura && <Button onClick={gravar} disabled={salvando}>{salvando ? "Salvando..." : existente ? "Salvar alterações" : "Registrar"}</Button>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
