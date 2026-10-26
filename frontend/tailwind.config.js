/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#2563EB",
        success: "#16A34A",
        warning: "#F59E0B",
        danger: "#DC2626",
        surface: "#FFFFFF",
        canvas: "#F8FAFC",
        ink: "#0F172A",
        muted: "#64748B"
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "Helvetica Neue", "sans-serif"]
      },
      borderRadius: {
        input: "8px",
        card: "12px"
      },
      boxShadow: {
        float: "0 4px 24px rgba(15, 23, 42, 0.12)"
      }
    }
  },
  plugins: []
};
