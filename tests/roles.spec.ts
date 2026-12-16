import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'

const user = { id: 'test-user', email: 'portal@example.test' }
let role = 'instructor'
let status = 'active'
let invalid = false
let resourceError = false
let calls: string[] = []
const auth = createServer((req, res) => {
  const path = req.url?.split('?')[0] || ''
  calls.push(path)
  res.setHeader('Content-Type', 'application/json')
  if (path === '/auth/v1/token') return res.end(JSON.stringify({
    user, access_token: 'new.jwt.test', refresh_token: 'renewed', expires_in: 3600, token_type: 'bearer',
  }))
  if (path === '/auth/v1/user' && !invalid) return res.end(JSON.stringify(user))
  if (path === '/rest/v1/profiles') return res.end(JSON.stringify([{ ...user, name: 'Prueba', role, status, specialties: '' }]))
  if (path === '/rest/v1/resources' && !resourceError) {
    setTimeout(() => res.end('[]'), 600)
    return
  }
  if (path === '/rest/v1/licenses') return res.end('[]')
  res.statusCode = invalid ? 401 : 403
  res.end(JSON.stringify({ message: 'Acceso denegado' }))
})

test.beforeAll(async () => {
  auth.listen(4182, '127.0.0.1')
  await once(auth, 'listening')
})
test.afterAll(() => { auth.close() })

test.beforeEach(async ({ context, baseURL }) => {
  role = 'instructor'
  status = 'active'
  invalid = resourceError = false
  calls = []
  const session = { access_token: 'a.b.c', refresh_token: 'test', expires_at: Date.now() / 1000 + 3600, user }
  await context.addCookies([{ url: baseURL!, name: 'sb-127-auth-token',
    value: 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url') }])
})

test('instructor sin menú administrativo y con acceso directo denegado', async ({ page }) => {
  const response = await page.goto('/portal/perfil')
  await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible()
  expect(response?.headers()['cache-control']).toContain('private')
  await expect(page.locator('a[href="/portal/admin"]')).toHaveCount(0)
  await page.goto('/portal/admin/instructores')
  await expect(page).toHaveURL(/\/denegado$/)
})

test('una sola validación y consulta de perfil por solicitud administrativa', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin')
  await expect(page.getByRole('heading', { name: 'Administración' })).toBeVisible()
  expect(calls).toEqual(['/auth/v1/user', '/rest/v1/profiles'])
  await expect(page.locator('.sidebar [aria-current]')).toHaveText('Administración')
  status = 'suspended'
  await page.locator('.tabs').getByText('Instructores').click()
  await expect(page).toHaveURL(/\/denegado$/)
})

test('una identidad rechazada no inicia consultas de datos', async ({ page }) => {
  invalid = true
  await page.goto('/portal')
  await expect(page).toHaveURL(/\/acceso$/)
  expect(calls.some(path => path.startsWith('/rest/'))).toBe(false)
})

test('un error de recursos conserva la navegación y permite recuperarse', async ({ page }) => {
  resourceError = true
  await page.goto('/portal/videos')
  await expect(page.getByRole('main').getByRole('alert')).toContainText('No se pudo cargar')
  resourceError = false
  await page.getByRole('button', { name: 'Volver a intentar' }).click()
  await expect(page.getByRole('heading', { name: 'Biblioteca audiovisual' })).toBeVisible()
  await page.locator('.sidebar').getByText('Documentos').click()
  await expect(page.locator('.sidebar .nav-pending')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Biblioteca audiovisual' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Biblioteca documental' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
})

test('renueva la sesión y vuelve a verificar la identidad en una subsección', async ({ page, context, baseURL }) => {
  const expired = { access_token: 'a.b.c', refresh_token: 'test', expires_at: Date.now() / 1000 - 60, user }
  const value = 'base64-' + Buffer.from(JSON.stringify(expired)).toString('base64url')
  await context.addCookies([{ url: baseURL!, name: 'sb-127-auth-token', value }])
  await page.goto('/portal/perfil')
  await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible()
  expect(calls).toEqual(['/auth/v1/token', '/auth/v1/user', '/rest/v1/profiles'])
  const cookie = (await context.cookies()).find(item => item.name === 'sb-127-auth-token')
  expect(cookie?.value).toBeTruthy()
  expect(cookie?.value).not.toBe(value)
})
