import type { Goals, Macros, MealGoal } from '../types'
import {
  MACRO_KEYS,
  MACRO_LABEL,
  MACRO_UNIT,
  ZERO,
  fmt,
  kcalFromMacros,
  round,
  subtract,
  totalOfMeals,
  uid,
} from '../lib/macros'
import { MacroFields } from './ui'

/** 새 끼니 기본 이름 — 간식이 없으면 간식부터, 있으면 번호를 붙인다. */
function nextMealName(meals: MealGoal[]): string {
  if (!meals.some((m) => m.name === '간식')) return '간식'
  let n = meals.length + 1
  while (meals.some((m) => m.name === `끼니 ${n}`)) n += 1
  return `끼니 ${n}`
}

export function GoalsPage({
  goals,
  setGoals,
  entryCountByMeal,
}: {
  goals: Goals
  setGoals: (updater: (g: Goals) => Goals) => void
  entryCountByMeal: Record<string, number>
}) {
  const assigned = totalOfMeals(goals)
  const remaining = subtract(goals.total, assigned)
  const checkKcal = kcalFromMacros(goals.total)
  const kcalGap = goals.total.kcal - checkKcal

  const setTotal = (m: Macros) => setGoals((g) => ({ ...g, total: m }))

  const patchMeal = (id: string, patch: Partial<MealGoal>) =>
    setGoals((g) => ({
      ...g,
      meals: g.meals.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }))

  const addMeal = () =>
    setGoals((g) => ({
      ...g,
      meals: [...g.meals, { id: uid(), name: nextMealName(g.meals), target: { ...ZERO } }],
    }))

  const removeMeal = (id: string) =>
    setGoals((g) => ({ ...g, meals: g.meals.filter((m) => m.id !== id) }))

  const moveMeal = (index: number, delta: number) =>
    setGoals((g) => {
      const next = [...g.meals]
      const to = index + delta
      if (to < 0 || to >= next.length) return g
      ;[next[index], next[to]] = [next[to], next[index]]
      return { ...g, meals: next }
    })

  /** 총 목표를 끼니 수대로 균등하게 나눈다. 나머지는 마지막 끼니가 받아서 합이 딱 맞는다. */
  const splitEvenly = () =>
    setGoals((g) => {
      const n = g.meals.length
      if (!n) return g
      return {
        ...g,
        meals: g.meals.map((m, i) => {
          const target = {} as Macros
          for (const k of MACRO_KEYS) {
            const each = round(g.total[k] / n, k)
            target[k] = i === n - 1 ? round(g.total[k] - each * (n - 1), k) : each
          }
          return { ...m, target }
        }),
      }
    })

  /** 아직 배분되지 않은 양을 이 끼니에 몰아준다. */
  const fillRemaining = (id: string) =>
    setGoals((g) => {
      const left = subtract(g.total, totalOfMeals(g))
      return {
        ...g,
        meals: g.meals.map((m) => {
          if (m.id !== id) return m
          const target = {} as Macros
          for (const k of MACRO_KEYS) target[k] = Math.max(0, round(m.target[k] + left[k], k))
          return { ...m, target }
        }),
      }
    })

  return (
    <div className="page">
      <section className="card">
        <header className="card-head">
          <h2>하루 총 목표</h2>
          <p className="muted">먼저 하루에 먹을 총량을 정합니다.</p>
        </header>
        <MacroFields value={goals.total} onChange={setTotal} idPrefix="total" />
        <div className={`note ${Math.abs(kcalGap) > 50 ? 'warn' : ''}`}>
          탄단지를 열량으로 환산하면 <strong>{fmt(checkKcal, 'kcal')} kcal</strong> (탄·단 4kcal/g,
          지방 9kcal/g).
          {Math.abs(kcalGap) <= 50
            ? ' 입력한 총 칼로리와 잘 맞습니다.'
            : ` 입력한 총 칼로리와 ${fmt(Math.abs(kcalGap), 'kcal')} kcal 차이가 납니다.`}
        </div>
      </section>

      <section className="card">
        <header className="card-head row">
          <div>
            <h2>끼니별 목표 ({goals.meals.length}끼)</h2>
            <p className="muted">각 끼니에 얼마씩 먹을지 직접 입력합니다.</p>
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={splitEvenly}
            disabled={!goals.meals.length}
          >
            균등 배분
          </button>
        </header>

        <div className="balance">
          <h3>총 목표 대비 배분 현황</h3>
          <div className="balance-grid">
            {MACRO_KEYS.map((k) => {
              const left = round(remaining[k], k)
              const state = left === 0 ? 'ok' : left > 0 ? 'under' : 'over'
              return (
                <div key={k} className={`balance-cell ${state}`}>
                  <span className="balance-name">{MACRO_LABEL[k]}</span>
                  <span className="balance-num">
                    {fmt(assigned[k], k)} / {fmt(goals.total[k], k)} {MACRO_UNIT[k]}
                  </span>
                  <span className="balance-tag">
                    {state === 'ok'
                      ? '딱 맞음'
                      : state === 'under'
                        ? `${fmt(left, k)} 남음`
                        : `${fmt(-left, k)} 초과`}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="meal-goal-list">
          {goals.meals.map((meal, i) => (
            <div key={meal.id} className="meal-goal">
              <div className="meal-goal-head">
                <input
                  className="text-input meal-name"
                  value={meal.name}
                  onChange={(e) => patchMeal(meal.id, { name: e.target.value })}
                  placeholder={`끼니 ${i + 1}`}
                  aria-label={`${i + 1}번째 끼니 이름`}
                />
                <div className="meal-goal-tools">
                  <button
                    type="button"
                    className="btn icon"
                    onClick={() => moveMeal(i, -1)}
                    disabled={i === 0}
                    aria-label="위로"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn icon"
                    onClick={() => moveMeal(i, 1)}
                    disabled={i === goals.meals.length - 1}
                    aria-label="아래로"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn icon danger"
                    disabled={goals.meals.length <= 1}
                    onClick={() => {
                      const count = entryCountByMeal[meal.id] ?? 0
                      const warning = count
                        ? `'${meal.name}'을(를) 지울까요?\n이미 기록된 ${count}건은 지워지지 않고 기록 화면의 '기타'로 내려갑니다.`
                        : `'${meal.name}'을(를) 지울까요?`
                      if (confirm(warning)) removeMeal(meal.id)
                    }}
                    aria-label={`${meal.name} 삭제`}
                  >
                    ✕
                  </button>
                </div>
              </div>

              <MacroFields
                value={meal.target}
                onChange={(target) => patchMeal(meal.id, { target })}
                idPrefix={`goal-${meal.id}`}
              />

              <button
                type="button"
                className="btn ghost tiny self-start"
                onClick={() => fillRemaining(meal.id)}
                title="아직 배분되지 않은 양을 이 끼니에 더합니다"
              >
                남은 양 채우기
              </button>
            </div>
          ))}
        </div>

        <button type="button" className="btn wide dashed" onClick={addMeal}>
          + 끼니 추가
        </button>
      </section>
    </div>
  )
}
