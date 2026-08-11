import { useMemo, useRef, useState } from 'react'
import type { Food, Macros, Unit } from '../types'
import { ZERO, fmt, roundAll, uid } from '../lib/macros'
import { clearSearchCache, getCachedQueries } from '../lib/foodSearch'
import {
  clearGoogleCache,
  getGoogleCachedCount,
  getGoogleConfig,
  setGoogleConfig,
} from '../lib/googleSearch'
import { exportAll, importAll } from '../lib/storage'
import { MacroFields, NumberField } from './ui'

const UNITS: Unit[] = ['g', 'ml', '인분']

export function FoodsPage({
  foods,
  onSaveFood,
  onUpdateFood,
  onDeleteFood,
}: {
  foods: Food[]
  onSaveFood: (food: Food) => Food
  onUpdateFood: (food: Food) => void
  onDeleteFood: (id: string) => void
}) {
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = needle
      ? foods.filter((f) => `${f.name} ${f.brand || ''}`.toLowerCase().includes(needle))
      : foods
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [foods, q])

  return (
    <div className="page">
      <section className="card">
        <header className="card-head row">
          <div>
            <h2>내 음식 ({foods.length})</h2>
            <p className="muted">
              기준량 대비 영양성분을 저장해 둡니다. 기록할 때 먹은 양만 넣으면 자동으로 계산됩니다.
            </p>
          </div>
          <button
            type="button"
            className="btn primary small"
            onClick={() => setCreating((v) => !v)}
          >
            {creating ? '취소' : '+ 새 음식'}
          </button>
        </header>

        {creating && (
          <FoodForm
            onSubmit={(food) => {
              onSaveFood(food)
              setCreating(false)
            }}
            onCancel={() => setCreating(false)}
          />
        )}

        {foods.length > 0 && (
          <input
            className="search-input"
            placeholder="이름으로 찾기"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        )}

        <ul className="food-list">
          {filtered.map((f) =>
            editing === f.id ? (
              <li key={f.id} className="editing">
                <FoodForm
                  initial={f}
                  onSubmit={(next) => {
                    onUpdateFood({ ...next, id: f.id, createdAt: f.createdAt })
                    setEditing(null)
                  }}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={f.id}>
                <div className="food-main">
                  <span className="food-name">
                    {f.name}
                    {f.brand && <em className="pick-brand">{f.brand}</em>}
                    {f.source === 'web' && <span className="tag">웹</span>}
                  </span>
                  <span className="food-sub">
                    {f.per}
                    {f.unit} 기준 · {fmt(f.macros.kcal, 'kcal')}kcal · 탄{' '}
                    {fmt(f.macros.carb, 'carb')}g · 단 {fmt(f.macros.protein, 'protein')}g · 지{' '}
                    {fmt(f.macros.fat, 'fat')}g
                  </span>
                </div>
                <button type="button" className="btn ghost tiny" onClick={() => setEditing(f.id)}>
                  수정
                </button>
                <button
                  type="button"
                  className="btn icon danger"
                  onClick={() => {
                    if (confirm(`'${f.name}'을(를) 삭제할까요? 지난 기록은 그대로 남습니다.`)) {
                      onDeleteFood(f.id)
                    }
                  }}
                  aria-label={`${f.name} 삭제`}
                >
                  ✕
                </button>
              </li>
            ),
          )}
          {!filtered.length && (
            <li className="empty">
              {foods.length ? '일치하는 음식이 없습니다.' : '저장된 음식이 없습니다.'}
            </li>
          )}
        </ul>
      </section>

      <GoogleCard />
      <DataCard />
    </div>
  )
}

