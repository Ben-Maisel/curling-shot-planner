/**
 * The sheet area: the house view plus the whole-sheet strip, laid out to fill
 * the space. When the area is wide, the sheet lies horizontally (delivery end
 * left, house right) with the strip along the top; otherwise it stands
 * vertically with the strip on the left.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FULL_SHEET_VIEW, HOUSE_END_VIEW } from '../render/drawSheet.ts'
import { bestOrientation } from '../render/viewport.ts'
import { HouseView } from './HouseView.tsx'

export function SheetArea({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const orientation =
    size.width > 0 ? bestOrientation(HOUSE_END_VIEW, size.width, size.height) : 'vertical'
  const horizontal = orientation === 'horizontal'
  // A horizontal strip as tall as the whole sheet needs to span the width (within reason).
  const stripHeight = Math.round(Math.min(110, Math.max(44, size.width / 9.8)))

  return (
    <section
      ref={ref}
      data-tour="sheet"
      className={`flex h-[62vh] shrink-0 bg-[#0b1220] lg:h-auto lg:min-w-0 lg:flex-1 ${horizontal ? 'flex-col' : 'flex-row'}`}
    >
      <div
        className={`hidden shrink-0 md:block ${horizontal ? 'w-full' : 'w-16'}`}
        style={horizontal ? { height: stripHeight } : undefined}
        title="Whole sheet"
      >
        <HouseView view={FULL_SHEET_VIEW} overview orientation={orientation} />
      </div>
      <div className="relative min-h-0 min-w-0 flex-1">
        <HouseView orientation={orientation} />
        {children}
      </div>
    </section>
  )
}
