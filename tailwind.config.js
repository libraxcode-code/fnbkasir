/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        ink: '#09090B',
        surface: '#FFFFFF',
        subtle: '#F8FAFC',
        line: '#CBD5E1',
        emerald: {
          600: '#059669',
        },
        amber: {
          600: '#D97706',
        },
        red: {
          600: '#DC2626',
        },
      },
      borderRadius: {
        sharp: '2px',
      },
    },
  },
  plugins: [],
};
