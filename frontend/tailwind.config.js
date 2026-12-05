/** @type {import('tailwindcss').Config} */
// RaidOS "Crimson Pixel" theme - modelled on a red/black pixel-art game
// presentation: deep black-red backgrounds, red smoke, thin red frames,
// white pixel headings and red accents.
// Colour names used across the components are re-mapped here, so every page
// picks up the theme automatically:
//   ink -> dark surfaces and red-tinted frames   slate -> light text
//   indigo/clay -> crimson accent                 emerald/amber/rose/sky/violet -> status colours (dark-friendly)
const ramp = (text, mid, tint) => ({
  100: text, 200: text, 300: text, 400: mid, 500: mid, 600: mid, 700: text, 800: text, 900: tint, 950: tint,
})

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        display: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        pixel: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        brush: ['"Rubik Wet Paint"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: { lg: '2px', xl: '3px', '2xl': '4px', full: '9999px' },
      colors: {
        ink: {
          950: '#0B0303', // page
          900: '#170606', // panels
          850: '#1E0808',
          800: '#2A0B0A', // wells, hover
          700: '#5C1713', // frame lines
          600: '#8E2018', // strong frame
          500: '#B8342A',
        },
        slate: {
          100: '#F7EEEB', 200: '#F7EEEB', 300: '#E9D6D1', 400: '#CDB0AA', 500: '#A8847E',
          600: '#7E5C57', 700: '#5C1713', 800: '#3A0E0C', 900: '#2A0B0A',
        },
        indigo: { ...ramp('#FF6A5C', '#E8301F', '#3B0C0A'), 500: '#E8301F', 400: '#FF4A36' },
        emerald: { ...ramp('#7FE38E', '#2FB84F', '#0E2614') },
        amber: { ...ramp('#FFCF5C', '#FFB020', '#33240A') },
        rose: { ...ramp('#FF7A86', '#FF3B4E', '#3A0A12') },
        orange: { ...ramp('#FF8A4C', '#FF6A1F', '#3A160A') },
        sky: { ...ramp('#8CCBFF', '#2F9BFF', '#0B1D30') },
        violet: { ...ramp('#CDA8FF', '#8E5BFF', '#20123A') },
        teal: { ...ramp('#6FE3D6', '#1FC2B2', '#0A2826') },
        fuchsia: { ...ramp('#FF8AD8', '#E04BB5', '#33102A') },
        clay: '#E8301F',
        crimson: '#E8301F',
        blood: '#7A0F0A',
        navy: '#0B0303',
        night: '#0B0303',
        gold: '#FFC94D',
        parchment: '#0B0303',
        sticky: '#33240A',
      },
      boxShadow: {
        paper: '0 0 0 1px rgba(232,48,31,.08), 0 10px 30px rgba(0,0,0,.45)',
        note: '0 0 0 1px rgba(232,48,31,.25), 0 18px 40px rgba(0,0,0,.6)',
        chunky: '3px 3px 0 #000',
        glow: '0 0 18px rgba(232,48,31,.55)',
      },
    },
  },
  plugins: [],
}
