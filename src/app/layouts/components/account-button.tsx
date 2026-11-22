import type { IconButtonProps } from '@mui/material/IconButton';

import Box from '@mui/material/Box';
import Avatar from '@mui/material/Avatar';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';

// ----------------------------------------------------------------------

export type AccountButtonProps = IconButtonProps & {
  displayName: string;
  avatarUrl?: string;
  isConfigured?: boolean;
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * Gatilho circular de identidade no cabeçalho do DevOS Desktop.
 * Estilizado no padrão oficial Carbono & Ouro Binance com indicador de status real do cofre.
 */
export function AccountButton({
  displayName,
  avatarUrl,
  isConfigured = false,
  sx,
  ...other
}: AccountButtonProps) {
  return (
    <Tooltip title={`${displayName} • Abrir conta`} arrow placement="bottom-end">
      <IconButton
        aria-label="Abrir menu da conta"
        sx={[
          {
            p: 0,
            position: 'relative',
            transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            '&:hover': {
              transform: 'scale(1.05)',
              '& .account-avatar-ring': {
                boxShadow:
                  '0 0 14px rgba(240, 185, 11, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
              },
            },
            '&:active': {
              transform: 'scale(0.96)',
            },
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
        {...other}
      >
        <Box
          className="account-avatar-ring"
          sx={{
            p: '2px',
            borderRadius: '50%',
            width: 36,
            height: 36,
            background:
              'linear-gradient(135deg, #FFE066 0%, #F0B90B 52%, rgba(148, 163, 184, 0.5) 100%)',
            boxShadow:
              '0 4px 12px -3px rgba(240, 185, 11, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
            transition: 'box-shadow 220ms ease',
          }}
        >
          <Avatar
            src={avatarUrl || '/default-avatar.png'}
            alt={displayName}
            sx={{
              width: 1,
              height: 1,
              bgcolor: '#181A20',
              color: '#FCD535',
              fontSize: '0.78rem',
              fontWeight: 800,
              '& .MuiAvatar-img': {
                objectFit: 'cover',
                transform: avatarUrl ? 'none' : 'scale(1.14)',
              },
            }}
          >
            {getInitials(displayName)}
          </Avatar>
        </Box>

        {/* Indicador real de status da identidade (Verde Positivo #0ECB81 ou Ouro Pendente #F0B90B) */}
        <Box
          sx={{
            position: 'absolute',
            bottom: 0,
            right: 0,
            width: 10,
            height: 10,
            borderRadius: '50%',
            bgcolor: isConfigured ? '#0ECB81' : '#F0B90B',
            border: (theme) =>
              `2px solid ${theme.palette.mode === 'dark' ? '#181A20' : '#FFFFFF'}`,
            boxShadow: isConfigured
              ? '0 0 6px rgba(14, 203, 129, 0.7)'
              : '0 0 6px rgba(240, 185, 11, 0.65)',
          }}
        />
      </IconButton>
    </Tooltip>
  );
}
