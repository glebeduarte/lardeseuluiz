// Financeiro da Governança: tipos, rótulos e acesso ao banco (schema governanca, tabelas fin_*).
// As regras de transparência (mês fechado, sem apagar lançamento pago, auditoria) ficam no banco.
import { supabase } from "@/integrations/supabase/client";

// As tabelas fin_* ainda não estão nos tipos gerados do Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = supabase as any;

export type TipoLanc = "receita" | "despesa" | "transferencia";
export type StatusLanc = "previsto" | "pago" | "cancelado";

export interface Conta { id: string; nome: string; tipo: string; banco: string | null; agencia: string | null; numero: string | null; chave_pix: string | null; saldo_inicial: number; data_saldo_inicial: string; ativa: boolean; ordem: number; observacoes: string | null }
export interface Categoria { id: string; nome: string; tipo: "receita" | "despesa"; grupo: string | null; ativa: boolean; ordem: number }
export interface Centro { id: string; nome: string; descricao: string | null; ativo: boolean; ordem: number }
export interface Contraparte { id: string; nome: string; tipo: string; documento: string | null; telefone: string | null; email: string | null; chave_pix: string | null; pessoa_id: string | null; ativo: boolean; observacoes: string | null }
export interface Pessoa { id: string; full_name: string }

export interface Lancamento {
  id: string; numero: number; tipo: TipoLanc; natureza: string; descricao: string;
  valor: number; valor_pago: number | null; juros_multa: number; desconto: number;
  status: StatusLanc; competencia: string; vencimento: string | null; data_pagamento: string | null;
  categoria_id: string | null; centro_id: string | null; conta_id: string | null; conta_destino_id: string | null;
  pessoa_id: string | null; contraparte_id: string | null; forma_pagamento: string | null; documento_numero: string | null;
  doacao_anonima: boolean; doacao_destinacao: string | null; doacao_finalidade: string | null;
  doacao_em_especie: boolean; doacao_bens: string | null; recibo_emitido_em: string | null;
  assinatura_id: string | null; parcela_numero: number | null; parcela_total: number | null; grupo_parcelas: string | null;
  observacoes: string | null; cancelado_motivo: string | null; cancelado_em: string | null;
  criado_em: string; atualizado_em: string;
  fin_anexos?: { id: string }[];
}

export interface Assinatura {
  id: string; tipo: "receita" | "despesa"; descricao: string; valor: number; valor_variavel: boolean;
  periodicidade: string; dia_vencimento: number; inicio: string; fim: string | null;
  categoria_id: string | null; centro_id: string | null; conta_id: string | null;
  pessoa_id: string | null; contraparte_id: string | null; forma_pagamento: string | null;
  ativa: boolean; observacoes: string | null;
}

export interface Fechamento {
  competencia: string; fechado: boolean; fechado_em: string; total_receitas: number | null; total_despesas: number | null;
  saldo_final: number | null; observacoes: string | null; aprovado_conselho_em: string | null; aprovado_conselho_obs: string | null;
  reaberto_motivo: string | null; reaberto_em: string | null;
}

export interface Auditoria { id: number; tabela: string; registro_id: string; acao: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; usuario_nome: string | null; em: string }

// ---------------------------------------------------------------- rótulos
export const NATUREZAS_RECEITA: Record<string, string> = {
  doacao: "Doação", contribuicao_associado: "Contribuição de associado", rifa: "Rifa", evento: "Evento ou bazar",
  venda: "Venda", convenio: "Convênio ou parceria", rendimento: "Rendimento", outra_receita: "Outra receita",
};
export const NATUREZAS_DESPESA: Record<string, string> = {
  conta_fixa: "Conta fixa", compra: "Compra", servico: "Serviço", imposto_taxa: "Imposto ou taxa", reembolso: "Reembolso a voluntário", outra: "Outra despesa",
};
export const NATUREZAS: Record<string, string> = { ...NATUREZAS_RECEITA, ...NATUREZAS_DESPESA };

export const FORMAS: Record<string, string> = {
  pix: "PIX", dinheiro: "Dinheiro", transferencia: "Transferência", boleto: "Boleto", cartao_debito: "Cartão de débito",
  cartao_credito: "Cartão de crédito", debito_automatico: "Débito automático", cheque: "Cheque", outro: "Outro",
};
export const TIPOS_CONTA: Record<string, string> = { caixa: "Caixa", banco: "Conta corrente", poupanca: "Poupança", aplicacao: "Aplicação", carteira_digital: "Carteira digital" };
export const TIPOS_CONTRAPARTE: Record<string, string> = { fornecedor: "Fornecedor", prestador: "Prestador de serviço", doador: "Doador", orgao_publico: "Órgão público", outro: "Outro" };
export const PERIODICIDADES: Record<string, string> = { mensal: "Mensal", bimestral: "Bimestral", trimestral: "Trimestral", semestral: "Semestral", anual: "Anual" };
export const TIPOS_ANEXO: Record<string, string> = { comprovante: "Comprovante", nota_fiscal: "Nota fiscal", recibo: "Recibo", boleto: "Boleto", contrato: "Contrato", outro: "Outro" };
export const ACOES_AUDITORIA: Record<string, string> = { insert: "Incluiu", update: "Alterou", delete: "Apagou", baixa: "Deu baixa", estorno_baixa: "Desfez a baixa", cancelamento: "Cancelou" };
export const TABELAS_AUDITORIA: Record<string, string> = {
  fin_lancamentos: "Lançamento", fin_assinaturas: "Assinatura", fin_contas: "Conta", fin_categorias: "Categoria",
  fin_centros: "Centro de custo", fin_contrapartes: "Fornecedor ou doador", fin_anexos: "Comprovante", fin_fechamentos: "Fechamento",
};

