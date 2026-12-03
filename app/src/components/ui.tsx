/**
 * The app's small component kit: dark, quiet surfaces with faint borders,
 * elevation and glow reserved for what's active or floating, hover and press
 * feedback on everything clickable, and tooltips for icon-only controls.
 */
import * as RadixTooltip from '@radix-ui/react-tooltip'
import { useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// --- tooltip ---------------------------------------------------------------------

export function Tooltip({
  content,
  children,
  side = 'top',
}: {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={6}
          className="tooltip z-50 max-w-64 rounded-md bg-slate-950/95 px-2.5 py-1.5 text-xs leading-snug text-slate-200 shadow-xl ring-1 ring-white/10 backdrop-blur"
        >
          {content}
          <RadixTooltip.Arrow className="fill-slate-950/95" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  )
}

export const TooltipProvider = ({ children }: { children: ReactNode }) => (
  <RadixTooltip.Provider delayDuration={350} skipDelayDuration={150}>
    {children}
  </RadixTooltip.Provider>
)

// --- keyboard hint -----------------------------------------------------------------

export const Kbd = ({ children, className }: { children: ReactNode; className?: string }) => (
  <kbd
    className={cx(
      'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-white/15 bg-white/5 px-1 font-sans text-[10px] font-medium text-current opacity-70 shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]',
      className,
    )}
  >
    {children}
  </kbd>
)

// --- buttons -----------------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-gradient-to-b from-blue-500 to-blue-600 text-white shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_6px_20px_-6px_rgba(59,130,246,0.7)] hover:from-blue-400 hover:to-blue-500 hover:shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_8px_28px_-6px_rgba(59,130,246,0.9)]',
  secondary:
    'bg-white/[0.06] text-slate-200 ring-1 ring-white/10 shadow-sm hover:bg-white/[0.1] hover:ring-white/20 hover:text-white',
  ghost: 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100',
  danger:
    'bg-white/[0.04] text-rose-300 ring-1 ring-rose-400/20 hover:bg-rose-500/15 hover:ring-rose-400/40',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  kbd,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  kbd?: string
}) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' && 'h-8 px-2.5 text-xs',
        size === 'md' && 'h-9 px-3 text-sm',
        size === 'lg' && 'h-11 px-4 text-sm',
        VARIANTS[variant],
        className,
      )}
    >
      {icon}
      {children}
      {kbd && <Kbd className="ml-1">{kbd}</Kbd>}
    </button>
  )
}

/** An icon-only button with a tooltip (and the tooltip text as its accessible name). */
export function IconButton({
  label,
  shortcut,
  className,
  children,
  side,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  shortcut?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <Tooltip
      side={side}
      content={
        <span className="inline-flex items-center gap-2">
          {label}
          {shortcut && <Kbd>{shortcut}</Kbd>}
        </span>
      }
    >
      <button
        {...props}
        aria-label={label}
        className={cx(
          'inline-flex size-9 items-center justify-center rounded-lg text-slate-400 transition-all duration-150 hover:bg-white/[0.07] hover:text-white active:scale-95 disabled:pointer-events-none disabled:opacity-30',
          className,
        )}
      >
        {children}
      </button>
    </Tooltip>
  )
}

// --- segmented control -------------------------------------------------------------

/** A segmented control whose highlight slides to the selected option. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
  size = 'md',
}: {
  options: { value: T; label: ReactNode; tooltip?: ReactNode }[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
  size?: 'sm' | 'md'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null)
  const index = options.findIndex((o) => o.value === value)

  useLayoutEffect(() => {
    const el = ref.current?.children[index + 1] as HTMLElement | undefined
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth })
  }, [index, options.length])

  return (
    <div
      ref={ref}
      className={cx(
        'relative flex rounded-lg bg-black/30 p-0.5 ring-1 ring-white/[0.06]',
        disabled && 'opacity-50',
      )}
    >
      <span
        aria-hidden
        className="absolute top-0.5 bottom-0.5 rounded-md bg-white/[0.1] shadow-[0_1px_0_rgba(255,255,255,0.08)_inset,0_2px_8px_rgba(0,0,0,0.35)] ring-1 ring-white/10 transition-all duration-200 ease-out"
        style={thumb ? { left: thumb.left, width: thumb.width } : { opacity: 0 }}
      />
      {options.map((o) => {
        const button = (
          <button
            key={o.value}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            aria-pressed={o.value === value}
            className={cx(
              'relative z-10 inline-flex flex-1 items-center justify-center gap-1.5 rounded-md font-medium transition-colors duration-150',
              size === 'sm' ? 'h-7 px-2 text-xs' : 'h-8 px-2.5 text-sm',
              o.value === value ? 'text-white' : 'text-slate-400 hover:text-slate-200',
            )}
          >
            {o.label}
          </button>
        )
        return o.tooltip ? (
          <Tooltip key={o.value} content={o.tooltip}>
            {button}
          </Tooltip>
        ) : (
          button
        )
      })}
    </div>
  )
}

// --- switch ------------------------------------------------------------------------

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
}) {
  return (
    <label
      className={cx(
        'flex cursor-pointer items-start gap-3',
        disabled && 'cursor-default opacity-50',
      )}
    >
      <button
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full ring-1 transition-colors duration-200',
          checked
            ? 'bg-blue-500 ring-blue-400/50 shadow-[0_0_12px_rgba(59,130,246,0.5)]'
            : 'bg-white/10 ring-white/10',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform duration-200',
            checked ? 'translate-x-[18px]' : 'translate-x-0.5',
          )}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-sm text-slate-200">{label}</span>
        {description && (
          <span className="block text-xs leading-snug text-slate-500">{description}</span>
        )}
      </span>
    </label>
  )
}

// --- slider ------------------------------------------------------------------------

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  hint,
  disabled,
  minLabel,
  maxLabel,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  display: ReactNode
  hint?: ReactNode
  disabled?: boolean
  minLabel?: string
  maxLabel?: string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="block space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs font-semibold text-slate-100 tabular-nums ring-1 ring-white/10">
          {display}
        </span>
      </div>
      <input
        type="range"
        className="range w-full"
        style={{ ['--fill' as string]: `${pct}%` }}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {(minLabel || maxLabel) && (
        <div className="flex justify-between text-[10px] tracking-wide text-slate-500 uppercase">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
      {hint && <div className="text-xs text-slate-400">{hint}</div>}
    </label>
  )
}

// --- layout pieces -----------------------------------------------------------------

export function Section({
  title,
  aside,
  children,
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-semibold tracking-[0.08em] text-slate-500 uppercase">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** Kept for compatibility with older panels. */
export const Panel = Section

export function TextButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Button variant="ghost" size="sm" {...props} />
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
      <div
        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.6)] transition-[width] duration-150"
        style={{ width: `${Math.round(value * 100)}%` }}
      />
    </div>
  )
}

export const Skeleton = ({ className }: { className?: string }) => (
  <div className={cx('shimmer rounded-lg bg-white/[0.04]', className)} />
)

/** A short-lived message at the bottom of the screen. */
export function Toast({ message }: { message: string | null }) {
  return (
    <div
      aria-live="polite"
      className={cx(
        'pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-slate-900/95 px-4 py-2 text-sm text-slate-100 shadow-2xl ring-1 ring-white/10 backdrop-blur transition-all duration-200',
        message ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
      )}
    >
      {message}
    </div>
  )
}
