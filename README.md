# Moderador Bot

Bot moderador para grupos do WhatsApp que coleta mensagens e gera resumos automaticos usando IA.

## Stack

- **Node.js** + Express
- **SQLite** (better-sqlite3) para armazenamento de mensagens
- **Groq** (Llama 3.3 70B) para gerar resumos
- **Evolution API** como bridge do WhatsApp

## Como funciona

1. A Evolution API envia eventos de mensagens via webhook (`POST /webhook`)
2. O bot salva as mensagens de texto do grupo monitorado no SQLite
3. Um cron job roda 4x ao dia (08:00, 14:00, 20:00, 02:00) e gera um resumo das ultimas 24h
4. O resumo e enviado de volta ao grupo via Evolution API

## Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| POST | `/webhook` | Recebe eventos da Evolution API |
| GET | `/health` | Health check com stats de mensagens |
| POST | `/summarize` | Gera e envia resumo manualmente |

## Setup local

```bash
cp .env.example .env
# Preencha as variaveis no .env
npm install
npm start
```

## Variaveis de ambiente

| Variavel | Descricao |
|----------|-----------|
| `PORT` | Porta do servidor (default: 3001) |
| `GROQ_API_KEY` | Chave da API Groq |
| `EVOLUTION_API_URL` | URL da Evolution API |
| `EVOLUTION_API_KEY` | Chave da Evolution API |
| `EVOLUTION_INSTANCE_NAME` | Nome da instancia no Evolution |
| `GROUP_JID` | JID do grupo WhatsApp (ex: `120363...@g.us`) |
| `DB_PATH` | Caminho do banco SQLite (default: `./messages.db`) |