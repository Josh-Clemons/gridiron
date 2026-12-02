import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import MuiLink from '@mui/material/Link';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useNavigate } from '@tanstack/react-router';
import { logout } from '../api/queries';

/**
 * The frame every signed-in page sits in.
 *
 * Deliberately thin: one bar, one container, no sidebar. The pick page is the app, and
 * on a phone it should start within a thumb's reach of the top of the screen.
 */
export function AppShell() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signOut = useMutation({
    mutationFn: logout,
    // Everything cached belongs to the session that just ended, including other
    // members' names and standings. None of it survives the sign-out.
    onSettled: async () => {
      queryClient.clear();
      await navigate({ to: '/login' });
    },
  });

  return (
    <Box sx={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="sticky" elevation={0}>
        <Toolbar sx={{ gap: 1 }}>
          <Typography
            variant="h3"
            component={Link}
            to="/leagues"
            sx={{ flexGrow: 1, color: 'inherit', textDecoration: 'none', letterSpacing: '0.02em' }}
          >
            Grid Iron Picks
          </Typography>
          <Tooltip title="Help">
            <IconButton color="inherit" component={Link} to="/help" aria-label="Help">
              <HelpOutlineIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Settings">
            <IconButton color="inherit" component={Link} to="/settings" aria-label="Settings">
              <AccountCircleIcon />
            </IconButton>
          </Tooltip>
          <Button
            color="inherit"
            onClick={() => {
              signOut.mutate();
            }}
            loading={signOut.isPending}
          >
            Sign out
          </Button>
        </Toolbar>
      </AppBar>

      <Container
        component="main"
        sx={{ flexGrow: 1, py: { xs: 2, sm: 3 }, px: { xs: 1.5, sm: 3 } }}
      >
        <Outlet />
      </Container>

      <Box
        component="footer"
        sx={{ py: 2, px: 1.5, textAlign: 'center', borderTop: 1, borderColor: 'divider' }}
      >
        <MuiLink
          href="https://jdclemons.dev"
          target="_blank"
          rel="noopener noreferrer"
          color="text.secondary"
          underline="hover"
          sx={{ typography: 'body2' }}
        >
          Built by Josh Clemons &middot; jdclemons.dev
        </MuiLink>
      </Box>
    </Box>
  );
}
