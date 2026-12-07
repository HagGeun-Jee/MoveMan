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

function mapWmoCodeClient(code: number): { icon: string; label: string } {
  if (code === 0) return { icon: '☀️', label: '맑음' }
  if (code === 1 || code === 2) return { icon: '⛅', label: '구름조금' }
  if (code === 3) return { icon: '☁️', label: '흐림' }
  if (code === 45 || code === 48) return { icon: '🌫️', label: '안개' }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { icon: '🌧️', label: '비' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: '❄️', label: '눈' }
  if (code >= 95) return { icon: '⛈️', label: '뇌우' }
  return { icon: '⛅', label: '구름' }
}

async function fetchDirectOpenMeteoFromClient(): Promise<Record<string, WeatherDay>> {
  try {
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=37.5665&longitude=126.9780' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=Asia%2FSeoul&forecast_days=16'
    const res = await fetch(url)
    if (!res.ok) return {}
    const json = await res.json()
    const daily = json?.daily
    const dates: string[] = Array.isArray(daily?.time) ? daily.time : []
    const codes: number[] = Array.isArray(daily?.weather_code) ? daily.weather_code : []
    const maxs: number[] = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : []
    const mins: number[] = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : []
    const pops: number[] = Array.isArray(daily?.precipitation_probability_max)
      ? daily.precipitation_probability_max
      : []
    const days: Record<string, WeatherDay> = {}
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i]
      if (!date) continue
      const mapped = mapWmoCodeClient(Number(codes[i] ?? 1))
      days[date] = {
        icon: mapped.icon,
        label: mapped.label,
        maxTemp: Math.round(Number(maxs[i] ?? 0)),
        minTemp: Math.round(Number(mins[i] ?? 0)),
        pop: Math.round(Number(pops[i] ?? 0)),
      }
    }
    return days
  } catch {
    return {}
  }
}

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
      .then(async (json) => {
        let days = json?.days && typeof json.days === 'object' ? (json.days as Record<string, WeatherDay>) : {}
        // Render 공유 IP 등에서 서버 외부 호출이 막혀 빈 응답이 온 경우 클라이언트에서 직접 Open-Meteo 조회
        if (Object.keys(days).length === 0) {
          days = await fetchDirectOpenMeteoFromClient()
        }
        if (Object.keys(days).length > 0) {
          cachedWeatherDays = days
          cachedAt = Date.now()
        }
        return days
      })
      .catch(async () => {
        const days = await fetchDirectOpenMeteoFromClient()
        if (Object.keys(days).length > 0) {
          cachedWeatherDays = days
          cachedAt = Date.now()
        }
        return days
      })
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
