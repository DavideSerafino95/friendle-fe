// One-off: keeps the 5-letter candidates that dictionaryapi.dev knows (HTTP 200) -> src/assets/valid.json.
// Usage: node scripts/build-valid.mjs [wordlist-file]   (default: /usr/share/dict/american-english)
// Throttled to ~3 req/s: the API rate-limits bursts, and a rate-limited word is retried, not dropped.
import { writeFileSync } from 'node:fs'
import { readFileSync } from 'node:fs'

const src = process.argv[2] ?? '/usr/share/dict/american-english'
const OUT = new URL('../src/assets/valid.json', import.meta.url)
const candidates = [...new Set(readFileSync(src, 'utf8').split('\n').filter((w) => /^[a-z]{5}$/.test(w)))]
console.log(`${candidates.length} candidates`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function known(word) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`)
    if (res.status === 200) return true
    if (res.status === 404) return false
    if (res.status !== 429 && res.status < 500) throw new Error(`${word}: HTTP ${res.status}`)
    await sleep(Math.min(30000, 2000 * attempt))
  }
}

const kept = []
let next = 0
const CONCURRENCY = 3
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < candidates.length) {
      const word = candidates[next++]
      if (await known(word)) kept.push(word)
      await sleep(300)
      if (next % 250 === 0) console.log(`${next}/${candidates.length}, kept ${kept.length}`)
    }
  }),
)
kept.sort()
writeFileSync(OUT, JSON.stringify(kept) + '\n')
console.log(`kept ${kept.length}`)
