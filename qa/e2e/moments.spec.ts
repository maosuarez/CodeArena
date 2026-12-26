import { test, expect, devices, type Browser, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { cheapestRoute, generateMaze } from "../../frontend/src/lib/maze-generator"

// Llegada a la meta, cambios de puesto, premiación, encuadre del mapa y celulares.
const QA = path.resolve(__dirname, "..")
const PY = `${QA}/../backend/.venv/bin/python`
const seed = () => JSON.parse(execFileSync(PY, [`${QA}/probes/gallery_seed.py`, "e2e"], { encoding: "utf8" }))
/** Cambia algo directamente en la base de QA. */
const mongo = (code: string) => execFileSync(PY, ["-c", `
import json, pymongo
from datetime import datetime, timedelta, timezone
now = datetime.now(timezone.utc); db = pymongo.MongoClient("mongodb://127.0.0.1:27018")["codearena_audit"]
${code}`], { encoding: "utf8" })
const shot = (page: Page, name: string) => page.screenshot({ path: `${QA}/artifacts/momentos/${name}.png` })
const SUM = "a,b=map(int,input().split());print(a+b)"

async function enter(browser: Browser, d: any, user: string | null, url: string, options: Record<string, unknown> = {}) {
  const { theme = "dark", ...context } = options
  const page = await (await browser.newContext({ baseURL: "http://127.0.0.1:3000", viewport: { width: 1440, height: 900 }, ...context })).newPage()
  page.on("pageerror", e => { throw e })
  await page.goto("/")
  const token = user && (await (await page.request.post("/backend/auth/login", { form: { username: user, password: d.pw } })).json()).access_token
  await page.evaluate(([t, th]) => { if (t) localStorage.setItem("token", t); localStorage.setItem("theme", th!) }, [token, theme as string])
  await page.goto(url)
  return page
}
const post = async (page: Page, url: string, data: object = {}) => {
  const token = await page.evaluate(() => localStorage.getItem("token"))
  return page.request.post(`/backend${url}`, { headers: { Authorization: `Bearer ${token}` }, data })
}
const captain = (d: any, i: number) => d.player.replace("ana_", `cap${i}_`)
const maze = (page: Page) => page.getByRole("tab", { name: "Laberinto" }).click()
async function openDoor(page: Page, id: string) {
  const card = page.locator(`[data-card="${id}"]`)
  if (!/Abrir puerta/.test((await card.textContent())!)) await card.click()
  await card.click()
}

test.describe("llegada a la meta", () => {
  test("la celebra todo el equipo una vez y la barra conserva el logro", async ({ browser }) => {
    const d = seed(), url = `/competition/${d.live}`
    const ana = await enter(browser, d, d.player, url), luis = await enter(browser, d, d.player.replace("ana", "luis"), url)
    const rival = await enter(browser, d, captain(d, 1), url)
    await luis.getByText("Ruta más corta en la grilla", { exact: true }).click()
    await luis.locator("textarea").fill("borrador de luis")
    await maze(ana); await openDoor(ana, "2"); await openDoor(ana, "4")
    for (const page of [ana, luis]) {
      await expect(page.getByRole("dialog", { name: "¡Llegaron a la meta!" })).toContainText("Puesto 1 del podio")
      await expect(page.getByText(/salida del laberinto en \d+ min/)).toBeVisible()
    }
    await ana.waitForTimeout(700); await shot(ana, "meta-celebracion")
    await expect(rival.getByText(/Quetzales llegó a la meta \(puesto 1\)/)).toBeVisible()
    await expect(rival.getByText("¡Llegaron a la meta!")).toHaveCount(0)

    // Escape devuelve a Luis a su código, con el foco donde estaba.
    await luis.keyboard.press("Escape")
    await expect(luis.getByText("¡Llegaron a la meta!")).toHaveCount(0)
    await expect(luis.locator("textarea")).toHaveValue("borrador de luis")
    await expect(luis.locator("textarea")).toBeFocused()

    // Junto a la meta queda una puerta cerrada: ya no se ofrece.
    await ana.getByRole("button", { name: "Seguir en la competencia" }).click()
    const map = ana.getByTestId("maze-map")
    await expect(map.getByRole("status")).toContainText("Puesto 1 del podio")
    await expect(map.locator("[data-card]")).toHaveCount(0)
    await expect(map.locator("[data-edge]")).toHaveCount(0)
    await ana.waitForTimeout(700); await shot(ana, "meta-barra")
    await ana.reload(); await maze(ana)
    await expect(map.getByRole("status")).toContainText("¡Tu equipo llegó a la meta!")
    await ana.waitForTimeout(2500)
    await expect(ana.getByText("¡Llegaron a la meta!")).toHaveCount(0)
    // Sigue ahí aunque el equipo camine a otra sala.
    await map.locator('[data-node="d"]').press("Enter")
    await expect(map).toContainText("Puente")
    await ana.waitForTimeout(800)
    await expect(map.getByRole("status")).toContainText("Puesto 1 del podio")
  })

  test("congelado: se celebra sin puesto y los rivales no se enteran", async ({ browser }) => {
    const d = seed(), url = `/competition/${d.live}`
    mongo(`db.competition.update_one({"id": "${d.live}"}, {"$set": {"freezeMinutes": 70}})`)
    const ana = await enter(browser, d, d.player, url), rival = await enter(browser, d, captain(d, 1), url)
    await maze(ana); await openDoor(ana, "2"); await openDoor(ana, "4")
    const dialog = ana.getByRole("dialog", { name: "¡Llegaron a la meta!" })
    await expect(dialog).toContainText("Su puesto se conocerá en la premiación")
    await expect(dialog).not.toContainText(/Puesto \d/)
    await ana.waitForTimeout(700); await shot(ana, "meta-congelada")
    await ana.keyboard.press("Escape")
    await expect(ana.getByTestId("maze-map").getByRole("status")).toContainText("premiación")
    await rival.waitForTimeout(3000)
    await expect(rival.getByText(/llegó a la meta/)).toHaveCount(0)
  })

  test("en un celular, en tema claro y sin movimiento", async ({ browser }) => {
    const d = seed(), page = await enter(browser, d, d.player, `/competition/${d.live}`, { viewport: { width: 390, height: 844 }, theme: "light", reducedMotion: "reduce" })
    await maze(page); await openDoor(page, "2"); await openDoor(page, "4")
    const dialog = page.getByRole("dialog", { name: "¡Llegaron a la meta!" })
    await expect(dialog).toContainText("Puesto 1 del podio")
    await expect(page.locator(".confetti").first()).toBeHidden()
    expect(await dialog.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === "running" && Number(a.effect!.getComputedTiming().duration) > 50).length)).toBe(0)
    const box = await dialog.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(390)
    await shot(page, "meta-celular-claro")
    await page.waitForTimeout(8500)
    await expect(dialog, "no se cierra sola").toBeVisible()
  })

  test("si la llegada completa el podio, solo aparece la premiación", async ({ browser }) => {
    const d = seed(), url = `/competition/${d.live}`
    mongo(`
c = db.competition.find_one({"id": "${d.live}"})
at = (now - timedelta(minutes=5)).isoformat()
db.competition.update_one({"id": c["id"]}, {"$set": {"podium": [{"teamCode": t, "teamName": db.teams.find_one({"code": t})["teamName"], "finished_at": at} for t in c["teams"][1:3]]}})`)
    const ana = await enter(browser, d, d.player, url), last = await enter(browser, d, captain(d, 4), url)
    await maze(ana); await openDoor(ana, "2"); await openDoor(ana, "4")
    await expect(ana.getByRole("dialog", { name: "Premiación" })).toBeVisible()
    await expect(ana.getByText("¡Llegaron a la meta!")).toHaveCount(0)
    await expect(ana.getByRole("dialog")).toHaveCount(1)
    await ana.getByRole("button", { name: "Omitir" }).click()
    const podium = ana.getByRole("region", { name: "Podio final" })
    await expect(podium.locator('[data-place="3"]')).toContainText("Tu equipo")
    await ana.waitForTimeout(2500)
    await expect(ana.getByText("¡Llegaron a la meta!")).toHaveCount(0)
    // Quien no entró al podio conoce su puesto.
    await last.getByRole("button", { name: "Omitir" }).click()
    await expect(last.getByText(/Su equipo terminó en el puesto [4-8]/)).toBeVisible()
    await shot(last, "podio-competencia")
  })
})

