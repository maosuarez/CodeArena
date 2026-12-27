import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import path from "node:path"

const QA = path.resolve(__dirname, ".."), API = "http://127.0.0.1:8000", CALLBACK = "http://127.0.0.1:3999/callback"
const VERIFIER = "v".repeat(50), CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url")
const seed = () => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/gallery_seed.py`, "e2e"], { encoding: "utf8" }))
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${QA}/artifacts/ia/${name}.png`, fullPage: true })
}
const toggleTheme = (page: Page) => page.evaluate(() => document.documentElement.classList.toggle("dark"))

/** Lo que hace Claude al agregar el conector: registrarse y abrir el navegador. */
async function openConsent(page: Page) {
  const client = await (await page.request.post(`${API}/register`, { data: {
    client_name: "Claude de prueba", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] } })).json()
  await page.goto(`${API}/authorize?${new URLSearchParams({ client_id: client.client_id, redirect_uri: CALLBACK,
    response_type: "code", state: "estado", code_challenge: CHALLENGE, code_challenge_method: "S256" })}`)
  await expect(page).toHaveURL(/127\.0\.0\.1:3000\/admin\/connect\?request=/)
  return client.client_id as string
}

async function login(page: Page, username: string, password: string) {
  await page.getByRole("button", { name: "Iniciar sesión" }).last().click()
  await page.fill("#username", username)
  await page.fill("#password", password)
  await page.locator("form button[type=submit]").click()
}

/** Muestra la vista dentro de un marco aislado, como lo hace Claude. */
async function showView(page: Page, html: string, result: unknown, theme: string) {
  await page.goto("about:blank")
  await page.setContent(`<body style="margin:0"><iframe sandbox="allow-scripts" style="border:0;width:100%;height:300px"></iframe>`)
  await page.evaluate(([html, result, theme]) => {
    const frame = document.querySelector("iframe")!
    addEventListener("message", ({ data }) => {
      const reply = (m: object) => frame.contentWindow!.postMessage({ jsonrpc: "2.0", ...m }, "*")
      if (data.method === "ui/initialize") reply({ id: data.id, result: { protocolVersion: "2026-01-26", hostContext: { theme } } })
      if (data.method === "ui/notifications/initialized") reply({ method: "ui/notifications/tool-result", params: result })
      if (data.method === "ui/notifications/size-changed") frame.style.height = `${data.params.height + 1}px`
    })
    frame.srcdoc = html as string
  }, [html, result, theme] as const)
  return page.frameLocator("iframe")
}

