// What the land is painted with: its colours, and the bumps that make it irregular. For the whole world (scripts/atlas.ts)
// and for the closer images (detail.ts), so they match.

import type { Highland, Relief } from './terrain.ts'

export type Color = [number, number, number]
export const hex = (text: string): Color => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16)) as Color
export const mix = (a: Color, b: Color, part: number): Color => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part]
export const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Lush: green plains and forests. Tropical: rainforest and plains of tall grass. Then the parts of the Highlands: moor with
 * deep, wide scars; snowy peaks; rocky ridges; mountains with pine forests; flat steps with cliffs; green valleys. Ice: only
 * for the Arctic Front.
 */
export type Ground = 'lush' | 'savanna' | 'desert' | 'tropical' | keyof Highland | 'ice'
const HIGHLANDS = ['scars', 'peaks', 'ridges', 'pines', 'cliffs', 'glens'] as const
export const GROUNDS: Ground[] = ['lush', 'savanna', 'desert', 'tropical', ...HIGHLANDS, 'ice']
const FIRST = GROUNDS.indexOf('scars')
/** Which parts of the Highlands it is. `parts`: how much there is of each ground. */
export const highlandOf = (parts: number[]): Highland => ({ scars: parts[FIRST], peaks: parts[FIRST + 1], ridges: parts[FIRST + 2], pines: parts[FIRST + 3], cliffs: parts[FIRST + 4], glens: parts[FIRST + 5] })
/** How much of it is Highlands. */
export const highlandShare = (parts: number[]) => HIGHLANDS.reduce((sum, _, n) => sum + parts[FIRST + n], 0)
const EVEN: Relief = { rise: 0, scar: 0, cliff: 0 }

/** How far one ground can reach into the next, in the map's pixels: about 5 times less in most places. */
export const WANDER = 24

export const ROCK = hex('#8d7c68')
export const SNOW = hex('#f3f6f7')
export const [DEEP, SEA, SHALLOW] = [hex('#315f84'), hex('#4c86aa'), hex('#8cc4cf')]
/** Shallow water where it's warm. */
const WARM = hex('#74cfc6')
export const RIVER = hex('#4f86a5')

/** The colours of each ground: open land, and what's on it in other places. That's forest, except in the desert and on ice. */
const PAINTS: Record<Ground, [Color, Color]> = {
  lush: [hex('#8db25e'), hex('#4c7d40')],
  savanna: [hex('#cfbb70'), hex('#8c9250')],
  desert: [hex('#e6ca90'), hex('#d0a56e')],
  tropical: [hex('#a0ae58'), hex('#34703d')],
  scars: [hex('#a3966c'), hex('#6d7a4a')],
  peaks: [hex('#98a077'), hex('#5a7657')],
  ridges: [hex('#a9a276'), hex('#5f7a4e')],
  pines: [hex('#93a568'), hex('#3b5f45')],
  cliffs: [hex('#b1ad6c'), hex('#6c8a4c')],
  glens: [hex('#9da26a'), hex('#4c7d47')],
  ice: [hex('#e2e9ed'), hex('#b5c6d1')],
}
const PINES = hex('#4a7349')
/** Grass between the trees, and just outside of a forest. */
const MEADOW = hex('#8ba45f')
/** In the Highlands: the grass of its valleys, heather, bare mountains, the walls of its chasms, and its cliffs. */
const [VALLEY, HEATHER, BARE, CHASM, CLIFFS] = [hex('#84ab57'), hex('#8b6d72'), hex('#8c847c'), hex('#56453a'), hex('#d9c8a6')]
/** Bare hills in the desert. */
const MESA = hex('#b98457')
/** Along the rivers of dry land. */
const BANKS: Partial<Record<Ground, [Color, number]>> = { savanna: [hex('#93a855'), 0.7], desert: [hex('#9dab5c'), 0.75] }

