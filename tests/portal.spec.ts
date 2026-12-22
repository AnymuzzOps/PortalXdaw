import { expect, test } from '@playwright/test'
import { licenseStatus } from '../lib/demo'

for (const width of [320, 375, 430, 768, 1440]) {
  test(`navegación y ancho de página a ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Bienvenido a tu espacio XDAW/ })).toBeVisible()
    await expect(page.getByText('Modo demostración')).toBeVisible()
    if (width < 1024) await page.getByText('Menú', { exact: true }).click()
    await page.getByRole('link', { name: 'Mi perfil', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Nombre', exact: true })).toBeDisabled()
    for (const path of ['/demo', '/demo/videos', '/demo/documentos', '/demo/licencias', '/demo/admin/instructores', '/acceso']) {
      await page.goto(path)
      await expect(page.locator('#contenido h1')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  })
}

test('las rutas de demostración no conceden una sesión', async ({ page, request }) => {
  await page.goto('/demo/admin')
  await expect(page.getByRole('heading', { name: 'Administración', exact: true })).toBeVisible()
  await page.goto('/portal/admin')
  await expect(page).toHaveURL(/\/acceso$/)
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  expect((await request.get('/media/10000000-0000-4000-8000-000000000000')).status()).toBe(404)
  expect((await request.get('/api/directorio')).status()).toBe(503)
})

test('biblioteca filtra y abre una ficha de ejemplo', async ({ page }) => {
  await page.goto('/demo/videos')
  await page.getByLabel('Categoría').selectOption('Técnica')
  await page.getByRole('button', { name: 'Buscar' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await page.getByRole('link', { name: 'Ver video: Fundamentos de técnica Exotic' }).click()
  await expect(page.getByText(/Vista de ejemplo/)).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
})

test('registro, recuperación y acceso denegado tienen pantallas diferenciadas', async ({ page }) => {
  for (const [path, title] of [
    ['/registro', 'Registro de instructor'], ['/recuperar', 'Recuperar contraseña'],
    ['/restablecer', 'Restablecer contraseña'], ['/denegado', 'Acceso denegado'],
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  }
})

test('estado de licencia usa fecha civil de Chile y respeta inicio y activación', () => {
  const now = new Date('2026-11-30T02:30:00Z')
  const license = { id: '1', type: 'Instructor', starts: '2026-11-01', expires: '2026-11-29', enabled: true }
  expect(licenseStatus(license, now)).toBe('Próxima a vencer')
  expect(licenseStatus({ ...license, expires: '2026-11-28' }, now)).toBe('Vencida')
  expect(licenseStatus({ ...license, starts: '2026-12-01', expires: '2027-01-01' }, now)).toBe('Programada')
  expect(licenseStatus({ ...license, expires: '2027-01-01' }, now)).toBe('Vigente')
  expect(licenseStatus({ ...license, enabled: false }, now)).toBe('Inactiva')
})

test('los accesos móviles conservan la vigencia entre inicio y licencia', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/demo')
  const dock = page.getByRole('navigation', { name: 'Accesos móviles' })
  await expect(dock.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page')
  const validity = await page.locator('meter').evaluateAll(meters => meters.map(element => {
    const meter = element as HTMLMeterElement
    return { days: meter.value, percent: Math.round(100 * meter.value / meter.max) }
  }))
  await dock.getByRole('link', { name: 'Licencia' }).click()
  await expect(page.getByRole('heading', { name: 'Mi licencia', exact: true })).toBeVisible()
  await expect(dock.getByRole('link', { name: 'Licencia' })).toHaveAttribute('aria-current', 'page')
  if (validity.length) {
    await expect(page.locator('.ring strong')).toHaveText(String(validity[0].days))
    await expect(page.locator('.ring small')).toHaveText(validity[0].percent + '% de vigencia')
  } else {
    await expect(page.locator('.ring')).toHaveCount(0)
  }
  await dock.getByRole('link', { name: 'Perfil' }).click()
  await expect(page.locator('.directory-card h2')).toHaveText(await page.getByRole('textbox', { name: 'Nombre', exact: true }).inputValue())
})
