<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Place } from '@/data/atlas'
import { between, clampView, drag, MAX_ALTITUDE, placeAt, project, zoom, type Size, type View } from '@/logic/atlas/camera'
import { createGlobe, type Globe } from '@/logic/atlas/globe'
import type { LatLon } from '@/logic/atlas/healpix'
import { HEIGHT_STEP, numbersFor, readHeights, type HeightLine } from '@/logic/atlas/heights'
import { labelsFor } from '@/logic/atlas/labels'
import { closestAt } from '@/logic/atlas/tiles'
import MeasureLine from './MeasureLine.vue'
import MeasurePanel from './MeasurePanel.vue'
import PlaceIcon from './PlaceIcon.vue'

// The globe itself: turning it by dragging, zooming with the wheel, two fingers, the buttons or the keyboard, and the names
// and pins on it. Those are buttons over the drawing, so they work with a keyboard and a screen reader too.

const props = defineProps<{ places: readonly Place[]; selected: string | null; start: View; cultures: boolean; heights: boolean }>()
const emit = defineEmits<{ select: [id: string | null] }>()
/** Then a click on the globe is a point to measure to, and doesn't open or close anything. */
const measuring = defineModel<boolean>('measuring', { required: true })

/** Next to the page, in the site (public/atlas). */
const FOLDER = ''

const box = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const size = ref<Size>({ width: 0, height: 0 })
const view = shallowRef<View>(clampView(props.start))
const problem = ref('')
let globe: Globe | null = null

const labels = computed(() => (size.value.width ? labelsFor(props.places, view.value, size.value, props.selected) : []))

// ---------- Lines of equal height ----------

/** Loaded the first time they're shown. */
const heightLines = shallowRef<HeightLine[]>([])
const heightNumbers = computed(() => (props.heights && size.value.width ? numbersFor(heightLines.value, view.value, size.value) : []))
async function showHeights(shown: boolean) {
  if (shown && !heightLines.value.length) {
    try {
      const response = await fetch('heights.json')
      if (!response.ok) throw new Error(String(response.status))
      heightLines.value = readHeights((await response.json()) as number[][])
    } catch {
      problem.value = "The heights couldn't be loaded. Reload the page to try again."
    }
  }
  // It may have been turned off again while they were loading.
  globe?.setHeights(props.heights ? heightLines.value : [])
}

function look(next: View) {
  view.value = next
  globe?.show(next)
}

// ---------- Flying to a place ----------

let flight = 0
function stop() {
  cancelAnimationFrame(flight)
}
function flyTo(to: Partial<View>) {
  stop()
  const from = view.value
  const target = clampView({ ...from, ...to })
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return look(target)
  const began = performance.now()
  // A bit longer all the way from space to a city.
  const takes = 900 + 200 * Math.abs(Math.log(target.altitude / from.altitude))
  const step = (now: number) => {
    const part = Math.min(1, Math.max(0, (now - began) / takes))
    look(between(from, target, part))
    if (part < 1) flight = requestAnimationFrame(step)
  }
  flight = requestAnimationFrame(step)
}
defineExpose({ flyTo })

// ---------- Mouse, fingers and keyboard ----------

interface Finger {
  x: number
  y: number
}
const fingers = new Map<number, Finger>()
/** Moved since it was pressed: then it isn't a click. */
let moved = 0

function pointOf(event: MouseEvent): Finger {
  const { left, top } = box.value!.getBoundingClientRect()
  return { x: event.clientX - left, y: event.clientY - top }
}
const middleOf = (all: Finger[]): Finger => ({
  x: all.reduce((sum, { x }) => sum + x, 0) / all.length,
  y: all.reduce((sum, { y }) => sum + y, 0) / all.length,
})
const spread = ([a, b]: Finger[]) => Math.hypot(a.x - b.x, a.y - b.y)

