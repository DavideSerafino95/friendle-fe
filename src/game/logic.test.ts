import { describe, expect, it } from 'vitest'
import { applyIntent, endReveal, newGame, score, type GameState } from './logic'

const any = () => true
const H = 'hit', N = 'near', M = 'miss'

describe('score', () => {
  it('marks repeated letters only as many times as they appear in the solution', () => {
    // solution abide has one e: the first e is near, the second is miss
    expect(score('speed', 'abide')).toEqual([M, M, N, M, N])
  })

  it('hits win over near for duplicates', () => {
    expect(score('geese', 'crane')).toEqual([M, M, M, M, H])
  })

  it('handles double letters in the solution', () => {
    // llama has two l's, so both l's in hello are near
    expect(score('hello', 'llama')).toEqual([M, M, N, N, M])
  })

  it('all hits on a correct guess', () => {
    expect(score('crane', 'crane')).toEqual([H, H, H, H, H])
  })
})

describe('applyIntent', () => {
  const base = (): GameState => newGame('2026-11-30', 'crane', 'ann', 'p1')

  it('sanitizes drafts to lowercase letters, max 5', () => {
    const { state } = applyIntent(base(), 'p1', { t: 'draft', letters: 'Cr-a1nes' }, any)
    expect(state.players[0].draft).toBe('crane')
  })

  it('invalid word shakes without consuming the attempt', () => {
    const { state, invalid } = applyIntent(base(), 'p1', { t: 'submit', word: 'xxxxx' }, () => false)
    expect(invalid).toBe(true)
    expect(state.guesses).toHaveLength(0)
    expect(state.revealing).toBe(false)
  })

  it('valid submit uses the attempt for everyone, clears drafts, starts reveal', () => {
    let s = applyIntent(base(), 'p2', { t: 'join', nick: 'bob', pid: 'p2' }, any).state
    s = applyIntent(s, 'p1', { t: 'draft', letters: 'cra' }, any).state
    s = applyIntent(s, 'p2', { t: 'draft', letters: 'slate' }, any).state
    const r = applyIntent(s, 'p1', { t: 'submit', word: 'slate' }, any)
    expect(r.state.guesses).toHaveLength(1)
    expect(r.state.guesses[0].by).toBe('p1')
    expect(r.state.revealing).toBe(true)
    expect(r.state.players.every((p) => p.draft === '')).toBe(true)
  })

  it('ignores a second submit while revealing', () => {
    const first = applyIntent(base(), 'p1', { t: 'submit', word: 'slate' }, any).state
    const second = applyIntent(first, 'p1', { t: 'submit', word: 'trace' }, any)
    expect(second.state.guesses).toHaveLength(1)
    expect(second.invalid).toBe(false)
  })

  it('wins on the solution and ends the game', () => {
    const s = applyIntent(base(), 'p1', { t: 'submit', word: 'crane' }, any).state
    expect(s.status).toBe('won')
  })

  it('loses after six attempts', () => {
    let s = base()
    for (const w of ['slate', 'trace', 'adieu', 'audio', 'piano', 'pilot']) {
      s = endReveal(applyIntent(s, 'p1', { t: 'submit', word: w }, any).state)
    }
    expect(s.guesses).toHaveLength(6)
    expect(s.status).toBe('lost')
  })

  it('caps the game at four players and flags the fifth join as full', () => {
    let s = base()
    for (const id of ['p2', 'p3', 'p4']) s = applyIntent(s, id, { t: 'join', nick: id, pid: id }, any).state
    const fifth = applyIntent(s, 'p5', { t: 'join', nick: 'p5', pid: 'p5' }, any)
    expect(fifth.full).toBe(true)
    expect(fifth.state.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(applyIntent(s, 'p2', { t: 'join', nick: 'p2', pid: 'p2' }, any).full).toBeFalsy() // a seated player is never full
  })

  it('join is idempotent and allowed mid-game', () => {
    const s = applyIntent(base(), 'p2', { t: 'join', nick: 'bob', pid: 'p2' }, any).state
    const again = applyIntent(s, 'p2', { t: 'join', nick: 'bob', pid: 'p2' }, any).state
    expect(again.players.map((p) => p.id)).toEqual(['p1', 'p2'])
  })

  it('a rejoin with a known pid keeps its seat and colour and takes the new nick', () => {
    let s = applyIntent(base(), 'p2', { t: 'join', nick: 'bob', pid: 'p2' }, any).state
    s = applyIntent(s, 'p3', { t: 'join', nick: 'cy', pid: 'p3' }, any).state
    const back = applyIntent(s, 'p2', { t: 'join', nick: 'bobby', pid: 'p2' }, any).state
    expect(back.players).toHaveLength(3)
    expect(back.players[1]).toEqual({ id: 'p2', nick: 'bobby', color: back.players[1].color, draft: '', online: true })
    expect(back.players[1].color).toBe(s.players[1].color)
  })

  it('a dropped player goes offline with no draft, and comes back online on rejoin', () => {
    let s = applyIntent(base(), 'p2', { t: 'join', nick: 'bob', pid: 'p2' }, any).state
    s = applyIntent(s, 'p2', { t: 'draft', letters: 'sl' }, any).state
    s = applyIntent(s, 'p2', { t: 'leave' }, any).state
    expect(s.players[1]).toMatchObject({ id: 'p2', online: false, draft: '' })
    s = applyIntent(s, 'p2', { t: 'join', nick: 'bob', pid: 'p2' }, any).state
    expect(s.players[1]).toMatchObject({ id: 'p2', online: true })
  })

  it('a fifth player takes the seat and colour of the first offline player', () => {
    let s = base()
    for (const id of ['p2', 'p3', 'p4']) s = applyIntent(s, id, { t: 'join', nick: id, pid: id }, any).state
    const offColor = s.players[2].color
    s = applyIntent(s, 'p3', { t: 'leave' }, any).state
    s = applyIntent(s, 'p5', { t: 'join', nick: 'eve', pid: 'p5' }, any).state
    expect(s.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p5', 'p4'])
    expect(s.players[2]).toMatchObject({ nick: 'eve', color: offColor, online: true })
  })

  it('ignores intents from a player id that has no seat', () => {
    const r = applyIntent(base(), 'ghost', { t: 'submit', word: 'slate' }, any)
    expect(r.state.guesses).toHaveLength(0)
    expect(r.invalid).toBe(false)
  })
})
