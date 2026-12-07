'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bell, BellRing, CheckCheck, ExternalLink, Volume2, VolumeX, X } from 'lucide-react'

interface NotifItem {
  id: string
  title: string
  body: string
  url: string
  category: string
  requestId: string
  createdAt: string
  read: boolean
}

const SOUND_PREF_KEY = 'meman_notify_sound_enabled'
const VOICE_PREF_KEY = 'meman_notify_voice_enabled'
const REMIND_PREF_KEY = 'meman_notify_remind_minutes'
const REMIND_OPTIONS = [
  { value: 0, label: '재알림 끄기' },
  { value: 1, label: '1분마다' },
  { value: 3, label: '3분마다' },
  { value: 5, label: '5분마다' },
  { value: 10, label: '10분마다' },
]

let sharedAudioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx()
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

function playNotificationChime() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const now = ctx.currentTime
    // 경쾌한 3음 차임벨 (도-미-솔)
    const notes = [
      { freq: 1046.5, start: 0, dur: 0.16 },
      { freq: 1318.5, start: 0.12, dur: 0.18 },
      { freq: 1568.0, start: 0.24, dur: 0.35 },
    ]
    for (const n of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(n.freq, now + n.start)

      gain.gain.setValueAtTime(0.001, now + n.start)
      gain.gain.exponentialRampToValueAtTime(0.22, now + n.start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + n.start)
      osc.stop(now + n.start + n.dur + 0.02)
    }
  } catch {
    // 오디오 컨텍스트 제한 환경에서는 조용히 무시
  }
}

function buildVoiceText(item: Pick<NotifItem, 'category' | 'title'>): string {
  const nameMatch = item.title.match(/\]\s*(.+)$/)
  const customer = nameMatch?.[1]?.trim() || ''
  const who = customer ? ` ${customer}.` : ''
  if (item.category === 'VISIT_HOME') {
    return `가정이사 방문견적 요청이 들어왔습니다.${who}`
  }
  if (item.category === 'VISIT_OFFICE') {
    return `사무실이사 방문견적 요청이 들어왔습니다.${who}`
  }
  return `소형이사 견적 요청이 들어왔습니다.${who}`
}

function speakNotificationVoice(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    const doSpeak = () => {
      const utter = new SpeechSynthesisUtterance(text)
      utter.lang = 'ko-KR'
      utter.rate = 1.0
      utter.pitch = 1.0
      utter.volume = 1.0
      const voices = synth.getVoices()
      const koVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ko'))
      if (koVoice) utter.voice = koVoice
      synth.speak(utter)
    }
    if (synth.speaking || synth.pending) {
      synth.cancel()
      setTimeout(doSpeak, 60)
    } else {
      doSpeak()
    }
  } catch {
    // TTS 미지원 환경에서는 조용히 무시
  }
}

interface AndroidNotifyBridge {
  notify?: (playChime: boolean, voiceText: string) => void
  showNotification?: (
    title: string,
    body: string,
    targetUrl: string,
    playChime: boolean,
    voiceText: string,
    itemId: string,
  ) => void
  setBackgroundMonitor?: (enabled: boolean, remindMinutes: number) => boolean
  isBackgroundMonitorEnabled?: () => boolean
  syncNotificationState?: (latestId: string, remindMinutes: number) => void
}

function getAndroidNotify(): AndroidNotifyBridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { AndroidNotify?: AndroidNotifyBridge }).AndroidNotify || null
}

function triggerAlertOrNotification(params: {
  title: string
  body: string
  url: string
  itemId: string
  voiceText?: string
  withSound?: boolean
  withVoice?: boolean
  fromUserGesture?: boolean
}) {
  const {
    title,
    body,
    url,
    itemId,
    voiceText,
    withSound = true,
    withVoice = true,
    fromUserGesture = false,
  } = params
  const androidNotify = getAndroidNotify()
  const finalVoice = withVoice && voiceText ? voiceText : ''

  if (androidNotify && typeof androidNotify.showNotification === 'function') {
    try {
      androidNotify.showNotification(title, body, url, withSound, finalVoice, itemId)
      return
    } catch {
      // fallback
    }
  }
  playAlertWithVoice(voiceText, withSound, withVoice, fromUserGesture)
}

