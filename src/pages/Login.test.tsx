import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import Login from './Login';
import { leavePendingConsent } from '../utils/pending-consent';
import { renderWithProviders } from '../test/utils';
import { whereHotjarWouldRead } from '../test/hotjar';
import { SITE_ORIGIN } from '@cloud-storage/core/origins';
import { leaveDeletionNotice } from '../utils/deletion-notice';

/**
 * The four ways into this app, and what each of them does when it fails.
 *
 * `Login.tsx` is the only page an unauthenticated visitor ever sees, and until
 * now the only thing asserted about it was its layout: an e2e test measures it
 * at 1440×720 because a card 799px tall does not fit a laptop. Nothing checked
 * what it does with a wrong password.
 */

const { login, register, demoStart, signInWithGoogle, navigate, user, loadDashboard } = vi.hoisted(
  () => ({
    login: vi.fn(),
    register: vi.fn(),
    demoStart: vi.fn(),
    signInWithGoogle: vi.fn(),
    navigate: vi.fn(),
    user: { current: null as unknown },
    loadDashboard: vi.fn(),
  })
);

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ login, register, user: user.current }),
}));

vi.mock('../services/demo.service', () => ({
  default: { start: (...a: unknown[]) => demoStart(...a) },
}));
vi.mock('./load-dashboard', () => ({ loadDashboard: () => loadDashboard() }));
vi.mock('../services/auth.service', () => ({
  authService: { signInWithGoogle: (...a: unknown[]) => signInWithGoogle(...a) },
}));

vi.mock('../env', () => ({ env: { VITE_DEMO_ENABLED: true, VITE_BILLING_ENABLED: false } }));

const { analyticsConfigured, askAgain } = vi.hoisted(() => ({
  analyticsConfigured: { current: false },
  askAgain: vi.fn(),
}));
vi.mock('../analytics/consent', () => ({
  collectorsConfigured: () => analyticsConfigured.current,
  askAgain: () => askAgain(),
}));

vi.mock('../native/shell', () => ({
  setStatusBarForDarkBackground: vi.fn(),
  syncStatusBarStyle: vi.fn(),
}));

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => navigate };
});

/** The page, opened with what the router carries to it, if anything. */
function show(state?: unknown) {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<Login />} />
    </Routes>,
    { route: { pathname: '/', state } }
  );
}

/** Ionic inputs report through their own event, and the native <input> inside
 *  the host is what a browser would type into — the e2e suite learned the same
 *  thing on Ionic 9, where `ion-input[type=email]` matches nothing. */
function type(placeholder: string, value: string) {
  const host = [...document.querySelectorAll('ion-input')].find(
    (i) => (i as HTMLElement & { placeholder?: string }).placeholder === placeholder
  ) as HTMLElement;
  fireEvent(host, new CustomEvent('ionInput', { detail: { value } }));
}

function submit() {
  fireEvent.submit(document.querySelector('form') as HTMLFormElement);
}

/** What an Ionic input holds: its value is a property of the host. */
function valueOf(placeholder: string) {
  const host = [...document.querySelectorAll('ion-input')].find(
    (i) => (i as HTMLElement & { placeholder?: string }).placeholder === placeholder
  ) as HTMLElement & { value?: string };
  return host.value;
}

function ionButtonByText(text: string): HTMLElement {
  return [...document.querySelectorAll('ion-button')].find((b) =>
    (b.textContent ?? '').includes(text)
  ) as HTMLElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  user.current = null;
  login.mockResolvedValue(undefined);
  // As this project answers a sign-up: the address is to be confirmed first.
  register.mockResolvedValue({ signedIn: false });
  demoStart.mockResolvedValue(undefined);
  loadDashboard.mockResolvedValue({ default: () => null });
});

