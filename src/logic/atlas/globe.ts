import { isMain, type HeightLine } from './heights'
import { focusOf, toVector, turnTo, type Size, type View } from './camera'
import { tilePath, tileToLatLon, type LatLon, type Tile } from './healpix'
import { OVERLAY_LEVELS, pickTiles, TILE_SIZE, tileKey } from './tiles'

// Draws the globe on a canvas, with WebGL: the images around it, the borders, and some air at the edge. Images load when
// they come into view; until then, a coarser one is in their place.

/** At most this many images in memory, and loading at once. */
const KEPT = 200
const AT_ONCE = 8

const GROUND_VERTEX = `#version 300 es
layout(location = 0) in vec3 place;
layout(location = 1) in vec2 inImage;
uniform mat3 turn;
// Where the shape's middle is, and how far below the camera. Its places are from there: from the middle of the globe, the
// numbers wouldn't be precise enough up close.
uniform vec3 middle;
uniform float below;
uniform vec2 scale;
uniform float distance;
out vec3 at;
out vec2 uv;
void main() {
  vec3 from = turn * place;
  at = middle + from;
  uv = inImage;
  gl_Position = vec4(at.xy * scale, 0.0, below - from.z);
}`
const GROUND_FRAGMENT = `#version 300 es
precision highp float;
in vec3 at;
in vec2 uv;
uniform sampler2D image;
uniform sampler2D whose;
// Which part of that image: where it begins, and how much of it.
uniform vec3 part;
uniform float cultures;
uniform float distance;
uniform vec4 line;
out vec4 color;
void main() {
  if (at.z * distance < 1.0) discard;
  float facing = dot(normalize(at), normalize(vec3(0.0, 0.0, distance) - at));
  if (line.a > 0.0) { color = vec4(line.rgb, line.a * smoothstep(0.0, 0.3, facing)); return; }
  vec3 ground = texture(image, uv).rgb;
  if (cultures > 0.0) {
    vec4 theirs = texture(whose, part.xy + uv * part.z) * cultures;
    // As a glaze: the land still shows through.
    float light = dot(ground, vec3(0.33));
    ground = mix(ground, vec3(light), theirs.a) * (1.0 - theirs.a) + theirs.rgb * (0.6 + 0.7 * light);
  }
  vec3 lit = ground * mix(0.5, 1.04, smoothstep(0.0, 0.65, facing));
  color = vec4(mix(vec3(0.56, 0.74, 0.88), lit, 0.45 + 0.55 * smoothstep(0.0, 0.45, facing)), 1.0);
}`
const AIR_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`
const AIR_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 middle;
uniform float radius;
out vec4 color;
void main() {
  float away = length(gl_FragCoord.xy - middle) / radius - 1.0;
  float glow = away < 0.0 ? smoothstep(-0.02, 0.0, away) * 0.55 : 0.55 * exp(-away * 22.0);
  color = vec4(vec3(0.5, 0.7, 0.88) * glow, glow);
}`

/**
 * Steps along a tile's side, at level 0. Halved with every level, so tiles of different levels meet exactly. Not below the
 * fewest: up close, the ground would have corners.
 */
const STEPS = 64
const FEWEST = 16

export interface Globe {
  /** Draws it, as soon as the browser is ready for it. */
  show(view: View): void
  setBorders(lines: LatLon[][]): void
  /** The lines of equal height, or none. */
  setHeights(lines: readonly HeightLine[]): void
  /** Whether the land is coloured by who lives there. */
  setCultures(shown: boolean): void
  dispose(): void
}

