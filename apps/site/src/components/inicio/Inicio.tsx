import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue, type Variants } from "framer-motion";
import useEmblaCarousel from "embla-carousel-react";
import { ArrowLeft, ArrowRight, MapPin, MessageCircle, Mail, Instagram, Youtube } from "lucide-react";
import { hojeISO, MESES, usePalestras, useProjetos, type Palestra, type Projeto } from "@/lib/site-dados";
import { SEMANA, diaDeHojeNoLar, useSituacaoDaCasa, type Trabalho } from "./agenda-casa";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { registrarLenis, rolarPara } from "@/lib/rolagem";
import jardim from "@/assets/hero-bg.jpg";

// Página inicial do site. A forma que conduz tudo é o sol dourado do logo do Lar:
// ele recorta as fotos, marca os dias da semana, indica se a casa está aberta e fecha a página.

const WHATS = "https://wa.me/5584991432639";
const MAPA = "https://www.google.com/maps/search/?api=1&query=Lar+de+Seu+Luiz+Rua+da+Mata+N%C3%ADsia+Floresta+RN";

const EASE = [0.22, 1, 0.36, 1] as const;
const VIEWPORT = { once: true, amount: 0.2 } as const;

// Entradas da home. Com "reduzir movimento", tudo aparece sem deslocamento e com duração 0.
function useEntradas() {
  const reduzir = useReducedMotion();
  const dur = (d: number) => (reduzir ? 0 : d);
  return {
    // Títulos: cada linha sobe de dentro de uma máscara (y 100% → 0), 0.08s depois da anterior.
    // Use com <Linhas texto="..." /> dentro do título.
    revelarTitulo: { initial: "oculto", whileInView: "visivel", viewport: VIEWPORT },
    // Fotos em círculo: abrem do centro, com clip-path, em 0.8s.
    abrirFoto: {
      initial: { clipPath: reduzir ? "circle(50% at 50% 50%)" : "circle(0% at 50% 50%)" },
      whileInView: { clipPath: "circle(50% at 50% 50%)" },
      viewport: VIEWPORT,
      transition: { duration: dur(0.8), ease: EASE },
    },
    // Cards grandes: aparecem e assentam de 0.96 para 1.
    chegarCard: {
      initial: { opacity: 0, scale: reduzir ? 1 : 0.96 },
      whileInView: { opacity: 1, scale: 1 },
      viewport: VIEWPORT,
      transition: { duration: dur(0.6), ease: EASE },
    },
    // Parágrafos e blocos de texto: só o fade, sem deslocamento.
    aparecer: (atraso = 0) => ({
      initial: { opacity: 0 },
      whileInView: { opacity: 1 },
      viewport: VIEWPORT,
      transition: { duration: dur(0.6), delay: reduzir ? 0 : atraso, ease: EASE },
    }),
  };
}

// Divide o título em palavras com máscara e descobre em que linha cada uma caiu,
// para que a linha inteira suba junto, 0.08s depois da linha anterior.
const LINHA_PASSO = 0.08;
function Linhas({ texto }: { texto: string }) {
  const reduzir = useReducedMotion();
  const caixa = useRef<HTMLSpanElement>(null);
  const palavras = texto.split(" ");
  const [linhaDe, setLinhaDe] = useState<number[]>(() => palavras.map(() => 0));
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      const tops = Array.from(el.querySelectorAll<HTMLElement>(".ini-linha")).map((w) => w.offsetTop);
      const unicos = [...new Set(tops)].sort((x, y) => x - y);
      setLinhaDe(tops.map((t) => unicos.indexOf(t)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [texto]);
  const variantes: Variants = {
    oculto: { y: reduzir ? "0%" : "100%" },
    visivel: (l: number) => ({ y: "0%", transition: { duration: reduzir ? 0 : 0.7, delay: reduzir ? 0 : l * LINHA_PASSO, ease: EASE } }),
  };
  return (
    <span ref={caixa}>
      {palavras.map((p, i) => (
        <span key={i}>
          {i > 0 && " "}
          <span className="ini-linha"><motion.span custom={linhaDe[i] ?? 0} variants={variantes}>{p}</motion.span></span>
        </span>
      ))}
    </span>
  );
}

// Listas: o container dispara a entrada e os itens entram em cascata de 0.04s.
// A cascata vale só para os 6 primeiros; do 7º em diante o item entra sem atraso.
const CASCATA_PASSO = 0.04;
const CASCATA_LIMITE = 6;
function useCascata() {
  const reduzir = useReducedMotion();
  const lista = {
    initial: "oculto",
    whileInView: "visivel",
    viewport: VIEWPORT,
    variants: { oculto: {}, visivel: { transition: { staggerChildren: reduzir ? 0 : CASCATA_PASSO } } } satisfies Variants,
  };
  const variantesItem: Variants = {
    oculto: { opacity: 0, y: reduzir ? 0 : 16 },
    visivel: (i: number) => ({
      opacity: 1, y: 0,
      transition: { duration: reduzir ? 0 : 0.6, ease: EASE, delay: reduzir || i >= CASCATA_LIMITE ? 0 : i * CASCATA_PASSO },
    }),
  };
  const item = (i: number) => ({ custom: i, variants: variantesItem });
  return { lista, item };
}

const irPara = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  const el = document.getElementById(id);
  if (el) rolarPara(el);
};

// Marca-texto: um fundo dourado a 35% cresce atrás da expressão quando ela entra na tela.
function Marca({ children }: { children: ReactNode }) {
  const reduzir = useReducedMotion();
  return (
    <span className="ini-marca">
      <motion.span className="ini-marca__fundo" aria-hidden="true"
        initial={{ scaleX: reduzir ? 1 : 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, amount: 1 }}
        transition={{ duration: reduzir ? 0 : 0.7, delay: reduzir ? 0 : 0.2, ease: EASE }} />
      {children}
    </span>
  );
}

/* ───────── 1. Abertura ───────── */
function Abertura({ palestras }: { palestras: Palestra[] }) {
  const situacao = useSituacaoDaCasa(palestras);
  const aberta = situacao.tipo === "aberta";
  const reduzir = useReducedMotion();
  // Parallax leve na foto: ela desce até 8% enquanto a abertura sai da tela.
  const secao = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: secao, offset: ["start start", "end start"] });
  const yFoto = useTransform(scrollYProgress, [0, 1], ["0%", "8%"]);
  return (
    <section ref={secao} className="ini-abertura" aria-labelledby="ini-titulo">
      <div className="ini-abertura__foto">
        <motion.img style={{ y: reduzir ? 0 : yFoto }} src={jardim} alt="O jardim do Lar de Seu Luiz, com palmeiras e a casa ao fundo, numa tarde de sol" width={1920} height={1080} />
      </div>
      <motion.div className="ini-abertura__cartao" initial={{ opacity: 0, y: reduzir ? 0 : 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduzir ? 0 : 0.6, ease: EASE }}>
        <div className="ini-abertura__titulo">
          <span className="ini-abertura__brilho" aria-hidden="true" />
          <motion.h1 id="ini-titulo" className="ini-display" initial="oculto" animate="visivel"><Linhas texto={"Venha como você\u00a0é."} /></motion.h1>
        </div>
        <p className="ini-abertura__frase">
          O Lar de Seu Luiz é uma casa espiritualista na Colônia do Pium, em Nísia Floresta/RN.
          Acolhimento, passe e estudo para todos, sempre <Marca>de graça</Marca>.
        </p>
        <a href="#semana" onClick={irPara("semana")} className={`ini-agora${aberta ? " ini-agora--aberta" : ""}`}>
          <span className="ini-agora__sol" aria-hidden="true" />
          <span>
            <strong>{situacao.texto}</strong>
            {situacao.trabalho && <em>{situacao.trabalho.nome}</em>}
          </span>
        </a>
        <div className="ini-abertura__acoes">
          <a href="#visite" onClick={irPara("visite")} className="ini-botao">Quero visitar a casa</a>
          <Link to="/atendimentos" className="ini-botao ini-botao--claro">Quero ser atendido</Link>
        </div>
        <nav className="ini-abertura__links" aria-label="Atalhos">
          <a href="#primeira-visita" onClick={irPara("primeira-visita")}>Primeira visita</a>
          <a href="#acoes" onClick={irPara("acoes")}>Ações sociais</a>
          <Link to="/voluntariado">Seja voluntário</Link>
        </nav>
      </motion.div>
    </section>
  );
}

