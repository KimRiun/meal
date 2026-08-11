import { useState } from 'react'
import type { Entry, Food, Goals, MealGoal } from '../types'
import { eatenByMeal, fmt, formatDateLabel, shiftDate, sum, todayStr, ZERO } from '../lib/macros'
import { DayStrip, MacroBar, MacroBarGroup, MacroLine } from './ui'
import { AddEntryDialog } from './AddEntryDialog'

export function TodayPage({
  date,
  setDate,
  goals,
  entries,
  foods,
  onAddEntry,
  onDeleteEntry,
  onSaveFood,
}: {
  date: string
  setDate: (d: string) => void
  goals: Goals
  entries: Entry[]
  foods: Food[]
  onAddEntry: (entry: Entry) => void
  onDeleteEntry: (id: string) => void
  onSaveFood: (food: Food) => Food
}) {
  const [adding, setAdding] = useState<MealGoal | null>(null)
  const byMeal = eatenByMeal(entries)
  const eatenTotal = sum(entries.map((e) => e.macros))
  const leftKcal = goals.total.kcal - eatenTotal.kcal
  const over = leftKcal < 0

  // 끼니를 지운 뒤에도 그때 남긴 기록은 합계에 그대로 들어간다. 아래 '기타'에 모아 보여준다.
  const known = new Set(goals.meals.map((m) => m.id))
  const orphans = entries.filter((e) => !known.has(e.mealId))

  return (
    <div className="page">
      <div className="datebar">
        <button
          type="button"
          className="date-step"
          onClick={() => setDate(shiftDate(date, -1))}
          aria-label="하루 전"
        >
          ‹
        </button>
        {/* 날짜를 누르면 달력이 열린다 — 별도 아이콘 없이 글자 자체가 버튼 */}
        <label className="date-pick">
          <span className="datebar-label">{formatDateLabel(date)}</span>
          <input
            type="date"
            className="date-input"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="날짜 고르기"
          />
        </label>
        <button
          type="button"
          className="date-step"
          onClick={() => setDate(shiftDate(date, 1))}
          aria-label="하루 뒤"
        >
          ›
        </button>
      </div>

      <section className="hero">
        <p className="eyebrow">{over ? '초과한 열량' : '남은 열량'}</p>
        <p className={`hero-num ${over ? 'over' : ''}`}>
          {fmt(Math.abs(leftKcal), 'kcal')}
          <span className="hero-unit">kcal</span>
        </p>
        <p className="hero-sub">
          목표 {fmt(goals.total.kcal, 'kcal')} 중 {fmt(eatenTotal.kcal, 'kcal')} 먹음
          {entries.length > 0 && ` · 기록 ${entries.length}건`}
          {date !== todayStr() && (
            <>
              {' · '}
              <button type="button" className="linkish" onClick={() => setDate(todayStr())}>
                오늘로
              </button>
            </>
          )}
        </p>

        <DayStrip meals={goals.meals} eatenByMealId={byMeal} totalKcal={goals.total.kcal} />
      </section>

      <section className="card">
        <p className="eyebrow">하루 탄단지</p>
        <MacroBarGroup
          eaten={eatenTotal}
          goal={goals.total}
          keys={['carb', 'protein', 'fat']}
        />
      </section>

      {goals.meals.map((meal) => {
        const eaten = byMeal[meal.id] ?? ZERO
        const mealEntries = entries.filter((e) => e.mealId === meal.id)
        const mealLeft = meal.target.kcal - eaten.kcal
        const mealOver = mealLeft < 0

        return (
          <section className="meal" key={meal.id}>
            <header className="meal-head">
              <div className="meal-title">
                <h2>{meal.name}</h2>
                {mealEntries.length > 0 && (
                  <span className="meal-count">{mealEntries.length}건</span>
                )}
              </div>
              <span className={`meal-left ${mealOver ? 'over' : ''}`}>
                <b>{fmt(Math.abs(mealLeft), 'kcal')}</b>
                {mealOver ? 'kcal 초과' : 'kcal 남음'}
              </span>
            </header>

            <MacroBar
              macroKey="kcal"
              eaten={eaten.kcal}
              goal={meal.target.kcal}
              showHead={false}
            />
            <MacroLine eaten={eaten} goal={meal.target} />

            {mealEntries.length > 0 && (
              <EntryList entries={mealEntries} onDelete={onDeleteEntry} />
            )}

            <button type="button" className="add-row" onClick={() => setAdding(meal)}>
              <span aria-hidden="true">＋</span>
              {meal.name}에 음식 추가
            </button>
          </section>
        )
      })}

      {orphans.length > 0 && (
        <section className="meal">
          <header className="meal-head">
            <div className="meal-title">
              <h2>기타</h2>
              <span className="meal-count">{orphans.length}건</span>
            </div>
          </header>
          <p className="muted small">
            지금은 없는 끼니에 남은 기록입니다. 하루 합계에는 그대로 들어갑니다.
          </p>
          <EntryList entries={orphans} onDelete={onDeleteEntry} />
        </section>
      )}

      {adding && (
        <AddEntryDialog
          meal={adding}
          foods={foods}
          onSaveFood={onSaveFood}
          onAddEntry={onAddEntry}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  )
}

/** 먹은 것 목록 — 영수증처럼 이름과 열량 사이를 점선으로 잇는다. */
function EntryList({ entries, onDelete }: { entries: Entry[]; onDelete: (id: string) => void }) {
  return (
    <ul className="entry-list">
      {entries.map((e) => (
        <li key={e.id} className="entry-row">
          <span className="entry-name">{e.name}</span>
          <span className="entry-amount">
            {e.amount}
            {e.unit}
          </span>
          <span className="entry-leader" aria-hidden="true" />
          <span className="entry-kcal">{fmt(e.macros.kcal, 'kcal')}</span>
          <button
            type="button"
            className="entry-del"
            onClick={() => onDelete(e.id)}
            aria-label={`${e.name} 삭제`}
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
  )
}
