import { MoveRequestEntry } from './MoveRequestEntry'
import { getSyncedSmallItems } from '@/lib/smallMove/syncCatalog'

export const dynamic = 'force-dynamic'

export default async function SmallMoveRequestPage() {
  const syncedItems = await getSyncedSmallItems()
  return <MoveRequestEntry catalogItems={syncedItems} />
}
