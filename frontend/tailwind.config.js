/** @type {import("tailwindcss").Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
  extend: {
    fontFamily: {
      sans: ['Inter', 'system-ui', 'sans-serif'],
      mono: ['"Geist Mono"', 'Menlo', 'monospace'],
    },
    colors: {
      primary: {
        DEFAULT: '#18A0FB', hover: '#0A79CC', pressed: '#0968B3',
        tint: '#E9F5FF', 'tint-hover': '#D3EBFF',
        50: '#E9F5FF', 100: '#D3EBFF', 200: '#A6D7FF', 300: '#6FBFFF',
        400: '#39ADFF', 500: '#18A0FB', 600: '#0A79CC', 700: '#0968B3',
        800: '#0A4E85', 900: '#063050',
      },
      brand:   '#EB3656',
      success: { DEFAULT: '#15803D', dot: '#22C55E', tint: '#F0FDF4' },
      warning: { DEFAULT: '#92400E', dot: '#F59E0B', tint: '#FFFBEB' },
      danger:  { DEFAULT: '#B91C1C', dot: '#EF4444', tint: '#FEF2F2' },
      ai:      { DEFAULT: '#4F46E5', text: '#4338CA', tint: '#EEF2FF' },
      canvas:  '#F4F4F4',
      page:    '#F7F7F8',
    },
    fontSize: {
      display:    ['28px', { lineHeight: '36px', letterSpacing: '-0.02em',  fontWeight: '600' }],
      heading:    ['22px', { lineHeight: '30px', letterSpacing: '-0.015em', fontWeight: '600' }],
      subheading: ['18px', { lineHeight: '26px', letterSpacing: '-0.01em',  fontWeight: '600' }],
      title:      ['15px', { lineHeight: '22px', fontWeight: '600' }],
      body:       ['14px', { lineHeight: '22px' }],
      small:      ['13px', { lineHeight: '20px' }],
      caption:    ['12px', { lineHeight: '16px' }],
      label:      ['11px', { lineHeight: '16px', letterSpacing: '0.06em', fontWeight: '600' }],
    },
    borderRadius: { DEFAULT: '8px', lg: '12px' },   // plus rounded-full; no other radii
    boxShadow: {
      sm: '0 1px 2px rgba(24,24,27,.06)',    // dropdowns, popovers, raised segments
      lg: '0 8px 24px rgba(24,24,27,.14)',   // modals, floating toolbar, toasts
    },
  },
},
  plugins: [],
}
