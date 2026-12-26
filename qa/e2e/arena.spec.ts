import { test, expect, type Page, type APIRequestContext } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"

const QA = path.resolve(__dirname, "..")
const seed = (options: object = {}) => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/e2e_seed.py`, JSON.stringify(options)], { encoding: "utf8" }))
const shot = (page: Page, name: string) => page.screenshot({ path: `${QA}/artifacts/${name}.png` })
const docker = (verb: "pause" | "unpause") => execFileSync("docker", [verb, "codearena-qa-mqtt-1"])

async function login(page: Page, username: string, password: string) {
  await page.goto("/")
  await page.getByRole("navigation").getByRole("button", { name: "Iniciar sesión" }).click()
  await page.fill("#username", username)
  await page.fill("#password", password)
  await page.getByRole("dialog").getByRole("button", { name: "Iniciar Sesión" }).click()
  await expect(page.getByRole("dialog")).toBeHidden()
}
// En móvil la barra de navegación está plegada: se inicia sesión por token.
async function login2(page: Page, d: any) {
  await page.goto("/")
  const { access_token } = await (await page.request.post("/backend/auth/login", { form: { username: d.p1, password: d.pw } })).json()
  await page.evaluate(t => localStorage.setItem("token", t), access_token)
}
async function solve(page: Page, title: string, code: string) {
  await page.getByText(title, { exact: true }).click()
  await page.locator("textarea").fill(code)
  await page.getByRole("button", { name: "Enviar solución" }).click()
}
async function submitApi(request: APIRequestContext, d: any, user: string, i: number) {
  const { access_token } = await (await request.post("/backend/auth/login", { form: { username: user, password: d.pw } })).json()
  return request.post(`/backend/competition/submission/${d.comp}/${d.probs[i]}`, {
    headers: { Authorization: `Bearer ${access_token}` }, data: { source_code: d.sol, language_id: 71 },
  })
}

test("flujo completo: login, respuesta incorrecta, AC, puntos y ranking en vivo", async ({ page, browser }) => {
  const d = seed()
  const viewer = await (await browser.newContext()).newPage()
  await viewer.goto(`/ranking/${d.comp}`)
  await expect(viewer.getByText(/Quetzales/)).toBeVisible()
  await viewer.waitForTimeout(1500)
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await solve(page, "Suma 0", "print(0)")
  await expect(page.getByText(/respuesta incorrecta/i).first()).toBeVisible()
  await page.locator("textarea").fill(d.sol)
  await page.getByRole("button", { name: "Enviar solución" }).click()
  await expect(page.getByText("¡AC! +100 puntos").first()).toBeVisible()
  await shot(page, "competencia")
  await expect(viewer.locator("p", { hasText: /^100$/ })).toBeVisible({ timeout: 5000 })
  await shot(viewer, "ranking")
})

test("admin crea una competencia desde el asistente", async ({ page }) => {
  const d = seed(), title = `Asistente ${d.comp}`
  await login(page, d.adm, d.pw)
  await page.goto("/admin/create")
  await page.waitForTimeout(500)
  await shot(page, "crear")
  await page.locator("input:not([type=date]):not([type=time]):not([type=number])").first().fill(title)
  await page.locator("textarea").first().fill("Descripción")
  await page.locator("input[type=date]").fill("2030-01-15")
  await page.locator("input[type=time]").fill("09:00")
  await page.getByRole("button", { name: /Siguiente/ }).click()
  await expect(page.getByRole("switch", { name: "Puntaje variable" })).toBeChecked()
  await expect(page.getByLabel("Resta por fallo (pts)")).toHaveValue("1") // 10 % de un fácil de 10
  await shot(page, "crear-puntaje")
  await page.getByRole("button", { name: /Siguiente/ }).click()
  await expect(page.getByText(/banco/i).first()).toBeVisible()
  await shot(page, "crear-problemas")
})

test("registro con contraseña corta explica el motivo", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("navigation").getByRole("button", { name: "Registrarse" }).click()
  await page.fill("#name", "corto"); await page.fill("#register-email", "corto@x.co"); await page.fill("#register-password", "123")
  await page.getByRole("button", { name: "Crear Cuenta" }).click()
  const error = page.locator("p.text-danger")
  await expect(error).toBeVisible()
  await shot(page, "registro-error")
  await expect(error).toContainText(/8 caracteres/)
})

test("unirse con un código inexistente muestra un error", async ({ page }) => {
  const d = seed()
  await login(page, d.solo, d.pw)
  await page.getByRole("button", { name: "Unirme al Equipo" }).click()
  await page.fill("#team-code", "ZZZZZZ")
  const res = page.waitForResponse(/teams\/join/)
  await page.getByRole("button", { name: "Unirse al Equipo" }).click()
  expect((await res).status()).toBe(404)
  await expect(page.getByText(/no encontrado/i)).toBeVisible({ timeout: 3000 })
})

test("cerrar y reabrir un problema conserva el código", async ({ page }) => {
  const d = seed()
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await page.getByText("Suma 0", { exact: true }).click()
  await page.locator("textarea").fill("codigo = 'una hora de trabajo'")
  await page.getByRole("button", { name: "Cerrar", exact: true }).click()
  await page.getByText("Suma 0", { exact: true }).click()
  await expect(page.locator("textarea")).toHaveValue(/una hora/)
  await page.reload()
  await page.getByText("Suma 0", { exact: true }).click()
  await expect(page.locator("textarea")).toHaveValue(/una hora/)
})

test("sesión vencida: al entrar otro usuario no hereda el equipo anterior", async ({ page }) => {
  const d = seed()
  await login(page, d.p1, d.pw)
  await page.evaluate(() => localStorage.setItem("token", "vencido"))
  await login(page, d.solo, d.pw)
  await expect(page.getByText("Tu Código de Equipo")).toHaveCount(0, { timeout: 3000 })
})

test("con el broker caído el ranking se actualiza por otra vía", async ({ page, request }) => {
  const d = seed()
  await login(page, d.r1, d.pw)
  await page.goto(`/ranking/${d.comp}`)
  await expect(page.getByText(/Quetzales/)).toBeVisible()
  docker("pause")
  try {
    expect((await submitApi(request, d, d.p1, 0)).status()).toBe(200)
    await expect(page.locator("p", { hasText: /^100$/ })).toBeVisible({ timeout: 20_000 })
  } finally { docker("unpause") }
})

test("la posición propia se actualiza cuando puntúa un rival", async ({ page, request }) => {
  const d = seed()
  await submitApi(request, d, d.p1, 0)
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await expect(page.getByText("1 de 2")).toBeVisible()
  await page.waitForTimeout(1500)
  await submitApi(request, d, d.r1, 2)
  await expect(page.getByText("2 de 2")).toBeVisible({ timeout: 5000 })
})

test("móvil: ranking y competencia sin desborde horizontal", async ({ browser }) => {
  const d = seed()
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  const over: Record<string, number> = {}
  await login2(page, d)
  for (const [n, u] of [["inicio", "/"], ["ranking", `/ranking/${d.comp}`], ["competencia", `/competition/${d.comp}`]]) {
    await page.goto(u); await page.waitForTimeout(1000); await shot(page, `movil-${n}`)
    over[n] = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  }
  expect(over).toEqual({ inicio: 0, ranking: 0, competencia: 0 })
})

const POLICY = { orderStep: 5, orderFloor: 50, failPenalty: null, minShare: 30 }

test("puntaje variable: el valor baja por orden y por fallos, con desglose", async ({ page, request }) => {
  const d = seed({ scoringPolicy: POLICY })
  await submitApi(request, d, d.r1, 1)
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await expect(page.getByText("Vale 190 de 200: 1 equipo lo resolvió antes")).toBeVisible()
  await solve(page, "Suma 1", "print(3)") // pasa el ejemplo y falla el caso 2
  await expect(page.getByText(/resta 10 puntos/).first()).toBeVisible()
  await expect(page.getByText(/Vale 180 de 200/).first()).toBeVisible()
  await page.locator("textarea").fill(d.sol)
  await page.getByRole("button", { name: "Enviar solución" }).click()
  await expect(page.getByText("¡AC! +180 puntos · 2.º en resolver · 1 fallo")).toBeVisible()
  await shot(page, "puntaje-variable")
})

test("ranking congelado: oculta los puntos nuevos hasta que el admin revela", async ({ page, browser, request }) => {
  const d = seed({ minutesAgo: 45, freezeMinutes: 30 })
  expect((await submitApi(request, d, d.p1, 0)).status()).toBe(200)
  await page.goto(`/ranking/${d.comp}`)
  await expect(page.getByText(/Ranking congelado/)).toBeVisible()
  await expect(page.locator("p", { hasText: /^100$/ })).toHaveCount(0)
  await shot(page, "ranking-congelado")

  const player = await (await browser.newContext()).newPage()
  await login(player, d.p1, d.pw)
  await player.goto(`/competition/${d.comp}`)
  await expect(player.getByText("❄️ Congelada")).toBeVisible()
  await shot(player, "competencia-congelada")

  const admin = await (await browser.newContext()).newPage()
  await login(admin, d.adm, d.pw)
  await admin.goto(`/ranking/${d.comp}`)
  await admin.getByRole("button", { name: "Ver el real" }).click()
  await expect(admin.getByText(/no público/)).toBeVisible()
  await expect(admin.locator("p", { hasText: /^100$/ })).toBeVisible()

  const { access_token } = await (await request.post("/backend/auth/login", { form: { username: d.adm, password: d.pw } })).json()
  const closed = await request.patch(`/backend/competition/${d.comp}`, { headers: { Authorization: `Bearer ${access_token}` }, data: { status: "completed" } })
  expect(closed.status()).toBe(200)
  await admin.goto("/admin/dashboard")
  admin.on("dialog", dialog => dialog.accept())
  const card = admin.locator("[data-slot=card]", { hasText: d.title })
  await expect(card.getByText(/sigue oculto/)).toBeVisible()
  await shot(admin, "admin-revelar")
  await card.getByRole("button", { name: "Revelar resultado" }).click()
  await expect(page.locator("p", { hasText: /^100$/ })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText("Podio final de la competencia")).toBeVisible()
})

test("con el broker caído, el aviso no tapa Enviar solución", async ({ page }) => {
  const d = seed()
  docker("pause")
  try {
    await login(page, d.p1, d.pw)
    await page.goto(`/competition/${d.comp}`)
    await expect(page.getByText(/Sin conexión en vivo/)).toBeVisible({ timeout: 20_000 })
    await solve(page, "Suma 0", d.sol)
    await expect(page.getByText("¡AC! +100 puntos").first()).toBeVisible({ timeout: 10_000 })
  } finally { docker("unpause") }
})

test("un equipo no inscrito ve el aviso y ningún enunciado", async ({ page }) => {
  const d = seed({ teams: [] })
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await expect(page.getByText(/no está inscrito/)).toBeVisible()
  await page.getByText("Suma 0", { exact: true }).click()
  await expect(page.locator("textarea")).toHaveCount(0)
})

test("cerrar sesión borra los borradores", async ({ page }) => {
  const d = seed()
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await page.getByText("Suma 0", { exact: true }).click()
  await page.locator("textarea").fill("secreto del equipo")
  await page.getByRole("button", { name: "Cerrar", exact: true }).click()
  await page.getByRole("button", { name: "Cerrar sesión" }).click()
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).not.toContain("secreto")
})

test("el admin mueve a un usuario de equipo", async ({ page }) => {
  const d = seed()
  await login(page, d.adm, d.pw)
  await page.goto("/admin/dashboard")
  page.on("dialog", dialog => dialog.accept())
  await page.getByRole("tab", { name: "Usuarios" }).click()
  await page.getByLabel(`Equipo de ${d.solo}`).click()
  await page.getByRole("option", { name: `Jaguares ${d.title.split(" ").pop()}` }).click()
  await expect(page.getByLabel(`Equipo de ${d.solo}`)).toContainText("Jaguares")
})

test("editar una competencia conserva sus casos y guarda la política", async ({ page, request }) => {
  const d = seed()
  await login(page, d.adm, d.pw)
  await page.goto("/admin/dashboard")
  await page.locator("[data-slot=card]", { hasText: d.title }).getByRole("button", { name: "Editar" }).click()
  await page.getByRole("switch", { name: "Puntaje variable" }).click()
  await page.getByRole("button", { name: "Guardar cambios" }).click()
  await expect(page.getByText("Competencia actualizada")).toBeVisible()
  const token = await page.evaluate(() => localStorage.getItem("token"))
  const res = await request.get(`/backend/competition/${d.comp}/problems/${d.probs[0]}/testcases`, { headers: { Authorization: `Bearer ${token}` } })
  expect((await res.json()).cases).toHaveLength(2)
})

test("degradado de marca: texto legible en ambos temas, también al pasar el cursor", async ({ page }) => {
  const d = seed()
  await login(page, d.solo, d.pw)
  for (const theme of ["light", "dark"]) {
    await page.evaluate(t => localStorage.setItem("theme", t), theme)
    await page.reload()
    const button = page.getByRole("button", { name: "Crear Nuevo Equipo" })
    await button.hover()
    await page.waitForTimeout(400)
    const worst = await button.evaluate(el => {
      const cv = document.createElement("canvas").getContext("2d")!
      const cs = getComputedStyle(el), brightness = Number(cs.filter.match(/brightness\((.+?)\)/)?.[1] ?? 1)
      const lum = (color: string) => {
        cv.fillStyle = color; cv.fillRect(0, 0, 1, 1)
        const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map(v => Math.min(1, v * brightness / 255)).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        return .2126 * r + .7152 * g + .0722 * b
      }
      const text = lum(cs.color)
      return Math.min(...["--brand-from", "--brand-to"].map(v => {
        const [a, b] = [text, lum(cs.getPropertyValue(v))].sort((x, y) => y - x)
        return (a + .05) / (b + .05)
      }))
    })
    expect(worst, theme).toBeGreaterThanOrEqual(4.5)
  }
})

test("inicio: solo se mueven las competencias en vivo, y nada con movimiento reducido", async ({ page }) => {
  seed()
  // Cuántos elementos se animan en bucle, dentro y fuera de las tarjetas en vivo.
  const looping = () => page.evaluate(() => {
    const all = [...document.querySelectorAll("*")].filter(el => {
      const cs = getComputedStyle(el); return cs.animationName !== "none" && cs.animationIterationCount === "infinite"
    })
    const inside = all.filter(el => el.closest(".competition-card")).length
    return { live: inside, rest: all.length - inside }
  })
  await page.goto("/")
  await expect(page.locator(".competition-card").first()).toBeVisible()
  const moving = await looping()
  expect(moving.live).toBeGreaterThan(0)
  expect(moving.rest).toBe(0)
  await page.emulateMedia({ reducedMotion: "reduce" })
  expect(await looping()).toEqual({ live: 0, rest: 0 })
})

test("detalles de una competencia activa: el admin no puede inscribirse, un participante sí", async ({ page, browser }) => {
  const d = seed({ teams: [] })
  const player = await (await browser.newContext()).newPage()
  for (const [who, user, offers] of [[page, d.adm, 0], [player, d.p1, 1]] as const) {
    await login(who, user, d.pw)
    await who.getByRole("listitem").or(who.getByRole("region", { name: "Competencia en vivo" })).filter({ hasText: d.title }).getByRole("button", { name: "Ver detalles" }).click()
    const dialog = who.getByRole("dialog")
    await expect(dialog.getByText("Sistema de Puntuación")).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Unirme con mi Equipo" })).toHaveCount(offers)
    await expect(dialog.getByText("Ya estás inscrito")).toHaveCount(0)
  }
})

test("ranking: muestra cuánto tardó quien resolvió, desde que abrió el problema", async ({ page }) => {
  const d = seed()
  await login(page, d.p1, d.pw)
  await page.goto(`/competition/${d.comp}`)
  await page.getByText("Suma 0", { exact: true }).click()
  await page.waitForTimeout(3000)
  await page.locator("textarea").fill(d.sol)
  await page.getByRole("button", { name: "Enviar solución" }).click()
  await expect(page.getByText(/¡AC!/).first()).toBeVisible()
  await page.goto(`/ranking/${d.comp}`)
  await expect(page.getByText(/último: Suma 0 \(resuelto en 0:00:0[3-8]\)/)).toBeVisible()
  await shot(page, "ranking-tiempo")
})

test("horas en Bogotá desde un navegador en UTC", async ({ browser }) => {
  const d = seed({ date: "2031-07-01T03:30:00+00:00" })
  const page = await (await browser.newContext({ timezoneId: "UTC" })).newPage()
  await login(page, d.adm, d.pw)
  const card = page.getByTestId("competition").filter({ hasText: d.title })
  await expect(card.getByText(/30 de junio.*10:30/)).toBeVisible()
  await page.goto("/admin/create")
  for (const start of ['"2026-07-01T09:00:00"', "2026-07-01T09:00:00", '"2026-07-01T14:00:00Z"']) {
    await page.getByRole("button", { name: "Importar desde YAML" }).click()
    await page.getByPlaceholder("Pega aquí el YAML...").fill(`title: "Prueba"\nstart_time: ${start}\n`)
    await page.getByRole("button", { name: "Importar YAML" }).click()
    await expect(page.locator("input[type=time]")).toHaveValue("09:00")
    await expect(page.locator("input[type=date]")).toHaveValue("2026-07-01")
    await page.locator("input[type=time]").fill("00:00")
  }
})

test("crear equipo: la ventana se cierra y aparece el código", async ({ page }) => {
  const d = seed()
  await login(page, d.solo, d.pw)
  await page.getByRole("button", { name: "Crear Nuevo Equipo" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Nombre del equipo").fill("Equipo nuevo")
  await dialog.getByRole("button", { name: /Crear/ }).click()
  await expect(page.getByText("Tu Código de Equipo")).toBeVisible()
  await expect(dialog).toBeHidden()
  await page.waitForTimeout(3000)
  await expect(dialog).toBeHidden()
})
