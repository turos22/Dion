import { useSyncExternalStore, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router";
import { AvisoOffline } from "../comum/AvisoOffline";
import { PainelFila } from "../comum/PainelFila";

const ESTREITA = "(max-width: 768px)";

function useMidia(consulta: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(consulta);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
  );
}

const icone = (d: ReactNode) => (
  <svg className="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

const ITENS = [
  { para: "/", rotulo: "Início", icone: icone(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />) },
  { para: "/calendario", rotulo: "Calendário", icone: icone(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>) },
  { para: "/setores", rotulo: "Setores", icone: icone(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>) },
  { para: "/configuracoes", rotulo: "Configurações", icone: icone(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>) },
];

function Links() {
  return ITENS.map((i) => (
    <NavLink key={i.para} to={i.para} end={i.para === "/"}>
      {i.icone}
      <span>{i.rotulo}</span>
    </NavLink>
  ));
}

export function Casca() {
  const estreita = useMidia(ESTREITA);
  return (
    <div className={estreita ? "casca estreita" : "casca"}>
      {!estreita && (
        <nav className="lateral" aria-label="Barra lateral">
          <div className="marca">Dion</div>
          <Links />
        </nav>
      )}
      <main className="casca-conteudo">
        <AvisoOffline />
        <PainelFila />
        <Outlet />
      </main>
      {estreita && (
        <nav className="abas" aria-label="Abas">
          <Links />
        </nav>
      )}
    </div>
  );
}