function onDown(event: PointerEvent) {
  if (event.button !== 0 || fingers.size >= 2) return
  stop()
  spot.value = null
  if (fingers.size === 0) moved = 0
  fingers.set(event.pointerId, pointOf(event))
  canvas.value!.setPointerCapture(event.pointerId)
}
function onMove(event: PointerEvent) {
  const last = fingers.get(event.pointerId)
  if (!last) return
  const before = [...fingers.values()]
  const now = pointOf(event)
  moved += Math.hypot(now.x - last.x, now.y - last.y)
  fingers.set(event.pointerId, now)
  const after = [...fingers.values()]
  let next = drag(view.value, size.value, middleOf(before), middleOf(after))
  if (after.length === 2 && spread(before) > 0) next = zoomed(next, spread(after) / spread(before), middleOf(after))
  look(next)
}
function onUp(event: PointerEvent) {
  if (!fingers.delete(event.pointerId)) return
  if (event.type !== 'pointerup' || fingers.size > 0 || moved >= 5) return
  // A click next to the names and pins.
  if (!measuring.value) return emit('select', null)
  const { x, y } = pointOf(event)
  addPoint(placeAt(view.value, size.value, x, y))
}
function onWheel(event: WheelEvent) {
  stop()
  // Lines or pages in some browsers, rather than pixels.
  const pixels = event.deltaY * (event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? 300 : 1)
  look(zoomed(view.value, Math.exp(-Math.max(-200, Math.min(200, pixels)) * 0.0016), pointOf(event)))
}

/** Zoomed, as close as there are images of what's at that point. */
const zoomed = (from: View, times: number, at: Finger) => zoom(from, size.value, times, at, closestAt(placeAt(from, size.value, at.x, at.y) ?? from))
const zoomBy = (times: number) => flyTo(zoomed(view.value, times, { x: size.value.width / 2, y: size.value.height / 2 }))

// ---------- Where something is ----------

/** The place that was clicked with the right mouse button. */
const spot = shallowRef<LatLon | null>(null)
const copied = ref(false)
const spotAt = computed(() => spot.value && size.value.width ? project(view.value, size.value, spot.value) : null)
/** The box with the coordinates is under the spot, but moves aside to stay on the screen, and over it near the bottom. */
const BOX = { width: 270, height: 170 }
const boxAt = computed(() => {
  if (!spotAt.value) return undefined
  const { x, y } = spotAt.value
  const inside = Math.max(BOX.width / 2, Math.min(size.value.width - BOX.width / 2, x))
  return { left: `${inside - x}px`, ...(y + BOX.height > size.value.height && { top: 'auto', bottom: '0.7rem' }) }
})
/** As the atlas's own data has it. Four decimals: about 3 metres. */
const spotText = computed(() => spot.value && `"lat": ${Number(spot.value.lat.toFixed(4))}, "lon": ${Number(spot.value.lon.toFixed(4))}`)
const degrees = (value: number, [above, below]: string) => `${Math.abs(value).toFixed(4)}° ${value < 0 ? below : above}`

function onRightClick(event: MouseEvent) {
  const { x, y } = pointOf(event)
  spot.value = placeAt(view.value, size.value, x, y)
  copied.value = false
}
const onEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape') return
  if (spot.value) spot.value = null
  else if (activePoint.value !== null) activePoint.value = null
  else measuring.value = false
}
async function copySpot() {
  try {
    await navigator.clipboard.writeText(spotText.value ?? '')
    copied.value = true
  } catch {
    problem.value = "The browser didn't allow copying: select the numbers instead."
  }
}

// ---------- Measuring ----------

const points = shallowRef<LatLon[]>([])
const activePoint = ref<number | null>(null)

function addPoint(place: LatLon | null) {
  if (!place) return
  points.value = [...points.value, { lat: place.lat, lon: place.lon }]
  activePoint.value = null
}
/** From the spot that was right-clicked, or on to it. */
function measureSpot() {
  if (!measuring.value) points.value = []
  measuring.value = true
  addPoint(spot.value)
  spot.value = null
}

function onKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const { lat, lon, altitude } = view.value
  const step = Math.min(30, altitude * 12)
  switch (event.key) {
    case 'ArrowUp':
      return void (event.preventDefault(), flyTo({ lat: lat + step }))
    case 'ArrowDown':
      return void (event.preventDefault(), flyTo({ lat: lat - step }))
    case 'ArrowLeft':
      return void (event.preventDefault(), flyTo({ lon: lon - step }))
    case 'ArrowRight':
      return void (event.preventDefault(), flyTo({ lon: lon + step }))
    case '+':
    case '=':
      return zoomBy(1.5)
    case '-':
      return zoomBy(1 / 1.5)
    case 'Enter':
      if (measuring.value) addPoint(view.value)
  }
}

