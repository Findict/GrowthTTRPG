// Cuts the map of Myrria (atlas/Myrria.map, a save of Azgaar's Fantasy Map Generator) into the images the globe is
// covered with, in public/atlas/tiles. Run it with "npm run atlas" after changing the map. It takes about a minute.
//
// First the whole world is drawn flat, large, from the map's data: land, heights, climate, rivers, lakes and ice. Then
// every tile takes its own part of that (src/logic/atlas/healpix.ts), at every level.

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { deflateSync } from 'node:zlib'
import { FACES, tilePath, tileToLatLon } from '../src/logic/atlas/healpix.ts'

const ROOT = new URL('../', import.meta.url)
const OUT = new URL('public/atlas/tiles/', ROOT)
/** Pixels along a tile's side, and how many levels there are: as in src/logic/atlas/tiles.ts. */
const SIZE = 512
const LEVELS = 3
/** How many pixels of the flat drawing one of the map's is. */
const SCALE = 4

// ---------- The flat drawing ----------

interface Drawing {
  /** Red, green and blue of each pixel. */
  flat: Uint8Array
  W: number
  H: number
  /** The lines between regions, as [north, east] in degrees. */
  borders: number[][][]
}

function drawWorld(): Drawing {
  const sections = readFileSync(new URL('atlas/Myrria.map', ROOT), 'utf8').split('\r\n')
  const [width, height] = sections[0].split('|').slice(4, 6).map(Number)
  const grid = JSON.parse(sections[6]) as { cellsX: number; cellsY: number; points: [number, number][] }
  const numbers = (section: number) => sections[section].split(',').map(Number)
  /** Per cell. A height under 20 is sea. */
  const [heights, rains, temperatures] = [numbers(7), numbers(8), numbers(11)]
  const features = (JSON.parse(sections[12]) as (0 | { i: number; type: string })[]).filter((f) => f !== 0)
  const drawing = sections[5]
  const pathOf = (id: string) => /\sd="([^"]*)"/.exec(new RegExp(`<path[^>]*id="${id}"[^>]*>`).exec(drawing)?.[0] ?? '')?.[1] ?? ''

  type Point = [number, number]

  /** A path's outlines, with its curves as short lines. */
  function outlines(path: string): Point[][] {
    const lines: Point[][] = []
    let at: Point = [0, 0]
    for (const [, command, rest] of path.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
      const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number)
      if (command === 'M') lines.push([(at = [n[0], n[1]])])
      const line = lines[lines.length - 1]
      if (command === 'L') for (let i = 0; i < n.length; i += 2) line.push((at = [n[i], n[i + 1]]))
      const order = command === 'C' ? 3 : command === 'Q' ? 2 : 0
      for (let i = 0; order && i < n.length; i += order * 2) {
        const p: Point[] = [at]
        for (let k = 0; k < order; k++) p.push([n[i + k * 2], n[i + k * 2 + 1]])
        for (let step = 1; step <= 6; step++) {
          let q = p
          while (q.length > 1) q = q.slice(1).map((b, k): Point => [q[k][0] + ((b[0] - q[k][0]) * step) / 6, q[k][1] + ((b[1] - q[k][1]) * step) / 6])
          line.push(q[0])
        }
        at = p[order]
      }
    }
    return lines
  }

  const W = width * SCALE
  const H = height * SCALE

  /** Fills an outline in, from 0 to 255 for how much of each pixel it covers. */
  function fill(mask: Uint8Array, lines: Point[][], value = 255) {
    const SUB = 4
    const edges = lines.flatMap((line) => line.map((a, i): [Point, Point] => [a, line[(i + 1) % line.length]]))
    let [top, bottom] = [Infinity, -Infinity]
    for (const [[, y]] of edges) [top, bottom] = [Math.min(top, y), Math.max(bottom, y)]
    // Which edges cross a row, so not every row looks at all of them.
    const first = Math.max(0, Math.floor(top * SCALE))
    const last = Math.min(H - 1, Math.floor(bottom * SCALE))
    const rows: [Point, Point][][] = Array.from({ length: Math.max(0, last - first + 1) }, () => [])
    for (const edge of edges) {
      const [a, b] = [edge[0][1] * SCALE, edge[1][1] * SCALE]
      if (a === b) continue
      for (let y = Math.max(first, Math.floor(Math.min(a, b))); y <= Math.min(last, Math.floor(Math.max(a, b))); y++) rows[y - first].push(edge)
    }
    const cover = new Float32Array(W)
    rows.forEach((row, r) => {
      let [from, to] = [W, -1]
      for (let sub = 0; sub < SUB; sub++) {
        const y = (first + r + (sub + 0.5) / SUB) / SCALE
        const xs: number[] = []
        for (const [[ax, ay], [bx, by]] of row) if (ay > y !== by > y) xs.push((ax + ((y - ay) / (by - ay)) * (bx - ax)) * SCALE)
        xs.sort((a, b) => a - b)
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const [x0, x1] = [Math.max(0, xs[i]), Math.min(W, xs[i + 1])]
          for (let x = Math.floor(x0); x < x1; x++) cover[x] += (Math.min(x + 1, x1) - Math.max(x, x0)) / SUB
          from = Math.min(from, Math.floor(x0))
          to = Math.max(to, Math.ceil(x1))
        }
      }
      for (let x = from; x < Math.min(W, to); x++) {
        const i = (first + r) * W + x
        mask[i] = Math.max(mask[i], Math.min(1, cover[x]) * value)
        cover[x] = 0
      }
    })
  }

  const land = new Uint8Array(W * H)
  const water = new Uint8Array(W * H)
  const ice = new Uint8Array(W * H)
  for (const { i, type } of features) if (type !== 'ocean') fill(type === 'lake' ? water : land, outlines(pathOf(`feature_${i}`)))
  for (const [, id] of drawing.matchAll(/<path id="(river\d+)"/g)) fill(water, outlines(pathOf(id)), 215)
  for (const { type, points } of JSON.parse(sections[39]) as { type: string; points: Point[] }[]) if (type === 'glacier') fill(ice, [points])

  type Color = [number, number, number]
  const hex = (text: string): Color => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16)) as Color
  const mix = (a: Color, b: Color, part: number): Color => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * part) as Color
  const smooth = (from: number, to: number, value: number) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return t * t * (3 - 2 * t)
  }

  const DRY = [hex('#e3cf94'), hex('#d8cb8a'), hex('#b3ab88')]
  const WET = [hex('#6d9a4d'), hex('#7ba25d'), hex('#6c8a6a')]
  const ROCK = hex('#8d7c68')
  const SNOW = hex('#f3f6f7')
  const TUNDRA = hex('#aaa68c')
  const [DEEP, SEA, SHALLOW] = [hex('#3f6d8c'), hex('#5b8caa'), hex('#8fbfcb')]
  const RIVER = hex('#4f86a5')

  /** The colour of land with this much rain, at this temperature. */
  function ground(rain: number, temperature: number): Color {
    const wet = smooth(3, 20, rain)
    const cool = smooth(18, 4, temperature)
    const part = (from: Color[]) => (cool < 0.5 ? mix(from[0], from[1], cool * 2) : mix(from[1], from[2], cool * 2 - 1))
    return mix(mix(part(DRY), part(WET), wet), TUNDRA, smooth(1, -5, temperature))
  }

  // What changes slowly over the map is worked out once per pixel of the map itself: the average of the cells around it.
  // Land only looks at land and sea at sea, so the coast doesn't blur.
  const FIELDS = 7
  const fields = new Float32Array(width * height * FIELDS)
  const REACH = 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [column, row] = [Math.floor((x / width) * grid.cellsX), Math.floor((y / height) * grid.cellsY)]
      const sum = [0, 0, 0, 0]
      let [onLand, atSea, depth] = [1e-9, 1e-9, 0]
      let [temperature, all] = [0, 1e-9]
      for (let r = Math.max(0, row - REACH); r <= Math.min(grid.cellsY - 1, row + REACH); r++) {
        for (let c = column - REACH; c <= column + REACH; c++) {
          const cell = r * grid.cellsX + Math.min(grid.cellsX - 1, Math.max(0, c))
          const [cx, cy] = grid.points[cell]
          const weight = Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / 36)
          all += weight
          temperature += temperatures[cell] * weight
          if (heights[cell] >= 20) {
            onLand += weight
            sum[0] += heights[cell] * weight
            for (const [n, part] of ground(rains[cell], temperatures[cell]).entries()) sum[n + 1] += part * weight
          } else {
            atSea += weight
            depth += heights[cell] * weight
          }
        }
      }
      const found = onLand > 1e-6
      fields.set(
        [found ? sum[0] / onLand : 20, found ? sum[1] / onLand : 150, found ? sum[2] / onLand : 160, found ? sum[3] / onLand : 110, depth / atSea, temperature / all, onLand / all],
        (y * width + x) * FIELDS,
      )
    }
  }

  /** A field between the map's pixels. */
  function fieldAt(n: number, x: number, y: number): number {
    const [fx, fy] = [Math.min(width - 1.001, Math.max(0, x)), Math.min(height - 1.001, Math.max(0, y))]
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
    const at = (dx: number, dy: number) => fields[((iy + dy) * width + ix + dx) * FIELDS + n]
    const [px, py] = [fx - ix, fy - iy]
    return (at(0, 0) * (1 - px) + at(1, 0) * px) * (1 - py) + (at(0, 1) * (1 - px) + at(1, 1) * px) * py
  }

  /** Bumps, from −1 to 1. In three dimensions, on the globe itself: it isn't stretched near the poles, and has no seam. */
  function bump(x: number, y: number, z: number): number {
    const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)]
    const ease = (t: number) => t * t * (3 - 2 * t)
    const [fx, fy, fz] = [ease(x - ix), ease(y - iy), ease(z - iz)]
    const corner = (dx: number, dy: number, dz: number) => {
      let n = Math.imul(ix + dx, 374761393) ^ Math.imul(iy + dy, 668265263) ^ Math.imul(iz + dz, 1274126177)
      n = Math.imul(n ^ (n >>> 13), 1103515245)
      return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1
    }
    const line = (dy: number, dz: number) => corner(0, dy, dz) * (1 - fx) + corner(1, dy, dz) * fx
    return (line(0, 0) * (1 - fy) + line(1, 0) * fy) * (1 - fz) + (line(0, 1) * (1 - fy) + line(1, 1) * fy) * fz
  }
  function bumps(x: number, y: number, octaves: number, frequency: number): number {
    const [lon, lat] = [(x / width) * 2 * Math.PI, Math.PI / 2 - (y / height) * Math.PI]
    const p = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]
    let [total, size, f] = [0, 0.5, frequency]
    for (let n = 0; n < octaves; n++, size /= 2, f *= 2.03) total += bump(p[0] * f + n * 17, p[1] * f, p[2] * f) * size
    return total
  }

  const elevation = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      if (!land[i]) continue
      const h = fieldAt(0, x / SCALE, y / SCALE) - 20
      // Mountains are rougher than plains.
      elevation[i] = h + bumps(x / SCALE, y / SCALE, 5, 45) * (1.2 + Math.max(0, h) * 0.42)
    }
  }

  // Shared, so every worker reads the same one.
  const flat = new Uint8Array(new SharedArrayBuffer(W * H * 3))
  for (let y = 0; y < H; y++) {
    const mapY = y / SCALE
    const latitude = 90 - (mapY / height) * 180
    // A step east is shorter near the poles.
    const east = Math.max(0.2, Math.cos((latitude * Math.PI) / 180))
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const mapX = x / SCALE
      const temperature = fieldAt(5, mapX, mapY)
      let color: Color = [0, 0, 0]
      if (land[i] < 255) {
        const depth = fieldAt(4, mapX, mapY)
        const near = fieldAt(6, mapX, mapY)
        color = mix(mix(DEEP, SEA, smooth(0, 17, depth)), SHALLOW, smooth(0, 0.5, near) * 0.75)
        // The sea freezes over towards the poles.
        if (temperature < -8) color = mix(color, SNOW, smooth(-13, -16, temperature + bumps(mapX, mapY, 4, 9) * 7))
      }
      if (land[i] > 0) {
        const at = (dx: number, dy: number) => {
          const j = Math.min(H - 1, Math.max(0, y + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))
          return land[j] ? elevation[j] : elevation[i]
        }
        const h = fieldAt(0, mapX, mapY)
        let soil: Color = [fieldAt(1, mapX, mapY), fieldAt(2, mapX, mapY), fieldAt(3, mapX, mapY)]
        soil = mix(soil, ROCK, smooth(34, 56, h + elevation[i] * 0.12) * 0.85)
        soil = mix(soil, SNOW, Math.max(ice[i] / 255, smooth(-6, -9, temperature)) * 0.92)
        // The light comes from the northwest.
        const slope = ((at(1, 0) - at(-1, 0)) / east + (at(0, 1) - at(0, -1))) * 0.16
        const light = 1 + Math.max(-0.42, Math.min(0.3, slope))
        soil = soil.map((part) => Math.min(255, part * light)) as Color
        if (water[i]) soil = mix(soil, RIVER, water[i] / 255)
        color = mix(color, soil, land[i] / 255)
        // A thin shore.
        if (land[i] < 255) color = mix(color, [60, 70, 66], 0.35)
      }
      flat.set(color.map((part) => Math.max(0, Math.min(255, Math.round(part)))), i * 3)
    }
  }
  /** The lines between regions, as [north, east] in degrees. */
  const borderGroup = drawing.slice(drawing.indexOf('<g id="stateBorders"'))
  const borders = [...borderGroup.slice(0, borderGroup.indexOf('</g>')).matchAll(/\sd="([^"]*)"/g)].flatMap(([, path]) =>
    path.split('M').filter((line) => line.trim()).map((line) =>
      [...line.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [
        Number((90 - (Number(y) / height) * 180).toFixed(2)),
        Number(((Number(x) / width) * 360 - 180).toFixed(2)),
      ]),
    ),
  )

  return { flat, W, H, borders }
}

