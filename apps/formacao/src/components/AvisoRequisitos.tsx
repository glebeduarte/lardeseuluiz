import { ShieldAlert } from 'lucide-react';
import { juntarTitulos } from '@/lib/enrollments';

/**
 * Aviso de pré-requisito do curso. "pendentes" (opcional) lista os cursos em que a pessoa ainda não foi
 * aprovada; sem essa lista, o aviso só informa a exigência.
 */
export function AvisoRequisitos({ requisitos, pendentes, escuro }: { requisitos: string[]; pendentes?: string[]; escuro?: boolean }) {
  if (!requisitos.length) return null;
  const bloqueado = !!pendentes?.length;
  return (
    <div role={bloqueado ? 'alert' : 'note'}
      className={`rounded-xl border-2 p-4 sm:p-5 flex gap-3 ${escuro ? 'border-[#ffc116] bg-[#2b2206] text-[#f5e3a8]' : 'border-amber-500 bg-amber-50 text-amber-900'}`}>
      <ShieldAlert className={`h-6 w-6 shrink-0 ${escuro ? 'text-[#ffc116]' : 'text-amber-600'}`} aria-hidden />
      <div className="space-y-1.5">
        <p className={`font-extrabold uppercase tracking-wide text-[15px] ${escuro ? 'text-[#ffc116]' : 'text-amber-800'}`}>Requisito para inscrição</p>
        <p className="text-[15px] leading-relaxed">
          Para se inscrever, é preciso estar <strong>APROVADO</strong> no {juntarTitulos(requisitos)}.
          Aprovado significa ter pelo menos 70% de presença e 70% em cada avaliação de cada curso.
        </p>
        {bloqueado && (
          <p className="text-[15px] font-semibold">
            Você ainda não foi aprovado no {juntarTitulos(pendentes!)}, por isso a inscrição não está liberada.
            Confira sua situação em Minha frequência.
          </p>
        )}
      </div>
    </div>
  );
}
