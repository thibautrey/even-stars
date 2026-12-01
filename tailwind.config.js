/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'text': 'var(--color-text)',
        'text-dim': 'var(--color-text-dim)',
        'bg': 'var(--color-bg)',
        'surface': 'var(--color-surface)',
        'border': 'var(--color-border)',
        'accent': 'var(--color-accent)',
        'positive': 'var(--color-positive)',
        'negative': 'var(--color-negative)',
        'accent-warning': 'var(--color-accent-warning)',
      },
      borderRadius: {
        'DEFAULT': '6px',
      },
      fontFamily: {
        'display': ['FK Grotesk Neue', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      fontSize: {
        'very-large-title': ['24px', { lineHeight: '32px', letterSpacing: '-0.72px' }],
        'large-title': ['20px', { lineHeight: '28px', letterSpacing: '-0.6px' }],
        'medium-title': ['17px', { lineHeight: '24px', letterSpacing: '-0.17px' }],
        'medium-body': ['17px', { lineHeight: '24px', letterSpacing: '-0.17px' }],
        'normal-title': ['15px', { lineHeight: '20px', letterSpacing: '-0.15px' }],
        'normal-body': ['15px', { lineHeight: '20px', letterSpacing: '-0.15px' }],
        'normal-subtitle': ['13px', { lineHeight: '18px', letterSpacing: '-0.13px' }],
        'normal-detail': ['11px', { lineHeight: '14px', letterSpacing: '-0.11px' }],
      },
    },
  },
  plugins: [],
}