test.describe("cambios de puesto", () => {
  const order = (page: Page) => page.getByTestId("ranking").locator("h3").allTextContents()

  test("la fila se desliza y dice cuánto subió", async ({ browser }) => {
    const d = seed(), page = await enter(browser, d, null, `/ranking/${d.live}`, { viewport: { width: 1920, height: 1080 } })
    const team = await enter(browser, d, captain(d, 4), "/")
    await page.getByRole("button", { name: "Modo Presentación" }).click()
    const row = page.getByTestId("ranking").locator("li").filter({ hasText: "Big O No" })
    await expect(row).toBeVisible()
    await expect(page.getByText(/Subió|Bajó/)).toHaveCount(0)
    const before = await order(page), place = before.indexOf("Big O No")
    await row.evaluate(el => {
      const seen: number[] = ((window as any).seen = [])
      const watch = () => { seen.push(new DOMMatrixReadOnly(getComputedStyle(el).transform).m42); requestAnimationFrame(watch) }
      watch()
    })
    expect((await post(team, `/competition/submission/${d.live}/${d.live}-4`, { source_code: SUM, language_id: 71 })).ok()).toBe(true)
    await expect.poll(async () => (await order(page)).indexOf("Big O No")).toBeLessThan(place)
    await page.waitForTimeout(260); await shot(page, "ranking-subiendo")
    const now = (await order(page)).indexOf("Big O No")
    await expect(row).toContainText(`Subió ${place - now} ${place - now === 1 ? "puesto" : "puestos"}`)
    await expect(row).toContainText("+300")
    await page.waitForTimeout(900); await shot(page, "ranking-subio")
    const seen: number[] = await page.evaluate(() => (window as any).seen)
    expect(new Set(seen.filter(y => y > 1).map(Math.round)).size, "posiciones intermedias").toBeGreaterThan(5)
    expect(Math.abs(seen.at(-1)!)).toBeLessThan(1)
    // El líder no cambia de puesto aunque gane puntos; y todo se retira solo.
    await expect(row).not.toContainText("Subió", { timeout: 10_000 })
    await expect(row).not.toContainText("+300")
  })

  test("sin indicadores al alternar con el real ni con movimiento reducido se desliza", async ({ browser }) => {
    const d = seed()
    mongo(`
db.competition.update_one({"id": "${d.live}"}, {"$set": {"freezeMinutes": 70}})
db.participations.update_one({"competitionId": "${d.live}", "teamCode": db.users.find_one({"username": "${captain(d, 7)}"})["teamCode"]}, {"$set": {"points": 900}, "$push": {"submissions": {"problem": "x", "status": "AC", "points": 900, "time": 2000, "order": 1, "failures": 0}}})`)
    const admin = await enter(browser, d, d.admin, `/ranking/${d.live}`)
    await expect(admin.getByRole("button", { name: "Ver el real" })).toBeVisible()
    const frozen = await order(admin)
    await admin.getByRole("button", { name: "Ver el real" }).click()
    await expect.poll(async () => (await order(admin))[0]).toBe("Los Nuevos")
    expect(frozen[0]).not.toBe("Los Nuevos")
    await expect(admin.getByText(/Subió|Bajó/)).toHaveCount(0)

    const e = seed(), calm = await enter(browser, e, null, `/ranking/${e.live}`, { reducedMotion: "reduce" })
    const team = await enter(browser, e, captain(e, 4), "/"), row = calm.getByTestId("ranking").locator("li").filter({ hasText: "Big O No" })
    await expect(row).toBeVisible()
    await calm.evaluate(() => { const plain = Element.prototype.animate; (window as any).slides = 0; Element.prototype.animate = function (...a) { (window as any).slides++; return plain.apply(this, a) } })
    await post(team, `/competition/submission/${e.live}/${e.live}-4`, { source_code: SUM, language_id: 71 })
    await expect(row).toContainText(/Subió \d/)
    expect(await calm.evaluate(() => (window as any).slides)).toBe(0)
  })
})

