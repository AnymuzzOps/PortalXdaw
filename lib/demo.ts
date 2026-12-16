export const demoProfile = {
  name: 'Valentina Torres', city: 'Santiago', region: 'Metropolitana', specialties: 'XDAW Exotic · XDAW Dance',
  bio: 'Instructora de danza y entrenamiento.', phone: '', venue: '', social: '', photo: '',
  status: 'active', publication: 'private',
}
export const demoResources = [
  { id: 'tecnica', kind: 'video', title: 'Fundamentos de técnica Exotic', category: 'Técnica', description: 'Control, postura y transiciones para preparar tus clases.', image: '/brand/xdaw-exotic.webp' },
  { id: 'secuencia', kind: 'video', title: 'Secuencias XDAW Dance', category: 'Coreografía', description: 'Recursos para construir una secuencia y sus progresiones.', image: '/brand/xdaw-dance.webp' },
  { id: 'workout', kind: 'video', title: 'Preparación física XDAW', category: 'Entrenamiento', description: 'Una sesión centrada en movilidad y fuerza.', image: '/brand/xdaw-workout.webp' },
  { id: 'manual', kind: 'document', title: 'Manual de instructor', category: 'Manuales', description: 'Organización y estructura de una sesión XDAW.' },
  { id: 'guia', kind: 'document', title: 'Guía de planificación', category: 'Guías', description: 'Material de apoyo para preparar tus clases.' },
  { id: 'metodo', kind: 'document', title: 'Recursos metodológicos', category: 'Metodología', description: 'Herramientas para adaptar ejercicios y progresiones.' },
]
export const demoLicenses = [{ id: 'demo', type: 'Instructor XDAW', starts: '2026-08-01', expires: '2027-08-01', enabled: true }]
export type License = typeof demoLicenses[number]
const chileDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' })

export function licenseValidity(license: License, now = new Date()) {
  const today = chileDate.format(now)
  if (!license.enabled || today < license.starts || today > license.expires) return null
  // Both the start date and the expiration date are covered.
  const end = Date.parse(license.expires)
  return {
    remaining: 1 + (end - Date.parse(today)) / 86400000,
    total: 1 + (end - Date.parse(license.starts)) / 86400000,
  }
}

export function licenseStatus(license: License, now = new Date()) {
  const today = chileDate.format(now)
  const days = (Date.parse(license.expires) - Date.parse(today)) / 86400000
  if (!license.enabled) return 'Inactiva'
  if (today < license.starts) return 'Programada'
  if (days < 0) return 'Vencida'
  return days <= 30 ? 'Próxima a vencer' : 'Vigente'
}
export function dateLabel(date: string) {
  return new Intl.DateTimeFormat('es-CL', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))
}

export function currentLicense(licenses: License[]) {
  return licenses.find(license => ['Vigente', 'Próxima a vencer'].includes(licenseStatus(license))) || licenses[0]
}
