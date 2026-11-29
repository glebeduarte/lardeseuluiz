import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Sparkles, RefreshCw } from 'lucide-react';

// Gera a capa do curso com a IA de imagens da OpenAI (função gerar-imagem-curso) e guarda no Storage.
// formato "capa" = imagem de fundo da página do curso (horizontal); "card" = cartaz da vitrine (vertical).
export function GerarCapaCurso({ titulo, descricao, formato, pasta, aoUsar }: {
  titulo: string;
  descricao?: string;
  formato: 'capa' | 'card';
  pasta: string;
  aoUsar: (url: string) => void;
}) {
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [ideia, setIdeia] = useState('');
  const [imagem, setImagem] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const gerar = async () => {
    setGerando(true);
    const { data, error } = await supabase.functions.invoke('gerar-imagem-curso', {
      body: { titulo, descricao, ideia, formato },
    });
    setGerando(false);
    if (error || data?.error) {
      toast({ title: 'Não foi possível gerar a imagem', description: data?.error ?? 'Tente de novo em instantes.', variant: 'destructive' });
      return;
    }
    setImagem(data.imagem);
  };

  const usar = async () => {
    if (!imagem) return;
    setSalvando(true);
    try {
      const blob = await (await fetch(imagem)).blob();
      const nome = `${pasta}/ia-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const { error } = await supabase.storage.from('course-assets').upload(nome, blob, { contentType: 'image/png' });
      if (error) throw error;
      aoUsar(supabase.storage.from('course-assets').getPublicUrl(nome).data.publicUrl);
      toast({ title: 'Imagem aplicada', description: 'Clique em Salvar para gravar no curso.' });
      setAberto(false);
      setImagem(null);
    } catch (e) {
      toast({ title: 'Erro ao guardar a imagem', description: e instanceof Error ? e.message : undefined, variant: 'destructive' });
    }
    setSalvando(false);
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setAberto(true)} disabled={!titulo.trim()}
        title={titulo.trim() ? undefined : 'Preencha o título do curso primeiro'}>
        <Sparkles className="h-4 w-4 mr-2" /> Gerar com IA
      </Button>

      <Dialog open={aberto} onOpenChange={(o) => { if (!gerando && !salvando) setAberto(o); }}>
        <DialogContent className="max-w-2xl max-h-[95vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{formato === 'capa' ? 'Gerar imagem de fundo do curso' : 'Gerar capa do card'}</DialogTitle>
            <DialogDescription>
              Aquarela nas cores da casa, sem texto, a partir do título e da descrição de {titulo || 'curso'}.
              {formato === 'capa' ? ' Formato horizontal.' : ' Formato vertical.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1">
            <Label htmlFor={`ideia-${formato}`}>Ideia para a imagem (opcional)</Label>
            <Textarea id={`ideia-${formato}`} rows={2} value={ideia} onChange={(e) => setIdeia(e.target.value)}
              placeholder="ex.: grupo estudando à luz de um lampião, tons azuis e dourados" />
          </div>

          <div className={`rounded-lg border bg-muted overflow-hidden flex items-center justify-center ${formato === 'capa' ? 'aspect-[3/2]' : 'aspect-[2/3] max-h-[60vh] mx-auto'}`}>
            {gerando ? (
              <div className="text-center text-sm text-muted-foreground space-y-2 p-6">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                <p>Gerando a imagem. Leva cerca de 30 segundos.</p>
              </div>
            ) : imagem ? (
              <img src={imagem} alt="Prévia da imagem gerada" className="w-full h-full object-cover" />
            ) : (
              <p className="text-sm text-muted-foreground p-6 text-center">A prévia aparece aqui.</p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={gerar} disabled={gerando || salvando}>
              {imagem ? <><RefreshCw className="h-4 w-4 mr-2" />Gerar outra</> : <><Sparkles className="h-4 w-4 mr-2" />Gerar imagem</>}
            </Button>
            <Button type="button" onClick={usar} disabled={!imagem || gerando || salvando}>
              {salvando && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Usar esta imagem
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
