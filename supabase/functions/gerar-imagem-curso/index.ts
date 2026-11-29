import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Gera as capas de um curso (imagem de fundo da página do curso, horizontal, ou cartaz da vitrine, vertical)
// em aquarela, com a IA de imagens da OpenAI, sem texto. Só administradores da Formação podem chamar.
// Segredo necessário no Supabase: OPENAI_API_KEY.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
// Erros voltam com status 200 e { error }, para o app mostrar a mensagem.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function montarPrompt(titulo: string, descricao: string, ideia: string, formato: string) {
  const horizontal = formato === "capa";
  return [
    `Ilustração para a capa de um curso de estudo espírita (Doutrina Espírita, Allan Kardec) do Lar de Seu Luiz.`,
    `Curso: "${titulo}".`,
    descricao ? `Sobre o curso: ${descricao}.` : "",
    ideia ? `Direção visual pedida: ${ideia}.` : "",
    `Estilo: pintura em aquarela impressionista, técnica molhado sobre molhado, sobre papel texturizado, pinceladas soltas,`,
    `manchas e respingos de tinta, bordas que se dissolvem no papel, luz suave.`,
    `Pode ser uma cena com pessoas comuns em situações de estudo, acolhimento e convivência, ou uma composição simbólica e cósmica, conforme o tema pedir.`,
    `Paleta harmoniosa puxando para azul royal, azul petróleo e dourado suave.`,
    horizontal
      ? `Composição horizontal e larga, usada como imagem de fundo da página do curso: deixe o lado esquerdo mais escuro e com menos detalhe, porque ali entra o texto.`
      : `Composição vertical, usada como cartaz do curso numa vitrine: deixe o centro com tons médios e pouco detalhe, porque ali entra o nome do curso.`,
    `IMPORTANTE: nenhum texto, nenhuma letra, nenhum número, nenhuma marca d'água, nenhum logotipo na imagem.`,
    `Sem símbolos religiosos de outras tradições, sem conteúdo assustador.`,
  ].filter(Boolean).join(" ");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Entre na plataforma para gerar imagens." });
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "formacao" } });

    const { data: quem, error: quemErr } = await admin.auth.getUser(auth.replace("Bearer ", ""));
    if (quemErr || !quem?.user) return json({ error: "Sessão expirada. Entre de novo." });
    const { data: ehAdmin } = await admin.rpc("is_admin", { user_id: quem.user.id });
    if (!ehAdmin) return json({ error: "Só administradores da Formação podem gerar capas dos cursos." });

    const chave = Deno.env.get("OPENAI_API_KEY");
    if (!chave) return json({ error: "A chave da OpenAI ainda não foi configurada no Supabase (OPENAI_API_KEY)." });

    const corpo = await req.json();
    const titulo = String(corpo.titulo ?? "").trim().slice(0, 200);
    const descricao = String(corpo.descricao ?? "").trim().slice(0, 500);
    const ideia = String(corpo.ideia ?? "").trim().slice(0, 400);
    const formato = corpo.formato === "card" ? "card" : "capa";
    if (!titulo) return json({ error: "Dê um título ao curso antes de gerar a capa." });

    // Tenta o modelo configurado e, se a conta não tiver acesso a ele, os seguintes da lista
    const modelos = [Deno.env.get("OPENAI_IMAGE_MODEL"), "gpt-image-2", "chatgpt-image-latest", "gpt-image-1.5", "gpt-image-1"]
      .filter((m, i, l): m is string => !!m && l.indexOf(m) === i);
    let dados: any = null;
    let ultimoErro = "";
    for (const modelo of modelos) {
      const resp = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: modelo, prompt: montarPrompt(titulo, descricao, ideia, formato), size: formato === "capa" ? "1536x1024" : "1024x1536", quality: "medium", n: 1 }),
      });
      const r = await resp.json();
      if (resp.ok) { dados = r; break; }
      console.error("OpenAI", modelo, r);
      ultimoErro = r?.error?.message ?? String(resp.status);
      const semAcesso = /does not exist|not found|model_not_found|must be verified|do not have access/i.test(ultimoErro);
      if (!semAcesso) break;
    }
    if (!dados) return json({ error: `A IA não conseguiu gerar a imagem: ${ultimoErro}` });
    const b64 = dados?.data?.[0]?.b64_json;
    if (!b64) return json({ error: "A IA não devolveu imagem. Tente de novo." });
    return json({ imagem: `data:image/png;base64,${b64}` });
  } catch (e) {
    console.error(e);
    return json({ error: "Erro inesperado ao gerar a imagem. Tente de novo." });
  }
});
