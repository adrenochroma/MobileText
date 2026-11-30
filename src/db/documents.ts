import { openDB } from 'idb'
import type { DocumentRecord } from '../types'

const database = openDB('mobiletext-local', 1, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('documents')) {
      const store = db.createObjectStore('documents', { keyPath: 'id' })
      store.createIndex('updatedAt', 'updatedAt')
    }
  },
})

export async function getDocuments(): Promise<DocumentRecord[]> {
  const db = await database
  const records = await db.getAll('documents') as DocumentRecord[]
  return records.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getDocument(id: string): Promise<DocumentRecord | undefined> {
  const db = await database
  return db.get('documents', id) as Promise<DocumentRecord | undefined>
}

export async function saveDocument(document: DocumentRecord): Promise<void> {
  const db = await database
  await db.put('documents', document)
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await database
  await db.delete('documents', id)
}
