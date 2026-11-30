<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useGame } from './stores/game'
import { MAX_GUESSES, WORD_LEN, type Mark } from './game/logic'
import { dayLabel, todayKey } from './game/words'

const g = useGame()
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const markLabel = { hit: 'corretta', near: 'presente', miss: 'assente' } as const
const nick = ref(localStorage.getItem('friendle-nick') ?? '')
const codeInput = ref(g.seat?.code ?? '') // after a lost connection the code is already filled in

onMounted(() => {
  g.resume()
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

const cleanNick = () => nick.value.trim().slice(0, 12)
function saveNick() {
  try {
    localStorage.setItem('friendle-nick', cleanNick())
  } catch {
    // blocked storage: the nick is simply not remembered
  }
}
const canCreate = computed(() => !!cleanNick() && !g.busy && !g.blocked)
const canJoin = computed(() => canCreate.value && codeInput.value.trim().length === 6)
function create() {
  saveNick()
  g.create(cleanNick())
}
function join() {
  saveNick()
  g.join(cleanNick(), codeInput.value)
}

function onKeydown(e: KeyboardEvent) {
  if (!g.game || e.ctrlKey || e.metaKey || e.altKey) return
  // a focused on-screen button already turns Enter into a click: skip it here, or Enter would fire twice
  if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) return
  if (e.key === 'Enter' || e.key === 'Backspace') g.press(e.key)
  else if (/^[a-zA-Z]$/.test(e.key)) g.press(e.key.toLowerCase())
}

// Official grid: one row per guess, then empty rows.
const rows = computed(() => {
  const s = g.game
  return Array.from({ length: MAX_GUESSES }, (_, i) => {
    const guess = s?.guesses[i]
    return {
      letters: guess ? [...guess.word] : Array(WORD_LEN).fill(''),
      marks: guess?.marks ?? [],
      revealing: !!s?.revealing && i === (s?.guesses.length ?? 0) - 1,
    }
  })
})

// Best mark seen so far for each letter, to colour the on-screen keyboard.
const keyMarks = computed(() => {
  const best: Record<string, Mark> = {}
  const rank: Record<Mark, number> = { miss: 0, near: 1, hit: 2 }
  for (const gs of g.game?.guesses ?? []) {
    gs.word.split('').forEach((ch, i) => {
      const m = gs.marks[i]
      if (!best[ch] || rank[m] > rank[best[ch]]) best[ch] = m
    })
  }
  return best
})

const finished = computed(() => !!g.game && g.game.status !== 'playing' && !g.game.revealing)
</script>

<template>
  <main>
    <h1>Friendle</h1>

    <p v-if="g.error" class="notice">{{ g.error }}</p>

    <section v-if="!g.game" class="lobby">
      <p v-if="g.blocked" class="notice">Hai già giocato oggi. Torna domani.</p>
      <template v-else>
        <input v-model="nick" class="field" placeholder="Il tuo nickname" maxlength="12" :disabled="g.busy" />
        <button class="btn" :disabled="!canCreate" @click="create">Crea partita</button>
        <div class="join">
          <input
            v-model="codeInput"
            class="field code"
            placeholder="CODICE"
            maxlength="6"
            :disabled="g.busy"
            @input="codeInput = codeInput.toUpperCase()"
          />
          <button class="btn" :disabled="!canJoin" @click="join">Entra</button>
        </div>
        <p class="small">Parola del {{ dayLabel(todayKey()) }}</p>
        <p v-if="g.busy" class="small">Connessione in corso…</p>
      </template>
    </section>

    <template v-else>
      <div v-if="g.role === 'host'" class="room">
        <span>Codice partita: <strong class="code-big">{{ g.code }}</strong></span>
        <button v-if="!finished" class="btn danger" @click="g.closeGame()">Chiudi partita</button>
      </div>
      <div v-else class="room">
        <span>Partita <strong class="code-big">{{ g.code }}</strong></span>
        <button v-if="!finished" class="btn" @click="g.leave()">Esci</button>
      </div>

      <div class="board">
        <div v-for="(row, r) in rows" :key="r" class="row">
          <div
            v-for="(ch, c) in row.letters"
            :key="c"
            class="tile"
            :class="row.marks[c]"
            :aria-label="row.marks[c] ? `${ch} ${markLabel[row.marks[c]]}` : undefined"
            :style="{ '--d': `${c * 0.3}s`, '--c': row.marks[c] ? `var(--${row.marks[c]})` : '#fff' }"
            :data-reveal="row.revealing ? '' : undefined"
          >
            {{ ch }}
          </div>
        </div>
      </div>

      <div v-if="!finished" class="drafts">
        <div v-for="p in g.game.players" :key="p.id" class="draft-row" :class="{ off: !p.online }" :style="{ '--pc': p.color }">
          <span class="nick">{{ p.nick }}</span>
          <span v-if="!p.online" class="small">offline</span>
          <span class="draft-tiles" :key="g.shakeTick" :class="{ 'shake-anim': g.shakeTick > 0 && p.id === g.myId }">
            <span v-for="c in WORD_LEN" :key="c" class="tile draft">{{ p.draft[c - 1] ?? '' }}</span>
          </span>
        </div>
      </div>

      <div v-if="finished" class="end">
        <template v-if="g.game.status === 'won'">
          <h2>Vinto!</h2>
          <p>Indovinata in {{ g.game.guesses.length }} tentativ{{ g.game.guesses.length === 1 ? 'o' : 'i' }}.</p>
        </template>
        <template v-else>
          <h2>Perso</h2>
          <p>La parola era <strong>{{ g.game.solution.toUpperCase() }}</strong>.</p>
        </template>
        <p class="small">Parola del {{ dayLabel(g.game.date) }}. Prossima parola domani.</p>
      </div>

      <div class="keyboard">
        <div v-for="(line, li) in KEYS" :key="li" class="kb-line">
          <button v-if="li === 2" class="key wide" :disabled="finished" aria-label="Invio" @click="g.press('Enter')">INVIO</button>
          <button
            v-for="k in line"
            :key="k"
            class="key"
            :class="keyMarks[k]"
            :disabled="finished"
            @click="g.press(k)"
          >
            {{ k }}
          </button>
          <button v-if="li === 2" class="key wide" :disabled="finished" aria-label="Cancella" @click="g.press('Backspace')">⌫</button>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>
main {
  /* sizes follow the screen height too, so the keyboard stays on screen on short phones */
  --tile: min(13vw, 58px, 7vh);
  --draft-tile: min(9vw, 36px, 3.8vh);
  --key: min(52px, 6vh);
  max-width: 480px;
  margin: 0 auto;
  padding: 8px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-height: 100vh;
  box-sizing: border-box;
}
h1 {
  font-family: 'Bangers', Impact, sans-serif;
  font-size: clamp(1.4rem, 4.2vh, 2.6rem);
  letter-spacing: 2px;
  margin: 0;
  text-shadow: 3px 3px 0 #000;
}
h2 {
  font-family: 'Bangers', Impact, sans-serif;
  font-size: 2rem;
  margin: 0;
}
.notice {
  border: 3px solid #000;
  box-shadow: 4px 4px 0 #000;
  background: #fff;
  padding: 12px;
  margin: 0;
  text-align: center;
}
.lobby,
.join,
.room {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.join {
  flex-direction: row;
  justify-content: center;
}
.room {
  flex-direction: row;
  justify-content: space-between;
  flex-wrap: wrap;
  font-size: 1rem;
}
.code-big {
  font-family: 'Bangers', Impact, sans-serif;
  font-size: 1.4rem;
  letter-spacing: 3px;
}
.field {
  font: 700 1.1rem 'Comic Neue', sans-serif;
  border: 3px solid #000;
  box-shadow: 3px 3px 0 #000;
  padding: 8px 10px;
  background: #fff;
  width: min(260px, 80vw);
  box-sizing: border-box;
}
.field.code {
  width: 160px;
  letter-spacing: 4px;
  text-transform: uppercase;
}
.btn {
  font: 700 1.1rem 'Bangers', Impact, sans-serif;
  letter-spacing: 1px;
  border: 3px solid #000;
  box-shadow: 3px 3px 0 #000;
  background: #ffd23f;
  padding: 8px 16px;
  cursor: pointer;
}
.btn.danger {
  background: #ff6b6b;
}
.btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.board {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.row,
.draft-tiles {
  display: flex;
  gap: 6px;
  justify-content: center;
}
.tile {
  width: var(--tile);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  border: 3px solid #000;
  background: var(--c, #fff);
  font: 700 1.6rem 'Comic Neue', sans-serif;
  text-transform: uppercase;
  box-shadow: 3px 3px 0 #000;
}
.tile.draft {
  background: #fff;
}
.draft-tiles .tile {
  width: var(--draft-tile);
  font-size: calc(var(--draft-tile) * 0.5);
}
.tile[data-reveal] {
  animation: flip 0.5s var(--d) both;
}
@media (prefers-reduced-motion: reduce) {
  .tile[data-reveal],
  .shake-anim {
    animation: none;
  }
}
.drafts {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
}
.draft-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.draft-row.off {
  opacity: 0.4;
}
.nick {
  font-weight: 700;
  border: 2px solid #000;
  background: var(--pc);
  padding: 0 6px;
  box-shadow: 2px 2px 0 #000;
}
.end {
  text-align: center;
  border: 3px solid #000;
  box-shadow: 5px 5px 0 #000;
  background: #fff;
  padding: 12px 20px;
}
.end p {
  margin: 6px 0;
}
.small {
  font-size: 0.9rem;
  margin: 0;
}
.keyboard {
  margin-top: auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
}
.kb-line {
  display: flex;
  gap: 5px;
  justify-content: center;
  width: 100%;
}
.key {
  flex: 1 1 0;
  max-width: 44px;
  height: var(--key);
  border: 3px solid #000;
  background: #fff;
  box-shadow: 2px 2px 0 #000;
  font: 700 1.1rem 'Comic Neue', sans-serif;
  cursor: pointer;
  padding: 0;
}
.key.wide {
  flex: 1.6 1 0;
  max-width: 64px;
  font-size: 0.8rem;
}
.key.hit { background: var(--hit); }
.key.near { background: var(--near); }
.key.miss { background: var(--miss); }
.key:disabled { opacity: 0.6; cursor: default; }
.key:active { transform: translate(2px, 2px); box-shadow: none; }

.shake-anim {
  animation: shake 0.45s;
}
@keyframes flip {
  0% { transform: rotateX(0); background: #fff; }
  50% { transform: rotateX(90deg); background: #fff; }
  100% { transform: rotateX(0); background: var(--c); }
}
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20%, 60% { transform: translateX(-8px); }
  40%, 80% { transform: translateX(8px); }
}
</style>