test.describe("cambios de puesto en casos límite", () => {
  const points = (d: any, i: number, n: number) => mongo(`
db.participations.update_one({"competitionId": "${d.live}", "teamCode": db.users.find_one({"username": "${captain(d, i)}"})["teamCode"]}, {"$inc": {"points": ${n}}, "$push": {"submissions": {"problem": "x${n}", "status": "AC", "points": ${n}, "time": 2050, "order": 1, "failures": 0}}})`)
  const row = (page: Page, name: string) => page.getByTestId("ranking").locator("li").filter({ hasText: name })
  const slides = (page: Page) => page.evaluate(() => { const plain = Element.prototype.animate; (window as any).slides = 0; Element.prototype.animate = function (...a) { (window as any).slides++; return plain.apply(this, a) } })

  test("una fila que ya se mueve sigue desde donde se ve", async ({ browser }) => {
    const d = seed(), page = await enter(browser, d, null, `/ranking/${d.live}`, { viewport: { width: 1920, height: 1080 } })
    const nuevos = row(page, "Los Nuevos"); await expect(nuevos).toBeVisible()
    // Dos respuestas seguidas: la segunda llega a mitad del movimiento.
    const base = await (await page.request.get(`/backend/ranking/${d.live}`)).json()
    const lift = (to: number, add: number) => { const r = structuredClone(base), t = r.ranking.find((x: any) => x.name === "Los Nuevos"); r.ranking = r.ranking.filter((x: any) => x !== t); t.points += add; r.ranking.splice(to, 0, t); return r }
    let answers = [lift(4, 250), lift(0, 900)]
    await page.route("**/backend/ranking/**", route => route.fulfill({ json: answers.length > 1 ? answers.shift() : answers[0] }))
    await nuevos.evaluate(el => {
      const seen: number[] = ((window as any).seen = [])
      const watch = () => { seen.push(el.getBoundingClientRect().top + scrollY); requestAnimationFrame(watch) }
      watch()
    })
    const refresh = () => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")) })
    await refresh(); await expect(nuevos).toContainText("Subió 3"); await refresh()
    await expect(nuevos).toContainText("Subió 7"); await expect(nuevos).toContainText("+900")
    await page.waitForTimeout(1200)
    const seen: number[] = await page.evaluate(() => (window as any).seen)
    const jump = Math.max(...seen.slice(1).map((y, i) => y - seen[i]))
    expect(jump, "nunca retrocede").toBeLessThan(5)
    expect(seen.at(-1)!).toBeLessThan(seen[0] - 500)
  })

  test("lo ocurrido con la pestaña oculta no se reproduce al volver", async ({ browser }) => {
    const d = seed(), page = await enter(browser, d, null, `/ranking/${d.live}`)
    await expect(row(page, "Los Nuevos")).toBeVisible(); await slides(page)
    const visibility = (v: string) => page.evaluate(v => { Object.defineProperty(document, "visibilityState", { value: v, configurable: true }); Object.defineProperty(document, "hidden", { value: v === "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")) }, v)
    await visibility("hidden"); points(d, 7, 900); await page.waitForTimeout(500); await visibility("visible")
    await expect.poll(() => page.getByTestId("ranking").locator("h3").first().textContent(), { timeout: 15_000 }).toBe("Los Nuevos")
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => (window as any).slides)).toBe(0)
  })

  test("cuarenta equipos en el proyector", async ({ browser }) => {
    const d = seed()
    mongo(`
c = db.competition.find_one({"id": "${d.live}"})
extra = [f"ZZ{i:02d}" + "${d.live}"[-4:].upper() for i in range(32)]
db.teams.insert_many([{"code": x, "teamName": f"Equipo de prueba {i + 1}", "avatar": "🎲", "color": "purple", "maxMembers": 3, "currentMembers": 1, "creatorUsername": "e2e"} for i, x in enumerate(extra)])
db.competition.update_one({"id": c["id"]}, {"$push": {"teams": {"$each": extra}}})
db.participations.insert_many([{"competitionId": c["id"], "teamCode": x, "points": 10 * (i + 1), "submissions": []} for i, x in enumerate(extra)])`)
    try {
      const page = await enter(browser, d, null, `/ranking/${d.live}`, { viewport: { width: 1920, height: 1080 }, theme: "light" })
      await page.getByRole("button", { name: "Modo Presentación" }).click()
      await expect(page.getByTestId("ranking").locator("li")).toHaveCount(40); await slides(page)
      await page.evaluate(() => { const f: number[] = ((window as any).frames = []); const t = (n: number) => { f.push(n); requestAnimationFrame(t) }; requestAnimationFrame(t) })
      points(d, 7, 900)
      await expect.poll(() => page.getByTestId("ranking").locator("h3").first().textContent(), { timeout: 15_000 }).toBe("Los Nuevos")
      await page.waitForTimeout(250); await shot(page, "ranking-40-claro")
      await page.waitForTimeout(900)
      const { gap, slid } = await page.evaluate(() => { const f = (window as any).frames as number[]; const last = f.filter(n => n > f.at(-1)! - 1400); return { gap: last.slice(1).map((n, i) => n - last[i]).sort((a, b) => a - b), slid: (window as any).slides } })
      console.log(`40 equipos: ${slid} filas animadas; cuadro mediano ${gap[gap.length >> 1].toFixed(1)} ms, p95 ${gap[Math.floor(gap.length * .95)].toFixed(1)} ms`)
      expect(slid, "solo las filas visibles").toBeLessThan(20)
    } finally { mongo(`db.teams.delete_many({"code": {"$regex": "^ZZ[0-9]{2}${d.live.slice(-4).toUpperCase()}$"}})`) }
  })
})

