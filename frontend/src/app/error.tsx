'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <Box sx={{ p: 6, textAlign: 'center' }}>
      <Typography variant="h5" sx={{ mb: 1 }}>
        Something went wrong
      </Typography>
      <Typography sx={{ color: 'text.secondary', mb: 3 }}>The page hit an unexpected error. Your data is safe.</Typography>
      <Button variant="contained" color="inherit" onClick={reset}>
        Try again
      </Button>
    </Box>
  );
}
