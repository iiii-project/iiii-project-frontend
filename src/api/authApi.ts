import { apiClient } from './client'

interface ApiResponse<T> {
  success: boolean
  data: T
}

export interface AuthUser {
  id: number
  username: string
  email: string
}

export interface AuthSession {
  user: AuthUser
  access: string
  refresh: string
}

function unwrap<T>(response: T | ApiResponse<T>): T {
  return 'data' in Object(response) && 'success' in Object(response) ? (response as ApiResponse<T>).data : (response as T)
}

export async function getCurrentUser(accessToken?: string): Promise<AuthUser> {
  const { data } = await apiClient.get<ApiResponse<AuthUser> | AuthUser>('/auth/me/', {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
  })
  return unwrap(data)
}
