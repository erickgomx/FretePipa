import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#09090B',
        card: '#18181B',
        'card-muted': '#27272A',
        border: '#27272A',
        foreground: '#FAFAFA',
        'financial-emerald': '#22C55E',
        'alert-yellow': '#FACC15',
      },
    },
  },
  plugins: [],
};

export default config;
