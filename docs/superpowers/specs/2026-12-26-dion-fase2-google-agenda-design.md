# Dion — fase 2: Google Agenda — design curto

> Aprovado por Arthur em 2026-12-26.

**Intenção:** ver o dia do Dion junto com o resto da agenda no Google (celular, relógio), sem cadastro duplo.

**Escopo**
- Configurações → Integrações → "Conectar Google Agenda" (web e Android; desktop reaproveita o web). Fluxo OAuth authorization code no servidor, `access_type=offline`, escopo só `https://www.googleapis.com/auth/calendar.app.created` (agendas criadas pelo app), pedido só ao ligar.
- Ao conectar, o servidor cria a agenda dedicada "Dion".
- Refresh token guardado no banco criptografado (AES-256-GCM, chave em `DION_CHAVE_CRIPTO`).
- Sincronização só Dion → Google:
  - criar/editar/mudar data → cria ou atualiza o evento;
  - com hora → evento com horário; só data → evento de dia inteiro;
  - concluir, cancelar ou excluir → remove o evento;
  - recorrência: cada ocorrência é um evento.
- Lembrete com destino "Google" (ou ambos) → aviso (`reminders.overrides`, popup) no horário do lembrete.
- Falhas: estado no banco com nova tentativa e backoff (reconciliação a partir das tarefas, ver plano); Configurações mostra conectado / último envio / último erro e o botão Desconectar (revoga o token e apaga os dados locais da integração; a agenda no Google fica).
- Conectar com a integração já ativa envia as tarefas abertas com data.

**Fora:** Google → Dion; Gmail; escolher outra agenda.

**Abordagens**
- *A (escolhida):* reconciliação no próprio monólito: estado desejado calculado das tarefas, comparado com o que já foi enviado (tabela no Postgres) e aplicado por um worker. Durável, sem infraestrutura nova.
- *B:* chamar o Google direto no handler. Simples, mas perde eventos quando o Google falha e deixa a API lenta.
- *C:* fila externa (Redis/NATS). Infra a mais sem ganho para um usuário.

**Decisões do Claude**
- Escopo `calendar.app.created` em vez de `calendar` completo: menor privilégio e basta para agenda própria.
- Projeto Google em "In production" sem verificação (ver §3 da spec principal) — evita a expiração de 7 dias.
- Redirect: `https://dion.arthuroroscodev.online/api/v1/integracoes/google/retorno`; o app Android abre o fluxo no navegador do sistema e volta por deep link `dion://integracoes`.
- Variáveis: `DION_GOOGLE_AGENDA_CLIENT_ID`, `DION_GOOGLE_AGENDA_CLIENT_SECRET`, `DION_CHAVE_CRIPTO`. Sem elas, a integração fica desligada e a UI mostra "não configurada".
- Id do evento derivado da ocorrência (base32hex), para que reenvio seja idempotente.