/** Null when the browser can't do it. `folder`: where the images are, in tiles and cultures. `onFailed`: an image couldn't be loaded. */
export function createGlobe(canvas: HTMLCanvasElement, folder: string, onFailed: () => void): Globe | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true })
  if (!gl) return null

  function program(vertex: string, fragment: string) {
    const made = gl!.createProgram()
    for (const [type, source] of [[gl!.VERTEX_SHADER, vertex], [gl!.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl!.createShader(type)!
      gl!.shaderSource(shader, source)
      gl!.compileShader(shader)
      gl!.attachShader(made, shader)
    }
    gl!.linkProgram(made)
    if (!gl!.getProgramParameter(made, gl!.LINK_STATUS) && !gl!.isContextLost()) throw new Error(gl!.getProgramInfoLog(made) ?? 'WebGL')
    return { made, at: (name: string) => gl!.getUniformLocation(made, name) }
  }

  const shapes = new Map<string, { vertices: WebGLVertexArrayObject; count: number }>()
  const images = new Map<string, { texture: WebGLTexture | null; used: number }>()
  const failed = new Set<string>()
  const loading = new Set<string>()
  let ground = program(GROUND_VERTEX, GROUND_FRAGMENT)
  let air = program(AIR_VERTEX, AIR_FRAGMENT)
  let borders: LatLon[][] = []
  let cultures = false
  let nothing: WebGLTexture | null = null
  let borderShape: { vertices: WebGLVertexArrayObject; count: number } | null = null
  let heights: readonly HeightLine[] = []
  /** The main lines, and the ones in between. */
  let heightShapes: { vertices: WebGLVertexArrayObject; count: number }[] | null = null
  let view: View | null = null
  let frame = 0
  let drawn = 0
  let gone = false

  function vertexArray(numbers: number[], indices?: number[]) {
    const vertices = gl!.createVertexArray()!
    gl!.bindVertexArray(vertices)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer())
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(numbers), gl!.STATIC_DRAW)
    gl!.enableVertexAttribArray(0)
    gl!.vertexAttribPointer(0, 3, gl!.FLOAT, false, 20, 0)
    gl!.enableVertexAttribArray(1)
    gl!.vertexAttribPointer(1, 2, gl!.FLOAT, false, 20, 12)
    if (indices) {
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, gl!.createBuffer())
      gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl!.STATIC_DRAW)
    }
    gl!.bindVertexArray(null)
    return { vertices, count: indices?.length ?? numbers.length / 5 }
  }

  /** The tile bent around the globe, from its own middle: a grid of small triangles. */
  function shapeOf(tile: Tile, size: number) {
    const key = tileKey(tile)
    let shape = shapes.get(key)
    if (!shape) {
      const steps = Math.max(FEWEST, STEPS >> tile.level)
      const middle = toVector(tileToLatLon(tile, 0.5, 0.5))
      const numbers: number[] = []
      const indices: number[] = []
      for (let j = 0; j <= steps; j++) {
        for (let i = 0; i <= steps; i++) {
          const [u, v] = [i / steps, j / steps]
          // Neighbours share their outermost pixels: from the middle of the first one to the middle of the last.
          const pixel = (part: number) => (0.5 + part * (size - 1)) / size
          numbers.push(...toVector(tileToLatLon(tile, u, v)).map((part, n) => part - middle[n]), pixel(u), pixel(1 - v))
          if (i === steps || j === steps) continue
          const n = j * (steps + 1) + i
          indices.push(n, n + 1, n + steps + 1, n + 1, n + steps + 2, n + steps + 1)
        }
      }
      shape = vertexArray(numbers, indices)
      shapes.set(key, shape)
    }
    return shape
  }

  /** What an image is kept as: the land is "1/4/0/1", who lives there "cultures/1/4/0/1". */
  const keyOf = (tile: Tile, of: 'tiles' | 'cultures') => (of === 'tiles' ? '' : 'cultures/') + tileKey(tile)

  function load(tile: Tile, of: 'tiles' | 'cultures' = 'tiles') {
    const key = keyOf(tile, of)
    if (images.has(key) || failed.has(key) || loading.has(key) || loading.size >= AT_ONCE) return
    loading.add(key)
    const image = new Image()
    image.onload = () => {
      loading.delete(key)
      if (gone || gl!.isContextLost()) return
      const texture = gl!.createTexture()
      gl!.bindTexture(gl!.TEXTURE_2D, texture)
      // With its edges faded in, not darkened, where there's nobody.
      gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE, image)
      gl!.generateMipmap(gl!.TEXTURE_2D)
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR)
      for (const side of [gl!.TEXTURE_WRAP_S, gl!.TEXTURE_WRAP_T]) gl!.texParameteri(gl!.TEXTURE_2D, side, gl!.CLAMP_TO_EDGE)
      images.set(key, { texture, used: drawn })
      ask()
    }
    image.onerror = () => {
      loading.delete(key)
      failed.add(key)
      if (!gone) onFailed()
      ask()
    }
    image.src = `${folder}${of}/${tilePath(tile)}.${of === 'tiles' ? 'jpg' : 'png'}`
  }

  /** Lines on the ground, from the middle of the globe. */
  const shapeOfLines = (lines: readonly LatLon[][]) =>
    vertexArray(lines.flatMap((line) => line.slice(1).flatMap((to, n) => [...toVector(line[n]), 0, 0, ...toVector(to), 0, 0])))

  const parentOf = ({ level, face, x, y }: Tile): Tile => ({ level: level - 1, face, x: x >> 1, y: y >> 1 })

  function draw() {
    frame = 0
    if (!view || gone || gl!.isContextLost()) return
    drawn++
    const density = Math.min(2, window.devicePixelRatio || 1)
    const size: Size = { width: canvas.clientWidth, height: canvas.clientHeight }
    if (!size.width || !size.height) return
    const [width, height] = [Math.round(size.width * density), Math.round(size.height * density)]
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    gl!.viewport(0, 0, width, height)
    gl!.clearColor(0, 0, 0, 0)
    gl!.clear(gl!.COLOR_BUFFER_BIT)
    gl!.enable(gl!.BLEND)
    gl!.blendFuncSeparate(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA, gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA)

    const distance = 1 + view.altitude
    const focus = focusOf(size, view.altitude)

    // What to draw: each image, or the finest one around it that's here already. Coarse ones first, under the others.
    const wanted = pickTiles(view, size, density)
    const here = new Map<string, Tile>()
    for (const tile of wanted) {
      load(tile)
      let shown = tile
      while (shown.level > 0 && !images.has(tileKey(shown))) shown = parentOf(shown)
      if (images.has(tileKey(shown))) here.set(tileKey(shown), shown)
      else load(shown)
    }

    gl!.useProgram(ground.made)
    gl!.uniformMatrix3fv(ground.at('turn'), true, turnTo(view))
    gl!.uniform2f(ground.at('scale'), (2 * focus) / size.width, (2 * focus) / size.height)
    gl!.uniform1f(ground.at('distance'), distance)
    gl!.uniform4f(ground.at('line'), 0, 0, 0, 0)
    gl!.uniform1i(ground.at('image'), 0)
    gl!.uniform1i(ground.at('whose'), 1)
    // Fades close by: in a city it says nothing about who lives in which street.
    const glaze = cultures ? 0.62 * Math.min(1, Math.max(0, (view.altitude - 0.02) / 0.06)) : 0
    gl!.uniform1f(ground.at('cultures'), glaze)
    if (!nothing) {
      nothing = gl!.createTexture()
      gl!.bindTexture(gl!.TEXTURE_2D, nothing)
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array(4))
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST)
    }
    const turned = turnTo(view)
    const from = ([x, y, z]: readonly number[]) => {
      const middle = [0, 3, 6].map((row) => turned[row] * x + turned[row + 1] * y + turned[row + 2] * z)
      gl!.uniform3f(ground.at('middle'), middle[0], middle[1], middle[2])
      gl!.uniform1f(ground.at('below'), distance - middle[2])
    }
    for (const tile of [...here.values()].sort((a, b) => a.level - b.level)) {
      const image = images.get(tileKey(tile))!
      image.used = drawn
      gl!.activeTexture(gl!.TEXTURE1)
      // Closer by than those images go: a part of the last one.
      let whose = tile
      while (whose.level >= OVERLAY_LEVELS) whose = parentOf(whose)
      const theirs = images.get(keyOf(whose, 'cultures'))
      if (glaze) {
        load(whose, 'cultures')
        if (theirs) theirs.used = drawn
      }
      const parts = 2 ** (tile.level - whose.level)
      // From the middle of its first pixel to the middle of its last, as in shapeOf. The top of an image is north.
      const start = (n: number) => (0.5 + (n * (TILE_SIZE - 1) - 0.5) / parts) / TILE_SIZE
      gl!.uniform3f(ground.at('part'), start(tile.x - whose.x * parts), start(parts - 1 - (tile.y - whose.y * parts)), 1 / parts)
      gl!.bindTexture(gl!.TEXTURE_2D, (glaze && theirs?.texture) || nothing)
      gl!.activeTexture(gl!.TEXTURE0)
      gl!.bindTexture(gl!.TEXTURE_2D, image.texture)
      const { vertices, count } = shapeOf(tile, TILE_SIZE)
      from(toVector(tileToLatLon(tile, 0.5, 0.5)))
      gl!.bindVertexArray(vertices)
      gl!.drawElements(gl!.TRIANGLES, count, gl!.UNSIGNED_SHORT, 0)
    }
    if (heights.length) {
      heightShapes ??= [true, false].map((main) => shapeOfLines(heights.filter(({ metres }) => isMain(metres) === main).map(({ line }) => line)))
      from([0, 0, 0])
      // From far away the lines in between would be one brown smudge.
      const between = 0.5 * Math.min(1, Math.max(0, (1.3 - view.altitude) / 0.6))
      const main = Math.min(0.85, Math.max(0.15, 0.85 - (view.altitude - 0.8) * 0.45))
      heightShapes.forEach(({ vertices, count }, n) => {
        // Without any colour, the ground would be drawn along them instead.
        if (n && !between) return
        gl!.uniform4f(ground.at('line'), 0.25, 0.13, 0.05, n ? between : main)
        gl!.bindVertexArray(vertices)
        gl!.drawArrays(gl!.LINES, 0, count)
      })
    }
    if (borders.length) {
      borderShape ??= shapeOfLines(borders)
      gl!.uniform4f(ground.at('line'), 0.3, 0.1, 0.06, 0.75)
      from([0, 0, 0])
      gl!.bindVertexArray(borderShape.vertices)
      gl!.drawArrays(gl!.LINES, 0, borderShape.count)
    }

    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA)
    gl!.useProgram(air.made)
    gl!.bindVertexArray(null)
    gl!.uniform2f(air.at('middle'), width / 2, height / 2)
    gl!.uniform1f(air.at('radius'), (focus * density) / Math.sqrt(distance * distance - 1))
    gl!.drawArrays(gl!.TRIANGLES, 0, 3)

    // Not on screen for the longest: out of memory. The 12 of the whole globe stay.
    if (images.size > KEPT) {
      const old = [...images].filter(([key, { used }]) => used < drawn && !key.startsWith('0/')).sort((a, b) => a[1].used - b[1].used)
      for (const [key, { texture }] of old.slice(0, images.size - KEPT)) {
        gl!.deleteTexture(texture)
        images.delete(key)
      }
    }
  }

  function ask() {
    if (!frame && !gone) frame = requestAnimationFrame(draw)
  }

  // A browser can take WebGL away for a while, e.g. on a phone that was locked: everything is made again then.
  const lost = (event: Event) => event.preventDefault()
  const restored = () => {
    shapes.clear()
    images.clear()
    borderShape = null
    heightShapes = null
    nothing = null
    ground = program(GROUND_VERTEX, GROUND_FRAGMENT)
    air = program(AIR_VERTEX, AIR_FRAGMENT)
    ask()
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)

  return {
    setCultures(shown) {
      cultures = shown
      ask()
    },
    show(next) {
      view = next
      ask()
    },
    setBorders(lines) {
      borders = lines
      borderShape = null
      ask()
    },
    setHeights(lines) {
      heights = lines
      for (const { vertices } of heightShapes ?? []) gl.deleteVertexArray(vertices)
      heightShapes = null
      ask()
    },
    dispose() {
      gone = true
      cancelAnimationFrame(frame)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      for (const { texture } of images.values()) gl.deleteTexture(texture)
    },
  }
}
