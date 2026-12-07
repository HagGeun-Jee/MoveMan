'use client'

import { useEffect, useMemo, useState } from 'react'
import KoreanLunarCalendar from 'korean-lunar-calendar'
import { CalendarDays, ChevronLeft, ChevronRight, Star, X } from 'lucide-react'

interface WeatherDay {
  icon: string
  label: string
  maxTemp: number
  minTemp: number
  pop: number
}

let cachedWeatherDays: Record<string, WeatherDay> | null = null
let pendingWeatherPromise: Promise<Record<string, WeatherDay>> | null = null

function loadWeatherDays(): Promise<Record<string, WeatherDay>> {
  if (cachedWeatherDays) return Promise.resolve(cachedWeatherDays)
  if (!pendingWeatherPromise) {
    pendingWeatherPromise = fetch('/api/public/weather')
      .then((r) => (r.ok ? r.json() : { days: {} }))
      .then((json) => {
        cachedWeatherDays = (json?.days && typeof json.days === 'object') ? json.days : {}
        return cachedWeatherDays!
      })
      .catch(() => ({}))
  }
  return pendingWeatherPromise
}

// 손없는 날: 음력 끝자리가 9 또는 0인 날 (한국천문연구원 음력 기준, 일정 캘린더와 동일 기준)
export function isSonEobNeunNal(y: number, m: number, d: number): boolean {
  try {
    const cal = new KoreanLunarCalendar()
    cal.setSolarDate(y, m, d)
    const lunarDay = cal.getLunarCalendar().day
    return lunarDay % 10 === 9 || lunarDay % 10 === 0
  } catch {
    return false
  }
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)

function weekdayOf(v: string) {
  return WEEK[new Date(v + 'T00:00:00Z').getUTCDay()]
}

