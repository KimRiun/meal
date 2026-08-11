import { useState } from 'react'
import type { MacroKey, Macros, MealGoal } from '../types'
import { MACRO_KEYS, MACRO_LABEL, MACRO_UNIT, ZERO, fmt, round } from '../lib/macros'

/** 숫자 입력칸. 타이핑 중에는 문자열 초안을 그대로 두고, 값이 확정될 때만 숫자로 바꾼다. */
export function NumberField({
  value,
  onChange,
  suffix,
  placeholder,
  step = 1,
  min = 0,
  id,
}: {
  value: number
  onChange: (n: number) => void
  suffix?: string
  placeholder?: string
  step?: number
  min?: number
  id?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <div className="numfield">
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        placeholder={placeholder}
        value={draft ?? String(value)}
        onChange={(e) => {
          setDraft(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value !== '' && Number.isFinite(n)) onChange(Math.max(min, n))
          else if (e.target.value === '') onChange(0)
        }}
        onBlur={() => setDraft(null)}
      />
      {suffix && <span className="numfield-suffix">{suffix}</span>}
    </div>
  )
}

/** 칼로리·탄·단·지 네 칸 묶음 */
export function MacroFields({
  value,
  onChange,
  idPrefix,
}: {
  value: Macros
  onChange: (m: Macros) => void
  idPrefix: string
}) {
  return (
    <div className="macro-fields">
      {MACRO_KEYS.map((k) => (
        <label key={k} className="field">
          <span className="field-label">{MACRO_LABEL[k]}</span>
          <NumberField
            id={`${idPrefix}-${k}`}
            value={value[k]}
            onChange={(n) => onChange({ ...value, [k]: n })}
            suffix={MACRO_UNIT[k]}
            step={k === 'kcal' ? 10 : 1}
          />
        </label>
      ))}
    </div>
  )
}

function pct(eaten: number, goal: number): number {
  if (goal <= 0) return eaten > 0 ? 100 : 0
  return (eaten / goal) * 100
}

/**
 * 목표 대비 섭취량 막대. 이 앱이 답해야 하는 질문은 "얼마 남았나"라서
 * 남은 양을 오른쪽 위에 크게 두고, 먹은 양/목표는 눈금 아래 작게 적는다.
 */
export function MacroBar({
  macroKey,
  eaten,
  goal,
  compact = false,
  showHead = true,
}: {
  macroKey: MacroKey
  eaten: number
  goal: number
  compact?: boolean
  /** 끼니 카드처럼 남은 양을 이미 위에 적어 둔 자리에서는 머리글을 끈다. */
  showHead?: boolean
}) {
  const ratio = pct(eaten, goal)
  const over = eaten > goal
  const left = round(goal - eaten, macroKey)
  const unit = MACRO_UNIT[macroKey]

  return (
    <div className="bar-row">
      {showHead && (
      <div className="bar-head">
        <span className="bar-name" data-macro={macroKey}>
          {MACRO_LABEL[macroKey]}
        </span>
        <span className={`bar-left ${over ? 'over' : ''}`}>
          {goal <= 0 ? (
            '목표 없음'
          ) : (
            <>
              <strong>{fmt(over ? -left : left, macroKey)}</strong> {unit}{' '}
              {over ? '초과' : '남음'}
            </>
          )}
        </span>
      </div>
      )}
      <div className="bar-track">
        <div
          className={`bar-fill ${over ? 'over' : ''}`}
          data-macro={macroKey}
          style={{ width: `${Math.min(100, ratio)}%` }}
        />
      </div>
      {!compact && (
        <div className="bar-foot">
          <span>
            {fmt(eaten, macroKey)} / {fmt(goal, macroKey)} {unit}
          </span>
          <span>{goal > 0 ? `${Math.round(ratio)}%` : ''}</span>
        </div>
      )}
    </div>
  )
}

