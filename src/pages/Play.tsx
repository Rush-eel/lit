import { Lock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router'
import { useSettings, useToday } from '../api/hooks'
import { DuneScene } from '../components/Dunes'
import { Button, ErrorNote, linkButton, Loading } from '../components/ui'
import { plural } from '../lib/journey'
import { GOAL, makeQuestion, readBest, saveBest, SECONDS } from '../lib/sprint'
import { challengeOpen } from '../lib/tasks'

/** The daily challenge. It opens when today's list is finished. */
export function Play() {
  const settings = useSettings()
  const connected = !!settings.data?.leetcode_username
  const today = useToday(connected)
  // A background refresh must not end a round, so once started it stays open.
  const [started, setStarted] = useState(false)
  if (started || (connected && today.data && challengeOpen(today.data.tasks)))
    return <Sprint onStart={() => setStarted(true)} />
  if (settings.isError || today.isError)
    return (
      <div className="p-4 md:p-6">
        <ErrorNote error={settings.error ?? today.error} retry={() => { settings.refetch(); today.refetch() }} />
      </div>
    )
  if (!settings.data || !today.data) return <Loading />
  const left = today.data.tasks.filter((t) => t.status === 'todo').length
  return (
    <div className="flex flex-1 flex-col">
      <DuneScene day={0} week={0}>
        <div className="min-h-72 px-4 pt-5 md:px-8 md:pt-7">
          <h1 className="text-4xl leading-none md:text-6xl">Mental math sprint</h1>
          <p className="mt-3 flex items-center gap-2">
            <Lock aria-hidden className="size-4" />
            {left > 0 ? `Finish ${plural(left, 'task')} to unlock it.` : 'Finish a task to unlock it.'}
          </p>
        </div>
      </DuneScene>
      <div className="flex-1 bg-surface px-4 py-6 md:px-8">
        <Link to={connected ? '/today' : '/settings'} className={linkButton}>
          {connected ? 'Go to today' : 'Connect LeetCode first'}
        </Link>
      </div>
    </div>
  )
}

type Phase = 'ready' | 'running' | 'over'

function Sprint({ onStart }: { onStart: () => void }) {
  const [phase, setPhase] = useState<Phase>('ready')
  const [score, setScore] = useState(0)
  const [question, setQuestion] = useState(() => makeQuestion(0))
  const [typed, setTyped] = useState('')
  const [endsAt, setEndsAt] = useState(0)
  const [left, setLeft] = useState(SECONDS)
  const [best, setBest] = useState(readBest)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (phase !== 'running') return
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setLeft(s)
      if (s === 0) setPhase('over')
    }, 100)
    return () => clearInterval(timer)
  }, [phase, endsAt])

  useEffect(() => {
    if (phase === 'over' && score > readBest()) saveBest(score)
  }, [phase, score])

  function start() {
    // Drawn at once so the field can take focus inside the tap; phones only open the keyboard then.
    flushSync(() => {
      onStart()
      setBest(readBest())
      setScore(0)
      setTyped('')
      setQuestion(makeQuestion(0))
      setLeft(SECONDS)
      setEndsAt(Date.now() + SECONDS * 1000)
      setPhase('running')
    })
    input.current?.focus()
  }

  function type(value: string) {
    const digits = value.replace(/\D/g, '')
    if (Number(digits) !== question.answer || digits === '') return setTyped(digits)
    setScore(score + 1)
    setQuestion(makeQuestion(score + 1))
    setTyped('')
  }

  function pass() {
    setQuestion(makeQuestion(score))
    setTyped('')
    input.current?.focus()
  }

  return (
    <div className="flex flex-1 flex-col">
      <DuneScene day={score / GOAL} week={score / GOAL}>
        <div className="min-h-52 px-4 pt-5 md:min-h-80 md:px-8 md:pt-7">
          <h1 className="text-3xl leading-none md:text-5xl">
            {phase === 'over' ? result(score, best) : 'Mental math sprint'}
          </h1>
        </div>
      </DuneScene>
      <div className="flex-1 bg-surface px-4 py-6 md:px-8 md:py-8">
        {phase === 'running' ? (
          <div className="flex flex-wrap items-end gap-3">
            <dl className="flex w-full gap-6 text-sm text-muted">
              <div className="flex gap-1.5">
                <dt>Seconds left</dt>
                <dd role="timer" className="font-medium text-ink tabular-nums">{left}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Right answers</dt>
                <dd className="font-medium text-ink tabular-nums">{score}</dd>
              </div>
            </dl>
            <label className="min-w-0">
              <span className="block font-serif text-4xl tabular-nums md:text-5xl" aria-live="polite">{question.text}</span>
              <span className="sr-only">Your answer</span>
              <input
                ref={input}
                value={typed}
                onChange={(e) => type(e.target.value)}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                className="mt-4 h-14 w-48 rounded-md border border-line bg-bg px-4 font-serif text-3xl tabular-nums"
              />
            </label>
            <Button variant="ghost" className="min-h-14" onClick={pass}>
              Pass
            </Button>
          </div>
        ) : (
          <>
            <p className="max-w-prose">
              {phase === 'ready'
                ? `You have ${SECONDS} seconds. Type each answer and the next question comes by itself. They get harder as you go, and ${GOAL} right answers reach the oasis.`
                : `${plural(score, 'right answer')} in ${SECONDS} seconds. Your best is ${Math.max(best, score)}.`}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="primary" className="min-h-10 px-4" onClick={start}>
                {phase === 'ready' ? 'Start' : 'Play again'}
              </Button>
              {phase === 'over' && (
                <Link to="/" className="inline-flex min-h-10 items-center px-3 text-sm font-medium text-muted hover:text-ink">
                  Back home
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function result(score: number, best: number) {
  if (score >= GOAL) return 'You reached the oasis'
  if (score > best && best > 0) return 'A new best'
  return score > 0 ? 'Good walk' : 'The dunes will wait'
}
