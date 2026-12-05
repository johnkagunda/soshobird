/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#f5c518', // yellow accent
          light:   '#f7d44c',
          dark:    '#d4a800',
        },
        surface: {
          DEFAULT: '#0f0f0f',
          raised:  '#1a1a1a',
          border:  '#2a2a2a',
        },
      },
    },
  },
  plugins: [],
}
