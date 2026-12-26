import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

// Los colores salen de los tokens de globals.css (success, warning, danger, team-*…):
// así ambos temas conservan el contraste.
const PALETTE = "/(^|[\\s:])(bg|text|border(-[lrtbxy])?|from|via|to|ring|fill|stroke|shadow)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\\d{2,3}/";
const message = "Usa los tokens de color de globals.css en vez de la paleta fija de Tailwind.";

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${PALETTE}]`, message },
        { selector: `TemplateElement[value.raw=${PALETTE}]`, message },
      ],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
