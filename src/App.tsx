import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight, ArrowRight, Bell, BookOpen, CalendarDays, Check,
  CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock3, Coffee,
  Flower2, Heart, MoreHorizontal, Plus, Search, Settings2, Sparkles,
  Sun, Sunset, X,
} from 'lucide-react'
import {
  addDays, addMonths, dateKey, daysInMonth, formatDate, getDayRecords,
  getGreeting, getMonthLabel, getStatus, loadMuseData,
  saveMuseData, type Habit, type HabitRecord, type JournalEntry, type MuseData,
  type HabitFrequency, type Priority, type RecordStatus, type Section,
} from './lib/model'
import { disablePushNotifications, enablePushNotifications, syncPushReminders } from './lib/notifications'
import { isSupabaseConfigured } from './lib/supabase'

type Page = 'Today' | 'Calendar' | 'Journal' | 'Insights' | 'Settings'
type RoutineToggleKey = 'morningReminders' | 'afternoonReminders' | 'eveningReminders'
type ReminderConfigKey = 'morningReminderTime' | 'afternoonReminderTime' | 'eveningReminderTime' | 'morningReminderMessage' | 'afternoonReminderMessage' | 'eveningReminderMessage'
const navItems: { name: Page; icon: typeof Sun }[] = [
  { name: 'Today', icon: Sun }, { name: 'Calendar', icon: CalendarDays },
  { name: 'Journal', icon: BookOpen }, { name: 'Insights', icon: Flower2 },
]
const sections: Section[] = ['Morning', 'Afternoon', 'Evening', 'Anytime']
const sectionIcons = { Morning: Sun, Afternoon: Coffee, Evening: Sunset, Anytime: Sparkles }
const routineReminderSettings = [
  { key: 'morningReminders', label: 'Morning routine', description: 'A little nudge to start your day.', timeKey: 'morningReminderTime', messageKey: 'morningReminderMessage' },
  { key: 'afternoonReminders', label: 'Afternoon pause', description: 'Remember to check in with yourself.', timeKey: 'afternoonReminderTime', messageKey: 'afternoonReminderMessage' },
  { key: 'eveningReminders', label: 'Evening wind-down', description: 'A softer landing at the end of the day.', timeKey: 'eveningReminderTime', messageKey: 'eveningReminderMessage' },
] as const

