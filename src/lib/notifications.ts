import type { Habit, MuseData } from './model'
import { supabase } from './supabase'

type ReminderRow = {
  user_id: string
  source_key: string
  kind: 'habit' | 'routine'
  title: string
  body: string
  local_time: string
  timezone: string
  weekdays: number[]
  enabled: boolean
}
type NotificationSettings = Pick<MuseData, 'habits' | 'preferences'>

function getSupabase() {
  if (!supabase) throw new Error('Add the Supabase URL and anon key before enabling push reminders.')
  return supabase
}

async function getAnonymousUserId(): Promise<string> {
  const client = getSupabase()
  const { data: sessionData, error: sessionError } = await client.auth.getSession()
  if (sessionError) throw new Error(`Could not check the notification session: ${sessionError.message}`)
  if (sessionData.session?.user.id) return sessionData.session.user.id

  const { data, error } = await client.auth.signInAnonymously()
  if (error) {
    throw new Error(`Could not create a private device identity. Enable anonymous sign-ins in Supabase Auth: ${error.message}`)
  }
  if (!data.user) throw new Error('Supabase did not return a device identity.')
  return data.user.id
}

function decodeVapidKey(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes.buffer
}

function normalizeTime(time: string, fallback: string): string {
  const value = /^\d{2}:\d{2}$/.test(time) ? time : fallback
  return `${value}:00`
}

function reminderWeekdays(habit: Habit): number[] {
  if (habit.frequency === 'weekdays') return habit.weekdays
  if (habit.frequency === 'weekly') {
    const target = Math.max(1, Math.min(7, habit.weeklyTarget ?? 3))
    return Array.from({ length: 7 }, (_, day) => day).filter((day) => {
      const mondayOffset = (day + 6) % 7
      return Math.floor((mondayOffset + 1) * target / 7) > Math.floor(mondayOffset * target / 7)
    })
  }
  return [0, 1, 2, 3, 4, 5, 6]
}

function makeReminderRows(data: NotificationSettings, userId: string): ReminderRow[] {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const rows: ReminderRow[] = data.habits.map((habit) => ({
    user_id: userId,
    source_key: `habit:${habit.id}`,
    kind: 'habit',
    title: `MUSE · ${habit.name}`,
    body: habit.reminderMessage?.trim() || `A little moment for ${habit.name.toLowerCase()}.`,
    local_time: normalizeTime(habit.reminder, habit.time === 'Anytime' ? '09:00' : habit.time),
    timezone,
    weekdays: reminderWeekdays(habit),
    enabled: habit.active && habit.reminderEnabled,
  }))

  const routines = [
    { key: 'morning', label: 'Morning routine', section: 'Morning routine', activeKey: 'morningReminders', timeKey: 'morningReminderTime', messageKey: 'morningReminderMessage', fallback: '07:00', days: [0, 1, 2, 3, 4, 5, 6] },
    { key: 'afternoon', label: 'Afternoon pause', section: 'Afternoon reminder', activeKey: 'afternoonReminders', timeKey: 'afternoonReminderTime', messageKey: 'afternoonReminderMessage', fallback: '13:00', days: [0, 1, 2, 3, 4, 5, 6] },
    { key: 'evening', label: 'Evening wind-down', section: 'Evening reminder', activeKey: 'eveningReminders', timeKey: 'eveningReminderTime', messageKey: 'eveningReminderMessage', fallback: '21:00', days: [0, 1, 2, 3, 4, 5, 6] },
  ] as const

  routines.forEach((routine) => {
    rows.push({
      user_id: userId,
      source_key: `routine:${routine.key}`,
      kind: 'routine',
      title: `MUSE · ${routine.label}`,
      body: data.preferences[routine.messageKey].trim() || routine.section,
      local_time: normalizeTime(data.preferences[routine.timeKey], routine.fallback),
      timezone,
      weekdays: [...routine.days],
      enabled: data.preferences[routine.activeKey],
    })
  })
  return rows
}

