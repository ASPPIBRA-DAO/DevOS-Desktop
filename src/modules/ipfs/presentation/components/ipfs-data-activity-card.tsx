import React, { useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Menu from '@mui/material/Menu';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/shared/components/iconify';

import {
  getNativeLiquidGlassStyle,
  getNativeLiquidGlassClassName,
} from 'src/theme/native';

// ----------------------------------------------------------------------
// Tipos públicos do gráfico de Atividade de Dados
// ----------------------------------------------------------------------

export type DataActivityPeriod = 'Semanal' | 'Mensal' | 'Anual';

export interface DataActivityBarItem {
  label: string;
  images: number;
  media: number;
  documents: number;
  other: number;
}

export interface IpfsDataActivityCardProps {
  title?: string;
  initialPeriod?: DataActivityPeriod;
}

// ----------------------------------------------------------------------
// Categorias e séries de referência
// ----------------------------------------------------------------------

const CATEGORY_META = [
  { key: 'images' as const, label: 'Imagens', tone: 'success' as const },
  { key: 'media' as const, label: 'Mídia', tone: 'error' as const },
  { key: 'documents' as const, label: 'Documentos', tone: 'primary' as const },
  { key: 'other' as const, label: 'Outros', tone: 'neutral' as const },
];

const PERIOD_SERIES: Record<DataActivityPeriod, DataActivityBarItem[]> = {
  Semanal: [
    { label: 'Seg', images: 18, media: 14, documents: 16, other: 10 },
    { label: 'Ter', images: 26, media: 22, documents: 18, other: 12 },
    { label: 'Qua', images: 34, media: 28, documents: 24, other: 16 },
    { label: 'Qui', images: 24, media: 19, documents: 21, other: 14 },
    { label: 'Sex', images: 48, media: 38, documents: 32, other: 22 },
    { label: 'Sáb', images: 32, media: 26, documents: 20, other: 15 },
    { label: 'Dom', images: 22, media: 18, documents: 16, other: 11 },
  ],
  Mensal: [
    { label: 'Jan', images: 38, media: 32, documents: 28, other: 22 },
    { label: 'Fev', images: 52, media: 44, documents: 36, other: 28 },
    { label: 'Mar', images: 46, media: 41, documents: 34, other: 24 },
    { label: 'Abr', images: 64, media: 54, documents: 48, other: 34 },
    { label: 'Mai', images: 82, media: 76, documents: 68, other: 52 },
    { label: 'Jun', images: 58, media: 48, documents: 42, other: 30 },
  ],
  Anual: [
    { label: '2021', images: 24, media: 24, documents: 24, other: 24 },
    { label: '2022', images: 34, media: 34, documents: 34, other: 34 },
    { label: '2023', images: 32, media: 32, documents: 32, other: 32 },
    { label: '2024', images: 56, media: 56, documents: 56, other: 56 },
    { label: '2025', images: 78, media: 78, documents: 78, other: 78 },
    { label: '2026', images: 48, media: 48, documents: 48, other: 48 },
  ],
};

const PERIODS: DataActivityPeriod[] = ['Semanal', 'Mensal', 'Anual'];

// ----------------------------------------------------------------------
// Componente Principal
// ----------------------------------------------------------------------

export function IpfsDataActivityCard({
  title = 'Atividade de Dados',
  initialPeriod = 'Anual',
}: IpfsDataActivityCardProps) {
  const theme = useTheme();

  const [period, setPeriod] = useState<DataActivityPeriod>(initialPeriod);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const data = PERIOD_SERIES[period];

  const { maxVal, yTicks } = useMemo(() => {
    const peak = Math.max(
      ...data.map((d) => d.images + d.media + d.documents + d.other),
      100
    );
    const step = peak <= 160 ? 40 : peak <= 320 ? 100 : 120;
    const top = Math.max(step * 4, Math.ceil(peak / step) * step);
    const ticks = [0, top * 0.25, top * 0.5, top * 0.75, top];
    return { maxVal: top, yTicks: ticks };
  }, [data]);

  // Geometria SVG
  const width = 680;
  const height = 270;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const slotW = plotW / data.length;
  const barW = Math.min(44, Math.max(24, slotW * 0.42));

  const categories = useMemo(
    () =>
      CATEGORY_META.map((cat) => ({
        ...cat,
        color:
          cat.tone === 'neutral'
            ? (theme.vars?.palette.grey[500] ?? theme.palette.grey[500])
            : (theme.vars?.palette[cat.tone].main ?? theme.palette[cat.tone].main),
      })),
    [theme.palette, theme.vars]
  );

  const gridStroke = theme.vars?.borders.subtle ?? theme.palette.divider;
  const axisColor = theme.vars?.palette.text.secondary ?? theme.palette.text.secondary;
  const hoveredItem = hoveredIdx !== null ? data[hoveredIdx] : null;
  const hoveredTotal = hoveredItem
    ? hoveredItem.images + hoveredItem.media + hoveredItem.documents + hoveredItem.other
    : 0;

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
        p: 3,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Cabeçalho: Título + Seletor de Período */}
      <Stack
        direction="row"
        sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 1.75 }}
      >
        <Typography variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
          {title}
        </Typography>

        <Button
          size="small"
          variant="outlined"
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          endIcon={<Iconify icon="eva:chevron-down-fill" width={16} />}
          sx={{
            borderRadius: 1.25,
            textTransform: 'none',
            fontWeight: 600,
            fontSize: '0.8rem',
            px: 1.5,
            py: 0.5,
            color: 'text.primary',
            borderColor: 'var(--borders-subtle)',
            '&:hover': {
              borderColor: 'text.secondary',
              bgcolor: 'rgba(var(--palette-grey-500Channel) / 0.08)',
            },
          }}
        >
          {period}
        </Button>

        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
        >
          {PERIODS.map((opt) => (
            <MenuItem
              key={opt}
              selected={opt === period}
              onClick={() => {
                setPeriod(opt);
                setMenuAnchor(null);
              }}
            >
              {opt}
            </MenuItem>
          ))}
        </Menu>
      </Stack>

      {/* Legenda alinhada à direita */}
      <Stack
        direction="row"
        spacing={2}
        sx={{
          justifyContent: 'flex-end',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1.5,
          mb: 2,
        }}
      >
        {categories.map((cat) => (
          <Stack key={cat.key} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                bgcolor: cat.color,
              }}
            />
            <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.primary' }}>
              {cat.label}
            </Typography>
          </Stack>
        ))}
      </Stack>

      {/* Área do Gráfico SVG de Barras Empilhadas */}
      <Box sx={{ position: 'relative', flex: 1, minHeight: 230 }}>
        <Box
          component="svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Gráfico de barras empilhadas de atividade de dados"
          sx={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        >
          {/* Grade horizontal e eixo Y */}
          {yTicks.map((val, idx) => {
            const y = padT + plotH - (val / maxVal) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={gridStroke}
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill={axisColor}
                  fontSize="11"
                  fontWeight="500"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* Barras empilhadas */}
          {data.map((item, idx) => {
            const cx = padL + slotW * idx + slotW / 2;
            const x = cx - barW / 2;
            const isHovered = hoveredIdx === idx;

            let currentBottom = padT + plotH;

            return (
              <g
                key={item.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ cursor: 'pointer' }}
              >
                {/* Área de destaque suave no hover */}
                {isHovered && (
                  <rect
                    x={x - 6}
                    y={padT}
                    width={barW + 12}
                    height={plotH}
                    rx={8}
                    fill="rgba(var(--palette-grey-500Channel) / 0.1)"
                  />
                )}

                {categories.map((cat, catIdx) => {
                  const val = item[cat.key];
                  const segH = (val / maxVal) * plotH;
                  const y = currentBottom - segH;
                  currentBottom = y;

                  const isBottom = catIdx === 0;
                  const isTop = catIdx === categories.length - 1;
                  const r = 5;

                  // Arredonda cantos externos (topo da pilha e base da pilha)
                  if (segH <= 0) return null;

                  if (isTop) {
                    const topPath = `
                      M ${x} ${y + segH}
                      L ${x} ${y + Math.min(r, segH)}
                      Q ${x} ${y} ${x + r} ${y}
                      L ${x + barW - r} ${y}
                      Q ${x + barW} ${y} ${x + barW} ${y + Math.min(r, segH)}
                      L ${x + barW} ${y + segH}
                      Z
                    `;
                    return (
                      <path
                        key={cat.key}
                        d={topPath}
                        fill={cat.color}
                        opacity={hoveredIdx === null || isHovered ? 1 : 0.65}
                      />
                    );
                  }

                  if (isBottom) {
                    const bottomPath = `
                      M ${x} ${y}
                      L ${x + barW} ${y}
                      L ${x + barW} ${y + segH - Math.min(r, segH)}
                      Q ${x + barW} ${y + segH} ${x + barW - r} ${y + segH}
                      L ${x + r} ${y + segH}
                      Q ${x} ${y + segH} ${x} ${y + segH - Math.min(r, segH)}
                      Z
                    `;
                    return (
                      <path
                        key={cat.key}
                        d={bottomPath}
                        fill={cat.color}
                        opacity={hoveredIdx === null || isHovered ? 1 : 0.65}
                      />
                    );
                  }

                  return (
                    <rect
                      key={cat.key}
                      x={x}
                      y={y}
                      width={barW}
                      height={segH}
                      fill={cat.color}
                      opacity={hoveredIdx === null || isHovered ? 1 : 0.65}
                    />
                  );
                })}

                {/* Rótulo do eixo X */}
                <text
                  x={cx}
                  y={padT + plotH + 22}
                  textAnchor="middle"
                  fill={isHovered ? theme.palette.text.primary : axisColor}
                  fontSize="11.5"
                  fontWeight={isHovered ? '700' : '500'}
                >
                  {item.label}
                </text>
              </g>
            );
          })}
        </Box>

        {/* Tooltip flutuante compacto ao passar o mouse em uma coluna */}
        {hoveredItem && hoveredIdx !== null && (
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
              borderRadius: 12,
              borderWidth: 1.25,
              rimGap: 3,
            })}
            sx={{
              pointerEvents: 'none',
              position: 'absolute',
              top: 4,
              left: `${((padL + slotW * hoveredIdx + slotW / 2) / width) * 100}%`,
              transform: hoveredIdx > data.length / 2 ? 'translateX(-110%)' : 'translateX(12%)',
              minWidth: 152,
              px: 1.5,
              py: 1,
              zIndex: 2,
            }}
          >
            <Typography variant="caption" sx={{ fontWeight: 800, display: 'block', mb: 0.5 }}>
              {hoveredItem.label} • {hoveredTotal} GB
            </Typography>
            <Stack spacing={0.35}>
              {categories.map((cat) => (
                <Stack
                  key={cat.key}
                  direction="row"
                  sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}
                >
                  <Stack direction="row" spacing={0.65} sx={{ alignItems: 'center' }}>
                    <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: cat.color }} />
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                      {cat.label}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" sx={{ fontWeight: 700, fontSize: '0.72rem' }}>
                    {hoveredItem[cat.key]} GB
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Box>
        )}
      </Box>
    </Box>
  );
}

export default IpfsDataActivityCard;
