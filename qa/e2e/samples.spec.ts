import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import path from "node:path"

const QA = path.resolve(__dirname, "..")
const seed = () => JSON.parse(execFileSync(`${QA}/../backend/.venv/bin/python`, [`${QA}/probes/gallery_seed.py`, "e2e"], { encoding: "utf8" }))
const shot = (page: Page, name: string) => page.screenshot({ path: `${QA}/artifacts/casos/${name}.png` })
async function login(page: Page, username: string, password: string) {
  await page.goto("/")
  const res = await page.request.post("/backend/auth/login", { form: { username, password } })
  await page.evaluate(t => { localStorage.setItem("token", t); localStorage.setItem("theme", "dark") }, (await res.json()).access_token)
}

test("probar el código con los casos visibles antes de enviarlo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const d = seed()
  await login(page, d.player, d.pw)
  await page.goto(`/competition/${d.live}`)
  const response = page.waitForResponse(r => r.url().includes("/samples"))
  await page.getByText("Ruta más corta en la grilla", { exact: true }).click()
  expect(await (await response).text(), "los ocultos no salen del servidor").not.toContain("99999")
  const samples = page.getByTestId("samples"), code = page.locator("textarea"), run = page.getByRole("button", { name: "Probar código" })
  await expect(samples.getByRole("button")).toHaveCount(2)
  await expect(samples).toContainText("Al enviar se revisan 2 más")
  await shot(page, "inicio")

  // Acierta el primero y falla el segundo, que queda a la vista.
  await code.fill("a,b=map(int,input().split());print(a+abs(b))")
  await run.click()
  await expect(samples).toContainText("Pasa 1 de 2")
  await expect(samples).toContainText("14")
  await shot(page, "falla")

  // Cambiar el código borra un resultado que ya no le corresponde.
  await code.fill("print(1/0)")
  await expect(samples).not.toContainText("Pasa")
  await run.click()
  await expect(samples).toContainText("ZeroDivisionError")

  // Pasa los visibles, pero el envío descubre el caso oculto.
  await code.fill("a,b=map(int,input().split());print(a+b if a<100 else 0)")
  await run.click()
  await expect(samples).toContainText("Pasa 2 de 2")
  await shot(page, "pasa")
  await page.getByRole("button", { name: "Enviar solución" }).click()
  await expect(page.getByText("Caso 4: respuesta incorrecta")).toBeVisible()
  await code.fill("a,b=map(int,input().split());print(a+b)")
  await page.getByRole("button", { name: "Enviar solución" }).click()
  await expect(page.getByText("¡AC! +200 puntos").first()).toBeVisible()
})

test("el administrador elige qué casos son visibles", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  const d = seed()
  await login(page, d.admin, d.pw)
  await page.goto("/admin/problems")
  await page.getByRole("button", { name: /Nuevo problema/i }).first().click()
  const mark = (n: number) => page.getByRole("button", { name: `Caso ${n} visible` })
  await expect(page.getByText(/Todos los casos son visibles|sirven para probar/)).toBeVisible()
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Añadir caso" }).click()
  await expect(mark(1)).toHaveAttribute("aria-pressed", "true")
  await expect(mark(1)).toBeDisabled()
  await mark(2).click(); await mark(3).click()
  await expect(mark(4), "máximo tres").toBeDisabled()
  await mark(1).click()
  await expect(mark(1)).toHaveAttribute("aria-pressed", "false")
  await expect(mark(4)).toBeEnabled()
  await mark(2).scrollIntoViewIfNeeded()
  await shot(page, "admin")
})
