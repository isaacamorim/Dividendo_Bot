import type { Config } from "tailwindcss";

// Os valores vivem em app/globals.css (:root); aqui só são mapeados.
// `zinc` aponta para a rampa navy (mesma paleta do Tradeon), então as classes
// zinc-* do app inteiro mudam de cor editando só o :root.
const cor = (v: string) => `rgb(var(${v}) / <alpha-value>)`;
const rampa = (nome: string, tons: number[]) =>
  Object.fromEntries(tons.map((t) => [t, cor(`--${nome}-${t}`)]));

const config: Config = {
  content: ["./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        zinc: rampa("navy", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        brand: rampa("blue", [300, 400, 500, 600, 700]),
        surface: { DEFAULT: cor("--surface"), 2: cor("--surface-2") },
        line: cor("--line"),
        up: cor("--up"),
        down: cor("--down"),
        wait: cor("--wait"),
      },
      fontFamily: {
        sans: ["var(--font-sora)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: { brand: "10px", lg: "6px", xl: "8px", "2xl": "10px" },
      boxShadow: {
        pop: "0 12px 32px -8px rgb(2 6 20 / 0.7), 0 0 0 1px rgb(var(--navy-700))",
      },
    },
  },
  plugins: [],
};
export default config;
