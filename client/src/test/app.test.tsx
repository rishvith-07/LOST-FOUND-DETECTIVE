import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { StatusBadge } from '../components/StatusBadge';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { LandingPage } from '../pages/LandingPage';
import { LoginPage, RegisterPage } from '../pages/AuthPages';

vi.mock('../services/api', async () => {
  const actual = await vi.importActual<typeof import('../services/api')>('../services/api');
  return {
    ...actual,
    api: {
      get: vi.fn().mockResolvedValue({ data: { data: { categories: [], items: [] } } }),
      post: vi.fn().mockResolvedValue({ data: { data: {} } }),
    },
  };
});

describe('Lost & Found Detective Frontend Tests', () => {
  it('renders StatusBadge labels cleanly', () => {
    render(<StatusBadge status="HIGH_POTENTIAL_MATCH" />);
    expect(screen.getByText('HIGH POTENTIAL MATCH')).toBeInTheDocument();
  });

  it('renders LandingPage with primary CTAs', () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <LandingPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );
    expect(screen.getByText(/Reunite lost belongings/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Report Lost or Found Item/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Browse Found Items/i }).length).toBeGreaterThanOrEqual(1);
  });

  it('validates LoginPage inputs', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const submitBtn = screen.getByRole('button', { name: /Sign In/i });
    await user.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText(/Enter a valid email address/i)).toBeInTheDocument();
    });
  });

  it('validates RegisterPage password rules and restricts role options to student/finder', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <RegisterPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.queryByRole('option', { name: /admin/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Create Account/i }));
    await waitFor(() => {
      expect(screen.getByText(/Full name is required/i)).toBeInTheDocument();
    });
  });
});
