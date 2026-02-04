require('dotenv').config()

const express = require('express')
const Database = require('better-sqlite3')
const cron = require('node-cron')
const Groq = require('groq-sdk').default
const axios = require('axios')
const path = require('path')

// ============================================================================
// CONFIG
// ============================================================================

const PORT = process.env.PORT || 3001
const GROQ_API_KEY = process.env.GROQ_API_KEY
const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY
const EVOLUTION_INSTANCE_NAME = process.env.EVOLUTION_INSTANCE_NAME
const GROUP_JID = process.env.GROUP_JID

// Validar variaveis obrigatorias
const required = { GROQ_API_KEY, EVOLUTION_API_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE_NAME, GROUP_JID }
for (const [key, value] of Object.entries(required)) {
  if (!value) {
    console.error(`[ERRO] Variavel de ambiente ${key} nao configurada. Verifique o .env`)
    process.exit(1)
  }
}

// ============================================================================
// DATABASE (SQLite)
// ============================================================================

const dbPath = process.env.DB_PATH || path.join(__dirname, 'messages.db')
const db = new Database(dbPath)

// Criar tabela se nao existir
db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT NOT NULL,
    content TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )
`)

// Prepared statements para performance
const insertMessage = db.prepare(
  'INSERT INTO messages (sender, content, timestamp) VALUES (?, ?, ?)'
)

const getRecentMessages = db.prepare(
  'SELECT sender, content, timestamp FROM messages WHERE timestamp > ? ORDER BY timestamp ASC'
)

console.log('[DB] SQLite inicializado:', dbPath)

// ============================================================================
// GROQ CLIENT
// ============================================================================

const groq = new Groq({ apiKey: GROQ_API_KEY })

/**
 * Gera resumo das mensagens usando Groq (Llama 3.3)
 */
async function summarizeMessages(messages) {
  // Formatar mensagens para o prompt
  const formatted = messages
    .map((msg) => {
      const time = new Date(msg.timestamp * 1000).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
      return `[${time}] ${msg.sender}: ${msg.content}`
    })
    .join('\n')

  const response = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      {
        role: 'system',
        content:
          'You are a friendly group moderator. Summarize the conversation topics in Portuguese (bullet points). Be concise.',
      },
      {
        role: 'user',
        content: `Aqui estao as mensagens das ultimas 24 horas do grupo:\n\n${formatted}\n\nResuma os principais topicos discutidos.`,
      },
    ],
    temperature: 0.5,
    max_tokens: 1024,
  })

  return response.choices[0]?.message?.content || 'Nao foi possivel gerar o resumo.'
}

// ============================================================================
// EVOLUTION API - Enviar mensagem
// ============================================================================

/**
 * Envia mensagem de texto para o grupo via Evolution API
 */
async function sendGroupMessage(text) {
  const url = `${EVOLUTION_API_URL}/message/sendText/${EVOLUTION_INSTANCE_NAME}`

  const response = await axios.post(
    url,
    {
      number: GROUP_JID,
      text,
    },
    {
      headers: {
        'Content-Type': 'application/json',
        apikey: EVOLUTION_API_KEY,
      },
    }
  )

  return response.data
}

// ============================================================================
// CRON JOB - Resumo a cada 6 horas
// ============================================================================

// Agenda: 08:00, 14:00, 20:00, 02:00
cron.schedule('0 8,14,20,2 * * *', async () => {
  console.log(`[CRON] Gerando resumo - ${new Date().toLocaleString('pt-BR')}`)

  try {
    // Buscar mensagens das ultimas 24 horas
    const twentyFourHoursAgo = Math.floor(Date.now() / 1000) - 86400
    const messages = getRecentMessages.all(twentyFourHoursAgo)

    if (messages.length === 0) {
      console.log('[CRON] Nenhuma mensagem nas ultimas 24h. Pulando resumo.')
      return
    }

    console.log(`[CRON] ${messages.length} mensagens encontradas. Gerando resumo...`)

    // Gerar resumo com Groq
    const summary = await summarizeMessages(messages)

    // Montar mensagem final
    const header = '📋 *Resumo do Grupo (ultimas 24h)*\n\n'
    const footer = `\n\n_${messages.length} mensagens analisadas • ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}_`
    const fullMessage = header + summary + footer

    // Enviar para o grupo
    await sendGroupMessage(fullMessage)
    console.log('[CRON] Resumo enviado com sucesso!')
  } catch (error) {
    console.error('[CRON] Erro ao gerar/enviar resumo:', error.message)
  }
})

console.log('[CRON] Agendado: resumos as 08:00, 14:00, 20:00 e 02:00')

// ============================================================================
// EXPRESS SERVER + WEBHOOK
// ============================================================================

const app = express()
app.use(express.json())

/**
 * Webhook para receber eventos do Evolution API (messages.upsert)
 */
app.post('/webhook', (req, res) => {
  try {
    const body = req.body

    // Evolution API envia o evento no campo 'event'
    const event = body.event
    if (event !== 'messages.upsert') {
      return res.sendStatus(200)
    }

    const data = body.data
    if (!data) {
      return res.sendStatus(200)
    }

    // Ignorar mensagens enviadas pelo bot
    if (data.key?.fromMe) {
      return res.sendStatus(200)
    }

    // Verificar se e do grupo correto
    const remoteJid = data.key?.remoteJid
    if (remoteJid !== GROUP_JID) {
      return res.sendStatus(200)
    }

    // Extrair conteudo de texto
    const textContent =
      data.message?.conversation ||
      data.message?.extendedTextMessage?.text

    if (!textContent) {
      return res.sendStatus(200)
    }

    // Extrair nome do remetente
    const sender = data.pushName || data.key?.participant || 'Desconhecido'

    // Timestamp (Evolution API envia em segundos)
    const timestamp = data.messageTimestamp || Math.floor(Date.now() / 1000)

    // Salvar no banco
    insertMessage.run(sender, textContent, timestamp)

    console.log(`[MSG] ${sender}: ${textContent.substring(0, 80)}${textContent.length > 80 ? '...' : ''}`)

    res.sendStatus(200)
  } catch (error) {
    console.error('[WEBHOOK] Erro ao processar mensagem:', error.message)
    res.sendStatus(200) // Sempre retorna 200 para nao causar retry
  }
})

/**
 * Health check
 */
app.get('/health', (req, res) => {
  const twentyFourHoursAgo = Math.floor(Date.now() / 1000) - 86400
  const count = db.prepare('SELECT COUNT(*) as total FROM messages WHERE timestamp > ?').get(twentyFourHoursAgo)

  res.json({
    status: 'ok',
    group: GROUP_JID,
    messages_last_24h: count.total,
    uptime: process.uptime(),
  })
})

/**
 * Endpoint manual para forcar resumo (util para testes)
 */
app.post('/summarize', async (req, res) => {
  try {
    const twentyFourHoursAgo = Math.floor(Date.now() / 1000) - 86400
    const messages = getRecentMessages.all(twentyFourHoursAgo)

    if (messages.length === 0) {
      return res.json({ success: false, message: 'Nenhuma mensagem nas ultimas 24h' })
    }

    const summary = await summarizeMessages(messages)

    const header = '📋 *Resumo do Grupo (ultimas 24h)*\n\n'
    const footer = `\n\n_${messages.length} mensagens analisadas • ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}_`
    const fullMessage = header + summary + footer

    await sendGroupMessage(fullMessage)

    res.json({
      success: true,
      messagesAnalyzed: messages.length,
      summary,
    })
  } catch (error) {
    console.error('[SUMMARIZE] Erro:', error.message)
    res.status(500).json({ success: false, error: error.message })
  }
})

// ============================================================================
// START
// ============================================================================

app.listen(PORT, () => {
  console.log(`[SERVER] Moderador Bot rodando em http://localhost:${PORT}`)
  console.log(`[SERVER] Webhook: POST http://localhost:${PORT}/webhook`)
  console.log(`[SERVER] Health:  GET  http://localhost:${PORT}/health`)
  console.log(`[SERVER] Manual:  POST http://localhost:${PORT}/summarize`)
  console.log(`[SERVER] Grupo:   ${GROUP_JID}`)
})