// ---------- The tiles ----------

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n >>> 0
})
function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  let crc = 0xffffffff
  for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4)
  return out
}

/** A PNG file of a square image. */
function png(pixels: Uint8Array, size: number): Buffer {
  const stride = size * 3
  const lines = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    // Each line as the difference with the pixel before, or the one above it: whichever is less.
    const above = (x: number) => (y ? pixels[(y - 1) * stride + x] : 0)
    const before = (x: number) => (x >= 3 ? pixels[y * stride + x - 3] : 0)
    let [up, left] = [0, 0]
    for (let x = 0; x < stride; x++) {
      up += Math.abs(pixels[y * stride + x] - above(x))
      left += Math.abs(pixels[y * stride + x] - before(x))
    }
    lines[y * (stride + 1)] = up < left ? 2 : 1
    for (let x = 0; x < stride; x++) lines[y * (stride + 1) + 1 + x] = pixels[y * stride + x] - (up < left ? above(x) : before(x))
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(lines, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ])
}

/** Cuts one face's tiles, at every level. Returns how many bytes they are. */
function cutFace(face: number, { flat, W, H }: Drawing): number {
  let bytes = 0
  for (let level = 0; level < LEVELS; level++) {
    // Further out, a pixel covers more of the drawing: the average of what's in it.
    const samples = 2 ** (LEVELS - 1 - level)
    for (let ty = 0; ty < 2 ** level; ty++) {
      for (let tx = 0; tx < 2 ** level; tx++) {
        const tile = { level, face, x: tx, y: ty }
        const pixels = new Uint8Array(SIZE * SIZE * 3)
        for (let py = 0; py < SIZE; py++) {
          for (let px = 0; px < SIZE; px++) {
            const sum = [0, 0, 0]
            for (let s = 0; s < samples * samples; s++) {
              // The first and last pixel are on the tile's edge, and the same as its neighbour's: no seams. The top of
              // the image is v = 1.
              const inside = (at: number, n: number) => Math.min(1, Math.max(0, (at + (n + 0.5) / samples - 0.5) / (SIZE - 1)))
              const { lat, lon } = tileToLatLon(tile, inside(px, s % samples), 1 - inside(py, Math.floor(s / samples)))
              const [fx, fy] = [((lon + 180) / 360) * W, Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H))]
              const [ix, iy] = [Math.floor(fx), Math.floor(fy)]
              const [ax, ay] = [fx - ix, fy - iy]
              for (let c = 0; c < 3; c++) {
                const at = (dx: number, dy: number) => flat[((iy + dy) * W + ((ix + dx) % W)) * 3 + c]
                sum[c] += (at(0, 0) * (1 - ax) + at(1, 0) * ax) * (1 - ay) + (at(0, 1) * (1 - ax) + at(1, 1) * ax) * ay
              }
            }
            // Even numbers only: nobody sees it, and the files are a lot smaller.
            pixels.set(sum.map((part) => Math.min(254, Math.round(part / (samples * samples) / 2) * 2)), (py * SIZE + px) * 3)
          }
        }
        const file = png(pixels, SIZE)
        writeFileSync(new URL(tilePath(tile), OUT), file)
        bytes += file.length
      }
    }
  }
  return bytes
}

