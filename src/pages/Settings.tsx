import { useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  useImportSolves, useLogout, useRefreshCatalog, useRegenerate, useSaveSettings, useSettings, useToday,
} from '../api/hooks'
import type { Settings as SettingsData, SyncRun } from '../api/types'
import { Button, ErrorNote, inputClass, Loading, PageHeader, selectClass } from '../components/ui'
import { timeAgo, weekStart } from '../lib/dates'
import {
  changesPlan, importLines, MAX_IMPORT_LINES, phase2BeforeContest, toForm, toPayload, usernameChanged, validate,
  WEEKDAYS, type FormErrors, type SettingsForm,
} from '../lib/settings'

export function Settings() {
  const settings = useSettings()
  const today = useToday(false)
  if (settings.isError || today.isError)
    return (
      <ErrorNote
        error={settings.error ?? today.error}
        retry={() => {
          settings.refetch()
          today.refetch()
        }}
      />
    )
  if (!settings.data || !today.data) return <Loading />
  return (
    <>
      <PageHeader title="Settings" />
      <div className="ruled flex-1 lg:grid-cols-[1.4fr_1fr]">
        <div className="px-4 py-4 md:px-6">
          <SettingsFormView saved={settings.data} today={today.data.date} lastSync={today.data.last_sync} />
        </div>
        <div className="divide-y divide-line *:px-4 *:py-4 md:*:px-6">
          <ImportSolves />
          <Maintenance />
        </div>
      </div>
    </>
  )
}

function browserZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

function zones(current: string): string[] {
  const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  return all.includes(current) ? all : [current, ...all]
}

