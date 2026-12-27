declare module "*.woff2" { const url: string; export default url }
declare module "*.mjs" { export const FPS: number, INTRO: number, OUTRO: number, PAN: number, BEAT: number; export function plan(t: any): { scenes: any[]; outro: number; total: number } }
