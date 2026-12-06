'use client'

import { useState } from 'react'
import DaumPostcodeEmbed from 'react-daum-postcode'
import { MoveDatePicker } from '@/components/MoveDatePicker'
import { CalendarCheck, CheckCircle2, MapPin, Building2, Home } from 'lucide-react'

const HOME_MOVING_TYPES = [
  { id: 'P', label: '포장이사', desc: '포장·운반·정리까지 전체 진행' },
  { id: 'H', label: '반포장이사', desc: '포장·운반 지원 (잔짐 정리 직접)' },
  { id: 'G', label: '일반이사', desc: '박스 포장 후 운반 중심 진행' },
  { id: 'K', label: '보관이사', desc: '일정 기간 보관 후 도착지 이사' },
] as const

const WORK_TYPE_OPTIONS = ['엘리베이터', '사다리차', '계단', '수작업'] as const

const VISIT_TIME_OPTIONS = [
  { value: '', label: '시간 상관없음 / 담당자 협의' },
  { value: '09:00', label: '09:00 (오전 9시)' },
  { value: '10:00', label: '10:00 (오전 10시)' },
  { value: '11:00', label: '11:00 (오전 11시)' },
  { value: '13:00', label: '13:00 (오후 1시)' },
  { value: '14:00', label: '14:00 (오후 2시)' },
  { value: '15:00', label: '15:00 (오후 3시)' },
  { value: '16:00', label: '16:00 (오후 4시)' },
  { value: '17:00', label: '17:00 (오후 5시)' },
  { value: '18:00', label: '18:00 (오후 6시)' },
  { value: '19:00', label: '19:00 (오후 7시)' },
]

function formatPhone(v: string) {
  const d = v.replace(/[^0-9]/g, '').slice(0, 11)
  if (d.length < 4) return d
  if (d.length < 8) return d.slice(0, 3) + '-' + d.slice(3)
  return d.slice(0, 3) + '-' + d.slice(3, d.length - 4) + '-' + d.slice(-4)
}

interface SideState {
  address: string
  detailAddress: string
  floor: string
  workTypes: string[]
}

const emptySide = (): SideState => ({
  address: '',
  detailAddress: '',
  floor: '',
  workTypes: ['엘리베이터'],
})

