export const WORD_LEN = 5
export const MAX_GUESSES = 6
export const MAX_PLAYERS = 4
export const COLORS = ['#ffd23f', '#ff6b6b', '#4dabf7', '#69db7c']

export type Mark = 'hit' | 'near' | 'miss'

export interface Guess {
  word: string
  by: string
  marks: Mark[]
}

export interface Player {
  id: string
  nick: string
  color: string
  draft: string
  online: boolean
}

export interface GameState {
  date: string
  solution: string
  players: Player[]
  guesses: Guess[]
  revealing: boolean
  status: 'playing' | 'won' | 'lost'
}

export type Intent =
  | { t: 'join'; nick: string; pid: string }
  | { t: 'draft'; letters: string }
  | { t: 'submit'; word: string }
  | { t: 'leave' } // host only, when a connection drops: never accepted from a client

// Standard Wordle scoring: exact hits first, then near marks limited by the remaining count of each letter.
export function score(guess: string, solution: string): Mark[] {
  const marks: Mark[] = Array.from(guess, () => 'miss')
  const left: Record<string, number> = {}
  for (let i = 0; i < guess.length; i++) {
    if (guess[i] === solution[i]) marks[i] = 'hit'
    else left[solution[i]] = (left[solution[i]] ?? 0) + 1
  }
  for (let i = 0; i < guess.length; i++) {
    if (marks[i] === 'hit') continue
    if ((left[guess[i]] ?? 0) > 0) {
      marks[i] = 'near'
      left[guess[i]]--
    }
  }
  return marks
}

export function newGame(date: string, solution: string, nick: string, id: string): GameState {
  return {
    date,
    solution,
    players: [{ id, nick, color: COLORS[0], draft: '', online: true }],
    guesses: [],
    revealing: false,
    status: 'playing',
  }
}

// Pure: the host and every client run this same function. `by` is the player id.
export function applyIntent(
  s: GameState,
  by: string,
  intent: Intent,
  isValid: (word: string) => boolean,
): { state: GameState; invalid: boolean; full?: boolean } {
  if (intent.t === 'join') {
    // a known player id comes back to its own seat and colour, with the nick it typed now
    if (s.players.some((p) => p.id === by)) {
      const players = s.players.map((p) => (p.id === by ? { ...p, nick: intent.nick, online: true } : p))
      return { state: { ...s, players }, invalid: false }
    }
    const nick = intent.nick
    const player = (color: string): Player => ({ id: by, nick, color, draft: '', online: true })
    if (s.players.length < MAX_PLAYERS) return { state: { ...s, players: [...s.players, player(COLORS[s.players.length])] }, invalid: false }
    // full: a new player takes the seat, and colour, of the first offline player
    const off = s.players.find((p) => !p.online)
    if (!off) return { state: s, invalid: false, full: true }
    return { state: { ...s, players: s.players.map((p) => (p === off ? player(off.color) : p)) }, invalid: false }
  }

  if (intent.t === 'leave') {
    const players = s.players.map((p) => (p.id === by ? { ...p, online: false, draft: '' } : p))
    return { state: { ...s, players }, invalid: false }
  }

  // only seated players play: a connection that was refused a seat sends intents with an unknown id
  if (!s.players.some((p) => p.id === by)) return { state: s, invalid: false }
  if (s.revealing || s.status !== 'playing') return { state: s, invalid: false }

  if (intent.t === 'draft') {
    const letters = intent.letters.toLowerCase().replace(/[^a-z]/g, '').slice(0, WORD_LEN)
    const players = s.players.map((p) => (p.id === by ? { ...p, draft: letters } : p))
    return { state: { ...s, players }, invalid: false }
  }

  const word = intent.word.toLowerCase().replace(/[^a-z]/g, '')
  if (word.length !== WORD_LEN || !isValid(word)) return { state: s, invalid: true }

  const guesses = [...s.guesses, { word, by, marks: score(word, s.solution) }]
  const won = word === s.solution
  const status = won ? 'won' : guesses.length >= MAX_GUESSES ? 'lost' : 'playing'
  return {
    state: {
      ...s,
      guesses,
      revealing: true,
      status,
      players: s.players.map((p) => ({ ...p, draft: '' })),
    },
    invalid: false,
  }
}

export function endReveal(s: GameState): GameState {
  return s.revealing ? { ...s, revealing: false } : s
}