export function MacroBarGroup({
  eaten,
  goal,
  keys = MACRO_KEYS,
  compact,
}: {
  eaten: Macros
  goal: Macros
  keys?: MacroKey[]
  compact?: boolean
}) {
  return (
    <div className="bar-group">
      {keys.map((k) => (
        <MacroBar key={k} macroKey={k} eaten={eaten[k]} goal={goal[k]} compact={compact} />
      ))}
    </div>
  )
}

/** 끼니 카드용 탄단지 한 줄. 막대 세 개를 놓기엔 좁은 자리에 쓴다. */
export function MacroLine({ eaten, goal }: { eaten: Macros; goal: Macros }) {
  return (
    <div className="macro-line">
      {(['carb', 'protein', 'fat'] as MacroKey[]).map((k) => (
        <span key={k}>
          <i data-macro={k}>{MACRO_LABEL[k].slice(0, 1)}</i> {fmt(eaten[k], k)}/{fmt(goal[k], k)}
          {MACRO_UNIT[k]}
        </span>
      ))}
    </div>
  )
}

/**
 * 끼니 배분 띠 — 하루 총 칼로리를 가로 한 줄로 놓고, 끼니 목표 비율대로 칸을 나눈다.
 * 칸이 채워진 만큼이 먹은 양이고, 아직 어느 끼니에도 나누지 않은 몫은 빗금으로 남는다.
 */
export function DayStrip({
  meals,
  eatenByMealId,
  totalKcal,
}: {
  meals: MealGoal[]
  eatenByMealId: Record<string, Macros>
  totalKcal: number
}) {
  const targets = meals.map((m) => Math.max(0, m.target.kcal))
  const assigned = targets.reduce((a, b) => a + b, 0)
  const unassigned = Math.max(0, round(totalKcal - assigned, 'kcal'))

  if (assigned + unassigned <= 0) return null

  const widths = [...targets, ...(unassigned > 0 ? [unassigned] : [])]
  const columns = widths.map((w) => `minmax(9px, ${Math.max(w, 0.001)}fr)`).join(' ')

  return (
    <>
      <div className="daystrip" style={{ gridTemplateColumns: columns }}>
        {meals.map((meal, i) => {
          const eaten = (eatenByMealId[meal.id] ?? ZERO).kcal
          const target = targets[i]
          const over = eaten > target
          return (
            <div className="ds-cell" key={meal.id} style={{ gridColumn: i + 1, gridRow: 1 }}>
              <div
                className={`ds-track ${over ? 'over' : ''}`}
                role="img"
                aria-label={`${meal.name} ${fmt(eaten, 'kcal')} / ${fmt(target, 'kcal')} kcal`}
              >
                <div
                  className="ds-fill"
                  style={{ width: `${Math.min(100, pct(eaten, target))}%` }}
                />
              </div>
            </div>
          )
        })}

        {unassigned > 0 && (
          <div className="ds-cell" style={{ gridColumn: widths.length, gridRow: 1 }}>
            <div
              className="ds-track unassigned"
              role="img"
              aria-label={`끼니에 나누지 않은 몫 ${fmt(unassigned, 'kcal')} kcal`}
            />
          </div>
        )}

        {meals.map((meal, i) => {
          const eaten = (eatenByMealId[meal.id] ?? ZERO).kcal
          return (
            <div
              className={`ds-label ${eaten > 0 ? 'done' : ''}`}
              key={meal.id}
              style={{ gridColumn: i + 1, gridRow: 2 }}
            >
              {meal.name}
            </div>
          )
        })}
        {unassigned > 0 && (
          <div className="ds-label" style={{ gridColumn: widths.length, gridRow: 2 }}>
            미배분
          </div>
        )}
      </div>

      {unassigned > 0 && (
        <p className="ds-legend">
          빗금 {fmt(unassigned, 'kcal')} kcal 는 아직 끼니에 나누지 않았습니다.
        </p>
      )}
    </>
  )
}
