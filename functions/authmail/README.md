# E-mails de autenticação em português

Função Neon `authmailptbr`, no projeto existente do Futebol. Não consulta nem altera dados operacionais.

- Eventos: `send.otp` e `send.magic_link`.
- Verifica assinatura Ed25519, timestamp, identidade do endpoint e correspondência dos cabeçalhos com o corpo.
- Assuntos e conteúdo em português, com versões HTML e texto.
- Chave Resend de envio restrita ao domínio, em segredo de runtime `RESEND_API_KEY`. Nunca incluir a chave neste repositório.
- Reenvios usam a chave de idempotência do evento no Resend.
- Logs incluem somente ID do evento, tipo e status. Nunca registrar código, token ou destinatário.
- `GET /health` informa disponibilidade da configuração. `POST /auth-email` só aceita eventos autenticados.

Validação: `node functions/authmail/index.test.mjs`.

Publicar ZIP com `index.mjs` na raiz, runtime Node.js 24. Configurar a chave como segredo, testar a função e só depois ativar os dois eventos no Neon Auth com timeout de 10 segundos.

Reversão: desativar o webhook do Neon Auth para retomar o modelo padrão e a configuração SMTP preservada. Não remover credenciais nem dados operacionais.
