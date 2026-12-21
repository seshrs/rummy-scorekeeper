import React from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';

/** App bar title; clicking it leaves the room and returns to the home page. */
export default function AppBarTitle({ title }: { title: string }) {
  const navigate = useNavigate();
  return (
    <Tooltip title="Back to home (change room)">
      <Button
        color="inherit"
        onClick={() => navigate('/')}
        sx={{
          textTransform: 'none',
          fontSize: '1.25rem',
          fontWeight: 500,
          mr: 'auto',
          maxWidth: '100%',
        }}
        aria-label={`${title}: back to home`}
      >
        {title}
      </Button>
    </Tooltip>
  );
}