describe('Login', () => {
  it('goes back to an assistant’s waiting sign-in, and says why it is here (ADR 0020)', async () => {
    leavePendingConsent('auth-1');
    show();
    expect(screen.getByText(/An assistant asks to read your files/)).toBeInTheDocument();

    type('Email Address', 'someone@example.com');
    type('Password', 'correct horse');
    submit();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/oauth/consent'));
  });

  it('signs in with what was typed, and leaves for the dashboard', async () => {
    show();
    type('Email Address', 'someone@example.com');
    type('Password', 'correct horse');
    submit();

    await waitFor(() => expect(login).toHaveBeenCalledWith('someone@example.com', 'correct horse'));
    expect(navigate).toHaveBeenCalledWith('/dashboard');
  });

  /* The failure that matters: a wrong password must say so and leave the
     visitor on the form with what they typed still in it. */
  it('stays put and reports why when the password is wrong', async () => {
    login.mockRejectedValue(new Error('Invalid login credentials'));

    show();
    type('Email Address', 'someone@example.com');
    type('Password', 'wrong');
    submit();

    expect(await screen.findByText('Invalid login credentials')).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('registers instead of signing in once the mode is switched', async () => {
    show();
    fireEvent.click(screen.getByText(/Sign up/i));

    type('Email Address', 'new@example.com');
    type('Password', 'a new password');
    submit();

    await waitFor(() => expect(register).toHaveBeenCalledWith('new@example.com', 'a new password'));
    expect(login).not.toHaveBeenCalled();
  });

  it('says where the link went after a sign-up, and turns to signing in', async () => {
    show();
    fireEvent.click(screen.getByText(/Sign up/i));
    type('Email Address', 'new@example.com');
    type('Password', 'a new password');
    submit();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('We have sent a link to new@example.com')
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(document.querySelector('ion-button[type="submit"]')).toHaveTextContent('Sign In');
    expect(valueOf('Email Address')).toBe('new@example.com');
    expect(valueOf('Password')).toBe('');
    // It names the address, and Hotjar is not to record that.
    expect(screen.getByRole('status')).toHaveAttribute('data-hj-suppress');
  });

  it('goes straight to the dashboard where a new account is signed in at once', async () => {
    register.mockResolvedValue({ signedIn: true });
    show();
    fireEvent.click(screen.getByText(/Sign up/i));
    type('Email Address', 'new@example.com');
    type('Password', 'a new password');
    submit();

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('says what to do when the address has not been confirmed yet', async () => {
    login.mockRejectedValue(
      Object.assign(new Error('Email not confirmed'), { code: 'email_not_confirmed' })
    );
    show();
    type('Email Address', 'new@example.com');
    type('Password', 'a new password');
    submit();

    expect(
      await screen.findByText(
        'This address is not confirmed yet. Open the link we emailed to it, then sign in.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText('Email not confirmed')).not.toBeInTheDocument();
  });

  /* Supabase quotes the address it refuses (internal/api/mail.go in
     supabase/auth). The field is hidden from Hotjar; what is said back about
     it has to be as well, and not as a toast's message, which @ionic/react
     writes onto the element as an attribute. */
  it('says why an address was refused without repeating it to Hotjar', async () => {
    const refused = 'Email address "ana@example.org" cannot be used as it is not authorized';
    register.mockRejectedValue(new Error(refused));

    show();
    fireEvent.click(screen.getByText(/Sign up/i));
    type('Email Address', 'ana@example.org');
    type('Password', 'a new password');
    submit();

    expect(await screen.findByText(refused)).toBeInTheDocument();
    expect(whereHotjarWouldRead('ana@example.org')).toEqual([]);
  });

  describe('the demo account', () => {
    it('opens one and goes straight to the dashboard', async () => {
      show();
      fireEvent.click(ionButtonByText('demo account'));

      await waitFor(() => expect(demoStart).toHaveBeenCalled());
      expect(navigate).toHaveBeenCalledWith('/dashboard');
    });

    /* The server takes seconds to make the account (7.2 of them on
       production on 14.12.2026), and the dashboard's code used to be asked
       for only after them. */
    it('fetches the dashboard\u2019s code while the account is being made', async () => {
      demoStart.mockImplementation(() => new Promise<void>(() => undefined));

      show();
      fireEvent.click(ionButtonByText('demo account'));

      await waitFor(() => expect(demoStart).toHaveBeenCalled());
      expect(loadDashboard).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    /* The demo is the first thing a visitor with ninety seconds touches, so a
       refusal has to be legible rather than a button that does nothing. */
    it('says why when the endpoint refuses', async () => {
      demoStart.mockRejectedValue(new Error('Too many demo sessions. Try again later.'));

      show();
      fireEvent.click(ionButtonByText('demo account'));

      expect(await screen.findByText(/Too many demo sessions/)).toBeInTheDocument();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  /* Either request in flight locks the card: two sessions opened at once would
     race to write the same auth store. */
  it('locks the card while a request is in flight', async () => {
    let release: () => void = () => undefined;
    demoStart.mockImplementation(() => new Promise<void>((resolve) => (release = resolve)));

    show();
    fireEvent.click(ionButtonByText('demo account'));

    await waitFor(() => {
      const submitButton = document.querySelector('ion-button[type="submit"]') as HTMLElement & {
        disabled?: boolean;
      };
      expect(submitButton?.disabled).toBe(true);
    });

    release();
  });

  /* The two documents are pages of the site. This is the page an account is
     made on, so it is where they have to be offered, and offered beside the
     app: a link that replaced the form would lose what was typed into it. */
  it('offers the terms and the privacy policy, on the site and in a tab of their own', () => {
    show();

    const terms = screen.getByRole('link', { name: 'Terms of Service' });
    const privacy = screen.getByRole('link', { name: 'Privacy Policy' });

    expect(terms).toHaveAttribute('href', `${SITE_ORIGIN}/terms`);
    expect(privacy).toHaveAttribute('href', `${SITE_ORIGIN}/privacy`);
    for (const link of [terms, privacy]) expect(link).toHaveAttribute('target', '_blank');
  });

  /* The e-mail used to be marked data-hj-allow: Hotjar would have kept it as
     typed the day its keystroke capture was switched on. */
  it('keeps what is typed out of what Hotjar records, the e-mail as the password', () => {
    show();

    const fields = document.querySelectorAll('ion-input');
    expect(fields).toHaveLength(2);
    for (const field of fields) {
      expect(field).toHaveAttribute('data-hj-suppress');
      expect(field).not.toHaveAttribute('data-hj-allow');
    }
  });

  it('sends an already-signed-in visitor away rather than showing the form', () => {
    user.current = { id: 'user-1' };
    show();
    expect(document.querySelector('form')).toBeNull();
  });

  /* There was no way back in for an account whose password was forgotten. The
     address goes along in the router's state, never in the address bar. */
  it('offers a forgotten password a way back, carrying the address typed', () => {
    show();
    type('Email Address', 'a@example.com');
    fireEvent.click(ionButtonByText('Forgot?'));

    expect(navigate).toHaveBeenCalledWith('/forgot-password', {
      state: { email: 'a@example.com' },
    });
  });

  it('names it in full for whoever cannot see the field it sits in', () => {
    show();
    expect(ionButtonByText('Forgot?')).toHaveAttribute('aria-label', 'Forgot password?');
  });

  it('does not offer it while an account is being created', () => {
    show();
    fireEvent.click(ionButtonByText("Don't have an account? Sign up"));
    expect(ionButtonByText('Forgot?')).toBeUndefined();
  });
});

/* A deletion ended on this page with nothing said, and what the server could
   not erase was not said at all. accountService leaves both for it. */
describe('Login, after an account was deleted', () => {
  const status = () => screen.getByRole('status');

  beforeEach(() => sessionStorage.clear());

  it('says the account is gone', () => {
    leaveDeletionNotice({ failures: [] });
    show();

    expect(status()).toHaveTextContent('Your account has been deleted.');
    expect(status()).not.toHaveTextContent('could not be erased');
  });

  it('says when some of its files could not be erased straight away', () => {
    leaveDeletionNotice({ failures: ['cloudinary'] });
    show();

    expect(status()).toHaveTextContent(
      'Your account has been deleted. Some of its files could not be erased straight away.'
    );
  });

  it('says nothing of a deletion when there was none', () => {
    show();
    expect(status()).not.toHaveTextContent('deleted');
  });

  /* Storage is the browser's, and can hold anything. */
  it('makes do with a notice it cannot read in full', () => {
    sessionStorage.setItem('account-deleted', JSON.stringify({ failures: 'cloudinary' }));
    show();

    expect(status()).toHaveTextContent('Your account has been deleted.');
    expect(status()).not.toHaveTextContent('could not be erased');
  });

  it('says it once: opening the page again does not say it again', () => {
    leaveDeletionNotice({ failures: [] });
    const first = show();
    expect(status()).toHaveTextContent('Your account has been deleted.');
    first.unmount();

    show();
    expect(status()).not.toHaveTextContent('deleted');
  });

  /* It travelled in the router's state, and PrivateRoute's redirect, which
     carries none, replaced it on the way. */
  it('does not look for it in the router state any more', () => {
    show({ accountDeleted: { failures: [] } });
    expect(status()).not.toHaveTextContent('deleted');
  });
});

describe('Login: the answer about analytics cookies', () => {
  beforeEach(() => {
    analyticsConfigured.current = false;
    askAgain.mockClear();
  });

  it('offers to change it before anyone has signed in', () => {
    analyticsConfigured.current = true;
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Cookie settings' }));
    expect(askAgain).toHaveBeenCalledTimes(1);
  });

  it('has nothing to offer where no analytics run', () => {
    show();
    expect(screen.queryByRole('button', { name: 'Cookie settings' })).not.toBeInTheDocument();
  });
});
