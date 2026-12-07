export interface WeatherDay {
  icon: string
  label: string
  maxTemp: number
  minTemp: number
  pop: number
}

let cachedWeatherDays: Record<string, WeatherDay> | null = null
let cachedAt = 0
let pendingPromise: Promise<Record<string, WeatherDay>> | null = null
const CACHE_TTL_MS = 10 * 60 * 1000

export function getCachedWeatherDays(): Record<string, WeatherDay> {
  return cachedWeatherDays || {}
}

export function loadWeatherDays(): Promise<Record<string, WeatherDay>> {
  const now = Date.now()
  if (cachedWeatherDays && Object.keys(cachedWeatherDays).length > 0 && now - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cachedWeatherDays)
  }
  if (!pendingPromise) {
    pendingPromise = fetch('/api/public/weather', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { days: {} }))
      .then((json) => {
        const days = json?.days && typeof json.days === 'object' ? (json.days as Record<string, WeatherDay>) : {}
        if (Object.keys(days).length > 0) {
          cachedWeatherDays = days
          cachedAt = Date.now()
        }
        return days
      })
      .catch(() => ({}))
      .finally(() => {
        pendingPromise = null
      })
  }
  return pendingPromise
}

export function toLocalYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
