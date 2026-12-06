import prisma from '@/lib/prisma'
import Link from 'next/link'
import { formatKstDate } from '@/lib/kstDate'
import { EstimateRow } from './estimates/EstimateRow'
import { formatPhoneNumber } from '@/lib/format'
import { Calendar, CalendarDays, FilePlus, PhoneCall } from 'lucide-react'
import { getPartnerCompanies } from '@/app/actions/partner'
import { QuickVisitBookingTrigger } from '@/components/PartnerQuickBookingAndStatsModals'
import { isEstimateCancelled } from '@/lib/estimateStatus'
import { STATUS_LABEL, fixVehicleLabel } from '@/lib/smallMove/catalog'
import { formatPhone, fmtMoveDate, fmtKstDateTime } from '@/lib/smallMove/format'

const smStartTime = (optionsJson: string): string => {
  try {
    return JSON.parse(optionsJson || '{}').startTime || ''
  } catch {
    return ''
  }
}

// 한국 표준시(KST, Asia/Seoul) 기준 오늘 날짜 정보 구하기 (Vercel UTC 환경 대응)
function getKoreaToday() {
  const now = new Date()
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
  const dateString = formatter.format(now) // "YYYY-MM-DD"
  const [year, month, day] = dateString.split('-').map(Number)
  
  const dayFormatter = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    weekday: 'long'
  })
  const dayOfWeekKorean = dayFormatter.format(now)

  const shortFormatter = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    weekday: 'short'
  })
  const dayOfWeekShort = shortFormatter.format(now)

  const dayOfWeekNumber = new Date(Date.UTC(year, month - 1, day)).getUTCDay()

  return { year, month, day, dateString, dayOfWeekKorean, dayOfWeekShort, dayOfWeekNumber }
}

