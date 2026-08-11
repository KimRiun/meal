import { useEffect, useMemo, useState } from 'react'
import type { Entry, Food, Macros, MealGoal, Unit } from '../types'
import {
  MACRO_KEYS,
  MACRO_LABEL,
  MACRO_UNIT,
  ZERO,
  fmt,
  roundAll,
  scale,
  uid,
} from '../lib/macros'
import { hitToFood, searchFood, type SearchHit } from '../lib/foodSearch'
import {
  ASPECTS,
  getGoogleConfig,
  googleSearchUrl,
  searchGoogle,
  type GoogleResult,
} from '../lib/googleSearch'
import { MacroFields, NumberField } from './ui'

type Tab = 'mine' | 'search' | 'manual'

/** 구글 결과에서 넘겨받아 직접 입력 폼을 미리 채우는 값 */
export interface Draft {
  name: string
  macros?: Partial<Macros>
}

const UNITS: Unit[] = ['g', 'ml', '인분']

export function AddEntryDialog({
  meal,
  foods,
  onSaveFood,
  onAddEntry,
  onClose,
}: {
  meal: MealGoal
  foods: Food[]
  onSaveFood: (food: Food) => Food
  onAddEntry: (entry: Entry) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<Tab>(foods.length ? 'mine' : 'search')
  const [picked, setPicked] = useState<Food | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true">
        <header className="dialog-head">
          <h2>{meal.name}에 추가</h2>
          <button type="button" className="btn icon" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </header>

        {picked ? (
          <AmountStep
            food={picked}
            meal={meal}
            onBack={() => setPicked(null)}
            onAdd={(entry) => {
              onAddEntry(entry)
              onClose()
            }}
          />
        ) : (
          <>
            <nav className="tabs sub">
              <button
                className={tab === 'mine' ? 'active' : ''}
                onClick={() => setTab('mine')}
                type="button"
              >
                내 음식 ({foods.length})
              </button>
              <button
                className={tab === 'search' ? 'active' : ''}
                onClick={() => setTab('search')}
                type="button"
              >
                웹 검색
              </button>
              <button
                className={tab === 'manual' ? 'active' : ''}
                onClick={() => setTab('manual')}
                type="button"
              >
                직접 입력
              </button>
            </nav>

            <div className="dialog-body">
              {tab === 'mine' && <MyFoodPicker foods={foods} onPick={setPicked} />}
              {tab === 'search' && (
                <WebSearchPicker
                  onPick={(hit) => {
                    // 웹에서 찾은 음식은 고르는 즉시 내 음식 DB 에 들어간다.
                    const existing = foods.find(
                      (f) => f.name === hit.name && (f.brand || '') === (hit.brand || ''),
                    )
                    setPicked(existing ?? onSaveFood(hitToFood(hit)))
                  }}
                  onUseDraft={(d) => {
                    setDraft(d)
                    setTab('manual')
                  }}
                />
              )}
              {tab === 'manual' && (
                <ManualForm
                  key={draft?.name ?? 'blank'}
                  meal={meal}
                  draft={draft}
                  onSaveFood={onSaveFood}
                  onAdd={(entry) => {
                    onAddEntry(entry)
                    onClose()
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/* ── 내 음식 고르기 ─────────────────────────────────────── */

function MyFoodPicker({ foods, onPick }: { foods: Food[]; onPick: (f: Food) => void }) {
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = needle
      ? foods.filter((f) =>
          `${f.name} ${f.brand || ''}`.toLowerCase().includes(needle),
        )
      : foods
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [foods, q])

  if (!foods.length) {
    return (
      <p className="empty">
        저장된 음식이 아직 없습니다. <b>웹 검색</b>이나 <b>직접 입력</b>으로 추가하면 여기에
        쌓입니다.
      </p>
    )
  }

  return (
    <>
      <input
        className="search-input"
        placeholder="내 음식 검색"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      <ul className="pick-list">
        {filtered.map((f) => (
          <li key={f.id}>
            <button type="button" className="pick" onClick={() => onPick(f)}>
              <span className="pick-name">
                {f.name}
                {f.brand && <em className="pick-brand">{f.brand}</em>}
              </span>
              <span className="pick-macros">
                {f.per}
                {f.unit} · {fmt(f.macros.kcal, 'kcal')}kcal · 탄 {fmt(f.macros.carb, 'carb')} · 단{' '}
                {fmt(f.macros.protein, 'protein')} · 지 {fmt(f.macros.fat, 'fat')}
              </span>
            </button>
          </li>
        ))}
        {!filtered.length && <li className="empty">일치하는 음식이 없습니다.</li>}
      </ul>
    </>
  )
}

/* ── 웹 검색 ────────────────────────────────────────────── */

function WebSearchPicker({
  onPick,
  onUseDraft,
}: {
  onPick: (hit: SearchHit) => void
  onUseDraft: (draft: Draft) => void
}) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fromCache, setFromCache] = useState(false)
  const [searched, setSearched] = useState('')

  const run = async (force = false) => {
    if (!q.trim()) return
    setLoading(true)
    setError(null)
    setSearched(q.trim())
    try {
      const result = await searchFood(q, force)
      setHits(result.hits)
      setFromCache(result.fromCache)
    } catch (err) {
      setError(err instanceof Error ? err.message : '검색에 실패했습니다.')
      setHits(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault()
          void run()
        }}
      >
        <input
          className="search-input"
          placeholder="음식 이름 검색 (예: 닭가슴살, greek yogurt)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <button type="submit" className="btn primary" disabled={loading || !q.trim()}>
          {loading ? '검색 중…' : '검색'}
        </button>
      </form>

      {fromCache && hits && (
        <div className="note small">
          저장해 둔 검색 결과입니다.{' '}
          <button type="button" className="linkish" onClick={() => void run(true)}>
            새로 검색
          </button>
        </div>
      )}
      {error && <div className="note warn">{error}</div>}

      {hits && (
        <ul className="pick-list">
          {hits.map((h) => (
            <li key={h.key}>
              <button type="button" className="pick" onClick={() => onPick(h)}>
                <span className="pick-name">
                  {h.name}
                  {h.brand && <em className="pick-brand">{h.brand}</em>}
                </span>
                <span className="pick-macros">
                  100{h.unit} 기준 · {fmt(h.macros.kcal, 'kcal')}kcal · 탄{' '}
                  {fmt(h.macros.carb, 'carb')} · 단 {fmt(h.macros.protein, 'protein')} · 지{' '}
                  {fmt(h.macros.fat, 'fat')}
                </span>
              </button>
            </li>
          ))}
          {!hits.length && <li className="empty">결과가 없습니다. 다른 이름으로 검색해 보세요.</li>}
        </ul>
      )}

      <p className="fineprint">
        Open Food Facts 공개 데이터베이스에서 찾습니다. 한 번 검색한 결과는 기기에 저장되어 다음부터는
        네트워크 없이 다시 뜹니다.
      </p>

      {searched && <GoogleSection food={searched} onUseDraft={onUseDraft} />}
    </>
  )
}

/* ── 구글 검색 결과 ─────────────────────────────────────── */

function GoogleSection({
  food,
  onUseDraft,
}: {
  food: string
  onUseDraft: (draft: Draft) => void
}) {
  const [result, setResult] = useState<GoogleResult | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const configured = getGoogleConfig() !== null

  useEffect(() => {
    // 검색어가 바뀌면 이전 결과는 버린다.
    setResult(null)
    setOpen(null)
    setError(null)
  }, [food])

  const run = async (force = false) => {
    setLoading(true)
    setError(null)
    try {
      setResult(await searchGoogle(food, force))
    } catch (err) {
      setError(err instanceof Error ? err.message : '구글 검색에 실패했습니다.')
    } finally {
      setLoading(false)
    }
  }

  const merged = result?.merged
  const found = merged ? MACRO_KEYS.filter((k) => merged[k] !== undefined).length : 0

  return (
    <div className="google-block">
      <div className="google-head">
        <h4>구글에서 찾기</h4>
        {configured && (
          <button
            type="button"
            className="btn ghost tiny"
            onClick={() => void run(!!result)}
            disabled={loading}
          >
            {loading ? '검색 중…' : result ? '다시 검색' : `'${food}' 항목별로 검색`}
          </button>
        )}
      </div>

      {/* 검색어를 항목별로 쪼개서 던진다. 키가 없어도 이 버튼들로 직접 열어볼 수 있다. */}
      <div className="quick-row">
        {ASPECTS.map((a) => (
          <a
            key={a.id}
            className="chip"
            href={googleSearchUrl(food, a)}
            target="_blank"
            rel="noreferrer noopener"
          >
            {food} {a.label} ↗
          </a>
        ))}
      </div>

      {error && <div className="note warn small">{error}</div>}

      {!configured && (
        <p className="fineprint">
          위 버튼은 구글 검색을 새 탭으로 엽니다. 결과를 앱 안에서 바로 보고 값까지 자동으로 채우려면{' '}
          <b>내 음식 → 데이터</b> 에서 구글 검색 API 키를 넣어 주세요.
        </p>
      )}

      {merged && (
        <div className="google-merged">
          <div className="preview">
            {MACRO_KEYS.map((k) => (
              <div key={k} className="preview-cell">
                <span className="preview-label">{MACRO_LABEL[k]}</span>
                <strong data-macro={k}>
                  {merged[k] !== undefined ? (
                    <>
                      {merged[k]}
                      <em>{MACRO_UNIT[k]}</em>
                    </>
                  ) : (
                    '—'
                  )}
                </strong>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="btn primary wide"
            disabled={!found}
            onClick={() => onUseDraft({ name: food, macros: merged })}
          >
            {found ? `찾은 ${found}개 값으로 직접 입력 채우기` : '찾은 값이 없습니다'}
          </button>
          <p className="fineprint">
            항목별 검색 결과에서 자동으로 뽑아낸 <b>추측값</b>입니다. 기준량(100g인지 1인분인지)이
            출처마다 달라서, 채운 뒤 반드시 확인하고 고쳐 주세요.
          </p>
        </div>
      )}

      {result?.results.map((r) => (
        <div key={r.aspect.id} className="google-aspect">
          <button
            type="button"
            className="google-aspect-head"
            onClick={() => setOpen(open === r.aspect.id ? null : r.aspect.id)}
          >
            <span>
              {open === r.aspect.id ? '▾' : '▸'} {r.query}
            </span>
            <span className="muted small">
              {r.error ? r.error : `${r.hits.length}건`}
            </span>
          </button>

          {open === r.aspect.id && (
            <ul className="pick-list">
              {r.hits.map((h) => (
                <li key={h.link}>
                  <div className="google-hit">
                    <a
                      className="google-title"
                      href={h.link}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      {h.title}
                    </a>
                    <span className="google-site">{h.site}</span>
                    <p className="google-snippet">{h.snippet}</p>
                    {h.guess && (
                      <div className="google-guess">
                        <span>
                          추출값:
                          {h.guess.kcal !== undefined && ` ${h.guess.kcal}kcal`}
                          {h.guess.carb !== undefined && ` · 탄 ${h.guess.carb}g`}
                          {h.guess.protein !== undefined && ` · 단 ${h.guess.protein}g`}
                          {h.guess.fat !== undefined && ` · 지 ${h.guess.fat}g`}
                        </span>
                        <button
                          type="button"
                          className="btn tiny"
                          onClick={() => onUseDraft({ name: food, macros: h.guess })}
                        >
                          이 값으로 채우기
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
              {!r.hits.length && <li className="empty">결과가 없습니다.</li>}
            </ul>
          )}
        </div>
      ))}

      <button
        type="button"
        className="btn ghost tiny self-start"
        onClick={() => onUseDraft({ name: food })}
      >
        '{food}' 이름으로 직접 입력하기 →
      </button>
    </div>
  )
}

/* ── 양 입력 ────────────────────────────────────────────── */

function AmountStep({
  food,
  meal,
  onBack,
  onAdd,
}: {
  food: Food
  meal: MealGoal
  onBack: () => void
  onAdd: (entry: Entry) => void
}) {
  const [amount, setAmount] = useState(food.per)
  const factor = food.per > 0 ? amount / food.per : 0
  const macros = roundAll(scale(food.macros, factor))

  const quickAmounts = food.unit === '인분' ? [0.5, 1, 1.5, 2] : [50, 100, 150, 200]

  return (
    <div className="dialog-body">
      <button type="button" className="btn ghost tiny back" onClick={onBack}>
        ← 다른 음식 고르기
      </button>

      <div className="picked">
        <h3>
          {food.name}
          {food.brand && <em className="pick-brand">{food.brand}</em>}
        </h3>
        <p className="muted">
          기준 {food.per}
          {food.unit} · {fmt(food.macros.kcal, 'kcal')}kcal · 탄 {fmt(food.macros.carb, 'carb')}g ·
          단 {fmt(food.macros.protein, 'protein')}g · 지 {fmt(food.macros.fat, 'fat')}g
        </p>
      </div>

      <label className="field">
        <span className="field-label">먹은 양</span>
        <NumberField
          value={amount}
          onChange={setAmount}
          suffix={food.unit}
          step={food.unit === '인분' ? 0.5 : 10}
        />
      </label>
      <div className="quick-row">
        {quickAmounts.map((a) => (
          <button key={a} type="button" className="chip" onClick={() => setAmount(a)}>
            {a}
            {food.unit}
          </button>
        ))}
      </div>

      <div className="preview">
        {MACRO_KEYS.map((k) => (
          <div key={k} className="preview-cell">
            <span className="preview-label">{MACRO_LABEL[k]}</span>
            <strong data-macro={k}>
              {fmt(macros[k], k)}
              <em>{MACRO_UNIT[k]}</em>
            </strong>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="btn primary wide"
        disabled={amount <= 0}
        onClick={() =>
          onAdd({
            id: uid(),
            mealId: meal.id,
            name: food.name,
            amount,
            unit: food.unit,
            macros,
            foodId: food.id,
          })
        }
      >
        기록에 추가
      </button>
    </div>
  )
}

/* ── 직접 입력 ──────────────────────────────────────────── */

function ManualForm({
  meal,
  draft,
  onSaveFood,
  onAdd,
}: {
  meal: MealGoal
  draft?: Draft | null
  onSaveFood: (food: Food) => Food
  onAdd: (entry: Entry) => void
}) {
  const [name, setName] = useState(draft?.name ?? '')
  const [amount, setAmount] = useState(100)
  const [unit, setUnit] = useState<Unit>('g')
  const [macros, setMacros] = useState<Macros>({ ...ZERO, ...(draft?.macros ?? {}) })
  const [save, setSave] = useState(true)

  const valid = name.trim().length > 0 && amount > 0

  const submit = () => {
    if (!valid) return
    let foodId: string | undefined
    if (save) {
      // 입력한 양이 그대로 기준량이 된다.
      foodId = onSaveFood({
        id: uid(),
        name: name.trim(),
        per: amount,
        unit,
        macros: roundAll(macros),
        source: 'manual',
        createdAt: new Date().toISOString(),
      }).id
    }
    onAdd({
      id: uid(),
      mealId: meal.id,
      name: name.trim(),
      amount,
      unit,
      macros: roundAll(macros),
      foodId,
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label className="field">
        <span className="field-label">음식 이름</span>
        <input
          className="text-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="예: 현미밥 한 공기"
          autoFocus
        />
      </label>

      <div className="row-2">
        <label className="field">
          <span className="field-label">먹은 양</span>
          <NumberField value={amount} onChange={setAmount} step={10} />
        </label>
        <label className="field">
          <span className="field-label">단위</span>
          <select
            className="text-input"
            value={unit}
            onChange={(e) => setUnit(e.target.value as Unit)}
          >
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="muted small">아래 값은 위에 적은 양만큼 먹었을 때의 영양성분입니다.</p>
      {draft?.macros && (
        <div className="note warn small">
          구글 검색 결과에서 자동으로 채운 추측값입니다. 어떤 양(100g인지 1인분인지) 기준인지 확인하고
          고쳐 주세요.
        </div>
      )}
      <MacroFields value={macros} onChange={setMacros} idPrefix="manual" />

      <label className="switch">
        <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
        <span>내 음식 DB에 저장해서 다음에도 쓰기</span>
      </label>

      <button type="submit" className="btn primary wide" disabled={!valid}>
        기록에 추가
      </button>
    </form>
  )
}
