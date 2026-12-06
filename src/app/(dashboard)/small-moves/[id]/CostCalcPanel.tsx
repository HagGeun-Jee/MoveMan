'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Coins, TrendingUp } from 'lucide-react'
import { CostCalculatorModal } from '@/components/CostCalculatorModal'
import { computeLadderFeeFromFares } from '@/lib/movingSeason'
import type { CostStandardData } from '@/app/actions/costStandards'
import type { LadderFareItem } from '@/types/ladder'
import { saveSmallMoveCostAction } from '@/app/actions/smallMove'

const won = (n: number) => n.toLocaleString('ko-KR') + '원'

// 소형이사 차량 톤수별 투입 인원 (견적 엔진과 동일 기준: 기사 포함 외 보조 인력)
const HELPERS_BY_TIER: Record<string, number> = { '1': 1, '2.5': 2, '5': 3 }

export function CostCalcPanel(props: {
  id: string
  disabled: boolean
  vehicleLabel: string
  tierKey: '1' | '2.5' | '5'
  totalCbm: number
  distanceKm: number
  tollFare: number
  tollFareByClass?: { class1: number; class2: number; class3: number } | null
  movingDateIso: string | null
  fromFloor: number
  toFloor: number
  isFromLadder: boolean
  isToLadder: boolean
  costStandards: CostStandardData
  ladderFares: LadderFareItem[]
  estMin: number
  estMax: number
  finalAmount: number | null
  costBasedPrice: number | null
  costBasedAt: string | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const men = HELPERS_BY_TIER[props.tierKey] ?? 1
  const calcSide = (floor: number, ladder: boolean) =>
    ladder ? computeLadderFeeFromFares(String(floor), props.tierKey, props.ladderFares)?.cost || 0 : 0
  const fromLadderCost = calcSide(props.fromFloor, props.isFromLadder)
  const toLadderCost = calcSide(props.toFloor, props.isToLadder)
  const totalLadderCost = fromLadderCost + toLadderCost

  const compareBase = props.finalAmount ?? Math.round((props.estMin + props.estMax) / 2)
  const diff = props.costBasedPrice != null ? compareBase - props.costBasedPrice : null

  const handleApply = async (price: number) => {
    setSaving(true)
    try {
      await saveSmallMoveCostAction(props.id, price)
      alert(`원가 기반 산출 금액 ${won(price)}이 저장되었습니다.\n아래 "견적 확정/회신"의 확정 금액 기본값으로 사용됩니다.`)
      router.refresh()
    } catch (e: any) {
      alert(e?.message || '저장에 실패했습니다.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="bg-amber-50/60 rounded-2xl border border-amber-200 p-4 text-sm space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-black flex items-center gap-1.5 text-amber-900">
          <TrendingUp size={16} /> 원가·수익 분석
        </h2>
        <button
          type="button"
          disabled={props.disabled || saving}
          onClick={() => setOpen(true)}
          className="text-xs font-bold flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 disabled:opacity-50"
        >
          <Coins size={13} className="text-amber-600" />
          원가 산출 시뮬레이터
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-2 text-xs">
        <div className="bg-white rounded-xl border border-amber-100 px-3 py-2">
          <p className="text-gray-500">자동 산정 범위</p>
          <p className="font-black text-gray-900">{won(props.estMin)} ~ {won(props.estMax)}</p>
        </div>
        <div className="bg-white rounded-xl border border-amber-100 px-3 py-2">
          <p className="text-gray-500">확정 금액</p>
          <p className="font-black text-gray-900">{props.finalAmount != null ? won(props.finalAmount) : '미확정'}</p>
        </div>
        <div className="bg-white rounded-xl border border-amber-100 px-3 py-2">
          <p className="text-gray-500">원가 기반 산출 금액</p>
          <p className="font-black text-amber-800">
            {props.costBasedPrice != null ? won(props.costBasedPrice) : '미산출'}
          </p>
          {props.costBasedAt && (
            <p className="text-[10px] text-gray-400">{new Date(props.costBasedAt).toLocaleDateString('ko-KR')} 저장</p>
          )}
        </div>
      </div>

      {diff !== null && (
        <p className="text-xs">
          {props.finalAmount != null ? '확정 금액' : '자동 산정 중간값'} {won(compareBase)} 기준,{' '}
          <b className={diff >= 0 ? 'text-emerald-700' : 'text-red-600'}>
            원가 기반 산출 금액 대비 {diff >= 0 ? '+' : ''}{won(diff)}
          </b>
          {diff < 0 && ' (원가 기준보다 낮게 책정됨)'}
        </p>
      )}
      <p className="text-[11px] text-gray-500">
        원가기준정보(인건비·유류비·식대·마진율 등)를 반영해 {props.vehicleLabel} · 보조인력 {men}명 · {props.distanceKm}km 조건으로 산출합니다.
        {props.disabled && ' (이사일이 지났거나 정리된 접수는 산출할 수 없습니다.)'}
      </p>

      {open && (
        <CostCalculatorModal
          isOpen={open}
          onClose={() => setOpen(false)}
          onApply={handleApply}
          distanceKm={props.distanceKm}
          tollFare={props.tollFare}
          roundTollFare={props.tollFare * 2}
          tollFareByClass={props.tollFareByClass ?? null}
          movingType="G"
          movingDate={props.movingDateIso ? new Date(props.movingDateIso) : null}
          menCount={men}
          womenCount={0}
          menUnitPrice={props.costStandards.maleLaborCost}
          womenUnitPrice={props.costStandards.femaleLaborCost}
          vehicles={[{ name: props.vehicleLabel, count: 1, tonnage: Number(props.tierKey) }]}
          requiredCbm={props.totalCbm}
          recommendedTierKey={props.tierKey}
          recommendedSummary={`${props.vehicleLabel} 1대 (소형이사 자동 추천)`}
          isFromLadder={props.isFromLadder}
          isToLadder={props.isToLadder}
          ladderTonnage={props.tierKey}
          isLadderTonnageExplicit={false}
          ladderFares={props.ladderFares}
          appliedLadderCost={totalLadderCost}
          ladderTotalCost={totalLadderCost}
          fromFloor={String(props.fromFloor)}
          toFloor={String(props.toFloor)}
          fromLadderCost={fromLadderCost}
          toLadderCost={toLadderCost}
          waypointCount={0}
          costStandards={props.costStandards}
          excludeDriverAllowance
        />
      )}
    </section>
  )
}
