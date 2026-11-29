import { Router } from 'express'
import { z } from 'zod'
import jwt from 'jsonwebtoken'
import { ApiError } from '../middleware/errorHandler.js'
import { classifyQuery } from '../rag/classify.js'
import { callAnthropic, verifyAnthropicKey } from '../rag/anthropic.js'
import { query } from '../db/pool.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const chatRouter = Router()

// Optional auth middleware — identifies user if token is present, otherwise falls back to guest
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization
  if (header?.startsWith('Bearer ')) {
    try {
      const token = header.slice('Bearer '.length)
      const payload = jwt.verify(token, process.env.JWT_SECRET ?? 'civicflow-secret-jwt-key-for-local-development-2026')
      req.userId = payload.sub
    } catch {
      // invalid token — continue as guest
    }
  }
  if (!req.userId) req.userId = 'guest-citizen'
  next()
}

chatRouter.use(optionalAuth)

/**
 * GET /api/chat/status
 * Returns server-side Anthropic configuration status.
 */
chatRouter.get('/status', (req, res) => {
  res.json({
    hasServerKey: Boolean(process.env.ANTHROPIC_API_KEY),
    defaultModel: process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022',
  })
})

/**
 * POST /api/chat/verify-key
 * Tests an Anthropic API Key for validity.
 */
chatRouter.post('/verify-key', asyncHandler(async (req, res) => {
  const { apiKey } = req.body
  if (!apiKey) throw new ApiError(400, 'API key is required')
  const result = await verifyAnthropicKey(apiKey)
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
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })
    )
    .optional(),
})

/**
 * POST /api/chat
 * Generates an AI Assistant response powered by Anthropic Claude (or knowledge-base fallback).
 */
chatRouter.post('/', asyncHandler(async (req, res) => {
  const parsed = messageSchema.safeParse(req.body)
  if (!parsed.success) throw new ApiError(400, 'A non-empty "text" field is required')
  const { text, lang, apiKey, model, history } = parsed.data

  const clientApiKey = apiKey || req.headers['x-api-key']
  const effectiveApiKey = clientApiKey || process.env.ANTHROPIC_API_KEY

  const [topMatch] = classifyQuery(text)

  // Language display name
  const langNames = { en: 'English', ta: 'Tamil (தமிழ்)', hi: 'Hindi (हिन्दी)' }
  const langName = langNames[lang] || 'English'

  // Context from verified CivicFlow knowledge base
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

  // System prompt enforcing legal framing and accurate grounding
  const systemPrompt = `You are CivicFlow AI, an intelligent, empathetic civic tech navigator assisting Indian citizens with government procedures, public services, schemes, documentation, and administrative guidance in ${langName}.

CORE PRINCIPLES:
1. Always maintain the mandatory legal framing: "AI Guidance, not Official Government Action — citizens always apply and pay on official government portals."
2. Provide concise, well-structured, step-by-step guidance. Use markdown bullet points for readability.
3. Be specific about required documents, official websites, eligibility criteria, and common mistakes.
4. When relevant, reference the official government portals directly.
5. If the citizen asks in ${langName}, reply naturally and fluently in ${langName}.

${serviceContext ? `Use this official reference knowledge to ground your response:\n${serviceContext}` : ''}`

  let reply = ''
  let provider = 'knowledge-base'
  let usedModel = 'rule-based'

  // If Anthropic API key is available, call Claude API
  if (effectiveApiKey) {
    try {
      const messagesPayload = []
      if (Array.isArray(history) && history.length > 0) {
        // Include up to 6 recent conversation turns
        for (const item of history.slice(-6)) {
          if (item.content) {
            messagesPayload.push({ role: item.role, content: item.content })
          }
        }
      }
      // Add current message
      messagesPayload.push({ role: 'user', content: text })

      const result = await callAnthropic({
        apiKey: effectiveApiKey,
        model,
        messages: messagesPayload,
        systemPrompt,
      })

      if (result?.text) {
        reply = result.text
        provider = 'anthropic'
        usedModel = result.model
      }
    } catch (err) {
      console.error('[Chat] Anthropic API failed:', err.message)
      // If client provided a key and it failed, forward the specific error
      if (clientApiKey) {
        throw new ApiError(err.status || 400, `Anthropic API error: ${err.message}`)
      }
      // If server key failed, fall back gracefully
    }
  }

  // Fallback to built-in knowledge base if Claude was not invoked or unavailable
  if (!reply) {
    reply =
      lang === 'ta'
        ? `சரி. நான் உங்களுக்கு ${topMatch.name.ta} செயல்முறையில் வழிகாட்ட முடியும். கீழே தகுதி, தேவையான ஆவணங்கள் மற்றும் படிகளைக் காணலாம். இது AI வழிகாட்டுதல் — அரசு அதிகாரப்பூர்வ நடவடிக்கை அல்ல.`
        : lang === 'hi'
          ? `ज़रूर। मैं आपको ${topMatch.name.hi ?? topMatch.name.en} प्रक्रिया में मार्गदर्शन कर सकता हूँ। नीचे आपको पात्रता, आवश्यक दस्तावेज़ और रोडमैप मिलेगा। ध्यान दें — यह AI मार्गदर्शन है, आधिकारिक सरकारी कार्रवाई नहीं।`
          : `Sure. I can guide you through the ${topMatch.name.en} process. Below you'll find eligibility, required documents, and the step-by-step roadmap sourced from the verified knowledge base. Remember — this is AI Guidance, not an Official Government Action; you'll still submit on the official portal.`
  }

  // Attempt to persist to database if available
  try {
    await query(
      `INSERT INTO chat_messages (user_id, role, text, matched_service_id) VALUES ($1, 'user', $2, $3), ($1, 'assistant', $4, $3)`,
      [req.userId, text, topMatch?.id, reply],
    )
  } catch {
    // Database optional in local mode
  }

  res.json({
    reply,
    matchedService: topMatch,
    provider,
    model: usedModel,
  })
}))
