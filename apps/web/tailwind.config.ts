import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        studio: {
          bg: "#0e0f12",
          surface: "#16181d",
          panel: "#1c1f26",
          border: "#2a2e39",
          muted: "#8b92a5",
          accent: "#ef4444",
        },
      },
    },
  },
  plugins: [],
};

export default config;