/* ───────── 2. Convite ───────── */
// O texto acende palavra por palavra conforme a rolagem; cada foto redonda cresce quando a palavra antes dela acende.
type TrechoConvite = { palavra: string } | { foto: string; alt: string; depois: string };
const CONVITE: TrechoConvite[] = [
  ..."Aqui ninguém paga nada. Tem acolhimento".split(" ").map((palavra) => ({ palavra })),
  { foto: jardim, alt: "O jardim da casa", depois: "," },
  ..."cuidado com a saúde".split(" ").map((palavra) => ({ palavra })),
  { foto: "/imagens/saude-lar-event.jpg", alt: "Voluntárias atendendo na ação Saúde no Lar", depois: "," },
  ..."festa das crianças".split(" ").map((palavra) => ({ palavra })),
  { foto: "/imagens/dia-criancas-event.jpg", alt: "Crianças brincando no Dia das Crianças", depois: "" },
  ..."e sopa quente.".split(" ").map((palavra) => ({ palavra })),
];
const TOTAL_PALAVRAS = CONVITE.filter((t) => "palavra" in t).length;

function PalavraConvite({ progresso, i, children }: { progresso: MotionValue<number>; i: number; children: ReactNode }) {
  const opacity = useTransform(progresso, [i / TOTAL_PALAVRAS, (i + 1) / TOTAL_PALAVRAS], [0.25, 1]);
  return <motion.span style={{ opacity }}>{children}</motion.span>;
}

function FotoConvite({ progresso, i, src, alt }: { progresso: MotionValue<number>; i: number; src: string; alt: string }) {
  // i é o índice da palavra anterior: a foto cresce no mesmo trecho de rolagem em que ela acende.
  const scale = useTransform(progresso, [i / TOTAL_PALAVRAS, (i + 1) / TOTAL_PALAVRAS], [0, 1]);
  return (
    <motion.span className="ini-mini" style={{ scale }}>
      <img src={src} alt={alt} width={80} height={80} loading="lazy" />
    </motion.span>
  );
}

function Convite() {
  const reduzir = useReducedMotion();
  const texto = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: texto, offset: ["start 80%", "end 40%"] });
  // Com "reduzir movimento", o texto fica aceso e as fotos aparecem inteiras, sem acompanhar a rolagem.
  const progresso = useTransform(scrollYProgress, (v) => (reduzir ? 1 : v));
  let n = -1;
  return (
    <section className="ini-convite" aria-labelledby="ini-convite-t">
      <h2 id="ini-convite-t" className="ini-oculto">O que você encontra aqui</h2>
      <p ref={texto} className="ini-convite__texto">
        {CONVITE.map((t, k) => {
          if ("palavra" in t) {
            n += 1;
            return <span key={k}>{k > 0 && " "}<PalavraConvite progresso={progresso} i={n}>{t.palavra}</PalavraConvite></span>;
          }
          return (
            <span key={k}>{" "}<FotoConvite progresso={progresso} i={Math.max(n, 0)} src={t.foto} alt={t.alt} />{t.depois}</span>
          );
        })}
      </p>
    </section>
  );
}

/* ───────── 3. Primeira visita ───────── */
const PASSOS: { nome: string; texto: string; foto?: string; alt?: string }[] = [
  { nome: "Chegue", foto: jardim, alt: "O jardim do Lar de Seu Luiz, com a casa ao fundo", texto: "Não precisa marcar nem trazer nada. Venha num dia de trabalho: o atendimento segue a ordem de chegada e alguém da recepção te recebe na porta." },
  { nome: "Diálogo Fraterno", texto: "Uma conversa em sigilo com um dialogador. Você conta o que te trouxe e ele te orienta. Todo atendimento começa aqui." },
  { nome: "Palestra e passe", texto: "Uma palestra curta sobre o Evangelho e, depois, o passe: imposição de mãos feita por médiuns preparados, para equilíbrio e alívio." },
  { nome: "Macas", texto: "Quando o Diálogo Fraterno indica, você recebe tratamento espiritual individual, deitado na maca, com uma equipe preparada. A desobsessão passa antes por avaliação." },
  { nome: "Volte quando quiser", texto: "Ao final há a água fluidificada. A porta fica aberta toda semana, e você pode voltar quantas vezes precisar." },
];

// No computador, a seção fica presa na tela e a rolagem vai abrindo um passo de cada vez.
// Clicar num passo leva a rolagem até ele, então as duas formas andam juntas. No celular, só o toque.
function useMidia(consulta: string) {
  const [bate, setBate] = useState(() => typeof window !== "undefined" && window.matchMedia(consulta).matches);
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const ver = () => setBate(mq.matches);
    ver();
    mq.addEventListener("change", ver);
    return () => mq.removeEventListener("change", ver);
  }, [consulta]);
  return bate;
}

function useRolagemGuiada() {
  const [ativa, setAtiva] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 901px) and (min-height: 700px) and (prefers-reduced-motion: no-preference)");
    const ver = () => setAtiva(mq.matches);
    ver();
    mq.addEventListener("change", ver);
    return () => mq.removeEventListener("change", ver);
  }, []);
  return ativa;
}

// Quanto se rola (em fração da altura da janela) para avançar um passo na rolagem guiada.
const PASSO_ROLAGEM = 0.6;
// Depois que o 5º passo abre, a seção segura mais esta fração de um passo e então solta a rolagem.
const FOLGA_FINAL = 0.35;
const TOPO_PALCO = 84;

