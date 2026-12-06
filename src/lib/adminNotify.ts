import 'server-only'
import * as webpush from 'web-push'
import prisma from '@/lib/prisma'

const VAPID_KEY_STORAGE = 'push:vapid_keys'
const SUBS_STORAGE = 'push:subscriptions'
const NOTIFS_STORAGE = 'admin:notifications'

export interface StoredPushSub {
  adminId: string
  endpoint: string
  keys: {
    p256dh: string
    auth: string
  }
  userAgent?: string
  updatedAt: string
}

export interface AdminNotificationItem {
  id: string
  title: string
  body: string
  url: string
  category: 'SMALL_MOVE' | 'VISIT_HOME' | 'VISIT_OFFICE' | string
  requestId: string
  createdAt: string
  readBy: string[]
}

async function readKvJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await prisma.systemKeyValue.findUnique({ where: { key } })
    if (!row?.value) return fallback
    return JSON.parse(row.value) as T
  } catch {
    return fallback
  }
}

async function writeKvJson(key: string, value: unknown): Promise<void> {
  const str = JSON.stringify(value)
  await prisma.systemKeyValue.upsert({
    where: { key },
    update: { value: str },
    create: { key, value: str },
  })
}

export async function getOrCreateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const envPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim()
  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv }
  }

  const stored = await readKvJson<{ publicKey?: string; privateKey?: string }>(VAPID_KEY_STORAGE, {})
  if (stored.publicKey && stored.privateKey) {
    return { publicKey: stored.publicKey, privateKey: stored.privateKey }
  }

  const generated = webpush.generateVAPIDKeys()
  await writeKvJson(VAPID_KEY_STORAGE, generated)
  return generated
}

export async function savePushSubscription(sub: StoredPushSub): Promise<void> {
  const list = await readKvJson<StoredPushSub[]>(SUBS_STORAGE, [])
  const filtered = list.filter((s) => s.endpoint !== sub.endpoint)
  filtered.unshift(sub)
  await writeKvJson(SUBS_STORAGE, filtered.slice(0, 50))
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  const list = await readKvJson<StoredPushSub[]>(SUBS_STORAGE, [])
  const filtered = list.filter((s) => s.endpoint !== endpoint)
  if (filtered.length !== list.length) {
    await writeKvJson(SUBS_STORAGE, filtered)
  }
}

export async function getAdminNotifications(limit = 30): Promise<AdminNotificationItem[]> {
  const list = await readKvJson<AdminNotificationItem[]>(NOTIFS_STORAGE, [])
  return Array.isArray(list) ? list.slice(0, limit) : []
}

export async function markNotificationsRead(adminId: string, notificationId?: string): Promise<void> {
  const list = await readKvJson<AdminNotificationItem[]>(NOTIFS_STORAGE, [])
  if (!Array.isArray(list) || list.length === 0) return
  let changed = false
  const next = list.map((item) => {
    if (notificationId && item.id !== notificationId) return item
    const readBy = Array.isArray(item.readBy) ? item.readBy : []
    if (readBy.includes(adminId)) return item
    changed = true
    return { ...item, readBy: [...readBy, adminId] }
  })
  if (changed) {
    await writeKvJson(NOTIFS_STORAGE, next)
  }
}

export async function notifyAdminsNewRequest(params: {
  title: string
  body: string
  url: string
  category: 'SMALL_MOVE' | 'VISIT_HOME' | 'VISIT_OFFICE' | string
  requestId: string
}): Promise<void> {
  const item: AdminNotificationItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: params.title,
    body: params.body,
    url: params.url,
    category: params.category,
    requestId: params.requestId,
    createdAt: new Date().toISOString(),
    readBy: [],
  }

  // 1. 인앱 알림 목록에 저장
  try {
    const existing = await readKvJson<AdminNotificationItem[]>(NOTIFS_STORAGE, [])
    const next = [item, ...(Array.isArray(existing) ? existing : [])].slice(0, 50)
    await writeKvJson(NOTIFS_STORAGE, next)
  } catch (e) {
    console.error('[Notify] 인앱 알림 저장 오류:', e)
  }

  // 2. Web Push 발송
  try {
    const subs = await readKvJson<StoredPushSub[]>(SUBS_STORAGE, [])
    if (!Array.isArray(subs) || subs.length === 0) return

    const { publicKey, privateKey } = await getOrCreateVapidKeys()
    const contactEmail = process.env.VAPID_SUBJECT || 'mailto:admin@isabros.local'
    webpush.setVapidDetails(contactEmail, publicKey, privateKey)

    const payload = JSON.stringify({
      title: params.title,
      body: params.body,
      url: params.url,
      tag: `meman-${params.requestId}`,
    })

    const expiredEndpoints: string[] = []
    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            payload,
            { TTL: 60 * 60 },
          )
        } catch (err: any) {
          const status = err?.statusCode
          if (status === 404 || status === 410) {
            expiredEndpoints.push(sub.endpoint)
          } else {
            console.error('[WebPush] 발송 실패:', status || err?.message)
          }
        }
      }),
    )

    if (expiredEndpoints.length > 0) {
      const alive = subs.filter((s) => !expiredEndpoints.includes(s.endpoint))
      await writeKvJson(SUBS_STORAGE, alive)
    }
  } catch (e) {
    console.error('[WebPush] 전체 발송 오류:', e)
  }
}
