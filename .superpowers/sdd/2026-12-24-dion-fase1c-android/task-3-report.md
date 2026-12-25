# Task 3 — relatório

## Implementado
- `mobile/` Expo SDK 58.1.5 (versões de `expo/bundledNativeModules.json`): expo-router 58.1.2, expo-sqlite 58.0.20, expo-secure-store 58.0.4, expo-crypto 58.0.9, netinfo 12.0.1, RN 0.88.2, React 19.3.0, jest-expo 58.0.18, jest 30.5.2, @testing-library/react-native 14.1.1. Versões exatas; lockfile commitado. `pnpm-workspace.yaml` inclui `mobile` e `allowBuilds: "@parcel/watcher": false` (o pnpm 12 falhava o install com ERR_PNPM_IGNORED_BUILDS).
- Adaptadores: `abrirArmazemSqlite(nome="dion.db")` (tabelas cache/fila AUTOINCREMENT/config, JSON; fila grava com chave = valor.id; `proximoId` = INSERT+DELETE, monotônico pelo AUTOINCREMENT; extras `lerConfig/gravarConfig`), `RedeNativa` (NetInfo, online = isConnected && isInternetReachable !== false), `armazenamentoSecureStore` (chave `dion.renovacao`), `gerarId` (expo-crypto randomUUID).
- `src/config.ts`: `validarUrlServidor`, `lerUrlServidor(armazem?)`, `gravarUrlServidor(url, armazem?)` — chave `config:url-servidor`, https ou http em localhost/127.0.0.1/10.0.2.2, sem barra final. Validação por regex (o polyfill de URL do RN não implementa protocol/hostname).
- `src/tema.ts`: tokens CLARO/ESCURO copiados de web/src/tema/tokens.css, `PALETA` reexportada de @dion/nucleo, `useTema()` por useColorScheme.
- `src/contexto.tsx`: cópia do contexto do web (mesmo fluxo verificando → autenticado/anonimo, aoExpirar, garantirDono, iniciarSincronizacao) + `criarDependencias(url, armazem)` (baseUrl = url + "/api/v1", QueryClient networkMode "always").
- Rotas: `_layout` (lê URL do SQLite; com URL monta DionProvider), `index` (redireciona servidor/entrar/inicio), `servidor`, `entrar` (mesmos textos do web, sem Google), `(abas)/_layout` com Tabs embaixo (Início, Calendário, Setores, Configurações; ativo #1F4FE0) e telas placeholder.
- `src/comum`: LayoutPublico, Campo, Botao/MensagemErro, mensagemDeErro.
- Metro: sem metro.config.js — o Expo 58 configura monorepo pnpm sozinho e package exports são padrão (doc context7). Evidência: `expo export --platform android` gerou o bundle (2.9MB hbc) resolvendo @dion/*.
- Jest: preset jest-expo já transforma `.pnpm`; `@dion/offline/contrato` resolveu sem moduleNameMapper. `globalThis.crypto.randomUUID` existe no jest-expo — contrato.ts não foi alterado.

## Mocks de teste
- `expo-sqlite`: o jest-expo não tem mock. Mock em `mobile/__mocks__/expo-sqlite.ts` usando `node:sqlite` embutido do Node 24 (SQLite real, sem dependência nova; nada de better-sqlite3). Tipos mínimos em `__mocks__/node-sqlite.d.ts` (evita @types/node).
- `expo-secure-store`: Map em memória. NetInfo: mock oficial `@react-native-community/netinfo/jest/netinfo-mock.js`.

## TDD
RED (`pnpm --filter mobile test`, antes da implementação):
```
FAIL src/config.test.ts
    Cannot find module './adaptadores/sqlite' from 'src/config.test.ts'
FAIL src/adaptadores/sqlite.test.ts
    Cannot find module './sqlite' from 'src/adaptadores/sqlite.test.ts'
FAIL app/__tests__/servidor.test.tsx
    Cannot find module '../../src/config' from 'app/__tests__/servidor.test.tsx'
FAIL app/__tests__/entrar.test.tsx
    Cannot find module '../../src/config' from 'app/__tests__/entrar.test.tsx'
Tests:       0 total
```
GREEN:
```
mobile test: Test Suites: 4 passed, 4 total
mobile test: Tests:       27 passed, 27 total
```
(testarArmazem("sqlite") completo + FilaUsaIdDoValorComoChave + ConfigPersiste; UrlServidor x4; PrimeiraAbertura x3; EntrarErro + login ok → /inicio.) Saída sem warnings/console.

## Verificação
- `pnpm --filter mobile exec tsc --noEmit -p tsconfig.json` → exit 0
- `pnpm -r test` → api 14, offline 37, nucleo 24, mobile 27, web 79: todos passam
- `pnpm -r build` → todos Done (web built)
- Não verifiquei em aparelho/emulador (sem Android SDK). e2e do web não rodado (web não foi tocado).

## Preocupações
- `mensagemDeErro` e `CHAVES_TAREFAS` duplicados do web (pequenos); candidatos a ir para @dion/nucleo.
- `contexto.tsx` é cópia do web; mudança futura precisa ir nos dois (ou extrair).
- `pnpm peers check`: react-dom 19.3.1 (trazido indiretamente) quer react ^19.3.1 e @react-native/metro-config 0.89.1 vs 0.88.2. Testes e export funcionam; não forcei overrides.
- pnpm 12 lista "expo-sqlite skills awaiting approval" (pacote traz skills de agente); ignorado.
- `RedeNativa.online()` começa `true` até o primeiro evento do NetInfo.
