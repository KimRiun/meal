import type { MacroKey, Macros } from '../types'
import { MACRO_KEYS } from './macros'

/**
 * 구글 검색 결과.
 *
 * 구글은 검색 페이지를 브라우저에서 긁어오는 걸 막아 둬서(CORS + 이용약관), 방법이 둘뿐이다.
 *  1) Programmable Search Engine 의 JSON API — API 키와 검색엔진 ID(cx) 를 넣으면 앱 안에서 결과를 받아온다.
 *     하루 100회까지 무료.
 *  2) 키가 없으면 새 탭으로 구글 검색을 열어준다. 보고 온 값을 직접 입력 폼에 넣으면 된다.
 *
 * 검색어는 "제육볶음 칼로리", "제육볶음 탄수화물" 처럼 항목별로 쪼개서 던진다.
 * 한 번에 다 넣으면 스니펫에 숫자가 잘 안 딸려 나오기 때문이다.
 * 스니펫에서 뽑은 값은 어디까지나 추측이라 그대로 저장하지 않고 직접 입력 폼에 채워주기만 한다.
 */
const ENDPOINT = 'https://www.googleapis.com/customsearch/v1'
const CONFIG_KEY = 'meal:google:v1'
const CACHE_KEY = 'meal:googleCache:v1'
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30 // 30일

export interface Aspect {
  id: string
  /** 음식 이름 뒤에 붙는 검색어 */
  label: string
  /** 이 검색어로 알아내려는 값. 없으면(영양성분) 네 값을 한꺼번에 노린다. */
  macroKey?: MacroKey
}

export const ASPECTS: Aspect[] = [
  { id: 'kcal', label: '칼로리', macroKey: 'kcal' },
  { id: 'nutrition', label: '영양성분' },
  { id: 'carb', label: '탄수화물', macroKey: 'carb' },
  { id: 'protein', label: '단백질', macroKey: 'protein' },
  { id: 'fat', label: '지방', macroKey: 'fat' },
]

export function aspectQuery(food: string, aspect: Aspect): string {
  return `${food.trim()} ${aspect.label}`
}

export function googleSearchUrl(food: string, aspect?: Aspect): string {
  const q = aspect ? aspectQuery(food, aspect) : `${food.trim()} 칼로리 영양성분`
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`
}

/* ── 설정 ────────────────────────────────────────────────── */

export interface GoogleConfig {
  apiKey: string
  cx: string
}

export function getGoogleConfig(): GoogleConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    if (!raw) return null
    const cfg = JSON.parse(raw) as GoogleConfig
    return cfg.apiKey && cfg.cx ? cfg : null
  } catch {
    return null
  }
}

export function setGoogleConfig(cfg: GoogleConfig | null): void {
  if (cfg && cfg.apiKey.trim() && cfg.cx.trim()) {
    localStorage.setItem(
      CONFIG_KEY,
      JSON.stringify({ apiKey: cfg.apiKey.trim(), cx: cfg.cx.trim() }),
    )
  } else {
    localStorage.removeItem(CONFIG_KEY)
  }
}

/* ── 스니펫에서 영양성분 뽑아내기 ─────────────────────────── */

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`

function pick(text: string, patterns: RegExp[]): number | undefined {
  for (const re of patterns) {
    const m = re.exec(text)
    if (m) {
      const n = Number(m[1].replace(/,/g, ''))
      if (Number.isFinite(n) && n >= 0) return n
    }
  }
  return undefined
}

/** 항목 이름과 숫자 사이에 쉼표·구분자가 끼면 다른 항목의 숫자를 집어오게 되므로 건너뛰지 않는다. */
const GAP = String.raw`[^\d,;·|/]{0,10}?`

function gramsOf(labels: string): RegExp[] {
  return [
    // "단백질 31g" / "단백질: 31 g" / "단백질 약 31그램"
    new RegExp(String.raw`(?:${labels})${GAP}${NUMBER}\s*(?:g\b|그램)`, 'i'),
    // "31g의 단백질"
    new RegExp(String.raw`${NUMBER}\s*(?:g\b|그램)${GAP}(?:${labels})`, 'i'),
  ]
}

/**
 * 검색 스니펫에서 칼로리·탄단지를 추정한다. 확실한 값이 아니라 '초안'이고,
 * 하나도 못 찾으면 undefined 를 돌려준다.
 */
export function extractMacros(text: string): Partial<Macros> | undefined {
  const t = text.replace(/\s+/g, ' ')

  const kcal = pick(t, [
    // 숫자가 앞에 오는 쪽("165 calories")을 먼저 본다 — 뒤에 오는 쪽은 다른 항목 숫자를 물어오기 쉽다.
    new RegExp(String.raw`${NUMBER}\s*(?:kcal|칼로리|㎉|calories|cal\b)`, 'i'),
    new RegExp(String.raw`(?:칼로리|열량|calories)${GAP}${NUMBER}`, 'i'),
  ])
  const carb = pick(t, gramsOf('탄수화물|총 ?탄수화물|carbohydrates?|carbs'))
  const protein = pick(t, gramsOf('단백질|proteins?'))
  const fat = pick(t, gramsOf('지방|총 ?지방|fat'))

  const out: Partial<Macros> = {}
  if (kcal !== undefined) out.kcal = kcal
  if (carb !== undefined) out.carb = carb
  if (protein !== undefined) out.protein = protein
  if (fat !== undefined) out.fat = fat
  return Object.keys(out).length ? out : undefined
}

/* ── 검색 ────────────────────────────────────────────────── */

export interface GoogleHit {
  title: string
  link: string
  snippet: string
  site: string
  /** 스니펫에서 자동으로 뽑아낸 값 — 사용자가 확인해야 하는 추측치 */
  guess?: Partial<Macros>
}

export interface AspectResult {
  aspect: Aspect
  query: string
  hits: GoogleHit[]
  error?: string
}

export interface GoogleResult {
  results: AspectResult[]
  /** 항목별 결과를 합쳐 만든 추측값 */
  merged: Partial<Macros>
  fromCache: boolean
}

interface CacheShape {
  [query: string]: { at: number; hits: GoogleHit[] }
}

function readCache(): CacheShape {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') as CacheShape
  } catch {
    return {}
  }
}

