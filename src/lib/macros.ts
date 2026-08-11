import type { Entry, Goals, MacroKey, Macros } from '../types'

export const ZERO: Macros = { kcal: 0, carb: 0, protein: 0, fat: 0 }

export const MACRO_KEYS: MacroKey[] = ['kcal', 'carb', 'protein', 'fat']

export const MACRO_LABEL: Record<MacroKey, string> = {
  kcal: '칼로리',
  carb: '탄수화물',
  protein: '단백질',
  fat: '지방',
}

export const MACRO_UNIT: Record<MacroKey, string> = {
  kcal: 'kcal',
  carb: 'g',
  protein: 'g',
  fat: 'g',
}

/** 1g 당 열량 — 목표 칼로리와 탄단지가 아귀가 맞는지 검산할 때 쓴다. */
export const KCAL_PER_GRAM = { carb: 4, protein: 4, fat: 9 } as const

export function add(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal + b.kcal,
    carb: a.carb + b.carb,
    protein: a.protein + b.protein,
    fat: a.fat + b.fat,
  }
}

export function subtract(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal - b.kcal,
    carb: a.carb - b.carb,
    protein: a.protein - b.protein,
    fat: a.fat - b.fat,
  }
}

export function scale(m: Macros, factor: number): Macros {
  return {
    kcal: m.kcal * factor,
    carb: m.carb * factor,
    protein: m.protein * factor,
    fat: m.fat * factor,
  }
}

export function sum(list: Macros[]): Macros {
  return list.reduce(add, ZERO)
}

/** 탄단지를 열량으로 환산한 값. 입력한 총 칼로리와 비교해서 오차를 보여준다. */
export function kcalFromMacros(m: Macros): number {
  return m.carb * KCAL_PER_GRAM.carb + m.protein * KCAL_PER_GRAM.protein + m.fat * KCAL_PER_GRAM.fat
}

/** 끼니별 목표를 전부 더한 값 — 총 목표와 얼마나 벌어졌는지 보는 데 쓴다. */
export function totalOfMeals(goals: Goals): Macros {
  return sum(goals.meals.map((m) => m.target))
}

/** 그날 기록을 끼니 id 별로 묶어 합계를 낸다. */
export function eatenByMeal(entries: Entry[]): Record<string, Macros> {
  const out: Record<string, Macros> = {}
  for (const e of entries) {
    out[e.mealId] = add(out[e.mealId] ?? ZERO, e.macros)
  }
  return out
}

/** 소수점이 지저분하지 않게: 칼로리는 정수, 탄단지는 소수 첫째 자리. */
export function round(value: number, key: MacroKey): number {
  const digits = key === 'kcal' ? 0 : 1
  const f = 10 ** digits
  return Math.round(value * f) / f
}

export function fmt(value: number, key: MacroKey): string {
  return round(value, key).toLocaleString('ko-KR')
}

export function roundAll(m: Macros): Macros {
  return {
    kcal: round(m.kcal, 'kcal'),
    carb: round(m.carb, 'carb'),
    protein: round(m.protein, 'protein'),
    fat: round(m.fat, 'fat'),
  }
}

export function isEmpty(m: Macros): boolean {
  return MACRO_KEYS.every((k) => !m[k])
}

export function todayStr(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function shiftDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  date.setDate(date.getDate() + days)
  return todayStr(date)
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

/** 좁은 화면 한 줄에 들어가게 — 올해면 연도는 뺀다. */
export function formatDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const today = todayStr()
  const suffix =
    dateStr === today ? ' · 오늘' : dateStr === shiftDate(today, -1) ? ' · 어제' : ''
  const year = y === Number(today.slice(0, 4)) ? '' : `${y}년 `
  return `${year}${m}월 ${d}일 (${WEEKDAYS[date.getDay()]})${suffix}`
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}
