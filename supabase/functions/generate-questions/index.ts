import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Gera questões de avaliação da Formação a partir das aulas selecionadas ou de um texto colado.
// Portada do projeto Lovable (que usava o gateway de IA do Lovable) para a OpenAI.
// Só administradores da Formação podem chamar. Segredo necessário no Supabase: OPENAI_API_KEY.
// Os erros voltam com status 200 e { error }, para o app mostrar a mensagem real em vez de
// "Failed to send a request to the Edge Function".
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SCHEMA_QUESTOES = {
  type: "object",
  additionalProperties: false,
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          question_type: { type: "string", enum: ["multiple_choice", "true_false"] },
          statement: { type: "string" },
          alternatives: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: { id: { type: "string" }, text: { type: "string" } },
              required: ["id", "text"],
            },
          },
          correct_answer: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["question_type", "statement", "alternatives", "correct_answer", "explanation"],
      },
    },
  },
  required: ["questions"],
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Entre na plataforma para gerar questões." });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      db: { schema: "formacao" },
    });

    const { data: quem, error: quemErr } = await admin.auth.getUser(auth.replace("Bearer ", ""));
    if (quemErr || !quem?.user) return json({ error: "Sessão expirada. Entre de novo." });
    const { data: ehAdmin } = await admin.rpc("is_admin", { user_id: quem.user.id });
    if (!ehAdmin) return json({ error: "Só administradores da Formação podem gerar questões." });

    const chave = Deno.env.get("OPENAI_API_KEY");
    if (!chave) return json({ error: "A chave da OpenAI ainda não foi configurada no Supabase (OPENAI_API_KEY)." });

    const {
      lesson_ids,
      quantity = 10,
      question_types = ["multiple_choice", "true_false"],
      content_text,
      exclude_statements,
    } = await req.json();
    const qtd = Math.max(1, Math.min(Number(quantity) || 10, 30));

    const partes: string[] = [];
    if (content_text) partes.push(String(content_text));

    if (Array.isArray(lesson_ids) && lesson_ids.length > 0) {
      const { data: aulas } = await admin.from("lessons").select("title, description").in("id", lesson_ids);
      for (const a of aulas ?? []) partes.push(`Aula: ${a.title}\n${a.description || ""}`);
      const { data: anexos } = await admin.from("attachments").select("name").in("lesson_id", lesson_ids);
      if (anexos?.length) partes.push("Materiais de apoio: " + anexos.map((x) => x.name).join(", "));
    }

    const conteudo = partes.join("\n\n---\n\n").slice(0, 60000);
    if (!conteudo.trim()) return json({ error: "Nenhum conteúdo disponível para gerar questões." });

    const tipos = (question_types as string[])
      .map((t) =>
        t === "multiple_choice"
          ? "Múltipla escolha (4 alternativas: a, b, c, d)"
          : t === "true_false"
          ? "Verdadeiro ou Falso (alternativas: v=Verdadeiro, f=Falso)"
          : t
      )
      .join(" e ");

    const evitar = Array.isArray(exclude_statements) && exclude_statements.length
      ? `\n- NÃO repita questões semelhantes a estas:\n${exclude_statements.map((s: string) => `  * "${s}"`).join("\n")}`
      : "";

    const sistema = `Você é um especialista em educação espírita e avaliações pedagógicas.
Gere questões de avaliação sobre o conteúdo fornecido.

REGRAS:
- Gere exatamente ${qtd} questões
- Tipos permitidos: ${tipos}
- Cada questão deve ter: enunciado claro, alternativas, resposta correta (ID da alternativa) e uma explicação
- Para múltipla escolha: use IDs a, b, c, d
- Para verdadeiro/falso: use IDs v (Verdadeiro), f (Falso)
- As questões devem testar compreensão, não apenas memorização
- Varie a dificuldade entre fácil, média e difícil
- Escreva em português brasileiro, sem travessões${evitar}`;

    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("OPENAI_TEXT_MODEL") ?? "gpt-4o-mini",
        messages: [
          { role: "system", content: sistema },
          { role: "user", content: `Com base no conteúdo abaixo, gere ${qtd} questões de avaliação.\n\nCONTEÚDO:\n${conteudo}` },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "questoes", strict: true, schema: SCHEMA_QUESTOES },
        },
      }),
    });
    const r = await resp.json();
    if (!resp.ok) {
      console.error("OpenAI", resp.status, r);
      if (resp.status === 429) return json({ error: "Limite de requisições excedido. Tente novamente em alguns segundos." });
      return json({ error: `A IA não conseguiu gerar as questões: ${r?.error?.message ?? resp.status}` });
    }

    const texto = r?.choices?.[0]?.message?.content;
    if (!texto) return json({ error: "A IA não devolveu questões. Tente de novo." });
    const gerado = JSON.parse(texto);
    return json({ questions: gerado.questions ?? [] });
  } catch (e) {
    console.error("generate-questions", e);
    return json({ error: e instanceof Error ? e.message : "Erro inesperado ao gerar questões." });
  }
});