test("una IA se conecta, arma un torneo, lo publica y pierde el acceso", async ({ page, browser }) => {
  test.setTimeout(120_000)
  const d = seed()
  await page.route(`${CALLBACK}**`, r => r.fulfill({ body: "listo" }))

  // Un participante no puede autorizar.
  await openConsent(page)
  await login(page, d.solo, d.pw)
  await expect(page.getByText("Solo un administrador puede conectar una IA")).toBeVisible()
  await expect(page.getByRole("button", { name: "Autorizar" })).toHaveCount(0)
  await page.evaluate(() => localStorage.clear())

  // Rechazar no entrega nada.
  await openConsent(page)
  await login(page, d.admin, d.pw)
  await expect(page.getByText("Claude de prueba")).toBeVisible()
  await expect(page.getByText("una aplicación de este computador")).toBeVisible()
  await shot(page, "autorizar")
  await toggleTheme(page)
  await shot(page, "autorizar-otro-tema")
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await shot(page, "autorizar-movil")
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole("button", { name: "Rechazar" }).click()
  await page.waitForURL(/callback/)
  expect(new URL(page.url()).searchParams.get("error")).toBe("access_denied")

  const clientId = await openConsent(page)
  await page.getByRole("button", { name: "Autorizar" }).click()
  await page.waitForURL(/callback/)
  const back = new URL(page.url()).searchParams
  expect(back.get("state")).toBe("estado")
  const session = await (await page.request.post(`${API}/token`, { form: { grant_type: "authorization_code", client_id: clientId,
    code: back.get("code")!, redirect_uri: CALLBACK, code_verifier: VERIFIER } })).json()

  const rpc = (method: string, params: object) => page.request.post(`${API}/mcp`, {
    headers: { Authorization: `Bearer ${session.access_token}`, Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" },
    data: { jsonrpc: "2.0", id: 1, method, params } })
  const raw = async (name: string, args: object) => {
    const { result } = await (await rpc("tools/call", { name, arguments: args })).json()
    expect(result.isError, `${name}: ${result.content[0].text}`).toBeFalsy()
    return result
  }
  const call = async (name: string, args: object = {}) => JSON.parse((await raw(name, args)).content[0].text)
  const confirm = async (pending: { confirm_with: object }) => call("confirm_action", pending.confirm_with)

  // Armar el torneo. El enunciado trae HTML, que debe verse como texto.
  const start = new Date(Date.now() + 86_400_000).toISOString()
  const draft = await call("save_draft", { title: "Copa creada con IA", description: "Entradas, salidas y grafos.", start, duration_minutes: 90,
    points: { easy: 100, medium: 200, hard: 300 }, rules: ["Máximo 3 integrantes por equipo"] })
  const html = `Lee dos números e imprime su suma.\n\n<img src=x onerror="document.body.dataset.roto='si'"> a < b\n\nEntrada\nDos enteros.`
  const problem = { statement: html, solution: { code: "print(sum(map(int, input().split())))" },
    test_cases: [{ input: "1 2", expected: "3", sample: true }, { input: "5 5", expected: "10" }] }
  const ids: string[] = []
  for (const [title, difficulty] of [["Suma <b>doble</b>", "easy"], ["Rutas del valle", "medium"], ["Reino dividido", "hard"]]) {
    const saved = await call("save_problem", { tournament_id: draft.id, title, difficulty, ...problem })
    ids.push(saved.problem.id)
    if (difficulty !== "hard") expect((await call("verify_problem", { tournament_id: draft.id, problem_id: saved.problem.id })).status).toBe("verified")
  }
  await call("generate_maze", { tournament_id: draft.id, size: "medium", difficulty: "medium" })

  // Las vistas, como las mostraría Claude.
  const view = (await (await rpc("resources/read", { uri: "ui://codearena/preview.html" })).json()).result.contents[0].text
  const view2 = await browser.newPage({ viewport: { width: 760, height: 900 } })
  const results = {
    torneo: await raw("preview_tournament", { tournament_id: draft.id }),
    ejercicio: await raw("preview_problem", { tournament_id: draft.id, problem_id: ids[0] }),
    laberinto: await raw("preview_maze", { tournament_id: draft.id }),
  }
  for (const theme of ["light", "dark"]) {
    for (const [name, result] of Object.entries(results)) {
      const frame = await showView(view2, view, result, theme)
      await expect(frame.locator("h1")).toBeVisible()
      expect(await frame.locator("body").evaluate(b => b.scrollWidth <= b.clientWidth)).toBe(true)
      if (name === "ejercicio") {
        await expect(frame.locator("h1")).toHaveText("Suma <b>doble</b>")
        await expect(frame.locator("img")).toHaveCount(0)
        expect(await frame.locator("body").getAttribute("data-roto")).toBeNull()
        await frame.getByText("Casos ocultos (1)").click()
        await frame.getByText("Solución de referencia").click()
      }
      if (name === "laberinto") await expect(frame.locator("circle")).toHaveCount(result.structuredContent.nodes.length)
      await shot(view2, `vista-${name}-${theme}`)
    }
  }
  await view2.close()

  // Nadie lo ve hasta confirmar.
  const url = `${API}/competition/${draft.id}`
  expect((await page.request.get(url)).status()).toBe(404)
  await confirm(await call("prepare_action", { action: "publish", target_id: draft.id }))
  expect((await (await page.request.get(url)).json()).competition.problems).toHaveLength(3)
  await page.goto("/")
  await expect(page.getByText("Copa creada con IA").first()).toBeVisible()

  // Dirigirlo: empieza, se cierra y se revela.
  await confirm(await call("update_tournament", { tournament_id: draft.id, start: new Date(Date.now() - 60_000).toISOString(), freeze_minutes: 89 }))
  expect((await call("get_ranking", { tournament_id: draft.id })).status).toBe("active")
  await confirm(await call("prepare_action", { action: "extend", target_id: draft.id, minutes: 10 }))
  await confirm(await call("prepare_action", { action: "close", target_id: draft.id }))
  await confirm(await call("prepare_action", { action: "reveal", target_id: draft.id }))
  expect((await call("get_tournament", { tournament_id: draft.id })).results_revealed).toBe(true)
  await confirm(await call("prepare_action", { action: "delete", target_id: draft.id }))
  expect((await page.request.get(url)).status()).toBe(404)

  // El panel lo muestra y retira el acceso.
  await page.goto("/admin/dashboard")
  await page.getByRole("tab", { name: "IA", exact: true }).click()
  await expect(page.getByLabel("Dirección del conector")).toHaveValue(`${API}/mcp`)
  await expect(page.getByText("Eliminar · Copa creada con IA").first()).toBeVisible()
  await shot(page, "panel")
  await toggleTheme(page)
  await shot(page, "panel-otro-tema")
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await shot(page, "panel-movil")
  await page.getByRole("button", { name: "Desconectar Claude de prueba" }).click()
  await expect(page.getByText("Ninguna IA tiene acceso.")).toBeVisible()
  expect((await rpc("tools/list", {})).status()).toBe(401)
})
