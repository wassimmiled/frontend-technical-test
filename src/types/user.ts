// A user as stored by the API. `token` is never kept by the app: the API client strips it.
export interface User {
  id: number
  nickname: string
  token: string
}