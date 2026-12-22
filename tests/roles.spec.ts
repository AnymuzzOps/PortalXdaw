import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'

const user = { id: 'test-user', email: 'portal@example.test' }
let forced = false
let owner = false
let partial = false
let loginEmail = ''
let issued = ''
let role = 'instructor'
let status = 'active'
let invalid = false
let resourceError = false
let calls: string[] = []
let videos = true
let created: string[] = []
const pending = { username: 'ANA', must_change_password: false, id: '12000000-0000-4000-8000-000000000001', revision: '12000000-0000-4000-8000-000000000002',
  name: 'Ana', email: 'ana@example.org', status: 'pending', publication: 'private', role: 'instructor', level_id: 1, can_video: true, can_document: false, can_exclusive: false }
let member = { ...pending }
const levels = Array.from({ length: 5 }, (_, i) => ({
  id: i+1, name: 'Nivel ' + (i+1), description: '', revision: '12000000-0000-4000-8000-000000000000',
}))
const publicId = '78000000-0000-4000-8000-000000000001'
let visible = true
let directoryError = false
let directoryAuthorization = ''
let savedProfile: Record<string, unknown> | null = null
const auth = createServer((req, res) => {
  const path = req.url?.split('?')[0] || ''
  calls.push(path)
  res.setHeader('Content-Type', 'application/json')
  if (path === '/rest/v1/rpc/update_my_profile') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      savedProfile = JSON.parse(body)
      res.writeHead(204).end()
    })
    return
  }
  if (path === '/rest/v1/rpc/public_directory') {
    directoryAuthorization = req.headers.authorization || ''
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      const { profile_id } = JSON.parse(body)
      if (directoryError) {
        res.statusCode = 400
        return res.end('{"message":"internal failure"}')
      }
      const row = { public_id: publicId, name: 'Ana', city: 'Santiago', region: 'RM', bio: 'Dance',
        venue: 'Centro', specialties: 'Exotic', photo: 'bad', social: 'https://example.org/ana',
        socials: ['https://example.org/ana', 'javascript:invalid', 'https://user:pass@example.org'],
        id: user.id, email: user.email, phone: 'private', role, can_video: true }
      res.end(JSON.stringify(visible && (profile_id === null || profile_id === publicId) ? [row] : []))
    })
    return
  }
  if (path === '/rest/v1/rpc/provision_state') {
    if (req.headers.apikey !== 'server-fixture-key') return res.writeHead(403).end('{}')
    if (partial) return res.end('[{"account_id":"unlinked","username":null}]')
    return res.end(JSON.stringify(issued ? [{ account_id: 'created', username: issued,
      role: issued === 'MARIA' ? 'admin' : 'instructor', status: issued === 'MARIA' ? 'active' : 'pending',
      level_id: issued === 'MARIA' ? 1 : 2, must_change_password: true }] : []))
  }
  if (path === '/rest/v1/rpc/portal_login') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      if (req.headers.apikey !== 'server-fixture-key') return res.writeHead(403).end('{}')
      res.end(JSON.stringify(JSON.parse(body).handle === 'ANYMUZZ' ? [{ account_id: user.id, login_email: user.email }] : []))
    })
    return
  }
  if (path === '/auth/v1/logout') return res.writeHead(204).end()
  if (path === '/rest/v1/rpc/complete_password_change' && req.headers.apikey === 'server-fixture-key') {
    forced = false
    return res.end('true')
  }
  if (path === '/auth/v1/admin/users/' + pending.id && req.headers.apikey === 'server-fixture-key') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      const input = JSON.parse(body)
      if (input.app_metadata.xdaw_reset.actor !== user.id || input.password.length < 24) return res.writeHead(400).end('{}')
      member = { ...member, revision: crypto.randomUUID(), must_change_password: true }
      res.end(JSON.stringify({ id: pending.id }))
    })
    return
  }
  if (path === '/auth/v1/token' && req.url?.includes('grant_type=password')) {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      loginEmail = JSON.parse(body).email
      if (loginEmail !== user.email) return res.writeHead(400).end('{}')
      res.end(JSON.stringify({ user, access_token: 'new.jwt.test', refresh_token: 'renewed', expires_in: 3600, token_type: 'bearer' }))
    })
    return
  }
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
      issued = data.app_metadata.xdaw_username || ''
      if (req.headers.apikey !== 'server-fixture-key' ||
          (issued ? !(data.password?.length >= 24 && data.email_confirm) : data.password) ||
          (issued === 'MARIA' ? (!data.email.endsWith('@login.xdaw.invalid') || data.app_metadata.xdaw_role !== 'admin' || data.app_metadata.xdaw_creator !== user.id) : data.app_metadata.xdaw_level !== 2)) {
        res.statusCode = 400
        return res.end('{}')
      }
      created.push(data.email)
      res.end(JSON.stringify({ id: 'created', email: data.email }))
    })
    return
  }
  if (path === '/rest/v1/profiles' && req.url?.includes('eq.created')) {
    return res.end(JSON.stringify({ username: issued, role: 'instructor', status: 'pending', level_id: 2, must_change_password: !!issued }))
  }
  if (path === '/rest/v1/profiles' && req.url?.includes('eq.' + pending.id)) return res.end(JSON.stringify(member))
  if (path === '/rest/v1/profiles') return res.end(JSON.stringify([{ ...user, must_change_password: forced, username: owner ? 'ANYMUZZ' : 'TEST', revision: pending.revision, name: 'Prueba', role, status, specialties: '', level: { name: 'Nivel 1' }, can_video: videos, can_document: true, can_exclusive: false }]))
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
  partial = forced = owner = false
  issued = loginEmail = ''
  savedProfile = null
  visible = true
  directoryError = false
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
  await form.getByLabel('Usuario', { exact: true }).fill('AnaDance')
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
  await form.getByLabel('Usuario', { exact: true }).fill('AnaDance')
  await form.getByLabel('Correo', { exact: true }).fill('new@example.org')
  await form.getByRole('button', { name: 'Revisar alta' }).click()
  await form.getByRole('checkbox').check()
  role = 'instructor'
  await form.getByRole('button', { name: 'Crear 1 instructor' }).click()
  await expect(page).toHaveURL(/\/denegado$/)
  expect(calls).not.toContain('/auth/v1/admin/users')
})