export function VisitEstimateForm({
  visitCategory,
  onResetAll,
}: {
  visitCategory: 'HOME' | 'OFFICE'
  onResetAll?: () => void
}) {
  const isOffice = visitCategory === 'OFFICE'
  const today = new Date().toISOString().slice(0, 10)

  const [movingType, setMovingType] = useState<string>(isOffice ? 'O' : 'P')
  const [pyeong, setPyeong] = useState('')
  const [visitDate, setVisitDate] = useState('')
  const [visitTime, setVisitTime] = useState('')
  const [movingDate, setMovingDate] = useState('')
  const [movingDateUndecided, setMovingDateUndecided] = useState(false)

  const [from, setFrom] = useState<SideState>(emptySide())
  const [to, setTo] = useState<SideState>(emptySide())
  const [postcodeFor, setPostcodeFor] = useState<'from' | 'to' | null>(null)

  const [customerName, setCustomerName] = useState('')
  const [contact, setContact] = useState('')
  const [specialNotes, setSpecialNotes] = useState('')
  const [privacyConsent, setPrivacyConsent] = useState(false)
  const [website, setWebsite] = useState('')

  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [doneResult, setDoneResult] = useState<{
    id: string
    visitDate: string
    visitTime: string
  } | null>(null)

  const toggleWorkType = (which: 'from' | 'to', type: string) => {
    const updater = (prev: SideState): SideState => {
      const exists = prev.workTypes.includes(type)
      return {
        ...prev,
        workTypes: exists ? prev.workTypes.filter((t) => t !== type) : [...prev.workTypes, type],
      }
    }
    if (which === 'from') setFrom(updater)
    else setTo(updater)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!visitDate) {
      setError('방문견적 희망 날짜를 선택해 주세요.')
      return
    }
    if (!movingDateUndecided && !movingDate) {
      setError('이사 희망일을 선택하거나 "아직 미정이에요"를 체크해 주세요.')
      return
    }
    if (!from.address.trim()) {
      setError('출발지 주소를 검색해 주세요.')
      return
    }
    if (!to.address.trim()) {
      setError('도착지 주소를 검색해 주세요.')
      return
    }
    if (!customerName.trim()) {
      setError(isOffice ? '업체명 또는 담당자 성함을 입력해 주세요.' : '신청인 성함을 입력해 주세요.')
      return
    }
    if (!/^01[016789]-\d{3,4}-\d{4}$/.test(contact.trim())) {
      setError('휴대폰 번호를 010-0000-0000 형식으로 정확히 입력해 주세요.')
      return
    }
    if (!privacyConsent) {
      setError('개인정보 수집·이용에 동의해 주세요.')
      return
    }

    const fullFromAddr = [from.address.trim(), from.detailAddress.trim()].filter(Boolean).join(' ')
    const fullToAddr = [to.address.trim(), to.detailAddress.trim()].filter(Boolean).join(' ')

    setSubmitting(true)
    try {
      const res = await fetch('/api/public/visit-estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          website,
          visitCategory,
          movingType: isOffice ? 'O' : movingType,
          pyeong: pyeong.trim(),
          visitDate,
          visitTime,
          movingDate: movingDateUndecided ? '' : movingDate,
          fromAddress: fullFromAddr,
          toAddress: fullToAddr,
          fromFloor: from.floor.trim(),
          toFloor: to.floor.trim(),
          fromWorkTypes: from.workTypes,
          toWorkTypes: to.workTypes,
          customerName: customerName.trim(),
          contact: contact.trim(),
          specialNotes: specialNotes.trim(),
          privacyConsent,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.ok) {
        setError(json.message || '방문견적 접수 중 오류가 발생했습니다.')
        return
      }
      setDoneResult({
        id: json.id,
        visitDate: json.visitDate,
        visitTime: json.visitTime,
      })
      window.scrollTo({ top: 0 })
    } catch {
      setError('네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.')
    } finally {
      setSubmitting(false)
    }
  }

  if (doneResult) {
    return (
      <div className="space-y-4 pt-2">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-xs">
          <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-slate-900">방문견적 접수가 완료되었습니다</h2>
          <p className="text-sm text-slate-600">
            담당자 확인 후 선택하신 방문 희망 일시에 맞춰 확정 안내 연락을 드리겠습니다.
          </p>
          <div className="bg-slate-50 rounded-xl p-4 text-sm space-y-1.5 text-left border border-slate-200/80">
            <div className="flex justify-between">
              <span className="text-slate-500">접수번호</span>
              <span className="font-mono font-black text-blue-700">{doneResult.id}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">이사 구분</span>
              <span className="font-bold text-slate-800">
                {isOffice ? '사무실이사 (방문견적)' : '가정이사 (방문견적)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">방문 희망 일시</span>
              <span className="font-bold text-emerald-700">
                {doneResult.visitDate} {doneResult.visitTime || '(시간 협의)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">신청인</span>
              <span className="font-bold text-slate-800">
                {customerName} ({contact})
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (onResetAll ? onResetAll() : window.location.assign('/s'))}
          className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-sm shadow-xs"
        >
          처음으로 돌아가기
        </button>
      </div>
    )
  }

  const renderSideSection = (title: string, which: 'from' | 'to', side: SideState, setSide: (s: SideState) => void) => (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <h3 className="font-black text-slate-900 flex items-center gap-1.5">
        <MapPin className="w-4 h-4 text-blue-600" />
        {title}
      </h3>
      <div className="flex gap-2">
        <input
          readOnly
          value={side.address}
          placeholder="주소를 검색해 주세요"
          onClick={() => setPostcodeFor(which)}
          className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm cursor-pointer"
        />
        <button
          type="button"
          onClick={() => setPostcodeFor(which)}
          className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm px-4 rounded-xl shrink-0"
        >
          주소검색
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <input
          type="text"
          value={side.detailAddress}
          onChange={(e) => setSide({ ...side, detailAddress: e.target.value })}
          placeholder="상세주소 (동·호수)"
          className="col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={side.floor}
          onChange={(e) => setSide({ ...side, floor: e.target.value })}
          placeholder="층수 (예: 5층)"
          className="col-span-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
        />
      </div>
      <div>
        <span className="block text-xs font-bold text-slate-600 mb-1.5">작업 여건 (중복 선택 가능)</span>
        <div className="flex flex-wrap gap-1.5">
          {WORK_TYPE_OPTIONS.map((wt) => {
            const active = side.workTypes.includes(wt)
            return (
              <button
                key={wt}
                type="button"
                onClick={() => toggleWorkType(which, wt)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {wt}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* 허니팟 */}
      <input
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
        aria-hidden
      />

      {/* 상단 구분 안내 */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
          {isOffice ? <Building2 className="w-5 h-5" /> : <Home className="w-5 h-5" />}
        </div>
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="font-black text-blue-950">
              {isOffice ? '사무실이사' : '가정이사'}
            </span>
            <span className="text-[11px] font-bold bg-blue-600 text-white px-2 py-0.5 rounded-full">
              방문견적 접수
            </span>
          </div>
          <p className="text-xs text-blue-900/80 leading-relaxed">
            {isOffice
              ? '사무실 규모·집기·동선 확인을 위해 전문 견적 담당자가 직접 방문하여 정확한 견적을 안내해 드립니다.'
              : '투룸·쓰리룸 이상(15평형 이상) 가정이사는 정확한 물량과 작업환경 파악을 위해 방문견적으로 진행됩니다.'}
          </p>
        </div>
      </div>

      {/* 1. 이사 형태 & 일정 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
        <h3 className="font-black text-slate-900 flex items-center gap-1.5">
          <CalendarCheck className="w-4 h-4 text-blue-600" />
          1. 이사 정보 및 방문견적 희망 일시
        </h3>

        {!isOffice && (
          <div className="space-y-2">
            <span className="block text-sm font-bold text-slate-700">이사 종류</span>
            <div className="grid grid-cols-2 gap-2">
              {HOME_MOVING_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMovingType(t.id)}
                  className={`text-left rounded-xl border-2 px-3 py-2.5 transition-colors ${
                    movingType === t.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200'
                  }`}
                >
                  <div className="font-black text-sm text-slate-900">{t.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="block text-sm font-bold text-slate-700">
          {isOffice ? '사무실 평수 / 규모 (선택)' : '주거 평형 / 방 개수 (선택)'}
          <input
            type="text"
            value={pyeong}
            onChange={(e) => setPyeong(e.target.value)}
            placeholder={isOffice ? '예: 35평, 직원 12명 규모' : '예: 24평형, 방 3개'}
            className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-normal"
          />
        </label>

        <div className="space-y-2 pt-1 border-t border-slate-100">
          <span className="block text-sm font-bold text-slate-800">
            방문견적 희망 날짜 <span className="text-red-500">*</span>
          </span>
          <MoveDatePicker value={visitDate} onChange={setVisitDate} minDate={today} />
          <label className="block text-sm font-bold text-slate-700 pt-1">
            방문견적 희망 시간
            <select
              value={visitTime}
              onChange={(e) => setVisitTime(e.target.value)}
              className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-normal bg-white"
            >
              {VISIT_TIME_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-2 pt-1 border-t border-slate-100">
          <span className="block text-sm font-bold text-slate-800">이사 희망일</span>
          <MoveDatePicker
            value={movingDate}
            onChange={setMovingDate}
            minDate={today}
            disabled={movingDateUndecided}
          />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={movingDateUndecided}
              onChange={(e) => setMovingDateUndecided(e.target.checked)}
              className="w-4 h-4"
            />
            이사일은 아직 미정이에요
          </label>
        </div>
      </div>

      {/* 2. 출발지 / 도착지 */}
      {renderSideSection('2. 출발지 (현재 위치)', 'from', from, setFrom)}
      {renderSideSection('3. 도착지 (이사 갈 곳)', 'to', to, setTo)}

      {/* 3. 신청인 정보 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <h3 className="font-black text-slate-900">4. 신청인 정보 및 특이사항</h3>
        <label className="block text-sm font-bold text-slate-700">
          {isOffice ? '업체명 / 담당자 성함' : '성함'} <span className="text-red-500">*</span>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder={isOffice ? '예: (주)OOO / 홍길동' : '홍길동'}
            className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-normal"
          />
        </label>
        <label className="block text-sm font-bold text-slate-700">
          휴대폰 번호 <span className="text-red-500">*</span>
          <input
            type="tel"
            inputMode="numeric"
            value={contact}
            onChange={(e) => setContact(formatPhone(e.target.value))}
            placeholder="010-0000-0000"
            className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-normal"
          />
        </label>
        <label className="block text-sm font-bold text-slate-700">
          특이사항 / 요청사항 (선택)
          <textarea
            rows={3}
            value={specialNotes}
            onChange={(e) => setSpecialNotes(e.target.value)}
            placeholder={
              isOffice
                ? '예: 책상 10대, 복합기, 서버랙 이전 필요 / 건물 화물엘리베이터 예약 여부 등'
                : '예: 붙박이장 분해설치, 돌침대, 피아노 등 대형 가구 안내'
            }
            className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-normal"
          />
        </label>
        <label className="flex items-start gap-2 text-xs text-slate-600 pt-1">
          <input
            type="checkbox"
            checked={privacyConsent}
            onChange={(e) => setPrivacyConsent(e.target.checked)}
            className="w-4 h-4 mt-0.5 shrink-0"
          />
          <span>
            방문견적 일정 안내 및 상담을 위한 개인정보(성함, 연락처, 주소) 수집·이용에 동의합니다.
          </span>
        </label>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-bold rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white font-black text-base shadow"
      >
        {submitting ? '접수 처리 중...' : '방문견적 일정 접수하기'}
      </button>

      {/* 다음 주소검색 모달 */}
      {postcodeFor && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setPostcodeFor(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="font-black text-sm">
                {postcodeFor === 'from' ? '출발지 주소 검색' : '도착지 주소 검색'}
              </span>
              <button
                type="button"
                onClick={() => setPostcodeFor(null)}
                className="text-xs font-bold text-slate-500 px-2 py-1"
              >
                닫기
              </button>
            </div>
            <DaumPostcodeEmbed
              onComplete={(data) => {
                const addr = data.roadAddress || data.jibunAddress
                if (postcodeFor === 'from') setFrom((s) => ({ ...s, address: addr }))
                else setTo((s) => ({ ...s, address: addr }))
                setPostcodeFor(null)
              }}
            />
          </div>
        </div>
      )}
    </form>
  )
}
