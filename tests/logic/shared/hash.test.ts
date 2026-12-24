import { expect, it } from 'vitest'
import { canonicalJson, sha256 } from '@/logic/shared/hash'

// Every id made from a name, and every ruleset's hash, comes from these: a change here would lose track of all of them.

it('is the same SHA-256 as the browser has, for every length around a block', async () => {
  for (const length of [0, 1, 3, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const text = 'aé🎲'.repeat(length).slice(0, length * 2)
    const own = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    expect(sha256(text)).toBe(Array.from(new Uint8Array(own), (byte) => byte.toString(16).padStart(2, '0')).join(''))
  }
})

it('writes the same value the same way, whatever order its keys are in', () => {
  expect(canonicalJson({ b: [1, { d: null, c: 'x' }], a: undefined })).toBe('{"b":[1,{"c":"x","d":null}]}')
  expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }))
  expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]))
})
