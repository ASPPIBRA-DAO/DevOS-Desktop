import type { IpfsSwarmPeer, IpfsSwarmPeersSnapshot } from 'src/platform/tauri';

import { varAlpha } from 'minimal-shared/utils';
import React, { useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import Button from '@mui/material/Button';
import Tooltip from '@mui/material/Tooltip';
import Collapse from '@mui/material/Collapse';
import TableRow from '@mui/material/TableRow';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import InputAdornment from '@mui/material/InputAdornment';
import TableContainer from '@mui/material/TableContainer';
import CircularProgress from '@mui/material/CircularProgress';

import { Iconify } from 'src/components/iconify';
import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------

export type SwarmPeerFilter = 'all' | 'bitswap' | 'inbound' | 'outbound' | 'quic' | 'relay';

export interface IpfsSwarmPeersPanelProps {
  isNodeOnline: boolean;
  isStartingNode?: boolean;
  onStartNode?: () => void;
  snapshot: IpfsSwarmPeersSnapshot | null;
  isLoading?: boolean;
  isRefreshing?: boolean;
  error?: string | null;
  onRefresh?: () => void;
}

const FILTER_OPTIONS: { value: SwarmPeerFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'bitswap', label: 'Bitswap' },
  { value: 'inbound', label: 'Inbound' },
  { value: 'outbound', label: 'Outbound' },
  { value: 'quic', label: 'QUIC' },
  { value: 'relay', label: 'Relay' },
];

function formatPeerIdShort(peerId: string): string {
  if (peerId.length <= 18) {
    return peerId;
  }
  return `${peerId.slice(0, 8)}…${peerId.slice(-6)}`;
}

function formatLatencyLabel(latencyMs: number | null): string {
  if (latencyMs === null || !Number.isFinite(latencyMs)) {
    return '—';
  }
  if (latencyMs < 1) {
    return '<1 ms';
  }
  if (latencyMs >= 1000) {
    return `${(latencyMs / 1000).toFixed(2)} s`;
  }
  return `${latencyMs.toFixed(1)} ms`;
}

function extractTransportBadges(addr: string): string[] {
  const lower = addr.toLowerCase();
  const badges: string[] = [];
  if (lower.includes('/quic')) badges.push('QUIC');
  else if (lower.includes('/tcp/')) badges.push('TCP');
  if (lower.includes('/ws') || lower.includes('/wss')) badges.push('WS');
  if (lower.includes('/p2p-circuit')) badges.push('Relay');
  if (lower.includes('/webtransport')) badges.push('WebTransport');
  return badges.length > 0 ? badges : ['P2P'];
}

function hasBitswapStream(peer: IpfsSwarmPeer): boolean {
  return peer.streams.some((stream) => stream.toLowerCase().includes('bitswap'));
}

function matchesPeerFilter(peer: IpfsSwarmPeer, filter: SwarmPeerFilter): boolean {
  switch (filter) {
    case 'bitswap':
      return hasBitswapStream(peer);
    case 'inbound':
      return peer.direction === 'inbound';
    case 'outbound':
      return peer.direction === 'outbound';
    case 'quic':
      return peer.addr.toLowerCase().includes('/quic');
    case 'relay':
      return peer.addr.toLowerCase().includes('/p2p-circuit');
    case 'all':
    default:
      return true;
  }
}

function buildIdenticonMatrix(peerId: string): boolean[] {
  let acc = 17;
  for (let i = 0; i < peerId.length; i += 1) {
    acc = (acc * 31 + peerId.charCodeAt(i)) % 999983;
  }

  const cells: boolean[] = [];
  for (let row = 0; row < 5; row += 1) {
    const rowBits: boolean[] = [];
    for (let col = 0; col < 3; col += 1) {
      acc = (acc * 37 + row * 13 + col * 7 + 11) % 999983;
      rowBits.push(acc % 2 === 0);
    }
    cells.push(rowBits[0], rowBits[1], rowBits[2], rowBits[1], rowBits[0]);
  }
  return cells;
}

