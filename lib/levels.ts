export type Level = {
  id: number
  name: string
  description: string
  videos: boolean
  documents: boolean
  exclusives: boolean
  revision: string
}

// RLS separately enforces the audience and license checks on every read.
export function permits(profile: { role: string; level?: Level }, kind: string, exclusive = false) {
  if (profile.role === 'admin') return true
  const level = profile.level
  if (!level || (exclusive && !level.exclusives)) return false
  return kind === 'video' ? level.videos : kind === 'document' && level.documents
}
