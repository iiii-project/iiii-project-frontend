import { apiClient } from './client'
import type {
  Category,
  Fortune,
  DivinationSession,
  FortuneSet,
  HistoryItem,
  InteractionMode,
  Interpretation
} from '@/types/divination'

interface ListResponse<T> {
  items: T[]
}

interface ApiResponse<T> {
  success: boolean
  data: T
  message: string
}

function unwrap<T>(response: T | ApiResponse<T>): T {
  return 'data' in Object(response) && 'success' in Object(response) ? (response as ApiResponse<T>).data : (response as T)
}

/* 查籤：依籤號取回籤詩本文。這支是公開端點，不需要場次、也不會留紀錄。 */
export async function getFortuneByNumber(fortuneSetCode: string, number: number): Promise<Fortune> {
  const { data } = await apiClient.get<ApiResponse<Fortune> | Fortune>(
    `/fortune-sets/${fortuneSetCode}/fortunes/${number}/`
  )
  return unwrap(data)
}

export async function listFortuneSets(): Promise<FortuneSet[]> {
  const { data } = await apiClient.get<ApiResponse<ListResponse<FortuneSet>> | ListResponse<FortuneSet>>('/fortune-sets/')
  return unwrap(data).items
}

export async function createDivination(payload: {
  fortune_set_code: string
  question: string
  category: Category
  categories: Category[]
  interaction_mode: InteractionMode
  anonymous_user_id: string
  /* 查籤用：直接指定籤號。後端收到就把這支籤釘在場次上、狀態直接是 confirmed，
     所以不必再走祈求→抽籤→擲筊，可以立刻請 AI 解這支籤。 */
  fortune_number?: number
}): Promise<DivinationSession> {
  const { category, ...requestBody } = payload
  const { data } = await apiClient.post<ApiResponse<DivinationSession> | DivinationSession>('/divinations/', requestBody)
  return unwrap(data)
}

export async function interpretFortune(sessionId: string): Promise<DivinationSession & { interpretation: Interpretation }> {
  const { data } = await apiClient.post<
    ApiResponse<DivinationSession & { interpretation: Interpretation }> | (DivinationSession & { interpretation: Interpretation })
  >(
    `/divinations/${sessionId}/interpret/`
  )
  return unwrap(data)
}

export async function listHistory(anonymousUserId?: string): Promise<HistoryItem[]> {
  const { data } = await apiClient.get<ApiResponse<ListResponse<HistoryItem>> | ListResponse<HistoryItem>>('/divinations/', {
    params: anonymousUserId ? { anonymous_user_id: anonymousUserId } : undefined
  })
  return unwrap(data).items
}

export async function deleteHistoryItem(sessionId: string): Promise<void> {
  await apiClient.delete(`/divinations/${sessionId}/`)
}

/* 掃 QR 進來時用：依 session id 取回那一次求籤（籤詩 + AI 解籤）。
   後端已有 GET /divinations/<uuid>/ 這個端點。 */
export async function getDivination(sessionId: string): Promise<DivinationSession> {
  const { data } = await apiClient.get<ApiResponse<DivinationSession> | DivinationSession>(
    `/divinations/${sessionId}/`
  )
  return unwrap(data)
}


export interface AlmanacDay {
  date: string
  lunar_date: string
  yi: string[]
  ji: string[]
}

export interface AlmanacTopic {
  topic: string
  keywords: string[]
  terms: string[]
}

export interface AlmanacCalendar {
  question: string
  start_date: string
  end_date: string
  almanac_days: AlmanacDay[]
  almanac_source: string
  matched_topics: AlmanacTopic[]
}

export interface AlmanacGuidance {
  question: string
  start_date: string
  end_date: string
  almanac_days: AlmanacDay[]
  almanac_source: string
  matched_topics: AlmanacTopic[]
  summary: string
  answer: string
  recommendations: { date: string; reason: string }[]
}

/* 農民曆本體與關鍵字偵測結果：不經 LLM，進頁面就能先顯示。 */
export async function getAlmanacCalendar(sessionId: string, days = 90): Promise<AlmanacCalendar> {
  const { data } = await apiClient.get<ApiResponse<AlmanacCalendar> | AlmanacCalendar>(
    `/divinations/${sessionId}/almanac-guidance/`, { params: { days } }
  )
  return unwrap(data)
}

export async function getAlmanacGuidance(sessionId: string, payload?: { question?: string; start_date?: string; end_date?: string }): Promise<AlmanacGuidance> {
  const { data } = await apiClient.post<ApiResponse<AlmanacGuidance> | AlmanacGuidance>(
    `/divinations/${sessionId}/almanac-guidance/`, payload ?? {}
  )
  return unwrap(data)
}
