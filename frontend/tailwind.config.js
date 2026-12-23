/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(${name}) / <alpha-value>)`;

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: token("--canvas"),
        surface: token("--surface"),
        "surface-2": token("--surface-2"),
        "surface-3": token("--surface-3"),
        line: token("--line"),
        "line-strong": token("--line-strong"),
        ink: token("--ink"),
        "ink-2": token("--ink-2"),
        "ink-3": token("--ink-3"),
        accent: token("--accent"),
        "accent-ink": token("--accent-ink"),
        "accent-text": token("--accent-text"),
        success: token("--success"),
        warning: token("--warning"),
        danger: token("--danger")
      },
      fontFamily: {
        sans: ["Archivo Variable", "Archivo", "Segoe UI", "system-ui", "sans-serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "SFMono-Regular", "monospace"]
      },
      fontSize: {
        "2xs": ["10.5px", { lineHeight: "14px" }],
        xs: ["11.5px", { lineHeight: "16px" }],
        sm: ["12.5px", { lineHeight: "18px" }],
        base: ["13.5px", { lineHeight: "21px" }],
        md: ["15px", { lineHeight: "23px" }],
        lg: ["16px", { lineHeight: "25px" }],
        xl: ["18px", { lineHeight: "26px" }],
        "2xl": ["22px", { lineHeight: "28px" }],
        "3xl": ["30px", { lineHeight: "34px" }],
        "4xl": ["40px", { lineHeight: "42px" }]
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "10px",
        md: "12px",
        lg: "14px",
        xl: "18px",
        "2xl": "20px"
      },
      boxShadow: {
        raised: "0 1px 0 0 rgb(var(--line)), 0 16px 32px -20px rgb(0 0 0 / 0.35)",
        float: "0 1px 0 0 rgb(var(--line)), 0 24px 48px -24px rgb(0 0 0 / 0.45)",
        sheet: "0 -1px 0 0 rgb(var(--line)), 0 -24px 48px -24px rgb(0 0 0 / 0.55)"
      },
      maxWidth: {
        reading: "68ch"
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.16, 1, 0.3, 1)"
      }
    }
  },
  plugins: []
};
