// Guion del anuncio: qué toma va en cada momento, qué dice el título y dónde mira la cámara.
// Los tiempos `t` son segundos dentro de la toma; `m("marca")` es el momento que anotó el grabador.
// Lo usan el montaje (Anuncio.tsx) y el sonido (sonido.mjs), para que coincidan.
export const FPS = 60
/** La música va a 120 pulsos por minuto y cada escena dura pulsos enteros: los cortes caen a tiempo. */
export const BEAT = FPS / 2
export const INTRO = 14 * BEAT, OUTRO = 12 * BEAT
/** Lo que se solapan dos escenas al desplazarse la cámara. */
export const PAN = 36

const SCENES = {
  inicio: m => ({ zone: 0, titles: [[0, "Mira qué se está jugando"]], cam: [[0, 640, 330, 1]] }),
  equipo: m => ({
    zone: 0,
    titles: [[0, "Crea tu equipo"], [m("codigo") - .1, "Comparte el código"], [m("copa") - .5, "Inscríbelo y entra"]],
    cam: [[0, 640, 360, 1], [m("ventana") - .3, 640, 300, 1.3], [m("codigo") - .2, 480, 215, 1.75], [m("copa") - .8, 640, 360, 1]],
  }),
  resolver: m => ({
    zone: 1, speed: [[m("codigo") + 1, m("escrito"), 1.5]],
    titles: [[0, "Resuelve el problema"], [m("escrito") + .2, "Pruébalo con los ejemplos"], [m("prueba") + 1.4, "Envíalo y gana puntos"]],
    cam: [[0, 640, 400, 1], [m("codigo") - .2, 780, 230, 1.5], [m("escrito") + .2, 780, 520, 1.6], [m("aceptado") - .35, 700, 170, 1.35]],
  }),
  laberinto: m => ({
    zone: 2,
    titles: [[0, "Cada puerta cuesta puntos"], [m("ayuda") - .9, "Tu equipo suma mientras avanzas"], [m("ultima") - 2.6, "Llega antes que los demás"], [m("meta") - .1, "¡Primeros en la meta!"]],
    cam: [[0, 640, 360, 1], [m("ayuda") - 1, 330, 200, 1.9], [m("sumado") + 1.2, 640, 360, 1], [m("meta") + .5, 700, 300, 1.35]],
  }),
  ranking: m => ({ zone: 2, still: true, titles: [[0, "Cada solución mueve la tabla"]], cam: [[0, 640, 360, 1]] }),
  final: m => ({
    zone: 3, titles: [[0, "Al final, el ranking se congela"], [m("podio") - .4, "Y el ganador se revela en la premiación"]],
    cam: [[0, 640, 360, 1], [m("podio") + .1, 640, 360, 1.4], [m("tabla") - .2, 640, 360, 1]],
  }),
  organizar: m => ({
    zone: 3, titles: [[0, "¿Organizas? Genera el laberinto en un clic"]],
    cam: [[0, 640, 360, 1]],
  }),
}

/** Escenas con su posición en el video. `at(t)` pasa de segundos de la toma a cuadros de la escena. */
export function plan(tomas) {
  let from = INTRO
  const scenes = Object.entries(SCENES).filter(([id]) => tomas[id]).map(([id, build]) => {
    const take = tomas[id], s = build(key => { if (!take.marks[key]) throw new Error(`Falta la marca ${key} en ${id}`); return take.marks[key].t })
    const parts = []
    let t = 0
    for (const [a, b, rate] of [...(s.speed ?? []), [take.duration, take.duration, 1]]) {
      if (a > t) parts.push({ a: t, b: a, rate: 1 })
      if (b > a) parts.push({ a, b, rate })
      t = b
    }
    let f = 0
    for (const p of parts) { p.from = f; f += (p.b - p.a) * FPS / p.rate }
    const at = v => { const p = parts.findLast(p => v >= p.a) ?? parts[0]; return p.from + (v - p.a) * FPS / p.rate }
    const time = frame => { const p = parts.findLast(p => frame >= p.from) ?? parts[0]; return p.a + (frame - p.from) * p.rate / FPS }
    const length = Math.floor((f - PAN) / BEAT) * BEAT
    const scene = { id, ...s, take, parts, at, time, from, length }
    from += length
    return scene
  })
  return { scenes, outro: from, total: from + OUTRO }
}
