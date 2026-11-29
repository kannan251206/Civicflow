import { useEffect, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import {
  Send,
  Bot,
  User as UserIcon,
  Info,
  ExternalLink,
  Key,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Sparkles,
  Settings,
  ChevronDown,
  ChevronUp,
  Loader2,
  Trash2,
  RotateCcw,
} from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { ServiceLogo } from '@/components/ui/ServiceLogo'
import { useLanguage } from '@/context/LanguageContext'
import { getAssistantReply } from '@/lib/mockAssistant'
import { findServiceById } from '@/data/services'

const STORAGE_KEY_ANTHROPIC = 'civicflow_anthropic_api_key'
const STORAGE_KEY_MODEL = 'civicflow_anthropic_model'

const CLAUDE_MODELS = [
  { id: 'claude-3-5-sonnet-20241022', name: 'Claude 3.5 Sonnet (Recommended)', tag: 'Best Intelligence' },
  { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku', tag: 'Fastest' },
  { id: 'claude-3-opus-20240229', name: 'Claude 3 Opus', tag: 'Deep Reasoning' },
]

function ServiceMiniCard({ service }) {
  const { tb, t } = useLanguage()
  return (
    <Card className="mt-2 max-w-lg" padded>
      <div className="mb-2 flex items-center gap-3">
        <ServiceLogo serviceId={service.id} portalName={service.portalName} size="sm" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-ink line-clamp-1">{tb(service.name)}</p>
          <Badge tone="brand" className="text-[10px] py-0 px-1.5">{service.portalName}</Badge>
        </div>
      </div>
      <p className="mb-3 text-sm text-ink-soft">{tb(service.description)}</p>
      <div className="mb-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t('eligibility')}</p>
          <ul className="space-y-1 text-ink-soft">
            {service.eligibility.slice(0, 2).map((e, i) => (
              <li key={i}>• {tb(e)}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t('required_documents')}</p>
          <ul className="space-y-1 text-ink-soft">
            {service.documents.slice(0, 3).map((d, i) => (
              <li key={i}>• {tb(d)}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-xs">
        <a
          href={service.officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-mono font-medium text-brand-600 hover:underline"
        >
          {service.portalName} ({service.officialUrl.replace('https://', '')}) <ExternalLink size={12} />
        </a>
        <Link to={`/app/services/${service.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-600">
          View Roadmap <ExternalLink size={12} />
        </Link>
      </div>
    </Card>
  )
}

export function AIAssistantPage() {
  const { lang } = useLanguage()
  const [params] = useSearchParams()

  // ── Anthropic API Key State ────────────────────────────────────────────────
  const [apiKey, setApiKey] = useState(() => localStorage.getItem(STORAGE_KEY_ANTHROPIC) || '')
  const [tempKey, setTempKey] = useState(() => localStorage.getItem(STORAGE_KEY_ANTHROPIC) || '')
  const [selectedModel, setSelectedModel] = useState(
    () => localStorage.getItem(STORAGE_KEY_MODEL) || 'claude-3-5-sonnet-20241022'
  )
  const [showConfig, setShowConfig] = useState(false)
  const [showKeyText, setShowKeyText] = useState(false)
  const [keyStatus, setKeyStatus] = useState(null) // { type: 'success' | 'error' | 'loading', msg: string }
  const [serverHasKey, setServerHasKey] = useState(false)

  // ── Chat State ─────────────────────────────────────────────────────────────
  const [messages, setMessages] = useState([
    {
      id: 'm0',
      role: 'assistant',
      text: 'Sure! I can guide you through Indian government services, documentation, schemes, and eligibility. Try asking: "How do I get an income certificate?" or "What documents are needed for a new PAN card?"',
      provider: 'knowledge-base',
      timestamp: new Date().toISOString(),
    },
  ])
  const [input, setInput] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const bottomRef = useRef(null)

  // Check if server already has an Anthropic key configured via .env
  useEffect(() => {
    fetch('/api/chat/status')
      .then((res) => res.json())
      .then((data) => {
        if (data?.hasServerKey) setServerHasKey(true)
      })
      .catch(() => {
        // Backend optional
      })
  }, [])

  // Save Key to localStorage
  const handleSaveKey = () => {
    const trimmed = tempKey.trim()
    if (!trimmed) {
      setKeyStatus({ type: 'error', msg: 'Please enter a valid Anthropic API key' })
      return
    }
    if (!trimmed.startsWith('sk-ant-')) {
      setKeyStatus({
        type: 'error',
        msg: 'Anthropic keys typically begin with "sk-ant-". Please check the key.',
      })
    }
    localStorage.setItem(STORAGE_KEY_ANTHROPIC, trimmed)
    localStorage.setItem(STORAGE_KEY_MODEL, selectedModel)
    setApiKey(trimmed)
    setKeyStatus({ type: 'success', msg: 'Anthropic API Key saved successfully!' })
    setTimeout(() => setKeyStatus(null), 3000)
  }

  // Clear Key
  const handleClearKey = () => {
    localStorage.removeItem(STORAGE_KEY_ANTHROPIC)
    setApiKey('')
    setTempKey('')
    setKeyStatus({ type: 'success', msg: 'API Key removed. Switched to offline knowledge base.' })
    setTimeout(() => setKeyStatus(null), 2500)
  }

  // Clear Chat History
  const handleClearChat = () => {
    setMessages([
      {
        id: 'm0',
        role: 'assistant',
        text: 'Sure! I can guide you through Indian government services, documentation, schemes, and eligibility. Try asking: "How do I get an income certificate?" or "What documents are needed for a new PAN card?"',
        provider: 'knowledge-base',
        timestamp: new Date().toISOString(),
      },
    ])
  }

  // Test Key via Backend /api/chat/verify-key
  const handleTestKey = async () => {
    const keyToTest = tempKey.trim() || apiKey
    if (!keyToTest) {
      setKeyStatus({ type: 'error', msg: 'Enter an API key to test' })
      return
    }

    setKeyStatus({ type: 'loading', msg: 'Validating key with Anthropic...' })
    try {
      const res = await fetch('/api/chat/verify-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: keyToTest }),
      })
      const data = await res.json()
      if (data.valid) {
        setKeyStatus({
          type: 'success',
          msg: `✓ Key verified! Successfully connected to Anthropic Claude (${data.model}).`,
        })
      } else {
        setKeyStatus({
          type: 'error',
          msg: `Verification failed: ${data.error || 'Invalid API key'}`,
        })
      }
    } catch (e) {
      setKeyStatus({
        type: 'error',
        msg: `Could not reach server to test key: ${e.message}`,
      })
    }
  }

  // Send Chat Message
  const send = async (text) => {
    if (!text.trim() || isGenerating) return

    const userMsg = {
      id: crypto.randomUUID(),
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setIsGenerating(true)

    // Call backend /api/chat
    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.text,
      }))

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'x-api-key': apiKey } : {}),
        },
        body: JSON.stringify({
          text,
          lang,
          apiKey: apiKey || undefined,
          model: selectedModel,
          history,
        }),
      })

      if (res.ok) {
        const data = await res.json()
        const assistantMsg = {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: data.reply,
          serviceCardId: data.matchedService?.id,
          provider: data.provider || (apiKey ? 'anthropic' : 'knowledge-base'),
          model: data.model,
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, assistantMsg])
      } else {
        // Clean seamless fallback without adding error banners
        const fallback = getAssistantReply(text, lang)
        const fallbackMsg = {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: fallback.text,
          serviceCardId: fallback.matchedService?.id,
          provider: 'knowledge-base',
          timestamp: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, fallbackMsg])
      }
    } catch {
      // Offline fallback
      const reply = getAssistantReply(text, lang)
      const assistantMsg = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: reply.text,
        serviceCardId: reply.matchedService?.id,
        provider: 'knowledge-base',
        timestamp: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } finally {
      setIsGenerating(false)
    }
  }

  useEffect(() => {
    const initial = params.get('q')
    if (initial) send(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isGenerating])

  const isAnthropicActive = Boolean(apiKey || serverHasKey)

  return (
    <div className="mx-auto flex h-[calc(100vh-7rem)] max-w-3xl flex-col">
      {/* ── Top Bar: Title & Anthropic API Key Space ───────────────────────────── */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-500 text-white shadow-xs">
            <Bot size={18} />
          </span>
          <div>
            <h1 className="font-display text-base font-bold text-ink">CivicFlow AI Assistant</h1>
            <p className="text-[11px] text-ink-soft">Procedural Guidance & Government Roadmap</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Clear Chat Button */}
          <button
            type="button"
            onClick={handleClearChat}
            className="focus-ring inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink hover:bg-canvas transition-colors"
            title="Clear current chat"
          >
            <RotateCcw size={13} />
            <span className="hidden sm:inline">Clear Chat</span>
          </button>

          {/* API Key Status Pill / Toggle Button */}
          <button
            type="button"
            onClick={() => setShowConfig(!showConfig)}
            className={`focus-ring inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
              isAnthropicActive
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100'
                : 'border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
            }`}
          >
            {isAnthropicActive ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <Sparkles size={13} className="text-emerald-600" />
                <span>Claude Active</span>
              </>
            ) : (
              <>
                <Key size={13} className="text-brand-600" />
                <span>Setup Anthropic API Key</span>
              </>
            )}
            {showConfig ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* ── Expandable Anthropic API Configuration Drawer ─────────────────────── */}
      {showConfig && (
        <div className="mb-4 rounded-2xl border border-brand-200 bg-surface p-4 shadow-sm animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#d97706]/10 text-[#d97706]">
                <Key size={15} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  Anthropic Claude API Key
                  {isAnthropicActive && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      Connected
                    </span>
                  )}
                </h2>
                <p className="text-xs text-ink-soft">
                  Provide your Claude API key to empower responses with live LLM intelligence.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="text-xs text-ink-soft hover:text-ink font-medium"
            >
              ✕ Close
            </button>
          </div>

          <div className="mt-3 space-y-3">
            {/* Input Row */}
            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                API Key
              </label>
              <div className="relative">
                <input
                  type={showKeyText ? 'text' : 'password'}
                  value={tempKey}
                  onChange={(e) => setTempKey(e.target.value)}
                  placeholder="sk-ant-api03-..."
                  className="focus-ring w-full rounded-xl border border-line bg-canvas py-2 pl-3 pr-10 font-mono text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyText(!showKeyText)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink"
                  title={showKeyText ? 'Hide Key' : 'Show Key'}
                >
                  {showKeyText ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {/* Model Selection */}
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Claude Model
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="focus-ring w-full rounded-xl border border-line bg-canvas py-2 px-3 text-xs text-ink"
                >
                  {CLAUDE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-end">
                <p className="text-[11px] text-ink-soft leading-tight">
                  Keys are stored locally in your browser. Get your API key from the{' '}
                  <a
                    href="https://console.anthropic.com/settings/keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-brand-600 hover:underline inline-flex items-center gap-0.5"
                  >
                    Anthropic Console <ExternalLink size={10} />
                  </a>.
                </p>
              </div>
            </div>

            {/* Status Feedback */}
            {keyStatus && (
              <div
                className={`flex items-center gap-2 rounded-xl p-2.5 text-xs font-medium ${
                  keyStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : keyStatus.type === 'error'
                    ? 'bg-red-50 text-red-800 border border-red-200'
                    : 'bg-brand-50 text-brand-800 border border-brand-200'
                }`}
              >
                {keyStatus.type === 'loading' && <Loader2 size={13} className="animate-spin shrink-0" />}
                {keyStatus.type === 'success' && <Check size={13} className="shrink-0 text-emerald-600" />}
                {keyStatus.type === 'error' && <AlertCircle size={13} className="shrink-0 text-red-600" />}
                <span>{keyStatus.msg}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/60">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-600 transition-colors shadow-xs"
                >
                  <Check size={13} /> Save Key
                </button>
                <button
                  type="button"
                  onClick={handleTestKey}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-surface transition-colors"
                >
                  Test Connection
                </button>
              </div>

              {apiKey && (
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="focus-ring inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1"
                >
                  <Trash2 size={12} /> Remove Key
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Legal Disclaimer Banner ───────────────────────────────────────────── */}
      <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-2 text-xs text-brand-700">
        <div className="flex items-center gap-2">
          <Info size={14} className="shrink-0" />
          <span>AI Guidance, not Official Government Action — this assistant helps you prepare; you always apply on the official portal.</span>
        </div>
        {isAnthropicActive && (
          <span className="shrink-0 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            Anthropic Powered
          </span>
        )}
      </div>

      {/* ── Messages Chat History ─────────────────────────────────────────────── */}
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                m.role === 'user' ? 'bg-canvas text-ink-soft' : 'bg-gradient-to-br from-brand-500 to-teal-400 text-white'
              }`}
            >
              {m.role === 'user' ? <UserIcon size={15} /> : <Bot size={15} />}
            </span>
            <div className={`max-w-[85%] ${m.role === 'user' ? 'text-right' : ''}`}>
              <div
                className={`inline-block rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-brand-500 text-white'
                    : m.isError
                    ? 'bg-amber-50 text-amber-900 border border-amber-200'
                    : 'bg-surface text-ink border border-line/60 shadow-xs'
                }`}
              >
                {m.text}
              </div>

              {/* Provider Badge */}
              {m.role === 'assistant' && !m.isError && (
                <div className="mt-1 flex items-center gap-1.5 text-[10px] text-ink-soft">
                  {m.provider === 'anthropic' ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                      <Sparkles size={10} /> Claude 3.5 Sonnet
                    </span>
                  ) : (
                    <span>📚 Verified Knowledge Base</span>
                  )}
                </div>
              )}

              {/* Interactive Service Card */}
              {m.serviceCardId && findServiceById(m.serviceCardId) && (
                <ServiceMiniCard service={findServiceById(m.serviceCardId)} />
              )}
            </div>
          </div>
        ))}

        {/* Thinking Indicator */}
        {isGenerating && (
          <div className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-teal-400 text-white animate-pulse">
              <Bot size={15} />
            </span>
            <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-xs text-ink-soft shadow-xs">
              <Loader2 size={14} className="animate-spin text-brand-500" />
              <span>
                {isAnthropicActive ? 'Claude is generating verified guidance…' : 'Searching knowledge base…'}
              </span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* ── Quick Starter Pills ───────────────────────────────────────────────── */}
      <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none">
        <span className="text-[11px] text-ink-soft shrink-0">Try:</span>
        {[
          'How do I apply for an Income Certificate?',
          'What documents are required for a PAN Card?',
          'How to register a small business on Udyam?',
          'Report online financial cyber fraud',
        ].map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => send(prompt)}
            className="shrink-0 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-soft hover:border-brand-300 hover:text-brand-600 transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* ── Input Box ─────────────────────────────────────────────────────────── */}
      <div className="mt-2 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && send(input)}
          disabled={isGenerating}
          placeholder="Describe what you need — e.g. How do I apply for a community certificate?"
          className="focus-ring w-full rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink disabled:opacity-50"
        />
        <button
          onClick={() => send(input)}
          disabled={isGenerating || !input.trim()}
          className="focus-ring flex items-center justify-center rounded-xl bg-brand-500 px-4 text-white hover:bg-brand-600 disabled:opacity-50 transition-colors shadow-xs"
        >
          {isGenerating ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </button>
      </div>
    </div>
  )
}
