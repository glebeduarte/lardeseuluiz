import { createContext, useContext, type ReactNode } from 'react';
import { CabecalhoPagina } from '@/compartilhado';

/** Verdadeiro quando a página está dentro da moldura do aluno (modo noite, coluna central). */
export const ModoAlunoContext = createContext(false);

/**
 * Página simples da área do aluno: título e conteúdo na mesma coluna central (1208px) e com as
 * mesmas margens do Início e de Cursos. Fora da moldura do aluno (admin na gestão), usa o cabeçalho
 * padrão da plataforma.
 */
export function PaginaAluno({ titulo, descricao, children }: { titulo: string; descricao?: ReactNode; children: ReactNode }) {
  const modoAluno = useContext(ModoAlunoContext);
  if (!modoAluno) {
    return (
      <>
        <CabecalhoPagina titulo={titulo} descricao={typeof descricao === 'string' ? descricao : undefined} />
        {children}
      </>
    );
  }
  return (
    <div className="aluno-coluna pt-8 md:pt-10">
      <h1 className="font-['Playfair_Display'] text-[30px] md:text-[34px] font-bold text-white">{titulo}</h1>
      {descricao && <p className="mt-1 text-[15px] text-[#b4b4b4]">{descricao}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}
