export type Section = 'Morning' | 'Afternoon' | 'Evening' | 'Anytime'
export type Priority = 'essential' | 'recommended' | 'bonus'
export type RecordStatus = 'complete' | 'skipped' | 'incomplete'
export type HabitFrequency = 'daily' | 'weekdays' | 'weekly'

export interface Habit {
  id: string
  createdAt?: string
  name: string
  description: string
  category: string
  section: Section
  time: string
  duration: number
  priority: Priority
  frequency: HabitFrequency
  weeklyTarget?: number
  weekdays: number[]
  reminder: string
  reminderMessage?: string
  reminderEnabled: boolean
  active: boolean
}

export interface HabitRecord {
  habitId: string
  date: string
  name: string
  description: string
  category: string
  section: Section
  time: string
  duration: number
  priority: Priority
  status: RecordStatus
  updatedAt?: string
}

export interface JournalEntry {
  date: string
  gratitude: string
  reflection: string
  intention: string
  mood: string
}

export interface MuseData {
  habits: Habit[]
  categories: string[]
  profile: {
    name: string
    initials: string
  }
  records: HabitRecord[]
  journal: JournalEntry[]
  preferences: {
    browserNotifications: boolean
    morningReminders: boolean
    afternoonReminders: boolean
    eveningReminders: boolean
    morningReminderTime: string
    afternoonReminderTime: string
    eveningReminderTime: string
    morningReminderMessage: string
    afternoonReminderMessage: string
    eveningReminderMessage: string
  }
  storage: 'local' | 'supabase'
}

const STORAGE_KEY = 'muse-personal-data-v1'

