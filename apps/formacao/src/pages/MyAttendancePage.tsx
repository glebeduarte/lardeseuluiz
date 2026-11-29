import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PaginaAluno } from '@/components/aluno/PaginaAluno';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { CheckCircle2, Circle, ChevronDown, ClipboardCheck } from 'lucide-react';

// Situação do aluno em cada curso em que está inscrito.
// Aprovado = presença mínima (mesma regra do painel de presença da gestão) E aprovação em todas as
// avaliações publicadas do curso. Presença conta pelo link de presença ou pela aula marcada como concluída.
const MINIMO_PRESENCA = 70;
const NOTA_MINIMA_AVALIACAO = 70;

interface Aula { id: string; titulo: string; modulo: string; presente: boolean }
interface Avaliacao { id: string; titulo: string; situacao: 'aprovada' | 'refazer' | 'pendente'; nota: number | null }
interface SituacaoCurso {
  id: string;
  titulo: string;
  aulas: Aula[];
  presencas: number;
  percentual: number;
  avaliacoes: Avaliacao[];
  frequenciaOk: boolean;
  avaliacoesOk: boolean;
  aprovado: boolean;
}

async function carregar(userId: string): Promise<SituacaoCurso[]> {
  const { data: matriculas } = await supabase.from('enrollments').select('course_id').eq('user_id', userId).eq('status', 'approved');
  const ids = Array.from(new Set((matriculas ?? []).map((m) => m.course_id)));
  if (!ids.length) return [];

  const [cursosRes, modulosRes, presRes, concRes, avalRes] = await Promise.all([
    supabase.from('courses').select('id, title').in('id', ids),
    supabase.from('modules').select('id, title, course_id, order_index').in('course_id', ids).order('order_index'),
    supabase.from('attendance_records').select('lesson_id').eq('user_id', userId),
    supabase.from('lesson_progress').select('lesson_id').eq('user_id', userId).eq('completed', true),
    supabase.from('assessments').select('id, title, course_id').in('course_id', ids).eq('status', 'published'),
  ]);
  const modulos = modulosRes.data ?? [];
  const { data: aulasDb } = modulos.length
    ? await supabase.from('lessons').select('id, title, module_id, order_index').in('module_id', modulos.map((m) => m.id)).order('order_index')
    : { data: [] as { id: string; title: string; module_id: string; order_index: number }[] };

  const avals = avalRes.data ?? [];
  const { data: tentativas } = avals.length
    ? await supabase.from('assessment_attempts').select('assessment_id, score, passed, submitted_at')
        .eq('user_id', userId).in('assessment_id', avals.map((a) => a.id)).not('submitted_at', 'is', null)
        .order('submitted_at', { ascending: false })
    : { data: [] as { assessment_id: string; score: number | null; passed: boolean | null; submitted_at: string | null }[] };

  const presentes = new Set([...(presRes.data ?? []), ...(concRes.data ?? [])].map((r) => r.lesson_id));
  const ordemModulo = new Map(modulos.map((m, i) => [m.id, i]));

  return (cursosRes.data ?? []).map((c) => {
    const modsDoCurso = modulos.filter((m) => m.course_id === c.id);
    const nomeModulo = new Map(modsDoCurso.map((m) => [m.id, m.title]));
    const aulas: Aula[] = (aulasDb ?? [])
      .filter((l) => nomeModulo.has(l.module_id))
      .sort((a, b) => (ordemModulo.get(a.module_id)! - ordemModulo.get(b.module_id)!) || a.order_index - b.order_index)
      .map((l) => ({ id: l.id, titulo: l.title, modulo: nomeModulo.get(l.module_id) ?? '', presente: presentes.has(l.id) }));
    const presencas = aulas.filter((a) => a.presente).length;
    const percentual = aulas.length ? Math.round((presencas * 100) / aulas.length) : 0;

    const avaliacoes: Avaliacao[] = avals.filter((a) => a.course_id === c.id).map((a) => {
      const minhas = (tentativas ?? []).filter((t) => t.assessment_id === a.id);
      const aprovada = minhas.find((t) => (t.score ?? 0) >= NOTA_MINIMA_AVALIACAO);
      if (aprovada) return { id: a.id, titulo: a.title, situacao: 'aprovada', nota: aprovada.score };
      if (minhas.length) return { id: a.id, titulo: a.title, situacao: 'refazer', nota: minhas[0].score };
      return { id: a.id, titulo: a.title, situacao: 'pendente', nota: null };
    });

    const frequenciaOk = aulas.length > 0 && presencas * 100 >= MINIMO_PRESENCA * aulas.length;
    const avaliacoesOk = avaliacoes.every((a) => a.situacao === 'aprovada');
    return { id: c.id, titulo: c.title, aulas, presencas, percentual, avaliacoes, frequenciaOk, avaliacoesOk, aprovado: frequenciaOk && avaliacoesOk };
  })
    .filter((c) => c.aulas.length > 0 || c.avaliacoes.length > 0)
    .sort((a, b) => Number(a.aprovado) - Number(b.aprovado) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
}

/** Quantas presenças a mais faltam para chegar ao mínimo, contando as aulas já publicadas. */
function faltamPresencas(c: SituacaoCurso) {
  return Math.max(Math.ceil((MINIMO_PRESENCA * c.aulas.length) / 100) - c.presencas, 0);
}

function Selo({ aprovado }: { aprovado: boolean }) {
  return (
    <span className={`shrink-0 text-[12px] font-semibold rounded-full px-2.5 py-1 ${aprovado ? 'bg-[#172a1d] text-[#3fc07a]' : 'bg-[#2b2206] text-[#ffc116]'}`}>
      {aprovado ? 'Aprovado' : 'Ainda não aprovado'}
    </span>
  );
}

function CartaoCurso({ c }: { c: SituacaoCurso }) {
  const [aberto, setAberto] = useState(false);
  const pendentes = c.avaliacoes.filter((a) => a.situacao !== 'aprovada');
  const faltam = faltamPresencas(c);

  return (
    <section className="rounded-xl bg-[#111] overflow-hidden" aria-labelledby={`curso-${c.id}`}>
      <div className="p-5 md:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={`curso-${c.id}`} className="text-[20px] font-semibold text-white leading-snug">{c.titulo}</h2>
          <Selo aprovado={c.aprovado} />
        </div>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {/* Frequência */}
          <div>
            <div className="flex items-baseline justify-between">
              <p className="text-[14px] font-semibold text-[#b4b4b4]">Frequência</p>
              <p className="text-[14px] text-white tabular-nums">
                <span className="text-[18px] font-semibold">{c.percentual}%</span>
                <span className="text-[#949494]"> · {c.presencas} de {c.aulas.length} aulas</span>
              </p>
            </div>
            <div role="progressbar" aria-valuenow={c.percentual} aria-valuemin={0} aria-valuemax={100} aria-label={`Frequência em ${c.titulo}`}
              className="mt-2 h-1.5 rounded-full overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${c.percentual}%` }} />
            </div>
            <p className={`mt-2 text-[13px] ${c.frequenciaOk ? 'text-[#3fc07a]' : 'text-[#b4b4b4]'}`}>
              {c.frequenciaOk
                ? `Frequência mínima de ${MINIMO_PRESENCA}% atingida.`
                : `O mínimo é ${MINIMO_PRESENCA}%. Faltam ${faltam} ${faltam === 1 ? 'presença' : 'presenças'} nas aulas publicadas até agora.`}
            </p>
          </div>

          {/* Avaliações */}
          <div>
            <p className="text-[14px] font-semibold text-[#b4b4b4]">Avaliações</p>
            {c.avaliacoes.length === 0 ? (
              <p className="mt-2 text-[13px] text-[#949494]">Este curso ainda não tem avaliações publicadas.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {c.avaliacoes.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 text-[14px]">
                    {a.situacao === 'aprovada'
                      ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[#3fc07a]" aria-hidden />
                      : <ClipboardCheck className="h-4 w-4 shrink-0 text-[#ffc116]" aria-hidden />}
                    <span className="min-w-0 flex-1 truncate text-white">{a.titulo}</span>
                    <span className={`shrink-0 text-[13px] ${a.situacao === 'aprovada' ? 'text-[#3fc07a]' : 'text-[#ffc116]'}`}>
                      {a.situacao === 'aprovada' ? `Aprovada${a.nota != null ? ` · ${a.nota}%` : ''}`
                        : a.situacao === 'refazer' ? `Refazer${a.nota != null ? ` · ${a.nota}%` : ''}` : 'A responder'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {pendentes.length > 0 && (
          <div className="mt-5 rounded-lg bg-[#2b2206] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="flex-1 text-[14px] text-[#f5e3a8]">
              {pendentes.length === 1
                ? 'Falta 1 avaliação para a aprovação. Ela fica na página do curso, junto das aulas.'
                : `Faltam ${pendentes.length} avaliações para a aprovação. Elas ficam na página do curso, junto das aulas.`}
            </p>
            <Link to={`/course/${c.id}`} className="aluno-botao aluno-botao--principal !h-10 !text-[14px]">Responder avaliações</Link>
          </div>
        )}
      </div>

      {c.aulas.length > 0 && (
        <>
          <button onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
            className="w-full flex items-center justify-between gap-3 px-5 md:px-6 py-3.5 border-t border-[#1f1f1f] text-[14px] font-semibold text-[#b4b4b4] hover:text-white transition-colors">
            {aberto ? 'Ocultar aulas' : 'Ver presença em cada aula'}
            <ChevronDown className={`h-4 w-4 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {aberto && (
            <ol className="border-t border-[#1f1f1f]">
              {c.aulas.map((a, i) => (
                <li key={a.id} className="flex items-center gap-4 px-5 md:px-6 py-3 border-b border-[#1a1a1a] last:border-0">
                  {a.presente
                    ? <CheckCircle2 className="h-5 w-5 shrink-0 text-[#3fc07a]" aria-label="Presente" />
                    : <Circle className="h-5 w-5 shrink-0 text-[#4a4a4a]" aria-label="Ausente" />}
                  <div className="min-w-0">
                    <p className="text-[15px] text-white leading-snug"><span className="text-[#949494] tabular-nums">{i + 1}. </span>{a.titulo}</p>
                    {a.modulo && <p className="text-[13px] text-[#949494] truncate">{a.modulo}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

export default function MyAttendancePage() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['minha-frequencia', user?.id],
    enabled: !!user,
    queryFn: () => carregar(user!.id),
  });

  return (
    <DashboardLayout>
      <PaginaAluno titulo="Minha frequência"
        descricao={`Sua situação em cada curso. Para ser aprovado, é preciso ter ${MINIMO_PRESENCA}% de presença e tirar pelo menos ${NOTA_MINIMA_AVALIACAO}% em cada avaliação do curso.`}>
        {isLoading ? (
          <div className="space-y-4" aria-busy="true" aria-label="Carregando sua frequência">
            {[0, 1].map((k) => <div key={k} className="h-48 rounded-xl bg-[#111]" />)}
          </div>
        ) : isError ? (
          <div>
            <p className="text-white">Não conseguimos carregar sua frequência agora.</p>
            <button className="aluno-botao aluno-botao--secundario mt-4" onClick={() => refetch()}>Tentar de novo</button>
          </div>
        ) : !data?.length ? (
          <div className="rounded-xl bg-[#111] p-8">
            <p className="text-[16px] font-semibold text-white">Você ainda não tem frequência registrada</p>
            <p className="mt-1 text-[14px] text-[#b4b4b4]">Quando você estiver inscrito em um curso com aulas, sua situação aparece aqui.</p>
            <Link to="/explore" className="aluno-botao aluno-botao--secundario mt-5">Ver cursos</Link>
          </div>
        ) : (
          <div className="space-y-4">
            {data.map((c) => <CartaoCurso key={c.id} c={c} />)}
          </div>
        )}
      </PaginaAluno>
    </DashboardLayout>
  );
}