test.describe("premiación", () => {
  /** Final terminada y congelada: Quetzales ganó por puntos en los últimos minutos. */
  const frozenFinal = (d: any) => mongo(`
code = db.users.find_one({"username": "${d.player}"})["teamCode"]
db.competition.update_one({"id": "${d.live}"}, {"$set": {"date": (now - timedelta(minutes=91)).isoformat(), "freezeMinutes": 30}})
db.participations.update_one({"competitionId": "${d.live}", "teamCode": code}, {"$inc": {"points": 500}, "$push": {"submissions": {"problem": "${d.live}-4", "status": "AC", "points": 500, "time": 5000, "order": 1, "failures": 0}}})`)

  test("presenta tercero, segundo y ganador sin adelantar la tabla, y se queda encima", async ({ browser }) => {
    test.setTimeout(90_000)
    const d = seed(); frozenFinal(d)
    const page = await enter(browser, d, null, `/ranking/${d.live}`, { viewport: { width: 1920, height: 1080 } })
    const phone = await enter(browser, d, d.player, `/competition/${d.live}`, { viewport: { width: 390, height: 844 } })
    const admin = await enter(browser, d, d.admin, "/admin/dashboard")
    await expect(page.getByText("Ranking congelado")).toBeVisible()
    await expect(phone.getByText("Ranking congelado")).toBeVisible()
    await page.getByRole("button", { name: "Modo Presentación" }).click()
    // Anota en cada cambio qué se ve: puestos mostrados y si la tabla nueva está al descubierto.
    await page.evaluate(() => {
      const steps: string[] = ((window as any).steps = [])
      new MutationObserver(() => {
        const stage = document.querySelector('[aria-label="Premiación"]')
        const top = document.querySelector('[data-testid="ranking"] h3')?.textContent
        const covered = !!stage && document.elementFromPoint(900, 500)?.closest('[aria-label="Premiación"]') === stage
        const shown = stage ? [...stage.querySelectorAll('[data-shown="true"]')].map(e => (e as HTMLElement).dataset.place).sort().join("") : "-"
        const step = `${top}|${covered ? "tapada" : "visible"}|${shown}`
        if (steps.at(-1) !== step) steps.push(step)
      }).observe(document.body, { childList: true, subtree: true, attributes: true })
    })
    expect((await post(admin, `/competition/${d.live}/reveal`)).ok()).toBe(true)
    const stage = page.getByRole("dialog", { name: "Premiación" })
    await expect(stage).toBeVisible({ timeout: 1500 }) // el proyector no espera su turno
    await expect(stage.locator('[data-shown="true"]')).toHaveCount(1); await page.waitForTimeout(700); await shot(page, "podio-1-tercero")
    await expect(stage.getByText("Quetzales")).toHaveCount(0)
    await expect(stage.locator('[data-shown="true"]')).toHaveCount(2); await page.waitForTimeout(700); await shot(page, "podio-2-segundo")
    await expect(stage.locator('[data-shown="true"]')).toHaveCount(3); await page.waitForTimeout(900); await shot(page, "podio-3-ganador")
    await expect(stage.locator('[data-place="1"]')).toContainText(/Quetzales.*900.*Por puntos/)
    await expect(stage).toBeHidden({ timeout: 5000 })
    const steps: string[] = await page.evaluate(() => (window as any).steps)
    expect(steps.filter(s => s.startsWith("Quetzales|visible") && !s.endsWith("|-")), steps.join(" ")).toEqual([])
    expect(steps.findIndex(s => s.startsWith("Quetzales|visible"))).toBeGreaterThan(steps.findIndex(s => s.endsWith("|123")))
    const section = page.getByRole("region", { name: "Podio final" })
    await expect(section).toBeVisible()
    const [podium, table] = [await section.boundingBox(), await page.getByTestId("ranking").boundingBox()]
    expect(podium!.y + podium!.height).toBeLessThan(table!.y)
    await expect(page.getByText(/Subió|Bajó/)).toHaveCount(0)
    await shot(page, "podio-y-tabla")
    await expect(phone.getByRole("dialog", { name: "Premiación" }).or(phone.getByRole("region", { name: "Podio final" })).first()).toBeVisible()
    if (await phone.getByRole("button", { name: /Omitir|Continuar/ }).count()) await phone.keyboard.press("Escape")
    await phone.waitForTimeout(500); await shot(phone, "podio-celular")

    // Quien llega después lo ve completo y puede repetirla.
    await page.reload()
    await expect(section).toBeVisible()
    await page.waitForTimeout(1500)
    await expect(stage).toHaveCount(0)
    await page.getByRole("button", { name: "Repetir premiación" }).click()
    await expect(stage).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(stage).toHaveCount(0)
  })

  test("con movimiento reducido van uno por uno, sin papelitos", async ({ browser }) => {
    const d = seed(), page = await enter(browser, d, null, `/ranking/${d.done}`, { reducedMotion: "reduce", theme: "light" })
    await page.getByRole("button", { name: "Repetir premiación" }).click()
    const shown = page.getByRole("dialog", { name: "Premiación" }).locator('[data-shown="true"]')
    for (const n of [1, 2, 3]) await expect(shown).toHaveCount(n)
    await page.waitForTimeout(300); await shot(page, "podio-claro")
    await expect(page.locator(".confetti").first()).toBeHidden()
  })
})

