import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"
const QA = path.resolve(__dirname, "..")
const seed = () => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/e2e_seed.py`], { encoding: "utf8" }))
// Capturas y contraste WCAG AA de texto por tema: falla si algo queda por debajo. Ejecutar: npm run shots
test("capturas por tema", async ({ page }) => {
  test.setTimeout(240_000)
  const d = seed()
  await page.goto("/")
  const token = async (u: string) => (await (await page.request.post("/backend/auth/login", { form: { username: u, password: d.pw } })).json()).access_token
  const [player, admin] = [await token(d.p1), await token(d.adm)]
  for (const theme of ["light", "dark"]) for (const [name, url, t, open] of [
    ["inicio", "/", player], ["competencia", `/competition/${d.comp}`, player], ["ranking", `/ranking/${d.comp}`, player],
    ["laberinto", `/competition/${d.comp}`, player, (p: Page) => p.getByRole("tab", { name: "Laberinto" }).click()],
    ["problema", `/competition/${d.comp}`, player, (p: Page) => p.getByText("Suma 0", { exact: true }).click()],
    ["admin", "/admin/dashboard", admin], ["crear", "/admin/create", admin], ["banco", "/admin/problems", admin],
    ["editar", "/admin/dashboard", admin, (p: Page) => p.locator("[data-slot=card]", { hasText: d.title }).getByRole("button", { name: "Editar" }).click()],
    ["editor-laberinto", "/admin/dashboard", admin, (p: Page) => p.locator("[data-slot=card]", { hasText: d.title }).getByRole("button", { name: "Laberinto" }).click()],
  ] as [string, string, string, ((p: Page) => Promise<void>)?][]) {
    await page.evaluate(([th, tk]) => { localStorage.setItem("theme", th); localStorage.setItem("token", tk) }, [theme, t])
    await page.goto(url)
    await open?.(page)
    await page.waitForTimeout(1200)
    await page.screenshot({ path: `${QA}/artifacts/tema/${name}-${theme}.png` })
    const low = await contrast(page)
    expect.soft(low, `${theme} ${name}`).toEqual({})
  }
})
const contrast = (page: Page) => page.evaluate(() => {
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
  const rgba = (c: string) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const p = cv.getImageData(0, 0, 1, 1).data; return [p[0], p[1], p[2], p[3] / 255] }
  const lum = (c: number[]) => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b }
  const out: Record<string, number> = {}
  for (const el of document.querySelectorAll<HTMLElement>("body *")) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) || !el.offsetParent) continue
    const cs = getComputedStyle(el); if (cs.webkitTextFillColor === "rgba(0, 0, 0, 0)") continue
    const layers: number[][] = []; let skip = false
    for (let e: HTMLElement | null = el; e; e = e.parentElement) {
      const s = getComputedStyle(e); if (s.backgroundImage !== "none") { skip = true; break }
      const c = rgba(s.backgroundColor); if (c[3]) layers.push(c); if (c[3] === 1) break
    }
    if (skip) continue // degradados: no medibles así
    let bg = [255, 255, 255]; for (const l of layers.reverse()) bg = bg.map((v, i) => v * (1 - l[3]) + l[i] * l[3])
    const f = rgba(cs.color), fg = [0, 1, 2].map(i => bg[i] * (1 - f[3]) + f[i] * f[3])
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x), r = (a + .05) / (b + .05)
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700)
    if (r < (large ? 3 : 4.5)) out[el.textContent!.trim().slice(0, 28)] = +r.toFixed(2)
  }
  return out
})
