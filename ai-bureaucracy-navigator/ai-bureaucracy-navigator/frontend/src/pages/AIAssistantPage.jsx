import { useEffect, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import {
  Send,
  Bot,
  User as UserIcon,
  Info,
  ExternalLink,
  RotateCcw,
  Loader2,
} from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { ServiceLogo } from '@/components/ui/ServiceLogo'
import { useLanguage } from '@/context/LanguageContext'
import { getAssistantReply } from '@/lib/mockAssistant'
import { apiRequest } from '@/lib/api'
import { findServiceById } from '@/data/services'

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

  const [messages, setMessages] = useState([
    {
      id: 'm0',
      role: 'assistant',
      text: 'Hello! I am your AI Chatbot. You can ask me anything — from general knowledge, explanations, and advice to step-by-step guidance on government services, schemes, and documentation.',
      timestamp: new Date().toISOString(),
    },
  ])
  const [input, setInput] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)
  const bottomRef = useRef(null)

  // Clear Chat History
  const handleClearChat = async () => {
    setMessages([
      {
        id: 'm0',
        role: 'assistant',
        text: 'Hello! I am your AI Chatbot. You can ask me anything — from general knowledge, explanations, and advice to step-by-step guidance on government services, schemes, and documentation.',
        timestamp: new Date().toISOString(),
      },
    ])
    try {
      await apiRequest('/chat/history', { method: 'DELETE' })
    } catch {
      // ignore if offline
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

    // Call backend API (backend uses Gemini + persists history to Neon DB)
    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.text,
      }))

      const data = await apiRequest('/chat', {
        method: 'POST',
        body: JSON.stringify({
          text,
          lang,
          history,
        }),
      })

      const assistantMsg = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: data.reply,
        serviceCardId: data.matchedService?.id,
        timestamp: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } catch {
      // Offline fallback
      const reply = getAssistantReply(text, lang)
      const assistantMsg = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: reply.text,
        serviceCardId: reply.matchedService?.id,
        timestamp: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, assistantMsg])
    } finally {
      setIsGenerating(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    const initial = params.get('q')

    apiRequest('/chat/history')
      .then((data) => {
        if (cancelled) return
        if (Array.isArray(data?.messages) && data.messages.length > 0) {
          setMessages((prev) => [prev[0], ...data.messages])
        }
        if (initial) send(initial)
      })
      .catch(() => {
        if (!cancelled && initial) send(initial)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isGenerating])

  return (
    <div className="mx-auto flex h-[calc(100dvh-6.25rem)] max-w-3xl flex-col">
      {/* ── Top Bar: Title & Clear Chat ─────────────────────────────────────── */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-500 text-white shadow-xs">
            <Bot size={18} />
          </span>
          <div>
            <h1 className="font-display text-base font-bold text-ink">CivicFlow AI Chatbot</h1>
            <p className="text-[11px] text-ink-soft">Ask any question — general knowledge, civic services & schemes</p>
          </div>
        </div>

        {/* Clear Chat Button */}
        <button
          type="button"
          onClick={handleClearChat}
          className="focus-ring inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink hover:bg-canvas transition-colors"
          title="Clear current chat"
        >
          <RotateCcw size={13} />
          <span>Clear Chat</span>
        </button>
      </div>

      {/* ── Legal Disclaimer Banner ───────────────────────────────────────────── */}
      <div className="mb-3 flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-2.5 text-xs text-brand-700">
        <Info size={14} className="shrink-0" />
        <span>Conversational AI Assistant — for official government services, always submit and verify on official government portals.</span>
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
                    : 'bg-surface text-ink border border-line/60 shadow-xs'
                }`}
              >
                {m.text}
              </div>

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
              <span>Thinking &amp; generating answer…</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* ── Quick Starter Pills ───────────────────────────────────────────────── */}
      <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none">
        <span className="text-[11px] text-ink-soft shrink-0">Try:</span>
        {[
          'What can you help me with?',
          'How do I apply for an Income Certificate?',
          'Explain quantum computing simply',
          'What documents are required for a PAN Card?',
          'Tips to start a small business in India',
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
          placeholder="Ask any question — general knowledge, explanations, government services, documents..."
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
