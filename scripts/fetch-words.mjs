// Fills public/words.json with the NYT solution for yesterday, today and tomorrow (UTC dates).
// The browser cannot call the NYT endpoint (no CORS header), so this runs in the deploy Action.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'

const OUT = new URL('../public/words.json', import.meta.url)
mkdirSync(new URL('../public/', import.meta.url), { recursive: true }) // public/ is not tracked in git, so a fresh checkout lacks it
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10)

const words = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}
for (const offset of [-1, 0, 1]) {
  const date = day(offset)
  const res = await fetch(`https://www.nytimes.com/svc/wordle/v2/${date}.json`)
  if (!res.ok) throw new Error(`NYT ${date}: HTTP ${res.status}`)
  const { solution, print_date } = await res.json()
  if (!/^[a-z]{5}$/.test(solution)) throw new Error(`NYT ${date}: bad solution "${solution}"`)
  words[print_date] = solution // key by NYT print date, which is the day the word belongs to
  console.log(print_date, solution)
}
// keep the window above plus the two days before it, so a local file does not grow forever (CI starts from an empty file)
const cutoff = day(-3)
for (const date of Object.keys(words)) if (date < cutoff) delete words[date]
writeFileSync(OUT, JSON.stringify(words, null, 2) + '\n')
