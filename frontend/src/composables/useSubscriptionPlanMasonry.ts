import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue'
import type { SubscriptionPlan } from '@/types/payment'

export function useSubscriptionPlanMasonry(container: Ref<HTMLElement | null>, plans: Ref<SubscriptionPlan[]>) {
  let observer: ResizeObserver | undefined
  let frame: number | undefined

  function layout() {
    const grid = container.value
    if (!grid || grid.clientWidth === 0) return

    const style = getComputedStyle(grid)
    const widths = style.gridTemplateColumns.split(' ').map(Number.parseFloat).filter(width => width > 0)
    if (widths.length === 0) return

    const gap = Number.parseFloat(style.columnGap) || 0
    const rowGap = Number.parseFloat(style.rowGap) || 0
    const items = Array.from(grid.children) as HTMLElement[]
    // Measure wrappers, so the card's hover transform never affects placement.
    for (const item of items) {
      item.style.position = 'absolute'
      item.style.width = `${widths[0]}px`
    }
    const heights = items.map(item => item.offsetHeight)
    const bottoms = widths.map(() => 0)
    items.forEach((item, index) => {
      const column = bottoms.indexOf(Math.min(...bottoms))
      item.style.left = `${column * (widths[0] + gap)}px`
      item.style.top = `${bottoms[column]}px`
      bottoms[column] += heights[index] + rowGap
    })
    grid.style.height = `${Math.max(0, Math.max(...bottoms) - rowGap)}px`
  }

  function scheduleLayout() {
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      layout()
    })
  }

  function disconnect() {
    observer?.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }

  function observe() {
    disconnect()
    const grid = container.value
    if (!observer || !grid) return
    observer.observe(grid)
    for (const item of grid.children) observer.observe(item)
    scheduleLayout()
  }

  onMounted(() => {
    // Older browsers keep the natural-height grid as a usable fallback.
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(scheduleLayout)
    observe()
  })
  watch([container, () => plans.value.map(plan => plan.id)], observe, { flush: 'post' })
  onBeforeUnmount(disconnect)
}
