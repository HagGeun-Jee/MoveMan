'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Building2, ChevronRight, Home, Package } from 'lucide-react'
import type { SmallItem } from '@/lib/smallMove/catalog'
import { SmallMoveForm } from './SmallMoveForm'
import { VisitEstimateForm } from './VisitEstimateForm'

type MoveCategory = 'SMALL' | 'HOME' | 'OFFICE' | null

const CATEGORY_CARDS = [
  {
    id: 'SMALL' as const,
    title: '소형이사',
    sub: '원룸, 1.5룸, 오피스텔 15평형 미만',
    badge: '비대면 견적',
    badgeClass: 'bg-blue-600 text-white',
    borderActive: 'hover:border-blue-500 hover:bg-blue-50/40',
    iconBg: 'bg-blue-100 text-blue-700',
    desc: '물품 체크와 사진 업로드만으로 예상 견적을 바로 확인하고 비대면으로 간편 접수하세요.',
    Icon: Package,
  },
  {
    id: 'HOME' as const,
    title: '가정이사',
    sub: '투룸, 쓰리룸 이상 15평형 이상',
    badge: '방문견적',
    badgeClass: 'bg-emerald-600 text-white',
    borderActive: 'hover:border-emerald-500 hover:bg-emerald-50/40',
    iconBg: 'bg-emerald-100 text-emerald-700',
    desc: '전문 견적 담당자가 직접 방문하여 짐 양과 작업환경을 확인 후 정확한 견적을 산출합니다.',
    Icon: Home,
  },
  {
    id: 'OFFICE' as const,
    title: '사무실이사',
    sub: '사무실 평수 무관',
    badge: '방문견적',
    badgeClass: 'bg-amber-600 text-white',
    borderActive: 'hover:border-amber-500 hover:bg-amber-50/40',
    iconBg: 'bg-amber-100 text-amber-700',
    desc: '사무실 규모와 무관하게 집기·동선 확인을 위한 방문견적 일정으로 바로 접수됩니다.',
    Icon: Building2,
  },
]

export function MoveRequestEntry({ catalogItems }: { catalogItems: SmallItem[] }) {
  const [selected, setSelected] = useState<MoveCategory>(null)

  if (selected === 'SMALL') {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="text-sm text-slate-500 hover:text-slate-800 font-medium"
        >
          ← 이사 구분 다시 선택
        </button>
        <SmallMoveForm catalogItems={catalogItems} />
      </div>
    )
  }

  if (selected === 'HOME' || selected === 'OFFICE') {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="text-sm text-slate-500 hover:text-slate-800 font-medium"
        >
          ← 이사 구분 다시 선택
        </button>
        <VisitEstimateForm visitCategory={selected} onResetAll={() => setSelected(null)} />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Link href="/s" className="inline-block text-sm text-slate-500 hover:text-slate-800">
        ← 처음으로
      </Link>

      <div className="space-y-1">
        <h1 className="text-xl font-black text-slate-900">어떤 이사를 준비하고 계신가요?</h1>
        <p className="text-xs text-slate-500">
          이사 형태에 따라 비대면 간편 견적 또는 방문견적 일정 접수로 연결됩니다.
        </p>
      </div>

      <div className="space-y-3">
        {CATEGORY_CARDS.map((card) => {
          const Icon = card.Icon
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setSelected(card.id)
                window.scrollTo({ top: 0 })
              }}
              className={`w-full text-left bg-white rounded-2xl border-2 border-slate-200 p-4 transition-all shadow-xs ${card.borderActive}`}
            >
              <div className="flex items-start gap-3.5">
                <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-black text-slate-900">{card.title}</span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${card.badgeClass}`}>
                        {card.badge}
                      </span>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                  </div>
                  <p className="text-xs font-bold text-slate-700 mt-1">{card.sub}</p>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{card.desc}</p>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
