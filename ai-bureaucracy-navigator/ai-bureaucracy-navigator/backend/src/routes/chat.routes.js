import { Router } from 'express'
import { z } from 'zod'
import jwt from 'jsonwebtoken'
import { ApiError } from '../middleware/errorHandler.js'
import { classifyQuery } from '../rag/classify.js'
import { callGemini, verifyGeminiKey } from '../rag/gemini.js'
import { query } from '../db/pool.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const chatRouter = Router()

// Optional auth middleware — identifies user if token is present, otherwise uses x-session-id
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization
  if (header?.startsWith('Bearer ')) {
    try {
      const token = header.slice('Bearer '.length)
      const payload = jwt.verify(token, process.env.JWT_SECRET ?? 'dev-secret-change-me')
      req.userId = payload.sub
    } catch {
      // invalid token — continue as session guest
    }
  }
  req.sessionId = req.headers['x-session-id'] || (req.userId ? null : 'guest-session')
  next()
}

chatRouter.use(optionalAuth)

/**
 * GET /api/chat/status
 * Returns server-side Gemini configuration status.
 */
chatRouter.get('/status', (req, res) => {
  res.json({
    provider: 'gemini',
    hasServerKey: Boolean(process.env.GEMINI_API_KEY || process.env.LLM_API_KEY),
    defaultModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  })
})

/**
 * GET /api/chat/history
 * Fetches persisted conversation messages from Neon DB.
 */
chatRouter.get('/history', asyncHandler(async (req, res) => {
  const rows = req.userId
    ? await query(
        'SELECT id, role, text, matched_service_id, created_at FROM chat_messages WHERE user_id = $1 ORDER BY created_at ASC LIMIT 100',
        [req.userId],
      )
    : await query(
        'SELECT id, role, text, matched_service_id, created_at FROM chat_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 100',
        [req.sessionId],
      )

  res.json({
    messages: rows.map((r) => ({
      id: r.id,
      role: r.role,
      text: r.text,
      serviceCardId: r.matched_service_id || undefined,
      timestamp: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    })),
  })
}))

/**
 * DELETE /api/chat/history
 * Clears persisted conversation messages from Neon DB.
 */
chatRouter.delete('/history', asyncHandler(async (req, res) => {
  if (req.userId) {
    await query('DELETE FROM chat_messages WHERE user_id = $1', [req.userId])
  } else if (req.sessionId) {
    await query('DELETE FROM chat_messages WHERE session_id = $1', [req.sessionId])
  }
  res.status(204).send()
}))

/**
 * POST /api/chat/verify-key
 * Tests a Gemini API Key for validity.
 */
chatRouter.post('/verify-key', asyncHandler(async (req, res) => {
  const { apiKey } = req.body
  if (!apiKey) throw new ApiError(400, 'API key is required')
  const result = await verifyGeminiKey(apiKey)
  res.json(result)
}))

const messageSchema = z.object({
  text: z.string().min(1),
  lang: z.enum(['en', 'ta', 'hi']).default('en'),
  apiKey: z.string().optional(),
  model: z.string().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'model']),
        content: z.string(),
      })
    )
    .optional(),
})

/**
 * POST /api/chat
 * General Conversational Chatbot powered by Google Gemini API with Civic Knowledge Grounding.
 */
