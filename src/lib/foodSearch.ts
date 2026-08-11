import type { Food, Macros } from '../types'
import { uid } from './macros'

/**
 * 웹 음식 검색 — Open Food Facts 공개 데이터. API 키가 필요 없다.
 *
 * 두 군데를 쓴다.
 *  1) search.openfoodfacts.org — 검색 품질이 좋고 한글 제품도 잘 찾지만 CORS 헤더를 안 준다.
 *     그래서 개발 서버에서는 vite.config.ts 의 /off-search 프록시를 거친다.
 *  2) world.openfoodfacts.org/cgi/search.pl — CORS 는 열려 있어서 브라우저에서 바로 부를 수 있다.
 *     대신 서버가 자주 붐벼서 503 을 뱉는다. 1번이 안 될 때(프록시 없는 정적 배포 등) 쓰는 예비용.
 *
 * 한 번 검색한 결과는 아래 캐시에 남겨서 다음부터는 네트워크 없이 재사용한다.
 */
const PROXY_PATH = '/off-search'
const LEGACY_ENDPOINT = 'https://world.openfoodfacts.org/cgi/search.pl'
const PAGE_SIZE = 24
const TIMEOUT_MS = 12_000

const CACHE_KEY = 'meal:searchCache:v1'
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30 // 30일

export interface SearchHit {
  key: string
  name: string
  brand?: string
  /** 100g / 100ml 기준 영양값 */
  macros: Macros
  unit: 'g' | 'ml'
}

interface CacheShape {
  [query: string]: { at: number; hits: SearchHit[] }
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
    // 캐시는 있으면 좋은 것일 뿐 — 저장에 실패해도 검색 자체는 동작한다.
  }
}

function normalize(query: string): string {
  return query.trim().toLowerCase()
}

export function getCachedQueries(): string[] {
  return Object.keys(readCache())
}

export function clearSearchCache(): void {
  localStorage.removeItem(CACHE_KEY)
}

/* ── 응답 → SearchHit 변환 ─────────────────────────────── */

function num(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : (value as number)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function firstBrand(brands: unknown): string | undefined {
  if (Array.isArray(brands)) return String(brands[0] ?? '').trim() || undefined
  if (typeof brands === 'string') return brands.split(',')[0]?.trim() || undefined
  return undefined
}

function toHit(product: Record<string, any>): SearchHit | null {
  const raw = product.product_name_ko ?? product.product_name
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (!name) return null

  const n = product.nutriments || {}
  // kcal 값이 비어 있는 제품이 꽤 있어서 kJ 로 환산해 채운다. (1 kcal = 4.184 kJ)
  const kj = num(n['energy-kj_100g']) || num(n['energy_100g'])
  const macros: Macros = {
    kcal: num(n['energy-kcal_100g']) || kj / 4.184,
    carb: num(n['carbohydrates_100g']),
    protein: num(n['proteins_100g']),
    fat: num(n['fat_100g']),
  }
  // 네 값이 전부 비어 있으면 영양정보가 없는 등록물이라 고를 이유가 없다.
  if (!macros.kcal && !macros.carb && !macros.protein && !macros.fat) return null

  const isLiquid = /\d\s*(ml|l)\b/i.test(String(product.quantity || ''))
  return {
    key: String(product.code || uid()),
    name,
    brand: firstBrand(product.brands),
    macros,
    unit: isLiquid ? 'ml' : 'g',
  }
}

async function getJson(url: string): Promise<any> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`검색 서버 응답 오류 (${res.status})`)
    // 프록시가 없는 환경에서는 /off-search 가 index.html 을 돌려준다 — JSON 파싱에서 걸러진다.
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

/** 1순위: search-a-licious (개발 서버 프록시 경유) */
async function searchViaProxy(query: string): Promise<SearchHit[]> {
  const params = new URLSearchParams({
    q: query,
    page_size: String(PAGE_SIZE),
    fields: 'code,product_name,brands,quantity,nutriments',
  })
  const json = await getJson(`${PROXY_PATH}?${params}`)
  const hits = json?.hits
  if (!Array.isArray(hits)) throw new Error('검색 결과 형식이 올바르지 않습니다.')
  return hits.map(toHit).filter((h): h is SearchHit => h !== null)
}

/** 2순위: 예비 엔드포인트. 붐빌 때가 많아 한 번은 다시 시도한다. */
async function searchViaLegacy(query: string): Promise<SearchHit[]> {
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(PAGE_SIZE),
    fields: 'code,product_name,product_name_ko,brands,quantity,nutriments',
    lc: 'ko',
  })
  const url = `${LEGACY_ENDPOINT}?${params}`

  let json: any
  try {
    json = await getJson(url)
  } catch {
    json = await getJson(url)
  }
  const products = json?.products
  if (!Array.isArray(products)) throw new Error('검색 결과 형식이 올바르지 않습니다.')
  return products.map(toHit).filter((h): h is SearchHit => h !== null)
}

export interface SearchResult {
  hits: SearchHit[]
  fromCache: boolean
}

export async function searchFood(query: string, force = false): Promise<SearchResult> {
  const q = normalize(query)
  if (!q) return { hits: [], fromCache: false }

  const cache = readCache()
  const cached = cache[q]
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { hits: cached.hits, fromCache: true }
  }

  let hits: SearchHit[] | null = null
  let lastError: unknown = null
  for (const attempt of [searchViaProxy, searchViaLegacy]) {
    try {
      hits = await attempt(query.trim())
      break
    } catch (err) {
      lastError = err
    }
  }

  if (hits) {
    cache[q] = { at: Date.now(), hits }
    writeCache(cache)
    return { hits, fromCache: false }
  }

  // 네트워크가 끊겼으면 오래된 캐시라도 내주는 게 낫다.
  if (cached) return { hits: cached.hits, fromCache: true }
  if (lastError instanceof DOMException && lastError.name === 'AbortError') {
    throw new Error('검색이 너무 오래 걸려 중단했습니다. 잠시 후 다시 시도해 주세요.')
  }
  throw new Error(
    lastError instanceof Error
      ? `검색에 실패했습니다: ${lastError.message}`
      : '검색에 실패했습니다.',
  )
}

/** 검색 결과를 내 음식 DB 항목으로 변환 (기준량 100g / 100ml). */
export function hitToFood(hit: SearchHit): Food {
  return {
    id: uid(),
    name: hit.name,
    brand: hit.brand,
    per: 100,
    unit: hit.unit,
    macros: hit.macros,
    source: 'web',
    createdAt: new Date().toISOString(),
  }
}
