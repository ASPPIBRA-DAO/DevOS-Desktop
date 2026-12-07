import type { IconButtonProps } from '@mui/material/IconButton';

import Box from '@mui/material/Box';
import Tooltip from '@mui/material/Tooltip';
import IconButton from '@mui/material/IconButton';

import { UserAvatar } from 'src/shared/components/user-avatar';

// ----------------------------------------------------------------------

export type AccountButtonProps = IconButtonProps & {
  displayName: string;
  avatarUrl?: string;
  isConfigured?: boolean;
};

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
          sx={(theme) => ({
            p: '2px',
            borderRadius: '50%',
            width: 36,
            height: 36,
            background: theme.vars.gradients.primary,
            boxShadow:
              '0 4px 12px -3px rgba(240, 185, 11, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
            transition: 'box-shadow 220ms ease',
          })}
        >
          <UserAvatar
            src={avatarUrl}
            name={displayName}
            size="100%"
            ring="none"
            decorative
          />
        </Box>

        {/* Indicador real de status da identidade (Verde Positivo ou Ouro Pendente) */}
        <Box
          sx={(theme) => ({
            position: 'absolute',
            bottom: 0,
            right: 0,
            width: 10,
            height: 10,
            borderRadius: '50%',
            bgcolor: isConfigured ? 'success.main' : 'primary.main',
            border: `2px solid ${theme.vars.palette.background.paper}`,
            boxShadow: isConfigured
              ? '0 0 6px rgba(14, 203, 129, 0.7)'
              : '0 0 6px rgba(240, 185, 11, 0.65)',
          })}
        />
      </IconButton>
    </Tooltip>
  );
}