// ---------- The work ----------

if (isMainThread) {
  console.log('Drawing the world…')
  const world = drawWorld()
  console.log('Cutting the tiles…')
  rmSync(OUT, { recursive: true, force: true })
  // The borders between regions are lines rather than part of the images: they stay thin up close.
  writeFileSync(new URL('../borders.json', OUT), JSON.stringify(world.borders))
  for (let level = 0; level < LEVELS; level++) mkdirSync(new URL(`${level}/`, OUT), { recursive: true })
  // Some of the computer's processors at once, but not all.
  const faces = Array.from({ length: FACES }, (_, n) => n)
  let bytes = 0
  await Promise.all(
    Array.from({ length: Math.min(FACES, Math.max(1, Math.floor(availableParallelism() / 2))) }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { ...world, borders: [] } })
      for (let face = faces.shift(); face !== undefined; face = faces.shift()) {
        worker.postMessage(face)
        const cut = await new Promise<number>((resolve, reject) => {
          worker.once('message', resolve)
          worker.once('error', reject)
        })
        bytes += cut
      }
      await worker.terminate()
    }),
  )
  console.log(`${FACES * ((4 ** LEVELS - 1) / 3)} tiles, ${(bytes / 1e6).toFixed(1)} MB.`)
} else {
  parentPort?.on('message', (face: number) => parentPort?.postMessage(cutFace(face, workerData as Drawing)))
}
