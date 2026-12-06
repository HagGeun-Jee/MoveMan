import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import prisma from '@/lib/prisma'
import { parseKstDateOnly, parseKstDateTime, getKstParts } from '@/lib/kstDate'
import { isValidKoreanMobile, normalizePhone, sendSms } from '@/lib/smallMove/sms'
import { rateLimit, clientIp } from '@/lib/smallMove/purge'
import { getDistance } from '@/app/actions/distance'
import { notifyAdminsNewRequest } from '@/lib/adminNotify'

export const runtime = 'nodejs'

const ALLOWED_WORK_TYPES = new Set(['사다리차', '엘리베이터', '수작업', '계단'])
const ALLOWED_HOME_MOVING_TYPES = new Set(['P', 'G', 'H', 'K'])

function str(v: unknown, max: number) {
  return String(v ?? '').trim().slice(0, max)
}

function sanitizeWorkTypes(arr: unknown): string[] {
  if (!Array.isArray(arr)) return []
  return arr
    .map((v) => String(v ?? '').trim())
    .filter((v) => ALLOWED_WORK_TYPES.has(v))
}

export async function POST(req: Request) {
  const ip = clientIp(req)
  if (!rateLimit('visit-submit:' + ip, 6, 60 * 60 * 1000)) {
    return NextResponse.json(
      { ok: false, message: '접수 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 429 },
    )
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, message: '잘못된 요청입니다.' }, { status: 400 })
  }

  // 스팸 방지 허니팟
  if (body?.website) return NextResponse.json({ ok: true, id: 'EST-OK' })

  const visitCategory = body?.visitCategory === 'OFFICE' ? 'OFFICE' : body?.visitCategory === 'HOME' ? 'HOME' : ''
  if (!visitCategory) {
    return NextResponse.json({ ok: false, message: '이사 구분을 선택해 주세요.' }, { status: 400 })
  }

  const movingType =
    visitCategory === 'OFFICE'
      ? 'O'
      : ALLOWED_HOME_MOVING_TYPES.has(String(body?.movingType || ''))
        ? String(body.movingType)
        : 'P'

  const customerName = str(body.customerName, 40)
  const contact = normalizePhone(str(body.contact, 20))
  const fromAddress = str(body.fromAddress, 200)
  const toAddress = str(body.toAddress, 200)
  const fromFloor = str(body.fromFloor, 20)
  const toFloor = str(body.toFloor, 20)
  const fromWorkTypes = sanitizeWorkTypes(body.fromWorkTypes)
  const toWorkTypes = sanitizeWorkTypes(body.toWorkTypes)
  const visitDateStr = str(body.visitDate, 10)
  const visitTimeStr = str(body.visitTime, 5)
  const movingDateStr = str(body.movingDate, 10)
  const pyeong = str(body.pyeong, 20)
  const specialNotesInput = str(body.specialNotes, 500)

  if (!customerName) {
    return NextResponse.json({ ok: false, message: '성함(또는 담당자명)을 입력해 주세요.' }, { status: 400 })
  }
  if (!isValidKoreanMobile(contact)) {
    return NextResponse.json({ ok: false, message: '휴대폰 번호를 010-0000-0000 형식으로 정확히 입력해 주세요.' }, { status: 400 })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDateStr)) {
    return NextResponse.json({ ok: false, message: '방문견적 희망 날짜를 선택해 주세요.' }, { status: 400 })
  }
  if (!fromAddress || !toAddress) {
    return NextResponse.json({ ok: false, message: '출발지와 도착지 주소를 모두 입력해 주세요.' }, { status: 400 })
  }
  if (!body.privacyConsent) {
    return NextResponse.json({ ok: false, message: '개인정보 수집·이용에 동의해 주세요.' }, { status: 400 })
  }

  const normalizedVisitTime = /^\d{2}:\d{2}$/.test(visitTimeStr) ? visitTimeStr : '00:00'
  const visitDate = parseKstDateTime(`${visitDateStr}T${normalizedVisitTime}`)
  if (!visitDate) {
    return NextResponse.json({ ok: false, message: '방문견적 희망 일시 형식이 올바르지 않습니다.' }, { status: 400 })
  }

  const movingDate = /^\d{4}-\d{2}-\d{2}$/.test(movingDateStr) ? parseKstDateOnly(movingDateStr) : null

  const now = new Date()
  const estParts = getKstParts(now)!
  const todayYmd = `${estParts.yyyy}-${estParts.MM}-${estParts.dd}`
  const estimateDate = parseKstDateOnly(todayYmd) || now

  // 거리 및 통행료 자동 계산 (실패 시 0으로 fallback)
  let distance = 0
  let distanceDuration = ''
  let tollFare = 0
  try {
    const d = await getDistance(fromAddress, toAddress)
    if (d?.success && d.distanceKm > 0) {
      distance = d.distanceKm
      distanceDuration = d.durationText || ''
      tollFare = d.tollFare ?? 0
    }
  } catch {
    // 거리 계산 실패는 접수 진행을 막지 않음
  }

  const categoryTag = visitCategory === 'OFFICE' ? '[사무실이사 방문접수]' : '[가정이사 방문접수]'
  const pyeongTag = pyeong ? `규모/평형: ${pyeong}` : ''
  const specialNotes = [categoryTag, pyeongTag, specialNotesInput].filter(Boolean).join(' · ')

  const environmentObj: Record<string, any> = {
    labors: [],
    vehicles: [],
    organizeStatus: '',
    fromFloor,
    fromWorkTypes,
    toFloor,
    toWorkTypes,
    distance,
    distanceDuration,
    distanceDetail: '',
    baseDistanceKm: 30,
    tollFare,
    roundTollFare: tollFare * 2,
    extraDistanceKm: Math.max(0, Math.round((distance - 30) * 10) / 10),
    distanceExtraCost: 0,
    ladderTonnage: '5',
    ladderFromCost: 0,
    ladderToCost: 0,
    ladderTotalCost: 0,
    deadSpaceRatio: 0,
    installRequestItems: [],
    scheduledMessages: [],
    specialNotes,
    estimatorName: '온라인접수',
    requestSource: 'PUBLIC_VISIT_REQUEST',
    visitCategory,
    ...(pyeong ? { fromUnitAreaInfo: { supplyPyeong: pyeong } } : {}),
  }

  const adminHistory = JSON.stringify([
    {
      action: 'CREATE',
      by: '고객 온라인접수',
      at: now.toISOString(),
    },
  ])

  const dateStr = `${estParts.yyyy.slice(-2)}${estParts.MM}${estParts.dd}`
  const prefix = `${movingType}${dateStr}`

  const lastEstimate = await prisma.estimate.findFirst({
    where: { id: { startsWith: prefix } },
    orderBy: { id: 'desc' },
  })
  let seq = lastEstimate ? (parseInt(lastEstimate.id.slice(-4), 10) || 0) + 1 : 1

  let createdId = `${prefix}${seq.toString().padStart(4, '0')}`
  let created = false

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (attempt > 0) {
        const latest = await prisma.estimate.findFirst({
          where: { id: { startsWith: prefix } },
          orderBy: { id: 'desc' },
        })
        const nextSeq = latest ? (parseInt(latest.id.slice(-4), 10) || 0) + 1 : seq + attempt
        createdId = `${prefix}${nextSeq.toString().padStart(4, '0')}`
      }
      await prisma.estimate.create({
        data: {
          id: createdId,
          movingType,
          customerName,
          contact,
          fromAddress,
          toAddress,
          estimateDate,
          movingDate,
          organizeDate: null,
          visitDate,
          cbmItems: '[]',
          materials: '{}',
          environment: JSON.stringify(environmentObj),
          paymentPlan: '{}',
          adminHistory,
          movingCost: 0,
          storageCost: 0,
          storageDays: 0,
          additionalCost: 0,
          vat: 0,
          totalAmount: 0,
        },
      })
      created = true
      break
    } catch (err: any) {
      if (err?.code === 'P2002' && attempt < 4) continue
      throw err
    }
  }

  if (!created) {
    return NextResponse.json({ ok: false, message: '접수번호 생성 중 오류가 발생했습니다. 다시 시도해 주세요.' }, { status: 500 })
  }

  revalidatePath('/calendar')
  revalidatePath('/estimates')

  const catLabel = visitCategory === 'OFFICE' ? '사무실이사' : '가정이사'
  const shortAddr = (a: string) => a.split(/\s+/).slice(0, 2).join(' ')
  const visitSummary = `${visitDateStr}${visitTimeStr ? ` ${visitTimeStr}` : ''}`

  await notifyAdminsNewRequest({
    title: `[${catLabel} 방문접수] ${customerName}님`,
    body: `방문희망 ${visitSummary} · ${shortAddr(fromAddress)} → ${shortAddr(toAddress)}`,
    url: `/estimates/${createdId}`,
    category: visitCategory === 'OFFICE' ? 'VISIT_OFFICE' : 'VISIT_HOME',
    requestId: createdId,
  }).catch(() => {})

  const adminPhone = process.env.ADMIN_NOTIFY_PHONE
  if (adminPhone) {
    void sendSms(
      adminPhone,
      `[이사브로스] ${catLabel} 방문접수 ${createdId} ${customerName} / 방문 ${visitSummary}`,
      '방문견적접수',
    )
  }

  return NextResponse.json({
    ok: true,
    id: createdId,
    visitCategory,
    movingType,
    visitDate: visitDateStr,
    visitTime: visitTimeStr || '',
  })
}
