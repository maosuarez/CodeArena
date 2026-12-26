import { test, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"
// Fotos de todas las vistas para revisar el diseño. Ejecutar: npm run views
// VISTAS_DIR cambia la carpeta de salida, para comparar antes y después.
const QA = path.resolve(__dirname, "..")
const OUT = `${QA}/artifacts/${process.env.VISTAS_DIR ?? "vistas"}`
type Open = (p: Page) => Promise<unknown>
const button = (name: string | RegExp): Open => p => p.getByRole("button", { name }).first().click()
const tab = (name: string): Open => p => p.getByRole("tab", { name }).click()
test("galería de vistas", async ({ browser }) => {
  test.setTimeout(600_000)
  const d = JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/gallery_seed.py`, "vistas"], { encoding: "utf8" }))
  const live = `/competition/${d.live}`, failed: string[] = []
  const views: [string, string, "anon" | "player" | "solo" | "admin", Open?][] = [
    ["01-inicio-anonimo", "/", "anon"],
    ["02-inicio-sin-equipo", "/", "solo"],
    ["03-inicio-con-equipo", "/", "player"],
    ["04-login", "/", "anon", p => p.getByRole("main").getByRole("button", { name: "Iniciar sesión" }).click()],
    ["05-crear-equipo", "/", "solo", button("Crear Nuevo Equipo")],
    ["06-unirse-equipo", "/", "solo", button("Unirme al Equipo")],
    ["07-detalles", "/", "player", button("Ver detalles")],
    ["10-competencia", live, "player"],
    ["11-problema", live, "player", p => p.getByText("Ruta más corta en la grilla", { exact: true }).click()],
    ["12-laberinto", live, "player", tab("Laberinto")],
    ["20-ranking", `/ranking/${d.live}`, "anon"],
    ["21-ranking-presentacion", `/ranking/${d.live}`, "anon", button("Modo Presentación")],
    ["22-podio", `/ranking/${d.done}`, "anon"],
    ["30-admin-competencias", "/admin/dashboard", "admin"],
    ["31-admin-equipos", "/admin/dashboard", "admin", tab("Equipos")],
    ["32-admin-usuarios", "/admin/dashboard", "admin", tab("Usuarios")],
    ["33-admin-configuracion", "/admin/dashboard", "admin", tab("Configuración")],
    ["34-crear", "/admin/create", "admin"],
    ["35-banco", "/admin/problems", "admin"],
  ]
  for (const [device, viewport] of [["escritorio", { width: 1440, height: 900 }], ["movil", { width: 390, height: 844 }]] as const) {
    const ctx = await browser.newContext({ viewport, baseURL: "http://127.0.0.1:3000" })
    const page = await ctx.newPage()
    await page.goto("/")
    const tokens: Record<string, string> = { anon: "" }
    for (const u of ["player", "solo", "admin"])
      tokens[u] = (await (await page.request.post("/backend/auth/login", { form: { username: d[u], password: d.pw } })).json()).access_token
    for (const theme of ["dark", "light"]) for (const [name, url, who, open] of views) {
      if (device === "movil" && theme === "light") continue
      await page.evaluate(([th, tk]) => { localStorage.clear(); localStorage.setItem("theme", th); if (tk) localStorage.setItem("token", tk) }, [theme, tokens[who]])
      await page.goto(url)
      await page.waitForTimeout(900)
      try { await open?.(page) } catch { failed.push(`${device}/${name}`) }
      await page.waitForTimeout(600)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (wide > 0) console.log(`desborde horizontal de ${wide}px en ${device}/${name}`)
      await page.screenshot({ path: `${OUT}/${name}-${device}-${theme}.png`, fullPage: !/login|equipo$|detalles|podio|presentacion/.test(name) || /inicio/.test(name) })
    }
    await ctx.close()
  }
  if (failed.length) throw new Error(`No se pudo abrir: ${failed.join(", ")}`)
})