test.describe("encuadre del mapa", () => {
  /** Tamaño en pantalla de cada nombre y precio, y choques entre precios. */
  const texts = (page: Page) => page.getByTestId("maze-map").evaluate(map => {
    const k = (e: Element) => (e as SVGGraphicsElement).getScreenCTM()!.a
    const prices = [...map.querySelectorAll("[data-door] rect")].map(e => e.getBoundingClientRect())
    let clashes = 0
    prices.forEach((a, i) => prices.slice(i + 1).forEach(b => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) clashes++ }))
    const size = [...map.querySelectorAll("[data-label], [data-door] text")].map(e => Number(e.getAttribute("font-size")) * k(e))
    return { min: Math.min(...size), clashes, prices: prices.length }
  })

  for (const viewport of [{ width: 1366, height: 768 }, { width: 1440, height: 900 }]) test(`recorrer un laberinto largo a ${viewport.width}: siempre se lee`, async ({ browser }) => {
    test.setTimeout(120_000)
    const d = seed(), config = generateMaze({ size: "long", difficulty: "medium", budget: 900, seed: 11 })
    const page = await enter(browser, d, d.player, `/competition/${d.live}`, { viewport })
    // Puntos de sobra y el laberinto generado, con niebla.
    mongo(`
code = db.users.find_one({"username": "${d.player}"})["teamCode"]
db.participations.update_one({"competitionId": "${d.live}", "teamCode": code}, {"$set": {"points": 5000}})
db.maze_progress.delete_many({"competitionId": "${d.live}"})
db.maze_configs.update_one({"competitionId": "${d.live}"}, {"$set": {**json.loads('''${JSON.stringify(config)}'''), "fogOfWar": True}})`)
    await page.reload(); await maze(page)
    const map = page.getByTestId("maze-map"); let edges = 0
    const { path: route } = walk(config)
    for (const [i, id] of route.entries()) {
      await expect(map.locator(`[data-card="${id}"]`)).toBeVisible(); await page.waitForTimeout(750)
      const t = await texts(page)
      expect(t.min, `sala ${i}`).toBeGreaterThanOrEqual(11.9)
      const count = await map.locator("[data-edge]").count(); edges += count
      if (count && edges === count) {
        await shot(page, `mapa-indicador-${viewport.width}`)
        // El indicador lleva hasta la puerta y la deja elegida, sin gastar.
        const edge = map.locator("[data-edge]").first(), door = await edge.getAttribute("data-edge"), points = await page.getByTestId("maze-points").textContent()
        if (viewport.width === 1366) await edge.click(); else { await edge.focus(); await page.keyboard.press("Enter") }
        await page.waitForTimeout(700)
        await expect(map.locator(`[data-edge="${door}"]`)).toHaveCount(0)
        await expect(map.locator(`[data-card="${door}"]`)).toContainText("Abrir puerta")
        expect(await page.getByTestId("maze-points").textContent()).toBe(points)
        const [box, rect] = [await map.boundingBox(), await map.locator(`[data-door="${door}"] rect`).boundingBox()]
        expect(rect!.x).toBeGreaterThan(box!.x); expect(rect!.x + rect!.width).toBeLessThan(box!.x + box!.width)
        expect(rect!.y).toBeGreaterThan(box!.y); expect(rect!.y + rect!.height).toBeLessThan(box!.y + box!.height - 120)
      }
      if (i === Math.floor(route.length * 0.7)) {
        await map.getByRole("button", { name: "Ver todo", exact: true }).click(); await page.waitForTimeout(750)
        const all = await texts(page)
        expect(all.min).toBeGreaterThanOrEqual(11.9)
        console.log(`ver todo a ${viewport.width}: ${all.prices} precios, ${all.clashes} choques`)
        await shot(page, `mapa-ver-todo-${viewport.width}`)
        // Una actualización no deshace el encuadre elegido.
        const place = () => map.locator("svg > g").first().getAttribute("style"), kept = await place()
        await page.waitForTimeout(11_000)
        expect(await place()).toBe(kept)
      }
      await openDoor(page, id)
    }
    await expect(page.getByRole("dialog", { name: "¡Llegaron a la meta!" })).toBeVisible()
    console.log(`indicadores vistos a ${viewport.width}: ${edges}`)
  })

  test("los precios no se enciman en la vista general", async ({ browser }) => {
    test.setTimeout(120_000)
    const d = seed(), admin = await enter(browser, d, d.admin, `/competition/${d.live}`)
    let prices = 0, clashes = 0
    for (let s = 1; s <= 8; s++) {
      mongo(`db.maze_configs.update_one({"competitionId": "${d.live}"}, {"$set": json.loads('''${JSON.stringify(generateMaze({ size: "long", difficulty: "hard", budget: 900, seed: s }))}''')})`)
      await admin.reload(); await maze(admin); await admin.waitForTimeout(900)
      const t = await texts(admin); prices += t.prices; clashes += t.clashes
      expect(t.min).toBeGreaterThanOrEqual(11.9)
      if (s === 1) await shot(admin, "mapa-administrador")
    }
    console.log(`${prices} precios, ${clashes} choques`)
    expect(clashes / prices).toBeLessThan(0.02)
  })
})

