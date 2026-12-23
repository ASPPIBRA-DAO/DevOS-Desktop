import type {
  ThemeGemstoneKey,
  ThemeLiquidGlassRelief,
  ThemeLiquidGlassVariant,
} from 'src/theme/native';

import React from 'react';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

import { getNativeGemAccentClassName } from 'src/theme/native';

import { Card } from './card';

export interface MetricBoxProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  accentColor?: string;
  gem?: ThemeGemstoneKey;
  glassVariant?: ThemeLiquidGlassVariant;
  relief?: ThemeLiquidGlassRelief;
}

export function MetricBox({
  label,
  value,
  subtext,
  icon,
  accentColor,
  gem = 'ouro',
  glassVariant = 'crystal',
  relief = 'elevated',
}: MetricBoxProps) {
  return (
    <Card
      variant="glass"
      glassVariant={glassVariant}
      relief={relief}
      className={getNativeGemAccentClassName(gem)}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          mb: 1,
        }}
      >
        <Typography
          variant="caption"
          sx={{
            color: 'text.secondary',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            fontWeight: 700,
          }}
        >
          {label}
        </Typography>
        {icon && (
          <Box
            className={accentColor ? undefined : 'devos-gem-accent-text'}
            sx={{
              ...(accentColor ? { color: accentColor } : {}),
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {icon}
          </Box>
        )}
      </Box>

      <Typography
        variant="h4"
        sx={{
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          color: 'text.primary',
          mb: 1,
        }}
      >
        {value}
      </Typography>

      <div className="devos-gem-accent-rule" style={{ marginBottom: subtext ? '8px' : 0 }} />

      {subtext && (
        <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.75rem' }}>
          {subtext}
        </Typography>
      )}
    </Card>
  );
}
