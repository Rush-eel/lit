import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react'

const VARIANTS = {
  primary: 'bg-ink text-bg hover:opacity-85',
  secondary: 'border border-line bg-surface hover:bg-sunken',
  ghost: 'text-muted hover:bg-sunken hover:text-ink',
  danger: 'text-danger hover:bg-sunken',
}

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  )
}

/** Icon-only button. `label` is its accessible name and tooltip. */
export function IconButton({
  label,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-9 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-ink disabled:opacity-50 ${className}`}
      {...props}
    />
  )
}

export const inputClass =
  'min-h-10 w-full rounded-md border border-line bg-surface px-3 text-base sm:text-sm placeholder:text-muted'

/** For <select>: sized to its content, with a properly inset arrow. */
export const selectClass =
  'select-arrow min-h-10 rounded-md border border-line bg-surface pr-8 pl-3 text-base sm:text-sm'

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-md border border-line bg-surface ${className}`}>{children}</section>
}

/** The ruled bar at the top of a page: full width, actions on the right. */
export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-3 md:px-6">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-3xl">{title}</h1>
        {sub && <p className="text-sm text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

/** A ruled strip of big numbers. */
export function Stats({ label, items }: { label: string; items: { label: string; value: ReactNode; note?: string }[] }) {
  return (
    <section className="border-b border-line">
      <h2 className="sr-only">{label}</h2>
      <dl className="ruled grid-cols-2 sm:grid-cols-4">
        {items.map((s) => (
          <div key={s.label} className="px-4 py-2.5 md:px-5">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="font-serif text-4xl leading-tight tabular-nums">
              {s.value}
              {s.note && <span className="ml-2 inline-block font-sans text-sm whitespace-nowrap text-muted">{s.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export const linkButton =
  'inline-flex min-h-10 items-center gap-1.5 rounded-md bg-ink px-4 text-sm font-medium text-bg hover:opacity-85'

/** The tinted heading strip on top of a section. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line bg-sunken px-4 py-2 md:px-5">
      <h2 className="text-xl">{children}</h2>
      {aside && <div className="shrink-0 text-sm text-muted">{aside}</div>}
    </div>
  )
}

export interface TabItem<T extends string> {
  id: T
  label: ReactNode
  color?: string
}

/** A tab strip. Render the active tab's content in an element with role="tabpanel" and id `${name}-panel`. */
export function Tabs<T extends string>({
  name,
  label,
  items,
  value,
  onChange,
}: {
  name: string
  label: string
  items: TabItem<T>[]
  value: T
  onChange: (id: T) => void
}) {
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = items.findIndex((t) => t.id === value)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: items.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = items[(to + items.length) % items.length]
    if (!next) return
    onChange(next.id)
    document.getElementById(`${name}-tab-${next.id}`)?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="flex overflow-x-auto border-b border-line bg-surface px-1 md:px-3"
    >
      {items.map((t) => {
        const on = t.id === value
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${name}-tab-${t.id}`}
            aria-selected={on}
            aria-controls={`${name}-panel`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`min-h-11 shrink-0 border-b-[3px] px-3 text-sm font-medium whitespace-nowrap ${on ? 'text-ink' : 'text-muted hover:text-ink'}`}
            style={{ borderColor: on ? (t.color ?? 'var(--ink)') : 'transparent' }}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface px-4 py-3 text-sm">
      <span className="text-danger">{error instanceof Error ? error.message : 'Something went wrong.'}</span>
      {retry && <Button onClick={retry}>Try again</Button>}
    </div>
  )
}

export function Loading() {
  return (
    <p role="status" className="py-16 text-center text-sm text-muted">
      Loading…
    </p>
  )
}

export function TrackDot({ color, className = 'size-2.5' }: { color: string; className?: string }) {
  return <span aria-hidden className={`inline-block shrink-0 rounded-full ${className}`} style={{ background: color }} />
}
