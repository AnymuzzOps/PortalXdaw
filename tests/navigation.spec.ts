import { expect, test } from '@playwright/test'

for (const width of [375, 1440]) {
  test(`mantiene la interfaz durante la navegación lenta a ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 })
    const nav = page.locator(width < 1024 ? '.dock' : '.sidebar nav')
    const documents: string[] = []
    page.on('request', request => {
      if (request.resourceType() === 'document') documents.push(request.url())
    })
    await page.route('**/demo/videos**', async route => {
      if (route.request().headers().rsc) await new Promise(resolve => setTimeout(resolve, 750))
      await route.continue()
    })
    await page.goto('/demo')
    await expect(nav.getByText('Inicio')).toHaveAttribute('aria-current', 'page')
    const frame = await page.locator('.sidebar, .topbar, .dock').elementHandles()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await nav.getByText('Videos').click()
    await expect(nav.getByRole('status')).toBeVisible()
    await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible()
    await expect(nav.getByText('Inicio')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { name: 'Biblioteca audiovisual' })).toBeInViewport()
    await expect(nav.getByText('Videos')).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('status')).toHaveCount(0)
    await page.getByLabel('Categoría').selectOption('Técnica')
    await page.getByRole('button', { name: 'Buscar' }).click()
    await expect(page.getByRole('article')).toHaveCount(1)
    await nav.getByText(/Admin/).click()
    await page.locator('.tabs').getByText('Instructores').click()
    await expect(nav.getByText(/Admin/)).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('.tabs [aria-current]')).toHaveText('Instructores')
    await page.goBack()
    await expect(page.locator('.tabs [aria-current]')).toHaveText('Resumen')
    expect(documents).toHaveLength(1)
    expect(frame).toHaveLength(3)
    for (const element of frame) expect(await element.evaluate(node => node.isConnected)).toBe(true)
  })
}

test('una sección desconocida permite volver al inicio', async ({ page }) => {
  await page.goto('/demo/desconocida')
  await expect(page.getByRole('heading', { name: 'Página no encontrada' })).toBeVisible()
  await page.getByRole('link', { name: 'Volver al inicio' }).click()
  await expect(page.getByRole('heading', { name: /Bienvenido/ })).toBeVisible()
})
