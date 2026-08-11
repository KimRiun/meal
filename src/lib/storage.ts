import { useEffect, useState } from 'react'
import type { Entry, Goals, Logs, MealGoal } from '../types'
import { ZERO } from './macros'

export const STORAGE_KEYS = {
  goals: 'meal:goals:v1',
  foods: 'meal:foods:v1',
  logs: 'meal:logs:v1',
} as const

export const DEFAULT_GOALS: Goals = {
  total: { kcal: 2000, carb: 220, protein: 130, fat: 60 },
  meals: [
    { id: 'breakfast', name: '아침', target: { kcal: 500, carb: 55, protein: 33, fat: 15 } },
    { id: 'lunch', name: '점심', target: { kcal: 700, carb: 77, protein: 45, fat: 21 } },
    { id: 'dinner', name: '저녁', target: { kcal: 600, carb: 66, protein: 39, fat: 18 } },
  ],
}

/**
 * 예전 버전은 끼니가 아침/점심/저녁/간식 네 개로 고정이었다.
 * 그때 저장된 값을 새 목록 구조로 옮긴다. 끼니 id 는 그대로 써서 지난 기록이 붙어 있게 한다.
 */
const LEGACY_MEALS: { id: string; name: string }[] = [
  { id: 'breakfast', name: '아침' },
  { id: 'lunch', name: '점심' },
  { id: 'dinner', name: '저녁' },
  { id: 'snack', name: '간식' },
]

export function migrateGoals(raw: unknown): Goals {
  const g = raw as any
  if (!g || typeof g !== 'object') return DEFAULT_GOALS
  if (Array.isArray(g.meals)) return g as Goals
  if (!g.meals || typeof g.meals !== 'object') return DEFAULT_GOALS

  const meals: MealGoal[] = LEGACY_MEALS.filter(
    (m) => m.id !== 'snack' || g.useSnack || g.meals.snack,
  ).map((m) => ({ ...m, target: { ...ZERO, ...(g.meals[m.id] ?? {}) } }))

  return {
    total: { ...ZERO, ...(g.total ?? {}) },
    meals: meals.length ? meals : DEFAULT_GOALS.meals,
  }
}

export function migrateLogs(raw: unknown): Logs {
  const logs = raw as Record<string, any[]>
  if (!logs || typeof logs !== 'object') return {}
  const out: Logs = {}
  for (const [date, entries] of Object.entries(logs)) {
    if (!Array.isArray(entries)) continue
    out[date] = entries.map((e) => {
      // 예전 기록은 끼니를 `meal` 에 담고 있었다.
      const { meal, ...rest } = e as Entry & { meal?: string }
      return { ...rest, mealId: e.mealId ?? meal ?? 'breakfast' } as Entry
    })
  }
  return out
}

/** localStorage 에 붙어 있는 useState. 값이 바뀌면 바로 저장된다. */
export function useLocalStorage<T>(key: string, initial: T, migrate?: (raw: unknown) => T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw === null) return initial
      const parsed = JSON.parse(raw)
      return migrate ? migrate(parsed) : (parsed as T)
    } catch {
      return initial
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // 저장 공간이 꽉 찼거나 사생활 보호 모드 — 화면 동작은 그대로 둔다.
    }
  }, [key, value])

  return [value, setValue] as const
}

export function exportAll(): string {
  const data: Record<string, unknown> = {}
  for (const [name, key] of Object.entries(STORAGE_KEYS)) {
    const raw = localStorage.getItem(key)
    data[name] = raw ? JSON.parse(raw) : null
  }
  return JSON.stringify({ app: 'meal-macro-tracker', version: 1, data }, null, 2)
}

/** 내보낸 JSON 을 되돌린다. 형식이 안 맞으면 아무것도 건드리지 않는다. */
export function importAll(json: string): void {
  const parsed = JSON.parse(json)
  const data = parsed?.data
  if (!data || typeof data !== 'object') throw new Error('백업 파일 형식이 아닙니다.')
  for (const [name, key] of Object.entries(STORAGE_KEYS)) {
    if (data[name] != null) localStorage.setItem(key, JSON.stringify(data[name]))
  }
}
