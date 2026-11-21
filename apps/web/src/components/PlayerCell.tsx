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
 * overflows, the *whole cell* becomes the tap target that reveals the full name — a
 * bigger, easier hit than the text alone. The tooltip is controlled and anchored to
 * the cell itself (rather than wrapping it), so it opens above the row you tapped and
 * never disturbs the table's sticky layout. Short names stay quiet: no tap, no popup.
 */
export function PlayerCell({ name, claimed, isSelf, sx }: PlayerCellProps) {
  const cellRef = useRef<HTMLTableCellElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Read the ref fresh on every measure: the column width is responsive, so a
    // viewport resize can start or stop the ellipsis.
    const measure = () => {
      const el = nameRef.current;
      if (el !== null) setTruncated(el.scrollWidth > el.clientWidth);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [name]);

  return (
    <>
      <TableCell
        ref={cellRef}
        onClick={
          truncated
            ? () => {
                setOpen((prev) => !prev);
              }
            : undefined
        }
        sx={sx}
        style={{
          cursor: truncated ? 'pointer' : undefined,
          // The cell is a tap target only when there is something to reveal.
          userSelect: truncated ? 'none' : undefined,
        }}
      >
        <Box display="flex" alignItems="center" gap={0.75} minWidth={0}>
          <Typography
            ref={nameRef}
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
      {truncated && (
        <Tooltip
          title={name}
          open={open}
          onClose={() => {
            setOpen(false);
          }}
          placement="top"
          arrow
          enterTouchDelay={0}
          leaveTouchDelay={1500}
          slotProps={{
            // Anchor to the cell itself, not the hidden child below — the popper slot
            // spreads after Tooltip's own anchor, so this wins. zIndex lifts it above
            // the sticky pinned columns.
            popper: { anchorEl: cellRef.current, sx: { zIndex: 1400 } },
          }}
        >
          {/* Controlled tooltip anchored to the cell; this span is only its required
              child and is never shown. */}
          <span style={{ display: 'none' }} />
        </Tooltip>
      )}
    </>
  );
}