const ease = (t: number) => t * t * (3 - 2 * t)
/** Always the same number for the same corner, from −1 to 1. */
function corner(x: number, y: number, z: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177)
  n = Math.imul(n ^ (n >>> 13), 1103515245)
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1
}
/** Bumps, from −1 to 1. Written out, without lists: this is where most of the time goes. */
export function bump(x: number, y: number, z: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const iz = Math.floor(z)
  const fx = ease(x - ix)
  const fy = ease(y - iy)
  const fz = ease(z - iz)
  const a = corner(ix, iy, iz) * (1 - fx) + corner(ix + 1, iy, iz) * fx
  const b = corner(ix, iy + 1, iz) * (1 - fx) + corner(ix + 1, iy + 1, iz) * fx
  const c = corner(ix, iy, iz + 1) * (1 - fx) + corner(ix + 1, iy, iz + 1) * fx
  const d = corner(ix, iy + 1, iz + 1) * (1 - fx) + corner(ix + 1, iy + 1, iz + 1) * fx
  return (a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + d * fy) * fz
}

/** Bumps on bumps, each half as high and half as wide as the ones before, at a point in space. */
export function bumpsAt(x: number, y: number, z: number, octaves: number, frequency: number): number {
  let total = 0
  let size = 0.5
  let f = frequency
  for (let n = 0; n < octaves; n++) {
    total += bump(x * f + n * 17, y * f, z * f) * size
    size /= 2
    f *= 2.03
  }
  return total
}

/** On the Arctic Front: where it's too steep for snow, and its lakes. */
export const ARCTIC_ROCK = hex('#5d5c61')
export const FROZEN = hex('#b4cfdd')

