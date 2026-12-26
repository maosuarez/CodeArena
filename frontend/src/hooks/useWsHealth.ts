"use client"
import { useEffect, useState } from "react"
import mqtt from "mqtt"

// Errores de los que NO sirve reintentar: las credenciales/permisos no van a
// cambiar solos. Seguir reintentando solo dispara el ban por flapping de EMQX
// (que se manifiesta luego como "connack timeout").
function isFatalMqttError(message: string): boolean {
  const m = message.toLowerCase()
  return m.includes("not authorized") || m.includes("bad username or password")
}

/** `false` cuando no llegan actualizaciones en vivo. */
export function useWsHealth(): boolean {
  const [isLive, setIsLive] = useState(true)

  useEffect(() => {
    const wsUrl =
      process.env.NEXT_PUBLIC_MQTT_WS_URL || "wss://localhost:8083/mqtt"

    const client = mqtt.connect(wsUrl, {
      reconnectPeriod: 10000,
      connectTimeout: 8000,
      clean: true,
      username: process.env.NEXT_PUBLIC_MQTT_USERNAME || undefined,
      password: process.env.NEXT_PUBLIC_MQTT_PASSWORD || undefined,
    })
    let closing = false

    client.on("connect", () => setIsLive(true))
    client.on("close", () => { if (!closing) setIsLive(false) })
    client.on("error", (err) => {
      console.warn("[WsHealth] MQTT error:", err.message)
      setIsLive(false)
      // No reconectar: evita el bucle de intentos que provoca el ban de EMQX.
      if (isFatalMqttError(err.message)) client.end(true)
    })

    return () => {
      closing = true
      client.end()
    }
  }, [])

  return isLive
}
