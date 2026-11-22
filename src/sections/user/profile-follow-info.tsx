import React from 'react';

import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';

// ----------------------------------------------------------------------

type Props = {
  follower?: number;
  following?: number;
  completenessScore?: number;
  walletsCount?: number;
};

export function ProfileFollowInfo({
  follower,
  following,
  completenessScore,
  walletsCount,
}: Props) {
  const hasVaultMetrics = completenessScore !== undefined || walletsCount !== undefined;
  const leftValue = hasVaultMetrics
    ? `${completenessScore ?? 0}%`
    : (follower ?? 0).toLocaleString('pt-BR');
  const leftLabel = hasVaultMetrics ? 'Completude Civil' : 'Seguidores';

  const rightValue = hasVaultMetrics
    ? `${walletsCount ?? 0}`
    : (following ?? 0).toLocaleString('pt-BR');
  const rightLabel = hasVaultMetrics ? 'Carteiras no Cofre' : 'Seguindo';

  return (
    <Card sx={{ py: 2.5, borderRadius: 2 }}>
      <Stack
        direction="row"
        divider={<Divider orientation="vertical" flexItem sx={{ borderStyle: 'dashed' }} />}
        sx={{ textAlign: 'center' }}
      >
        <Stack sx={{ width: 1 }}>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>
            {leftValue}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            {leftLabel}
          </Typography>
        </Stack>

        <Stack sx={{ width: 1 }}>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>
            {rightValue}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            {rightLabel}
          </Typography>
        </Stack>
      </Stack>
    </Card>
  );
}
