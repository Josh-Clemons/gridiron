import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useEffect, useRef, useState } from 'react';

export interface PlayerNameProps {
  readonly name: string;
  /** Bold the caller's own row. */
  readonly bold?: boolean;
}

/**
 * A player's name in the pinned standings column.
 *
 * The column is narrow on phones, so long names ellipsize. When one actually
 * overflows, tapping (or hovering, or keyboard-focusing) reveals the full name in a
 * tooltip. The tooltip is attached only while the text is truncated, so short names
 * stay quiet and the matrix isn't full of redundant popups.
 */
export function PlayerName({ name, bold = false }: PlayerNameProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    // Read the ref fresh on every measure: wrapping the name in a tooltip replaces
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

  const text = (
    <Typography
      ref={ref}
      component="span"
      variant="body2"
      fontWeight={bold ? 700 : 400}
      noWrap
      sx={{ minWidth: 0 }}
    >
      {name}
    </Typography>
  );

  if (!truncated) return text;

  return (
    <Tooltip title={name} enterTouchDelay={0} leaveTouchDelay={1500} arrow describeChild>
      {text}
    </Tooltip>
  );
}
