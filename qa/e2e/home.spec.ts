import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"

const QA = path.resolve(__dirname, "..")
const seed = () => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/gallery_seed.py`, "e2e"], { encoding: "utf8" }))
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(1200) // que terminen las entradas y los cambios de color
  await page.screenshot({ path: `${QA}/artifacts/inicio/${name}.png`, fullPage: true })
}
async function login(page: Page, username: string, password: string, theme = "dark") {
  await page.goto("/")
  const res = await page.request.post("/backend/auth/login", { form: { username, password } })
  await page.evaluate(([t, th]) => { localStorage.setItem("token", t); localStorage.setItem("theme", th) }, [(await res.json()).access_token, theme])
  await page.reload()
}

test("inicio: cada quien ve lo suyo, sin errores al cargar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors: string[] = []
  page.on("pageerror", e => errors.push(e.message))
  const d = seed()
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Bienvenido a CodeArena" })).toBeVisible()
  await expect(page.getByTestId("competition").first()).toBeVisible()
  // Cada estado se distingue por tamaño, y solo lo que sigue vigente se mueve.
  const card = (title: string) => page.getByTestId("competition").filter({ hasText: title }).first()
  const box = async (title: string) => (await card(title).boundingBox())!
  const live = await box("Copa e2e"), next = await box("Maratón de Estructuras de Datos"), done = await box("Reto de Bienvenida")
  expect(live.width).toBeGreaterThan(next.width * 1.8)
  expect(next.height).toBeGreaterThan(done.height * 1.8)
  await expect(card("Reto de Bienvenida")).toContainText("Ganó Jaguares")
  await expect(card("Reto de Bienvenida")).toContainText("8 equipos · 9 participantes · 5 problemas")
  await expect(card("Reto de Bienvenida").locator("svg")).toHaveCount(0)
  await page.waitForTimeout(3000)
  await shot(page, "visitante")
  await page.evaluate(() => document.documentElement.classList.toggle("dark"))
  await shot(page, "visitante-otro-tema")
  await page.evaluate(() => document.documentElement.classList.toggle("dark"))
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await shot(page, "visitante-movil")
  await page.setViewportSize({ width: 1440, height: 900 })

  await login(page, d.player, d.pw)
  const hero = page.getByRole("region", { name: "Competencia en vivo" })
  await expect(hero.getByRole("heading", { name: "Copa e2e" })).toBeVisible()
  await expect(hero.getByRole("timer")).toHaveText(/^0:5\d:\d\d$/)
  await expect(hero.locator("li[aria-current]")).toContainText("Quetzales")
  await expect(page.getByRole("region", { name: "Salir del Equipo" })).toContainText("Queda 1 cupo")
  await expect(page.getByText("Bienvenido")).toHaveCount(0)
  await shot(page, "equipo-oscuro")
  await hero.getByRole("link", { name: "Entrar a la competencia" }).click()
  await expect(page).toHaveURL(new RegExp(d.live))
  // El logo lleva al inicio y se anima al pasar el cursor.
  const logo = page.getByRole("link", { name: "CodeArena, ir al inicio" }), icon = logo.locator("div").first()
  const width = (await icon.boundingBox())!.width
  const clip = { x: 80, y: 0, width: 260, height: 64 }
  await page.screenshot({ path: `${QA}/artifacts/inicio/logo-reposo.png`, clip })
  await logo.hover()
  await expect.poll(async () => (await icon.boundingBox())!.width).toBeGreaterThan(width * 1.05)
  await page.screenshot({ path: `${QA}/artifacts/inicio/logo.png`, clip })
  await logo.click()
  await expect(page).toHaveURL(/3000\/$/)

  await login(page, d.player, d.pw, "light")
  await expect(hero.locator("li[aria-current]")).toBeVisible()
  await shot(page, "equipo-claro")
  await login(page, d.solo, d.pw)
  await expect(page.getByRole("button", { name: "Crear Nuevo Equipo" })).toBeVisible()
  await expect(hero).toHaveCount(0)
  await shot(page, "sin-equipo")
  await login(page, d.admin, d.pw)
  await expect(hero.getByRole("link", { name: "Administrar" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Inscribir equipo" })).toHaveCount(0)
  await shot(page, "admin")
  expect(errors).toEqual([])
})

test("la sesión no parece cerrada mientras se verifica ni si el servidor no responde", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const d = seed()
  await login(page, d.player, d.pw)
  let mode: "slow" | "down" | "expired" = "slow"
  await page.route("**/auth/verify", async route => {
    if (mode === "down") return route.fulfill({ status: 503, body: "" })
    if (mode === "expired") return route.fulfill({ status: 401, body: "" })
    await new Promise(r => setTimeout(r, 1500))
    await route.continue()
  })
  const signIn = page.getByRole("button", { name: "Iniciar sesión" })
  await page.reload()
  await expect(page.getByText("Recuperando tu sesión…")).toBeVisible()
  await expect(signIn).toHaveCount(0)
  await shot(page, "cargando")
  await expect(page.getByRole("region", { name: "Tu Código de Equipo" })).toBeVisible()

  mode = "down"
  await page.reload()
  await expect(page.getByText(/Tu sesión sigue guardada/)).toBeVisible()
  await expect(signIn).toHaveCount(0)
  await shot(page, "sin-servidor")
  mode = "slow"
  await page.getByRole("button", { name: "Reintentar ahora" }).click()
  await expect(page.getByRole("region", { name: "Tu Código de Equipo" })).toBeVisible()
  await expect(page.getByText(/Tu sesión sigue guardada/)).toHaveCount(0)

  mode = "expired"
  await page.reload()
  await expect(signIn.first()).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem("token"))).toBeNull()
})
