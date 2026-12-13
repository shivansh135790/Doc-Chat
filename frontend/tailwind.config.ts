import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ground: "var(--ground)",
        "ground-secondary": "var(--ground-secondary)",
        ink: "var(--ink)",
        "ink-secondary": "var(--ink-secondary)",
        muted: "var(--muted)",
        pigment: "var(--pigment)",
        hairline: "var(--hairline)",
      },
      fontFamily: {
        display: ["var(--font-instrument-serif)", "serif"],
        mono: ["var(--font-azeret-mono)", "monospace"],
      },
      borderRadius: {
        none: "0",
        DEFAULT: "0",
        sm: "0",
        md: "0",
        lg: "0",
        xl: "0",
        "2xl": "0",
        "3xl": "0",
        full: "0",
      },
    },
  },
  plugins: [],
};

export default config;