// ---------------------------------------------------------------- formatação
export const moeda = (v: number | null | undefined) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dataBR = (d: string | null | undefined) => {
  if (!d) return "";
  const [a, m, dia] = d.slice(0, 10).split("-");
  return `${dia}/${m}/${a}`;
};
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const mesExtenso = (comp: string) => {
  const [a, m] = comp.slice(0, 7).split("-");
  return `${MESES[Number(m) - 1]} de ${a}`;
};
export const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const mesAtual = () => hoje().slice(0, 7) + "-01";
export const somarMeses = (comp: string, n: number) => {
  const [a, m] = comp.split("-").map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};
export const fimDoMes = (comp: string) => {
  const [a, m] = comp.split("-").map(Number);
  const d = new Date(a, m, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const valorEfetivo = (l: Pick<Lancamento, "valor" | "valor_pago">) => Number(l.valor_pago ?? l.valor);
export const atrasado = (l: Pick<Lancamento, "status" | "vencimento">) => l.status === "previsto" && !!l.vencimento && l.vencimento < hoje();
export const situacao = (l: Lancamento): { rotulo: string; cor: string } => {
  if (l.status === "cancelado") return { rotulo: "Cancelado", cor: "bg-gray-100 text-gray-600" };
  if (l.status === "pago") return { rotulo: l.tipo === "receita" ? "Recebido" : l.tipo === "despesa" ? "Pago" : "Feita", cor: "bg-emerald-100 text-emerald-800" };
  if (atrasado(l)) return { rotulo: "Atrasado", cor: "bg-red-100 text-red-700" };
  return { rotulo: l.tipo === "receita" ? "A receber" : "A pagar", cor: "bg-amber-100 text-amber-800" };
};
export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Converte "1.234,56" ou "1234.56" em número. */
export const lerValor = (t: string) => {
  const s = String(t).trim().replace(/[^\d.,-]/g, "");
  if (!s) return NaN;
  return s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
};

export function erroAmigavel(e: unknown) {
  const m = (e as { message?: string })?.message || String(e);
  if (m.includes("row-level security") || m.includes("permission denied")) return "Você não tem permissão para esta ação no financeiro.";
  return m;
}

// ---------------------------------------------------------------- consultas
async function lista<T>(q: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export const carregarCadastros = async () => {
  const [contas, categorias, centros, contrapartes, pessoas] = await Promise.all([
    lista<Conta>(db.from("fin_contas").select("*").order("ordem").order("nome")),
    lista<Categoria>(db.from("fin_categorias").select("*").order("tipo").order("ordem").order("nome")),
    lista<Centro>(db.from("fin_centros").select("*").order("ordem").order("nome")),
    lista<Contraparte>(db.from("fin_contrapartes").select("*").order("nome")),
    lista<Pessoa>(db.from("people").select("id, full_name").order("full_name")),
  ]);
  return { contas, categorias, centros, contrapartes, pessoas };
};
export type Cadastros = Awaited<ReturnType<typeof carregarCadastros>>;

export const listarLancamentos = (de: string, ate: string, campo: "competencia" | "vencimento" | "data_pagamento" = "competencia") =>
  lista<Lancamento>(db.from("fin_lancamentos").select("*, fin_anexos(id)").gte(campo, de).lte(campo, ate).order(campo, { ascending: false }).order("numero", { ascending: false }).limit(5000));

export const listarPendentes = () =>
  lista<Lancamento>(db.from("fin_lancamentos").select("*, fin_anexos(id)").eq("status", "previsto").order("vencimento", { ascending: true, nullsFirst: false }).limit(2000));

export const listarAssinaturas = () => lista<Assinatura>(db.from("fin_assinaturas").select("*").order("tipo").order("descricao"));
export const listarFechamentos = () => lista<Fechamento>(db.from("fin_fechamentos").select("*").order("competencia", { ascending: false }));
export const listarAuditoria = (registro?: string) => {
  let q = db.from("fin_auditoria").select("*").order("em", { ascending: false }).limit(300);
  if (registro) q = q.eq("registro_id", registro);
  return lista<Auditoria>(q);
};
export const saldos = async (data = hoje()) => {
  const { data: r, error } = await db.rpc("fin_saldos", { p_data: data });
  if (error) throw error;
  return (r ?? []) as { conta_id: string; nome: string; tipo: string; saldo: number }[];
};

export async function salvar(tabela: string, valores: Record<string, unknown>, id?: string) {
  const q = id ? db.from(tabela).update(valores).eq("id", id) : db.from(tabela).insert(valores);
  const { data, error } = await q.select().single();
  if (error) throw error;
  return data;
}

export async function rpc(nome: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(nome, args);
  if (error) throw error;
  return data;
}

// ---------------------------------------------------------------- comprovantes
export async function enviarAnexo(lancamentoId: string, arquivo: File, tipo = "comprovante") {
  const limpo = arquivo.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
  const caminho = `${lancamentoId}/${Date.now()}_${limpo}`;
  const up = await supabase.storage.from("financeiro").upload(caminho, arquivo);
  if (up.error) throw up.error;
  const { error } = await db.from("fin_anexos").insert({ lancamento_id: lancamentoId, caminho, nome: arquivo.name, tamanho: arquivo.size, tipo_documento: tipo });
  if (error) throw error;
}
export async function abrirAnexo(caminho: string) {
  const { data, error } = await supabase.storage.from("financeiro").createSignedUrl(caminho, 300);
  if (error) throw error;
  window.open(data.signedUrl, "_blank", "noopener");
}

// ---------------------------------------------------------------- exportação
export function baixarCSV(nome: string, linhas: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + linhas.map((l) => l.map(esc).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = nome;
  a.click();
  URL.revokeObjectURL(a.href);
}
