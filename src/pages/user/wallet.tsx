import React from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { CONFIG } from 'src/global-config';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

const metadata = { title: `Carteira - ${CONFIG.appName}` };

export function UserWalletPage() {
  const theme = useTheme();
  const primaryTint = (opacity: number) => varAlpha(theme.vars.palette.primary.mainChannel, opacity);
  const subtleBorder = theme.vars.borders.subtle;

  return (
    <>
      <title>{metadata.title}</title>

      <Box sx={{ p: { xs: 2, sm: 3, md: 4 }, maxWidth: 1440, mx: 'auto', width: '100%' }}>
        <Card
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: 2.5,
            border: `1px solid ${subtleBorder}`,
            bgcolor: 'background.paper',
            backgroundImage: 'none',
          }}
        >
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} sx={{ alignItems: { sm: 'center' } }}>
            <Box
              sx={{
                width: 52,
                height: 52,
                borderRadius: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                bgcolor: primaryTint(0.12),
                border: `1px solid ${primaryTint(0.28)}`,
                color: 'primary.dark',
                ...theme.applyStyles('dark', { color: 'primary.light' }),
              }}
            >
              <Iconify icon="solar:wallet-linear" width={26} />
            </Box>

            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" sx={{ fontWeight: 800, mb: 0.5 }}>
                Carteira
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Espaço reservado para gestão de chaves, saldos, recompensas do nó e custódia pessoal do operador.
              </Typography>
            </Box>
          </Stack>
        </Card>
      </Box>
    </>
  );
}

export default UserWalletPage;
