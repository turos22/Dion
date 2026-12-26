# Dion — foto da Área — design curto

> Aprovado por Arthur em 2026-12-26.

**Intenção:** reconhecer cada Área de relance por uma foto escolhida da galeria.

**Escopo**
- **Servidor:** migração `00010_setor_foto.sql` com a tabela `setor_fotos(setor_id uuid PK FK setores ON DELETE CASCADE, tipo text NOT NULL CHECK (tipo IN ('image/jpeg','image/png','image/webp')), dados bytea NOT NULL, alterada_em timestamptz NOT NULL DEFAULT now())`. O `Setor` da API ganha `foto_versao` (string ou null, derivada de `alterada_em`), usada para invalidar o cache. Endpoints, todos autenticados e só para o dono da Área:
  - `PUT /setores/{id}/foto`: corpo binário, `Content-Type` jpeg, png ou webp, até 1 MB; acima disso responde 413 `foto_grande`;
  - `GET /setores/{id}/foto`: devolve os bytes, com `Cache-Control: private, max-age=31536000` e ETag;
  - `DELETE /setores/{id}/foto`: responde 204.
- **Android:**
  - O formulário da Área ganha "Escolher foto" (galeria via `expo-image-picker`), "Trocar" e "Remover".
  - Antes do envio, a foto é reduzida para no máximo 1024 px no lado maior, em JPEG com qualidade 0,8 (`expo-image-manipulator`).
  - A lista de Áreas passa a ter uma coluna. Cada cartão mostra a foto no topo (proporção 16:9, cantos de cima arredondados), o nome e a descrição. Área sem foto mostra a faixa de cor.
  - A imagem é carregada com o token no header, e `foto_versao` entra na chave de cache.
- **Offline:** a foto só é enviada online. Sem rede, o botão fica desabilitado com a dica de sempre.

**Fora:** foto no web e no desktop (etapa MUI); recorte manual da foto.

**Abordagens**
- *A (escolhida):* foto em `bytea` no Postgres. Entra no backup diário sem configuração extra e cabe no uso de uma pessoa.
- *B:* arquivo num volume do contêiner. Exige um backup separado e cuidado com SELinux.
- *C:* armazenamento de objetos (S3/R2). Infraestrutura nova sem ganho real para esse uso.