export default async function DashboardPage() {
  const [rawEstimates, partners, smallMoves] = await Promise.all([
    prisma.estimate.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        movingType: true,
        customerName: true,
        contact: true,
        estimateDate: true,
        visitDate: true,
        movingDate: true,
        paymentPlan: true,
        createdAt: true,
        environment: true,
      },
    }),
    getPartnerCompanies().catch(() => []),
    prisma.smallMoveRequest.findMany({
      where: { status: { not: 'CANCELED' }, purgedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
  ])

  const allEstimates = rawEstimates.filter(e => !isEstimateCancelled(e))

  const recentEstimates = allEstimates.slice(0, 5)

  const koreaToday = getKoreaToday()

  // KST(UTC+9) 기준 당일 00:00:00 ~ 23:59:59.999
  const kstStartOfDay = new Date(Date.UTC(koreaToday.year, koreaToday.month - 1, koreaToday.day, 0, 0, 0) - 9 * 3600 * 1000)
  const kstEndOfDay = new Date(Date.UTC(koreaToday.year, koreaToday.month - 1, koreaToday.day, 23, 59, 59, 999) - 9 * 3600 * 1000)

  // KST(UTC+9) 기준 당월 1일 00:00:00 ~ 말일 23:59:59.999
  const kstStartOfMonth = new Date(Date.UTC(koreaToday.year, koreaToday.month - 1, 1, 0, 0, 0) - 9 * 3600 * 1000)
  const kstEndOfMonth = new Date(Date.UTC(koreaToday.year, koreaToday.month, 0, 23, 59, 59, 999) - 9 * 3600 * 1000)

  const todayVisitsCount = allEstimates.filter((e) => {
    if (!e.visitDate) return false
    const t = new Date(e.visitDate).getTime()
    return t >= kstStartOfDay.getTime() && t <= kstEndOfDay.getTime()
  }).length

  const thisMonthMovingsCount = allEstimates.filter((e) => {
    if (!e.movingDate) return false
    const t = new Date(e.movingDate).getTime()
    return t >= kstStartOfMonth.getTime() && t <= kstEndOfMonth.getTime()
  }).length

  const pendingCount = allEstimates.filter((e) => {
    let pay: any = {}
    try {
      if (e.paymentPlan) pay = JSON.parse(e.paymentPlan)
    } catch {}
    return !pay?.downPaymentPaid
  }).length

  const smallPendingCount = smallMoves.filter((s) => s.status === 'RECEIVED' || s.status === 'REVIEWING').length
  const smallTodayCount = smallMoves.filter((s) => {
    if (!s.movingDate) return false
    const t = new Date(s.movingDate).getTime()
    return t >= kstStartOfDay.getTime() && t <= kstEndOfDay.getTime()
  }).length
  const smallMonthCount = smallMoves.filter((s) => {
    if (!s.movingDate) return false
    const t = new Date(s.movingDate).getTime()
    return t >= kstStartOfMonth.getTime() && t <= kstEndOfMonth.getTime()
  }).length
  const recentSmallMoves = smallMoves.slice(0, 5)

  return (
    <div className="space-y-3 sm:space-y-6">
      {/* 대시보드 헤더 및 금일 날짜/요일 배너 */}
      <div className="bg-white p-3 sm:p-6 rounded-xl sm:rounded-2xl shadow-xs border border-gray-200/90 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 sm:gap-4">
        <div className="space-y-1 sm:space-y-1.5">
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-3xl font-black text-gray-900 tracking-tight">대시보드</h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              운영 현황
            </span>
          </div>

          {/* 금일 날짜와 요일 강조 표기 */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-0.5 sm:pt-1">
            <div className="inline-flex items-center gap-1.5 sm:gap-2 bg-gradient-to-r from-blue-50 to-indigo-50/60 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl border border-blue-200/80 shadow-2xs">
              <Calendar className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-blue-600 shrink-0" />
              <span className="text-[11px] sm:text-sm font-semibold text-gray-500">오늘 :</span>
              <span className="text-xs sm:text-base font-black text-gray-900 tracking-tight">
                {koreaToday.year}년 {koreaToday.month}월 {koreaToday.day}일
              </span>
              <span className={`px-1.5 py-0.2 sm:px-2 sm:py-0.5 rounded text-[10px] sm:text-sm font-bold shadow-2xs ${
                koreaToday.dayOfWeekNumber === 0 
                  ? 'bg-red-500 text-white' 
                  : koreaToday.dayOfWeekNumber === 6 
                    ? 'bg-blue-600 text-white' 
                    : 'bg-blue-600 text-white'
              }`}>
                {koreaToday.dayOfWeekKorean}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <Link 
            href="/calendar"
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg sm:rounded-xl font-bold text-xs sm:text-sm text-gray-700 bg-gray-50 hover:bg-gray-100 border border-gray-200 transition-colors shadow-xs whitespace-nowrap"
          >
            <CalendarDays size={15} className="text-blue-600 shrink-0" />
            <span>일정 캘린더</span>
          </Link>
          <QuickVisitBookingTrigger initialPartners={partners} />
          <Link 
            href="/small-moves/new" 
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 bg-emerald-600 text-white px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg sm:rounded-xl font-bold text-xs sm:text-sm hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap"
          >
            <PhoneCall size={15} className="shrink-0" />
            <span>소형전화견적</span>
          </Link>
          <Link 
            href="/estimates/new" 
            className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 bg-blue-600 text-white px-3 py-2 sm:px-4 sm:py-2.5 rounded-lg sm:rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-700 transition-colors shadow-sm whitespace-nowrap"
          >
            <FilePlus size={15} className="shrink-0" />
            <span>새 견적 작성</span>
          </Link>
        </div>
      </div>

      {/* 핵심 3대 통계 카드 (모바일에서도 1행 3열로 컴팩트하게 노출) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-6">
        <div className="bg-white p-2.5 sm:p-6 rounded-xl shadow-2xs sm:shadow-sm border border-gray-100 flex flex-col justify-between">
          <div className="flex justify-between items-center gap-1">
            <h2 className="text-gray-700 text-[11px] sm:text-sm font-semibold truncate" title="오늘 예정된 방문견적">
              <span className="sm:hidden">오늘 방문</span>
              <span className="hidden sm:inline">오늘 예정된 방문견적</span>
            </h2>
            <span className="text-[10px] sm:text-[11px] font-bold text-blue-600 bg-blue-50 px-1 py-0.2 sm:px-2 sm:py-0.5 rounded-full border border-blue-100 shrink-0">
              {koreaToday.month}.{koreaToday.day}
            </span>
          </div>
          <p className="text-lg sm:text-3xl font-black text-gray-900 mt-1 sm:mt-2 tracking-tight">{todayVisitsCount}건</p>
        </div>

        <div className="bg-white p-2.5 sm:p-6 rounded-xl shadow-2xs sm:shadow-sm border border-gray-100 flex flex-col justify-between">
          <h2 className="text-gray-700 text-[11px] sm:text-sm font-semibold truncate" title="이번 달 이사 건수">
            <span className="sm:hidden">이달 이사</span>
            <span className="hidden sm:inline">이번 달 이사 건수</span>
          </h2>
          <p className="text-lg sm:text-3xl font-black text-gray-900 mt-1 sm:mt-2 tracking-tight">{thisMonthMovingsCount}건</p>
        </div>

        <div className="bg-white p-2.5 sm:p-6 rounded-xl shadow-2xs sm:shadow-sm border border-gray-100 flex flex-col justify-between">
          <h2 className="text-gray-700 text-[11px] sm:text-sm font-semibold truncate" title="대기 중인 견적 (미계약)">
            <span className="sm:hidden">대기 견적</span>
            <span className="hidden sm:inline">대기 중인 견적 (미계약)</span>
          </h2>
          <p className="text-lg sm:text-3xl font-black text-gray-900 mt-1 sm:mt-2 tracking-tight">{pendingCount}건</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-3 sm:p-6 border-b border-gray-100 flex justify-between items-center">
          <h2 className="text-sm sm:text-lg font-bold text-gray-900">최근 작성된 견적</h2>
          <Link href="/estimates" className="text-xs sm:text-sm text-blue-600 hover:underline font-medium">전체 보기</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-100/90 text-gray-800 text-sm font-semibold border-b border-gray-200">
                <th className="p-4 font-bold whitespace-nowrap">식별코드</th>
                <th className="p-4 font-bold whitespace-nowrap">고객명</th>
                <th className="p-4 font-bold whitespace-nowrap">연락처</th>
                <th className="p-4 font-bold whitespace-nowrap">접수일자</th>
                <th className="p-4 font-bold whitespace-nowrap">이사종류</th>
                <th className="p-4 font-bold whitespace-nowrap">결제상태</th>
              </tr>
            </thead>
            <tbody>
              {recentEstimates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-600 font-medium">
                    최근 작성된 견적이 없습니다.
                  </td>
                </tr>
              ) : (
                recentEstimates.map(est => {
                  const payPlanObj = est.paymentPlan ? JSON.parse(est.paymentPlan) : {}
                  let paymentStatusText = "미입금"
                  let paymentStatusClass = "bg-gray-100 text-gray-800 border border-gray-300"
                  
                  if (payPlanObj.balancePaid) {
                    paymentStatusText = "정산완료"
                    paymentStatusClass = "bg-green-100 text-green-800 border border-green-300"
                  } else if (payPlanObj.intermediatePaymentPaid) {
                    paymentStatusText = "중도금 완료"
                    paymentStatusClass = "bg-blue-100 text-blue-800 border border-blue-300"
                  } else if (payPlanObj.downPaymentPaid) {
                    paymentStatusText = "계약금 완료"
                    paymentStatusClass = "bg-amber-100 text-amber-900 border border-amber-300"
                  }

                  return (
                    <EstimateRow key={est.id} id={est.id}>
                      <td className="p-4 font-bold text-blue-600 hover:underline">{est.id}</td>
                      <td className="p-4 font-bold text-gray-900">{est.customerName}</td>
                      <td className="p-4 font-medium text-gray-900">{formatPhoneNumber(est.contact)}</td>
                      <td className="p-4 font-medium text-gray-900">{formatKstDate(est.estimateDate)}</td>
                      <td className="p-4">
                        <span className="px-2.5 py-1 bg-gray-100 text-gray-900 rounded-md text-xs font-bold border border-gray-200">
                          {est.movingType === 'P' ? '포장이사' : est.movingType === 'G' ? '일반이사' : '보관이사'}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2.5 py-1 rounded-md text-xs font-bold ${paymentStatusClass}`}>
                          {paymentStatusText}
                        </span>
                      </td>
                    </EstimateRow>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 소형이사 · 소형전화견적 현황 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-3 sm:p-5 border-b border-gray-100 flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-lg font-bold text-gray-900">소형이사 · 전화견적</h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
              미확정 {smallPendingCount}건
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              오늘 이사 {smallTodayCount}건
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-700">
              이달 {smallMonthCount}건
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs sm:text-sm">
            <Link href="/small-moves/new" className="text-emerald-700 hover:underline font-bold">
              + 전화견적 등록
            </Link>
            <Link href="/small-moves" className="text-blue-600 hover:underline font-medium">
              전체 보기
            </Link>
          </div>
        </div>
        {recentSmallMoves.length === 0 ? (
          <p className="p-6 text-center text-gray-500 text-sm">접수된 소형이사 내역이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {recentSmallMoves.map((sm) => {
              const isPhone = sm.channel.startsWith('전화')
              return (
                <li key={sm.id}>
                  <Link href={`/small-moves/${sm.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm">
                        <span className="font-mono font-bold text-blue-700">{sm.id}</span>
                        <span className="font-bold text-gray-900">{sm.customerName}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${isPhone ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'}`}>
                          {isPhone ? sm.channel : '웹접수'}
                        </span>
                        <span className="text-xs text-gray-500">{sm.contact ? formatPhone(sm.contact) : ''}</span>
                      </div>
                      <p className="text-xs text-gray-500 truncate mt-0.5">
                        {sm.fromAddress} → {sm.toAddress}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-gray-600">
                        <span><span className="text-gray-400">접수</span> <b className="text-gray-800">{fmtKstDateTime(sm.createdAt).slice(5)}</b></span>
                        <span>
                          <span className="text-gray-400">이사</span>{' '}
                          <b className="text-blue-800">
                            {sm.movingDate ? fmtMoveDate(sm.movingDate).slice(5) : '미정'}
                            {smStartTime(sm.options) ? ` ${smStartTime(sm.options)}` : ''}
                          </b>
                        </span>
                        <span><span className="text-gray-400">거리</span> <b className="text-gray-800">{Math.round(sm.distanceKm * 10) / 10}km</b></span>
                        <span><span className="text-gray-400">물량</span> <b className="text-gray-800">{sm.totalCbm}㎥</b><span className="text-gray-500"> · {fixVehicleLabel(sm.vehicleLabel)}</span></span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black text-sm text-gray-900">
                        {sm.finalAmount != null ? `${sm.finalAmount.toLocaleString('ko-KR')}원` : `${Math.round(sm.estMin / 10000)}~${Math.round(sm.estMax / 10000)}만`}
                      </div>
                      <div className="text-[11px] text-gray-500">{STATUS_LABEL[sm.status] || sm.status}</div>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
