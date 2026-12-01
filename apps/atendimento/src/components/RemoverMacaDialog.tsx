import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { MacaAtiva } from "@/components/TransferirMacaDialog";

// Remoção manual de um consulente de uma maca (correção de lançamento errado).
// Fecha só a maca escolhida; as outras macas e o histórico continuam.
// A mudança acontece em atendimento.remover_da_maca(), que grava a observação na ficha.

export function RemoverMacaDialog({
  aberto, aoFechar, consulenteNome, ativas, aoConcluir,
}: {
  aberto: boolean;
  aoFechar: () => void;
  consulenteNome: string;
  ativas: MacaAtiva[];
  aoConcluir: () => void;
}) {
  const [escolhida, setEscolhida] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setEscolhida(ativas.length === 1 ? ativas[0].designacaoId : "");
    setMotivo("");
  }, [aberto, ativas]);

  const maca = ativas.find((a) => a.designacaoId === escolhida);

  const confirmar = async () => {
    if (!maca) return;
    setEnviando(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.rpc as any)("remover_da_maca", { p_designacao: escolhida, p_motivo: motivo || null });
    setEnviando(false);
    if (error) return toast.error(String(error.message).replace(/^.*?ERROR:\s*/, ""));
    toast.success((data as { mensagem?: string })?.mensagem ?? "Pronto.");
    aoConcluir();
    aoFechar();
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o && !enviando) aoFechar(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-['Playfair_Display'] text-xl">Remover de uma maca</DialogTitle>
          <DialogDescription>{consulenteNome}. Use para corrigir um lançamento errado.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-2">
            {ativas.map((a) => (
              <button key={a.designacaoId} type="button" aria-pressed={escolhida === a.designacaoId}
                onClick={() => setEscolhida(a.designacaoId)}
                className={cn("flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors",
                  escolhida === a.designacaoId ? "border-destructive bg-destructive/5 ring-2 ring-destructive/30" : "border-border hover:bg-muted/60")}>
                <span className="shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: a.cor_hex }}>{a.numero}</span>
                <span className="min-w-0 flex-1 truncate text-left font-medium">{a.nome}</span>
                <span className="text-xs text-muted-foreground">{a.feitas} de {a.totais}</span>
                {escolhida === a.designacaoId && <Check className="h-4 w-4 shrink-0 text-destructive" />}
              </button>
            ))}
          </div>

          <label className="grid gap-1.5 text-sm font-medium">
            Motivo <span className="font-normal text-muted-foreground">(opcional, fica no histórico)</span>
            <Textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: lançado na maca errada" />
          </label>

          {maca && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              Sai da <strong>Maca {maca.numero} · {maca.nome}</strong>.
              {ativas.length > 1 ? " Continua nas outras macas." : " Fica sem maca até uma nova designação."} As presenças já lançadas continuam no histórico.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={aoFechar} disabled={enviando}>Cancelar</Button>
          <Button variant="destructive" onClick={confirmar} disabled={!maca || enviando}>{enviando ? "Removendo..." : "Remover da maca"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