function writeCache(cache: CacheShape): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // 캐시는 있으면 좋은 것일 뿐.
  }
}

export function clearGoogleCache(): void {
  localStorage.removeItem(CACHE_KEY)
}

export function getGoogleCachedCount(): number {
  return Object.keys(readCache()).length
}

async function searchOne(
  cfg: GoogleConfig,
  query: string,
  cache: CacheShape,
  force: boolean,
): Promise<{ hits: GoogleHit[]; fromCache: boolean }> {
  const cacheKey = query.toLowerCase()
  const cached = cache[cacheKey]
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { hits: cached.hits, fromCache: true }
  }

  const params = new URLSearchParams({ key: cfg.apiKey, cx: cfg.cx, q: query, num: '5', hl: 'ko' })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const res = await fetch(`${ENDPOINT}?${params}`, { signal: controller.signal })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(json?.error?.message || `HTTP ${res.status}`)
    }
    const hits: GoogleHit[] = ((json?.items as any[]) || []).map((item) => {
      const snippet: string = item.snippet || ''
      return {
        title: item.title || '',
        link: item.link || '',
        snippet,
        site: item.displayLink || '',
        guess: extractMacros(`${item.title || ''} ${snippet}`),
      }
    })
    cache[cacheKey] = { at: Date.now(), hits }
    return { hits, fromCache: false }
  } catch (err) {
    if (cached) return { hits: cached.hits, fromCache: true }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('시간이 너무 오래 걸려 중단했습니다.')
    }
    throw err instanceof Error ? err : new Error('검색에 실패했습니다.')
  } finally {
    clearTimeout(timer)
  }
}

/** 항목별 추측값을 하나로 합친다. 전용 검색어("…탄수화물")가 영양성분 검색보다 우선한다. */
export function mergeGuesses(results: AspectResult[]): Partial<Macros> {
  const merged: Partial<Macros> = {}

  for (const r of results) {
    const key = r.aspect.macroKey
    if (!key) continue
    for (const hit of r.hits) {
      const value = hit.guess?.[key]
      if (value !== undefined) {
        merged[key] = value
        break
      }
    }
  }

  for (const r of results) {
    if (r.aspect.macroKey) continue
    for (const hit of r.hits) {
      for (const k of MACRO_KEYS) {
        if (merged[k] === undefined && hit.guess?.[k] !== undefined) merged[k] = hit.guess[k]
      }
    }
  }

  return merged
}

/** 항목별 검색어를 한꺼번에 던진다. 일부가 실패해도 나머지 결과는 그대로 쓴다. */
export async function searchGoogle(food: string, force = false): Promise<GoogleResult> {
  const cfg = getGoogleConfig()
  if (!cfg) throw new Error('구글 API 키가 설정되지 않았습니다.')

  const cache = readCache()
  const settled = await Promise.all(
    ASPECTS.map(async (aspect): Promise<AspectResult & { fromCache: boolean }> => {
      const query = aspectQuery(food, aspect)
      try {
        const { hits, fromCache } = await searchOne(cfg, query, cache, force)
        return { aspect, query, hits, fromCache }
      } catch (err) {
        return {
          aspect,
          query,
          hits: [],
          error: err instanceof Error ? err.message : '검색 실패',
          fromCache: false,
        }
      }
    }),
  )
  writeCache(cache)

  const results: AspectResult[] = settled.map(({ fromCache: _drop, ...rest }) => rest)
  if (results.every((r) => r.error)) {
    throw new Error(`구글 검색 실패: ${results[0].error}`)
  }

  return {
    results,
    merged: mergeGuesses(results),
    fromCache: settled.every((s) => s.fromCache),
  }
}