function PrimeiraVisita() {
  const [aberto, setAberto] = useState(0);
  const { revelarTitulo } = useEntradas();
  const guiada = useRolagemGuiada();
  const trilho = useRef<HTMLDivElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  // Altura do palco e da janela, medidas. O trilho tem a altura do palco mais o percurso dos passos,
  // então ele acaba logo depois de o último passo abrir e não sobra área vazia embaixo.
  const [medidas, setMedidas] = useState({ palco: 0, janela: 0 });
  const celular = useMidia("(max-width: 767px)");
  // Nos últimos 10% do percurso, o palco recua para 0.97 antes de soltar o sticky.
  const progresso = useMotionValue(0);
  const escalaPalco = useTransform(progresso, [0.9, 1], [1, 0.97]);

  useEffect(() => {
    if (!guiada) return;
    const p = palco.current;
    if (!p) return;
    const atualizar = () => setMedidas({ palco: p.offsetHeight, janela: window.innerHeight });
    atualizar();
    const ro = new ResizeObserver(atualizar);
    ro.observe(p);
    window.addEventListener("resize", atualizar);
    return () => { ro.disconnect(); window.removeEventListener("resize", atualizar); };
  }, [guiada]);

  const passoPx = medidas.janela * PASSO_ROLAGEM;
  const curso = passoPx * (PASSOS.length - 1 + FOLGA_FINAL);

  useEffect(() => {
    if (!guiada || passoPx <= 0) return;
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      const t = trilho.current;
      if (!t) return;
      const andou = Math.min(Math.max(-t.getBoundingClientRect().top + TOPO_PALCO, 0), curso);
      setAberto(Math.min(PASSOS.length - 1, Math.floor(andou / passoPx)));
      progresso.set(curso > 0 ? andou / curso : 0);
    };
    const aoRolar = () => { if (!quadro) quadro = requestAnimationFrame(medir); };
    medir();
    window.addEventListener("scroll", aoRolar, { passive: true });
    window.addEventListener("resize", aoRolar);
    return () => { window.removeEventListener("scroll", aoRolar); window.removeEventListener("resize", aoRolar); cancelAnimationFrame(quadro); };
  }, [guiada, passoPx, curso, progresso]);

  // Fora da rolagem guiada, a sanfona avança sozinha a cada 5s. Pausa com o mouse em cima,
  // com o foco dentro dela ou com a aba oculta, e fica desligada com "reduzir movimento".
  const reduzir = useReducedMotion();
  const [pausada, setPausada] = useState({ mouse: false, foco: false });
  const [abaVisivel, setAbaVisivel] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  useEffect(() => {
    const ver = () => setAbaVisivel(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", ver);
    return () => document.removeEventListener("visibilitychange", ver);
  }, []);
  const automatico = !guiada && !reduzir && !pausada.mouse && !pausada.foco && abaVisivel;
  useEffect(() => {
    if (!automatico) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setAberto((a) => (a + 1) % PASSOS.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, [automatico, aberto]);

  const escolher = (i: number) => {
    const t = trilho.current;
    if (!guiada || !t || passoPx <= 0) { setAberto(i); return; }
    const topo = t.getBoundingClientRect().top + window.scrollY - TOPO_PALCO;
    rolarPara(topo + Math.min((i + 0.5) * passoPx, curso));
  };

  return (
    <section className="ini-visita" id="primeira-visita" aria-labelledby="ini-visita-t">
      <div ref={trilho} className={guiada ? "ini-visita__trilho ini-visita__trilho--guiado" : "ini-visita__trilho"}
        style={guiada && medidas.palco ? { height: medidas.palco + curso } : undefined}>
        <motion.div ref={palco} className="ini-visita__palco" style={{ scale: guiada ? escalaPalco : 1 }}>
          <div className="ini-visita__intro">
            <motion.h2 id="ini-visita-t" className="ini-titulo" {...revelarTitulo}><Linhas texto="Sua primeira visita" /></motion.h2>
            <div>
              <p className="ini-corpo">
                Todos os atendimentos são gratuitos e abertos a qualquer pessoa, <Marca>sem distinção</Marca> de religião, raça ou condição
                social. É assim que funciona, do portão até a volta para casa.
              </p>
              <Link to="/atendimentos" className="ini-link">Saiba como funciona cada atendimento <ArrowRight size={18} /></Link>
            </div>
          </div>
          {celular ? (
            <CarrosselPassos aberto={aberto} escolher={setAberto} pausar={() => setPausada((p) => ({ ...p, mouse: true }))} />
          ) : (
          <ol
            className="ini-sanfona"
            onMouseEnter={() => setPausada((p) => ({ ...p, mouse: true }))}
            onMouseLeave={() => setPausada((p) => ({ ...p, mouse: false }))}
            onFocus={() => setPausada((p) => ({ ...p, foco: true }))}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPausada((p) => ({ ...p, foco: false })); }}
          >
            {PASSOS.map((p, i) => (
              <li key={p.nome} className={`ini-sanfona__item ini-tom-${i}${aberto === i ? " ini-sanfona__item--aberto" : ""}`}>
                <button type="button" className="ini-sanfona__botao" aria-expanded={aberto === i} onClick={() => escolher(i)}>
                  <span className="ini-sanfona__nome">{p.nome}</span>
                </button>
                <AnimatePresence mode="wait">
                  {aberto === i && (
                    <motion.div key="conteudo" className="ini-sanfona__conteudo" exit={{ opacity: 0, transition: { duration: reduzir ? 0 : 0.12 } }}>
                      <motion.div className="ini-sanfona__texto"
                        initial={{ opacity: 0, y: reduzir ? 0 : 12 }} animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: reduzir ? 0 : 0.5, delay: reduzir ? 0 : 0.15, ease: EASE }}>
                        <span className="ini-sanfona__passo">Passo {i + 1} de {PASSOS.length}</span>
                        <h3 className="ini-titulo">{p.nome}</h3>
                        <p className="ini-corpo">{p.texto}</p>
                      </motion.div>
                      {p.foto && (
                        <motion.img src={p.foto} alt={p.alt ?? ""} className="ini-sanfona__foto" width={700} height={500} loading="lazy"
                          initial={{ opacity: 0, scale: reduzir ? 1 : 1.05 }} animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: reduzir ? 0 : 0.6, delay: reduzir ? 0 : 0.15, ease: EASE }} />
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            ))}
          </ol>
          )}
          {guiada && (
            <div className="ini-visita__pontos" aria-hidden="true">
              {PASSOS.map((p, i) => <span key={p.nome} className={i === aberto ? "ativo" : i < aberto ? "feito" : ""} />)}
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}

// Abaixo de 768px, os passos viram um carrossel com swipe, um passo por slide e indicadores clicáveis.
function CarrosselPassos({ aberto, escolher, pausar }: { aberto: number; escolher: (i: number) => void; pausar: () => void }) {
  const reduzir = useReducedMotion();
  const [viewport, api] = useEmblaCarousel({ align: "start", duration: reduzir ? 1 : 25 });
  useEffect(() => {
    if (!api) return;
    const aoSelecionar = () => escolher(api.selectedScrollSnap());
    api.on("select", aoSelecionar);
    api.on("pointerDown", pausar);
    return () => { api.off("select", aoSelecionar); api.off("pointerDown", pausar); };
  }, [api, escolher, pausar]);
  useEffect(() => {
    if (api && api.selectedScrollSnap() !== aberto) api.scrollTo(aberto, !!reduzir);
  }, [api, aberto, reduzir]);
  return (
    <div className="ini-passos" onFocus={pausar}>
      <div className="ini-passos__viewport" ref={viewport}>
        <ol className="ini-passos__faixa">
          {PASSOS.map((p, i) => (
            <li key={p.nome} className={`ini-passos__slide ini-tom-${i}`} aria-roledescription="slide" aria-label={`Passo ${i + 1} de ${PASSOS.length}`}>
              <span className="ini-sanfona__passo">Passo {i + 1} de {PASSOS.length}</span>
              <h3 className="ini-titulo">{p.nome}</h3>
              <p className="ini-corpo">{p.texto}</p>
              {p.foto && <img src={p.foto} alt={p.alt ?? ""} className="ini-passos__foto" width={700} height={500} loading="lazy" />}
            </li>
          ))}
        </ol>
      </div>
      <div className="ini-passos__pontos">
        {PASSOS.map((p, i) => (
          <button key={p.nome} type="button" className={i === aberto ? "ativo" : ""} aria-label={`Ir para o passo ${i + 1}: ${p.nome}`}
            aria-current={i === aberto ? "step" : undefined} onClick={() => { pausar(); escolher(i); }} />
        ))}
      </div>
    </div>
  );
}

/* ───────── 4. A semana da casa ───────── */
// "15:30h" vira "15h30"; "18H" vira "18h".
const horaBonita = (h: string) => {
  const m = h.match(/(\d{1,2})\D?(\d{2})?/);
  if (!m) return h;
  return `${Number(m[1])}h${m[2] && m[2] !== "00" ? m[2] : ""}`;
};

const DIA_CURTO: Record<string, string> = { DOM: "Dom", SEG: "Seg", TER: "Ter", QUA: "Qua", QUI: "Qui", SEX: "Sex", SAB: "Sáb", "SÁB": "Sáb" };

// Próximo encontro a partir do dia de hoje, só pela grade da semana (usado quando a situação da casa não indica um).
function proximoPelaSemana(hoje: number): Trabalho | null {
  for (let n = 0; n < 7; n++) {
    const dia = (hoje + n) % 7;
    const t = SEMANA.filter((x) => x.dia === dia && !x.sabado).sort((a, b) => a.inicio - b.inicio)[0];
    if (t) return t;
  }
  return SEMANA[0] ?? null;
}

const primeiraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function ProximoEncontro({ palestras }: { palestras: Palestra[] }) {
  const situacao = useSituacaoDaCasa(palestras);
  const { revelarTitulo, abrirFoto, chegarCard, aparecer } = useEntradas();
  const agora = situacao.tipo === "aberta" || situacao.tipo === "online";
  const t = situacao.trabalho ?? proximoPelaSemana(diaDeHojeNoLar());
  if (!t) return null;
  const quando = agora ? "hoje" : situacao.tipo === "fechada" ? situacao.quando : "";
  const dia = quando === "hoje" || quando === "amanhã" ? primeiraMaiuscula(quando) : t.rotuloDia.split(",")[0];
  return (
    <motion.div className={`ini-destaque${agora ? " ini-destaque--agora" : ""}`} {...chegarCard}>
      <span className="ini-destaque__selo">{agora ? "Acontecendo agora" : "Próximo encontro"}</span>
      <div className="ini-destaque__quando">
        <span className="ini-destaque__dia">{dia}</span>
        <span className="ini-destaque__hora">{t.horario}</span>
      </div>
      <strong className="ini-destaque__nome">{t.nome}</strong>
    </motion.div>
  );
}

function Semana({ palestras }: { palestras: Palestra[] }) {
  const hoje = diaDeHojeNoLar();
  const { revelarTitulo, abrirFoto, chegarCard, aparecer } = useEntradas();
  const { lista, item } = useCascata();
  return (
    <section className="ini-semana" id="semana" aria-labelledby="ini-semana-t">
      <div className="ini-semana__cabeca">
        <motion.h2 id="ini-semana-t" className="ini-titulo" {...revelarTitulo}><Linhas texto="A semana da casa" /></motion.h2>
        <span className="ini-semana__conta">{SEMANA.length} encontros, todos gratuitos</span>
      </div>
      <ProximoEncontro palestras={palestras} />
      <motion.ul className="ini-lista" {...lista}>
        {SEMANA.map((t, i) => (
          <motion.li key={t.id} className="ini-lista__item" {...item(i)}>
            <span className={`ini-lista__sol${t.dia === hoje ? " ini-lista__sol--hoje" : ""}`} aria-hidden="true">
              {t.rotuloDia.slice(0, 3)}
            </span>
            <div>
              <div className="ini-lista__linha">
                <strong>{t.nome}</strong>
                <span>{t.horario}</span>
              </div>
              <p>{t.rotuloDia}{t.dia === hoje ? ", hoje" : ""}. {t.descricao}</p>
            </div>
          </motion.li>
        ))}
      </motion.ul>

      <div className="ini-semana__cabeca ini-semana__cabeca--segunda">
        <motion.h3 className="ini-titulo" {...revelarTitulo}><Linhas texto="Próximas palestras" /></motion.h3>
        <Link to="/agenda" className="ini-link">Ver a agenda completa <ArrowRight size={18} /></Link>
      </div>
      {palestras.length === 0 ? (
        <p className="ini-corpo">As próximas palestras serão publicadas em breve.</p>
      ) : (
        <motion.ul className="ini-lista" {...lista}>
          {palestras.slice(0, 6).map((p, i) => {
            const [, mes, dia] = p.data.split("-");
            const meta = [DIA_CURTO[p.dia_semana.toUpperCase()] ?? p.dia_semana, p.palestrante !== "-" ? p.palestrante : null].filter(Boolean).join(", com ");
            return (
              <motion.li key={p.id} className="ini-lista__item" {...item(i)}>
                <span className="ini-lista__sol ini-lista__sol--data" aria-hidden="true">
                  <b>{dia}</b>{MESES[Number(mes) - 1]}
                </span>
                <div>
                  <div className="ini-lista__linha">
                    <strong>{p.tema}</strong>
                    {p.hora !== "-" && <span>{horaBonita(p.hora)}</span>}
                  </div>
                  <p>{Number(dia)} de {MESES[Number(mes) - 1].toLowerCase()}, {meta}.</p>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </section>
  );
}

/* ───────── 5. Ações sociais ───────── */
// Computador (≥1024px): a seção fica presa e a rolagem vertical move a fileira de cartões para o lado.
// Celular e tablet, ou com "reduzir movimento": carrossel Embla com swipe e snap.
// Nos dois modos, o cartão mais perto do ponto de foco fica inteiro e os vizinhos encolhem (0.94) e esmaecem (0.6).

// O primeiro "número + palavra" do resumo vira o contador do cartão (ex.: "100 sopas por semana").
function contadorDaAcao(texto: string | null): { valor: number; antes: string; depois: string } | null {
  const m = texto?.match(/(\d{1,3}(?:\.\d{3})*|\d+)(\s+(?!h\b|min\b|horas?\b)[A-Za-zÀ-ÿ][^.,;:!?]*)/);
  if (!m || m.index === undefined) return null;
  const valor = Number(m[1].replace(/\./g, ""));
  if (!Number.isFinite(valor) || valor === 0) return null;
  return { valor, antes: "", depois: m[2] };
}

function Contador({ valor, ativo, de = 0 }: { valor: number; ativo: boolean; de?: number }) {
  const reduzir = useReducedMotion();
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const alvo = el.current;
    if (!alvo) return;
    if (reduzir || !ativo) { alvo.textContent = valor.toLocaleString("pt-BR"); return; }
    const anim = animate(de, valor, { duration: 1.2, ease: EASE, onUpdate: (v) => { alvo.textContent = Math.round(v).toLocaleString("pt-BR"); } });
    return () => anim.stop();
  }, [ativo, valor, de, reduzir]);
  return <span ref={el}>{valor.toLocaleString("pt-BR")}</span>;
}

const podeHover = () => typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

function CartaoAcao({ a, ativo, voltas }: { a: Projeto; ativo: boolean; voltas: number }) {
  const reduzir = useReducedMotion();
  const cartao = useRef<HTMLElement>(null);
  const foto = useRef<HTMLDivElement>(null);
  // Tilt 3D: o alvo segue o cursor e uma mola suaviza (stiffness 150, damping 20).
  const alvoX = useMotionValue(0), alvoY = useMotionValue(0);
  const rotateX = useSpring(alvoX, { stiffness: 150, damping: 20 });
  const rotateY = useSpring(alvoY, { stiffness: 150, damping: 20 });
  const mover = (e: React.PointerEvent<HTMLElement>) => {
    const el = cartao.current;
    if (!el || reduzir || e.pointerType !== "mouse" || !podeHover()) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    alvoY.set((px - 0.5) * 12);
    alvoX.set((0.5 - py) * 12);
    el.style.setProperty("--x", `${px * 100}%`);
    el.style.setProperty("--y", `${py * 100}%`);
  };
  const soltar = () => { alvoX.set(0); alvoY.set(0); };

  // Ao virar o cartão em foco, a foto abre do centro e o anel dourado gira 90°.
  useEffect(() => {
    if (!ativo || reduzir || !foto.current) return;
    const anim = animate(foto.current, { clipPath: ["circle(0% at 50% 50%)", "circle(50% at 50% 50%)"] }, { duration: 0.8, ease: EASE });
    return () => anim.stop();
  }, [ativo, reduzir]);

  const contador = contadorDaAcao(a.summary ?? a.description);
  return (
    <motion.article ref={cartao} className={`ini-acao__cartao${ativo ? " ini-acao__cartao--ativo" : ""}`}
      style={{ rotateX: reduzir ? 0 : rotateX, rotateY: reduzir ? 0 : rotateY }}
      onPointerMove={mover} onPointerLeave={soltar}>
      <div className="ini-acao__sol">
        <motion.span className="ini-acao__anel" aria-hidden="true" animate={{ rotate: reduzir ? 0 : voltas * 90 }} transition={{ duration: reduzir ? 0 : 1, ease: EASE }} />
        <div ref={foto} className="ini-acao__foto">
          <img src={a.cover_url ?? jardim} alt={a.name} width={600} height={600} loading="lazy" draggable={false} />
        </div>
      </div>
      <div className="ini-acao__texto">
        <h3 className="ini-lead">{a.name}</h3>
        {contador && (
          <p className="ini-acao__numero"><strong><Contador valor={contador.valor} ativo={ativo} /></strong>{contador.depois}</p>
        )}
        <p>{a.summary ?? a.description}</p>
        {a.schedule && <p className="ini-acao__quando">{a.schedule}</p>}
        <div className="ini-acao__botoes">
          <Link to={`/projetos/${a.slug}`} className="ini-botao">Quero participar <ArrowRight size={18} aria-hidden="true" /></Link>
          {a.whatsapp_group_url && (
            <a href={a.whatsapp_group_url} target="_blank" rel="noopener noreferrer" className="ini-botao ini-botao--claro">Grupo no WhatsApp</a>
          )}
        </div>
      </div>
    </motion.article>
  );
}

// Calcula, para cada cartão, a distância até o ponto de foco e aplica scale e opacity direto no DOM (sem re-render).
// O ponto de foco anda do centro do primeiro cartão (início) até o centro do último (fim).
function aplicarFoco(viewport: HTMLElement, fileira: HTMLElement, progresso: number, reduzir: boolean) {
  const cartoes = Array.from(fileira.children) as HTMLElement[];
  if (!cartoes.length) return 0;
  const pad = parseFloat(getComputedStyle(viewport).paddingLeft) || 0;
  const vRect = viewport.getBoundingClientRect();
  const deslocamento = fileira.getBoundingClientRect().left - vRect.left;
  const primeiro = cartoes[0], ultimo = cartoes[cartoes.length - 1];
  const passo = cartoes.length > 1 ? cartoes[1].offsetLeft - primeiro.offsetLeft : primeiro.offsetWidth;
  const inicio = pad + primeiro.offsetWidth / 2;
  const fim = Math.max(inicio, vRect.width - pad - ultimo.offsetWidth / 2);
  const foco = inicio + (fim - inicio) * Math.min(Math.max(progresso, 0), 1);
  let melhor = 0, menor = Infinity;
  cartoes.forEach((c, i) => {
    const centro = deslocamento + c.offsetLeft + c.offsetWidth / 2;
    const d = Math.min(1, Math.abs(centro - foco) / (passo || 1));
    if (d < menor) { menor = d; melhor = i; }
    c.style.transform = reduzir ? "" : `scale(${1 - 0.06 * d})`;
    c.style.opacity = String(1 - 0.4 * d);
  });
  return melhor;
}

function Acoes() {
  const { data: lista = [] } = useProjetos();
  // A Sopa Solidária abre sempre a faixa; as outras seguem a ordem definida na Governança.
  const acoes = useMemo(() => {
    const sopa = lista.filter((a) => a.slug === "sopa-solidaria" || /sopa solid/i.test(a.name));
    return [...sopa, ...lista.filter((a) => !sopa.includes(a))];
  }, [lista]);
  // Os hooks de rolagem precisam do trilho já no DOM, por isso a seção só monta quando há ações.
  if (acoes.length === 0) return null;
  return <AcoesConteudo acoes={acoes} />;
}

function AcoesConteudo({ acoes }: { acoes: Projeto[] }) {
  const reduzir = useReducedMotion();
  const largo = useMidia("(min-width: 1024px)");
  const pinada = largo && !reduzir;
  const { revelarTitulo, aparecer } = useEntradas();
  const [atual, setAtual] = useState(0);
  // Quantas vezes cada cartão virou o ativo: cada vez, o anel gira mais 90°.
  const [voltas, setVoltas] = useState<number[]>([]);
  useEffect(() => {
    setVoltas((v) => { const n = [...v]; n[atual] = (n[atual] ?? 0) + 1; return n; });
  }, [atual]);

  const viewportRef = useRef<HTMLDivElement>(null);
  const fileira = useRef<HTMLUListElement>(null);

  // ── Modo preso (computador) ──
  const trilho = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: trilho, offset: ["start start", "end end"] });
  const [distancia, setDistancia] = useState(0);
  useEffect(() => {
    if (!pinada) return;
    const v = viewportRef.current, f = fileira.current;
    if (!v || !f) return;
    const medir = () => {
      const pad = parseFloat(getComputedStyle(v).paddingLeft) || 0;
      setDistancia(Math.max(0, f.scrollWidth - (v.clientWidth - pad * 2)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(v); ro.observe(f);
    return () => ro.disconnect();
  }, [pinada, acoes.length]);
  const x = useTransform(scrollYProgress, [0, 1], [0, -distancia]);
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!pinada || !viewportRef.current || !fileira.current) return;
    requestAnimationFrame(() => {
      if (!viewportRef.current || !fileira.current) return;
      setAtual(aplicarFoco(viewportRef.current, fileira.current, p, false));
    });
  });

  // ── Modo carrossel (celular, tablet ou reduzir movimento) ──
  const [emblaRef, api] = useEmblaCarousel({ align: "start", containScroll: "trimSnaps", duration: reduzir ? 1 : 25, active: !pinada });
  useEffect(() => {
    if (!api || pinada) return;
    const aplicar = () => {
      if (!viewportRef.current || !fileira.current) return;
      setAtual(aplicarFoco(viewportRef.current, fileira.current, api.scrollProgress(), !!reduzir));
    };
    aplicar();
    api.on("scroll", aplicar).on("reInit", aplicar).on("select", aplicar);
    return () => { api.off("scroll", aplicar).off("reInit", aplicar).off("select", aplicar); };
  }, [api, pinada, reduzir, acoes.length]);
  const ligarViewport = (el: HTMLDivElement | null) => { viewportRef.current = el; emblaRef(el); };

  // Ao trocar de modo, limpa o que o outro modo deixou nos cartões.
  useEffect(() => {
    const f = fileira.current, v = viewportRef.current;
    if (f && v) setAtual(aplicarFoco(v, f, pinada ? scrollYProgress.get() : api?.scrollProgress() ?? 0, !!reduzir));
  }, [pinada, api, reduzir, scrollYProgress, acoes.length]);

  const total = acoes.length;
  const irPara = (i: number) => {
    const alvo = Math.max(0, Math.min(i, total - 1));
    if (pinada && trilho.current) {
      const t = trilho.current;
      const topo = t.getBoundingClientRect().top + window.scrollY;
      const curso = t.offsetHeight - window.innerHeight;
      rolarPara(topo + (total > 1 ? alvo / (total - 1) : 0) * curso);
    } else api?.scrollTo(alvo, !!reduzir);
  };

  // No celular, a lista de nomes acompanha a ação que está na tela.
  const pontos = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = pontos.current;
    const chip = row?.children[atual] as HTMLElement | undefined;
    if (row && chip && row.scrollWidth > row.clientWidth) {
      row.scrollTo({ left: chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: reduzir ? "auto" : "smooth" });
    }
  }, [atual, reduzir]);

  const setas = (classe = "") => (
    <div className={`ini-acoes__setas ${classe}`}>
      <button type="button" onClick={() => irPara(atual - 1)} disabled={atual === 0} aria-label="Ação anterior"><ArrowLeft size={22} /></button>
      {classe && <span>{atual + 1} de {total}</span>}
      <button type="button" onClick={() => irPara(atual + 1)} disabled={atual >= total - 1} aria-label="Próxima ação"><ArrowRight size={22} /></button>
    </div>
  );

  const conteudo = (
    <>
      <div className="ini-acoes__cabeca">
        <div>
          <motion.h2 id="ini-acoes-t" className="ini-titulo" {...revelarTitulo}><Linhas texto="Ações sociais" /></motion.h2>
          <motion.p className="ini-corpo" {...aparecer(0.1)}>
            Toda a arrecadação volta para a comunidade. Escolha uma ação, entre no grupo e venha ajudar.
          </motion.p>
        </div>
        {setas()}
      </div>

      <div ref={ligarViewport} className={`ini-acoes__viewport${pinada ? " ini-acoes__viewport--pinada" : ""}`}>
        <motion.ul ref={fileira} className="ini-acoes__faixa" aria-label="Ações sociais do Lar" style={pinada ? { x } : undefined}>
          {acoes.map((a, i) => (
            <li key={a.id} className="ini-acao">
              <CartaoAcao a={a} ativo={i === atual} voltas={voltas[i] ?? 0} />
            </li>
          ))}
        </motion.ul>
      </div>

      {pinada && (
        <div className="ini-acoes__progresso" aria-hidden="true">
          <motion.span style={{ scaleX: scrollYProgress }} />
        </div>
      )}

      {setas("ini-acoes__setas--baixo")}

      <div ref={pontos} className="ini-acoes__pontos" role="tablist" aria-label="Escolher ação">
        {acoes.map((a, i) => {
          const ativa = i === atual;
          return (
            <button key={a.id} type="button" role="tab" aria-selected={ativa} aria-label={a.name}
              className={ativa ? "ativo" : ""} onClick={() => irPara(i)}>
              {ativa && (
                <motion.span layoutId="ini-acoes-aba" className="ini-acoes__aba"
                  transition={{ duration: reduzir ? 0 : 0.4, ease: EASE }} aria-hidden="true" />
              )}
              <span>{a.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );

  return (
    <section className={`ini-acoes${pinada ? " ini-acoes--pinada" : ""}`} id="acoes" aria-labelledby="ini-acoes-t">
      {pinada ? (
        <div ref={trilho} className="ini-acoes__trilho" style={{ height: `${Math.max(total * 70, 100)}vh` }}>
          <div className="ini-acoes__palco">{conteudo}</div>
        </div>
      ) : conteudo}
    </section>
  );
}

/* ───────── 6. Estudos: ESDE ───────── */
// Na home, só o ESDE, com convite direto para a página de inscrição do ESDE 1 e 2.
const INSCRICAO_ESDE = "/formacao/inscricao/p/esde2026";
const ESDE_PONTOS = [
  { id: "aovivo", title: "ESDE 2 ao vivo", desc: "Aulas às quintas, das 19h30 às 21h, pelo Google Meet, com espaço para perguntas e conversa." },
  { id: "gravado", title: "ESDE 1 gravado", desc: "Quem está começando assiste às aulas do primeiro módulo no seu tempo, pelo celular ou computador." },
  { id: "gratis", title: "Online e gratuito", desc: "Não tem custo nem pré-requisito. Basta se inscrever e entrar no grupo do WhatsApp da turma." },
];

function Estudos() {
  const { revelarTitulo, abrirFoto, chegarCard, aparecer } = useEntradas();
  const { lista, item } = useCascata();
  return (
    <section className="ini-estudos" id="formacao" aria-labelledby="ini-estudos-t">
      <div className="ini-estudos__lado">
        <motion.h2 id="ini-estudos-t" className="ini-titulo" {...revelarTitulo}><Linhas texto="Estude a Doutrina Espírita com o ESDE" /></motion.h2>
        <motion.p className="ini-corpo" {...aparecer(0.1)}>
          O ESDE, Estudo Sistematizado da Doutrina Espírita, é o curso de base da casa. Em turma e com
          acompanhamento, você estuda as obras de Allan Kardec passo a passo: Deus, a vida depois da morte,
          a reencarnação, a mediunidade e o Evangelho no dia a dia.
        </motion.p>
        <motion.p className="ini-corpo" {...aparecer(0.15)}>
          É online e gratuito. Você pode começar agora, de onde estiver.
        </motion.p>
        <a href={INSCRICAO_ESDE} className="ini-botao">Quero me inscrever no ESDE</a>
      </div>
      <motion.ul className="ini-estudos__lista" {...lista}>
        {ESDE_PONTOS.map((c, i) => (
          <motion.li key={c.id} {...item(i)}>
            <a href={INSCRICAO_ESDE}>
              <span className="ini-estudos__ponto" aria-hidden="true" />
              <span>
                <strong>{c.title}</strong>
                <em>{c.desc}</em>
              </span>
              <ArrowRight size={22} aria-hidden="true" />
            </a>
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

/* ───────── 7. Voluntariado ───────── */
// As folhas nascem no caule: cada uma cresce a partir do ponto em que encosta nele, de baixo para cima.
const FOLHAS = [
  { d: "M200 250 C160 240 130 215 120 180 C160 185 190 210 200 250Z", base: "200px 250px" },
  { d: "M200 210 C240 200 268 175 278 140 C238 146 210 170 200 210Z", base: "200px 210px" },
  { d: "M200 175 C168 166 146 146 138 118 C170 122 192 142 200 175Z", base: "200px 175px" },
  { d: "M200 140 C226 132 244 114 250 90 C224 94 206 112 200 140Z", base: "200px 140px" },
];

function SolComMuda() {
  const reduzir = useReducedMotion();
  const folha: Variants = {
    oculto: { scale: reduzir ? 1 : 0 },
    visivel: (i: number) => ({ scale: 1, transition: { duration: reduzir ? 0 : 0.6, delay: reduzir ? 0 : 0.2 + i * 0.15, ease: EASE } }),
  };
  return (
    <motion.svg viewBox="0 0 400 400" className="ini-muda" aria-hidden="true" initial="oculto" whileInView="visivel" viewport={VIEWPORT}>
      <circle cx="200" cy="200" r="200" fill="#ffc116" />
      <g fill="#c0392b">
        <rect x="192" y="120" width="16" height="300" />
        {FOLHAS.map((f, i) => (
          <motion.path key={i} d={f.d} custom={i} variants={folha} style={{ transformBox: "view-box", transformOrigin: f.base }} />
        ))}
      </g>
    </motion.svg>
  );
}

function Voluntariar() {
  const { revelarTitulo, aparecer } = useEntradas();
  const reduzir = useReducedMotion();
  // O sol (com o ramo) desce 10% enquanto a seção atravessa a tela.
  const secao = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: secao, offset: ["start end", "end start"] });
  const ySol = useTransform(scrollYProgress, [0, 1], ["0%", "10%"]);
  return (
    <section ref={secao} className="ini-voluntario" aria-labelledby="ini-vol-t">
      <motion.div className="ini-voluntario__forma" style={{ y: reduzir ? 0 : ySol }}><SolComMuda /></motion.div>
      <motion.div className="ini-voluntario__texto" {...aparecer()}>
        <motion.h2 id="ini-vol-t" className="ini-titulo" {...revelarTitulo}><Linhas texto="Ajude a manter a luz acesa" /></motion.h2>
        <p className="ini-corpo">
          Toda a casa funciona com voluntários: na recepção, na cozinha da sopa, no estudo com as crianças e nos
          atendimentos. Há um lugar para o seu jeito de ajudar.
        </p>
        <p className="ini-voluntario__fato">O caminho começa por uma conversa e um curso de formação.</p>
        <Link to="/voluntariado" className="ini-botao">Quero ser voluntário</Link>
      </motion.div>
    </section>
  );
}

/* ───────── 8. A casa ───────── */
// Texto que acende palavra por palavra conforme a rolagem (opacity 0.25 → 1). Com "reduzir movimento", fica aceso.
function PalavraScrub({ progresso, i, n, children }: { progresso: MotionValue<number>; i: number; n: number; children: ReactNode }) {
  const opacity = useTransform(progresso, [i / n, (i + 1) / n], [0.25, 1]);
  return <motion.span style={{ opacity }}>{children}</motion.span>;
}

function TextoScrub({ texto }: { texto: string }) {
  const reduzir = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 50%"] });
  const progresso = useTransform(scrollYProgress, (v) => (reduzir ? 1 : v));
  const palavras = texto.split(" ");
  return (
    <span ref={ref}>
      {palavras.map((p, i) => (
        <span key={i}>{i > 0 && " "}<PalavraScrub progresso={progresso} i={i} n={palavras.length}>{p}</PalavraScrub></span>
      ))}
    </span>
  );
}

const FATOS = [
  { id: "fundada", rotulo: "Fundada em", valor: "13/05/2021", texto: "Organização religiosa sem fins lucrativos, com CNPJ e Estatuto Social aprovado em Assembleia Geral." },
  { id: "salarios", rotulo: "Dirigentes com salário", valor: 0, texto: "Nenhum dirigente recebe salário. Todo recurso vai para a casa e para a comunidade." },
  { id: "contas", rotulo: "Contas abertas", valor: "em assembleia", texto: "Atendemos a todos, sem distinção, e prestamos contas em assembleias abertas." },
];
// Os cartões começam empilhados no centro, em leque (-8°, 0°, 8°), e se abrem até a posição final.
const LEQUE = { x: ["calc(100% + 20px)", "0%", "calc(-100% - 20px)"], rotate: [-8, 0, 8], final: [-2, 0, 2] };

const FOTOS_CASA = [
  { src: jardim, alt: "O jardim do Lar de Seu Luiz", classe: "ini-sempreco__foto--1", faixa: [-40, 40] },
  { src: "/imagens/saude-lar-event.jpg", alt: "Voluntárias na ação Saúde no Lar", classe: "ini-sempreco__foto--2", faixa: [30, -30] },
  { src: "/imagens/sopa-solidaria.jpg", alt: "A Sopa Solidária do Lar", classe: "ini-sempreco__foto--3", faixa: [-20, 20] },
  { src: "/imagens/dia-criancas-event.jpg", alt: "Crianças no Dia das Crianças", classe: "ini-sempreco__foto--4", faixa: [40, -40] },
];

function FotoCasa({ progresso, f }: { progresso: MotionValue<number>; f: (typeof FOTOS_CASA)[number] }) {
  const reduzir = useReducedMotion();
  const y = useTransform(progresso, [0, 1], f.faixa);
  return (
    <motion.div className={`ini-sempreco__foto ${f.classe}`} style={{ y: reduzir ? 0 : y }}>
      <img src={f.src} alt={f.alt} width={240} height={240} loading="lazy" />
    </motion.div>
  );
}

function CartaoFato({ f, i, leque }: { f: (typeof FATOS)[number]; i: number; leque: boolean }) {
  const reduzir = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [visto, setVisto] = useState(false);
  const animar = leque && !reduzir;
  const variantes: Variants = {
    oculto: animar ? { x: LEQUE.x[i], rotate: LEQUE.rotate[i], opacity: 0 } : { opacity: reduzir ? 1 : 0 },
    visivel: { x: "0%", rotate: animar ? LEQUE.final[i] : 0, opacity: 1, transition: { duration: reduzir ? 0 : 0.8, delay: reduzir ? 0 : 0.1 + i * 0.05, ease: EASE } },
  };
  const destaque = reduzir ? {} : { y: -6, rotate: 0, transition: { duration: 0.25, ease: EASE } };
  return (
    <motion.article ref={ref} tabIndex={0} className="ini-fato" style={{ zIndex: i === 1 ? 2 : 1 }}
      variants={variantes} initial="oculto" whileInView="visivel" viewport={VIEWPORT}
      onViewportEnter={() => setVisto(true)} whileHover={destaque} whileFocus={destaque}>
      <span className="ini-fato__rotulo">{f.rotulo}</span>
      <strong className="ini-fato__valor">
        {typeof f.valor === "number" ? <Contador valor={f.valor} de={1} ativo={visto} /> : f.valor}
      </strong>
      <p>{f.texto}</p>
    </motion.article>
  );
}

function ACasa({ visite }: { visite: React.RefObject<HTMLElement> }) {
  const reduzir = useReducedMotion();
  const leque = useMidia("(min-width: 768px)");
  const secao = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: secao, offset: ["start end", "end start"] });
  // Brilho dourado subindo do rodapé, mais devagar que a página.
  const yBrilho = useTransform(scrollYProgress, [0, 1], ["25%", "-15%"]);
  // Enquanto a seção "Venha nos visitar" sobe por cima, esta recua para 0.96.
  const { scrollYProgress: cobertura } = useScroll({ target: visite, offset: ["start end", "start start"] });
  const escala = useTransform(cobertura, [0, 1], [1, 0.96]);
  // Presa pelo pé: o topo fica em (altura da janela - altura da seção), para a seção inteira passar antes de parar.
  const [topo, setTopo] = useState(0);
  useEffect(() => {
    const el = secao.current;
    if (!el || reduzir) return;
    const medir = () => setTopo(Math.min(0, window.innerHeight - el.offsetHeight));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    window.addEventListener("resize", medir);
    return () => { ro.disconnect(); window.removeEventListener("resize", medir); };
  }, [reduzir]);

  return (
    <section ref={secao} className={`ini-sempreco${reduzir ? "" : " ini-sempreco--presa"}`} style={reduzir ? undefined : { top: topo }} aria-labelledby="ini-casa-t">
      <motion.div className="ini-sempreco__fundo" style={{ scale: reduzir ? 1 : escala }}>
        <motion.span className="ini-sempreco__brilho" aria-hidden="true" style={{ y: reduzir ? 0 : yBrilho }} />
        {FOTOS_CASA.map((f) => <FotoCasa key={f.classe} progresso={scrollYProgress} f={f} />)}
        <div className="ini-sempreco__conteudo">
          <h2 id="ini-casa-t" className="ini-display ini-sempreco__titulo"><TextoScrub texto="Uma casa sem preço." /></h2>
          <div className="ini-sempreco__fatos">
            {FATOS.map((f, i) => <CartaoFato key={f.id} f={f} i={i} leque={leque} />)}
          </div>
          <blockquote className="ini-sempreco__frase">
            <TextoScrub texto="“Fora da caridade não há salvação.”" />
            <cite>Allan Kardec</cite>
          </blockquote>
          <Link to="/a-casa" className="ini-botao ini-botao--ouro">Conhecer a casa</Link>
        </div>
      </motion.div>
    </section>
  );
}

/* ───────── 9. Visite ───────── */
const Linha = ({ href, icone, children, externo }: { href: string; icone: ReactNode; children: ReactNode; externo?: boolean }) => (
  <a href={href} className="ini-cupom__linha" {...(externo ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
    {icone}<span>{children}</span><ArrowRight size={18} aria-hidden="true" />
  </a>
);

function Visite({ secao }: { secao: React.RefObject<HTMLElement> }) {
  const { revelarTitulo, abrirFoto, chegarCard } = useEntradas();
  return (
    <section ref={secao} className="ini-visite" id="visite" aria-labelledby="ini-visite-t">
      <motion.div className="ini-cupom" {...chegarCard}>
        <div className="ini-cupom__esq">
          <motion.h2 id="ini-visite-t" className="ini-titulo" {...revelarTitulo}><Linhas texto="Venha nos visitar" /></motion.h2>
          <motion.div className="ini-cupom__foto" {...abrirFoto}>
            <img src="/imagens/litoral-nisia-floresta.jpg" alt="Coqueiros na beira do mar em Nísia Floresta" width={1400} height={1046} loading="lazy" />
          </motion.div>
          <p className="ini-corpo">
            Rua da Mata, s/n, Colônia do Pium, Nísia Floresta/RN, CEP 59164-000. Estamos de portas abertas, sem
            julgamentos, sem cobranças, sem requisitos. A casa é sua.
          </p>
          <p className="ini-cupom__horas">Terças às 14h, sextas às 15h30 e sábados alternados às 14h30.</p>
        </div>
        <div className="ini-cupom__dir">
          <Linha href={MAPA} externo icone={<MapPin size={20} className="ini-icone-mapa" />}>Abrir o caminho no mapa</Linha>
          <Linha href={WHATS} externo icone={<MessageCircle size={20} className="ini-icone-whats" />}>WhatsApp (84) 99143-2639</Linha>
          <Linha href="mailto:contato@lardeseuluiz.com.br" icone={<Mail size={20} />}>contato@lardeseuluiz.com.br</Linha>
          <div className="ini-cupom__redes">
            <a href="https://www.instagram.com/lardeseuluiz/" target="_blank" rel="noopener noreferrer"><Instagram size={20} /> Instagram</a>
            <a href="https://www.youtube.com/@LardeSeuLuiz" target="_blank" rel="noopener noreferrer"><Youtube size={20} /> YouTube</a>
          </div>
          <Link to="/atendimentos" className="ini-cupom__fim">Quero ser atendido</Link>
        </div>
      </motion.div>
      <div className="ini-mapa">
        <iframe
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3943.5!2d-35.209!3d-6.08!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zUnVhIGRhIE1hdGEsIE7DrXNpYSBGbG9yZXN0YSAtIFJO!5e0!3m2!1spt-BR!2sbr!4v1"
          title="Mapa com a localização do Lar de Seu Luiz"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      </div>
    </section>
  );
}

/* ───────── Rolagem suave ───────── */
// Lenis só no computador (ponteiro fino), com lerp 0.1. Desligado com "reduzir movimento" e em telas de toque.
function useRolagemSuave() {
  const reduzir = useReducedMotion();
  const ponteiroFino = useMidia("(pointer: fine)");
  useEffect(() => {
    if (reduzir || !ponteiroFino) return;
    const lenis = new Lenis({ lerp: 0.1, autoRaf: true });
    registrarLenis(lenis);
    return () => { registrarLenis(null); lenis.destroy(); };
  }, [reduzir, ponteiroFino]);
}

/* ───────── Página ───────── */
export default function Inicio() {
  const { data: palestras = [] } = usePalestras({ desde: hojeISO(), limite: 12 });
  const lista = useMemo(() => palestras, [palestras]);
  useRolagemSuave();
  const visiteRef = useRef<HTMLElement>(null);
  // Links como /#acoes, vindos de outras páginas, rolam até a seção certa.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 300);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <main className="ini ini--home">
      <Abertura palestras={lista} />
      <Convite />
      <PrimeiraVisita />
      <Semana palestras={lista} />
      <Acoes />
      <Estudos />
      <Voluntariar />
      <ACasa visite={visiteRef} />
      <Visite secao={visiteRef} />
    </main>
  );
}
