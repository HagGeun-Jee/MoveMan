import 'server-only'
import prisma from '@/lib/prisma'
import { extractBaseTruckSpecs } from '@/lib/distanceFare'

// 차량 마스터(VehicleMaster.maxCbm) 기준 1/2.5/5톤 최대 적재 CBM (방문견적 차량 추천과 동일 기준)
export async function getSmallMoveTierMaxCbm(): Promise<{ '1': number; '2.5': number; '5': number }> {
  try {
    const vehicles = await prisma.vehicleMaster.findMany({
      select: { id: true, name: true, tonnage: true, maxCbm: true, status: true, ownership: true, defaultCost: true },
    })
    const { bounds } = extractBaseTruckSpecs(vehicles as any[])
    return { '1': bounds.c1, '2.5': bounds.c25, '5': bounds.c5 }
  } catch {
    return { '1': 7, '2.5': 15, '5': 31 }
  }
}