export async function syncPushReminders(data: NotificationSettings, knownUserId?: string): Promise<void> {
  const client = getSupabase()
  const userId = knownUserId ?? await getAnonymousUserId()
  const rows = makeReminderRows(data, userId)
  const { error: upsertError } = await client
    .from('push_reminders')
    .upsert(rows, { onConflict: 'user_id,source_key' })
  if (upsertError) throw new Error(`Could not sync reminder schedules: ${upsertError.message}`)

  const desiredKeys = rows.map((row) => row.source_key)
  const { data: existing, error: selectError } = await client
    .from('push_reminders')
    .select('id,source_key')
    .eq('user_id', userId)
  if (selectError) throw new Error(`Could not reconcile reminder schedules: ${selectError.message}`)
  const staleIds = (existing ?? [])
    .filter((row) => !desiredKeys.includes(row.source_key))
    .map((row) => row.id)
  if (staleIds.length) {
    const { error: deleteError } = await client
      .from('push_reminders')
      .delete()
      .eq('user_id', userId)
      .in('id', staleIds)
    if (deleteError) throw new Error(`Could not remove deleted reminder schedules: ${deleteError.message}`)
  }
}

export async function enablePushNotifications(data: NotificationSettings): Promise<void> {
  const client = getSupabase()
  const publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim()
  if (!publicKey) throw new Error('Push is not configured yet. Add the VAPID public key to the Vercel environment.')
  if (!window.isSecureContext) throw new Error('Push reminders require the app to be opened over HTTPS.')
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('This browser does not support web push notifications.')
  }

  const userAgent = navigator.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (isIOS && !isStandalone) {
    throw new Error('On iPhone or iPad, add MUSE to your Home Screen and open it there before enabling push.')
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked for MUSE. Allow them in this device’s notification settings, then try again.'
      : 'Notification permission was not granted.')
  }

  const userId = await getAnonymousUserId()
  const existingRegistration = await navigator.serviceWorker.getRegistration()
  if (!existingRegistration) {
    throw new Error('The MUSE service worker is not active yet. Open the deployed app online, wait for it to finish loading, and try again.')
  }
  const registration = await navigator.serviceWorker.ready
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey),
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown browser error'
      throw new Error(`Could not subscribe this device to push: ${reason}`)
    }
  }

  const subscriptionJson = subscription.toJSON()
  const p256dh = subscriptionJson.keys?.p256dh
  const auth = subscriptionJson.keys?.auth
  if (!subscriptionJson.endpoint || !p256dh || !auth) {
    throw new Error('The browser returned an incomplete push subscription.')
  }

  const { error: saveError } = await client
    .from('notification_subscriptions')
    .upsert({
      user_id: userId,
      endpoint: subscriptionJson.endpoint,
      p256dh,
      auth,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      user_agent: userAgent.slice(0, 500),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,endpoint' })
  if (saveError) throw new Error(`Could not save this device’s push subscription: ${saveError.message}`)
  await syncPushReminders(data, userId)
}

export async function disablePushNotifications(): Promise<void> {
  const failures: string[] = []
  if (supabase) {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) failures.push(`Could not check the notification session: ${sessionError.message}`)
    const userId = sessionData.session?.user.id
    if (userId) {
      const { error: remindersError } = await supabase
        .from('push_reminders')
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
      if (remindersError) failures.push(`Could not pause scheduled reminders: ${remindersError.message}`)
      const { error: subscriptionError } = await supabase
        .from('notification_subscriptions')
        .delete()
        .eq('user_id', userId)
      if (subscriptionError) failures.push(`Could not remove the push subscription: ${subscriptionError.message}`)
    }
  }

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) await subscription.unsubscribe()
    }
  } catch (error) {
    failures.push(`Could not unsubscribe this browser: ${error instanceof Error ? error.message : 'Unknown browser error'}`)
  }
  if (failures.length) throw new Error(failures.join(' '))
}
