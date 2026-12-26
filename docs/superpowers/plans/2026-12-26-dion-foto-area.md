# Dion — foto da Área — plano

Spec: `docs/superpowers/specs/2026-12-26-dion-foto-area-design.md`. Branch `feat/foto-area`. TDD, um commit por task.

Verificação antes de cada commit: `cd servidor && go vet ./... && go test ./...` (banco de teste) e
`pnpm -r exec tsc --noEmit -p tsconfig.json`, `pnpm -r test` (mobile com `npx jest --maxWorkers=1`).

## Task 1 — servidor: tabela e repositório
- `servidor/internal/banco/migracoes/00010_setor_foto.sql`: `setor_fotos` como no design.
- `servidor/internal/cadastros/setores.go`:
  - `Setor.FotoVersao *time.Time` (subconsulta em `alterada_em` dentro de `colunasSetor`).
  - `GravarFotoSetor(ctx, usuario, id, tipo string, dados []byte) error` (upsert, `alterada_em = now()`), `ObterFotoSetor(ctx, usuario, id) (FotoSetor, error)`, `RemoverFotoSetor(ctx, usuario, id) error`. Área de outro usuário → `ErrNaoEncontrado`.
- Testes `servidor/internal/cadastros/fotos_test.go`: gravar/obter/trocar/remover, versão muda ao trocar, isolamento entre usuários, apagar a Área apaga a foto.

## Task 2 — servidor: contrato e endpoints
- `api/openapi.yaml`: `Setor.foto_versao` (string nullable); `PUT|GET|DELETE /setores/{id}/foto`; regenerar `api.gen.go` e `pacotes/api/src/gerado.ts`.
- `servidor/internal/http/fotos.go`: handlers. PUT valida `Content-Type` (jpeg/png/webp → senão 415 `tipo_invalido`), lê até 1 MB + 1 (acima → 413 `foto_grande`), responde 204. GET: bytes com `Content-Type`, `Cache-Control: private, max-age=31536000`, `ETag` = versão; `If-None-Match` igual → 304. DELETE → 204.
- Testes `servidor/internal/http/fotos_test.go`: ida e volta, 413, 415, 404 de outro usuário, ETag/304, `foto_versao` em `GET /setores`, sem token → 401.

## Task 3 — mobile: dados e envio da foto
- Dependências `expo-image-picker`, `expo-image-manipulator`; mocks em `mobile/__mocks__/`.
- `mobile/src/dados/fotos.ts`: `prepararFoto(uri)` (máx. 1024 px no lado maior, JPEG 0,8), `escolherFoto()` (galeria), `useAcoesFoto()` com `enviar(id, uri)` (PUT binário pelo cliente, com renovação de token) e `remover(id)`; `urlFoto(base, setor)` com `?v=foto_versao`.
- `Dependencias.baseUrl` em `mobile/src/contexto.tsx`.
- Testes `mobile/src/dados/fotos.test.ts`: redimensiona só quando passa de 1024, mantendo proporção; URL muda com a versão.

## Task 4 — mobile: formulário e lista
- `mobile/src/comum/FotoArea.tsx`: imagem 16:9 com `Authorization` no header ou faixa de cor.
- `FormularioArea`: "Escolher foto" / "Trocar" / "Remover", desabilitados offline com "Indisponível sem conexão". Na criação, a foto é enviada logo depois do POST.
- `app/(abas)/setores.tsx`: uma coluna, foto no topo do cartão.
- Testes em `mobile/app/__tests__/setores.test.tsx`: cartão com foto (header e versão), sem foto mostra faixa, escolher foto envia PUT, remover envia DELETE, offline desabilita.
