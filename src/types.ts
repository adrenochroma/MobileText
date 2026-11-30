export interface DocumentRecord {
  id: string
  title: string
  content: Record<string, unknown>
  createdAt: number
  updatedAt: number
}