function App() {
  const [data, setData] = useState<MuseData>(() => loadMuseData())
  const [now] = useState(() => new Date())
  const [page, setPage] = useState<Page>('Today')
  const [notificationNavigation, setNotificationNavigation] = useState(0)
  const [pushStatus, setPushStatus] = useState<'idle' | 'connecting' | 'disconnecting'>('idle')
  const [pushError, setPushError] = useState('')
  const [pushMessage, setPushMessage] = useState('')
  const [month, setMonth] = useState(() => new Date())
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()))
  const [journalDate, setJournalDate] = useState(() => dateKey(new Date()))
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null)
  const [showHabitForm, setShowHabitForm] = useState(false)
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState('')
  const notificationData = useMemo(() => ({ habits: data.habits, preferences: data.preferences }), [data.habits, data.preferences])
  const todayKey = dateKey(now)
  const todayRecords = useMemo(() => getDayRecords(data, todayKey), [data, todayKey])
  const completed = todayRecords.filter((record) => record.status === 'complete').length
  const progress = todayRecords.length ? Math.round((completed / todayRecords.length) * 100) : 0

  useEffect(() => {
    if (page !== 'Settings' || !notificationNavigation) return
    document.getElementById('notification-settings')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [page, notificationNavigation])

  useEffect(() => {
    if (!notificationData.preferences.browserNotifications || !isSupabaseConfigured) return
    let active = true
    const timer = window.setTimeout(() => {
      syncPushReminders(notificationData).then(() => {
        if (active) setPushError('')
      }).catch((error: unknown) => {
        console.error('Unable to sync MUSE push reminder schedules.', error)
        if (active) setPushError(`Your changes are saved locally, but reminders could not sync: ${error instanceof Error ? error.message : 'Unknown error'}`)
      })
    }, 500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [notificationData])

  function updateData(next: MuseData, message?: string) {
    setData(next)
    saveMuseData(next)
    if (message) {
      setToast(message)
      window.setTimeout(() => setToast(''), 2400)
    }
  }

  function setRecordStatus(record: HabitRecord, status: RecordStatus) {
    const records = data.records.filter((item) => !(item.date === record.date && item.habitId === record.habitId))
    records.push({ ...record, status, updatedAt: new Date().toISOString() })
    updateData({ ...data, records }, status === 'complete' ? 'A little promise kept ✦' : undefined)
  }

  function saveHabit(habit: Habit) {
    const exists = data.habits.some((item) => item.id === habit.id)
    const habits = exists ? data.habits.map((item) => item.id === habit.id ? habit : item) : [...data.habits, habit]
    updateData({ ...data, habits }, exists ? 'Your routine has been updated' : 'A new ritual, just for you')
    setShowHabitForm(false)
    setEditingHabit(null)
  }

  function removeHabit(id: string) {
    if (!window.confirm('Remove this ritual from your routine? Its past history will stay in your calendar.')) return
    updateData({ ...data, habits: data.habits.filter((habit) => habit.id !== id) }, 'Ritual removed; history preserved')
    setShowHabitForm(false)
    setEditingHabit(null)
  }

  function addCategory(category: string) {
    const value = category.trim()
    if (!value || data.categories.some((item) => item.toLowerCase() === value.toLowerCase())) return
    updateData({ ...data, categories: [...data.categories, value] }, 'A new category, made yours')
  }

  function removeCategory(category: string) {
    if (data.categories.length === 1) {
      setToast('Keep at least one category for your rituals')
      window.setTimeout(() => setToast(''), 2400)
      return
    }
    if (data.habits.some((habit) => habit.category === category)) {
      setToast('Reassign its rituals before removing this category')
      window.setTimeout(() => setToast(''), 2400)
      return
    }
    updateData({ ...data, categories: data.categories.filter((item) => item !== category) }, 'Category removed')
  }

  function saveJournal(entry: JournalEntry) {
    const entries = data.journal.filter((item) => item.date !== entry.date)
    if (entry.gratitude || entry.reflection || entry.intention || entry.mood) entries.push(entry)
    updateData({ ...data, journal: entries }, 'Your thoughts have been saved')
  }

  function togglePreference(key: RoutineToggleKey) {
    updateData({
      ...data,
      preferences: { ...data.preferences, [key]: !data.preferences[key] },
    })
  }

  function updateReminderPreference(key: ReminderConfigKey, value: string) {
    updateData({ ...data, preferences: { ...data.preferences, [key]: value } })
  }

  async function toggleBrowserNotifications() {
    setPushError('')
    setPushMessage('')
    const enabling = !data.preferences.browserNotifications
    setPushStatus(enabling ? 'connecting' : 'disconnecting')
    try {
      if (enabling) {
        await enablePushNotifications(notificationData)
        updateData({
          ...data,
          preferences: { ...data.preferences, browserNotifications: true },
        }, 'Push reminders are ready on this device')
        setPushMessage('This device is subscribed. Reminder schedules will follow your routine settings.')
      } else {
        await disablePushNotifications()
        updateData({
          ...data,
          preferences: { ...data.preferences, browserNotifications: false },
        }, 'Push reminders are off on this device')
        setPushMessage('Push reminders are off on this device.')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown notification setup error'
      console.error('Unable to update MUSE push notification settings.', error)
      if (!enabling) {
        updateData({
          ...data,
          preferences: { ...data.preferences, browserNotifications: false },
        }, 'Push reminders are off on this device')
        setPushError(`Push is off locally, but server cleanup was incomplete: ${message}`)
        setPushStatus('idle')
        return
      }
      setPushError(message)
    } finally {
      setPushStatus('idle')
    }
  }

  function saveProfile(profile: MuseData['profile']) {
    updateData({ ...data, profile }, 'Your space feels a little more like you')
  }

  function openNotificationSettings() {
    setPage('Settings')
    setNotificationNavigation((value) => value + 1)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setPage('Today')} aria-label="MUSE home">
          <span className="brand-mark"><Flower2 size={19} strokeWidth={1.5} /></span>
          <span className="brand-word">muse<span>.</span></span>
        </button>
        <div className="side-label">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map(({ name, icon: Icon }) => (
            <button key={name} onClick={() => setPage(name)} className={`nav-link ${page === name ? 'active' : ''}`}>
              <Icon size={18} strokeWidth={1.7} /><span>{name}</span>
              {name === 'Today' && <span className="nav-today-dot" />}
            </button>
          ))}
        </nav>
        <div className="side-divider" />
        <div className="side-label">PERSONALIZE</div>
        <button onClick={() => setPage('Settings')} className={`nav-link ${page === 'Settings' ? 'active' : ''}`}>
          <Settings2 size={18} strokeWidth={1.7} /><span>Settings</span>
        </button>
        <div className="sidebar-note">
          <div className="note-sparkle"><Sparkles size={16} /></div>
          <p className="note-quote">“You deserve the same care you so freely give.”</p>
          <span className="note-byline">A NOTE TO SELF</span>
          <div className="note-flower">✳</div>
        </div>
        <div className="profile">
          <div className="profile-avatar">{data.profile.initials}</div>
          <div><strong>{data.profile.name}</strong><span>Your own little space</span></div>
          <MoreHorizontal size={18} className="profile-more" />
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand"><Flower2 size={19} /> muse<span>.</span></div>
          <div className="breadcrumb">My space <span>/</span> <b>{page}</b></div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Search" onClick={() => document.getElementById('habit-search')?.focus()}><Search size={17} /></button>
            <button className="icon-button notification-button" aria-label="Notification settings" title="Notification settings" onClick={openNotificationSettings}><Bell size={17} /><i /></button>
            <div className="top-avatar" aria-label={`${data.profile.name} avatar`}>{data.profile.initials}</div>
          </div>
        </header>

        <div className="content-area">
          {page === 'Today' && <TodayPage now={now}
            data={data} records={todayRecords} completed={completed} progress={progress}
            onStatus={setRecordStatus} onAdd={() => { setEditingHabit(null); setShowHabitForm(true) }}
            onEdit={(habit) => { setEditingHabit(habit); setShowHabitForm(true) }}
            onGoJournal={() => { setJournalDate(todayKey); setPage('Journal') }}
            onGoCalendar={() => setPage('Calendar')} search={search} setSearch={setSearch}
          />}
          {page === 'Calendar' && <CalendarPage
            data={data} now={now} month={month} setMonth={setMonth} selectedDate={selectedDate}
            setSelectedDate={setSelectedDate} onStatus={setRecordStatus}
            onOpenJournal={(date) => { setJournalDate(date); setPage('Journal') }}
          />}
          {page === 'Journal' && <JournalPage key={journalDate} data={data} date={journalDate} setDate={setJournalDate} onSave={saveJournal} />}
          {page === 'Insights' && <InsightsPage data={data} />}
          {page === 'Settings' && <SettingsPage data={data} onToggle={togglePreference} onChangeReminder={updateReminderPreference} onToggleBrowserNotifications={toggleBrowserNotifications} pushStatus={pushStatus} pushError={pushError} pushMessage={pushMessage} onSaveProfile={saveProfile} onAdd={() => { setEditingHabit(null); setShowHabitForm(true) }} onEdit={(habit) => { setEditingHabit(habit); setShowHabitForm(true) }} onAddCategory={addCategory} onRemoveCategory={removeCategory} />}
        </div>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map(({ name, icon: Icon }) => <button key={name} className={page === name ? 'active' : ''} onClick={() => setPage(name)}><Icon size={19} /><span>{name}</span></button>)}
      </nav>
      {showHabitForm && <HabitModal habit={editingHabit} categories={data.categories} onClose={() => { setShowHabitForm(false); setEditingHabit(null) }} onSave={saveHabit} onDelete={removeHabit} />}
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  )
}