function playAlertWithVoice(voiceText?: string, withSound = true, withVoice = true, fromUserGesture = false) {
  const androidNotify = getAndroidNotify()
  if (androidNotify && typeof androidNotify.notify === 'function') {
    try {
      androidNotify.notify(withSound, withVoice && voiceText ? voiceText : '')
      return
    } catch {
      // 브릿지 호출 실패 시 웹 오디오 fallback
    }
  }

  if (withSound) {
    playNotificationChime()
  }
  if (withVoice && voiceText) {
    if (fromUserGesture) {
      speakNotificationVoice(voiceText)
    } else {
      setTimeout(() => {
        speakNotificationVoice(voiceText)
      }, withSound ? 450 : 0)
    }
  }
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const sec = Math.max(0, Math.floor(diff / 1000))
  if (sec < 60) return '방금 전'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}분 전`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}시간 전`
  return `${Math.floor(hr / 24)}일 전`
}

const CATEGORY_BADGE: Record<string, { label: string; cls: string }> = {
  SMALL_MOVE: { label: '소형이사', cls: 'bg-blue-100 text-blue-700' },
  VISIT_HOME: { label: '가정방문', cls: 'bg-emerald-100 text-emerald-700' },
  VISIT_OFFICE: { label: '사무실방문', cls: 'bg-amber-100 text-amber-800' },
}

