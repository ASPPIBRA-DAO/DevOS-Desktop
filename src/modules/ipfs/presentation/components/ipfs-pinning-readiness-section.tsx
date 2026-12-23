import { varAlpha } from 'minimal-shared/utils';
import React, { useRef, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';

import { Iconify } from 'src/components/iconify';
import {
  getNativeLiquidGlassStyle,
  getNativeGemAccentClassName,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------

type SemanticTone = 'primary' | 'info' | 'success' | 'warning' | 'error';

export interface IpfsPinningReadinessSectionProps {
  isNodeOnline: boolean;
  peerId: string | null;
  version: string | null;
  isDevOsSpawned: boolean;
  repoSizeBytes: number;
  storageMaxBytes: number;
  addresses: string[];
  managedPinsCount: number;
  managedPinsSizeBytes: number;
  inboundPeersCount: number;
  totalPeersCount: number;
  isPeersLoading?: boolean;
  headerRightSlot?: React.ReactNode;
  bannerSlot?: React.ReactNode;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / 1024 ** exp;
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[exp]}`;
}

function formatPeerIdTruncated(peerId: string): string {
  if (peerId.length <= 20) {
    return peerId;
  }
  return `${peerId.slice(0, 10)}…${peerId.slice(-8)}`;
}

// ----------------------------------------------------------------------

export function IpfsPinningReadinessSection({
  isNodeOnline,
  peerId,
  version,
  isDevOsSpawned,
  repoSizeBytes,
  storageMaxBytes,
  addresses,
  managedPinsCount,
  managedPinsSizeBytes,
  inboundPeersCount,
  totalPeersCount,
  isPeersLoading = false,
  headerRightSlot,
  bannerSlot,
}: IpfsPinningReadinessSectionProps) {
  const theme = useTheme();
  const [copiedPeerId, setCopiedPeerId] = useState(false);
  const [showAddresses, setShowAddresses] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    []
  );

  const handleCopyPeerId = useCallback(async () => {
    if (!peerId || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(peerId);
      setCopiedPeerId(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedPeerId(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopiedPeerId(false);
    }
  }, [peerId]);

  const toneTint = (tone: SemanticTone, opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette[tone].mainChannel, opacity)
      : alpha(theme.palette[tone].main, opacity);

  const greyTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.grey['500Channel'], opacity)
      : alpha(theme.palette.grey[500], opacity);

  const hasQuotaLimit = storageMaxBytes > 0;
  const rawQuotaPercent = hasQuotaLimit
    ? Math.min(100, Math.max(0, (repoSizeBytes / storageMaxBytes) * 100))
    : 0;
  const quotaRounded = Math.round(rawQuotaPercent);
  const isQuotaWarning = hasQuotaLimit && rawQuotaPercent >= 90;

  const checkDaemonOk = isNodeOnline;
  const checkRepoOk = isNodeOnline && !isQuotaWarning;
  const checkInboundOk = isNodeOnline && inboundPeersCount > 0;
  const isCheckingReachability = isNodeOnline && isPeersLoading && totalPeersCount === 0;

  const completedChecks =
    (checkDaemonOk ? 1 : 0) + (checkRepoOk ? 1 : 0) + (checkInboundOk ? 1 : 0);

  let statusTone: SemanticTone = 'info';
  let statusSummaryText = 'Nó local desligado';

  if (!isNodeOnline) {
    statusTone = 'warning';
    statusSummaryText = 'Nó local desligado · inicie o daemon Kubo';
  } else if (completedChecks === 3) {
    statusTone = 'success';
    statusSummaryText = '3/4 pré-requisitos prontos · aguardando Fase 2';
  } else if (isQuotaWarning) {
    statusTone = 'warning';
    statusSummaryText = `${completedChecks}/4 pré-requisitos · verificar espaço em disco`;
  } else if (isCheckingReachability) {
    statusTone = 'info';
    statusSummaryText = `${completedChecks}/4 pré-requisitos · verificando alcançabilidade...`;
  } else if (!checkInboundOk) {
    statusTone = 'warning';
    statusSummaryText = `${completedChecks}/4 pré-requisitos · verificar NAT / porta 4001`;
  }

  const normalizedVersion = version ? version.replace(/^v/i, '') : null;
  const kuboHeaderLabel = isNodeOnline
    ? normalizedVersion
      ? `Kubo v${normalizedVersion}`
      : 'Kubo ativo'
    : 'Kubo offline';

  const originSubtitle = !isNodeOnline
    ? 'Daemon local desligado'
    : isDevOsSpawned
      ? 'Daemon gerenciado pelo DevOS · modo local'
      : 'Daemon externo conectado em 127.0.0.1:5001';

  const custodyLabel = `${managedPinsCount} ${managedPinsCount === 1 ? 'CID' : 'CIDs'}`;
  const freeCapacityLabel =
    isNodeOnline && hasQuotaLimit
      ? formatBytes(Math.max(0, storageMaxBytes - repoSizeBytes))
      : '—';

  const reachabilityValue = !isNodeOnline
    ? 'Offline'
    : isCheckingReachability
      ? 'Verificando...'
      : checkInboundOk
        ? 'Público'
        : 'Atrás de NAT';

  const reachabilitySublabel = !isNodeOnline
    ? 'Daemon desligado'
    : isCheckingReachability
      ? 'Consultando enxame'
      : checkInboundOk
        ? `${inboundPeersCount} ${inboundPeersCount === 1 ? 'inbound ativo' : 'inbound ativos'}`
        : 'Nenhum inbound';

  const reachabilityColor = !isNodeOnline
    ? 'text.disabled'
    : isCheckingReachability
      ? 'info.main'
      : checkInboundOk
        ? 'success.main'
        : 'warning.main';

  const progressBarTone: SemanticTone = isQuotaWarning ? 'warning' : 'primary';

  const checklistItems = [
    {
      label: 'Daemon Kubo operacional',
      done: checkDaemonOk,
      pendingInfo: false,
      statusText: checkDaemonOk ? `${kuboHeaderLabel} ativo` : 'Offline',
    },
    {
      label: 'Repositório & custódia local',
      done: checkRepoOk,
      pendingInfo: false,
      statusText: !isNodeOnline
        ? 'Aguardando daemon'
        : isQuotaWarning
          ? `Cota crítica (${rawQuotaPercent.toFixed(1)}%)`
          : hasQuotaLimit
            ? `${custodyLabel} · ${rawQuotaPercent.toFixed(1)}% da cota`
            : `${custodyLabel} · ${formatBytes(repoSizeBytes)}`,
    },
    {
      label: 'Alcançabilidade P2P pública (Inbound)',
      done: checkInboundOk,
      pendingInfo: isCheckingReachability,
      statusText: !isNodeOnline
        ? 'Indisponível'
        : isCheckingReachability
          ? 'Verificando...'
          : checkInboundOk
            ? `Público (${inboundPeersCount} inbound)`
            : 'Atrás de NAT (0 inbound)',
    },
    {
      label: 'Credencial oficial de Operador Dedicado',
      done: false,
      pendingInfo: false,
      phaseTwo: true,
      statusText: 'Disponível na Fase 2',
    },
  ];

  return (
    <Box sx={{ mb: 3 }}>
      {/* Cabeçalho da Seção */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{
          mb: 2,
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', sm: 'center' },
        }}
      >
        <Stack direction="row" spacing={1.25} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Chip
            size="small"
            label="NÓ LOCAL & REDE DE PINNING"
            className={getNativeGemAccentClassName('paraiba', 'tag')}
            sx={{
              fontWeight: 800,
              fontSize: '0.68rem',
              letterSpacing: '0.06em',
              borderRadius: 1,
            }}
          />

          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                bgcolor: `${statusTone}.main`,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 600, color: `${statusTone}.main` }}>
              {statusSummaryText}
            </Typography>
          </Stack>
        </Stack>

        {headerRightSlot && <Box>{headerRightSlot}</Box>}
      </Stack>

      {bannerSlot && <Box sx={{ mb: 2 }}>{bannerSlot}</Box>}

      {/* Grade 50/50 */}
      <Box
        sx={{
          display: 'grid',
          gap: 2.5,
          gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' },
        }}
      >
        {/* Bloco Esquerdo: Seu Nó Local (Camada 1 Crystal V1) */}
        <Box
          className={getNativeLiquidGlassClassName({
            variant: 'crystal',
            relief: 'elevated',
            polished: true,
          })}
          style={getNativeLiquidGlassStyle({
            variant: 'crystal',
            relief: 'elevated',
            polished: true,
            borderRadius: 20,
            borderWidth: 1.5,
            rimGap: 3,
          })}
          sx={{ p: { xs: 2.25, md: 2.75 }, display: 'flex', flexDirection: 'column', gap: 2 }}
        >
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}
          >
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: toneTint(isNodeOnline ? 'warning' : 'info', 0.12),
                  color: isNodeOnline ? 'warning.main' : 'text.secondary',
                  flexShrink: 0,
                }}
              >
                <Iconify icon="solar:server-square-bold-duotone" width={22} />
              </Box>
              <Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary' }}>
                    Seu Nó Local
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 700,
                      fontFamily: 'monospace',
                      color: isNodeOnline ? 'success.main' : 'text.disabled',
                    }}
                  >
                    {kuboHeaderLabel}
                  </Typography>
                </Stack>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                  {originSubtitle}
                </Typography>
              </Box>
            </Stack>

            <Chip
              size="small"
              label="Não credenciado"
              variant="outlined"
              sx={{
                height: 22,
                fontSize: '0.68rem',
                fontWeight: 600,
                color: 'text.secondary',
                borderColor: greyTint(0.28),
              }}
            />
          </Stack>

          {/* Faixa de Peer ID e Endereços (Camada 2 Recessed Crystal) */}
          <Box
            className={getNativeLiquidGlassClassName({
              variant: 'crystal',
              relief: 'recessed',
              polished: true,
            })}
            style={getNativeLiquidGlassStyle({
              variant: 'crystal',
              relief: 'recessed',
              polished: true,
              borderRadius: 14,
              borderWidth: 1.25,
              rimGap: 3,
            })}
            sx={{
              px: 1.5,
              py: 1,
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              sx={{ justifyContent: 'space-between', alignItems: 'center' }}
            >
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Typography
                  variant="caption"
                  sx={{ color: 'text.disabled', fontWeight: 700, flexShrink: 0 }}
                >
                  PEER ID
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    fontFamily: 'monospace',
                    fontWeight: 600,
                    color: peerId ? 'text.primary' : 'text.disabled',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {peerId ? formatPeerIdTruncated(peerId) : 'Indisponível (offline)'}
                </Typography>
                {peerId && (
                  <Tooltip title={copiedPeerId ? 'Peer ID copiado' : 'Copiar Peer ID'}>
                    <IconButton
                      size="small"
                      onClick={() => {
                        void handleCopyPeerId();
                      }}
                      aria-label={copiedPeerId ? 'Peer ID copiado' : 'Copiar Peer ID'}
                      sx={{ p: 0.35 }}
                    >
                      <Iconify
                        icon={copiedPeerId ? 'solar:check-circle-bold' : 'solar:copy-bold'}
                        width={14}
                        sx={{ color: copiedPeerId ? 'success.main' : 'text.secondary' }}
                      />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>

              <Button
                size="small"
                variant="text"
                disabled={addresses.length === 0}
                aria-expanded={showAddresses}
                onClick={() => setShowAddresses((prev) => !prev)}
                endIcon={
                  <Iconify
                    icon="eva:chevron-down-fill"
                    width={15}
                    sx={{
                      transform: showAddresses ? 'rotate(180deg)' : 'rotate(0deg)',
                    }}
                  />
                }
                sx={{ fontSize: '0.72rem', fontWeight: 600, minWidth: 'auto', px: 1 }}
              >
                {addresses.length} {addresses.length === 1 ? 'endereço' : 'endereços'}
              </Button>
            </Stack>

            <Collapse in={showAddresses} timeout="auto" unmountOnExit>
              <Box
                sx={{
                  mt: 1,
                  pt: 1,
                  borderTop: `1px dashed ${greyTint(0.18)}`,
                  maxHeight: 160,
                  overflowY: 'auto',
                }}
              >
                <Stack spacing={0.5}>
                  {addresses.map((addr) => (
                    <Typography
                      key={addr}
                      variant="caption"
                      sx={{
                        fontFamily: 'monospace',
                        fontSize: '0.7rem',
                        color: 'text.secondary',
                        wordBreak: 'break-all',
                      }}
                    >
                      {addr}
                    </Typography>
                  ))}
                </Stack>
              </Box>
            </Collapse>
          </Box>

          {/* 3 KPIs em grade responsiva (Camada 2 Recessed V1) */}
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
            }}
          >
            <Box
              className={getNativeLiquidGlassClassName({
                variant: 'smoked-gold',
                relief: 'recessed',
                polished: true,
              })}
              style={getNativeLiquidGlassStyle({
                variant: 'smoked-gold',
                relief: 'recessed',
                polished: true,
                borderRadius: 14,
                borderWidth: 1.25,
                rimGap: 3,
              })}
              sx={{ p: 1.5 }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                Custódia DevOS
              </Typography>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}
              >
                {custodyLabel}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {formatBytes(managedPinsSizeBytes)} fixados
              </Typography>
            </Box>

            <Box
              className={getNativeLiquidGlassClassName({
                variant: 'skyblue',
                relief: 'recessed',
                polished: true,
              })}
              style={getNativeLiquidGlassStyle({
                variant: 'skyblue',
                relief: 'recessed',
                polished: true,
                borderRadius: 14,
                borderWidth: 1.25,
                rimGap: 3,
              })}
              sx={{ p: 1.5 }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                Capacidade Livre
              </Typography>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}
              >
                {freeCapacityLabel}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                disponível na cota
              </Typography>
            </Box>

            <Box
              className={getNativeLiquidGlassClassName({
                variant: 'paraiba',
                relief: 'recessed',
                polished: true,
              })}
              style={getNativeLiquidGlassStyle({
                variant: 'paraiba',
                relief: 'recessed',
                polished: true,
                borderRadius: 14,
                borderWidth: 1.25,
                rimGap: 3,
              })}
              sx={{ p: 1.5 }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                Alcançabilidade
              </Typography>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, color: reachabilityColor }}
              >
                {reachabilityValue}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {reachabilitySublabel}
              </Typography>
            </Box>
          </Box>

          {/* Barra Uso do Repositório Local (Cota Kubo) */}
          <Box sx={{ mt: 'auto' }}>
            <Stack
              direction="row"
              spacing={1}
              sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 0.75 }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                Uso do Repositório Local (Cota Kubo)
              </Typography>
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  color: isQuotaWarning ? 'warning.main' : 'text.primary',
                }}
              >
                {hasQuotaLimit
                  ? `${formatBytes(repoSizeBytes)} / ${formatBytes(storageMaxBytes)} (${rawQuotaPercent.toFixed(1)}%)`
                  : formatBytes(repoSizeBytes)}
              </Typography>
            </Stack>

            <Box
              role="progressbar"
              aria-label="Uso do Repositório Local (Cota Kubo)"
              aria-valuenow={hasQuotaLimit ? quotaRounded : 0}
              aria-valuemin={0}
              aria-valuemax={100}
              sx={{
                height: 6,
                width: '100%',
                borderRadius: 3,
                bgcolor: greyTint(0.14),
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  height: '100%',
                  width: `${hasQuotaLimit ? rawQuotaPercent : 0}%`,
                  borderRadius: 3,
                  bgcolor: `${progressBarTone}.main`,
                }}
              />
            </Box>
          </Box>
        </Box>

        {/* Bloco Direito: Rede de Pinning Dedicada · Fase 2 (Camada 1 Crystal V1) */}
        <Box
          className={getNativeLiquidGlassClassName({
            variant: 'crystal',
            relief: 'elevated',
            polished: true,
          })}
          style={getNativeLiquidGlassStyle({
            variant: 'crystal',
            relief: 'elevated',
            polished: true,
            borderRadius: 20,
            borderWidth: 1.5,
            rimGap: 3,
          })}
          sx={{ p: { xs: 2.25, md: 2.75 }, display: 'flex', flexDirection: 'column', gap: 2 }}
        >
          <Stack
            direction="row"
            spacing={1.5}
            sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}
          >
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: toneTint('info', 0.12),
                  color: 'info.main',
                  flexShrink: 0,
                }}
              >
                <Iconify icon="solar:shield-check-bold-duotone" width={22} />
              </Box>
              <Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary' }}>
                    Rede de Pinning Dedicada
                  </Typography>
                  <Chip
                    size="small"
                    label="FASE 2"
                    sx={{
                      height: 18,
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      bgcolor: toneTint('info', 0.14),
                      color: 'info.main',
                      borderRadius: 0.75,
                    }}
                  />
                </Stack>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                  Nós dedicados credenciados pela rede aparecerão aqui com telemetria pública.
                </Typography>
              </Box>
            </Stack>

            <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
              <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block' }}>
                Prontidão
              </Typography>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}
              >
                {`${completedChecks}/4`}
              </Typography>
            </Box>
          </Stack>

          {/* Checklist ao vivo de 4 linhas */}
          <Stack spacing={1}>
            {checklistItems.map((item) => {
              const iconName = item.done
                ? 'solar:check-circle-bold'
                : item.phaseTwo || item.pendingInfo
                  ? 'solar:clock-circle-bold'
                  : !isNodeOnline
                    ? 'solar:close-circle-bold'
                    : 'solar:danger-triangle-bold';

              const iconColor = item.done
                ? 'success.main'
                : item.pendingInfo
                  ? 'info.main'
                  : item.phaseTwo
                    ? 'text.disabled'
                    : !isNodeOnline
                      ? 'error.main'
                      : 'warning.main';

              return (
                <Stack
                  key={item.label}
                  direction="row"
                  spacing={1}
                  className={getNativeLiquidGlassClassName({
                    variant: 'crystal',
                    relief: 'recessed',
                    polished: true,
                  })}
                  style={getNativeLiquidGlassStyle({
                    variant: 'crystal',
                    relief: 'recessed',
                    polished: true,
                    borderRadius: 12,
                    borderWidth: 1.25,
                    rimGap: 3,
                  })}
                  sx={{
                    px: 1.5,
                    py: 1,
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                    <Iconify icon={iconName} width={17} sx={{ color: iconColor, flexShrink: 0 }} />
                    <Typography
                      variant="caption"
                      sx={{ fontWeight: 600, color: 'text.primary' }}
                    >
                      {item.label}
                    </Typography>
                  </Stack>

                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 600,
                      color: iconColor,
                      textAlign: 'right',
                      flexShrink: 0,
                    }}
                  >
                    {item.statusText}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>

          {/* Rodapé honesto Fase 2 */}
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={0.5}
            sx={{
              mt: 'auto',
              pt: 1.25,
              borderTop: `1px dashed ${greyTint(0.18)}`,
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', sm: 'center' },
            }}
          >
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              0 nós dedicados credenciados ativos na rede
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              Credenciamento & Pin dedicado · Fase 2
            </Typography>
          </Stack>
        </Box>
      </Box>
    </Box>
  );
}
