<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useGame } from './stores/game'
import { MAX_GUESSES, WORD_LEN, type Mark } from './game/logic'

const g = useGame()
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

onMounted(() => {
  g.start()
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

function onKeydown(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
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

    <template v-else-if="g.game">
      <div class="board">
        <div v-for="(row, r) in rows" :key="r" class="row">
          <div
            v-for="(ch, c) in row.letters"
            :key="c"
            class="tile"
            :class="row.marks[c]"
            :style="{ '--d': `${c * 0.3}s`, '--c': row.marks[c] ? `var(--${row.marks[c]})` : '#fff' }"
            :data-reveal="row.revealing ? '' : undefined"
          >
            {{ ch }}
          </div>
        </div>
      </div>

      <div v-if="!finished" class="drafts">
        <div v-for="p in g.game.players" :key="p.id" class="draft-row" :style="{ '--pc': p.color }">
          <span class="nick">{{ p.nick }}</span>
          <span class="draft-tiles" :key="g.shakeTick" :class="{ 'shake-anim': g.shakeTick > 0 && p.id === 'me' }">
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
        <p class="small">Prossima parola domani.</p>
      </div>

      <div class="keyboard">
        <div v-for="(line, li) in KEYS" :key="li" class="kb-line">
          <button v-if="li === 2" class="key wide" :disabled="finished" @click="g.press('Enter')">INVIO</button>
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
          <button v-if="li === 2" class="key wide" :disabled="finished" @click="g.press('Backspace')">⌫</button>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>
main {
  max-width: 480px;
  margin: 0 auto;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  min-height: 100vh;
  box-sizing: border-box;
}
h1 {
  font-family: 'Bangers', Impact, sans-serif;
  font-size: 2.6rem;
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
}
.board {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row,
.draft-tiles {
  display: flex;
  gap: 6px;
  justify-content: center;
}
.tile {
  width: min(13vw, 58px);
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
.tile[data-reveal] {
  animation: flip 0.5s var(--d) both;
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
}
.keyboard {
  margin-top: auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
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
  height: 52px;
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

@keyframes flip {
  0% { transform: rotateX(0); background: #fff; }
  50% { transform: rotateX(90deg); background: #fff; }
  100% { transform: rotateX(0); background: var(--c); }
}
.shake-anim {
  animation: shake 0.45s;
}
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20%, 60% { transform: translateX(-8px); }
  40%, 80% { transform: translateX(8px); }
}
</style>
