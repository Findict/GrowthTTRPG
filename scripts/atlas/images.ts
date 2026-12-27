// Writing image files, without needing anything installed: JPEG for the land (small, and nothing in it has to be exact),
// and PNG for the cultures (parts of those can be seen through).

import { crc32, deflateSync } from 'node:zlib'

// ---------- PNG ----------

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

/** A PNG file of a square image, with 4 numbers per pixel: red, green, blue, and how much of it there is. */
export function png(pixels: Uint8Array, size: number): Buffer {
  const stride = size * 4
  const lines = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    // Each line as the difference with the pixel before, or the one above it: whichever is less.
    const above = (x: number) => (y ? pixels[(y - 1) * stride + x] : 0)
    const before = (x: number) => (x >= 4 ? pixels[y * stride + x - 4] : 0)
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
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(lines, { level: 6 })),
    chunk('IEND', new Uint8Array()),
  ])
}

// ---------- JPEG ----------

// The plainest kind there is (baseline, with the example tables of the standard, ITU T.81 annex K).

/** From 1 to 100: higher looks better, and is larger. */
const QUALITY = 82

const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99]
const CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array<number>(32).fill(99)]
/** From low frequencies to high ones: where each comes from in a block of 8 × 8. */
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]

const bytes = (hex: string) => [...Buffer.from(hex.replaceAll(' ', ''), 'hex')]
/** How many codes there are of each length, from 1 to 16 bits, and what they stand for. */
const TABLES = [
  { id: 0x00, counts: bytes('00010501010101010100000000000000'), values: bytes('000102030405060708090a0b') },
  {
    id: 0x10,
    counts: bytes('0002010303020403050504040000017d'),
    values: bytes(
      '01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa',
    ),
  },
  { id: 0x01, counts: bytes('00030101010101010101010000000000'), values: bytes('000102030405060708090a0b') },
  {
    id: 0x11,
    counts: bytes('00020102040403040705040400010277'),
    values: bytes(
      '0001020311040521310612415107617113223281081442 91a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa',
    ),
  },
]
/** The code of each value, and how many bits it is. */
const [DC_LUMA, AC_LUMA, DC_CHROMA, AC_CHROMA] = TABLES.map(({ counts, values }) => {
  const codes: [number, number][] = []
  let [code, n] = [0, 0]
  counts.forEach((count, length) => {
    for (let k = 0; k < count; k++) codes[values[n++]] = [code++, length + 1]
    code <<= 1
  })
  return codes
})

const scaled = (table: number[]) => {
  const scale = QUALITY < 50 ? 5000 / QUALITY : 200 - QUALITY * 2
  return table.map((value) => Math.min(255, Math.max(1, Math.floor((value * scale + 50) / 100))))
}
const [LUMA_STEPS, CHROMA_STEPS] = [scaled(LUMA), scaled(CHROMA)]

/** The cosines of each frequency (row) at each pixel (column). */
const COSINES = Float64Array.from({ length: 64 }, (_, i) => {
  const [k, n] = [i >> 3, i & 7]
  return (k ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * n + 1) * k * Math.PI) / 16)
})

/** A JPEG file of a square image, with red, green and blue for each pixel. Its size has to be a multiple of 8. */
export function jpeg(pixels: Uint8Array, size: number): Buffer {
  const out = Buffer.alloc(size * size * 4 + 1024)
  let at = 0
  const put = (...values: number[]) => {
    for (const value of values) out[at++] = value
  }
  const word = (value: number) => put(value >> 8, value & 255)

  put(0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0)
  for (const [id, steps] of [LUMA_STEPS, CHROMA_STEPS].entries()) put(0xff, 0xdb, 0, 67, id, ...ZIGZAG.map((n) => steps[n]))
  put(0xff, 0xc0, 0, 17, 8)
  word(size)
  word(size)
  put(3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1)
  for (const { id, counts, values } of TABLES) {
    put(0xff, 0xc4)
    word(19 + values.length)
    put(id, ...counts, ...values)
  }
  put(0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0)

  let [held, count] = [0, 0]
  const bits = (value: number, length: number) => {
    for (let n = length - 1; n >= 0; n--) {
      held = (held << 1) | ((value >> n) & 1)
      if (++count < 8) continue
      out[at++] = held
      if (held === 0xff) out[at++] = 0
      held = count = 0
    }
  }
  /** A number as how many bits it takes, and those bits. */
  const lengthOf = (value: number) => 32 - Math.clz32(Math.abs(value))
  const number = (value: number, length: number) => bits(value < 0 ? value + (1 << length) - 1 : value, length)

  const [block, half] = [new Float64Array(64), new Float64Array(64)]
  const found = new Int32Array(64)
  const last = [0, 0, 0]
  function write(channel: number) {
    const steps = channel ? CHROMA_STEPS : LUMA_STEPS
    const [dc, ac] = channel ? [DC_CHROMA, AC_CHROMA] : [DC_LUMA, AC_LUMA]
    // From pixels to frequencies: first along the rows, then along the columns.
    for (let y = 0; y < 8; y++) {
      for (let k = 0; k < 8; k++) {
        let sum = 0
        for (let n = 0; n < 8; n++) sum += block[y * 8 + n] * COSINES[k * 8 + n]
        half[y * 8 + k] = sum
      }
    }
    for (let x = 0; x < 8; x++) {
      for (let k = 0; k < 8; k++) {
        let sum = 0
        for (let n = 0; n < 8; n++) sum += half[n * 8 + x] * COSINES[k * 8 + n]
        found[k * 8 + x] = Math.round(sum / steps[k * 8 + x])
      }
    }
    const change = found[0] - last[channel]
    last[channel] = found[0]
    const length = lengthOf(change)
    bits(...dc[length])
    number(change, length)
    let zeros = 0
    for (let n = 1; n < 64; n++) {
      const value = found[ZIGZAG[n]]
      if (!value) {
        zeros++
        continue
      }
      for (; zeros > 15; zeros -= 16) bits(...ac[0xf0])
      const long = lengthOf(value)
      bits(...ac[(zeros << 4) | long])
      number(value, long)
      zeros = 0
    }
    if (zeros) bits(...ac[0])
  }

  // Lightness, and how blue and how red.
  const PARTS = [
    [0.299, 0.587, 0.114, -128],
    [-0.168736, -0.331264, 0.5, 0],
    [0.5, -0.418688, -0.081312, 0],
  ]
  for (let top = 0; top < size; top += 8) {
    for (let left = 0; left < size; left += 8) {
      PARTS.forEach(([red, green, blue, more], channel) => {
        for (let n = 0; n < 64; n++) {
          const i = ((top + (n >> 3)) * size + left + (n & 7)) * 3
          block[n] = pixels[i] * red + pixels[i + 1] * green + pixels[i + 2] * blue + more
        }
        write(channel)
      })
    }
  }
  if (count) bits(0x7f, 8 - count)
  put(0xff, 0xd9)
  return out.subarray(0, at)
}
