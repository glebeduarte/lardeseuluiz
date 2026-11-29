import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, Mail, MessageCircle } from 'lucide-react';
import logo from '@/assets/logo-lar-seu-luiz.png';

// Página de confirmação da inscrição no ESDE (1, 2 e 3).
// O link do grupo de WhatsApp é o da primeira aula do ESDE 1 ("Informações Iniciais", módulo "Comece aqui"),
// lido pela função formacao.esde_link_grupo_whatsapp(). Nome e e-mail chegam pelo estado da navegação,
// nunca pela URL; se a página for recarregada, ela continua funcionando sem eles.

export interface EstadoConfirmacao {
  nome?: string;
  email?: string;
  /** Conta criada agora: mostra o passo de confirmar o e-mail. */
  contaNova?: boolean;
}

export default function InscricaoConfirmada() {
  const { cursoId } = useParams();
  const { state } = useLocation() as { state: EstadoConfirmacao | null };
  const [titulo, setTitulo] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [clicou, setClicou] = useState(false);

  useEffect(() => {
    Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase.rpc as any)('esde_link_grupo_whatsapp'),
      cursoId ? supabase.from('courses').select('title').eq('id', cursoId).maybeSingle() : Promise.resolve({ data: null }),
    ]).then(([l, c]) => {
      setLink((l?.data as string | null) ?? null);
      setTitulo((c?.data as { title?: string } | null)?.title ?? null);
      setCarregando(false);
    });
  }, [cursoId]);

  const primeiroNome = state?.nome?.trim().split(' ')[0];
  const contaNova = !!state?.contaNova;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center gap-3">
          <img src={logo} alt="Lar de Seu Luiz" className="h-10 w-10 rounded-lg object-contain" />
          <p className="font-['Playfair_Display'] text-lg font-semibold text-foreground leading-tight">Área de Formação do Lar de Seu Luiz</p>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-8 sm:py-12 space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto p-3 rounded-full bg-primary/10 w-fit">
            <CheckCircle2 className="h-9 w-9 text-primary" />
          </div>
          <h1 className="font-['Playfair_Display'] text-2xl sm:text-3xl font-bold text-foreground">
            {primeiroNome ? `${primeiroNome}, recebemos sua inscrição` : 'Recebemos sua inscrição'}
          </h1>
          <p className="text-muted-foreground">
            {titulo ? <>Curso: <span className="font-medium text-foreground">{titulo}</span></> : 'Estudo Sistematizado da Doutrina Espírita (ESDE)'}
          </p>
        </div>

        {/* Aviso obrigatório */}
        <section role="alert" aria-labelledby="aviso-grupo"
          className="rounded-2xl border-4 border-red-600 bg-red-50 p-5 sm:p-6 space-y-4 shadow-lg">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-8 w-8 shrink-0 text-red-600" aria-hidden />
            <div className="space-y-2">
              <h2 id="aviso-grupo" className="text-lg sm:text-xl font-extrabold uppercase tracking-wide text-red-700">
                Atenção: sua inscrição ainda não está confirmada
              </h2>
              <p className="text-base text-red-900 leading-relaxed">
                Para confirmar a inscrição, você <strong className="underline">deve entrar no grupo de WhatsApp da turma</strong>.
                Quem não entrar no grupo não tem a inscrição confirmada.
              </p>
              <p className="text-sm text-red-900/80 leading-relaxed">
                É pelo grupo que enviamos o link das aulas ao vivo, os avisos e os materiais de estudo.
              </p>
            </div>
          </div>

          {carregando ? (
            <div className="flex justify-center py-3"><Loader2 className="h-6 w-6 animate-spin text-red-600" /></div>
          ) : link ? (
            <Button asChild size="lg" className="w-full h-14 text-base font-bold bg-[#25D366] hover:bg-[#1ebe5a] text-white">
              <a href={link} target="_blank" rel="noreferrer" onClick={() => setClicou(true)}>
                <MessageCircle className="h-6 w-6 mr-2" /> Entrar no grupo de WhatsApp agora
              </a>
            </Button>
          ) : (
            <p className="text-sm font-medium text-red-900">
              Não conseguimos carregar o link agora. Ele está na primeira aula do ESDE 1, "Informações Iniciais",
              dentro da área do aluno. Se não encontrar, fale com a Secretaria de Formação.
            </p>
          )}
          {clicou && (
            <p className="text-sm text-red-900 text-center">
              Se o WhatsApp não abriu, toque no botão de novo. Depois de entrar, sua inscrição está confirmada.
            </p>
          )}
        </section>

        {contaNova && (
          <section className="rounded-xl bg-muted p-5 space-y-2">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Mail className="h-4 w-4" aria-hidden /> Depois, confirme seu e-mail
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Enviamos uma mensagem para {state?.email
                ? <span className="font-medium text-foreground break-all">{state.email}</span>
                : 'o e-mail que você informou'}. Clique no link dela para ativar sua conta e acessar as aulas.
              Confira também a caixa de spam.
            </p>
          </section>
        )}

        <Button asChild variant="outline" className="w-full">
          {contaNova || !cursoId
            ? <a href={`${import.meta.env.BASE_URL}auth`}>Acessar a área do aluno <ArrowRight className="h-4 w-4 ml-2" /></a>
            : <Link to={`/course/${cursoId}`}>Ir para o curso <ArrowRight className="h-4 w-4 ml-2" /></Link>}
        </Button>
      </main>
    </div>
  );
}

