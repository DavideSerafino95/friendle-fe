import { defineStore } from 'pinia'
import { ref } from 'vue'
import { endReveal, newGame, type GameState, type Intent } from '../game/logic'
import { loadSolution, todayKey } from '../game/words'
import { HOST_ID, hostGame, joinGame, type Session } from '../net/room'
import { newCode } from '../net/protocol'

const HOST_KEY = 'friendle-host' // host's in-progress game, to resume after a reload
const DONE_KEY = 'friendle-done' // date of the game this device already finished
const SEAT_KEY = 'friendle-client' // this device's seat in a game it joined today, to come back to after a reload

interface Seat {
  date: string
  code: string
  nick: string
  pid: string
}

function readStorage<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function writeStorage(key: string, value: unknown | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // blocked storage: the game still works, it just will not survive a reload
  }
}

export const useGame = defineStore('game', () => {
  const game = ref<GameState | null>(null)
  const role = ref<'none' | 'host' | 'client'>('none')
  const code = ref('')
  const myId = ref('')
  // this device's draft is kept locally: the host's echo lags behind fast typing
  const draft = ref('')
  const error = ref('')
  const busy = ref(false)
  const shakeTick = ref(0) // bumps on each invalid submit for this device's player
  const blocked = ref(readStorage<string>(DONE_KEY) === todayKey()) // one game per day per device
  const seat = ref(readSeat())

  let session: Session | undefined

  function readSeat(): Seat | null {
    const s = readStorage<Seat>(SEAT_KEY)
    return s?.date === todayKey() ? s : null
  }
  function setSeat(v: Seat | null) {
    seat.value = v
    writeStorage(SEAT_KEY, v)
  }

  function markDone() {
    writeStorage(DONE_KEY, todayKey())
    blocked.value = true
  }

  function attach(s: Session, c: string, r: 'host' | 'client', id: string, state: GameState) {
    session = s
    code.value = c
    role.value = r
    myId.value = id
    game.value = state
    draft.value = ''
    error.value = ''
  }

  // A new guess (from anyone) clears every draft; a rejected word keeps ours, so only resync then.
  function receive(s: GameState) {
    if (!game.value || s.guesses.length !== game.value.guesses.length) {
      draft.value = s.players.find((p) => p.id === myId.value)?.draft ?? ''
    }
    game.value = s
  }

  function reset() {
    session = undefined
    game.value = null
    role.value = 'none'
    code.value = ''
    myId.value = ''
  }

  const hostCb = {
    onState(s: GameState) {
      receive(s)
      if (s.status !== 'playing') markDone()
      writeStorage(HOST_KEY, s.status === 'playing' ? { date: s.date, code: code.value, state: s } : null)
    },
    onInvalid() {
      shakeTick.value++
    },
  }

  function clientCb() {
    return {
      onState(s: GameState) {
        receive(s)
        if (s.status !== 'playing') {
          markDone()
          setSeat(null)
        } else if (seat.value?.code !== code.value) {
          setSeat({ date: todayKey(), code: code.value, nick: s.players.find((p) => p.id === myId.value)?.nick ?? '', pid: myId.value })
        }
      },
      onInvalid() {
        shakeTick.value++
      },
      onFull() {
        // not a finished game: the day is not used up and the seat is not saved
        session?.close()
        reset()
        error.value = 'Partita piena.'
      },
      onEnd(explicit: boolean) {
        if (explicit) {
          error.value = 'Il creatore ha chiuso la partita.'
          markDone()
          setSeat(null)
        } else {
          error.value = 'Connessione persa. Rientra con il codice per riprendere.'
        }
        reset()
      },
    }
  }

  async function startHost(state: GameState, c: string) {
    const s = await hostGame(c, state, hostCb)
    attach(s, c, 'host', HOST_ID, state)
    writeStorage(HOST_KEY, { date: state.date, code: c, state })
  }

  async function create(nick: string) {
    if (blocked.value || busy.value) return
    busy.value = true
    error.value = ''
    try {
      const date = todayKey()
      const solution = await loadSolution(date)
      if (!solution) {
        error.value = 'Parola di oggi non disponibile. Riprova più tardi.'
        return
      }
      const state = newGame(date, solution, nick, HOST_ID)
      // the code is the broker id: if it is already taken, try another one
      for (let attempt = 0; attempt < 3; attempt++) {
        const c = newCode()
        try {
          await startHost(state, c)
          return
        } catch (e) {
          if ((e as { type?: string }).type !== 'unavailable-id') break
        }
      }
      error.value = 'Impossibile creare la partita. Riprova.'
    } catch {
      error.value = 'Impossibile creare la partita. Controlla la connessione.'
    } finally {
      busy.value = false
    }
  }

  async function join(nick: string, codeIn: string) {
    const c = codeIn.trim().toUpperCase()
    if (blocked.value || busy.value) return
    if (!/^[A-Z0-9]{6}$/.test(c)) {
      error.value = 'Il codice ha 6 caratteri.'
      return
    }
    busy.value = true
    error.value = ''
    try {
      const pid = seat.value?.pid ?? crypto.randomUUID()
      const s = await joinGame(c, nick, pid, clientCb())
      // the host's first state arrives right after the join; attach with an empty placeholder
      attach(s, c, 'client', pid, newGame('', '', nick, pid))
    } catch (e) {
      error.value = (e as { type?: string }).type === 'peer-unavailable' ? 'Partita non trovata.' : 'Impossibile entrare.'
    } finally {
      busy.value = false
    }
  }

  // Host closes the game for everyone (explicit end) and the day is used up on this device.
  function closeGame() {
    session?.close()
    markDone()
    writeStorage(HOST_KEY, null)
    reset()
  }

  function leave() {
    session?.close()
    setSeat(null)
    reset()
  }

  // Keyboard input (physical or on-screen) becomes intents for this device's player.
  function press(key: string) {
    const s = game.value
    if (!s || !session || s.revealing || s.status !== 'playing') return
    if (key === 'Enter') {
      session.dispatch({ t: 'submit', word: draft.value })
      return
    }
    draft.value = key === 'Backspace' ? draft.value.slice(0, -1) : (draft.value + key).slice(0, 5)
    session.dispatch({ t: 'draft', letters: draft.value })
  }

  // Resume after a reload: the host takes its game back with the same code; a client rejoins with its seat.
  async function resume() {
    const saved = readStorage<{ date: string; code: string; state: GameState }>(HOST_KEY)
    if (saved && saved.date === todayKey() && saved.state.status === 'playing') {
      try {
        await startHost(endReveal(saved.state), saved.code)
      } catch {
        error.value = 'Impossibile riprendere la partita. Riprova tra poco.'
      }
    } else if (seat.value) {
      await join(seat.value.nick, seat.value.code)
    }
  }

  return {
    game, role, code, myId, seat, error, busy, shakeTick, blocked,
    create, join, resume, closeGame, leave, press,
  }
})
