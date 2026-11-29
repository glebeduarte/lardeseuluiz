import { supabase } from '@/integrations/supabase/client';

/**
 * Get the active class_group for a course (first/default turma).
 */
export async function getClassGroupForCourse(courseId: string): Promise<string | null> {
  const { data } = await supabase
    .from('class_groups')
    .select('id')
    .eq('course_id', courseId)
    .order('created_at', { ascending: true })
    .limit(1)
    .single();
  return data?.id ?? null;
}

/**
 * Enroll a user in a course by finding the active turma and inserting the enrollment.
 */
export async function enrollUserInCourse(userId: string, courseId: string) {
  const classGroupId = await getClassGroupForCourse(courseId);
  if (!classGroupId) {
    return { error: { message: 'Turma não encontrada para este curso.' } };
  }
  const { error } = await supabase
    .from('enrollments')
    .insert({
      user_id: userId,
      course_id: courseId,
      class_group_id: classGroupId,
      status: 'approved',
    });
  return { error };
}

/** ESDE 1, 2 e 3: depois da inscrição vão para /inscricao/confirmada/:cursoId (grupo de WhatsApp obrigatório). */
export const ehEsde = (titulo: string | null | undefined) => /\bESDE\b/i.test(titulo ?? '');

export interface RequisitoPendente { course_id: string; title: string }

/** Cursos exigidos (pré-requisitos) em que a pessoa logada ainda não foi aprovada. Lista vazia = pode se inscrever. */
export async function requisitosPendentes(courseId: string): Promise<RequisitoPendente[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase.rpc as any)('requisitos_pendentes', { p_course: courseId });
  return (data ?? []) as RequisitoPendente[];
}

/** Títulos dos cursos exigidos para se inscrever neste curso (vazio = sem pré-requisito). */
export async function tituloDosRequisitos(courseId: string): Promise<string[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: c } = await (supabase.from('courses') as any).select('prerequisitos').eq('id', courseId).maybeSingle();
  const ids: string[] = c?.prerequisitos ?? [];
  if (!ids.length) return [];
  const { data } = await supabase.from('courses').select('title').in('id', ids);
  return (data ?? []).map((x) => x.title).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** "ESDE I e ESDE II" */
export const juntarTitulos = (t: string[]) => (t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} e ${t[t.length - 1]}`);
