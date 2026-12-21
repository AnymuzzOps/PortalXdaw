import { test, expect } from '@playwright/test'
import { previewCSV, instructor } from '../lib/instructors'
import { permits } from '../lib/levels'

test('CSV de 80 altas, comillas, BOM y separadores', () => {
  const records = Array.from({ length: 80 }, (_, i) => '"Apellido, Nombre";Persona' + i + '@Example.org;' + (i % 5 + 1))
  const rows = previewCSV('\uFEFFnombre;correo;nivel\r\n' + records.join('\r\n'))
  expect(rows).toHaveLength(80)
  expect(rows.every(row => !row.error)).toBe(true)
  expect(rows[0]).toMatchObject({ name: 'Apellido, Nombre', email: 'persona0@example.org', level_id: 1 })
  expect(rows[79].level_id).toBe(5)
})

test('CSV rechaza duplicados, valores inválidos, campos adicionales y credenciales', () => {
  const rows = previewCSV('nombre,correo,nivel\nAna,A@example.org,1\nAna, a@EXAMPLE.org ,5\n,mal,6\nBeto,b@example.org,0,extra')
  expect(rows.slice(0, 2).every(row => row.error.includes('repetido'))).toBe(true)
  expect(rows[2].error).toMatch(/Nombre.*Correo.*Nivel/)
  expect(rows[3].error).toContain('columnas')
  expect(() => previewCSV('nombre,correo,nivel,password\nAna,a@example.org,1,extra')).toThrow(/encabezado/)
  expect(() => previewCSV('nombre,correo,nivel\n"sin cerrar')).toThrow(/inválido/)
  expect(() => previewCSV('nombre,correo,nivel\n' + 'Ana,a@example.org,1\n'.repeat(101))).toThrow(/100/)
  expect(instructor.safeParse({name:'Ana',email:'a@example.org',level_id:1,role:'admin'}).success).toBe(false)
})

test('los exclusivos requieren permiso del formato y nivel válido', () => {
  const level = { id: 1, name: 'Nivel 1', description: '', revision: '', videos: true, documents: false, exclusives: false }
  const profile = { role: 'instructor', level }
  expect(permits(profile, 'video')).toBe(true)
  expect(permits(profile, 'video', true)).toBe(false)
  level.exclusives = true
  expect(permits(profile, 'document', true)).toBe(false)
  expect(permits(profile, 'video', true)).toBe(true)
  expect(permits({ role: 'instructor' }, 'video')).toBe(false)
})
