/** @type {import('tailwindcss').Config} */
// "RaidOS Field Journal" design system (from RaidOS_UI_v2).
// The colour scales below re-map the names used across the components to the
// warm parchment palette, so every page picks up the new look automatically:
//   ink     -> parchment surfaces and warm borders
//   slate   -> charcoal ink / warm grey text
//   indigo  -> terracotta clay (primary)      emerald -> moss green (success)
//   amber   -> mustard (warning / pause)      rose    -> brick red (errors)
//   sky/violet/teal -> muted earthy accents (no navy, no purple)
const ramp = (dark, mid, light) => ({
  100: dark, 200: dark, 300: dark, 400: mid, 500: mid, 600: mid, 700: dark, 800: dark, 900: light, 950: light,
})

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: { lg: '10px', xl: '14px' },
      colors: {
        ink: {
          950: '#F6F1E7', // parchment (app background)
          900: '#FBF8F2', // cream card
          850: '#F8F4EC', // node / input body
          800: '#EDE6D8', // recessed wells, hover
          700: '#DDD5C7', // 1px warm border
          600: '#C7BDB0', // strong border
          500: '#A89D8F',
        },
        slate: {
          100: '#2B2622', 200: '#2B2622', 300: '#3A342E', 400: '#615E57',
          500: '#7A7066', 600: '#9A8F82', 700: '#C7BDB0', 800: '#DDD5C7', 900: '#EDE6D8',
        },
        indigo: { ...ramp('#9F4021', '#C65D3B', '#FFEDE8'), 500: '#9F4021', 400: '#C65D3B' },
        emerald: { ...ramp('#496636', '#5E7D4A', '#EBF3E4') },
        amber: { ...ramp('#8A6418', '#D9A441', '#FDF4DF') },
        rose: { ...ramp('#A63D2F', '#A63D2F', '#F9E7E4') },
        orange: { ...ramp('#9F4021', '#C65D3B', '#FFEDE8') },
        sky: { ...ramp('#4E6A70', '#6A8A90', '#E8EFEE') },
        violet: { ...ramp('#7A4B2E', '#8B5A3C', '#F3E9E1') },
        teal: { ...ramp('#496636', '#5E7D4A', '#EBF3E4') },
        fuchsia: { ...ramp('#8B3F5A', '#A65B76', '#F6E6EC') },
        clay: '#C65D3B',
        parchment: '#F6F1E7',
        sticky: '#FAF0CA',
      },
      boxShadow: {
        paper: '0 2px 6px rgba(43,38,34,0.05), 0 1px 2px rgba(43,38,34,0.04)',
        note: '0 4px 10px rgba(43,38,34,0.07)',
      },
    },
  },
  plugins: [],
}
