import { MIN_PASSWORD_LENGTH, type User } from '@gridiron/contracts';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  changePassword,
  sessionQuery,
  setRemindersEnabled,
  setTourSeen,
  updateProfile,
} from '../api/queries';
import { errorMessage, fieldErrors } from '../components/AuthLayout';
import { useToast } from '../components/Toast';
import { guidedTourEnabled } from '../lib/tour';

/**
 * The signed-in player's own account.
 *
 * Two separate forms because they are two separate guarantees: changing the display
 * name and email is a normal write, while changing a password must prove the current
 * one. Keeping them apart also means a wrong password on one never blanks the other.
 */
export function SettingsPage({ user }: { user: User }) {
  return (
    <Container maxWidth="sm" sx={{ py: { xs: 2, sm: 4 } }}>
      <Stack spacing={3}>
        <Typography variant="h2">Settings</Typography>
        <ProfileForm user={user} />
        <PasswordForm />
        <RemindersForm user={user} />
        {guidedTourEnabled && <TourForm />}
      </Stack>
    </Container>
  );
}

function ProfileForm({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email);

  const save = useMutation({
    mutationFn: () => updateProfile({ displayName, email }),
    onSuccess: (updated) => {
      // The session cache is the source of the signed-in user; every page reads it.
      queryClient.setQueryData(sessionQuery().queryKey, updated);
      toast.show('profile saved', 'success');
    },
  });

  const fields = fieldErrors(save.error);
  // A non-field failure (an already-registered email, most likely) has no home on a
  // single input, so it gets an alert instead of a helper line.
  const general = !save.isError || Object.keys(fields).length > 0 ? undefined : save.error;

  return (
    <Paper elevation={0} variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
      <Stack spacing={2}>
        <div>
          <Typography variant="h3">Profile</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            This name is the default roster label for leagues you join. A league&apos;s own label is
            the commissioner&apos;s, and is not changed here.
          </Typography>
        </div>

        {general !== undefined && <Alert severity="error">{errorMessage(general)}</Alert>}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
          noValidate
        >
          <Stack spacing={2}>
            <TextField
              label="Display name"
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
              }}
              autoComplete="name"
              required
              fullWidth
              error={fields.displayName !== undefined}
              helperText={fields.displayName ?? ''}
            />
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
              autoComplete="email"
              required
              fullWidth
              error={fields.email !== undefined}
              helperText={fields.email ?? ''}
            />
            <Button type="submit" variant="contained" loading={save.isPending} fullWidth>
              Save profile
            </Button>
          </Stack>
        </form>
      </Stack>
    </Paper>
  );
}

/**
 * The weekly "finish your picks" reminder email, on or off for every league at once.
 *
 * The switch saves immediately — there is nothing else on this card to save it with —
 * and the footer of every reminder email links back here.
 */
function RemindersForm({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  // The route-context user is a beforeLoad snapshot, not a live view of the
  // cache — read the session query so the switch tracks the mutation without
  // a page reload. The prop is only a fallback for the (guarded) null case.
  const { data: session } = useSuspenseQuery(sessionQuery());
  const remindersEnabled = (session ?? user).remindersEnabled;

  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setRemindersEnabled(enabled),
    onSuccess: (updated) => {
      queryClient.setQueryData(sessionQuery().queryKey, updated);
      toast.show(updated.remindersEnabled ? 'reminders on' : 'reminders off', 'success');
    },
    onError: (error) => {
      toast.show(errorMessage(error), 'error');
    },
  });

  return (
    <Paper elevation={0} variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
      <Stack spacing={2}>
        <div>
          <Typography variant="h3">Pick reminders</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            An email about an hour before Sunday kickoff if your three picks aren&apos;t finished —
            at most one per league per week. Turning this off applies to every league you&apos;re
            in.
          </Typography>
        </div>
        <FormControlLabel
          control={
            <Switch
              checked={remindersEnabled}
              disabled={toggle.isPending}
              onChange={(event) => {
                toggle.mutate(event.target.checked);
              }}
            />
          }
          label="Email me a reminder when my picks are incomplete"
        />
      </Stack>
    </Paper>
  );
}

/**
 * "Show me around again": reset the tour flag, and the next league visit starts it.
 *
 * It does not launch the tour here because the tour's anchors - the league's tabs
 * and the workbooks - are not on this page.
 */
function TourForm() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const reset = useMutation({
    mutationFn: () => setTourSeen(false),
    onSuccess: (updated) => {
      queryClient.setQueryData(sessionQuery().queryKey, updated);
      toast.show('The tour starts next time you open a league', 'success');
    },
  });

  return (
    <Paper elevation={0} variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
      <Stack spacing={2}>
        <div>
          <Typography variant="h3">Guided tour</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            A quick walkthrough of the league pages - picks, standings, and the rest.
          </Typography>
        </div>
        <Button
          variant="outlined"
          onClick={() => {
            reset.mutate();
          }}
          loading={reset.isPending}
          fullWidth
        >
          Show me around again
        </Button>
      </Stack>
    </Paper>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const save = useMutation({
    mutationFn: () => changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      toast.show('password changed', 'success');
    },
  });

  const tooShort = newPassword.length > 0 && newPassword.length < MIN_PASSWORD_LENGTH;

  return (
    <Paper elevation={0} variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
      <Stack spacing={2}>
        <div>
          <Typography variant="h3">Password</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Signing in everywhere else will be signed out — only this session stays.
          </Typography>
        </div>

        {save.isError && <Alert severity="error">{errorMessage(save.error)}</Alert>}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
          noValidate
        >
          <Stack spacing={2}>
            <TextField
              label="Current password"
              type="password"
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
              }}
              autoComplete="current-password"
              required
              fullWidth
            />
            <TextField
              label="New password"
              type="password"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
              }}
              autoComplete="new-password"
              required
              fullWidth
              error={tooShort}
              helperText={`At least ${String(MIN_PASSWORD_LENGTH)} characters.`}
            />
            <Button
              type="submit"
              variant="contained"
              loading={save.isPending}
              disabled={tooShort || currentPassword.length === 0}
              fullWidth
            >
              Change password
            </Button>
          </Stack>
        </form>
      </Stack>
    </Paper>
  );
}