/** Puertas de la ruta más barata, en orden. */
function walk(config: ReturnType<typeof generateMaze>) {
  const best = new Map([[config.startNodeId, { cost: 0, path: [] as string[] }]])
  for (let i = 0; i < config.nodes.length; i++) for (const e of config.doors) for (const [a, b] of [[e.from_node, e.to_node], [e.to_node, e.from_node]]) {
    const from = best.get(a), cost = from ? from.cost + e.cost : Infinity
    if (from && cost < (best.get(b)?.cost ?? Infinity)) best.set(b, { cost, path: [...from.path, e.id] })
  }
  const found = best.get(config.goalNodeId)!
  expect(found.cost).toBe(cheapestRoute(config))
  return found
}

test.describe("celular", () => {
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"]
  const opens = (d: any) => mongo(`print(db.problem_opens.count_documents({"competitionId": "${d.live}"}))`).trim()

  test("no abre problemas, avisa antes y lo demás funciona", async ({ browser }) => {
    const d = seed(), url = `/competition/${d.live}`
    const page = await enter(browser, d, d.player, "/", pixel)
    await expect(page.getByRole("note")).toContainText("necesitarás un computador"); await page.getByRole("note").scrollIntoViewIfNeeded(); await page.waitForTimeout(1200); await shot(page, "celular-inicio")
    await page.goto(url)
    await expect(page.getByRole("note")).toContainText("usa un computador")
    await expect(page.getByRole("button", { name: "Resolver", exact: true })).toHaveCount(0)
    await shot(page, "celular-problemas")
    await page.evaluate(() => localStorage.setItem("theme", "light")); await page.reload()
    await expect(page.getByRole("note")).toBeVisible(); await shot(page, "celular-problemas-claro")
    await page.evaluate(() => localStorage.setItem("theme", "dark")); await page.reload()
    await page.getByText("Ruta más corta en la grilla", { exact: true }).tap()
    await expect(page.getByRole("dialog")).toContainText("Resuélvelo en un computador"); await page.waitForTimeout(400); await shot(page, "celular-aviso")
    await expect(page.locator("textarea")).toHaveCount(0)
    expect(opens(d), "no empieza a contar el tiempo").toBe("0")
    await page.keyboard.press("Escape")
    await maze(page)
    await openDoor(page, "2")
    await expect(page.getByTestId("maze-map")).toContainText("Puente"); await page.waitForTimeout(700); await shot(page, "celular-laberinto")
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })

  test("tableta, portátil táctil, ventana estrecha y administrador sí pueden", async ({ browser }) => {
    const d = seed(), url = `/competition/${d.live}`
    const { defaultBrowserType: __, ...tablet } = devices["iPad (gen 7)"]
    const cases: [string, Record<string, unknown>][] = [
      [d.player, tablet], [d.player, { viewport: { width: 1366, height: 768 }, hasTouch: true }],
      [d.player, { viewport: { width: 390, height: 800 }, screen: { width: 1440, height: 900 } }], [d.admin, pixel],
    ]
    for (const [user, options] of cases) {
      const page = await enter(browser, d, user, url, options)
      await page.getByText("Ruta más corta en la grilla", { exact: true }).click()
      await expect(page.locator("textarea"), JSON.stringify(options).slice(0, 80)).toBeVisible()
      await expect(page.getByRole("note")).toHaveCount(0)
      await page.context().close()
    }
  })
})

