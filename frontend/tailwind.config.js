/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'bg-base': '#0f172a',
        'bg-surface': '#1e293b',
        'bg-border': '#334155',
      }
    },
  },
  plugins: [],
}