function GoogleCard() {
  const saved = getGoogleConfig()
  const [apiKey, setApiKey] = useState(saved?.apiKey ?? '')
  const [cx, setCx] = useState(saved?.cx ?? '')
  const [msg, setMsg] = useState<string | null>(null)
  const cachedCount = getGoogleCachedCount()

  return (
    <section className="card">
      <header className="card-head">
        <h2>구글 검색 연동 {saved && <span className="tag">연결됨</span>}</h2>
        <p className="muted">
          키를 넣으면 음식 추가 화면에서 "○○ 칼로리 / 탄수화물 / 단백질 / 지방"을 항목별로 검색해
          결과와 추출값을 바로 보여줍니다. 키가 없어도 새 탭으로 검색하는 건 그대로 됩니다.
        </p>
      </header>

      <div className="row-2">
        <label className="field">
          <span className="field-label">API 키</span>
          <input
            className="text-input"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIza..."
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span className="field-label">검색엔진 ID (cx)</span>
          <input
            className="text-input"
            value={cx}
            onChange={(e) => setCx(e.target.value)}
            placeholder="a1b2c3d4e5f6g7h8i"
            autoComplete="off"
          />
        </label>
      </div>

      <div className="form-actions left">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            setGoogleConfig({ apiKey, cx })
            setMsg(apiKey.trim() && cx.trim() ? '저장했습니다.' : '설정을 지웠습니다.')
          }}
        >
          저장
        </button>
        {saved && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setGoogleConfig(null)
              setApiKey('')
              setCx('')
              setMsg('연동을 해제했습니다.')
            }}
          >
            연동 해제
          </button>
        )}
        {cachedCount > 0 && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              clearGoogleCache()
              setMsg('저장된 구글 검색 결과를 지웠습니다.')
            }}
          >
            구글 캐시 비우기 ({cachedCount}건)
          </button>
        )}
      </div>
      {msg && <div className="note small">{msg}</div>}

      <p className="fineprint">
        키 발급: <b>console.cloud.google.com</b> 에서 Custom Search API 를 켜고 API 키를 만든 뒤,{' '}
        <b>programmablesearchengine.google.com</b> 에서 검색엔진을 만들어 "전체 웹 검색"을 켜고
        검색엔진 ID를 복사하세요. 무료 한도는 하루 100회이고, 음식 하나를 검색할 때 항목별로 5회를
        씁니다(같은 검색어는 30일간 저장돼 재사용됩니다). 키는 이 브라우저에만 저장됩니다.
      </p>
    </section>
  )
}

function FoodForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial?: Food
  onSubmit: (food: Food) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [brand, setBrand] = useState(initial?.brand ?? '')
  const [per, setPer] = useState(initial?.per ?? 100)
  const [unit, setUnit] = useState<Unit>(initial?.unit ?? 'g')
  const [macros, setMacros] = useState<Macros>(initial?.macros ?? { ...ZERO })

  const valid = name.trim().length > 0 && per > 0

  return (
    <form
      className="food-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        onSubmit({
          id: initial?.id ?? uid(),
          name: name.trim(),
          brand: brand.trim() || undefined,
          per,
          unit,
          macros: roundAll(macros),
          source: initial?.source ?? 'manual',
          createdAt: initial?.createdAt ?? new Date().toISOString(),
        })
      }}
    >
      <div className="row-2">
        <label className="field">
          <span className="field-label">이름</span>
          <input
            className="text-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 닭가슴살"
            autoFocus
          />
        </label>
        <label className="field">
          <span className="field-label">브랜드 (선택)</span>
          <input
            className="text-input"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
          />
        </label>
      </div>

      <div className="row-2">
        <label className="field">
          <span className="field-label">기준량</span>
          <NumberField value={per} onChange={setPer} step={10} min={0} />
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

      <p className="muted small">
        기준량 {per}
        {unit} 당 영양성분을 입력하세요.
      </p>
      <MacroFields value={macros} onChange={setMacros} idPrefix={`food-${initial?.id ?? 'new'}`} />

      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="btn primary" disabled={!valid}>
          저장
        </button>
      </div>
    </form>
  )
}

function DataCard() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const cachedCount = getCachedQueries().length

  const download = () => {
    const blob = new Blob([exportAll()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `meal-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="card">
      <header className="card-head">
        <h2>데이터</h2>
        <p className="muted">모든 기록은 이 브라우저에만 저장됩니다. 백업을 받아두면 안전합니다.</p>
      </header>

      <div className="form-actions left">
        <button type="button" className="btn ghost" onClick={download}>
          백업 내보내기
        </button>
        <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>
          백업 불러오기
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            try {
              importAll(await file.text())
              location.reload()
            } catch (err) {
              setMsg(err instanceof Error ? err.message : '불러오기에 실패했습니다.')
            } finally {
              e.target.value = ''
            }
          }}
        />
        {cachedCount > 0 && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              clearSearchCache()
              setMsg('저장된 웹 검색 결과를 지웠습니다.')
            }}
          >
            웹 검색 캐시 비우기 ({cachedCount}건)
          </button>
        )}
      </div>
      {msg && <div className="note small">{msg}</div>}
    </section>
  )
}
