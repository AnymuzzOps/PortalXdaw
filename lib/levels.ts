export type Level = {
  id: number
  name: string
  description: string
  revision: string
}

export const accessFields = [
  ['can_video', 'Videos'],
  ['can_document', 'Documentos'],
  ['can_exclusive', 'Recursos exclusivos'],
] as const

export type Access = Record<typeof accessFields[number][0], boolean>

// The resource query also enforces audience and license via RLS.
export function permits(profile: { role: string; status: string } & Partial<Access>, kind: string, exclusive = false) {
  if (profile.status !== 'active') return false
  if (profile.role === 'admin') return true
  if (profile.role !== 'instructor' || (exclusive && profile.can_exclusive !== true)) return false
  return kind === 'video' ? profile.can_video === true : kind === 'document' && profile.can_document === true
}
