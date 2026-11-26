import type { BoxProps } from '@mui/material/Box';

import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import Typography from '@mui/material/Typography';

// ----------------------------------------------------------------------

export type TableSelectedActionProps = BoxProps & {
  dense?: boolean;
  rowCount: number;
  numSelected: number;
  action?: React.ReactNode;
  onSelectAllRows: (checked: boolean) => void;
};

export function TableSelectedAction({
  sx,
  dense,
  action,
  rowCount,
  numSelected,
  onSelectAllRows,
  ...other
}: TableSelectedActionProps) {
  if (!numSelected) {
    return null;
  }

  return (
    <Box
      sx={[
        (theme) => ({
          pl: 1,
          pr: 2,
          top: 0,
          left: 0,
          width: 1,
          zIndex: 9,
          height: 58,
          display: 'flex',
          position: 'absolute',
          alignItems: 'center',
          bgcolor: theme.vars.palette.primary.lighter,
          ...theme.applyStyles('dark', {
            bgcolor: varAlpha(theme.vars.palette.primary.mainChannel, 0.2),
          }),
          ...(dense && { height: 38 }),
        }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...other}
    >
      <Checkbox
        indeterminate={!!numSelected && numSelected < rowCount}
        checked={!!rowCount && numSelected === rowCount}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
          onSelectAllRows(event.target.checked)
        }
        slotProps={{
          input: {
            id: 'deselect-all-checkbox',
            'aria-label': 'Desmarcar todas as linhas',
          },
        }}
      />

      <Typography
        variant="subtitle2"
        sx={(theme) => ({
          ml: 2,
          flexGrow: 1,
          color: theme.vars.palette.primary.darker,
          ...theme.applyStyles('dark', {
            color: theme.vars.palette.primary.light,
          }),
          ...(dense && { ml: 3 }),
        })}
      >
        {`${numSelected} selecionado(s)`}
      </Typography>

      {action && action}
    </Box>
  );
}