function TodayPage({ now, data, records, completed, progress, onStatus, onAdd, onEdit, onGoJournal, onGoCalendar, search, setSearch }: {
  now: Date
  data: MuseData; records: HabitRecord[]; completed: number; progress: number
  onStatus: (record: HabitRecord, status: RecordStatus) => void; onAdd: () => void
  onEdit: (habit: Habit) => void; onGoJournal: () => void; onGoCalendar: () => void
  search: string; setSearch: (value: string) => void
}) {
  const entry = data.journal.find((item) => item.date === dateKey(now))
  const filtered = records.filter((record) => `${record.name} ${record.category}`.toLowerCase().includes(search.toLowerCase()))
  const greeting = getGreeting(now.getHours())
  return (
    <div className="page-wrap today-page">
      <div className="today-date-line"><span className="eyebrow">{formatDate(now, { weekday: 'long', month: 'long', day: 'numeric' })}</span><span className="date-flower">✳</span></div>
      <div className="welcome-row">
        <div><h1>{greeting}, <em>beautiful.</em></h1><p className="welcome-sub">A new day to come back to yourself.</p></div>
        <div className="weather-note"><Sun size={16} /><span>A softer pace is still progress.</span></div>
      </div>

      <section className="daily-overview">
        <div className="overview-copy"><span className="eyebrow">YOUR DAY, YOUR WAY</span><h2>Make room for <em>what matters.</em></h2><p>Small rituals, gently kept, become a life that feels like yours.</p></div>
        <div className="overview-progress">
          <div className="progress-ring" style={{ '--progress': `${progress}%` } as React.CSSProperties}><span>{progress}<small>%</small></span></div>
          <div className="progress-label"><strong>{completed} <i>of</i> {records.length}</strong><span>rituals tended to</span></div>
        </div>
        <div className="overview-ornament">✳</div>
      </section>

      <div className="today-toolbar">
        <div><span className="section-kicker">TODAY’S RHYTHM</span><span className="routine-count">{records.length} little rituals</span></div>
        <div className="toolbar-actions">
          <label className="search-field"><Search size={15} /><input id="habit-search" placeholder="Find a ritual" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <button className="text-button" onClick={onAdd}><Plus size={16} /> Add ritual</button>
        </div>
      </div>

      <div className="routine-sections">
        {sections.map((section) => {
          const Icon = sectionIcons[section]
          const sectionRecords = filtered.filter((record) => record.section === section)
          if (!sectionRecords.length) return null
          return <section className="routine-section" key={section}>
            <div className="routine-heading"><span className={`section-icon ${section.toLowerCase()}`}><Icon size={15} /></span><h3>{section === 'Morning' || section === 'Evening' ? `${section} routine` : section}</h3><span className="section-line" /><span className="section-total">{sectionRecords.filter((record) => record.status === 'complete').length}/{sectionRecords.length}</span></div>
            <div className="ritual-list">{sectionRecords.map((record) => <RitualRow key={record.habitId} record={record} onStatus={onStatus} onEdit={onEdit} habit={data.habits.find((item) => item.id === record.habitId)} />)}</div>
          </section>
        })}
      </div>

      <div className="today-bottom">
        <button className="journal-nudge" onClick={onGoJournal}>
          <span className="nudge-icon"><BookOpen size={18} /></span><span className="nudge-copy"><small>A MOMENT FOR YOU</small><strong>{entry ? 'Your journal is waiting' : 'How are you, really?'}</strong><span>{entry?.mood ? `You felt ${entry.mood.toLowerCase()} today.` : 'A thought, a feeling, a little gratitude.'}</span></span><ArrowRight size={17} />
        </button>
        <button className="consistency-nudge" onClick={onGoCalendar}><span className="consistency-mark">✳</span><span><small>YOUR CONSISTENCY</small><strong>See your days unfold</strong></span><ArrowRight size={16} /></button>
      </div>
    </div>
  )
}

function RitualRow({ record, onStatus, onEdit, habit }: { record: HabitRecord; onStatus: (record: HabitRecord, status: RecordStatus) => void; onEdit?: (habit: Habit) => void; habit?: Habit }) {
  const categoryClass = record.category.toLowerCase().replaceAll(' ', '-')
  return <article className={`ritual-row ${record.status === 'complete' ? 'is-complete' : ''}`}>
    <button className={`check-control ${record.status === 'complete' ? 'checked' : ''} ${record.status === 'skipped' ? 'skipped' : ''}`} onClick={() => onStatus(record, record.status === 'complete' ? 'incomplete' : 'complete')} aria-label={record.status === 'complete' ? `Mark ${record.name} incomplete` : `Complete ${record.name}`}>
      {record.status === 'complete' ? <Check size={14} /> : record.status === 'skipped' ? <ArrowDownRight size={14} /> : <Circle size={17} />}
    </button>
    <div className="ritual-main"><div className="ritual-title-line"><h4>{record.name}</h4><span className={`priority-dot ${record.priority}`} title={`${record.priority} ritual`} /></div>{record.description && <p>{record.description}</p>}</div>
    <span className={`category-tag ${categoryClass}`}>{record.category}</span>
    <div className="ritual-time"><Clock3 size={13} /><span>{record.time}</span><i>·</i><span>{record.duration} min</span></div>
    <div className="ritual-actions">
      {record.status !== 'skipped' && <button className="skip-button" onClick={() => onStatus(record, 'skipped')} title="Skip today">Skip</button>}
      {onEdit && <button className="row-more" title="Edit ritual" onClick={() => onEdit(habit ?? { id: record.habitId, ...record, active: true, frequency: 'daily', weekdays: [], reminder: '', reminderEnabled: false })}><MoreHorizontal size={16} /></button>}
    </div>
  </article>
}

