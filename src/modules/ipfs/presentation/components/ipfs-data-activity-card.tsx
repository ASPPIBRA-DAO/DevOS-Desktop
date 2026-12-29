import { varAlpha } from 'minimal-shared/utils';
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
  /** Séries reais por período (vazio até conexão com `storage_get_activity_series` na Fase 1B) */
  seriesByPeriod?: Partial<Record<DataActivityPeriod, DataActivityBarItem[]>>;
}

// ----------------------------------------------------------------------
// Categorias reais (sem dados fictícios)
// ----------------------------------------------------------------------

const CATEGORY_META = [
  { key: 'images' as const, label: 'Imagens', tone: 'success' as const },
  { key: 'media' as const, label: 'Mídia', tone: 'error' as const },
  { key: 'documents' as const, label: 'Documentos', tone: 'primary' as const },
  { key: 'other' as const, label: 'Outros', tone: 'neutral' as const },
];

const PERIODS: DataActivityPeriod[] = ['Semanal', 'Mensal', 'Anual'];

// ----------------------------------------------------------------------
// Componente Principal
// ----------------------------------------------------------------------

export function IpfsDataActivityCard({
  title = 'Atividade de Dados',
  initialPeriod = 'Anual',
  seriesByPeriod,
}: IpfsDataActivityCardProps) {
  const theme = useTheme();

  const [period, setPeriod] = useState<DataActivityPeriod>(initialPeriod);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const data = useMemo(
    () => seriesByPeriod?.[period] ?? [],
    [period, seriesByPeriod]
  );

  const { maxVal, yTicks } = useMemo(() => {
    if (data.length === 0) {
      return { maxVal: 100, yTicks: [0, 25, 50, 75, 100] };
    }
    const peak = Math.max(
      ...data.map((d) => d.images + d.media + d.documents + d.other),
      10
    );
    const step = peak <= 160 ? 40 : peak <= 320 ? 100 : 120;
    const top = Math.max(step * 4, Math.ceil(peak / step) * step);
    const ticks = [0, top * 0.25, top * 0.5, top * 0.75, top];
    return { maxVal: top, yTicks: ticks };
  }, [data]);

  const width = 680;
  const height = 270;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const slotW = data.length > 0 ? plotW / data.length : plotW;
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
  const hoverBg = theme.vars
    ? varAlpha(theme.vars.palette.grey['500Channel'], 0.08)
    : theme.palette.action.hover;
  const barHoverFill = theme.vars
    ? varAlpha(theme.vars.palette.grey['500Channel'], 0.1)
    : theme.palette.action.hover;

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
              bgcolor: hoverBg,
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
                setHoveredIdx(null);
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

      {data.length === 0 ? (
        <Stack
          spacing={1}
          sx={{
            flex: 1,
            minHeight: 230,
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            px: 2,
          }}
        >
          <Iconify
            icon="solar:chart-square-bold"
            width={36}
            sx={{ color: 'text.disabled', opacity: 0.7 }}
          />
          <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'text.secondary' }}>
            Nenhuma atividade registrada ({period})
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.disabled', maxWidth: 360 }}>
            As séries históricas reais serão preenchidas conforme objetos forem importados ou publicados.
          </Typography>
        </Stack>
      ) : (
        <Box sx={{ position: 'relative', flex: 1, minHeight: 230 }}>
          <Box
            component="svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Gráfico de barras empilhadas de atividade de dados"
            sx={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
          >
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
                  {isHovered && (
                    <rect
                      x={x - 6}
                      y={padT}
                      width={barW + 12}
                      height={plotH}
                      rx={8}
                      fill={barHoverFill}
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
                {hoveredItem.label} • {hoveredTotal}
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
                      {hoveredItem[cat.key]}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

export default IpfsDataActivityCard;
