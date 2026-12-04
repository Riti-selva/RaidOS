/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      colors: {
        ink: { 950: '#070b16', 900: '#0b1120', 850: '#0f1629', 800: '#131b31', 700: '#1c2540', 600: '#28324f', 500: '#3a4566' },
      },
    },
  },
  plugins: [],
}
