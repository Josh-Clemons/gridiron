import { ThemeProvider } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { SignedInCard } from '../src/components/SignedInCard';
import { theme } from '../src/theme';

function renderCard(overrides: Partial<Parameters<typeof SignedInCard>[0]> = {}) {
  const props = {
    displayName: 'Mark',
    email: 'mark@example.com',
    signingOut: false,
    onContinue: vi.fn<() => void>(),
    onSignOut: vi.fn<() => void>(),
    ...overrides,
  };
  render(
    <ThemeProvider theme={theme}>
      <SignedInCard {...props} />
    </ThemeProvider>,
  );
  return props;
}

describe('SignedInCard', () => {
  it('names the signed-in player and offers continue and sign out', async () => {
    const props = renderCard();

    expect(screen.getByText('Signed in')).toBeInTheDocument();
    expect(screen.getByText("You're signed in as Mark (mark@example.com).")).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(props.onContinue).toHaveBeenCalledTimes(1);
    expect(props.onSignOut).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
  });

  it('shows sign-out in flight and surfaces a sign-out error', () => {
    renderCard({
      signingOut: true,
      error: new ApiError(500, 'internal', 'Network down'),
    });

    expect(screen.getByRole('button', { name: /Sign out/ })).toBeDisabled();
    expect(screen.getByText('Network down')).toBeInTheDocument();
  });
});
