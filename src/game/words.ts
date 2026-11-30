import valid from '../assets/valid.json'

const validSet = new Set<string>(valid)
export const isDictionaryWord = (word: string) => validSet.has(word)

// shortcut: local date is used as the NYT print date; they differ 00:00–05:00 in Italy, upgrade by using the NYT (ET) day.
export function todayKey(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export async function loadSolution(date: string): Promise<string | undefined> {
  const res = await fetch(`${import.meta.env.BASE_URL}words.json`)
  if (!res.ok) throw new Error(`words.json: HTTP ${res.status}`)
  const words = (await res.json()) as Record<string, string>
  return words[date]
}
