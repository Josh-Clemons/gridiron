import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import { AuthLayout } from './AuthLayout';

/**
 * What the login page shows instead of the form when a session already exists:
 * who you're signed in as, a way back into the app, and a way out.
 */
export function SignedInCard({
  displayName,
  email,
  signingOut,
  error,
  onContinue,
  onSignOut,
}: {
  displayName: string;
  email: string;
  signingOut: boolean;
  error?: unknown;
  onContinue: () => void;
  onSignOut: () => void;
}) {
  return (
    <AuthLayout
      title="Signed in"
      subtitle={`You're signed in as ${displayName} (${email}).`}
      error={error}
    >
      <Stack spacing={2}>
        <Button variant="contained" size="large" fullWidth onClick={onContinue}>
          Continue
        </Button>
        <Button variant="outlined" size="large" fullWidth loading={signingOut} onClick={onSignOut}>
          Sign out
        </Button>
      </Stack>
    </AuthLayout>
  );
}