function PeerIdenticon({
  peerId,
  color,
  bgColor,
  borderColor,
}: {
  peerId: string;
  color: string;
  bgColor: string;
  borderColor: string;
}) {
  const matrix = useMemo(() => buildIdenticonMatrix(peerId), [peerId]);

  return (
    <Box
      component="svg"
      viewBox="0 0 5 5"
      aria-hidden="true"
      sx={{
        width: 22,
        height: 22,
        borderRadius: 0.75,
        flexShrink: 0,
        bgcolor: bgColor,
        border: `1px solid ${borderColor}`,
        p: 0.25,
      }}
    >
      {matrix.map((active, idx) =>
        active ? (
          <rect
            key={idx}
            x={idx % 5}
            y={Math.floor(idx / 5)}
            width={1}
            height={1}
            fill={color}
          />
        ) : null
      )}
    </Box>
  );
}

// ----------------------------------------------------------------------

export function IpfsSwarmPeersPanel({
  isNodeOnline,
  isStartingNode = false,
  onStartNode,
  snapshot,
  isLoading = false,
  isRefreshing = false,
  error = null,
  onRefresh,
}: IpfsSwarmPeersPanelProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<SwarmPeerFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPeerId, setExpandedPeerId] = useState<string | null>(null);

  const primaryColor = theme.vars?.palette.primary.main ?? theme.palette.primary.main;
  const infoColor = theme.vars?.palette.info.main ?? theme.palette.info.main;
  const successColor = theme.vars?.palette.success.main ?? theme.palette.success.main;
  const warningColor = theme.vars?.palette.warning.main ?? theme.palette.warning.main;
  const errorColor = theme.vars?.palette.error.main ?? theme.palette.error.main;

  const greyTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.grey['500Channel'], opacity)
      : alpha(theme.palette.grey[500], opacity);
  const paperTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.background.paperChannel, opacity)
      : alpha(theme.palette.background.paper, opacity);
  const primaryTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.primary.mainChannel, opacity)
      : alpha(theme.palette.primary.main, opacity);
  const infoTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.info.mainChannel, opacity)
      : alpha(theme.palette.info.main, opacity);
  const successTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.success.mainChannel, opacity)
      : alpha(theme.palette.success.main, opacity);
  const warningTint = (opacity: number) =>
    theme.vars
      ? varAlpha(theme.vars.palette.warning.mainChannel, opacity)
      : alpha(theme.palette.warning.main, opacity);

  const totalCount = snapshot?.total_count ?? 0;
  const inboundCount = snapshot?.inbound_count ?? 0;
  const outboundCount = snapshot?.outbound_count ?? 0;
  const bitswapCount = snapshot?.bitswap_count ?? 0;
  const relayCount = snapshot?.relay_count ?? 0;

  const filteredPeers = useMemo(() => {
    const base = snapshot?.peers ?? [];
    const normalizedSearch = searchQuery.trim().toLowerCase();

    return base.filter((peer) => {
      if (!matchesPeerFilter(peer, filter)) {
        return false;
      }
      if (!normalizedSearch) {
        return true;
      }
      return (
        peer.peer_id.toLowerCase().includes(normalizedSearch) ||
        peer.addr.toLowerCase().includes(normalizedSearch) ||
        peer.muxer.toLowerCase().includes(normalizedSearch) ||
        peer.streams.some((s) => s.toLowerCase().includes(normalizedSearch))
      );
    });
  }, [snapshot, filter, searchQuery]);

  const showNatAlert = isNodeOnline && totalCount > 0 && inboundCount === 0;

  const getLatencyColor = (latencyMs: number | null) => {
    if (latencyMs === null || !Number.isFinite(latencyMs)) {
      return 'text.disabled';
    }
    if (latencyMs <= 60) {
      return successColor;
    }
    if (latencyMs <= 200) {
      return warningColor;
    }
    return errorColor;
  };

  return (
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
      sx={{
        p: { xs: 2.5, md: 3 },
      }}
    >
      {/* Cabeçalho e KPIs inline */}
      <Stack
        direction={{ xs: 'column', lg: 'row' }}
        spacing={2}
        sx={{
          mb: 2.5,
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', lg: 'center' },
        }}
      >
        <Box>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
              Peers Conectados no Enxame
            </Typography>
            {isRefreshing && <CircularProgress size={14} thickness={5} />}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Sessões libp2p ativas, latência de transporte e fluxos Bitswap do nó Kubo local
          </Typography>
        </Box>

        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ flexWrap: 'wrap', alignItems: 'center' }}
        >
          <Chip
            size="small"
            label={`Total: ${totalCount}`}
            sx={{
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              bgcolor: primaryTint(0.12),
              color: primaryColor,
            }}
          />
          <Chip
            size="small"
            label={`Bitswap: ${bitswapCount}`}
            sx={{
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              bgcolor: successTint(0.12),
              color: successColor,
            }}
          />
          <Chip
            size="small"
            label={`Inbound: ${inboundCount}`}
            sx={{
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              bgcolor: infoTint(0.12),
              color: infoColor,
            }}
          />
          <Chip
            size="small"
            label={`Outbound: ${outboundCount}`}
            sx={{
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
            }}
          />
          <Chip
            size="small"
            label={`Relay: ${relayCount}`}
            sx={{
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              bgcolor: relayCount > 0 ? warningTint(0.12) : undefined,
              color: relayCount > 0 ? warningColor : undefined,
            }}
          />
          <Tooltip title="A soma Inbound + Outbound pode ser menor que o Total quando o Kubo ainda não classificou a direção de uma conexão (unknown).">
            <IconButton size="small" aria-label="Informação sobre direção das conexões">
              <Iconify icon="eva:info-outline" width={18} />
            </IconButton>
          </Tooltip>
          {onRefresh && (
            <Tooltip title="Atualizar lista de peers agora">
              <span>
                <IconButton
                  size="small"
                  onClick={onRefresh}
                  disabled={!isNodeOnline || isLoading || isRefreshing}
                  aria-label="Atualizar peers do enxame"
                >
                  <Iconify icon="solar:restart-bold" width={18} />
                </IconButton>
              </span>
            </Tooltip>
          )}
        </Stack>
      </Stack>

      {error && isNodeOnline && (
        <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {showNatAlert && (
        <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
          Nenhuma conexão Inbound detectada neste momento. Isso é comum atrás de NAT ou firewall;
          o nó continua operando via conexões Outbound e relays libp2p.
        </Alert>
      )}

      {/* Barra de filtros segmentados e busca */}
      {isNodeOnline && (
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.5}
          sx={{
            mb: 2,
            justifyContent: 'space-between',
            alignItems: { xs: 'stretch', md: 'center' },
          }}
        >
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {FILTER_OPTIONS.map((opt) => {
              const selected = filter === opt.value;
              return (
                <Chip
                  key={opt.value}
                  size="small"
                  clickable
                  label={opt.label}
                  onClick={() => setFilter(opt.value)}
                  variant={selected ? 'filled' : 'outlined'}
                  color={selected ? 'primary' : 'default'}
                  sx={{ fontWeight: selected ? 700 : 500 }}
                />
              );
            })}
          </Stack>

          <TextField
            size="small"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar por Peer ID, multiaddr ou stream..."
            sx={{ minWidth: { xs: '100%', sm: 292 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Iconify icon="eva:search-fill" width={18} />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Stack>
      )}

      {/* Conteúdo principal por estado */}
      {!isNodeOnline ? (
        <Box
          sx={{
            py: 5,
            px: 3,
            textAlign: 'center',
            borderRadius: 2.5,
            border: `1px dashed ${greyTint(0.24)}`,
            bgcolor: greyTint(0.04),
          }}
        >
          <Iconify icon="solar:server-square-bold-duotone" width={36} sx={{ mb: 1, opacity: 0.7 }} />
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary' }}>
            Nó IPFS offline
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: onStartNode ? 2 : 0 }}>
            Inicie o daemon local para inspecionar os peers conectados, latências e streams ativos.
          </Typography>
          {onStartNode && (
            <Button
              variant="contained"
              size="small"
              onClick={onStartNode}
              disabled={isStartingNode}
              startIcon={
                isStartingNode ? (
                  <CircularProgress size={14} color="inherit" />
                ) : (
                  <Iconify icon="solar:play-circle-bold" width={16} />
                )
              }
            >
              {isStartingNode ? 'Iniciando nó...' : 'Iniciar Nó Local'}
            </Button>
          )}
        </Box>
      ) : isLoading && !snapshot ? (
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ py: 5, alignItems: 'center', justifyContent: 'center' }}
        >
          <CircularProgress size={20} />
          <Typography variant="body2" color="text.secondary">
            Consultando peers conectados no enxame Kubo...
          </Typography>
        </Stack>
      ) : totalCount === 0 ? (
        <Box
          sx={{
            py: 4.5,
            px: 3,
            textAlign: 'center',
            borderRadius: 2.5,
            border: `1px dashed ${greyTint(0.24)}`,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.primary' }}>
            Nenhum peer conectado no enxame
          </Typography>
          <Typography variant="body2" color="text.secondary">
            O daemon está ativo, mas ainda não estabeleceu sessões libp2p ativas.
          </Typography>
        </Box>
      ) : filteredPeers.length === 0 ? (
        <Box
          sx={{
            py: 4,
            px: 3,
            textAlign: 'center',
            borderRadius: 2.5,
            border: `1px dashed ${greyTint(0.24)}`,
          }}
        >
          <Typography variant="subtitle2" sx={{ mb: 0.5, fontWeight: 700, color: 'text.primary' }}>
            Nenhum peer encontrado para os filtros atuais
          </Typography>
          <Button
            size="small"
            variant="text"
            onClick={() => {
              setFilter('all');
              setSearchQuery('');
            }}
          >
            Limpar filtros
          </Button>
        </Box>
      ) : (
        <TableContainer
          sx={{
            maxHeight: 380,
            borderRadius: 2,
            border: `1px solid ${greyTint(0.16)}`,
          }}
        >
          <Table size="small" stickyHeader aria-label="Tabela de peers conectados no enxame">
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    bgcolor: paperTint(0.92),
                    backdropFilter: 'blur(10px)',
                    fontWeight: 700,
                  }}
                >
                  Peer
                </TableCell>
                <TableCell
                  sx={{
                    bgcolor: paperTint(0.92),
                    backdropFilter: 'blur(10px)',
                    fontWeight: 700,
                  }}
                >
                  Endereço / Transporte
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    bgcolor: paperTint(0.92),
                    backdropFilter: 'blur(10px)',
                    fontWeight: 700,
                  }}
                >
                  Latência
                </TableCell>
                <TableCell
                  sx={{
                    bgcolor: paperTint(0.92),
                    backdropFilter: 'blur(10px)',
                    fontWeight: 700,
                  }}
                >
                  Direção
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    bgcolor: paperTint(0.92),
                    backdropFilter: 'blur(10px)',
                    fontWeight: 700,
                  }}
                >
                  Streams
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredPeers.map((peer) => {
                const isExpanded = expandedPeerId === peer.peer_id;
                const transportBadges = extractTransportBadges(peer.addr);
                const bitswapActive = hasBitswapStream(peer);

                return (
                  <React.Fragment key={peer.peer_id}>
                    <TableRow
                      hover
                      onClick={() =>
                        setExpandedPeerId((prev) => (prev === peer.peer_id ? null : peer.peer_id))
                      }
                      sx={{ cursor: 'pointer' }}
                    >
                      <TableCell>
                        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                          <PeerIdenticon
                            peerId={peer.peer_id}
                            color={primaryColor}
                            bgColor={primaryTint(0.1)}
                            borderColor={primaryTint(0.25)}
                          />
                          <Typography
                            variant="body2"
                            sx={{ fontFamily: 'monospace', fontWeight: 600 }}
                          >
                            {formatPeerIdShort(peer.peer_id)}
                          </Typography>
                        </Stack>
                      </TableCell>

                      <TableCell>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                        >
                          {transportBadges.map((badge) => (
                            <Chip
                              key={badge}
                              size="small"
                              label={badge}
                              variant="outlined"
                              sx={{ height: 20, fontSize: '0.7rem', fontWeight: 600 }}
                            />
                          ))}
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            noWrap
                            sx={{ maxWidth: 260, fontFamily: 'monospace' }}
                          >
                            {peer.addr || '—'}
                          </Typography>
                        </Stack>
                      </TableCell>

                      <TableCell align="right">
                        <Typography
                          variant="body2"
                          sx={{
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                            color: getLatencyColor(peer.latency_ms),
                          }}
                        >
                          {formatLatencyLabel(peer.latency_ms)}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <Chip
                          size="small"
                          label={
                            peer.direction === 'inbound'
                              ? 'Inbound'
                              : peer.direction === 'outbound'
                                ? 'Outbound'
                                : 'Desconhecida'
                          }
                          sx={{
                            height: 22,
                            fontWeight: 600,
                            bgcolor:
                              peer.direction === 'inbound'
                                ? infoTint(0.14)
                                : peer.direction === 'outbound'
                                  ? primaryTint(0.12)
                                  : undefined,
                            color:
                              peer.direction === 'inbound'
                                ? infoColor
                                : peer.direction === 'outbound'
                                  ? primaryColor
                                  : 'text.secondary',
                          }}
                        />
                      </TableCell>

                      <TableCell align="right">
                        <Stack
                          direction="row"
                          spacing={0.5}
                          sx={{ justifyContent: 'flex-end', alignItems: 'center' }}
                        >
                          {bitswapActive && (
                            <Chip
                              size="small"
                              label="Bitswap"
                              sx={{
                                height: 20,
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                bgcolor: successTint(0.14),
                                color: successColor,
                              }}
                            />
                          )}
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
                          >
                            {peer.streams.length}
                          </Typography>
                        </Stack>
                      </TableCell>
                    </TableRow>

                    <TableRow>
                      <TableCell colSpan={5} sx={{ py: 0, borderBottom: isExpanded ? undefined : 0 }}>
                        <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                          <Box
                            sx={{
                              py: 1.5,
                              px: 1.5,
                              my: 0.75,
                              borderRadius: 1.5,
                              bgcolor: greyTint(0.06),
                            }}
                          >
                            <Stack spacing={0.75}>
                              <Typography variant="caption" color="text.secondary">
                                <strong>Peer ID completo:</strong>{' '}
                                <Box component="span" sx={{ fontFamily: 'monospace' }}>
                                  {peer.peer_id}
                                </Box>
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                <strong>Multiaddr:</strong>{' '}
                                <Box component="span" sx={{ fontFamily: 'monospace' }}>
                                  {peer.addr || '—'}
                                </Box>
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                <strong>Muxer:</strong> {peer.muxer || 'Não informado'}
                              </Typography>
                              <Box>
                                <Typography
                                  variant="caption"
                                  sx={{ color: 'text.secondary', fontWeight: 700 }}
                                >
                                  Streams ativos ({peer.streams.length}):
                                </Typography>
                                {peer.streams.length === 0 ? (
                                  <Typography variant="caption" color="text.disabled" sx={{ ml: 1 }}>
                                    Nenhum stream aberto
                                  </Typography>
                                ) : (
                                  <Stack
                                    direction="row"
                                    spacing={0.5}
                                    useFlexGap
                                    sx={{ mt: 0.5, flexWrap: 'wrap' }}
                                  >
                                    {peer.streams.map((stream) => (
                                      <Chip
                                        key={stream}
                                        size="small"
                                        label={stream}
                                        variant="outlined"
                                        sx={{
                                          height: 20,
                                          fontSize: '0.7rem',
                                          fontFamily: 'monospace',
                                        }}
                                      />
                                    ))}
                                  </Stack>
                                )}
                              </Box>
                            </Stack>
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}
