import Peer, { type DataConnection } from 'peerjs'
import { applyIntent, endReveal, type GameState, type Intent } from '../game/logic'
import { isDictionaryWord } from '../game/words'
import { parseIntent, parseMsg, type Msg } from './protocol'

export const HOST_ID = 'host'
const PREFIX = 'friendle-' // the host registers friendle-<CODE>, clients connect to it
const REVEAL_MS = 5 * 300 + 400 // keep in step with the flip animation in App.vue
const CLOSE_WAIT_MS = 1000 // longest the host waits for the clients' 'bye' before it destroys its peer

export interface Session {
  dispatch(intent: Intent): void
  close(): void
}

export interface HostCallbacks {
  onState(s: GameState): void
  onInvalid(): void
}

// Host is authoritative: it applies every intent (its own included) with applyIntent, then sends the full state.
export function hostGame(code: string, initial: GameState, cb: HostCallbacks): Promise<Session> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PREFIX + code)
    const conns = new Map<string, DataConnection>() // player id -> its open connection
    const pidOf = new Map<DataConnection, string>() // connection -> the player id it joined as
    let state = initial
    let timer: ReturnType<typeof setTimeout> | undefined
    let opened = false
    let closed = false // after close() nothing may publish: the store has already let go of this game
    let waiting: Set<DataConnection> | undefined // clients that have not yet answered 'end' with 'bye'
    let destroyed = false
    const finish = () => {
      if (destroyed) return
      destroyed = true
      peer.destroy()
    }
    // a client has answered 'end' (or dropped): once all have, the host can destroy its peer
    const answered = (conn: DataConnection) => {
      waiting?.delete(conn)
      if (waiting?.size === 0) finish()
    }

    const isValid = (w: string) => w === state.solution || isDictionaryWord(w)

    function publish() {
      cb.onState(state)
      for (const c of conns.values()) if (c.open) c.send({ t: 'state', state } satisfies Msg)
    }

    // returns true when a join found no seat
    function apply(by: string, intent: Intent): boolean {
      if (closed) return false
      const before = state
      const r = applyIntent(state, by, intent, isValid)
      state = r.state
      if (r.invalid) {
        if (by === HOST_ID) cb.onInvalid()
        else conns.get(by)?.send({ t: 'invalid', to: by } satisfies Msg)
        return false
      }
      if (state.revealing && !before.revealing) {
        timer = setTimeout(() => {
          state = endReveal(state)
          publish()
        }, REVEAL_MS)
      }
      if (state !== before) publish()
      return !!r.full
    }

    const session: Session = {
      dispatch: (intent) => apply(HOST_ID, intent),
      close: () => {
        if (closed) return
        closed = true
        clearTimeout(timer)
        waiting = new Set([...conns.values()].filter((c) => c.open))
        for (const c of waiting) c.send({ t: 'end' } satisfies Msg)
        setTimeout(finish, CLOSE_WAIT_MS) // a client that never answers does not keep the room open
        if (waiting.size === 0) finish()
      },
    }

    peer.on('open', () => {
      opened = true
      resolve(session)
    })
    peer.on('error', (err) => {
      if (!opened) reject(err) // e.g. unavailable-id: the caller picks another code
    })
    peer.on('connection', (conn) => {
      conn.on('data', (d) => {
        if ((d as { t?: unknown } | null)?.t === 'bye') return answered(conn) // not a game intent
        if (closed) return
        const intent = parseIntent(d)
        if (!intent) return
        const pid = pidOf.get(conn)
        if (intent.t !== 'join') {
          if (pid) apply(pid, intent) // only a seated connection may play
          return
        }
        if (pid) return // one join per connection
        // the same player id on a second tab or device is refused; the seated one keeps its place
        if (conns.get(intent.pid)?.open) {
          conn.close()
          return
        }
        pidOf.set(conn, intent.pid)
        conns.set(intent.pid, conn)
        if (apply(intent.pid, intent)) {
          pidOf.delete(conn)
          conns.delete(intent.pid)
          conn.send({ t: 'full' } satisfies Msg) // the client closes its side
          return
        }
        conn.send({ t: 'state', state } satisfies Msg) // the joiner gets the state even when the join changed nothing
      })
      conn.on('close', () => {
        answered(conn)
        const pid = pidOf.get(conn)
        if (!pid) return // refused or never joined: nothing to drop
        pidOf.delete(conn)
        conns.delete(pid)
        apply(pid, { t: 'leave' }) // the seat stays, offline and with no draft; a rejoin brings it back
      })
    })
  })
}

export interface ClientCallbacks {
  onState(s: GameState): void
  onInvalid(): void
  onEnd(explicit: boolean): void // explicit: the host closed it; otherwise the connection dropped
  onFull(): void // the game has four online players
}

// pid is this device's stable player id: the host seats it again after a reload.
export function joinGame(code: string, nick: string, pid: string, cb: ClientCallbacks): Promise<Session> {
  return new Promise((resolve, reject) => {
    const peer = new Peer()
    let conn: DataConnection | undefined
    let settled = false
    let ended = false
    const end = (explicit: boolean) => {
      if (ended) return
      ended = true
      cb.onEnd(explicit)
    }

    peer.on('open', () => {
      conn = peer.connect(PREFIX + code, { reliable: true })
      conn.on('open', () => {
        settled = true
        conn!.send({ t: 'join', nick, pid } satisfies Intent)
        resolve({
          dispatch: (intent) => conn?.open && conn.send(intent),
          close: () => peer.destroy(),
        })
      })
      conn.on('data', (d) => {
        const msg = parseMsg(d)
        if (msg?.t === 'state') cb.onState(msg.state)
        else if (msg?.t === 'invalid') cb.onInvalid()
        else if (msg?.t === 'end') {
          conn?.send({ t: 'bye' }) // the host waits for this before it destroys its side
          end(true)
        }
        else if (msg?.t === 'full') {
          ended = true // the close that follows is not a lost connection
          cb.onFull()
        }
      })
      conn.on('close', () => end(false))
    })
    peer.on('error', (err) => {
      if (!settled) reject(err) // peer-unavailable: no such game
    })
  })
}
