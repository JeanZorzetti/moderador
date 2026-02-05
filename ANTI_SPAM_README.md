# 🛡️ Sistema Anti-Spam - Detecção de Links

## O que foi implementado

Sistema automático que **detecta e bane usuários que enviam links na primeira mensagem** do grupo.

## Funcionalidades

### ✅ Detecção Inteligente de Links
O sistema detecta:
- URLs completas (`http://`, `https://`)
- Domínios com `www.`
- Domínios diretos (`.com`, `.br`, `.net`, `.org`, etc.)
- Encurtadores de URL (`bit.ly`, `tinyurl`, `t.co`, etc.)

### ✅ Banimento Automático
Quando um link é detectado na primeira mensagem:
1. ✅ Usuário é **removido automaticamente** do grupo
2. ✅ Ação é **registrada no banco de dados**
3. ✅ Grupo recebe **notificação automática** do banimento
4. ✅ Logs detalhados são gerados

### ✅ Rastreamento de Usuários
- Nova tabela `user_first_message` no banco de dados
- Registra primeira mensagem de cada usuário
- Marca se continha link
- Marca se usuário foi banido

## Estrutura do Banco de Dados

### Tabela: `user_first_message`
```sql
- id: INTEGER PRIMARY KEY
- user_id: TEXT (ID único do WhatsApp)
- first_message_timestamp: INTEGER
- had_link: BOOLEAN (0 ou 1)
- was_banned: BOOLEAN (0 ou 1)
- created_at: TEXT (timestamp)
```

## Como Funciona

1. **Usuário envia primeira mensagem** → Sistema verifica se existe no banco
2. **Se não existir** → Analisa o conteúdo da mensagem
3. **Link detectado?** → SIM:
   - ❌ Bane o usuário
   - 📝 Registra no banco
   - 📢 Notifica o grupo
4. **Link detectado?** → NÃO:
   - ✅ Registra usuário como válido
   - 💬 Permite mensagens futuras

## Logs do Sistema

### Quando detecta link:
```
[ANTI-SPAM] 🚨 Link detectado na primeira mensagem de João!
[ANTI-SPAM] Usuário: 5511999999999@s.whatsapp.net
[ANTI-SPAM] Mensagem: Olha só esse site incrível http://spam.com
[ANTI-SPAM] ✅ Usuário João banido com sucesso!
```

### Quando aprova primeira mensagem:
```
[ANTI-SPAM] ✅ Primeira mensagem de Maria aprovada (sem links)
```

## Mensagem de Notificação no Grupo

Quando um usuário é banido, o grupo recebe:

```
⚠️ *Anti-Spam Ativado*

🚫 Usuário *João Silva* foi removido automaticamente.

📋 *Motivo:* Envio de link na primeira mensagem

_Sistema de proteção automático ativo._
```

## Segurança

- ✅ Apenas primeira mensagem é analisada (performance)
- ✅ Mensagens subsequentes não são bloqueadas
- ✅ Sistema não afeta usuários antigos do grupo
- ✅ Registros mantidos para auditoria

## Testando

Para testar o sistema:
1. Adicione um número de teste ao grupo
2. Envie uma mensagem com link como primeira mensagem
3. Observe os logs e o banimento automático

## Importante

⚠️ **Cuidado**: Sistema bane automaticamente. Certifique-se de:
- Ter permissões de admin no grupo
- Testar em grupo de testes primeiro
- Revisar os padrões de detecção se necessário
