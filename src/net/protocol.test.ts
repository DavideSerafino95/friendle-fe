import { describe, expect, it } from 'vitest'
import { newCode, parseIntent, parseMsg } from './protocol'

describe('parseIntent', () => {
  it('accepts well-formed intents', () => {
    expect(parseIntent({ t: 'join', nick: ' ann ', pid: 'u-1' })).toEqual({ t: 'join', nick: 'ann', pid: 'u-1' })
    expect(parseIntent({ t: 'draft', letters: 'cr' })).toEqual({ t: 'draft', letters: 'cr' })
    expect(parseIntent({ t: 'submit', word: 'crane' })).toEqual({ t: 'submit', word: 'crane' })
  })

  it('rejects junk and wrong types', () => {
    expect(parseIntent(null)).toBeNull()
    expect(parseIntent('join')).toBeNull()
    expect(parseIntent({ t: 'join', nick: 42, pid: 'u-1' })).toBeNull()
    expect(parseIntent({ t: 'join', nick: '   ', pid: 'u-1' })).toBeNull()
    expect(parseIntent({ t: 'join', nick: 'ann' })).toBeNull() // no pid, no seat
    expect(parseIntent({ t: 'end' })).toBeNull() // clients may not send end
  })

  it('caps nick and word length, and refuses a pid that is empty or too long', () => {
    expect(parseIntent({ t: 'join', nick: 'x'.repeat(50), pid: 'u' })).toEqual({ t: 'join', nick: 'x'.repeat(12), pid: 'u' })
    expect(parseIntent({ t: 'join', nick: 'ann', pid: '' })).toBeNull()
    expect(parseIntent({ t: 'join', nick: 'ann', pid: 'p'.repeat(37) })).toBeNull()
    expect(parseIntent({ t: 'submit', word: 'y'.repeat(999) })).toEqual({ t: 'submit', word: 'y'.repeat(20) })
  })
})

describe('parseMsg', () => {
  it('accepts state, invalid and end; rejects the rest', () => {
    expect(parseMsg({ t: 'end' })).toEqual({ t: 'end' })
    expect(parseMsg({ t: 'full' })).toEqual({ t: 'full' })
    expect(parseMsg({ t: 'state', state: {} })?.t).toBe('state')
    expect(parseMsg({ t: 'state' })).toBeNull()
    expect(parseMsg({ t: 'hack' })).toBeNull()
  })
})

describe('newCode', () => {
  it('makes 6 chars from the unambiguous alphabet', () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/)
  })
})
