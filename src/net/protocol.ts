import type { GameState, Intent } from '../game/logic'

// host -> client
export type Msg =
  | { t: 'state'; state: GameState }
  | { t: 'invalid'; to: string } // shake for one player only
  | { t: 'end' } // the host left: the game is over for everyone
  | { t: 'full' } // no seat for this join; the client closes its side

export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function newCode(): string {
  return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
}

// Trust boundary: a client is untrusted, so every incoming intent is shape-checked and length-capped here.
export function parseIntent(d: unknown): Intent | null {
  if (typeof d !== 'object' || d === null) return null
  const o = d as Record<string, unknown>
  if (o.t === 'join' && typeof o.nick === 'string' && typeof o.pid === 'string') {
    const nick = o.nick.trim().slice(0, 12)
    const pid = o.pid
    return nick && pid.length >= 1 && pid.length <= 36 ? { t: 'join', nick, pid } : null
  }
  if (o.t === 'draft' && typeof o.letters === 'string') return { t: 'draft', letters: o.letters.slice(0, 20) }
  if (o.t === 'submit' && typeof o.word === 'string') return { t: 'submit', word: o.word.slice(0, 20) }
  return null
}

export function parseMsg(d: unknown): Msg | null {
  if (typeof d !== 'object' || d === null) return null
  const o = d as Record<string, unknown>
  if (o.t === 'state' && typeof o.state === 'object' && o.state !== null) return o as unknown as Msg
  if (o.t === 'invalid') return { t: 'invalid', to: String(o.to ?? '') }
  if (o.t === 'end') return { t: 'end' }
  if (o.t === 'full') return { t: 'full' }
  return null
}
