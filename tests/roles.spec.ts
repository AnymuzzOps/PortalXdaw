import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'

const user = { id: 'test-user', email: 'portal@example.test' }
let role = 'instructor'
let status = 'active'
let invalid = false
let resourceError = false
let calls: string[] = []
let videos = true
let created: string[] = []
const pending = { id: '12000000-0000-4000-8000-000000000001', revision: '12000000-0000-4000-8000-000000000002',
  name: 'Ana', email: 'ana@example.org', status: 'pending', publication: 'private', role: 'instructor', level_id: 1, can_video: true, can_document: false, can_exclusive: false }
let member = { ...pending }
const levels = Array.from({ length: 5 }, (_, i) => ({
  id: i+1, name: 'Nivel ' + (i+1), description: '', revision: '12000000-0000-4000-8000-000000000000',
}))
const auth = createServer((req, res) => {
  const path = req.url?.split('?')[0] || ''
  calls.push(path)
  res.setHeader('Content-Type', 'application/json')
  if (path === '/auth/v1/token') return res.end(JSON.stringify({
    user, access_token: 'new.jwt.test', refresh_token: 'renewed', expires_in: 3600, token_type: 'bearer',
  }))
  if (path === '/auth/v1/user' && !invalid) return res.end(JSON.stringify(user))
  if (path === '/rest/v1/instructor_levels') return res.end(JSON.stringify(levels))
  if (path === '/rest/v1/rpc/admin_members_with_access') return res.end(JSON.stringify([member]))
  if (path === '/rest/v1/profiles' && req.method === 'PATCH') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      if (!req.url?.includes('revision=eq.' + member.revision) || !req.url.includes('id=eq.' + member.id)) {
        res.statusCode = 409
        return res.end('{}')
      }
      member = { ...member, ...JSON.parse(body), revision: crypto.randomUUID() }
      res.end(JSON.stringify({ id: member.id }))
    })
    return
  }
  if (path === '/rest/v1/rpc/existing_instructor_emails') return res.end('[{"email":"existing@example.org"}]')
  if (path === '/auth/v1/admin/users') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      const data = JSON.parse(body)
      if (req.headers.apikey !== 'server-fixture-key' || data.password || data.app_metadata.xdaw_level !== 2) {
        res.statusCode = 400
        return res.end('{}')
      }
      created.push(data.email)
      res.end(JSON.stringify({ id: 'created', email: data.email }))
    })
    return
  }
  if (path === '/rest/v1/profiles' && req.url?.includes('eq.created')) {
    return res.end('{"role":"instructor","status":"pending","level_id":2}')
  }
  if (path === '/rest/v1/profiles') return res.end(JSON.stringify([{ ...user, name: 'Prueba', role, status, specialties: '', level: { name: 'Nivel 1' }, can_video: videos, can_document: true, can_exclusive: false }]))
  if (path === '/rest/v1/resources' && req.url?.includes('id=eq.')) {
    return res.end('[{"path":"protected.mp4","kind":"video","is_exclusive":false}]')
  }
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
  created = []
  member = { ...pending }
  videos = true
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

test('alta y CSV solo crean perfiles revisados y confirmados', async ({ page }) => {
  role = 'admin'
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/portal/admin/instructores')
  await page.getByRole('button', { name: 'Crear usuario' }).click()
  const form = page.locator('.intake')
  await form.getByLabel('Nombre', { exact: true }).fill('Instructora')
  await form.getByLabel('Correo', { exact: true }).fill('existing@example.org')
  await form.getByRole('button', { name: 'Revisar alta' }).click()
  await expect(form.getByText(/Cuenta existente/)).toBeVisible()
  await expect(form.getByRole('checkbox')).toHaveCount(0)
  await form.getByRole('button', { name: 'Importar CSV' }).click()
  const records = Array.from({ length: 80 }, (_, i) => 'Nombre,user' + i + '@example.org,2')
  await form.locator('input[type=file]').setInputFiles({
    name: 'lista.csv', mimeType: 'text/csv', buffer: Buffer.from('nombre,correo,nivel\n' + records.join('\n')),
  })
  await form.getByRole('button', { name: 'Validar CSV' }).click()
  await expect(form.getByText('Válida', { exact: true })).toHaveCount(80)
  expect(created).toHaveLength(0)
  await form.getByRole('checkbox').check()
  await form.getByRole('button', { name: 'Crear 80 instructores' }).click()
  await expect(form.getByText('Creada', { exact: true })).toHaveCount(80, { timeout: 20000 })
  expect(new Set(created).size).toBe(80)
  expect(await page.content()).not.toContain('server-fixture-key')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})

