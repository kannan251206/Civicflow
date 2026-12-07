/**
 * Google Gemini API integration for CivicFlow AI Chatbot.
 * Uses Google AI Studio free tier (generativelanguage.googleapis.com).
 */

export async function callGemini({ apiKey, model, messages, systemPrompt }) {
  const key = (apiKey || process.env.GEMINI_API_KEY || process.env.LLM_API_KEY || '').trim()
  if (!key) {
    return null
  }

  const selectedModel = model || process.env.GEMINI_MODEL || 'gemini-2.5-flash'
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${encodeURIComponent(key)}`

  // Format conversation history for Gemini API
  // Gemini expects roles: "user" and "model" (instead of "assistant")
  const contents = []

  for (const m of messages) {
    if (!m || (!m.content && !m.text)) continue
    const role = m.role === 'assistant' || m.role === 'model' ? 'model' : 'user'
    const text = String(m.content || m.text || '').trim()
    if (!text) continue

    // Ensure valid alternation for Gemini
    const last = contents[contents.length - 1]
    if (last && last.role === role) {
      last.parts[0].text += `\n\n${text}`
    } else {
      contents.push({
        role,
        parts: [{ text }],
      })
    }
  }

  // Ensure there is at least one user message
  if (contents.length === 0 || contents[0].role !== 'user') {
    if (contents.length > 0 && contents[0].role === 'model') {
      contents.shift()
    }
  }

  if (contents.length === 0) {
    throw new Error('At least one user message is required')
  }

  const bodyPayload = {
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024,
    },
  }

  if (systemPrompt) {
    bodyPayload.system_instruction = {
      parts: [{ text: systemPrompt }],
    }
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(bodyPayload),
  })

  const data = await response.json()

  if (!response.ok) {
    const errorMsg = data?.error?.message || `Gemini API error (status ${response.status})`
    const error = new Error(errorMsg)
    error.status = response.status
    error.code = data?.error?.code
    throw error
  }

  const candidate = data?.candidates?.[0]
  const replyText = candidate?.content?.parts?.[0]?.text || ''

  return {
    text: replyText,
    model: selectedModel,
    usage: data?.usageMetadata,
  }
}

/**
 * Quick validation helper to test if a Gemini API key is valid.
 */
export async function verifyGeminiKey(apiKey) {
  const key = (apiKey || '').trim()
  if (!key) return { valid: false, error: 'API key is empty' }

  try {
    const selectedModel = process.env.GEMINI_MODEL || 'gemini-2.5-flash'
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${encodeURIComponent(key)}`
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
        generationConfig: { maxOutputTokens: 5 },
      }),
    })

    const data = await response.json()
    if (!response.ok) {
      return { valid: false, error: data?.error?.message || `Validation failed (${response.status})` }
    }
    return { valid: true, model: selectedModel }
  } catch (err) {
    return { valid: false, error: err.message }
  }
}
