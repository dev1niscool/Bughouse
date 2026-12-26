import { useLayoutEffect, useRef, useState } from 'react'
import { Globe, LockKeyhole, MessageSquare, Send } from 'lucide-react'
import { seatsFor, team, type View, type Command } from './game/room'
import { Dialog } from './ui'

export function humanContact(v: View) {
  const you = v.you
  if (!you) return
  return seatsFor(v.options.players).find(
    (s) =>
      s !== you && v.seats[s] && !v.seats[s]?.bot && (v.options.players === 2 || team(s) === team(you)),
  )
}

function Unread() {
  return <span className="unread" role="img" aria-label="Unread messages" />
}

type Channel = 'chat' | 'allChat'

export function Chat({
  v,
  send,
  finished = false,
}: {
  v: View
  send: (c: Command) => boolean
  finished?: boolean
}) {
  const privateChat = !!humanContact(v)
  const direct = v.options.players === 2
  const audience = direct ? 'Opponent' : 'Team'
  const [channel, select] = useState<Channel>(privateChat ? 'chat' : 'allChat')
  const [open, setOpen] = useState(!finished)
  const everyone = channel === 'allChat'
  const all = v.everyone ?? []
  const lastPrivate = v.messages.at(-1)?.at
  const lastPublic = all.at(-1)?.at
  const [seenPrivate, readPrivate] = useState(lastPrivate)
  const [seenPublic, readPublic] = useState(finished ? lastPublic : undefined)
  const unreadPrivate = lastPrivate !== seenPrivate && v.messages.at(-1)?.from !== v.you
  const unreadPublic = lastPublic !== seenPublic
  // Drafts never cross audiences, including when a quick request arrives.
  const [drafts, edit] = useState({ chat: '', allChat: '' })
  const text = drafts[channel]
  const change = (value: string) => edit((before) => ({ ...before, [channel]: value }))
  const list = useRef<HTMLDivElement>(null)
  const newest = everyone ? lastPublic : lastPrivate
  useLayoutEffect(() => {
    if (!open) return
    if (everyone) readPublic(newest)
    else readPrivate(newest)
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [open, everyone, newest])

  const recipient = everyone ? 'everyone' : direct ? 'your opponent' : 'your partner'
  const contents = (
    <section className={'chat' + (everyone ? ' public-chat' : '')} aria-label="Chat">
      <div className="channels" role="group" aria-label="Choose who receives your messages">
        {privateChat && (
          <button
            type="button"
            aria-label={audience + ' chat'}
            aria-pressed={!everyone}
            title={direct ? 'Only you and your opponent' : 'Only you and your partner'}
            onClick={() => select('chat')}
          >
            <LockKeyhole size={14} />
            {audience}
            {unreadPrivate && <Unread />}
          </button>
        )}
        <button
          type="button"
          aria-label="Everyone chat"
          aria-pressed={everyone}
          title="All players and spectators"
          onClick={() => select('allChat')}
        >
          <Globe size={15} />
          Everyone{unreadPublic && <Unread />}
        </button>
        {!privateChat && <span className="chat-audience">Players &amp; spectators</span>}
      </div>
      <div
        className="messages"
        role="log"
        aria-label={everyone ? 'Everyone messages' : audience + ' messages'}
        ref={list}
      >
        {everyone ? (
          all.length ? (
            all.map((m, i) => (
              <p key={i}>
                {!m.from && <span className="spectator-badge">Spectator</span>}
                <strong>{m.from && v.you === m.from ? 'You' : m.name}</strong> {m.text}
              </p>
            ))
          ) : (
            <span>No messages yet.</span>
          )
        ) : v.messages.length ? (
          v.messages.map((m, i) => (
            <p key={i}>
              <strong>{v.you === m.from ? 'You' : v.seats[m.from]?.name}</strong> {m.text}
            </p>
          ))
        ) : (
          <span>
            {direct ? 'Only your opponent can read this chat.' : 'Only your partner can read this chat.'}
          </span>
        )}
      </div>
      {!everyone && !direct && !finished && (
        <div className="quick">
          {['Sit', 'Go', 'Trade', 'No trades'].map((t) => (
            <button onClick={() => send({ type: 'chat', round: v.round, text: t })} key={t}>
              {t}
            </button>
          ))}
        </div>
      )}
      {everyone && privateChat && (
        <div className="chat-audience">
          <Globe size={13} />
          All players and spectators
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim() && send({ type: channel, round: v.round, text })) change('')
        }}
      >
        <input
          maxLength={140}
          aria-label={'Message ' + recipient}
          placeholder={'Message ' + recipient.replace('your ', '') + '…'}
          autoComplete="off"
          value={text}
          onChange={(e) => change(e.target.value)}
        />
        <button disabled={!text.trim()} aria-label="Send message" title={'Send to ' + recipient}>
          <Send size={17} />
        </button>
      </form>
    </section>
  )
  if (!finished) return contents
  return (
    <>
      <button className="text-btn match-chat" aria-label="Match chat" onClick={() => setOpen(true)}>
        <MessageSquare />
        Chat{(unreadPrivate || unreadPublic) && <Unread />}
      </button>
      {open && (
        <Dialog title="Match chat" compact close={() => setOpen(false)}>
          {contents}
        </Dialog>
      )}
    </>
  )
}
