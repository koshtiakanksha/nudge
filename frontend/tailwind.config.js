/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      // The values are in globals.css: the student pages have their own, with a dark mode.
      colors: {
        card: "rgb(var(--card) / <alpha-value>)", // boxes and fields
        ink: "rgb(var(--ink) / <alpha-value>)",        // near-black green-ink, body text
        paper: "rgb(var(--paper) / <alpha-value>)",      // warm paper background
        moss: "rgb(var(--moss) / <alpha-value>)",       // deep moss green, primary
        moss2: "rgb(var(--moss2) / <alpha-value>)",      // lighter moss for hover
        clay: "rgb(var(--clay) / <alpha-value>)",       // burnt clay/terracotta accent (alerts, CTAs)
        amber: "rgb(var(--amber) / <alpha-value>)", // over a budget
        gold: "rgb(var(--gold) / <alpha-value>)",       // muted gold, used sparingly for highlights
        line: "rgb(var(--line) / <alpha-value>)",       // hairline border on paper
        slate: "rgb(var(--slate) / <alpha-value>)",      // secondary text
      },
      fontFamily: {
        display: ["var(--font-display)", "serif"],
        body: ["var(--font-body)", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      borderRadius: {
        sm: "4px",
        md: "8px",
        lg: "14px",
      },
    },
  },
  plugins: [],
};
