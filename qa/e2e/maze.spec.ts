import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { cheapestRoute, generateMaze, type MazeDifficulty, type MazeSize } from "../../frontend/src/lib/maze-generator"

const QA = path.resolve(__dirname, "..")
const seed = () => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/gallery_seed.py`, "e2e"], { encoding: "utf8" }))
const shot = (page: Page, name: string) => page.screenshot({ path: `${QA}/artifacts/laberinto/${name}.png` })
const SHARE = { easy: 0.4, medium: 0.6, hard: 0.8 }

async function login(page: Page, username: string, password: string, theme = "dark") {
  await page.goto("/")
  const res = await page.request.post("/backend/auth/login", { form: { username, password } })
  await page.evaluate(([t, th]) => { localStorage.setItem("token", t); localStorage.setItem("theme", th) }, [(await res.json()).access_token, theme])
}
async function generate(page: Page, d: any, size = "Largo") {
  await login(page, d.admin, d.pw)
  await page.goto("/admin/dashboard")
  await page.locator("[data-slot=card]", { hasText: "Copa e2e" }).first().getByRole("button", { name: "Laberinto" }).click()
  await page.getByRole("button", { name: size, exact: true }).click()
  await page.getByRole("button", { name: /^Generar/ }).click()
}
const points = async (page: Page) => Number(await page.getByTestId("maze-points").textContent())

test("generador: meta alcanzable, precio según dificultad, sin cruces ni nombres repetidos", () => {
  const seen = new Set<string>(), sizes: Record<string, number[]> = {}
  for (const size of ["short", "medium", "long"] as MazeSize[]) for (const difficulty of ["easy", "medium", "hard"] as MazeDifficulty[])
    for (const budget of [100, 900, 3000]) for (let s = 0; s < 100; s++) {
      const maze = generateMaze({ size, difficulty, budget, seed: s }), id = `${size} ${difficulty} ${budget} ${s}`
      const route = cheapestRoute(maze)!
      expect(route, id).toBeGreaterThan(0)
      expect(route, id).toBeLessThanOrEqual(budget * SHARE[difficulty])
      expect(route, id).toBeGreaterThan(budget * SHARE[difficulty] * 0.75)
      expect(new Set(maze.nodes.map(n => n.label)).size, id).toBe(maze.nodes.length)
      const at = new Map(maze.nodes.map(n => [n.id, n]))
      const lines = maze.doors.map(x => [at.get(x.from_node)!, at.get(x.to_node)!])
      const problems = [
        ...maze.nodes.filter(n => cheapestRoute({ ...maze, goalNodeId: n.id }) === null).map(n => `${n.label} inalcanzable`),
        ...maze.nodes.filter(n => Math.min(n.x, n.y) < 0 || Math.max(n.x, n.y) > 100).map(n => `${n.label} fuera del lienzo`),
        ...lines.flatMap(([a, b]) => lines.filter(([e, f]) => Math.abs(a.x - e.x) < 3 && Math.abs(b.x - f.x) < 3 && (a.y - e.y) * (b.y - f.y) < 0)
          .map(([e, f]) => `${a.label}-${b.label} cruza ${e.label}-${f.label}`)),
      ]
      expect(problems, id).toEqual([])
      expect(maze.nodes.some(n => n.label.startsWith("Sala")), id).toBe(false)
      const [min, max] = { short: [8, 14], medium: [16, 26], long: [28, 50] }[size]
      expect(maze.nodes.length, id).toBeGreaterThanOrEqual(min)
      expect(maze.nodes.length, id).toBeLessThanOrEqual(max)
      sizes[size] = [...(sizes[size] ?? []), maze.nodes.length]
      seen.add(JSON.stringify(maze))
    }
  for (const [size, all] of Object.entries(sizes)) console.log(size, "salas:", Math.min(...all), Math.round(all.reduce((a, b) => a + b) / all.length), Math.max(...all))
  expect(seen.size).toBeGreaterThan(2600)
})

test("el administrador genera, ajusta, guarda y recupera un laberinto", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const d = seed()
  await generate(page, d)
  const summary = page.getByTestId("maze-summary")
  await expect(summary).toContainText("de los 900 puntos")
  await page.waitForTimeout(800); await shot(page, "admin")
  const first = await summary.textContent()
  await expect(async () => {
    await page.getByRole("button", { name: "Generar otro" }).click()
    expect(await summary.textContent()).not.toBe(first)
  }).toPass()
  await page.getByRole("button", { name: "Ajustar a mano" }).click()
  await page.waitForTimeout(400); await shot(page, "admin-manual")
  await page.getByRole("button", { name: "Volver a la vista previa" }).click()
  const saved = await summary.textContent()
  // La siembra deja a un equipo dentro del laberinto anterior.
  const warned = new Promise<string>(resolve => page.once("dialog", x => { resolve(x.message()); x.accept() }))
  await page.getByRole("button", { name: "Guardar laberinto" }).click()
  expect(await warned).toContain("1 equipo ya avanzó")
  await expect(page.getByText("Laberinto guardado")).toBeVisible()
  await page.reload()
  await page.locator("[data-slot=card]", { hasText: "Copa e2e" }).first().getByRole("button", { name: "Laberinto" }).click()
  await expect(summary).toHaveText(saved!)
})

test("un equipo abre puertas, vuelve a una pendiente y gana puntos desde el mapa", async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const d = seed()
  await generate(page, d)
  page.once("dialog", x => x.accept())
  await page.getByRole("button", { name: "Guardar laberinto" }).click()
  await expect(page.getByText("Laberinto guardado")).toBeVisible()
  await login(page, d.player, d.pw)
  await page.goto(`/competition/${d.live}`)
  const names = page.waitForResponse(r => r.url().includes("/state"))
  await page.getByRole("tab", { name: "Laberinto" }).click()
  const map = page.getByTestId("maze-map"), card = map.locator("[data-card]")
  const { config } = await (await names).json()
  expect(config.nodes.filter((n: any) => n.label).length, "solo se conoce lo visitado").toBeLessThan(config.nodes.length)
  await expect(card.first()).toBeVisible()
  await page.waitForTimeout(900); await shot(page, "jugador-inicio")

  // Con un clic se elige; con el segundo se gasta.
  const total = await points(page), pending = await card.count()
  const cost = Number(await card.first().locator(".font-mono").textContent())
  await card.first().click()
  await expect(card.first()).toContainText("Abrir puerta")
  expect(await points(page)).toBe(total)
  await card.first().click()
  await expect.poll(() => points(page)).toBe(total - cost)
  await expect(map).toContainText("2 salas")

  // Otra puerta de la entrada, elegida desde la sala nueva.
  if (pending > 1) {
    const far = map.locator('g[data-door][aria-label$="en Entrada"]').first()
    await page.waitForTimeout(800)
    await far.press("Enter") // con el ratón, la barra inferior podría taparla según el mapa
    const go = card.filter({ hasText: "Ir y abrir" })
    if (await go.count()) { await go.click(); await expect(map).toContainText("3 salas") }
  }

  // Ninguna esquina queda sin color, tampoco al arrastrar hasta el límite o alejar.
  const box = (await map.boundingBox())!
  const covered = () => page.evaluate(b => [[8, 8], [b.width - 8, 8], [8, b.height - 8], [b.width - 8, b.height - 8], [b.width / 2, 8]]
    .every(([x, y]) => document.elementsFromPoint(b.x + x, b.y + y).some(e => e.hasAttribute("data-zone"))), box)
  await page.waitForTimeout(700)
  expect(await covered()).toBe(true)
  for (const [dx, dy] of [[600, 400], [-900, -500]]) {
    await page.mouse.move(box.x + 700, box.y + 260); await page.mouse.down()
    await page.mouse.move(box.x + 700 + dx, box.y + 260 + dy, { steps: 6 }); await page.mouse.up()
    expect(await covered()).toBe(true)
  }
  for (let i = 0; i < 8; i++) await map.getByRole("button", { name: "Alejar" }).click()
  await page.waitForTimeout(700)
  expect(await covered()).toBe(true)
  await shot(page, "jugador-alejado")

  // Ganar puntos lleva a la lista de problemas, sin los resueltos.
  const before = await points(page)
  await map.getByRole("button", { name: "Ganar puntos" }).click()
  await expect(page.getByRole("tab", { name: "Problemas" })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("button", { name: "Resueltos ocultos" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Resolver", exact: true })).toHaveCount(2)
  await page.getByText("Ruta más corta en la grilla", { exact: true }).click()
  await page.locator("textarea").fill("a,b=map(int,input().split());print(a+b)")
  await page.getByRole("button", { name: "Enviar solución" }).click()
  await expect(page.getByText("¡AC! +200 puntos").first()).toBeVisible()
  await page.getByRole("button", { name: "Cerrar", exact: true }).click()
  await page.getByRole("tab", { name: "Laberinto" }).click()
  await expect.poll(() => points(page)).toBe(before + 200)

  // Se sigue abriendo mientras alcance, para ver el mapa avanzado.
  for (let i = 0; i < 9; i++) {
    const open = card.filter({ hasText: /Tecla/ })
    if (await open.count()) await open.last().click()
    else {
      await map.getByRole("button", { name: "Ver todo", exact: true }).click(); await page.waitForTimeout(700)
      await map.locator("g[data-door][role=button]").last().click()
      if (!await card.filter({ hasText: /Ir y abrir/ }).count()) break
    }
    await card.filter({ hasText: /Abrir puerta|Ir y abrir/ }).click()
    await page.waitForTimeout(900)
  }
  await page.waitForTimeout(1200)
  await shot(page, "jugador-avanzado")
  await page.evaluate(() => localStorage.setItem("theme", "light")); await page.reload()
  await page.getByRole("tab", { name: "Laberinto" }).click(); await page.waitForTimeout(1500)
  await shot(page, "jugador-claro")
})