test('perfil, permisos de biblioteca y protección de la ruta del archivo', async ({ page }) => {
  videos = false
  await page.goto('/portal/perfil')
  await expect(page.locator('.directory-card')).toContainText('Nivel 1')
  await page.locator('.sidebar').getByText('Videos').click()
  await expect(page.getByText('Tu cuenta no tiene acceso', { exact: false })).toBeVisible()
  expect(calls).not.toContain('/rest/v1/resources')
  const response = await page.request.get('/media/10000000-0000-4000-8000-000000000001')
  expect(response.status()).toBe(404)
  expect(calls.some(path => path.startsWith('/storage/'))).toBe(false)
})

test('cinco niveles sin permisos heredados requieren confirmación', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/permisos')
  await expect(page.locator('.levels tbody tr')).toHaveCount(5)
  await expect(page.locator('.levels tbody input[type=checkbox]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar niveles' }).click()
  expect(calls).not.toContain('/rest/v1/rpc/save_instructor_levels')
})

test('aprobar, modificar nivel y suspender conserva el rol y exige confirmación', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/instructores')
  const row = page.getByRole('row').filter({ hasText: pending.email })
  await row.locator('summary').click()
  await row.getByRole('combobox', { name: 'Estado' }).selectOption('active')
  await row.getByLabel('Nivel de instructor').selectOption('3')
  await row.getByRole('button', { name: 'Guardar cuenta' }).click()
  expect(member).toEqual(pending)
  await row.getByLabel('Confirmar cambios de cuenta').check()
  await row.getByRole('button', { name: 'Guardar cuenta' }).click()
  await expect(row.locator('.tag')).toHaveText('Activa')
  expect(member).toMatchObject({ role: 'instructor', status: 'active', level_id: 3 })
  if (!await row.getByLabel('Confirmar cambios de cuenta').isVisible()) await row.locator('summary').click()
  await row.getByRole('combobox', { name: 'Estado' }).selectOption('suspended')
  await row.getByLabel('Nivel de instructor').selectOption('4')
  await row.getByLabel('Confirmar cambios de cuenta').check()
  await row.getByRole('button', { name: 'Guardar cuenta' }).click()
  await expect(row.locator('.tag')).toHaveText('Suspendida')
  expect(member).toMatchObject({ role: 'instructor', status: 'suspended', level_id: 4 })
})

test('un administrador degradado no puede usar el alta que dejó abierta', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/instructores')
  await page.getByRole('button', { name: 'Crear usuario' }).click()
  const form = page.locator('.intake')
  await form.getByLabel('Nombre', { exact: true }).fill('Nueva cuenta')
  await form.getByLabel('Correo', { exact: true }).fill('new@example.org')
  await form.getByRole('button', { name: 'Revisar alta' }).click()
  await form.getByRole('checkbox').check()
  role = 'instructor'
  await form.getByRole('button', { name: 'Crear 1 instructor' }).click()
  await expect(page).toHaveURL(/\/denegado$/)
  expect(calls).not.toContain('/auth/v1/admin/users')
})

test('alta individual sin contraseña con confirmación y estado pendiente', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/instructores')
  const form = page.locator('.intake')
  await form.getByRole('button', { name: 'Crear usuario' }).click()
  await expect(form.locator('input[type=password],input[type=file]')).toHaveCount(0)
  await form.getByLabel('Nombre', { exact: true }).fill('Ana Individual')
  await form.getByLabel('Correo', { exact: true }).fill('individual@example.org')
  await form.getByRole('combobox').selectOption('2')
  await form.getByRole('button', { name: 'Revisar alta' }).click()
  await form.getByRole('checkbox').check()
  expect(created).toHaveLength(0)
  await form.getByRole('button', { name: 'Crear 1 instructor' }).click()
  await expect(form.getByText(/Usuario creado/)).toBeVisible()
  expect(created).toEqual(['individual@example.org'])
})

test('asigna y revoca accesos sin modificar el nivel desde ambas secciones', async ({ page }) => {
  role = 'admin'
  for (const section of ['instructores', 'permisos']) {
    await page.goto('/portal/admin/' + section)
    const row = page.getByRole('row').filter({ hasText: pending.email })
    await row.locator('summary').click()
    const grant = section === 'instructores'
    await row.getByLabel('Videos', { exact: true }).setChecked(false)
    await row.getByLabel('Documentos', { exact: true }).setChecked(grant)
    await row.getByLabel('Recursos exclusivos', { exact: true }).setChecked(grant)
    await row.getByLabel('Confirmar cambios de cuenta').check()
    await row.getByRole('button', { name: 'Guardar cuenta' }).click()
    await expect(page.getByText('Cuenta actualizada.', { exact: true })).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/portal/admin/' + section)
    await expect.poll(() => member).toMatchObject({
      level_id: 1, role: 'instructor', can_video: false, can_document: grant, can_exclusive: grant,
    })
  }
})
