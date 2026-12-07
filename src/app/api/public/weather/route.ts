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
  if ((code >= 71 && code <= 77) || (code === 85 || code === 86)) return { icon: '❄️', label: '눈' }
  if (code >= 95) return { icon: '⛈️', label: '뇌우' }
  return { icon: '⛅', label: '구름' }
}

function mapMetNoSymbol(symbol: string): { icon: string; label: string } {
  const s = (symbol || '').toLowerCase()
  if (s.includes('thunder')) return { icon: '⛈️', label: '뇌우' }
  if (s.includes('snow') || s.includes('sleet')) return { icon: '❄️', label: '눈' }
  if (s.includes('rain') || s.includes('shower')) return { icon: '🌧️', label: '비' }
  if (s.includes('fog')) return { icon: '🌫️', label: '안개' }
  if (s.includes('cloudy')) return { icon: '☁️', label: '흐림' }
  if (s.includes('fair') || s.includes('partlycloudy')) return { icon: '⛅', label: '구름조금' }
  if (s.includes('clearsky')) return { icon: '☀️', label: '맑음' }
  return { icon: '⛅', label: '구름' }
}

async function fetchFromOpenMeteo(): Promise<Record<string, DailyWeatherInfo>> {
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    '?latitude=37.5665&longitude=126.9780' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=Asia%2FSeoul&forecast_days=16'

  const res = await fetch(url, {
    headers: { 'User-Agent': 'MoveManApp/1.0' },
    next: { revalidate: 1800 },
    signal: AbortSignal.timeout(8000),
  })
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
  return days
}

async function fetchFromMetNo(): Promise<Record<string, DailyWeatherInfo>> {
  const res = await fetch(
    'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.5665&lon=126.9780',
    {
      headers: { 'User-Agent': 'MoveManApp/1.0 (https://move-man.onrender.com)' },
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000),
    },
  )
  if (!res.ok) return {}

  const json = await res.json()
  const series: any[] = Array.isArray(json?.properties?.timeseries) ? json.properties.timeseries : []
  const acc: Record<string, { temps: number[]; symbols: string[] }> = {}

  for (const item of series) {
    const tIso = String(item?.time || '')
    if (!tIso) continue
    // UTC -> KST(+9h) 날짜 계산
    const kst = new Date(new Date(tIso).getTime() + 9 * 3600 * 1000)
    if (isNaN(kst.getTime())) continue
    const ymd = kst.toISOString().slice(0, 10)
    const temp = item?.data?.instant?.details?.air_temperature
    const sym =
      item?.data?.next_6_hours?.summary?.symbol_code ||
      item?.data?.next_1_hours?.summary?.symbol_code ||
      item?.data?.next_12_hours?.summary?.symbol_code ||
      ''
    if (!acc[ymd]) acc[ymd] = { temps: [], symbols: [] }
    if (typeof temp === 'number') acc[ymd].temps.push(temp)
    if (sym) acc[ymd].symbols.push(String(sym))
  }

  const days: Record<string, DailyWeatherInfo> = {}
  for (const [ymd, info] of Object.entries(acc)) {
    if (info.temps.length === 0) continue
    const minTemp = Math.round(Math.min(...info.temps))
    const maxTemp = Math.round(Math.max(...info.temps))
    // 낮 시간대 대표 심볼 우선 선택
    const repSym = info.symbols[Math.floor(info.symbols.length / 2)] || info.symbols[0] || ''
    const mapped = mapMetNoSymbol(repSym)
    days[ymd] = {
      icon: mapped.icon,
      label: mapped.label,
      maxTemp,
      minTemp,
      pop: mapped.label === '비' || mapped.label === '눈' ? 60 : 10,
    }
  }
  return days
}

export async function GET() {
  try {
    let days = await fetchFromOpenMeteo().catch(() => ({}))
    if (Object.keys(days).length === 0) {
      days = await fetchFromMetNo().catch(() => ({}))
    }
    return NextResponse.json({ ok: true, days })
  } catch {
    return NextResponse.json({ ok: true, days: {} })
  }
}