/** For a map of this many pixels: it's the whole world, from pole to pole. */
export function createPaint(width: number, height: number) {
  /** Bumps in three dimensions, on the globe itself: they aren't stretched near the poles, and have no seam. */
  function bumps(x: number, y: number, octaves: number, frequency: number): number {
    const lon = (x / width) * 2 * Math.PI
    const lat = Math.PI / 2 - (y / height) * Math.PI
    return bumpsAt(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat), octaves, frequency)
  }

  /** Around the north pole, seen from above: from −1 to 1 at 60° north. */
  const fromAbove = (x: number, y: number) => {
    const [away, lon] = [((y / height) * 180) / 30, (x / width) * 2 * Math.PI]
    return [away * Math.cos(lon), away * Math.sin(lon)]
  }

  /** The edge of a forest isn't smooth: added to how wooded a place is. The closer images go on with smaller ones. */
  const edges = (x: number, y: number, octaves = 4) => bumps(x, y, octaves, 40) * 0.3

  /**
   * What grows here. `parts`: how much there is of each ground, and of what's as nature has it. `wooded`: above 0 it's
   * forest. `bank`: how close to a river, from 0 to 1. `soft`: how gradually a forest begins, and `clear`: how different it
   * looks from the open land. From far away both are gentle, so the land doesn't look spotted. `relief`: the mountains here.
   */
  function painted(natural: Color, parts: number[], x: number, y: number, wooded: number, bank: number, soft: number, clear: number, { rise, scar, cliff }: Relief = EVEN): { color: Color; wood: number } {
    const patch = smooth(-soft, soft, wooded)
    // Dry grass gets greener towards a forest, so it doesn't go from one colour to the other in a single step.
    natural = mix(natural, MEADOW, smooth(-0.17, -0.01, wooded) * smooth(0.2, 0.05, wooded) * 0.72)
    // Where the map only has a climate, forests are a darker green of whatever that is.
    let color = mix(natural, mix(natural.map((part) => part * 0.6) as Color, PINES, 0.65), patch * clear).map((part) => part * parts[GROUNDS.length]) as Color
    let wood = patch * parts[GROUNDS.length]
    for (const [n, kind] of GROUNDS.entries()) {
      if (parts[n] < 0.005) continue
      const [open, other] = PAINTS[kind]
      let mixed: Color
      if (kind === 'ice') {
        // Drawn out by the wind, all in one direction.
        const [px, py] = fromAbove(x, y)
        const bend = bumps(x, y, 2, 6) * 0.05
        const [along, aside] = [px + py * 0.4, py - px * 0.4 + bend]
        const here = bump(along * 9, aside * 55, 1.5) * 0.2 + bump(along * 22, aside * 140, 7.5) * 0.14 + bumps(x, y, 4, 14) * 0.35
        mixed = mix(open, other, smooth(-0.4, 0.4, here))
      } else if (kind === 'desert') {
        // Sand, and darker, stonier land. Never sharp.
        mixed = mix(open, other, smooth(-0.35, 0.45, bumps(x, y, 5, 18)) * 0.8)
        mixed = mix(mixed, MESA, smooth(0.3, 2.2, rise) * 0.6)
      } else if (n >= FIRST && n < FIRST + HIGHLANDS.length) {
        // Trees, bare rock and snow each have their own heights, different in every part.
        const trees = (score: number) => smooth(-soft, soft, wooded + score)
        const low = smooth(1.5, -3, rise)
        let [grove, bare, snow] = [0, 0, 0]
        mixed = open
        if (kind === 'scars') {
          mixed = mix(open, HEATHER, smooth(-0.1, 0.3, bumps(x, y, 4, 24)) * 0.7)
          grove = trees(low * 0.2 - 0.25)
          bare = smooth(4.5, 9, rise) * 0.8
        } else if (kind === 'peaks') {
          grove = trees(smooth(-1, -5, rise) * 0.5 - 0.3)
          bare = smooth(-3.5, 0.5, rise)
          snow = smooth(2.5, 6.5, rise + bumps(x, y, 3, 60) * 5)
        } else if (kind === 'ridges') {
          mixed = mix(open, VALLEY, smooth(-1, -5, rise) * 0.5)
          grove = trees(low * 0.1 - 0.35)
          bare = smooth(-2.5, 1.5, rise)
        } else if (kind === 'pines') {
          // On the slopes: not down in the valleys, nor on the tops.
          mixed = mix(open, VALLEY, smooth(-2.5, -4.5, rise) * 0.8)
          grove = trees(0.42 - smooth(-3, -5, rise) * 0.55 - smooth(2.5, 5, rise) * 1.2)
          bare = smooth(3, 6.5, rise)
          snow = smooth(8, 11, rise)
        } else if (kind === 'cliffs') {
          mixed = mix(open, VALLEY, smooth(0, -7, rise) * 0.7)
          grove = trees(-0.05 - cliff)
        } else {
          mixed = mix(open, VALLEY, smooth(3, -1.5, rise) * 0.95)
          grove = trees(low * 0.25 - 0.12 - smooth(1, 5, rise) * 0.4)
          bare = smooth(3.5, 7, rise) * 0.85
        }
        grove *= 1 - scar
        mixed = mix(mix(mix(mixed, other, grove * clear), BARE, bare * 0.92), SNOW, snow * 0.94)
        mixed = mix(mix(mixed, CLIFFS, cliff * 0.85), CHASM, scar * 0.78)
        wood += grove * (1 - bare) * parts[n]
      } else {
        mixed = mix(open, other, patch * clear)
        if (kind !== 'savanna') wood += patch * parts[n]
      }
      const banks = BANKS[kind]
      if (banks) mixed = mix(mixed, banks[0], banks[1] * bank)
      color = color.map((part, c) => part + mixed[c] * parts[n]) as Color
    }
    return { color, wood }
  }

  /** Land isn't the same colour everywhere: wide stretches are drier or greener, lighter or darker. */
  const varied = (color: Color, x: number, y: number): Color => {
    const [wide, small] = [bumps(x, y, 3, 10), bumps(x + 400, y, 4, 34)]
    const light = 1 + wide * 0.1 + small * 0.2
    const dry = wide * 0.1 + small * 0.06
    return [color[0] * light * (1 + dry), color[1] * light * (1 + dry * 0.25), color[2] * light * (1 - dry * 0.7)]
  }

  /**
   * The sea, from what the map says: how deep it is, how much land there is around, and how warm. There's more to see than
   * that: ridges and plains on the bottom. Far out it's too deep to see ridges: only wide, soft patches.
   */
  function seaAt(x: number, y: number, depth: number, near: number, temperature: number): Color {
    const floor = bumps(x, y, 4, 9)
    const chain = 1 - smooth(0, 0.11, Math.abs(bumps(x + 700, y, 4, 4.5)))
    const open = smooth(7, 1, depth) * smooth(0.12, 0, near)
    const ridges = floor * 0.2 + chain * 0.2
    const patches = open ? 0.17 + bumps(x + 1100, y, 3, 2.6) * 0.3 + floor * 0.1 : 0
    const deep = Math.min(1, Math.max(0, smooth(0, 17, depth) + ridges * (1 - open) + patches * open))
    const shallow = mix(SHALLOW, WARM, smooth(8, 17, temperature) * 0.75)
    return mix(mix(DEEP, SEA, deep), shallow, smooth(0, 0.5, near) * 0.8)
  }

  /** How much snow there is on mountains outside of the Highlands. `up`: how high it is, from 0 at the sea. */
  const snowAt = (x: number, y: number, up: number, temperature: number) => smooth(0, 9, up - 31 - Math.max(-10, temperature) * 0.95 + bumps(x, y, 3, 70) * 7)

  // The Arctic Front is all of the land north of here (in the map's pixels).
  const NORTH = height * 0.18

  /** Sharp ridges, from 0 to 1. */
  const ridges = (x: number, y: number, octaves: number) => {
    // Bent, or they'd all run straight.
    const above = fromAbove(x, y)
    const [px, py] = [above[0] + bumps(x, y, octaves + 1, 22) * 0.09, above[1] + bumps(x, y, octaves + 1, 31) * 0.09]
    let [total, size, f] = [0, 0.55, 9]
    for (let n = 0; n < octaves; n++, size /= 2, f *= 2.1) total += (1 - Math.abs(bump(px * f + 40, py * f + n * 9, 3.5)) * 2.2) * size
    return Math.max(0, Math.min(1, total))
  }
  /** Around the pole, the map's cells are long, thin slices: hills of its own instead, cliffs along the coast, and bare ridges inland. */
  function arcticHeight(x: number, y: number, inland: number, finer = 0): number {
    const h = 9 + bumps(x, y, 3, 12) * 10
    return h + bumps(x, y, 5 + finer, 45) * (1.2 + Math.max(0, h) * 0.42) + ridges(x, y, 4 + finer) ** 2 * 22 + smooth(0.42, 0.52, inland) * 12
  }
  /** How frozen the sea is: towards the poles. `offshore`: how far out it is along the Arctic Front's coast. */
  function frozenAt(x: number, y: number, temperature: number, offshore: number): number {
    if (temperature >= -8 && !offshore) return 0
    // In the north there's land under it, and only loose ice along the coast.
    return y < NORTH * 2 ? smooth(-19, -21, temperature - offshore * 9 + bumps(x, y, 5, 40) * 11) * 0.8 : smooth(-13, -16, temperature + bumps(x, y, 4, 9) * 7)
  }
  /** Light on ice, for how much the land rises to the east and to the south. Around the pole "northwest" goes around in a circle: the light comes from one side there. */
  function icySlope(x: number, east: number, south: number): number {
    const lon = (x / width) * 2 * Math.PI
    return (east * Math.cos(lon) + south * Math.sin(lon) + (south * Math.cos(lon) - east * Math.sin(lon)) * 0.6) * 0.1
  }

  return { NORTH, bumps, fromAbove, edges, painted, varied, seaAt, snowAt, arcticHeight, frozenAt, icySlope }
}

/** How much bare rock there is on a mountain range: only on what sticks out. `rise`: how much higher it is than the land around it. */
export const crags = (range: number, rise: number) => smooth(6, 12, range) * smooth(0.5, 5, rise) * 0.62
