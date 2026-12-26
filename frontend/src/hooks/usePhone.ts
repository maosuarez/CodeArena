import { useSyncExternalStore } from "react"

const TOUCH = "(pointer: coarse)"
/** Lado corto a partir del cual una pantalla táctil es de tableta. */
const TABLET_SIDE = 600

const isPhone = () => window.matchMedia(TOUCH).matches && Math.min(screen.width, screen.height) < TABLET_SIDE

function subscribe(onChange: () => void) {
  const query = window.matchMedia(TOUCH)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Celular según su entrada principal y el tamaño de la pantalla, no el de la
 *  ventana: un computador con la ventana estrecha no cuenta. */
export const usePhone = () => useSyncExternalStore(subscribe, isPhone, () => false)
