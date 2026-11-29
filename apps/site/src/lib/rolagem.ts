import type Lenis from "lenis";

// Rolagem até uma âncora ou posição. Se a rolagem suave (Lenis) estiver ligada, ela conduz;
// senão, o navegador rola sozinho, sem animação quando a pessoa pediu para reduzir movimento.
let lenisAtual: Lenis | null = null;

export function registrarLenis(lenis: Lenis | null) {
  lenisAtual = lenis;
}

const reduzirMovimento = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const alturaDaBarra = () => {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--site-nav-altura");
  return parseFloat(v) || 72;
};

export function rolarPara(alvo: HTMLElement | number) {
  if (lenisAtual) {
    lenisAtual.scrollTo(alvo, { offset: typeof alvo === "number" ? 0 : -alturaDaBarra() });
    return;
  }
  const behavior: ScrollBehavior = reduzirMovimento() ? "auto" : "smooth";
  if (typeof alvo === "number") window.scrollTo({ top: alvo, behavior });
  else alvo.scrollIntoView({ behavior, block: "start" });
}
