/** @type {import('tailwindcss').Config} */
// RaidOS "Sky Arena" game theme.
// The colour names used across components are re-mapped to a bright, cartoon
// game palette, so every page picks up the new look automatically:
//   ink     -> card / surface whites and soft sky tints, light outlines
//   slate   -> deep "ink navy" text
//   indigo  -> sunset orange (primary)     emerald -> leaf green (success)
//   amber   -> gold (warning / loot)       rose    -> ruby red (danger)
//   sky     -> sky blue (info)             violet  -> magic purple
const ramp = (text, mid, tint) => ({
  100: text, 200: text, 300: text, 400: mid, 500: mid, 600: mid, 700: text, 800: text, 900: tint, 950: tint,
})

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Nunito', 'ui-rounded', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['"Lilita One"', '"Arial Rounded MT Bold"', 'Nunito', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: { lg: '12px', xl: '16px', '2xl': '22px' },
      colors: {
        ink: {
          950: '#EAF4FF', // page wash behind cards
          900: '#FFFFFF', // cards
          850: '#F7FBFF',
          800: '#EEF4FF', // recessed wells, hover
          700: '#D4E2F7', // light outline
          600: '#B9CCEC', // stronger outline
          500: '#8EA3C8',
        },
        slate: {
          100: '#1B2547', 200: '#1B2547', 300: '#2C3A63', 400: '#56668F',
          500: '#7787AB', 600: '#9AA8C6', 700: '#B9CCEC', 800: '#D4E2F7', 900: '#EEF4FF',
        },
        indigo: { ...ramp('#D85C00', '#FF8A1F', '#FFF0E0'), 500: '#FF7A00', 400: '#FF9A3D' },
        emerald: { ...ramp('#16893A', '#2FB84F', '#E3F8E8') },
        amber: { ...ramp('#A86A00', '#FFC21A', '#FFF7D6') },
        rose: { ...ramp('#D42A40', '#FF4D61', '#FFE6EA') },
        orange: { ...ramp('#D85C00', '#FF8A1F', '#FFF0E0') },
        sky: { ...ramp('#1666C5', '#2F9BFF', '#E2F0FF') },
        violet: { ...ramp('#6A3FD9', '#8E5BFF', '#F0E9FF') },
        teal: { ...ramp('#0F8A80', '#1FC2B2', '#DDF8F5') },
        fuchsia: { ...ramp('#B3268F', '#E04BB5', '#FCE6F5') },
        clay: '#FF7A00',
        navy: '#1B2547',
        night: '#141C3A',
        gold: '#FFC21A',
        parchment: '#EAF4FF',
        sticky: '#FFF7D6',
      },
      boxShadow: {
        paper: '0 4px 0 rgba(27,37,71,.12), 0 8px 18px rgba(27,37,71,.08)',
        note: '0 6px 0 rgba(27,37,71,.14), 0 14px 28px rgba(27,37,71,.14)',
        chunky: '0 5px 0 rgba(27,37,71,.22)',
      },
    },
  },
  plugins: [],
}
