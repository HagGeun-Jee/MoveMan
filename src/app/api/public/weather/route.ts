import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

export interface DailyWeatherInfo {
  icon: string
  label: string
  maxTemp: number
  minTemp: number
  pop: number
}

function mapWmoCode(code: number): { icon: string; label: string } {
  if (code === 0) return { icon: '☀️', label: '맑음' }
  if (code === 1 || code === 2) return { icon: '⛅', label: '구름조금' }
  if (code === 3) return { icon: '☁️', label: '흐림' }
  if (code === 45 || code === 48) return { icon: '🌫️', label: '안개' }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { icon: '🌧️', label: '비' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: '❄️', label: '눈' }
  if (code >= 95) return { icon: '⛈️', label: '뇌우' }
  return { icon: '⛅', label: '구름' }
}

export async function GET() {
  try {
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=37.5665&longitude=126.9780' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=Asia%2FSeoul&forecast_days=16'

    const res = await fetch(url, {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) {
      return NextResponse.json({ ok: true, days: {} })
    }

    const json = await res.json()
    const daily = json?.daily
    const dates: string[] = Array.isArray(daily?.time) ? daily.time : []
    const codes: number[] = Array.isArray(daily?.weather_code) ? daily.weather_code : []
    const maxs: number[] = Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max : []
    const mins: number[] = Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min : []
    const pops: number[] = Array.isArray(daily?.precipitation_probability_max)
      ? daily.precipitation_probability_max
      : []

    const days: Record<string, DailyWeatherInfo> = {}
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i]
      if (!date) continue
      const mapped = mapWmoCode(Number(codes[i] ?? 1))
      days[date] = {
        icon: mapped.icon,
        label: mapped.label,
        maxTemp: Math.round(Number(maxs[i] ?? 0)),
        minTemp: Math.round(Number(mins[i] ?? 0)),
        pop: Math.round(Number(pops[i] ?? 0)),
      }
    }

    return NextResponse.json({ ok: true, days })
  } catch {
    return NextResponse.json({ ok: true, days: {} })
  }
}
