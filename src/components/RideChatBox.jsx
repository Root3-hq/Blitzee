import { useEffect, useRef, useState } from 'react'
import { Check, Copy, MessageCircle, Phone, Send } from 'lucide-react'
import {
  describeApiError,
  fetchRideContacts,
  fetchRideMessages,
  sendRideMessage,
  subscribeRideContacts,
  subscribeRideMessages,
  upsertRideContact,
} from '../lib/api.js'

const QUICK_REPLIES = {
  rider: ["I'm at the pickup", 'Waiting near the gate', 'Be there in 2 mins'],
  driver: ['On my way', 'Reached pickup point', '2 mins away in traffic'],
}

function formatDialPhone(raw) {
  const digits = String(raw ?? '').replace(/[^\d+]/g, '')
  if (!digits) return ''
  if (digits.startsWith('+')) return digits
  if (digits.length === 10) return `+91${digits}`
  return `+${digits}`
}

export default function RideChatBox({
  rideId,
  role,
  senderName,
  myPhone,
  otherPartyLabel,
}) {
  const [messages, setMessages] = useState([])
  const [otherPhone, setOtherPhone] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const bottomRef = useRef(null)

  const otherRole = role === 'driver' ? 'rider' : 'driver'

  // Publish own phone & subscribe to the other party's phone for direct calling
  useEffect(() => {
    if (!rideId) return undefined
    let cancelled = false

    if (myPhone) {
      upsertRideContact(rideId, role, myPhone).catch(() => {})
    }

    fetchRideContacts(rideId)
      .then((rows) => {
        if (cancelled) return
        const match = (rows ?? []).find((row) => row.role === otherRole)
        setOtherPhone(match?.phone ?? '')
      })
      .catch(() => {})

    const unsubscribe = subscribeRideContacts(rideId, (row) => {
      if (row.role === otherRole && row.phone) {
        setOtherPhone(row.phone)
      }
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [rideId, role, otherRole, myPhone])

  // Load chat history & listen for live messages
  useEffect(() => {
    if (!rideId) return undefined
    let cancelled = false

    fetchRideMessages(rideId)
      .then((rows) => {
        if (!cancelled) setMessages(rows ?? [])
      })
      .catch((err) => {
        if (!cancelled) setError(describeApiError(err))
      })

    const unsubscribe = subscribeRideMessages(rideId, (incoming) => {
      setMessages((prev) =>
        prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
      )
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [rideId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function handleSend(rawText) {
    const content = (rawText ?? text).trim()
    if (!content || sending) return
    setSending(true)
    setError('')
    try {
      const inserted = await sendRideMessage({
        rideId,
        senderRole: role,
        senderName,
        body: content,
      })
      if (inserted) {
        setMessages((prev) =>
          prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted],
        )
      }
      if (rawText === undefined) setText('')
    } catch (err) {
      setError(describeApiError(err))
    } finally {
      setSending(false)
    }
  }

  function handleCopyPhone() {
    if (!dialPhone) return
    navigator.clipboard?.writeText(dialPhone)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const dialPhone = formatDialPhone(otherPhone)
  const chips = QUICK_REPLIES[role] ?? QUICK_REPLIES.rider

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900">
            Chat & Call {otherPartyLabel}
          </h3>
        </div>

        {dialPhone ? (
          <div className="flex items-center gap-1.5">
            <a
              href={`tel:${dialPhone}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call {otherPartyLabel}
            </a>
            <button
              type="button"
              onClick={handleCopyPhone}
              title={`Copy ${dialPhone}`}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : dialPhone}
            </button>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            Phone available once {otherPartyLabel.toLowerCase()} opens ride
          </span>
        )}
      </div>

      <div className="flex max-h-52 flex-col gap-2 overflow-y-auto rounded-xl bg-slate-50 p-3">
        {messages.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            No messages yet. Send a quick update below.
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender_role === role
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs ${
                    isMine
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <p className="leading-relaxed">{msg.body}</p>
                </div>
                <span className="mt-0.5 px-1 text-[10px] text-slate-400">
                  {isMine ? 'You' : msg.sender_name || otherPartyLabel}
                </span>
              </div>
            )
          })
        )}
        <div ref={bottomRef} />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={sending}
            onClick={() => handleSend(chip)}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          handleSend()
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={`Message ${otherPartyLabel.toLowerCase()}...`}
          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-slate-900"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          Send
        </button>
      </form>

      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  )
}