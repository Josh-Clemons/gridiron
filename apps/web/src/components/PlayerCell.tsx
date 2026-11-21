import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import TableCell from '@mui/material/TableCell';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import type { SxProps, Theme } from '@mui/material/styles';
import { useEffect, useRef, useState } from 'react';

export interface PlayerCellProps {
  readonly name: string;
  readonly claimed: boolean;
  readonly isSelf: boolean;
  /** The cell's own styling (sticky pinning, width cap), owned by the table. */
  readonly sx: SxProps<Theme>;
}

/**
 * The pinned player cell: name, and an "Unclaimed" chip on wider screens.
 *
 * The column is narrow on phones, so long names ellipsize. When one actually
 * overflows, the *whole cell* becomes the tap target that reveals the full name in a
 * tooltip — a bigger, easier hit than the text alone. The tooltip is attached only
 * while the name truncates, so short names stay quiet.
 */
export function PlayerCell({ name, claimed, isSelf, sx }: PlayerCellProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    // Read the ref fresh on every measure: wrapping the cell in a tooltip replaces
    // its DOM node, so a node captured once here would go stale (and detached).
    const measure = () => {
      const el = ref.current;
      if (el !== null) setTruncated(el.scrollWidth > el.clientWidth);
    };
    measure();
    // The column width is responsive, so a viewport resize can start or stop the
    // ellipsis — re-measure rather than deciding once at mount.
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [name]);

  const cell = (
    <TableCell sx={sx}>
      <Box display="flex" alignItems="center" gap={0.75} minWidth={0}>
        <Typography
          ref={ref}
          component="span"
          variant="body2"
          fontWeight={isSelf ? 700 : 400}
          noWrap
          sx={{ minWidth: 0 }}
        >
          {name}
        </Typography>
        {!claimed && (
          // A roster slot the importer created that nobody has registered against yet.
          // Their picks and score are real; the account isn't. Hidden on phones, where
          // the pinned column needs every pixel; the full chip returns on sm+.
          <Chip
            label="Unclaimed"
            size="small"
            variant="outlined"
            sx={{ display: { xs: 'none', sm: 'inline-flex' }, flexShrink: 0 }}
          />
        )}
      </Box>
    </TableCell>
  );

  if (!truncated) return cell;

  return (
    <Tooltip title={name} enterTouchDelay={0} leaveTouchDelay={1500} arrow describeChild>
      {cell}
    </Tooltip>
  );
}
