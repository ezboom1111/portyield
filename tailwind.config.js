/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F6F7F9",
        surface: "#FFFFFF",
        sunken: "#EFF1F5",
        tint: "#EAF0FA",
        ink: {
          900: "#0E1726",
          700: "#344054",
          500: "#667085",
          400: "#98A2B3",
        },
        line: {
          DEFAULT: "#E4E7EC",
          strong: "#D0D5DD",
          divider: "#EEF0F3",
        },
        cta: {
          DEFAULT: "#0E121B",
          hover: "#252B37",
        },
        brand: {
          DEFAULT: "#0B6E4F",
          soft: "#E6F4EE",
          ink: "#064E3B",
        },
        info: {
          DEFAULT: "#2459D6",
          soft: "#EEF3FD",
        },
        warning: {
          DEFAULT: "#B54708",
          soft: "#FFF6E5",
        },
        danger: {
          DEFAULT: "#C8323B",
          soft: "#FDECEC",
        },
      },
      fontFamily: {
        sans: ['"Pretendard Variable"', "Pretendard", "Inter", "system-ui", "sans-serif"],
        serif: ['"Newsreader"', "Georgia", "serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(14, 23, 38, 0.05)",
        pop: "0 12px 32px -12px rgba(14, 23, 38, 0.18)",
      },
    },
  },
  plugins: [],
};