test('alta individual con contraseña temporal con confirmación y estado pendiente', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/instructores')
  const form = page.locator('.intake')
  await form.getByRole('button', { name: 'Crear usuario' }).click()
  await expect(form.locator('input[type=password],input[type=file]')).toHaveCount(0)
  await form.getByLabel('Nombre', { exact: true }).fill('Ana Individual')
  await form.getByLabel('Usuario', { exact: true }).fill('AnaDance')
  await form.getByLabel('Correo', { exact: true }).fill('individual@example.org')
  await form.getByRole('combobox').selectOption('2')
  await form.getByRole('button', { name: 'Revisar alta' }).click()
  await form.getByRole('checkbox').check()
  expect(created).toHaveLength(0)
  await form.getByRole('button', { name: 'Crear 1 instructor' }).click()
  await expect(form.getByText(/Usuario creado/)).toBeVisible()
  expect(created).toEqual(['individual@example.org'])
  expect(issued).toBe('ANADANCE')
  await expect(form.getByLabel('Contraseña temporal')).toHaveValue(/^.{36}$/)
  await form.getByText('Cerrar y ocultar').click()
  await expect(form.getByLabel('Contraseña temporal')).toHaveCount(0)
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

test('directorio público usa solo la clave pública y descarta campos privados', async ({ page }) => {
  role = 'admin'
  const headers = { Origin: 'https://anymuzzops.github.io', Authorization: 'Bearer private-session' }
  const response = await page.request.get('/api/directorio', { headers })
  expect(response.status()).toBe(200)
  expect(response.headers()['access-control-allow-origin']).toBe(headers.Origin)
  expect(response.headers()['access-control-allow-credentials']).toBeUndefined()
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(response.headers().vary).toContain('Origin')
  expect(directoryAuthorization).toBe('Bearer test')
  expect(calls).toEqual(['/rest/v1/rpc/public_directory'])
  const entry = { public_id: publicId, name: 'Ana', city: 'Santiago', region: 'RM', bio: 'Dance',
    venue: 'Centro', specialties: 'Exotic', photo: '', social: 'https://example.org/ana', socials: ['https://example.org/ana'] }
  expect(await response.json()).toEqual([entry])
  const url = '/api/directorio/' + publicId
  expect(await (await page.request.get(url)).json()).toEqual(entry)
  visible = false
  expect(await (await page.request.get('/api/directorio')).json()).toEqual([])
  expect((await page.request.get(url)).status()).toBe(404)
})

test('CORS, identificadores inválidos y fallos del directorio', async ({ request }) => {
  const base = '/api/directorio'
  const headers = { Origin: 'https://anymuzzops.github.io', 'Access-Control-Request-Method': 'GET' }
  for (const url of [base, base + '/' + publicId]) {
    const preflight = await request.fetch(url, { method: 'OPTIONS', headers })
    expect(preflight.status()).toBe(204)
    expect(preflight.headers()['access-control-allow-origin']).toBe(headers.Origin)
    const foreign = await request.get(url, { headers: { Origin: headers.Origin + '.example.org' } })
    expect(foreign.headers()['access-control-allow-origin']).toBeUndefined()
    expect((await request.post(url)).status()).toBe(405)
  }
  const count = calls.length
  const invalidId = await request.get(base + '/invalid', { headers })
  expect(invalidId.status()).toBe(404)
  expect(calls).toHaveLength(count)
  const hidden = await request.get(base + '/' + pending.id, { headers })
  expect(hidden.status()).toBe(404)
  expect(await hidden.json()).toEqual(await invalidId.json())
  directoryError = true
  const failure = await request.get(base, { headers })
  expect(failure.status()).toBe(503)
  expect(await failure.text()).not.toContain('internal failure')
  expect(failure.headers()['cache-control']).toContain('no-store')
})

test('el instructor edita campos públicos y solicita revisión sin enviar privilegios', async ({ page }) => {
  await page.goto('/portal/perfil')
  await page.getByLabel('URL HTTPS de la fotografía').fill('https://example.org/photo')
  await page.getByLabel('Ciudad').fill('Santiago')
  await page.getByLabel('Región').fill('RM')
  await page.getByLabel('Especialidades XDAW').fill('Dance')
  await page.getByLabel('Biografía profesional').fill('Bio')
  await page.getByLabel('Ubicación de clases').fill('Centro')
  await page.getByLabel('Red social profesional').fill('https://example.org/1')
  await page.getByLabel('Segunda red social').fill('https://example.org/2')
  await page.getByLabel('Tercera red social').fill('https://example.org/3')
  await page.getByLabel('Solicitar publicación').check()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('Perfil guardado.', { exact: true })).toBeVisible()
  expect(savedProfile).toEqual({ request_publication: true, fields: {
    name: 'Prueba', city: 'Santiago', region: 'RM', venue: 'Centro', specialties: 'Dance', bio: 'Bio',
    photo: 'https://example.org/photo', phone: '', social: 'https://example.org/1',
    social_2: 'https://example.org/2', social_3: 'https://example.org/3',
  } })
})