const sampleHabitDefaults: Habit[] = [
  { id: 'water', name: 'A glass of water', description: 'Before the coffee, just for me.', category: 'Nourishment', section: 'Morning', time: '07:15', duration: 2, priority: 'essential', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'stretch', name: 'A little morning stretch', description: 'Let the day find me slowly.', category: 'Movement', section: 'Morning', time: '07:30', duration: 10, priority: 'essential', frequency: 'daily', weekdays: [], reminder: '07:30', reminderEnabled: false, active: true },
  { id: 'pages', name: 'Morning pages', description: 'Three pages, no editing, no rush.', category: 'Mindfulness', section: 'Morning', time: '07:45', duration: 15, priority: 'recommended', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'vitamins', name: 'Take my vitamins', description: '', category: 'Nourishment', section: 'Morning', time: '08:00', duration: 1, priority: 'essential', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'walk', name: 'A walk outside', description: 'A little daylight goes a long way.', category: 'Movement', section: 'Afternoon', time: '13:00', duration: 20, priority: 'recommended', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'lunch', name: 'A proper lunch', description: 'Away from my desk, if I can.', category: 'Nourishment', section: 'Afternoon', time: '13:30', duration: 25, priority: 'essential', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'skincare', name: 'Evening skincare', description: 'A small way to say thank you.', category: 'Self-care', section: 'Evening', time: '21:00', duration: 8, priority: 'recommended', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'read', name: 'Read a few pages', description: 'One chapter is lovely. One page is enough.', category: 'Growth', section: 'Evening', time: '21:15', duration: 15, priority: 'bonus', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
  { id: 'breathe', name: 'Take three deep breaths', description: '', category: 'Mindfulness', section: 'Anytime', time: 'Anytime', duration: 2, priority: 'bonus', frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false, active: true },
]

const sampleHabits: Habit[] = sampleHabitDefaults.map((habit) => ({
  ...habit,
  createdAt: dateKey(addDays(new Date(), -20)),
}))

function isScheduled(habit: Habit, date: Date): boolean {
  if (!habit.active) return false
  if (habit.createdAt && dateKey(date) < habit.createdAt) return false
  if (habit.frequency === 'weekdays') return habit.weekdays.includes(date.getDay())
  if (habit.frequency === 'weekly') {
    const weekday = (date.getDay() + 6) % 7
    const target = habit.weeklyTarget ?? 3
    return Math.floor((weekday + 1) * target / 7) > Math.floor(weekday * target / 7)
  }
  return true
}

function snapshot(habit: Habit, date: string, status: RecordStatus): HabitRecord {
  return {
    habitId: habit.id, date, name: habit.name, description: habit.description,
    category: habit.category, section: habit.section, time: habit.time,
    duration: habit.duration, priority: habit.priority, status,
  }
}

function makeInitialData(): MuseData {
  const records: HabitRecord[] = []
  for (let offset = -20; offset <= 0; offset++) {
    const date = addDays(new Date(), offset)
    const key = dateKey(date)
    sampleHabits.forEach((habit, index) => {
      if (!isScheduled(habit, date)) return
      const score = Math.abs((date.getDate() * 7 + index * 11 + date.getMonth() * 3) % 13)
      const status: RecordStatus = score < 2 ? 'incomplete' : score < 4 ? 'skipped' : 'complete'
      records.push(snapshot(habit, key, status))
    })
  }
  const journal: JournalEntry[] = [
    { date: dateKey(addDays(new Date(), -1)), gratitude: 'The last light of the afternoon, and a voice note from my sister.', reflection: 'I felt more present once I stopped trying to do everything at once.', intention: 'Leave a little white space in the day.', mood: 'Grounded' },
    { date: dateKey(addDays(new Date(), -3)), gratitude: 'Fresh sheets. A very good peach.', reflection: 'A slow morning turned out to be exactly what I needed.', intention: 'Move gently.', mood: 'Hopeful' },
  ]
  return {
    habits: sampleHabits,
    categories: ['Mindfulness', 'Movement', 'Nourishment', 'Rest', 'Self-care', 'Growth', 'Connection'],
    profile: { name: 'My little corner', initials: 'M' },
    records,
    journal,
    preferences: {
      browserNotifications: false,
      morningReminders: false,
      afternoonReminders: false,
      eveningReminders: false,
      morningReminderTime: '07:00',
      afternoonReminderTime: '13:00',
      eveningReminderTime: '21:00',
      morningReminderMessage: 'A gentle nudge to begin your morning routine.',
      afternoonReminderMessage: 'A small pause for yourself.',
      eveningReminderMessage: 'Time to soften into your evening.',
    },
    storage: 'local',
  }
}

export function loadMuseData(): MuseData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) {
      const initial = makeInitialData()
      saveMuseData(initial)
      return initial
    }
    const parsed = JSON.parse(saved) as Partial<MuseData>
    return {
      ...makeInitialData(),
      ...parsed,
      habits: (parsed.habits ?? sampleHabits).map((habit) => ({
        ...habit,
        createdAt: habit.createdAt ?? parsed.records?.find((record) => record.habitId === habit.id)?.date ?? dateKey(new Date()),
      })),
      categories: parsed.categories ?? ['Mindfulness', 'Movement', 'Nourishment', 'Rest', 'Self-care', 'Growth', 'Connection'],
      profile: { ...makeInitialData().profile, ...parsed.profile },
      records: parsed.records ?? [],
      journal: parsed.journal ?? [],
      preferences: { ...makeInitialData().preferences, ...parsed.preferences },
      storage: 'local',
    }
  } catch (error) {
    console.error('Unable to load MUSE data from local storage.', error)
    return makeInitialData()
  }
}

export function saveMuseData(data: MuseData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch (error) {
    console.error('Unable to save MUSE data to local storage.', error)
  }
}

export function getDayRecords(data: MuseData, key: string): HabitRecord[] {
  const recorded = data.records.filter((record) => record.date === key)
  if (key > dateKey(new Date())) return recorded
  const ids = new Set(recorded.map((record) => record.habitId))
  const date = new Date(`${key}T12:00:00`)
  const scheduled = data.habits
    .filter((habit) => !ids.has(habit.id) && isScheduled(habit, date))
    .map((habit) => snapshot(habit, key, 'incomplete'))
  return [...recorded, ...scheduled].sort((a, b) => {
    const sectionOrder: Section[] = ['Morning', 'Afternoon', 'Evening', 'Anytime']
    return sectionOrder.indexOf(a.section) - sectionOrder.indexOf(b.section) || a.time.localeCompare(b.time)
  })
}

export function getStatus(records: HabitRecord[]): 'green' | 'yellow' | 'red' | 'gray' {
  if (!records.length) return 'gray'
  const rate = records.filter((record) => record.status === 'complete').length / records.length
  if (rate >= 0.8) return 'green'
  if (rate >= 0.5) return 'yellow'
  return 'red'
}

export function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(date: Date, amount: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + amount)
  return result
}

export function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', options).format(date)
}

export function getMonthLabel(date: Date): string {
  return formatDate(date, { month: 'long', year: 'numeric' })
}

export function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export function getWeekdayLabel(date: Date): string {
  return formatDate(date, { weekday: 'long' })
}
