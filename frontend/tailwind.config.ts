import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Universal Legal Intelligence palette (Midnight Indigo & Deep Violet)
        pak: {
          50: "#F0F4FF",
          100: "#E0E7FE",
          200: "#C7D2FE",
          300: "#A5B4FC",
          400: "#818CF8",
          500: "#6366F1",
          600: "#4F46E5",
          700: "#3B44B0",
          800: "#222560",
          900: "#111438",
          950: "#080A1F",
        },
        // Refined legal gold / amber for seals, scales & highlights
        brass: {
          100: "#FEF7E6",
          200: "#FDECC2",
          300: "#FAD889",
          400: "#F4BF50",
          500: "#DFA026",
          600: "#B87A14",
          700: "#8C580C",
        },
        // Sapphire citation & analytical accent
        lapis: {
          50: "#F0F9FF",
          100: "#E0F2FE",
          200: "#BAE6FD",
          500: "#0284C7",
          600: "#0369A1",
          700: "#075985",
        },
        paper: "#F8FAFC",
        ink: "#0F172A",
        muted: "#64748B",
        verdict: "#DC2626",
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        file: "0 1px 3px rgba(17,20,56,.05), 0 16px 36px -16px rgba(17,20,56,.18)",
        lift: "0 24px 56px -20px rgba(8,10,31,.35)",
        glow: "0 0 25px -5px rgba(99,102,241,.35)",
      },
      keyframes: {
        rise: {
          "0%": { opacity: "0", transform: "translateY(26px) scale(.985)" },
          "100%": { opacity: "1", transform: "none" },
        },
        beam: {
          "0%,100%": { transform: "rotate(-1.2deg)" },
          "50%": { transform: "rotate(1.2deg)" },
        },
        flash: {
          "0%": { boxShadow: "0 0 0 0 rgba(79,70,229,.55)" },
          "100%": { boxShadow: "0 0 0 14px rgba(79,70,229,0)" },
        },
      },
      animation: {
        rise: "rise .9s cubic-bezier(.2,.7,.2,1) both",
        beam: "beam 3.2s ease-in-out infinite",
        flash: "flash 1s ease-out 1",
      },
    },
  },
  plugins: [],
};

export default config;
