import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { applyIntent, endReveal, newGame, type GameState, type Intent } from '../game/logic'
import { isDictionaryWord, loadSolution, todayKey } from '../game/words'

const ME = 'me'
const KEY = 'friendle-game'
const REVEAL_MS = 5 * 300 + 400 // 5 tiles × 300 ms stagger + flip duration

export const useGame = defineStore('game', () => {
  const game = ref<GameState | null>(null)
  const error = ref('')
  const shakeTick = ref(0) // bumps on every invalid submit; the UI shakes the draft row on change

  const myDraft = computed(() => game.value?.players.find((p) => p.id === ME)?.draft ?? '')

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(game.value))
    } catch {
      // private mode or blocked storage: the game still works, it just will not survive a reload
    }
  }

  async function start() {
    const date = todayKey()
    let saved: GameState | null = null
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    } catch {
      saved = null
    }
    if (saved?.date === date) {
      game.value = endReveal(saved) // one game per day per device
      return
    }
    try {
      const solution = await loadSolution(date)
      if (!solution) {
        error.value = 'Parola di oggi non disponibile. Riprova più tardi.'
        return
      }
      game.value = newGame(date, solution, 'Tu', '#ffd23f', ME)
      save()
    } catch {
      error.value = 'Impossibile caricare la parola del giorno.'
    }
  }

  function dispatch(intent: Intent) {
    const s = game.value
    if (!s) return
    const isValid = (w: string) => w === s.solution || isDictionaryWord(w)
    const r = applyIntent(s, ME, intent, isValid)
    game.value = r.state
    if (r.invalid) shakeTick.value++
    if (r.state.revealing && !s.revealing) setTimeout(() => finishReveal(), REVEAL_MS)
    save()
  }

  function finishReveal() {
    if (!game.value) return
    game.value = endReveal(game.value)
    save()
  }

  // Keyboard input (physical or on-screen) becomes intents.
  function press(key: string) {
    if (key === 'Enter') dispatch({ t: 'submit', word: myDraft.value })
    else if (key === 'Backspace') dispatch({ t: 'draft', letters: myDraft.value.slice(0, -1) })
    else dispatch({ t: 'draft', letters: myDraft.value + key })
  }

  return { game, error, shakeTick, myDraft, start, press }
})
