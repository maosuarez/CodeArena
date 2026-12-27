import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"

const QA = path.resolve(__dirname, "..")
const seed = (tag = "e2e") => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/gallery_seed.py`, tag], { encoding: "utf8" }))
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
  seed("par") // otra en vivo, para que haya al menos dos
  const d = seed()
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Bienvenido a CodeArena" })).toBeVisible()
  await expect(page.getByTestId("competition").first()).toBeVisible()
  // Cada estado se distingue por su altura, y solo lo que sigue vigente se mueve.
  const card = (title: string) => page.getByTestId("competition").filter({ hasText: title }).first()
  const box = async (title: string) => (await card(title).boundingBox())!
  const live = await box("Copa e2e"), next = await box("Maratón de Estructuras de Datos"), done = await box("Reto de Bienvenida")
  expect(Math.abs(live.width - next.width)).toBeLessThan(2)
  expect(live.height).toBeGreaterThan(next.height * 1.3)
  // Las en vivo van de a dos por fila en computador y tableta, y de a una en celular.
  const lives = page.getByRole("region", { name: "En vivo ahora" }).getByTestId("competition")
  const pair = async () => [(await lives.nth(0).boundingBox())!, (await lives.nth(1).boundingBox())!]
  for (const [width, perRow] of [[1440, 2], [768, 2], [390, 1]]) {
    await page.setViewportSize({ width, height: 900 })
    // Con espera: entran escalonadas.
    await expect.poll(async () => { const [a, b] = await pair(); return Math.abs(a.y - b.y) < 2 ? 2 : b.y > a.y + a.height ? 1 : 0 }).toBe(perRow)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width === 768) await shot(page, "visitante-tableta")
  }
  await page.setViewportSize({ width: 1440, height: 900 })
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
  const own = card("Copa e2e")
  await expect(own.getByRole("timer")).toContainText(/0:5\d:\d\d$/)
  await expect(own).toContainText("Ya estás inscrito")
  await expect(page.getByTestId("competition").first()).toContainText("Copa e2e")
  await expect(page.getByRole("region", { name: "Salir del Equipo" })).toContainText("Queda 1 cupo")
  await expect(page.getByText("Bienvenido")).toHaveCount(0)
  await shot(page, "equipo-oscuro")
  await own.getByRole("link", { name: "Entrar" }).click()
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
  await expect(own).toContainText("Ya estás inscrito")
  await shot(page, "equipo-claro")
  await login(page, d.solo, d.pw)
  await expect(page.getByRole("button", { name: "Crear Nuevo Equipo" })).toBeVisible()
  await shot(page, "sin-equipo")
  await login(page, d.admin, d.pw)
  await expect(own.getByRole("link", { name: "Ver ranking" })).toBeVisible()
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
