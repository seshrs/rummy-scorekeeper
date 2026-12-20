import React from 'react';
import { Typography, Grid } from '@mui/material';

const NotFound = () => (
  <Grid
    container
    spacing={0}
    direction="column"
    alignItems="center"
    justifyContent="center"
    style={{ minHeight: '100vh' }}
  >
    <Grid item>
      <Typography align="center" variant="h1">
        Not found!
      </Typography>
    </Grid>
  </Grid>
);

export default NotFound;
