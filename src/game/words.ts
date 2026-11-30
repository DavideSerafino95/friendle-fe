import valid from '../assets/valid.json'

const validSet = new Set<string>(valid)
export const isDictionaryWord = (word: string) => validSet.has(word)

// NYT prints by US Eastern time: the word changes at 00:00 ET (06:00 in Italy), so the key is the ET day.
const etDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }) // en-CA formats as YYYY-MM-DD
export const todayKey = () => etDay.format(new Date())

export const dayLabel = (key: string) => `${key.slice(8)}/${key.slice(5, 7)}` // 2026-11-30 -> 30/11

export async function loadSolution(date: string): Promise<string | undefined> {
  const res = await fetch(`${import.meta.env.BASE_URL}words.json`)
  if (!res.ok) throw new Error(`words.json: HTTP ${res.status}`)
  const words = (await res.json()) as Record<string, string>
  return words[date]
}