test('ANYMUZZ se resuelve en el servidor sin pedir correo', async ({ page, context }) => {
  await context.clearCookies()
  await page.goto('/acceso')
  await expect(page.locator('input[type=email]')).toHaveCount(0)
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await page.getByLabel('Usuario').fill('otra')
  await page.getByRole('button', { name: 'Continuar' }).click()
  expect(calls).not.toContain('/rest/v1/rpc/portal_login')
  await page.getByText('Cambiar usuario').click()
  await page.getByLabel('Usuario').fill('anymuzz')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Contraseña').fill('clave-de-prueba')
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page).toHaveURL(/\/portal$/)
  expect(loginEmail).toBe(user.email)
})

test('contraseña temporal impide acceder incluso como admin hasta cambiarla', async ({ page }) => {
  role = 'admin'
  forced = true
  await page.goto('/portal/admin/instructores')
  await expect(page).toHaveURL(/\/restablecer/)
  expect(calls).not.toContain('/rest/v1/rpc/admin_members_with_access')
  const response = await page.request.get('/media/' + pending.id)
  expect(response.status()).toBe(404)
  await page.getByLabel('Contraseña').fill('nueva-clave-de-prueba')
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(page).toHaveURL(/\/acceso/)
  expect(forced).toBe(false)
})

