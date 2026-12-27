import { Composition, staticFile } from "remotion"
import { Anuncio } from "./Anuncio"
import { FPS } from "./guion.mjs"

export const Root = () => (
  <Composition
    id="Anuncio" component={Anuncio} width={1920} height={1080} fps={FPS} durationInFrames={FPS} defaultProps={{ tomas: null as any }}
    calculateMetadata={async () => {
      const { plan } = await import("./guion.mjs")
      const tomas = await (await fetch(staticFile("tomas.json"))).json()
      return { props: { tomas }, durationInFrames: plan(tomas).total }
    }}
  />
)
