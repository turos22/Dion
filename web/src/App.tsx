import { createBrowserRouter, Navigate, RouterProvider, type RouteObject } from "react-router";
import { useDion } from "./contexto";
import { Inicio } from "./paginas/Inicio";
import { Calendario } from "./paginas/Calendario";
import { Setores } from "./paginas/Setores";
import { Setor } from "./paginas/Setor";
import { Tarefa } from "./paginas/Tarefa";
import { NovaTarefa } from "./paginas/NovaTarefa";
import { Casca } from "./layout/Casca";
import { Entrar } from "./paginas/Entrar";
import { DefinirSenha } from "./paginas/DefinirSenha";
import { EsqueciSenha } from "./paginas/EsqueciSenha";

function Protegida() {
  const { estado } = useDion();
  if (estado === "verificando") return <div className="carregando" role="status">Carregando…</div>;
  if (estado === "anonimo") return <Navigate to="/entrar" replace />;
  return <Casca />;
}

function Provisoria({ titulo }: { titulo: string }) {
  return (
    <header className="topo">
      <h1>{titulo}</h1>
    </header>
  );
}

export const rotas: RouteObject[] = [
  { path: "/entrar", Component: Entrar },
  { path: "/definir-senha", Component: DefinirSenha },
  { path: "/redefinir-senha", Component: DefinirSenha },
  { path: "/esqueci-senha", Component: EsqueciSenha },
  {
    Component: Protegida,
    children: [
      { index: true, Component: Inicio },
      { path: "calendario", Component: Calendario },
      { path: "setores", Component: Setores },
      { path: "setores/:id", Component: Setor },
      { path: "tarefas/nova", Component: NovaTarefa },
      { path: "tarefas/:id", Component: Tarefa },
      { path: "configuracoes", element: <Provisoria titulo="Configurações" /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
];

let router: ReturnType<typeof createBrowserRouter> | null = null;

export function App() {
  router ??= createBrowserRouter(rotas);
  return <RouterProvider router={router} />;
}
