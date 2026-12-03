import type { Config } from 'tailwindcss';

// Los colores son variables CSS (cambian con el modo oscuro). color-mix permite
// usar los modificadores de opacidad de Tailwind (bg-success/15, etc.), que con
// var() a secas no generaban ninguna regla.
const withAlpha = (variable: string) =>
  `color-mix(in srgb, var(${variable}) calc(<alpha-value> * 100%), transparent)`;

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: withAlpha('--color-primary'),
        'on-primary': withAlpha('--color-on-primary'),
        secondary: withAlpha('--color-secondary'),
        accent: withAlpha('--color-accent'),
        background: withAlpha('--color-background'),
        foreground: withAlpha('--color-foreground'),
        card: withAlpha('--color-card'),
        muted: withAlpha('--color-muted'),
        'muted-foreground': withAlpha('--color-muted-foreground'),
        border: withAlpha('--color-border'),
        destructive: withAlpha('--color-destructive'),
        success: withAlpha('--color-success'),
        ring: withAlpha('--color-ring'),
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