// ---------- The drawing ----------

const sizes = new ResizeObserver(() => {
  if (!box.value) return
  size.value = { width: box.value.clientWidth, height: box.value.clientHeight }
  globe?.show(view.value)
})

onMounted(async () => {
  sizes.observe(box.value!)
  window.addEventListener('keydown', onEscape)
  globe = createGlobe(canvas.value!, FOLDER, () => (problem.value = "Some of the map couldn't be loaded. Reload the page to try again."))
  if (!globe) {
    problem.value = "This browser can't draw the globe: it needs WebGL 2."
    return
  }
  globe.setCultures(props.cultures)
  globe.show(view.value)
  try {
    const response = await fetch('borders.json')
    if (!response.ok) throw new Error(String(response.status))
    const lines = (await response.json()) as [number, number][][]
    globe?.setBorders(lines.map((line) => line.map(([lat, lon]): LatLon => ({ lat, lon }))))
  } catch {
    problem.value = "The borders couldn't be loaded. Reload the page to try again."
  }
})
watch(() => props.heights, showHeights)
watch(() => props.cultures, (shown) => globe?.setCultures(shown))
onBeforeUnmount(() => {
  stop()
  sizes.disconnect()
  window.removeEventListener('keydown', onEscape)
  globe?.dispose()
  globe = null
})
</script>

<template>
  <div ref="box" class="globe" :class="{ near: view.altitude < 0.05, measuring }" @wheel.prevent="onWheel">
    <canvas
      ref="canvas"
      tabindex="0"
      role="application"
      aria-label="Globe of Myrria. Turn it with the arrow keys, and zoom with plus and minus."
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @keydown="onKey"
      @contextmenu.prevent="onRightClick"
    />
    <button
      v-for="{ place, x, y } in labels"
      :key="place.id"
      type="button"
      class="globe-label"
      :class="[`is-${place.kind}`, { active: place.id === selected }]"
      :style="{ transform: `translate(${x}px, ${y}px)` }"
      @click="measuring ? addPoint(place) : emit('select', place.id)"
      @contextmenu.prevent="onRightClick"
    >
      <span><i v-if="place.kind === 'place' || place.kind === 'city'" class="globe-pin" aria-hidden="true"><PlaceIcon v-if="place.icon" :icon="place.icon" /></i>{{ place.name }}</span>
    </button>
    <span v-for="{ metres, x, y } in heightNumbers" :key="`${metres} ${x} ${y}`" class="globe-height" aria-hidden="true" :style="{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)` }">{{ metres.toLocaleString('en') }}</span>
    <p v-if="heights" class="globe-legend small">A line for every {{ HEIGHT_STEP }} m of height, and a dark one for every {{ (HEIGHT_STEP * 5).toLocaleString('en') }} m</p>
    <MeasureLine v-if="measuring && size.width" v-model:points="points" v-model:active="activePoint" :view="view" :size="size" />
    <div v-if="spot && spotAt" class="globe-spot" role="status" :style="{ transform: `translate(${spotAt.x}px, ${spotAt.y}px)` }">
      <div class="panel stack" :style="boxAt">
        <div class="row between">
          <strong>{{ degrees(spot.lat, 'NS') }}, {{ degrees(spot.lon, 'EW') }}</strong>
          <button type="button" class="small" aria-label="Close" @click="spot = null">✕</button>
        </div>
        <code>{{ spotText }}</code>
        <div class="row">
          <button type="button" @click="copySpot">{{ copied ? 'Copied' : 'Copy' }}</button>
          <button type="button" @click="measureSpot">{{ measuring ? 'Measure to here' : 'Measure from here' }}</button>
        </div>
      </div>
    </div>
    <div class="globe-buttons">
      <button type="button" aria-label="Zoom in" @click="zoomBy(1.6)">+</button>
      <button type="button" aria-label="Zoom out" @click="zoomBy(1 / 1.6)">−</button>
      <button type="button" aria-label="Show the whole globe" title="The whole globe" @click="flyTo({ altitude: MAX_ALTITUDE })">⊙</button>
    </div>
    <MeasurePanel v-if="measuring" v-model:points="points" v-model:active="activePoint" @close="measuring = false" />
    <p v-if="problem" class="globe-problem small" role="alert">{{ problem }}</p>
  </div>
</template>
