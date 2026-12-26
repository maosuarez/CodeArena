type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  params?: Record<string, string | number>;
  body?: unknown;
  headers?: Record<string, string>;
  token?: boolean
};

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "";
console.debug(`[API] BASE_URL="${BASE_URL}"`);

export class ApiError extends Error {
  /** 0 si no hubo respuesta. */
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/** El motivo del rechazo como texto. FastAPI lo da en `detail`, que puede ser una
 *  cadena o una lista de errores de validación; un proxy puede devolver HTML. */
function errorMessage(status: number, body: string): string {
  try {
    const { detail, message } = JSON.parse(body)
    if (Array.isArray(detail)) {
      const parts = detail.map(d => (typeof d === "string" ? d : d?.msg)).filter(Boolean)
      if (parts.length) return parts.join(". ")
    }
    if (typeof detail === "string" && detail) return detail
    if (typeof message === "string" && message) return message
  } catch {
    // No era JSON
  }
  return status >= 500
    ? "El servidor tuvo un problema. Inténtalo de nuevo en un momento."
    : `No se pudo completar la acción (error ${status})`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestOptions & { useForm?: boolean } = {}
): Promise<T> {
  const {
    method = "GET",
    params,
    body,
    headers = {},
    token = false,
    useForm = false, // 👈 Nuevo flag para usar FormData
  } = options

  // Construir query string si hay params
  const query = params
    ? "?" +
      Object.entries(params)
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
        .join("&")
    : ""

  const url = `${BASE_URL}${endpoint}${query}`
  const start = performance.now()
  console.debug(`[API] ${method} ${url}`)

  // Construir headers
  const finalHeaders: HeadersInit = {
    ...headers,
  }

  // Si no es FormData, usar JSON por defecto
  if (!useForm) {
    finalHeaders["Content-Type"] = "application/json"
  }

  // Incluir token si se solicita
  if (token) {
    const storedToken = localStorage.getItem("token")
    if (storedToken) {
      finalHeaders["Authorization"] = `Bearer ${storedToken}`
    }
  }

  // Construir body
  let finalBody: BodyInit | undefined = undefined

  if (method !== "GET") {
    if (useForm) {
      const formData = new FormData()
      Object.entries(body || {}).forEach(([key, value]) => {
        formData.append(key, value as string | Blob)
      })
      finalBody = formData
    } else {
      finalBody = JSON.stringify(body)
    }
  }

  let response: Response
  try {
    response = await fetch(url, { method, headers: finalHeaders, body: finalBody })
  } catch {
    throw new ApiError("No hay conexión con el servidor. Revisa tu red e inténtalo de nuevo.", 0)
  }

  // Quien sigue activo recibe un token nuevo antes de que venza el suyo.
  const freshToken = response.headers.get("X-Refresh-Token")
  if (token && freshToken && localStorage.getItem("token")) localStorage.setItem("token", freshToken)

  if (!response.ok) {
    const detail = errorMessage(response.status, await response.text())
    const duration = Math.round(performance.now() - start)
    console.warn(`[API] ${method} ${url} → ${response.status} (${duration}ms) — ${detail}`)
    throw new ApiError(detail, response.status)
  }

  const duration = Math.round(performance.now() - start)
  console.debug(`[API] ${method} ${url} → ${response.status} (${duration}ms)`)
  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text)
}

