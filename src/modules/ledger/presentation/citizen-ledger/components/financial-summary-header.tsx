import type { IFinancialProfile } from '../../../domain/ledger-models';

import { useState } from 'react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import { alpha, useTheme } from '@mui/material/styles';
import LinearProgress from '@mui/material/LinearProgress';

import { Label } from 'src/shared/components/label';
import { Iconify } from 'src/shared/components/iconify';

import { IdentityAvatar } from 'src/modules/authentication';

// ----------------------------------------------------------------------

type Props = {
  years: string[];
  selectedYear: string;
  onSelectYear: (year: string) => void;
  onSearch: (value: string) => void;
  searchQuery: string;
  profile: IFinancialProfile;
  [key: string]: any;
};

export function FinancialSummaryHeader({
  years,
  selectedYear,
  onSelectYear,
  onSearch,
  searchQuery,
  profile,
  ...other
}: Props) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const isEmptyState = profile.associate.id === '--';
  const user = profile.associate;
  const fullName = user.name;
  const displayName = searchQuery || fullName;
  const avatarInitials = isEmptyState
    ? ''
    : user.name
    ? user.name.split(' ')[0].charAt(0).toUpperCase() + (user.name.split(' ')[1]?.charAt(0).toUpperCase() || '')
    : 'NI';

  const [showCpf, setShowCpf] = useState(false);
  const [showRg, setShowRg] = useState(false);

  const mockFinancialProfile = {
    contractedAmount: profile.contract.contractedAmount,
    paidAmount: profile.contract.paidAmount,
    openAmount: profile.contract.openAmount,
    financialStatus: profile.contract.status,
    nextDueDate: profile.obligations.nextDueDate,
    nextDueAmount: profile.obligations.nextDueAmount,
    pendingInstallments: profile.obligations.pendingInstallments,
    overdueInstallments: profile.obligations.overdueInstallments,
  };

  const percentQuitado = isEmptyState
    ? 0
    : mockFinancialProfile.contractedAmount > 0
    ? Math.round((mockFinancialProfile.paidAmount / mockFinancialProfile.contractedAmount) * 100)
    : 0;

  const subCardSx = {
    p: 2.5,
    borderRadius: 2,
    bgcolor: theme.vars?.surfaces.primary ?? 'background.paper',
    border: `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`,
    height: '100%',
  };

  return (
    <Box
      sx={{
        mb: 4,
        display: 'flex',
        borderRadius: 2,
        flexDirection: 'column',
        bgcolor: 'background.neutral',
        border: `1px solid ${theme.vars?.borders.subtle ?? theme.palette.divider}`,
        ...other,
      }}
    >
      <Box sx={{ p: 3 }}>
        <Grid container spacing={3}>
          {/* BLOCO 1 - IDENTIFICAÇÃO */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Box sx={subCardSx}>
              <Typography variant="overline" sx={{ color: 'text.disabled', mb: 2, display: 'block' }}>
                IDENTIFICAÇÃO
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
                <IdentityAvatar
                  src={user.photoURL || ''}
                  sx={{
                    width: 64,
                    height: 64,
                    mr: 2,
                    border: '2px solid',
                    borderColor: 'primary.main',
                    bgcolor: theme.vars
                      ? varAlpha(theme.vars.palette.primary.mainChannel, 0.12)
                      : alpha(theme.palette.primary.main, 0.12),
                    color: isDark ? 'primary.light' : 'primary.dark',
                    fontWeight: 700,
                    fontSize: '1.25rem',
                  }}
                >
                  {avatarInitials}
                </IdentityAvatar>
                <Box>
                  <Typography variant="h6" sx={{ color: 'text.primary', mb: 0.5 }}>
                    {isEmptyState ? '—' : displayName}
                  </Typography>
                  <Label
                    color={
                      isEmptyState
                        ? 'default'
                        : user.status === 'active'
                        ? 'success'
                        : user.status === 'suspended'
                        ? 'warning'
                        : 'default'
                    }
                    sx={{ textTransform: 'uppercase' }}
                  >
                    {isEmptyState ? '—' : user.status === 'active' ? 'Ativo' : user.status === 'suspended' ? 'Suspenso' : 'Inativo'}
                  </Label>
                </Box>
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    ASP-ID
                  </Typography>
                  <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                    {isEmptyState ? '—' : `#${user?.id || 'ASP-BR-8A9X2B'}`}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    Categoria
                  </Typography>
                  <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                    {isEmptyState ? '—' : user.category || 'Associado'}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    CPF
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                      {isEmptyState
                        ? '—'
                        : showCpf
                        ? user?.cpf || 'Não informado'
                        : user?.cpf
                        ? user.cpf.replace(/^\d{3}/, '***').replace(/\d{2}$/, '**')
                        : '***.***.***-**'}
                    </Typography>
                    <IconButton size="small" onClick={() => setShowCpf(!showCpf)} sx={{ p: 0.5 }} disabled={isEmptyState}>
                      <Iconify icon={showCpf ? 'solar:eye-bold-duotone' : 'solar:eye-closed-bold-duotone'} width={16} />
                    </IconButton>
                  </Box>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    RG
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="subtitle2" sx={{ color: 'text.primary' }}>
                      {isEmptyState
                        ? '—'
                        : showRg
                        ? user?.rg || 'Não informado'
                        : user?.rg
                        ? '**.***.***-**'
                        : '**.***.***-**'}
                    </Typography>
                    <IconButton size="small" onClick={() => setShowRg(!showRg)} sx={{ p: 0.5 }} disabled={isEmptyState}>
                      <Iconify icon={showRg ? 'solar:eye-bold-duotone' : 'solar:eye-closed-bold-duotone'} width={16} />
                    </IconButton>
                  </Box>
                </Box>
              </Box>
            </Box>
          </Grid>

          {/* BLOCO 2 - SITUAÇÃO FINANCEIRA */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Box sx={subCardSx}>
              <Typography variant="overline" sx={{ color: 'text.disabled', mb: 2, display: 'block' }}>
                SITUAÇÃO FINANCEIRA
              </Typography>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mb: 3 }}>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Valor Contratado</Typography>
                  <Typography variant="subtitle1" sx={{ color: 'text.primary' }}>
                    {isEmptyState ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(mockFinancialProfile.contractedAmount)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Valor Pago</Typography>
                  <Typography
                    variant="subtitle1"
                    sx={{
                      color: isEmptyState
                        ? 'text.primary'
                        : isDark
                          ? 'success.light'
                          : 'success.dark',
                    }}
                  >
                    {isEmptyState ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(mockFinancialProfile.paidAmount)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Saldo em Aberto</Typography>
                  <Typography
                    variant="subtitle1"
                    sx={{
                      color: isEmptyState
                        ? 'text.primary'
                        : isDark
                          ? 'warning.light'
                          : 'warning.dark',
                    }}
                  >
                    {isEmptyState ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(mockFinancialProfile.openAmount)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Situação</Typography>
                  <Box sx={{ mt: 0.5 }}>
                    <Label color={isEmptyState ? 'default' : 'success'}>{isEmptyState ? '—' : mockFinancialProfile.financialStatus}</Label>
                  </Box>
                </Box>
              </Box>

              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>Percentual Quitado</Typography>
                  <Typography variant="caption" sx={{ color: 'text.primary', fontWeight: 700 }}>{isEmptyState ? '—' : `${percentQuitado}%`}</Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={percentQuitado}
                  sx={{
                    height: 8,
                    borderRadius: 4,
                    bgcolor: theme.vars
                      ? varAlpha(theme.vars.palette.grey['500Channel'], 0.16)
                      : alpha(theme.palette.grey[500], 0.16),
                    '& .MuiLinearProgress-bar': { bgcolor: isEmptyState ? 'transparent' : 'success.main' },
                  }}
                />
              </Box>
            </Box>
          </Grid>

          {/* BLOCO 3 - OBRIGAÇÕES FINANCEIRAS */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Box sx={subCardSx}>
              <Typography variant="overline" sx={{ color: 'text.disabled', mb: 2, display: 'block' }}>
                OBRIGAÇÕES FINANCEIRAS
              </Typography>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3 }}>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Próximo Vencimento</Typography>
                  <Typography variant="subtitle1" sx={{ color: 'text.primary' }}>{isEmptyState ? '—' : mockFinancialProfile.nextDueDate}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Próxima Cobrança</Typography>
                  <Typography
                    variant="subtitle1"
                    sx={{
                      color: isEmptyState
                        ? 'text.primary'
                        : isDark
                          ? 'info.light'
                          : 'info.dark',
                    }}
                  >
                    {isEmptyState ? '—' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(mockFinancialProfile.nextDueAmount)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Parcelas Pendentes</Typography>
                  <Typography variant="subtitle1" sx={{ color: 'text.primary' }}>{isEmptyState ? '—' : mockFinancialProfile.pendingInstallments}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Parcelas Vencidas</Typography>
                  <Typography
                    variant="subtitle1"
                    sx={{
                      color: isEmptyState
                        ? 'text.primary'
                        : mockFinancialProfile.overdueInstallments > 0
                          ? isDark
                            ? 'error.light'
                            : 'error.dark'
                          : 'text.primary',
                    }}
                  >
                    {isEmptyState ? '—' : mockFinancialProfile.overdueInstallments}
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Grid>
        </Grid>
      </Box>

      {/* ABA DE FILTRO (PERÍODO) */}
      <Box
        sx={{
          p: { xs: 2.5, md: 3 },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: `1px dashed ${theme.vars?.borders.subtle ?? theme.palette.divider}`,
        }}
      >
        <Tabs
          value={selectedYear}
          onChange={(e, newValue) => onSelectYear(newValue)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          sx={{
            minHeight: 32,
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              minHeight: 32,
              minWidth: 0,
              px: 2.5,
              py: 0.5,
              borderRadius: 32,
              mr: 1.5,
              color: 'text.secondary',
              typography: 'subtitle2',
              fontWeight: 700,
              bgcolor: theme.vars
                ? varAlpha(theme.vars.palette.grey['500Channel'], 0.08)
                : alpha(theme.palette.grey[500], 0.08),
              transition: (t) => t.transitions.create(['all']),
              '&.Mui-selected': {
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
                boxShadow: theme.vars?.customShadows.primary ?? theme.shadows[4],
              },
              '&:hover:not(.Mui-selected)': {
                bgcolor: theme.vars
                  ? varAlpha(theme.vars.palette.grey['500Channel'], 0.16)
                  : alpha(theme.palette.grey[500], 0.16),
              },
            },
          }}
        >
          {years.map((year) => (
            <Tab key={year} label={year} value={year} disableRipple />
          ))}
        </Tabs>

        <Typography
          variant="overline"
          sx={{
            color: 'text.disabled',
            letterSpacing: 1,
            display: { xs: 'none', md: 'block' },
          }}
        >
          PERÍODO DE ANÁLISE
        </Typography>
      </Box>
    </Box>
  );
}
