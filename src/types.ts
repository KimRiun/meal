/** 칼로리(kcal)와 탄단지(g) 한 묶음. 앱 전체가 이 모양으로만 계산한다. */
export interface Macros {
  kcal: number
  carb: number
  protein: number
  fat: number
}

export type MacroKey = keyof Macros

/** 끼니 하나. 개수와 이름은 사용자가 정한다 (기본은 아침/점심/저녁 3개). */
export interface MealGoal {
  id: string
  name: string
  target: Macros
}

export interface Goals {
  /** 하루 총 목표 */
  total: Macros
  /** 끼니 목록 — 화면에 보이는 순서 그대로 */
  meals: MealGoal[]
}

export type Unit = 'g' | 'ml' | '인분'

/** 내 음식 DB에 저장되는 항목. macros 는 `per` `unit` 기준량에 대한 값이다. */
export interface Food {
  id: string
  name: string
  brand?: string
  per: number
  unit: Unit
  macros: Macros
  source: 'manual' | 'web'
  createdAt: string
}

/** 하루치 기록 한 줄. 기록 시점의 영양값을 그대로 박아둬서 나중에 음식을 수정해도 과거 기록은 안 바뀐다. */
export interface Entry {
  id: string
  mealId: string
  name: string
  amount: number
  unit: Unit
  /** 실제 섭취량 기준으로 계산이 끝난 값 */
  macros: Macros
  foodId?: string
}

/** 날짜(YYYY-MM-DD) → 그날의 기록들 */
export type Logs = Record<string, Entry[]>