// 이사 희망일 선택: 입력칸을 누르면 팝업 달력이 열리고, 손없는 날(⭐)이 표시된다.
export function MoveDatePicker({
  value,
  onChange,
  minDate,
  disabled = false,
  allowClear = false,
}: {
  value: string
  onChange: (v: string) => void
  minDate?: string // YYYY-MM-DD
  disabled?: boolean
  allowClear?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [weatherDays, setWeatherDays] = useState<Record<string, WeatherDay>>(cachedWeatherDays || {})
  const today = new Date()
  const base = isYmd(value) ? value : ymd(today.getFullYear(), today.getMonth() + 1, today.getDate())
  const [viewY, setViewY] = useState(Number(base.slice(0, 4)))
  const [viewM, setViewM] = useState(Number(base.slice(5, 7)))

  useEffect(() => {
    let alive = true
    loadWeatherDays().then((days) => {
      if (alive) setWeatherDays(days)
    })
    return () => {
      alive = false
    }
  }, [])

  const cells = useMemo(() => {
    const first = new Date(viewY, viewM - 1, 1).getDay()
    const last = new Date(viewY, viewM, 0).getDate()
    const arr: (number | null)[] = []
    for (let i = 0; i < first; i++) arr.push(null)
    for (let d = 1; d <= last; d++) arr.push(d)
    return arr
  }, [viewY, viewM])

  const move = (delta: number) => {
    const d = new Date(viewY, viewM - 1 + delta, 1)
    setViewY(d.getFullYear())
    setViewM(d.getMonth() + 1)
  }

  const openPopup = () => {
    if (disabled) return
    if (isYmd(value)) {
      setViewY(Number(value.slice(0, 4)))
      setViewM(Number(value.slice(5, 7)))
    }
    setOpen(true)
  }

  const selectedSon = isYmd(value)
    ? isSonEobNeunNal(Number(value.slice(0, 4)), Number(value.slice(5, 7)), Number(value.slice(8, 10)))
    : false
  const selectedWeather = isYmd(value) ? weatherDays[value] : undefined

  return (
    <>
      {/* 입력칸(트리거) */}
      <button
        type="button"
        onClick={openPopup}
        disabled={disabled}
        className={`w-full flex items-center justify-between gap-2 border border-slate-300 rounded-xl px-3 py-3 text-left bg-white ${disabled ? 'opacity-50 cursor-not-allowed bg-slate-100' : 'hover:border-blue-400'
          }`}
      >
        <span className={isYmd(value) ? 'font-bold text-slate-900' : 'text-slate-400'}>
          {isYmd(value) ? (
            <span className="inline-flex items-center flex-wrap gap-1.5">
              <span>
                {value} ({weekdayOf(value)})
              </span>
              {selectedSon && <span className="text-yellow-700 text-xs">⭐ 손없는 날</span>}
              {selectedWeather && (
                <span className="text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded-md">
                  {selectedWeather.icon} {selectedWeather.label} {selectedWeather.minTemp}°/{selectedWeather.maxTemp}°
                </span>
              )}
            </span>
          ) : (
            '날짜를 선택해 주세요'
          )}
        </span>
        <CalendarDays size={18} className="text-slate-500 shrink-0" />
      </button>
      {allowClear && isYmd(value) && !disabled && (
        <button type="button" onClick={() => onChange('')} className="mt-1 text-[11px] font-bold text-gray-500 underline">
          날짜 미정으로 변경
        </button>
      )}

      {/* 팝업 달력 */}
      {open && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden select-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
              <b className="text-sm">이사 희망일 선택</b>
              <button type="button" onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-gray-100" aria-label="닫기">
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center justify-between px-3 py-2">
              <button type="button" onClick={() => move(-1)} className="p-2 rounded-lg hover:bg-gray-100" aria-label="이전 달">
                <ChevronLeft size={18} />
              </button>
              <span className="font-black">
                {viewY}년 {viewM}월
              </span>
              <button type="button" onClick={() => move(1)} className="p-2 rounded-lg hover:bg-gray-100" aria-label="다음 달">
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="grid grid-cols-7 text-center text-[11px] font-bold px-3">
              {WEEK.map((w, i) => (
                <div key={w} className={i === 0 ? 'text-red-500' : i === 6 ? 'text-blue-500' : 'text-gray-500'}>
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 p-3">
              {cells.map((d, i) => {
                if (d === null) return <div key={`e${i}`} />
                const dateStr = ymd(viewY, viewM, d)
                const dow = i % 7
                const isSon = isSonEobNeunNal(viewY, viewM, d)
                const isPast = minDate ? dateStr < minDate : false
                const isSelected = dateStr === value
                const weather = !isPast ? weatherDays[dateStr] : undefined
                const titleParts = []
                if (isSon) titleParts.push('손없는 날')
                if (weather) {
                  titleParts.push(`${weather.label} (${weather.minTemp}°~${weather.maxTemp}°, 강수확률 ${weather.pop}%)`)
                }
                return (
                  <button
                    key={dateStr}
                    type="button"
                    disabled={isPast}
                    onClick={() => {
                      onChange(dateStr)
                      setOpen(false)
                    }}
                    title={titleParts.length > 0 ? titleParts.join(' · ') : undefined}
                    className={`relative h-14 rounded-xl text-sm font-bold flex flex-col items-center justify-center gap-0.5 transition-colors ${isSelected
                      ? 'bg-blue-600 text-white'
                      : isPast
                        ? 'text-gray-300 cursor-not-allowed'
                        : isSon
                          ? 'bg-yellow-50 text-yellow-800 hover:bg-yellow-100 border border-yellow-300'
                          : dow === 0
                            ? 'text-red-500 hover:bg-gray-100'
                            : dow === 6
                              ? 'text-blue-500 hover:bg-gray-100'
                              : 'text-gray-800 hover:bg-gray-100'
                      }`}
                  >
                    <span className="leading-none inline-flex items-center gap-0.5">
                      <span>{d}</span>
                      {isSon && !isPast && (
                        <Star
                          size={9}
                          className={isSelected ? 'text-yellow-300 fill-yellow-300' : 'text-yellow-500 fill-yellow-500'}
                        />
                      )}
                    </span>
                    {weather && (
                      <span
                        className={`text-[10px] leading-none font-medium ${
                          isSelected ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {weather.icon} {weather.maxTemp}°
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-gray-200 text-xs text-gray-600">
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1">
                  <Star size={12} className="text-yellow-500 fill-yellow-500 shrink-0" />
                  <span>손없는 날 (이사 수요가 많아 요금 할증될 수 있어요~)</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  ☀️ 오늘부터 16일간 날씨 예보 표시 (서울 기준)
                </div>
              </div>
              {allowClear && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('')
                    setOpen(false)
                  }}
                  className="font-bold text-gray-500 underline"
                >
                  미정
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
