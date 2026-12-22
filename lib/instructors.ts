import { parse } from 'csv-parse/sync'
import { z } from 'zod'

export const username = z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/)
  .toUpperCase().refine(value => !['ANYMUZZ','ADMINBCM','KLAU'].includes(value))

export const instructor = z.strictObject({
  name: z.string().trim().min(2).max(100).regex(/^[^\p{Cc}]+$/u),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  level_id: z.number().int().min(1).max(5),
})
export type Instructor = z.infer<typeof instructor>
export type PreviewRow = Instructor & { username?: string; row: number; error: string }

export function previewCSV(text: string): PreviewRow[] {
  if (Buffer.byteLength(text) > 65536 || text.includes('\uFFFD')) throw Error('Usa un CSV UTF-8 de hasta 64 KB.')
  let records: string[][]
  try {
    records = parse(text, {
      bom: true, trim: true, skip_empty_lines: true, relax_column_count: true,
      delimiter: text.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',',
    })
  } catch { throw Error('CSV inválido. Revisa las comillas y el separador.') }
  const header = records.shift()?.map(value => value.trim().toLowerCase())
  if (header?.length !== 3 || header.join(',') !== 'nombre,correo,nivel') {
    throw Error('El encabezado debe ser nombre,correo,nivel. No incluyas contraseñas ni otras columnas.')
  }
  if (!records.length || records.length > 100) throw Error('Incluye entre 1 y 100 instructores.')
  const emails = records.map(fields => fields[1]?.trim().toLowerCase() || '')
  return records.map((fields, index) => {
    const email = emails[index]
    const name = fields[0].trim()
    const number = fields[2]?.trim() || ''
    const level_id = /^[1-5]$/.test(number) ? Number(number) : 0
    const result = instructor.safeParse({ name, email, level_id })
    const errors: string[] = []
    if (fields.length !== 3) errors.push('Se requieren tres columnas')
    if (!result.success) {
      const fields = result.error.flatten().fieldErrors
      if (fields.name) errors.push('Nombre inválido')
      if (fields.email) errors.push('Correo inválido')
      if (fields.level_id) errors.push('Nivel del 1 al 5')
    }
    if (email && emails.indexOf(email) !== emails.lastIndexOf(email)) errors.push('Correo repetido en el archivo')
    return { row: index + 2, name, email, level_id, error: errors.join(' · ') }
  })
}
