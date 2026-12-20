import type { Theme } from '@mui/material/styles';

// @mui/styles (legacy makeStyles) needs to be told about the theme shape.
declare module '@mui/styles' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DefaultTheme extends Theme {}
}