test("problemas por estado y acceso al laberinto", async ({ browser }) => {
  const d = seed()
  for (const theme of ["dark", "light"]) {
    const page = await enter(browser, d, d.player, `/competition/${d.live}`, { theme })
    const pending = page.getByRole("region", { name: "Por resolver" }), solved = page.getByRole("region", { name: "Resueltos" })
    if (theme === "dark") {
      await expect(solved.getByText("Subsecuencia creciente máxima")).toHaveCount(0)
      await pending.getByText("Subsecuencia creciente máxima", { exact: true }).click()
      await page.locator("textarea").fill(SUM)
      await page.getByRole("button", { name: "Enviar solución" }).click()
      await expect(page.getByText(/¡AC!/).first()).toBeVisible()
      await page.getByRole("button", { name: "Cerrar", exact: true }).click()
    }
    await expect(solved).toContainText(/Subsecuencia creciente máxima.*300/)
    await page.waitForTimeout(600); await shot(page, `problemas-por-estado-${theme}`)
    await page.getByPlaceholder("Buscar problemas...").fill("suma")
    await expect(pending).toHaveCount(0); await expect(solved.getByText("Suma de dos números")).toBeVisible()
    await page.getByRole("button", { name: "Ir al laberinto" }).click()
    await expect(page.getByTestId("maze-map")).toBeVisible()
  }
})

test("ninguna vista se sale de la pantalla en un celular", async ({ browser }) => {
  test.setTimeout(90_000)
  const d = seed()
  for (const theme of ["dark", "light"]) for (const [user, url] of [[d.player, "/"], [d.player, `/competition/${d.live}`], [d.player, `/ranking/${d.live}`], [d.player, `/ranking/${d.done}`], [d.admin, "/admin/dashboard"], [d.admin, "/admin/create"], [d.admin, "/admin/problems"]]) {
    const page = await enter(browser, d, user, url, { viewport: { width: 390, height: 844 }, theme })
    await page.waitForTimeout(1500)
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${url} ${theme}`).toBeLessThanOrEqual(390)
    await page.context().close()
  }
})
