import { useCallback, useMemo, useState } from 'react'
import type { Entry, Food, Goals, Logs } from './types'
import { todayStr } from './lib/macros'
import {
  DEFAULT_GOALS,
  STORAGE_KEYS,
  migrateGoals,
  migrateLogs,
  useLocalStorage,
} from './lib/storage'
import { TodayPage } from './components/TodayPage'
import { GoalsPage } from './components/GoalsPage'
import { FoodsPage } from './components/FoodsPage'

type Tab = 'today' | 'goals' | 'foods'

const TABS: { key: Tab; label: string }[] = [
  { key: 'today', label: '기록' },
  { key: 'goals', label: '목표' },
  { key: 'foods', label: '내 음식' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('today')
  const [date, setDate] = useState(todayStr())
  const [goals, setGoals] = useLocalStorage<Goals>(STORAGE_KEYS.goals, DEFAULT_GOALS, migrateGoals)
  const [foods, setFoods] = useLocalStorage<Food[]>(STORAGE_KEYS.foods, [])
  const [logs, setLogs] = useLocalStorage<Logs>(STORAGE_KEYS.logs, {}, migrateLogs)

  const entries = logs[date] ?? []

  /** 끼니를 지우기 전에 '이미 몇 건 기록됐는지' 알려주려고 전체 기록을 센다. */
  const entryCountByMeal = useMemo(() => {
    const out: Record<string, number> = {}
    for (const dayEntries of Object.values(logs)) {
      for (const e of dayEntries) out[e.mealId] = (out[e.mealId] ?? 0) + 1
    }
    return out
  }, [logs])

  const addEntry = useCallback(
    (entry: Entry) => {
      setLogs((prev) => ({ ...prev, [date]: [...(prev[date] ?? []), entry] }))
    },
    [date, setLogs],
  )

  const deleteEntry = useCallback(
    (id: string) => {
      setLogs((prev) => ({ ...prev, [date]: (prev[date] ?? []).filter((e) => e.id !== id) }))
    },
    [date, setLogs],
  )

  /** 저장한 음식을 그대로 돌려줘서 부르는 쪽이 바로 이어서 쓸 수 있게 한다. */
  const saveFood = useCallback(
    (food: Food) => {
      setFoods((prev) => [food, ...prev])
      return food
    },
    [setFoods],
  )

  const updateFood = useCallback(
    (food: Food) => setFoods((prev) => prev.map((f) => (f.id === food.id ? food : f))),
    [setFoods],
  )

  const deleteFood = useCallback(
    (id: string) => setFoods((prev) => prev.filter((f) => f.id !== id)),
    [setFoods],
  )

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="wordmark">끼니 계산기</h1>
        <span className="topbar-meta">하루 {goals.total.kcal.toLocaleString('ko-KR')} kcal</span>
      </header>

      <main>
        {tab === 'today' && (
          <TodayPage
            date={date}
            setDate={setDate}
            goals={goals}
            entries={entries}
            foods={foods}
            onAddEntry={addEntry}
            onDeleteEntry={deleteEntry}
            onSaveFood={saveFood}
          />
        )}
        {tab === 'goals' && (
          <GoalsPage goals={goals} setGoals={setGoals} entryCountByMeal={entryCountByMeal} />
        )}
        {tab === 'foods' && (
          <FoodsPage
            foods={foods}
            onSaveFood={saveFood}
            onUpdateFood={updateFood}
            onDeleteFood={deleteFood}
          />
        )}
      </main>

      <nav className="tabbar" aria-label="화면 이동">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={tab === t.key ? 'active' : ''}
            aria-current={tab === t.key ? 'page' : undefined}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
