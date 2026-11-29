/**
 * Anthropic Claude API integration for CivicFlow AI Assistant.
 * Supports Claude 3.5 Sonnet, Claude 3.5 Haiku, and Claude 3 Opus.
 */

export async function callAnthropic({ apiKey, model, messages, systemPrompt }) {
  const key = (apiKey || process.env.ANTHROPIC_API_KEY || '').trim()
  if (!key) {
    return null
  }

  const selectedModel = model || process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022'

  const formattedMessages = messages
    .filter((m) => m && (m.content || m.text))
    .map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || m.text || '').trim(),
    }))

  // Ensure there is at least one message and the first message is from the user
  if (formattedMessages.length === 0) {
    throw new Error('At least one user message is required')
  }

  // Ensure alternation of roles if needed
  const cleanedMessages = []
  for (let i = 0; i < formattedMessages.length; i++) {
    const cur = formattedMessages[i]
    if (cleanedMessages.length === 0 && cur.role !== 'user') {
      continue // Skip leading assistant messages
    }
    const prev = cleanedMessages[cleanedMessages.length - 1]
    if (prev && prev.role === cur.role) {
      // Merge consecutive messages from same role
      prev.content += `\n\n${cur.content}`
    } else {
      cleanedMessages.push({ ...cur })
    }
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: selectedModel,
      max_tokens: 1024,
      system: systemPrompt,
      messages: cleanedMessages,
    }),
  })

  const data = await response.json()

  if (!response.ok) {
    const errorMsg = data?.error?.message || `Anthropic API error (status ${response.status})`
    const error = new Error(errorMsg)
    error.status = response.status
    error.type = data?.error?.type || 'api_error'
    throw error
  }

  const replyText = data?.content?.[0]?.text || ''
  return {
    text: replyText,
    model: data.model || selectedModel,
    usage: data.usage,
  }
}

/**
 * Quick validation helper to test if an Anthropic API key is valid.
 */
export async function verifyAnthropicKey(apiKey) {
  const key = (apiKey || '').trim()
  if (!key) return { valid: false, error: 'API key is empty' }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-haiku-20241022',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Ping' }],
      }),
    })

    const data = await response.json()
    if (!response.ok) {
      return { valid: false, error: data?.error?.message || `Validation failed (${response.status})` }
    }
    return { valid: true, model: data.model }
  } catch (err) {
    return { valid: false, error: err.message }
  }
}
