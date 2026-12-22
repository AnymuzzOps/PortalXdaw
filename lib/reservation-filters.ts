import { z } from 'zod'

export const labels = { pending: 'Pendiente', confirmed: 'Confirmada', cancelled: 'Cancelada' }

export function reservationFilters(read: (key: string) => unknown) {
  const params = new URLSearchParams()
  const search = z.string().trim().max(254).safeParse(read('q')).data
  const status = z.enum(['pending','confirmed','cancelled']).safeParse(read('estado')).data
  const occurrence = z.uuid().safeParse(read('clase')).data
  const date = z.iso.date().safeParse(read('fecha')).data
  const offset = z.string().regex(/^\d{1,7}$/).safeParse(read('desde')).data
  if (search) params.set('q', search)
  if (status) params.set('estado', status)
  if (occurrence) params.set('clase', occurrence)
  if (date) params.set('fecha', date)
  if (offset && Number(offset)) params.set('desde', offset)
  return params
}

// PostgREST parses .or() as a filter expression. Quote the complete pattern
// and escape LIKE metacharacters separately from the expression delimiters.
export function searchExpression(search: string) {
  const escaped = search.replace(/[\\%_]/g, '\\$&').replace(/[\\"]/g, '\\$&')
  const pattern = '"%' + escaped + '%"'
  const terms = ['guest_name.ilike.' + pattern, 'email.ilike.' + pattern]
  // UUID columns do not support ILIKE. Match a complete code or its prefix
  // with native comparisons that can use the primary key.
  const hex = search.replaceAll('-', '').toLowerCase()
  if (/^[0-9a-f]{4,32}$/.test(hex)) {
    const bound = (fill: string) => hex.padEnd(32, fill).replace(
      /^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
    terms.push(hex.length === 32 ? 'code.eq.' + bound('0')
      : 'and(code.gte.' + bound('0') + ',code.lte.' + bound('f') + ')')
  }
  return terms.join(',')
}