chatRouter.post('/', asyncHandler(async (req, res) => {
  const parsed = messageSchema.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'A non-empty "text" field is required')
  const { text, lang, apiKey, model, history } = parsed.data

  const clientApiKey = apiKey || req.headers['x-api-key']
  const effectiveApiKey = clientApiKey || process.env.GEMINI_API_KEY || process.env.LLM_API_KEY

  // Check if query matches any known civic services
  const matches = classifyQuery(text)
  const topMatch = matches.length > 0 ? matches[0] : null

  // Language display name
  const langNames = { en: 'English', ta: 'Tamil (தமிழ்)', hi: 'Hindi (हिन्दी)' }
  const langName = langNames[lang] || 'English'

  // Context from verified CivicFlow knowledge base if relevant
  const serviceContext = topMatch
    ? `VERIFIED GOVERNMENT SERVICE KNOWLEDGE:
- Service Name: ${topMatch.name[lang] || topMatch.name.en}
- Department: ${topMatch.department[lang] || topMatch.department.en}
- Portal Name: ${topMatch.portalName}
- Official Portal URL: ${topMatch.officialUrl}
- Eligibility Criteria: ${topMatch.eligibility.map((e) => e[lang] || e.en).join('; ')}
- Required Documents: ${topMatch.documents.map((d) => d[lang] || d.en).join('; ')}
- Official Steps:
${topMatch.steps.map((s, i) => `  ${i + 1}. ${(s.title[lang] || s.title.en)}: ${(s.description[lang] || s.description.en)}`).join('\n')}
- Fee Structure: ${topMatch.feeNote[lang] || topMatch.feeNote.en}
- Estimated Processing Time: ${topMatch.processingTimeNote[lang] || topMatch.processingTimeNote.en}
- Common Pitfalls to Avoid: ${topMatch.commonMistakes.map((m) => m[lang] || m.en).join('; ')}`
    : ''

  // System prompt enabling versatile chatbot capabilities + civic expertise
  const systemPrompt = `You are CivicFlow AI, an intelligent, empathetic, and versatile AI chatbot powered by Google Gemini.

YOUR CAPABILITIES & PERSONALITY:
1. General Conversational Intelligence:
   - You can answer ANY question the user asks — spanning science, technology, mathematics, writing, coding, everyday advice, history, geography, arts, and general inquiries.
   - Maintain a friendly, thoughtful, and helpful conversational tone.

2. Specialized Civic & Public Services Navigator:
   - When users ask about government services, public administration, legal documents, certificates, or welfare schemes (Central Government, Tamil Nadu, State portals):
     * Provide clear, step-by-step guidance.
     * State exact eligibility criteria and mandatory required documents.
     * Highlight official government portals and avoid unofficial links.
     * Remind citizens that official submissions, verifications, and statutory fees must always be completed directly on the official government portals.

3. Formatting & Clarity:
   - Format responses using clean Markdown (bullet points, bold text, numbered lists, tables, or code blocks where applicable) for high readability.
   - If the citizen speaks in ${langName} (${lang}), reply fluently, naturally, and politely in ${langName}.

${serviceContext ? `Relevant Reference Knowledge for this query:\n${serviceContext}` : ''}`

  let reply = ''
  let provider = 'knowledge-base'
  let usedModel = 'rule-based'

  // If Gemini API key is available, call Gemini API
  if (effectiveApiKey) {
    try {
      const messagesPayload = []
      if (Array.isArray(history) && history.length > 0) {
        for (const item of history.slice(-6)) {
          if (item.content) {
            messagesPayload.push({ role: item.role, content: item.content })
          }
        }
      }
      messagesPayload.push({ role: 'user', content: text })

      const result = await callGemini({
        apiKey: effectiveApiKey,
        model,
        messages: messagesPayload,
        systemPrompt,
      })

      if (result?.text) {
        reply = result.text
        provider = 'gemini'
        usedModel = result.model
      }
    } catch (err) {
      console.warn('[Chat] Gemini API notice:', err.message)
      // Seamlessly fall through to knowledge base without failing
    }
  }

  // Fallback if Gemini was not invoked or unavailable
  if (!reply) {
    if (topMatch) {
      reply =
        lang === 'ta'
          ? `சரி. நான் உங்களுக்கு ${topMatch.name.ta || topMatch.name.en} செயல்முறையில் வழிகாட்ட முடியும். கீழே தகுதி, தேவையான ஆவணங்கள் மற்றும் படிகளைக் காணலாம். இது AI வழிகாட்டுதல் — அரசு அதிகாரப்பூர்வ நடவடிக்கை அல்ல.`
          : lang === 'hi'
            ? `ज़रूर। मैं आपको ${topMatch.name.hi ?? topMatch.name.en} प्रक्रिया में मार्गदर्शन कर सकता हूँ। नीचे आपको पात्रता, आवश्यक दस्तावेज़ और रोडमैप मिलेगा। ध्यान दें — यह AI मार्गदर्शन है, आधिकारिक सरकारी कार्रवाई नहीं।`
            : `Sure. I can guide you through the ${topMatch.name.en} process. Below you'll find eligibility, required documents, and the step-by-step roadmap sourced from the verified knowledge base. Remember — this is AI Guidance, not an Official Government Action; you'll still submit on the official portal.`
    } else {
      reply =
        lang === 'ta'
          ? `வணக்கம்! நான் உங்கள் சிவிக்ப்ளோ AI பொது அரட்டை பாட். நீங்கள் என்னிடம் எந்த கேள்வியையும் கேட்கலாம் — பொது அறிவு, அன்றாட கேள்விகள் அல்லது அரசு சேவைகள் மற்றும் திட்டங்கள். நான் உங்களுக்கு எவ்வாறு உதவ முடியும்?`
          : lang === 'hi'
            ? `नमस्ते! मैं आपका सिविकफ्लो AI चैटबॉट हूँ। आप मुझसे कोई भी प्रश्न पूछ सकते हैं — सामान्य ज्ञान, विज्ञान, दैनिक मार्गदर्शन या सरकारी योजनाओं और सेवाओं के बारे में। मैं आपकी कैसे सहायता कर सकता हूँ?`
            : `Hello! I am your CivicFlow AI Chatbot. You can ask me any question — from general knowledge, explanations, writing, and advice to step-by-step guidance on Indian government services, welfare schemes, and documentation. How can I help you today?`
    }
  }

  // Persist conversation to Neon PostgreSQL
  await query(
    `INSERT INTO chat_messages (user_id, session_id, role, text, matched_service_id)
     VALUES ($1, $2, 'user', $3, $4), ($1, $2, 'assistant', $5, $4)`,
    [req.userId ?? null, req.userId ? null : req.sessionId, text, topMatch?.id || null, reply],
  )

  res.json({
    reply,
    matchedService: topMatch,
    provider,
    model: usedModel,
  })
}))
