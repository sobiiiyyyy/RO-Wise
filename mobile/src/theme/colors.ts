/**
 * "Deep Water" palette — mirrors frontend/src/styles/index.css and
 * docs/COLOR_SYSTEM.md. Colour is reserved for meaning: status, alerts, streams
 * and the one teal accent. Change the tokens in the web stylesheet first, then here.
 */
export const colors = {
  brand: {
    50: '#eef8f8',
    100: '#d1f2f2',
    200: '#a7e8e7',
    300: '#6bd8d7',
    400: '#2ebaba',
    500: '#009c9d',
    600: '#008282',
    700: '#136d6e',
    800: '#1c5858',
    900: '#1f4848',
    950: '#182e2e',
  },
  ink: {
    50: '#f6fbfd',
    100: '#eef5f8',
    200: '#e0e9ed',
    300: '#cbd6da',
    400: '#97a3a8',
    500: '#6a757a',
    600: '#4c575b',
    700: '#384348',
    800: '#202b30',
    900: '#0e1b20',
    950: '#020b10',
  },
  indigo: {
    50: '#f5f6f8',
    100: '#e7eaf4',
    200: '#d1daf1',
    300: '#b1c2f2',
    400: '#839ff8',
    500: '#5c7aff',
    600: '#4760e3',
    700: '#384dcf',
  },
  violet: {
    50: '#f6f5f8',
    100: '#ece8f4',
    200: '#ded5f1',
    300: '#cbb8f2',
    400: '#b48af8',
    500: '#9c66e8',
    600: '#844dcd',
    700: '#733ab9',
  },
  rose: { 50: '#f8f5f6', 100: '#f4e6eb', 500: '#db4a8e' },
  green: {
    50: '#f0f8f2',
    100: '#d9f2e0',
    400: '#42bf79',
    600: '#00874c',
    700: '#137242',
  },
  amber: {
    50: '#f8f5f2',
    100: '#f4e8dc',
    400: '#dc9228',
    600: '#9c6200',
    700: '#83540f',
  },
  red: {
    50: '#f8f5f4',
    100: '#f4e7e6',
    200: '#f2d1ce',
    400: '#f9766f',
    500: '#e94646',
    600: '#cc262e',
    700: '#b11622',
  },
  rail: '#04191f',
  railRaised: '#0e252c',
  railBorder: '#1a3239',
  white: '#ffffff',
  success: '#137242',
  warning: '#9c6200',
  danger: '#cc262e',
} as const;

/** Process streams — one colour, one meaning, in every chart and diagram. */
export const streams = {
  feed: colors.indigo[500],
  permeate: colors.brand[500],
  concentrate: colors.violet[500],
  feedGlow: colors.indigo[400],
  permeateGlow: colors.brand[400],
  concentrateGlow: colors.violet[400],
} as const;