test('alta de administradores solo para el principal y con temporal de una vista', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/administradores')
  const open = page.getByText('Nuevo administrador')
  await expect(open).toHaveCount(0)
  owner = true
  await page.reload()
  await open.click()
  await page.getByLabel('Nombre', { exact: true }).fill('María')
  await page.getByLabel('Usuario', { exact: true }).fill('Maria')
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Crear administrador' }).click()
  await expect(page.getByLabel('Contraseña temporal')).toHaveValue(/^.{36}$/)
  expect(issued).toBe('MARIA')
  expect(created[0]).toMatch(/@login.xdaw.invalid$/)
  await page.getByText('Cerrar y ocultar').click()
  await expect(page.getByLabel('Contraseña temporal')).toHaveCount(0)
})

test('no duplica KLAU ni un alta parcial y revalida al principal', async ({ page }) => {
  role = 'admin'
  owner = true
  await page.goto('/portal/admin/administradores')
  await page.getByText('Nuevo administrador').click()
  await page.getByLabel('Nombre', { exact: true }).fill('Klaudio')
  const handle = page.getByLabel('Usuario', { exact: true })
  const submit = page.getByRole('button', { name: 'Crear administrador' })
  page.on('dialog', d => d.accept())
  await handle.fill('klau')
  await submit.click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('reservados')
  partial = true
  await handle.fill('Maria')
  await submit.click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('incompleta')
  partial = owner = false
  await submit.click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('no disponible')
  expect(calls).not.toContain('/auth/v1/admin/users')
})

test('ANYMUZZ reinicia KLAU sin crear otra cuenta', async ({ page }) => {
  role = 'admin'
  owner = true
  member = { ...pending, name: 'Klaudio', username: 'KLAU', role: 'admin', status: 'active' }
  await page.goto('/portal/admin/administradores')
  await page.getByText('Revisar').click()
  page.on('dialog', d => d.accept())
  const reset = page.getByText('Reiniciar contraseña')
  owner = false
  await reset.click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('no disponible')
  expect(member.must_change_password).toBe(false)
  owner = true
  await reset.click()
  await expect(page.getByLabel('Contraseña temporal')).toHaveValue(/^.{36}$/)
  expect(member.must_change_password).toBe(true)
  expect(created).toHaveLength(0)
})

test('una sesión no verificada no permite establecer una contraseña', async ({ page, context }) => {
  await context.clearCookies()
  await page.goto('/restablecer')
  await expect(page.getByLabel('Contraseña')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled()
})

test('reiniciar exige confirmación y conserva el nivel y los permisos', async ({ page }) => {
  role = 'admin'
  await page.goto('/portal/admin/instructores')
  const row = page.getByRole('row').filter({ hasText: pending.email })
  await row.locator('summary').click()
  page.once('dialog', d => d.accept())
  await row.getByText('Reiniciar contraseña').click()
  await expect(row.getByLabel('Contraseña temporal')).toHaveValue(/^.{36}$/)
  expect(member).toMatchObject({ must_change_password: true, level_id: 1, can_video: true })
})

test('cambiar la propia contraseña utiliza la sesión sin usar Auth Admin', async ({ page }) => {
  role = 'admin'
  owner = true
  await page.goto('/portal/perfil')
  await page.getByText('Cambiar mi contraseña').click()
  await page.getByLabel('Contraseña').fill('personal-de-prueba')
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await expect(page).toHaveURL(/\/acceso\?mensaje=/)
  expect(calls).toContain('/auth/v1/logout')
  expect(calls.some(call => call.startsWith('/auth/v1/admin'))).toBe(false)
})
