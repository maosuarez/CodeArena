import { execFileSync } from "node:child_process"

const clean = () => { execFileSync(`${__dirname}/../backend/.venv/bin/python`, [`${__dirname}/probes/clean.py`]) }

/** Deja la base sin restos de pruebas, antes y después de correrlas. */
export default function setup() {
  clean()
  return clean
}
