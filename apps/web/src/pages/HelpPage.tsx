import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { sendContactMessage } from '../api/mutations';
import { errorMessage, fieldErrors } from '../components/AuthLayout';
import { useToast } from '../components/Toast';

/**
 * The support form: a message straight to the commissioner's inbox.
 *
 * The sender is the signed-in player — the API reads their name and email from the
 * session — so the form only asks what only the player knows: a subject and a message.
 */
export function HelpPage() {
  const toast = useToast();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const send = useMutation({
    mutationFn: () => sendContactMessage(subject, message),
    onSuccess: () => {
      setSubject('');
      setMessage('');
      toast.show('Message sent — thanks!', 'success');
    },
  });

  const fields = fieldErrors(send.error);

  return (
    <Paper
      elevation={0}
      variant="outlined"
      sx={{ p: { xs: 2.5, sm: 3 }, maxWidth: 'sm', mx: 'auto' }}
    >
      <Stack spacing={2.5}>
        <Stack spacing={0.5}>
          <Typography variant="h2">Help</Typography>
          <Typography variant="body2" color="text.secondary">
            Messages go straight to the commissioner.
          </Typography>
        </Stack>

        {send.isError && <Alert severity="error">{errorMessage(send.error)}</Alert>}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate();
          }}
          noValidate
        >
          <Stack spacing={2}>
            <TextField
              label="Subject"
              value={subject}
              onChange={(event) => {
                setSubject(event.target.value);
              }}
              required
              fullWidth
              error={fields.subject !== undefined}
              helperText={fields.subject ?? ''}
            />
            <TextField
              label="Message"
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
              }}
              required
              multiline
              minRows={5}
              fullWidth
              error={fields.message !== undefined}
              helperText={fields.message ?? ''}
            />
            <Button
              type="submit"
              variant="contained"
              size="large"
              loading={send.isPending}
              fullWidth
            >
              Send
            </Button>
          </Stack>
        </form>
      </Stack>
    </Paper>
  );
}