function CalendarPage({ data, now, month, setMonth, selectedDate, setSelectedDate, onStatus, onOpenJournal }: {
  data: MuseData; now: Date; month: Date; setMonth: (date: Date) => void; selectedDate: string
  setSelectedDate: (date: string) => void; onStatus: (record: HabitRecord, status: RecordStatus) => void
  onOpenJournal: (date: string) => void
}) {
  const year = month.getFullYear(), monthIndex = month.getMonth()
  const firstOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7
  const count = daysInMonth(year, monthIndex)
  const selectedRecords = getDayRecords(data, selectedDate)
  const selectedStatus = getStatus(selectedRecords)
  const monthRecords = data.records.filter((record) => {
    const d = new Date(`${record.date}T12:00:00`)
    return d.getFullYear() === year && d.getMonth() === monthIndex
  })
  const dailyStatuses = new Map<number, { status: string; pct: number }>()
  for (let d = 1; d <= count; d++) {
    const key = dateKey(new Date(year, monthIndex, d))
    const day = getDayRecords(data, key)
    dailyStatuses.set(d, { status: getStatus(day), pct: day.length ? Math.round(day.filter((r) => r.status === 'complete').length / day.length * 100) : 0 })
  }
  const greenDays = [...dailyStatuses.values()].filter((item) => item.status === 'green').length
  const yellowDays = [...dailyStatuses.values()].filter((item) => item.status === 'yellow').length
  const redDays = [...dailyStatuses.values()].filter((item) => item.status === 'red').length
  const rates = [...dailyStatuses.values()].filter((item) => item.status !== 'gray').map((item) => item.pct)
  const average = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : 0
  const topHabits = [...new Set(monthRecords.map((record) => record.habitId))].map((id) => {
    const records = monthRecords.filter((record) => record.habitId === id)
    return { name: records[0].name, rate: Math.round(records.filter((record) => record.status === 'complete').length / records.length * 100) }
  }).sort((a, b) => b.rate - a.rate).slice(0, 3)
  const today = dateKey(now)
  const yearDays = Array.from({ length: 364 }, (_, i) => {
    const date = addDays(now, i - 363)
    const key = dateKey(date)
    const records = getDayRecords(data, key)
    return { key, status: getStatus(records), date }
  })
  return <div className="page-wrap calendar-page">
    <div className="page-heading-row"><div><span className="eyebrow">A GENTLE LOOK BACK</span><h1>Your <em>rhythm.</em></h1><p className="page-intro">Every day is part of the becoming.</p></div><div className="calendar-legend"><span><i className="status-dot green" /> Flourishing</span><span><i className="status-dot yellow" /> In progress</span><span><i className="status-dot red" /> A quieter day</span></div></div>
    <div className="calendar-layout">
      <section className="calendar-card">
        <div className="calendar-card-head"><div><span className="eyebrow">YOUR MONTH</span><h2>{getMonthLabel(month)}</h2></div><div className="month-controls"><button onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month"><ChevronLeft size={17} /></button><button onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><ChevronRight size={17} /></button></div></div>
        <div className="calendar-weekdays">{['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar-grid">{Array.from({ length: firstOffset }, (_, i) => <span key={`empty-${i}`} className="calendar-blank" />)}
          {Array.from({ length: count }, (_, i) => {
            const day = i + 1, date = dateKey(new Date(year, monthIndex, day)), item = dailyStatuses.get(day)!
            const current = date === today
            return <button key={day} className={`calendar-day ${item.status} ${selectedDate === date ? 'selected' : ''} ${current ? 'today' : ''}`} onClick={() => setSelectedDate(date)} aria-label={`${formatDate(new Date(`${date}T12:00:00`), { month: 'long', day: 'numeric' })}, ${item.pct}% completion`}>
              <span>{day}</span>{item.status !== 'gray' && <i className={`day-status ${item.status}`} />}
            </button>
          })}
        </div>
        <div className="calendar-foot"><span><i className="today-outline" /> Today</span><span>{monthRecords.length} ritual moments recorded</span></div>
      </section>
      <aside className="selected-day-card">
        <div className="selected-date-top"><span className="eyebrow">YOUR SELECTED DAY</span><button aria-label="Open selected date in journal" onClick={() => onOpenJournal(selectedDate)}><BookOpen size={16} /></button></div>
        <h2>{formatDate(new Date(`${selectedDate}T12:00:00`), { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
        <div className="selected-score"><div className={`score-orb ${selectedStatus}`}><span>{selectedRecords.length ? Math.round(selectedRecords.filter((r) => r.status === 'complete').length / selectedRecords.length * 100) : '—'}{selectedRecords.length ? '%' : ''}</span></div><div><strong>{selectedRecords.length ? `${selectedRecords.filter((r) => r.status === 'complete').length} of ${selectedRecords.length} rituals` : 'A day to simply be'}</strong><span>{selectedStatus === 'green' ? 'You showed up for yourself.' : selectedStatus === 'gray' ? 'No rituals were scheduled.' : 'Progress, at your own pace.'}</span></div></div>
        <div className="selected-separator" />
        <div className="history-heading"><span>THE DAY IN LITTLE MOMENTS</span><span>{selectedRecords.length}</span></div>
        {selectedRecords.length ? <div className="history-list">{selectedRecords.map((record) => { const nextStatus: RecordStatus = record.status === 'complete' ? 'incomplete' : record.status === 'incomplete' ? 'skipped' : 'complete'; return <div className="history-item" key={record.habitId}><button className={`history-check ${record.status}`} onClick={() => onStatus(record, nextStatus)} aria-label={`Mark ${record.name} ${nextStatus}`} title={`Mark ${nextStatus}`}>{record.status === 'complete' ? <Check size={12} /> : record.status === 'skipped' ? <ArrowDownRight size={12} /> : <Circle size={13} />}</button><span className={record.status === 'complete' ? 'history-done' : ''}>{record.name}</span><small>{record.status}</small></div> })}</div> : <div className="empty-day"><span>☼</span><p>A little open space in your story.</p></div>}
        <p className="history-hint">Tap a circle to update a moment.</p>
      </aside>
    </div>
    <section className="yearly-card"><div className="yearly-head"><div><span className="eyebrow">THE BIGGER PICTURE</span><h2>Your year in <em>rituals.</em></h2></div><span className="yearly-total"><strong>{yearDays.filter((day) => day.status === 'green').length}</strong> flourishing days</span></div>
      <div className="heatmap-wrap"><div className="heatmap-months">{Array.from({ length: 12 }, (_, i) => <span key={i}>{new Date(yearDays[0].date.getFullYear(), new Date(yearDays[0].date.getMonth() + i, 1).getMonth(), 1).toLocaleDateString('en-US', { month: 'short' })}</span>)}</div><div className="heatmap">{yearDays.map((day) => <button key={day.key} className={`heatmap-cell ${day.status}`} title={`${formatDate(day.date, { month: 'short', day: 'numeric' })}: ${day.status === 'gray' ? 'rest day' : day.status}`} onClick={() => { setSelectedDate(day.key); setMonth(new Date(day.date.getFullYear(), day.date.getMonth(), 1)) }} />)}</div></div>
      <div className="heatmap-legend"><span>Less</span>{['gray', 'red', 'yellow', 'green'].map((s) => <i key={s} className={s} />)}<span>More</span></div>
    </section>
    <section className="month-stats"><div className="month-stat-intro"><span className="eyebrow">A LITTLE PERSPECTIVE</span><h2>This month, <em>so far.</em></h2><p>Your routine is yours to shape.</p></div><div className="stat-box"><span>AVERAGE COMPLETION</span><strong>{average}<small>%</small></strong><div className="stat-bar"><i style={{ width: `${average}%` }} /></div></div><div className="stat-box status-stats"><span>DAY COLOURS</span><div><b className="green-text">{greenDays}<small> green</small></b><b className="yellow-text">{yellowDays}<small> yellow</small></b><b className="red-text">{redDays}<small> red</small></b></div></div><div className="stat-box most-consistent"><span>MOST CONSISTENT</span>{topHabits.length ? topHabits.map((habit, i) => <p key={habit.name}><i>{String(i + 1).padStart(2, '0')}</i>{habit.name}<b>{habit.rate}%</b></p>) : <p className="muted">Your rituals will find their rhythm here.</p>}</div></section>
  </div>
}

function JournalPage({ data, date, setDate, onSave }: { data: MuseData; date: string; setDate: (date: string) => void; onSave: (entry: JournalEntry) => void }) {
  const existing = data.journal.find((entry) => entry.date === date)
  const [gratitude, setGratitude] = useState(existing?.gratitude ?? '')
  const [reflection, setReflection] = useState(existing?.reflection ?? '')
  const [intention, setIntention] = useState(existing?.intention ?? '')
  const [mood, setMood] = useState(existing?.mood ?? '')
  const pastEntries = [...data.journal].sort((a, b) => b.date.localeCompare(a.date))
  const dirtySave = () => onSave({ date, gratitude, reflection, intention, mood })
  return <div className="page-wrap journal-page">
    <div className="page-heading-row"><div><span className="eyebrow">A PLACE TO LAND</span><h1>Dear <em>you.</em></h1><p className="page-intro">No need to make it beautiful. Just make it yours.</p></div><label className="date-picker"><CalendarDays size={15} /><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label></div>
    <div className="journal-layout">
      <section className="journal-paper"><div className="journal-paper-top"><span>{formatDate(new Date(`${date}T12:00:00`), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span><span className="paper-flower">✳</span></div>
        <div className="journal-prompt"><span className="prompt-number">01</span><div><label>THE LITTLE GOOD THINGS</label><p>What are you grateful for today?</p></div></div>
        <textarea className="journal-input gratitude-input" placeholder="A warm cup of tea, the light through the window…" value={gratitude} onChange={(event) => setGratitude(event.target.value)} />
        <div className="journal-prompt"><span className="prompt-number">02</span><div><label>HOW YOU’RE FEELING</label><p>Give today a feeling.</p></div></div>
        <div className="mood-options">{['Grounded', 'Hopeful', 'Tender', 'Tired', 'Joyful', 'A little of everything'].map((option) => <button key={option} className={mood === option ? 'selected' : ''} onClick={() => setMood(mood === option ? '' : option)}>{option}</button>)}</div>
        <div className="journal-prompt"><span className="prompt-number">03</span><div><label>LET IT OUT</label><p>What’s on your heart or mind?</p></div></div>
        <textarea className="journal-input reflection-input" placeholder="Start wherever you are…" value={reflection} onChange={(event) => setReflection(event.target.value)} />
        <div className="journal-prompt"><span className="prompt-number">04</span><div><label>A SMALL INTENTION</label><p>How would you like to meet tomorrow?</p></div></div>
        <input className="intention-input" placeholder="Tomorrow, I want to…" value={intention} onChange={(event) => setIntention(event.target.value)} />
        <div className="journal-save-row"><span><Heart size={14} /> A quiet moment, just for you</span><button className="primary-button" onClick={dirtySave}>Save this page <ArrowRight size={15} /></button></div>
      </section>
      <aside className="journal-aside"><div className="journal-aside-art"><span>✿</span><p>“Almost everything will work again if you unplug it for a few minutes, including you.”</p><small>ANNE LAMOTT</small></div><div className="past-journals"><div className="past-head"><span className="eyebrow">YOUR PAGES</span><span>{pastEntries.length}</span></div>{pastEntries.length ? pastEntries.map((item) => <button key={item.date} className={`past-entry ${item.date === date ? 'active' : ''}`} onClick={() => setDate(item.date)}><span className="past-date">{formatDate(new Date(`${item.date}T12:00:00`), { month: 'short', day: 'numeric' })}</span><span className="past-summary">{item.gratitude || item.reflection || item.intention || 'A quiet day, kept.'}</span><ChevronRight size={14} /></button>) : <p className="past-empty">Your pages will find a home here.</p>}</div></aside>
    </div>
  </div>
}

function InsightsPage({ data }: { data: MuseData }) {
  const dates = Array.from({ length: 14 }, (_, i) => dateKey(addDays(new Date(), i - 13)))
  const trend = dates.map((date) => {
    const rows = getDayRecords(data, date)
    return { date, pct: rows.length ? Math.round(rows.filter((item) => item.status === 'complete').length / rows.length * 100) : 0 }
  })
  const habits = [...new Set(data.records.map((record) => record.habitId))].map((id) => {
    const rows = data.records.filter((record) => record.habitId === id)
    return { id, name: rows[0].name, category: rows[0].category, rate: Math.round(rows.filter((record) => record.status === 'complete').length / rows.length * 100), missed: rows.filter((record) => record.status !== 'complete').length }
  })
  const maxMissed = [...habits].sort((a, b) => b.missed - a.missed).slice(0, 3)
  const average = trend.filter((item) => item.pct > 0).length ? Math.round(trend.reduce((sum, item) => sum + item.pct, 0) / Math.max(1, trend.filter((item) => item.pct > 0).length)) : 0
  return <div className="page-wrap insights-page"><div className="page-heading-row"><div><span className="eyebrow">NOT A SCORECARD</span><h1>Patterns, not <em>pressure.</em></h1><p className="page-intro">A little perspective on the care you’ve been giving yourself.</p></div><span className="insight-heart"><Heart size={17} /> Gentle curiosity only</span></div>
    <div className="insight-overview"><div><span className="eyebrow">YOUR LAST TWO WEEKS</span><h2>{average}% <em>showing up.</em></h2><p>Every return to yourself counts.</p></div><div className="trend-chart" aria-label="Daily completion trend for the last 14 days">{trend.map((item, index) => <div className="trend-column" key={item.date}><span className="trend-value" style={{ height: `${Math.max(3, item.pct)}%` }} /><small>{index % 2 === 0 ? new Date(`${item.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1) : ''}</small></div>)}</div></div>
    <div className="insights-grid"><section className="insight-panel consistency-panel"><div className="panel-title"><div><span className="eyebrow">LITTLE BY LITTLE</span><h2>Ritual consistency</h2></div><span className="panel-note">All recorded days</span></div>{habits.length ? habits.sort((a, b) => b.rate - a.rate).map((habit) => <div className="habit-progress-row" key={habit.id}><div className="habit-progress-label"><span>{habit.name}</span><small>{habit.category}</small></div><div className="habit-progress-track"><i style={{ width: `${habit.rate}%` }} /></div><b>{habit.rate}%</b></div>) : <p className="muted">Your habit patterns will appear here as you go.</p>}</section>
      <section className="insight-panel missed-panel"><div className="panel-title"><div><span className="eyebrow">WITH KINDNESS</span><h2>Needs a softer touch</h2></div><Flower2 size={18} /></div><p className="missed-intro">Rituals you’ve missed most often. Perhaps they need a new shape.</p>{maxMissed.length ? maxMissed.map((habit, i) => <div className="missed-row" key={habit.id}><span>{String(i + 1).padStart(2, '0')}</span><strong>{habit.name}</strong><small>{habit.missed} missed</small></div>) : <p className="muted">No missed rituals to reflect on yet.</p>}</section></div>
    <div className="insight-note"><span>✳</span><p>Consistency isn’t about never missing a day. It’s about remembering you can always begin again.</p></div>
  </div>
}

function SettingsPage({ data, onToggle, onChangeReminder, onToggleBrowserNotifications, pushStatus, pushError, pushMessage, onSaveProfile, onAdd, onEdit, onAddCategory, onRemoveCategory }: { data: MuseData; onToggle: (key: RoutineToggleKey) => void; onChangeReminder: (key: ReminderConfigKey, value: string) => void; onToggleBrowserNotifications: () => void; pushStatus: 'idle' | 'connecting' | 'disconnecting'; pushError: string; pushMessage: string; onSaveProfile: (profile: MuseData['profile']) => void; onAdd: () => void; onEdit: (habit: Habit) => void; onAddCategory: (category: string) => void; onRemoveCategory: (category: string) => void }) {
  const [categoryDraft, setCategoryDraft] = useState('')
  const [profileName, setProfileName] = useState(data.profile.name)
  const [profileInitials, setProfileInitials] = useState(data.profile.initials)
  const [profileError, setProfileError] = useState('')
  function submitProfile(event: React.FormEvent) {
    event.preventDefault()
    const name = profileName.trim()
    const initials = profileInitials.trim().slice(0, 2).toUpperCase()
    if (!name || !initials) {
      setProfileError('Add a display name and at least one avatar initial.')
      return
    }
    setProfileError('')
    onSaveProfile({ name, initials })
  }
  return <div className="page-wrap settings-page"><div className="page-heading-row"><div><span className="eyebrow">MAKE IT FEEL LIKE YOURS</span><h1>Your <em>little rituals.</em></h1><p className="page-intro">Tend to the routines that tend to you.</p></div></div>
    <section className="settings-section profile-settings"><div className="settings-section-heading"><div><span className="eyebrow">A LITTLE PERSONAL</span><h2>Your name & avatar</h2><p>Choose the name and initials you’d like MUSE to show.</p></div></div>
      <form className="profile-editor" onSubmit={submitProfile}><label className="form-field"><span>Display name</span><input value={profileName} maxLength={40} onChange={(event) => setProfileName(event.target.value)} placeholder="What should MUSE call you?" /></label><label className="form-field"><span>Avatar initials</span><input value={profileInitials} maxLength={2} onChange={(event) => setProfileInitials(event.target.value.toUpperCase())} placeholder="M" /></label><div className="profile-preview">{profileInitials.trim().slice(0, 2) || '?'}</div><button className="primary-button" type="submit">Save profile <Check size={14} /></button></form>
      {profileError && <p className="form-error">{profileError}</p>}
    </section>
    <section className="settings-section"><div className="settings-section-heading"><div><span className="eyebrow">YOUR ROUTINE</span><h2>Habits & rituals</h2><p>Pause, reshape, or make room for something new.</p></div><button className="text-button" onClick={onAdd}><Plus size={16} /> Add ritual</button></div>
      {data.habits.length ? <div className="settings-habit-list">{data.habits.map((habit) => <button key={habit.id} className={`settings-habit ${habit.active ? '' : 'paused'}`} onClick={() => onEdit(habit)}><span className="settings-habit-mark">{habit.active ? <Circle size={15} /> : <span>Ⅱ</span>}</span><span className="settings-habit-text"><strong>{habit.name}</strong><small>{habit.category} · {habit.section} · {habit.active ? habit.frequency : 'Paused'}</small></span><span className={`priority-label ${habit.priority}`}>{habit.priority}</span><ChevronRight size={15} /></button>)}</div> : <div className="empty-settings"><Flower2 size={22} /><p>Your routine is a blank page. Add a ritual to begin.</p><button className="text-button" onClick={onAdd}><Plus size={15} /> Add a ritual</button></div>}
    </section>
    <section className="settings-section categories-section"><div className="settings-section-heading"><div><span className="eyebrow">YOUR OWN LANGUAGE</span><h2>Categories</h2><p>Keep your rituals organized in a way that feels natural to you.</p></div></div>
      <form className="category-editor" onSubmit={(event) => { event.preventDefault(); onAddCategory(categoryDraft); setCategoryDraft('') }}><input aria-label="New category name" value={categoryDraft} onChange={(event) => setCategoryDraft(event.target.value)} placeholder="Name a category…" /><button className="text-button" type="submit"><Plus size={15} /> Add category</button></form>
      <div className="category-list">{data.categories.map((category) => <div className="managed-category" key={category}><span>{category}</span><button aria-label={`Remove ${category}`} onClick={() => onRemoveCategory(category)}><X size={14} /></button></div>)}</div>
    </section>
    <section id="notification-settings" tabIndex={-1} className="settings-section notification-settings"><div className="settings-section-heading"><div><span className="eyebrow">A GENTLE NUDGE</span><h2>Reminders</h2><p>Choose your quiet nudges and when they arrive.</p></div><Bell size={18} /></div>
      <div className="preference-row"><div><strong>This device</strong><span>{data.preferences.browserNotifications ? 'Subscribed to receive your enabled reminders.' : 'Enable push to receive reminders while MUSE is closed.'}</span></div><button className={`switch ${data.preferences.browserNotifications ? 'on' : ''}`} disabled={pushStatus !== 'idle'} onClick={onToggleBrowserNotifications} aria-label={data.preferences.browserNotifications ? 'Disable push notifications' : 'Enable push notifications'} title={data.preferences.browserNotifications ? 'Disable push notifications' : 'Enable push notifications'}><i /></button></div>
      {routineReminderSettings.map((routine) => <div className="routine-reminder-item" key={routine.key}>
        <div className="preference-row"><div><strong>{routine.label}</strong><span>{routine.description}</span></div><button className={`switch ${data.preferences[routine.key] ? 'on' : ''}`} onClick={() => onToggle(routine.key)} aria-label={`Toggle ${routine.label}`}><i /></button></div>
        <div className="routine-reminder-fields"><label>Send at<input type="time" value={data.preferences[routine.timeKey]} onChange={(event) => onChangeReminder(routine.timeKey, event.target.value)} /></label><label>Message<input value={data.preferences[routine.messageKey]} onChange={(event) => onChangeReminder(routine.messageKey, event.target.value)} maxLength={180} placeholder="Write a gentle reminder…" /></label></div>
      </div>)}
      {pushStatus !== 'idle' && <p className="push-feedback">{pushStatus === 'connecting' ? 'Setting up this device’s secure push subscription…' : 'Turning off push reminders…'}</p>}
      {pushMessage && <p className="push-feedback success">{pushMessage}</p>}
      {pushError && <p className="push-feedback error">{pushError}</p>}
      <div className="push-notice"><Bell size={15} /><p><strong>iPhone note.</strong> iOS push works in the installed Home Screen app (iOS/iPadOS 16.4+), not an ordinary Safari tab. Enable push from this screen after installing MUSE.</p></div>
    </section>
    <div className="settings-footer"><span>YOUR DATA, YOURS.</span><p>Your habits and journal are stored on this device. Connect Supabase when you’re ready to sync across devices.</p><div className={`storage-badge ${data.storage === 'supabase' ? 'connected' : ''}`}><i />{data.storage === 'supabase' ? 'Synced with Supabase' : 'Saved on this device'}</div></div>
  </div>
}

function HabitModal({ habit, categories, onClose, onSave, onDelete }: { habit: Habit | null; categories: string[]; onClose: () => void; onSave: (habit: Habit) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState(habit?.name ?? '')
  const [description, setDescription] = useState(habit?.description ?? '')
  const [category, setCategory] = useState(habit?.category ?? 'Mindfulness')
  const [section, setSection] = useState<Section>(habit?.section ?? 'Morning')
  const [time, setTime] = useState(habit?.time ?? '08:00')
  const [duration, setDuration] = useState(habit?.duration ?? 10)
  const [priority, setPriority] = useState<Priority>(habit?.priority ?? 'recommended')
  const [frequency, setFrequency] = useState<HabitFrequency>(habit?.frequency ?? 'daily')
  const [weeklyTarget, setWeeklyTarget] = useState(habit?.weeklyTarget ?? 3)
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays ?? [])
  const [reminder, setReminder] = useState(habit?.reminder ?? '')
  const [reminderMessage, setReminderMessage] = useState(habit?.reminderMessage ?? '')
  const [reminderEnabled, setReminderEnabled] = useState(habit?.reminderEnabled ?? false)
  const [active, setActive] = useState(habit?.active ?? true)
  const [error, setError] = useState('')
  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) { setError('Give this ritual a name first.'); return }
    if (frequency === 'weekdays' && !weekdays.length) { setError('Choose at least one day for this ritual.'); return }
    onSave({ id: habit?.id ?? crypto.randomUUID(), createdAt: habit?.createdAt ?? dateKey(new Date()), name: name.trim(), description: description.trim(), category, section, time, duration: Number(duration), priority, frequency, weeklyTarget, weekdays, reminder, reminderMessage, reminderEnabled, active })
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="habit-modal" role="dialog" aria-modal="true" aria-labelledby="habit-modal-title"><div className="modal-heading"><div><span className="eyebrow">{habit ? 'TEND TO YOUR ROUTINE' : 'MAKE A LITTLE SPACE'}</span><h2 id="habit-modal-title">{habit ? 'Shape this ritual.' : 'A new ritual.'}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
    <form onSubmit={submit}><label className="form-field"><span>Ritual name</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Morning pages" /></label><label className="form-field"><span>A little note <small>optional</small></span><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What makes this ritual yours?" /></label>
      <div className="form-two"><label className="form-field"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><label className="form-field"><span>Part of your day</span><select value={section} onChange={(event) => setSection(event.target.value as Section)}>{sections.map((item) => <option key={item}>{item}</option>)}</select></label></div>
      <div className="form-three"><label className="form-field"><span>Preferred time</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label><label className="form-field"><span>Minutes</span><input type="number" min="1" max="240" value={duration} onChange={(event) => setDuration(Number(event.target.value))} /></label><label className="form-field"><span>Priority</span><select value={priority} onChange={(event) => setPriority(event.target.value as Priority)}><option value="essential">Essential</option><option value="recommended">Recommended</option><option value="bonus">Bonus</option></select></label></div>
      <label className="form-field"><span>Frequency</span><select value={frequency} onChange={(event) => setFrequency(event.target.value as HabitFrequency)}><option value="daily">Every day</option><option value="weekdays">Specific weekdays</option><option value="weekly">A few times a week</option></select></label>
      {frequency === 'weekdays' && <div className="weekday-picker">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <button type="button" key={`${day}-${index}`} className={weekdays.includes((index + 1) % 7) ? 'selected' : ''} onClick={() => setWeekdays(weekdays.includes((index + 1) % 7) ? weekdays.filter((d) => d !== (index + 1) % 7) : [...weekdays, (index + 1) % 7])}>{day}</button>)}</div>}
      {frequency === 'weekly' && <label className="form-field"><span>Times per week</span><select value={weeklyTarget} onChange={(event) => setWeeklyTarget(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6, 7].map((days) => <option key={days} value={days}>{days} {days === 1 ? 'time' : 'times'} a week</option>)}</select></label>}
      <div className="reminder-row"><div><strong>Gentle reminder</strong><span>Reminder delivery needs push setup.</span></div><button type="button" className={`switch ${reminderEnabled ? 'on' : ''}`} onClick={() => setReminderEnabled(!reminderEnabled)} aria-label="Toggle ritual reminder"><i /></button></div>
      {reminderEnabled && <><label className="form-field"><span>Reminder time</span><input type="time" value={reminder} onChange={(event) => setReminder(event.target.value)} /></label><label className="form-field"><span>Reminder message <small>optional</small></span><input value={reminderMessage} onChange={(event) => setReminderMessage(event.target.value)} placeholder="A little nudge, in your own words" /></label></>}
      {habit && <div className="reminder-row pause-row"><div><strong>{active ? 'Ritual is active' : 'Ritual is paused'}</strong><span>Pausing keeps its history intact.</span></div><button type="button" className={`switch ${active ? 'on' : ''}`} onClick={() => setActive(!active)} aria-label="Toggle ritual status"><i /></button></div>}
      {error && <p className="form-error">{error}</p>}
      <div className="modal-footer">{habit ? <button type="button" className="delete-button" onClick={() => onDelete(habit.id)}>Remove ritual</button> : <span /> }<button type="submit" className="primary-button">{habit ? 'Save changes' : 'Add to my day'} <ArrowRight size={15} /></button></div>
    </form>
  </section></div>
}

export default App
