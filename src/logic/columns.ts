import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

/**
 * How many columns at least `minWidth` pixels wide, `gap` pixels apart, fit in the element.
 * Follows the element as it's resized.
 */
export function useColumnCount(el: Ref<HTMLElement | null>, minWidth: number, gap: number): Ref<number> {
  const count = ref(1)
  const observer = new ResizeObserver(([entry]) => {
    if (entry) count.value = Math.max(1, Math.floor((entry.contentRect.width + gap) / (minWidth + gap)))
  })
  watch(
    el,
    (now, before) => {
      if (before) observer.unobserve(before)
      if (now) observer.observe(now)
    },
    { immediate: true },
  )
  onBeforeUnmount(() => observer.disconnect())
  return count
}

/**
 * Splits the items into at most `count` columns, keeping the tallest column as short as it can be.
 * The order stays the same: read down the first column, then the next.
 */
export function balanceColumns<T>(items: T[], count: number, height: (item: T) => number): T[][] {
  const heights = items.map(height)
  const tallest = Math.max(0, ...heights)

  /** Fills each column up to `limit` before starting the next. */
  function pack(limit: number): T[][] {
    const columns: T[][] = []
    let column: T[] = []
    let used = 0
    items.forEach((item, i) => {
      const h = heights[i] ?? 0
      if (column.length > 0 && used + h > limit + 1e-6) {
        columns.push(column)
        column = []
        used = 0
      }
      column.push(item)
      used += h
    })
    if (column.length > 0) columns.push(column)
    return columns
  }

  // A column is always a run of items in a row, so the tallest column is one of those runs' heights:
  // try them from the shortest up, and take the first that fits in `count` columns.
  const limits = new Set<number>()
  for (let start = 0; start < items.length; start++) {
    let sum = 0
    for (let end = start; end < items.length; end++) {
      sum += heights[end] ?? 0
      if (sum >= tallest) limits.add(sum)
    }
  }
  for (const limit of [...limits].sort((a, b) => a - b)) {
    const columns = pack(limit)
    if (columns.length <= count) return columns
  }
  return items.length > 0 ? [items] : []
}
