import { useState, useEffect, useRef } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import { useNavigate, useLocation } from "react-router-dom";
import { Link } from "react-router-dom";
import { User } from "lucide-react";
import logoLSL from "@/assets/logo-lsl.png";
import { rolarPara } from "@/lib/rolagem";

import { useAuth } from "@/hooks/useAuth";

// Navegação do site público: cinco destinos, o perfil como ícone e o botão de atendimento.
const links: { href: string; label: string; isRoute?: boolean; external?: boolean }[] = [
  { href: "/atendimentos", label: "Atendimento", isRoute: true },
  { href: "/agenda", label: "Agenda", isRoute: true },
  { href: "#formacao", label: "Estudos" },
  { href: "#acoes", label: "Ações sociais" },
  { href: "/a-casa", label: "A casa", isRoute: true },
];

const SiteNav = ({ solida = false }: { solida?: boolean }) => {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // Depois de 80px a barra fica mais baixa (72 → 60px) e com fundo desfocado.
  // Rolando para baixo ela some; rolando para cima, volta.
  const reduzir = useReducedMotion();
  const { scrollY } = useScroll();
  const [compacta, setCompacta] = useState(false);
  const [oculta, setOculta] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => {
    const antes = scrollY.getPrevious() ?? 0;
    setScrolled(y > 60);
    setCompacta(y > 80);
    if (Math.abs(y - antes) < 4) return;
    setOculta(y > 80 && y > antes);
  });
  useEffect(() => { if (menuOpen) setOculta(false); }, [menuOpen]);

  // A altura atual da barra vira --site-nav-altura, usada no scroll-margin-top das âncoras.
  const barra = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = barra.current;
    if (!el) return;
    const publicar = () => document.documentElement.style.setProperty("--site-nav-altura", `${el.offsetHeight}px`);
    publicar();
    el.addEventListener("transitionend", publicar);
    window.addEventListener("resize", publicar);
    return () => { el.removeEventListener("transitionend", publicar); window.removeEventListener("resize", publicar); };
  }, [compacta]);

  const handleAnchorClick = (e: React.MouseEvent, hash: string) => {
    e.preventDefault();
    setMenuOpen(false);
    if (location.pathname !== "/") {
      navigate("/" + hash);
    } else {
      const el = document.getElementById(hash.replace("#", ""));
      if (el) rolarPara(el);
    }
  };

  return (
    <motion.nav
      ref={barra}
      className={`site-nav ${scrolled || solida ? "site-nav--scrolled" : ""}${compacta ? " site-nav--compacta" : ""}`}
      aria-label="Navegação principal"
      animate={{ y: oculta && !menuOpen ? "-100%" : "0%" }}
      transition={{ duration: reduzir ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      <Link className="site-nav__brand" to="/">
        <img src={logoLSL} alt="Lar de Seu Luiz" className="site-nav__logo-img" />
        <span className="site-nav__name">
          Lar de Seu Luiz
          <span className="site-nav__subtitle">Centro Espiritualista • Nísia Floresta/RN</span>
        </span>
      </Link>

      <ul className={`site-nav__links ${menuOpen ? "site-nav__links--open" : ""}`}>
        {links.map((l) => (
          <li key={l.href}>
            {l.external ? (
              <a href={l.href} onClick={() => setMenuOpen(false)}>
                {l.label}
              </a>
            ) : l.isRoute ? (
              <Link to={l.href} onClick={() => setMenuOpen(false)}>
                {l.label}
              </Link>
            ) : (
              <a href={l.href} onClick={(e) => handleAnchorClick(e, l.href)}>
                {l.label}
              </a>
            )}
          </li>
        ))}
        <li>
          <Link
            to={user ? "/app/perfil" : "/login"}
            className="site-nav__perfil"
            aria-label={user ? "Meu perfil" : "Entrar"}
            title={user ? "Meu perfil" : "Entrar"}
            onClick={() => setMenuOpen(false)}
          >
            <User size={20} aria-hidden="true" />
          </Link>
        </li>
        <li>
          <Link to="/atendimentos" className="site-nav__cta" onClick={() => setMenuOpen(false)}>
            Quero ser atendido
          </Link>
        </li>
      </ul>

      <button
        className="site-nav__toggle"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-label="Menu"
        type="button"
      >
        <span className={`site-nav__hamburger ${menuOpen ? "open" : ""}`} />
      </button>
    </motion.nav>
  );
};

export default SiteNav;