function Field({
  label, hint, error, warning, children, id,
}: { label: string; hint?: ReactNode; error?: string; warning?: string; children: ReactNode; id: string }) {
  return (
    <div className="grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <label htmlFor={id} className="pt-2 text-sm font-medium">
        {label}
      </label>
      <div className="min-w-0 space-y-1.5">
        {children}
        {error && (
          <p id={`${id}-error`} role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {warning && (
          <p id={`${id}-warning`} className="text-sm">
            {warning}
          </p>
        )}
        {hint && (
          <p id={`${id}-hint`} className="text-sm text-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}

const describedBy = (id: string, ...parts: (string | false | undefined)[]) =>
  parts.filter(Boolean).map((p) => `${id}-${p}`).join(' ') || undefined

function SettingsFormView({ saved, today, lastSync }: { saved: SettingsData; today: string; lastSync: SyncRun | null }) {
  const [form, setForm] = useState<SettingsForm>(() => toForm(saved, browserZone()))
  const [errors, setErrors] = useState<FormErrors>({})
  const [result, setResult] = useState<{ before: SettingsData; after: SettingsData } | null>(null)
  const [checkingUser, setCheckingUser] = useState(false)
  const save = useSaveSettings()
  const regenerate = useRegenerate()
  const id = useId()
  const ids = { user: `${id}u`, contest: `${id}c`, phase2: `${id}p`, hours: `${id}h`, days: `${id}d`, tz: `${id}t` }

  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }

  // Errors about LeetCode (unknown user, LeetCode unreachable) belong to the username field.
  const serverError = save.isError ? save.error.message : undefined
  const usernameError = errors.username ?? (serverError?.includes('LeetCode') ? serverError : undefined)
  const generalError = serverError && !serverError.includes('LeetCode') ? serverError : undefined
  const warnPhase2 = phase2BeforeContest(form)

  function submit(e: FormEvent) {
    e.preventDefault()
    const found = validate(form)
    setErrors(found)
    if (Object.keys(found).length) return
    const payload = toPayload(form)
    const before = saved
    setCheckingUser(usernameChanged(before, payload))
    setResult(null)
    regenerate.reset()
    save.mutate(payload, { onSuccess: (after) => setResult({ before, after }) })
  }

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl">
        Plan settings
      </h2>
      <div className="divide-y divide-line border-b border-line">
        <Field
          id={ids.user}
          label="LeetCode username"
          error={usernameError}
          hint="Changing it checks the name on LeetCode and syncs your solved problems."
        >
          <input
            id={ids.user}
            className={inputClass}
            value={form.username}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-invalid={!!usernameError}
            aria-describedby={describedBy(ids.user, usernameError && 'error', 'hint')}
            onChange={(e) => {
              set('username', e.target.value)
              if (save.isError) save.reset()
            }}
          />
        </Field>
        <Field id={ids.contest} label="Contest date" hint="Leave blank if you haven’t picked one.">
          <input
            id={ids.contest}
            type="date"
            className={`${inputClass} sm:max-w-56`}
            value={form.contestDate}
            aria-describedby={describedBy(ids.contest, 'hint')}
            onChange={(e) => set('contestDate', e.target.value)}
          />
        </Field>
        <Field
          id={ids.phase2}
          label="Phase 2 starts"
          hint="Quant research prep. Leave blank to start the day after the contest."
          warning={warnPhase2 ? 'This is before the contest date, so contest prep would end early.' : undefined}
        >
          <input
            id={ids.phase2}
            type="date"
            className={`${inputClass} sm:max-w-56`}
            value={form.phase2Start}
            aria-describedby={describedBy(ids.phase2, warnPhase2 && 'warning', 'hint')}
            onChange={(e) => set('phase2Start', e.target.value)}
          />
        </Field>
        <Field id={ids.hours} label="Hours per week" error={errors.weeklyHours} hint="Between 0.5 and 80.">
          <input
            id={ids.hours}
            type="number"
            inputMode="decimal"
            min={0.5}
            max={80}
            step={0.5}
            className={`${inputClass} sm:max-w-32`}
            value={form.weeklyHours}
            aria-invalid={!!errors.weeklyHours}
            aria-describedby={describedBy(ids.hours, errors.weeklyHours && 'error', 'hint')}
            onChange={(e) => set('weeklyHours', e.target.value)}
          />
        </Field>
        <div className="grid gap-x-6 gap-y-1.5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <span id={ids.days} className="pt-2 text-sm font-medium">
            Study days
          </span>
          <div className="space-y-1.5">
            <div role="group" aria-labelledby={ids.days} className="flex gap-1">
              {WEEKDAYS.map((name, i) => {
                const day = i + 1
                const on = form.studyDays.includes(day)
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    aria-label={name}
                    onClick={() =>
                      set('studyDays', on ? form.studyDays.filter((d) => d !== day) : [...form.studyDays, day].sort((a, b) => a - b))
                    }
                    className={`min-h-10 min-w-0 flex-1 rounded-lg border text-sm transition-colors sm:w-12 sm:flex-none ${
                      on ? 'border-ink bg-ink font-medium text-bg' : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {name.slice(0, 3)}
                  </button>
                )
              })}
            </div>
            {errors.studyDays && (
              <p role="alert" className="text-sm text-danger">
                {errors.studyDays}
              </p>
            )}
          </div>
        </div>
        <Field id={ids.tz} label="Timezone" hint="Decides when your day starts." error={errors.timezone}>
          <select
            id={ids.tz}
            className={`${selectClass} w-full sm:w-auto sm:max-w-full`}
            value={form.timezone}
            aria-describedby={describedBy(ids.tz, 'hint')}
            onChange={(e) => set('timezone', e.target.value)}
          >
            {zones(form.timezone).map((z) => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" className="min-h-10 px-4" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
          <p role="status" className="text-sm text-muted">
            {save.isPending &&
              (checkingUser
                ? 'Checking the username on LeetCode and syncing your problems. This can take up to 15 seconds.'
                : 'Saving your settings.')}
            {result && !save.isPending && <SavedNote lastSync={lastSync} synced={usernameChanged(result.before, result.after)} />}
          </p>
        </div>
        {generalError && (
          <p role="alert" className="text-sm text-danger">
            Couldn’t save: {generalError}
          </p>
        )}
        {result && changesPlan(result.before, result.after) && (
          <div className="rounded-lg border border-line bg-surface p-4 text-sm">
            <p>
              This week’s plan was built with your old settings and won’t change by itself.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button
                onClick={() => regenerate.mutate(weekStart(today))}
                disabled={regenerate.isPending || regenerate.isSuccess}
                className="min-h-10"
              >
                {regenerate.isPending ? 'Regenerating…' : 'Regenerate this week’s plan'}
              </Button>
              <span role="status" className="text-muted">
                {regenerate.isSuccess && 'Done. This week’s plan now uses your new settings.'}
              </span>
            </div>
            {regenerate.isError && (
              <p role="alert" className="mt-2 text-danger">
                Couldn’t regenerate: {regenerate.error.message}
              </p>
            )}
          </div>
        )}
      </div>
    </form>
  )
}

function SavedNote({ lastSync, synced }: { lastSync: SyncRun | null; synced: boolean }) {
  if (!lastSync) return <>Saved.</>
  const when = timeAgo(lastSync.finished_at ?? lastSync.started_at)
  if (lastSync.status === 'error')
    return (
      <>
        Saved. <span className="text-danger">The last LeetCode sync failed ({when}): {lastSync.error}</span>
      </>
    )
  return <>Saved. {synced ? 'Synced with LeetCode' : 'Last LeetCode sync'} {when}.</>
}

function ImportSolves() {
  const [text, setText] = useState('')
  const imp = useImportSolves()
  const id = useId()
  const lines = importLines(text)
  const tooMany = lines.length > MAX_IMPORT_LINES

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!lines.length || tooMany) return
    imp.mutate(lines, { onSuccess: () => setText('') })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <h2 className="text-xl">Import solved problems</h2>
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-muted">
          For problems LeetCode doesn’t report, like ones solved long ago. One slug or problem link per line, up to{' '}
          {MAX_IMPORT_LINES.toLocaleString('en-US')}.
        </p>
      </div>
      <label htmlFor={id} className="sr-only">
        Problems to import
      </label>
      <textarea
        id={id}
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'two-sum\nhttps://leetcode.com/problems/valid-anagram/'}
        aria-describedby={`${id}-hint`}
        aria-invalid={tooMany}
        className={`${inputClass} py-2 font-mono text-sm sm:text-sm`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="min-h-10" disabled={!lines.length || tooMany || imp.isPending}>
          {imp.isPending ? 'Importing…' : 'Import'}
        </Button>
        <span role="status" className={`text-sm ${tooMany ? 'text-danger' : 'text-muted'}`}>
          {tooMany
            ? `${lines.length.toLocaleString('en-US')} lines. The limit is ${MAX_IMPORT_LINES.toLocaleString('en-US')}.`
            : imp.isPending
              ? 'Looking the problems up. Large lists can take a while.'
              : lines.length > 0 && `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`}
        </span>
      </div>
      {imp.isError && (
        <p role="alert" className="text-sm text-danger">
          Couldn’t import: {imp.error.message}
        </p>
      )}
      {imp.data && (
        <div role="status" className="text-sm">
          <p>
            Imported {imp.data.imported.length} {imp.data.imported.length === 1 ? 'problem' : 'problems'}.
          </p>
          {imp.data.unknown.length > 0 && (
            <>
              <p className="mt-2 text-muted">Not recognised ({imp.data.unknown.length}):</p>
              <ul className="mt-1 max-h-40 overflow-auto font-mono text-xs break-all">
                {imp.data.unknown.map((u, i) => (
                  <li key={`${i}-${u}`} className="py-0.5">
                    {u}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </form>
  )
}

function Maintenance() {
  const refresh = useRefreshCatalog()
  const logout = useLogout()
  return (
    <>
      <section className="space-y-3">
        <div>
          <h2 className="text-xl">Problem list</h2>
          <p className="mt-0.5 text-sm text-muted">
            lit keeps a copy of LeetCode’s problem list and refreshes it weekly. Refresh now if new problems are missing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button className="min-h-10" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
            {refresh.isPending ? 'Refreshing…' : 'Refresh problem list'}
          </Button>
          <span role="status" className="text-sm text-muted">
            {refresh.isPending && 'This can take a minute.'}
            {refresh.data && `Updated. ${refresh.data.problems.toLocaleString('en-US')} problems.`}
          </span>
        </div>
        {refresh.isError && (
          <p role="alert" className="text-sm text-danger">
            Couldn’t refresh: {refresh.error.message}
          </p>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="text-xl">Session</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button className="min-h-10" onClick={() => logout.mutate()} disabled={logout.isPending}>
            {logout.isPending ? 'Logging out…' : 'Log out'}
          </Button>
          {logout.isError && (
            <span role="alert" className="text-sm text-danger">
              Couldn’t log out: {logout.error.message}
            </span>
          )}
        </div>
      </section>
    </>
  )
}