export function AdminNotificationBell({
  align = 'right',
  enableToast = false,
}: {
  align?: 'left' | 'right'
  enableToast?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<NotifItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [pushSupported, setPushSupported] = useState(false)
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushMsg, setPushMsg] = useState('')
  const [isAndroidNative, setIsAndroidNative] = useState(false)
  const [bgMonitorEnabled, setBgMonitorEnabled] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [remindMinutes, setRemindMinutes] = useState(3)
  const [toast, setToast] = useState<NotifItem | null>(null)
  const lastSeenIdRef = useRef<string | null>(null)
  const initializedRef = useRef(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const soundEnabledRef = useRef(true)
  const voiceEnabledRef = useRef(true)
  const remindMinutesRef = useRef(3)
  const lastAlertAtRef = useRef<number>(Date.now())
  const itemsRef = useRef<NotifItem[]>([])

  useEffect(() => {
    try {
      const savedSound = localStorage.getItem(SOUND_PREF_KEY)
      const sEnabled = savedSound === null ? true : savedSound === '1'
      setSoundEnabled(sEnabled)
      soundEnabledRef.current = sEnabled

      const savedVoice = localStorage.getItem(VOICE_PREF_KEY)
      const vEnabled = savedVoice === null ? true : savedVoice === '1'
      setVoiceEnabled(vEnabled)
      voiceEnabledRef.current = vEnabled

      const savedRemind = localStorage.getItem(REMIND_PREF_KEY)
      const parsedRemind = savedRemind === null ? 3 : Number(savedRemind)
      const rMins = Number.isFinite(parsedRemind) && parsedRemind >= 0 ? parsedRemind : 3
      setRemindMinutes(rMins)
      remindMinutesRef.current = rMins
    } catch {}
  }, [])

  // 브라우저 자동재생 정책 해제: 첫 사용자 제스처 시 AudioContext 미리 활성화
  useEffect(() => {
    if (!enableToast || typeof window === 'undefined') return
    const unlock = () => {
      getAudioContext()
    }
    window.addEventListener('pointerdown', unlock, { once: true, passive: true })
    window.addEventListener('keydown', unlock, { once: true, passive: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [enableToast])

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/notifications', { cache: 'no-store' })
      if (!res.ok) return
      const json = await res.json()
      if (!json?.ok || !Array.isArray(json.items)) return

      const fetched: NotifItem[] = json.items
      itemsRef.current = fetched
      setItems(fetched)
      setUnreadCount(Number(json.unreadCount) || 0)

      const latest = fetched[0]
      if (!initializedRef.current) {
        initializedRef.current = true
        lastSeenIdRef.current = latest?.id || null
        lastAlertAtRef.current = Date.now()
        getAndroidNotify()?.syncNotificationState?.(latest?.id || '', remindMinutesRef.current)
        return
      }

      if (latest && latest.id !== lastSeenIdRef.current) {
        lastSeenIdRef.current = latest.id
        if (enableToast && !latest.read) {
          lastAlertAtRef.current = Date.now()
          setToast(latest)
          triggerAlertOrNotification({
            title: latest.title,
            body: latest.body,
            url: latest.url,
            itemId: latest.id,
            voiceText: buildVoiceText(latest),
            withSound: soundEnabledRef.current,
            withVoice: voiceEnabledRef.current,
          })
          setTimeout(() => {
            setToast((cur) => (cur?.id === latest.id ? null : cur))
          }, 12000)
        }
      }
    } catch {
      // 폴링 네트워크 오류는 조용히 무시
    }
  }, [enableToast])

  // Web Push 지원 및 안드로이드 네이티브 백그라운드 상태 확인
  useEffect(() => {
    if (typeof window === 'undefined') return
    const androidNotify = getAndroidNotify()
    if (androidNotify && typeof androidNotify.setBackgroundMonitor === 'function') {
      setIsAndroidNative(true)
      try {
        setBgMonitorEnabled(Boolean(androidNotify.isBackgroundMonitorEnabled?.()))
      } catch {}
    }

    const supported =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    setPushSupported(supported)
    if (!supported) return

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setPushSubscribed(Boolean(sub))
      })
      .catch(() => {})
  }, [])

  // 주기적 폴링 (20초) + 포커스 시 즉시 조회
  useEffect(() => {
    fetchNotifications()
    const timer = setInterval(fetchNotifications, 20000)
    const onFocus = () => fetchNotifications()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [fetchNotifications])

  // 미확인 견적 자동 재알림 (리마인드) 타이머
  useEffect(() => {
    if (!enableToast) return
    const remindTimer = setInterval(() => {
      const mins = remindMinutesRef.current
      if (!mins || mins <= 0) return

      const nowMs = Date.now()
      const recentCutoff = nowMs - 24 * 60 * 60 * 1000
      const recentUnread = itemsRef.current.filter(
        (it) => !it.read && new Date(it.createdAt).getTime() >= recentCutoff,
      )
      if (recentUnread.length === 0) return
      if (nowMs - lastAlertAtRef.current < mins * 60 * 1000) return

      lastAlertAtRef.current = nowMs
      const target = recentUnread[0]
      const nameMatch = target.title.match(/\]\s*(.+)$/)
      const customer = nameMatch?.[1]?.trim() || ''
      const voiceMsg =
        recentUnread.length === 1
          ? `확인하지 않은 견적 요청이 1건 있습니다.${customer ? ` ${customer}.` : ''}`
          : `확인하지 않은 견적 요청이 ${recentUnread.length}건 있습니다. 확인해 주세요.`

      setToast(target)
      triggerAlertOrNotification({
        title: `[미확인 알림] ${target.title}`,
        body: target.body,
        url: target.url,
        itemId: target.id,
        voiceText: voiceMsg,
        withSound: soundEnabledRef.current,
        withVoice: voiceEnabledRef.current,
      })
      setTimeout(() => {
        setToast((cur) => (cur?.id === target.id ? null : cur))
      }, 12000)
    }, 15000)

    return () => clearInterval(remindTimer)
  }, [enableToast])

  // 바깥 클릭 시 드롭다운 닫기
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  const togglePushSubscription = async () => {
    if (!pushSupported || pushBusy) return
    setPushBusy(true)
    setPushMsg('')
    try {
      const reg = await navigator.serviceWorker.register('/sw.js')
      const existing = await reg.pushManager.getSubscription()

      if (existing) {
        await fetch('/api/admin/push', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        })
        await existing.unsubscribe()
        setPushSubscribed(false)
        setPushMsg('브라우저 푸쉬 알림이 해제되었습니다.')
        return
      }

      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setPushMsg('브라우저 알림 권한이 차단되어 있습니다. 사이트 설정에서 허용해 주세요.')
        return
      }

      const keyRes = await fetch('/api/admin/push', { cache: 'no-store' })
      const keyJson = await keyRes.json().catch(() => ({}))
      if (!keyRes.ok || !keyJson.publicKey) {
        setPushMsg('푸쉬 키를 불러오지 못했습니다.')
        return
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey),
      })

      const saveRes = await fetch('/api/admin/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      })

      if (!saveRes.ok) {
        setPushMsg('푸쉬 구독 저장에 실패했습니다.')
        return
      }

      setPushSubscribed(true)
      setPushMsg('푸쉬 알림이 활성화되었습니다!')
    } catch (err) {
      console.error(err)
      setPushMsg('푸쉬 설정 중 오류가 발생했습니다.')
    } finally {
      setPushBusy(false)
    }
  }

  const markAsReadAndGo = async (item: NotifItem) => {
    setOpen(false)
    setToast(null)
    if (!item.read) {
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, read: true } : it)))
      setUnreadCount((c) => Math.max(0, c - 1))
      await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      }).catch(() => {})
    }
    router.push(item.url)
  }

  const markAllRead = async () => {
    setItems((prev) => prev.map((it) => ({ ...it, read: true })))
    setUnreadCount(0)
    await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => {})
  }

  return (
    <>
      <div className="relative" ref={panelRef}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="relative p-2 rounded-lg text-gray-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
          title="신규 견적 접수 알림"
          aria-label="신규 견적 접수 알림"
        >
          {pushSubscribed ? <BellRing size={19} className="text-blue-600" /> : <Bell size={19} />}
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center leading-none shadow-xs">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div
            className={`fixed left-3 right-3 top-14 w-auto sm:absolute sm:top-full sm:mt-2 sm:w-96 bg-white rounded-2xl border border-gray-200 shadow-xl z-50 overflow-hidden ${
              align === 'left' ? 'sm:left-0 sm:right-auto' : 'sm:right-0 sm:left-auto'
            }`}
          >
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-sm text-gray-900">견적 접수 알림</span>
                {unreadCount > 0 && (
                  <span className="text-[11px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full">
                    미확인 {unreadCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-[11px] font-bold text-gray-500 hover:text-blue-600 flex items-center gap-0.5"
                  >
                    <CheckCheck size={13} />
                    모두 읽음
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-gray-400 hover:text-gray-600 p-0.5"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* 알림음 · 음성 안내 설정 바 */}
            <div className="px-4 py-2 bg-slate-50 border-b border-gray-100 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled
                    setSoundEnabled(next)
                    soundEnabledRef.current = next
                    try {
                      localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0')
                    } catch {}
                    if (next) playNotificationChime()
                  }}
                  className="flex items-center gap-1 text-[11px] font-bold text-gray-700 hover:text-blue-700"
                >
                  {soundEnabled ? (
                    <>
                      <Volume2 size={14} className="text-blue-600" />
                      <span>알림음</span>
                    </>
                  ) : (
                    <>
                      <VolumeX size={14} className="text-gray-400" />
                      <span className="text-gray-400">알림음 끔</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceEnabled
                    setVoiceEnabled(next)
                    voiceEnabledRef.current = next
                    try {
                      localStorage.setItem(VOICE_PREF_KEY, next ? '1' : '0')
                    } catch {}
                    if (next) speakNotificationVoice('음성 안내가 켜졌습니다.')
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                    voiceEnabled
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-gray-100 text-gray-400 border-gray-200'
                  }`}
                >
                  {voiceEnabled ? '음성안내 ON' : '음성안내 OFF'}
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  triggerAlertOrNotification({
                    title: '테스트 견적 알림',
                    body: '휴대폰 상단 알림과 음성 안내가 정상 동작합니다.',
                    url: '/',
                    itemId: '',
                    voiceText: '견적 요청이 들어왔습니다.',
                    withSound: true,
                    withVoice: true,
                    fromUserGesture: true,
                  })
                }
                className="px-2 py-0.5 rounded border border-gray-300 bg-white hover:bg-gray-50 text-[10px] font-bold text-gray-700"
              >
                음성 테스트
              </button>
            </div>

            {/* 미확인 재알림 주기 설정 바 */}
            <div className="px-4 py-1.5 bg-slate-50/70 border-b border-gray-100 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-gray-600">미확인 시 다시 알림</span>
              <select
                value={remindMinutes}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  setRemindMinutes(val)
                  remindMinutesRef.current = val
                  lastAlertAtRef.current = Date.now()
                  getAndroidNotify()?.syncNotificationState?.('', val)
                  try {
                    localStorage.setItem(REMIND_PREF_KEY, String(val))
                  } catch {}
                }}
                className="border border-gray-300 rounded-md px-2 py-0.5 text-[11px] font-bold text-gray-800 bg-white"
              >
                {REMIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 백그라운드 / Web Push 구독 토글 바 */}
            <div className="px-4 py-2.5 bg-blue-50/70 border-b border-blue-100 flex items-center justify-between gap-2">
              {isAndroidNative ? (
                <>
                  <div className="text-[11px] text-blue-900 leading-snug">
                    {bgMonitorEnabled ? (
                      <span className="font-bold text-emerald-700">화면 꺼져도 상단 알림·음성 대기 중</span>
                    ) : (
                      <span>앱을 닫아도 휴대폰 상단 알림+음성으로 받기</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !bgMonitorEnabled
                      try {
                        getAndroidNotify()?.setBackgroundMonitor?.(next, remindMinutesRef.current)
                        setBgMonitorEnabled(next)
                        setPushMsg(
                          next
                            ? '백그라운드 상단 알림·음성 대기가 켜졌습니다.'
                            : '백그라운드 알림 대기가 꺼졌습니다.',
                        )
                      } catch {
                        setPushMsg('백그라운드 설정 변경 중 오류가 발생했습니다.')
                      }
                    }}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      bgMonitorEnabled
                        ? 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {bgMonitorEnabled ? '대기 끄기' : '대기 켜기'}
                  </button>
                </>
              ) : (
                <>
                  <div className="text-[11px] text-blue-900 leading-snug">
                    {pushSupported ? (
                      pushSubscribed ? (
                        <span className="font-bold text-emerald-700">백그라운드 푸쉬 알림 켜짐</span>
                      ) : (
                        <span>창이 닫혀 있어도 새 견적을 푸쉬로 받으세요</span>
                      )
                    ) : (
                      <span className="text-gray-600">앱 내 실시간 알림이 활성화되어 있습니다</span>
                    )}
                  </div>
                  {pushSupported && (
                    <button
                      type="button"
                      onClick={togglePushSubscription}
                      disabled={pushBusy}
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                        pushSubscribed
                          ? 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      {pushBusy ? '처리중...' : pushSubscribed ? '푸쉬 끄기' : '푸쉬 켜기'}
                    </button>
                  )}
                </>
              )}
            </div>
            {pushMsg && (
              <div className="px-4 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 border-b border-blue-100">
                {pushMsg}
              </div>
            )}

            <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
              {items.length === 0 ? (
                <div className="py-10 text-center text-xs text-gray-400">
                  최근 접수된 알림이 없습니다.
                </div>
              ) : (
                items.map((item) => {
                  const badge = CATEGORY_BADGE[item.category] || {
                    label: '접수',
                    cls: 'bg-gray-100 text-gray-700',
                  }
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => markAsReadAndGo(item)}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-2.5 ${
                        item.read ? 'opacity-70' : 'bg-blue-50/30'
                      }`}
                    >
                      <span
                        className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                          item.read ? 'bg-transparent' : 'bg-blue-600'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[10px] text-gray-400">{timeAgo(item.createdAt)}</span>
                        </div>
                        <p className="text-xs font-bold text-gray-900 mt-1 truncate">{item.title}</p>
                        <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-2 leading-snug">
                          {item.body}
                        </p>
                      </div>
                      <ExternalLink size={13} className="text-gray-400 shrink-0 mt-1" />
                    </button>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* 실시간 인앱 토스트 (새 견적 도착 시) */}
      {enableToast && toast && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 p-4 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
            <BellRing size={18} />
          </div>
          <button
            type="button"
            onClick={() => markAsReadAndGo(toast)}
            className="flex-1 text-left min-w-0"
          >
            <p className="text-xs font-black text-blue-300">새 견적 접수 알림</p>
            <p className="text-sm font-bold mt-0.5 truncate">{toast.title}</p>
            <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{toast.body}</p>
          </button>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white p-1 shrink-0"
            aria-label="닫기"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </>
  )
}
