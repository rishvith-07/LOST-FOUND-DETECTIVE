import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Compass, CheckCircle2 } from 'lucide-react';
import { PublicNavbar } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: z.infer<typeof loginSchema>) => {
    setSubmitting(true);
    try {
      const user = await login(data.email, data.password);
      showToast(`Welcome back, ${user.fullName}!`, 'success');
      if (user.role === 'admin' || user.role === 'super_admin') {
        navigate('/admin');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Login failed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (email: string) => {
    setValue('email', email);
    setValue('password', 'Detective@2026!');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
          <div className="flex items-center gap-2.5 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-indigo-400">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold text-slate-900">Sign in to your account</h1>
              <p className="text-xs text-slate-500">Access your lost/found reports and AI matches</p>
            </div>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email address</label>
              <input
                type="email"
                {...register('email')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                placeholder="you@campus.edu"
              />
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">Password</label>
                <Link to="/forgot-password" className="text-xs text-indigo-600 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <input
                type="password"
                {...register('password')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                placeholder="••••••••"
              />
              {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          {import.meta.env.DEV && (
            <div className="mt-6 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Seeded Dev Accounts (Password: Detective@2026!)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => fillDemo('student@campus.edu')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  Student Demo
                </button>
                <button type="button" onClick={() => fillDemo('finder@campus.edu')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  Finder Demo
                </button>
                <button type="button" onClick={() => fillDemo('admin@campus.edu')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  Admin Demo
                </button>
                <button type="button" onClick={() => fillDemo('superadmin@campus.edu')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                  Super Admin
                </button>
              </div>
            </div>
          )}

          <p className="mt-6 text-center text-sm text-slate-600">
            New to Lost &amp; Found Detective?{' '}
            <Link to="/register" className="font-medium text-indigo-600 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

const registerSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required'),
    email: z.string().email('Valid email is required'),
    password: z
      .string()
      .min(8, 'At least 8 characters')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[0-9]/, 'Include a number'),
    confirmPassword: z.string(),
    phone: z.string().optional(),
    organization: z.string().min(2, 'College or organization is required'),
    department: z.string().optional(),
    role: z.enum(['student', 'finder']),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'student' },
  });

  const onSubmit = async (data: z.infer<typeof registerSchema>) => {
    setSubmitting(true);
    try {
      const res = await registerUser(data);
      showToast('Account created! Welcome to Lost & Found Detective.', 'success');
      if (res.verificationTokenPreview) {
        navigate(`/verify-email?token=${res.verificationTokenPreview}`);
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Registration failed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
          <h1 className="font-heading text-2xl font-bold text-slate-900">Create your account</h1>
          <p className="mt-1 text-sm text-slate-500">
            Register as a student/general user or campus finder. Admin accounts are provisioned internally.
          </p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
                <input {...register('fullName')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.fullName && <p className="mt-1 text-xs text-rose-600">{errors.fullName.message}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Account Type *</label>
                <select {...register('role')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option value="student">Student / General User</option>
                  <option value="finder">Finder / Volunteer</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email *</label>
                <input type="email" {...register('email')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone (Optional)</label>
                <input {...register('phone')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">College / Organization *</label>
                <input {...register('organization')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Horizon Institute of Technology" />
                {errors.organization && <p className="mt-1 text-xs text-rose-600">{errors.organization.message}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Department (Optional)</label>
                <input {...register('department')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
                <input type="password" {...register('password')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Confirm Password *</label>
                <input type="password" {...register('confirmPassword')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                {errors.confirmPassword && <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword.message}</p>}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-indigo-600 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const { showToast } = useToast();

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setSubmitted(true);
      setPreviewToken(res.data.data.resetTokenPreview || null);
      showToast('Password reset instructions generated.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="font-heading text-xl font-bold text-slate-900">Reset your password</h1>
          <p className="mt-1 text-sm text-slate-500">Enter your registered email to receive a reset token.</p>
          <form onSubmit={onSubmit} className="mt-5 space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@campus.edu"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white">
              Send Reset Link
            </button>
          </form>
          {submitted && (
            <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
              Reset request processed.
              {previewToken && (
                <div className="mt-2">
                  Dev Preview:{' '}
                  <Link to={`/reset-password?token=${previewToken}`} className="font-semibold underline">
                    Open Reset Password Page
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/auth/reset-password', { token, password, confirmPassword });
      showToast('Password reset successfully! Please sign in.', 'success');
      navigate('/login');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="font-heading text-xl font-bold text-slate-900">Set new password</h1>
          <form onSubmit={onSubmit} className="mt-5 space-y-4">
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Reset token"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 8 chars, upper/lower/digit)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white">
              Update Password
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const [token, setToken] = useState(params.get('token') || '');
  const [verified, setVerified] = useState(false);

  const handleVerify = async () => {
    try {
      await api.post('/auth/verify-email', { token });
      await refreshUser();
      setVerified(true);
      showToast('Email verified!', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <CheckCircle2 className="h-10 w-10 text-indigo-600 mx-auto mb-3" />
          <h1 className="font-heading text-xl font-bold text-slate-900">Verify Your Email</h1>
          <p className="mt-1 text-sm text-slate-500">Confirm your verification token to activate full account trust.</p>
          {verified ? (
            <div className="mt-6 space-y-3">
              <p className="text-sm font-medium text-emerald-700">Your email is verified!</p>
              <Link to="/dashboard" className="inline-block rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">
                Go to Dashboard
              </Link>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              <input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste verification token"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                onClick={handleVerify}
                className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white"
              >
                Verify Email
              </button>
              <Link to="/dashboard" className="block text-xs text-slate-500 hover:underline mt-2">
                Skip for now and go to Dashboard
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
