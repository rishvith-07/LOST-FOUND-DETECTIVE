import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Compass,
  FileSearch,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PlusCircle,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export function PublicNavbar() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Compass className="h-5 w-5 text-indigo-400" />
          </div>
          <div>
            <span className="font-heading text-base font-bold tracking-tight text-slate-900 block leading-none">
              Lost &amp; Found Detective
            </span>
            <span className="text-[11px] font-medium text-slate-500">AI Recovery Platform</span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <Link to="/found-browse" className="hover:text-slate-900">Browse Found Items</Link>
          <Link to="/how-it-works" className="hover:text-slate-900">How It Works</Link>
          <Link to="/about" className="hover:text-slate-900">About</Link>
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <Link
              to={user.role === 'admin' || user.role === 'super_admin' ? '/admin' : '/dashboard'}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Open Dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="px-3 py-2 text-sm font-medium text-slate-700 hover:text-slate-900">
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Create Account
              </Link>
            </>
          )}
        </div>

        <button onClick={() => setOpen(!open)} className="md:hidden p-2 text-slate-600" aria-label="Toggle menu">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3 text-sm">
          <Link to="/found-browse" onClick={() => setOpen(false)} className="block py-1 font-medium text-slate-700">
            Browse Found Items
          </Link>
          <Link to="/how-it-works" onClick={() => setOpen(false)} className="block py-1 font-medium text-slate-700">
            How It Works
          </Link>
          <Link to="/about" onClick={() => setOpen(false)} className="block py-1 font-medium text-slate-700">
            About
          </Link>
          <div className="pt-2 border-t border-slate-100 flex gap-2">
            {user ? (
              <Link to="/dashboard" className="w-full text-center rounded-lg bg-slate-900 px-4 py-2 text-white font-medium">
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="flex-1 text-center rounded-lg border border-slate-300 px-3 py-2 font-medium">
                  Sign In
                </Link>
                <Link to="/register" className="flex-1 text-center rounded-lg bg-indigo-600 px-3 py-2 text-white font-medium">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [globalQuery, setGlobalQuery] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/notifications?limit=1')
      .then((res) => {
        if (active) setUnreadCount(res.data.data.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalQuery.trim()) return;
    navigate(`/found-items?search=${encodeURIComponent(globalQuery.trim())}`);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const navItems = [
    { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/report-lost', label: 'Report Lost Item', icon: PlusCircle },
    { to: '/report-found', label: 'Submit Found Item', icon: PackageCheck },
    { to: '/lost-items', label: 'Lost Reports', icon: FileSearch },
    { to: '/found-items', label: 'Found Listings', icon: Search },
    { to: '/matches', label: 'AI Match Center', icon: Sparkles },
    { to: '/verification', label: 'Verification Center', icon: ShieldCheck },
    { to: '/recovery', label: 'Recovery Center', icon: Handshake },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { to: '/settings', label: 'Profile & Settings', icon: Settings },
  ];

  const SidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex h-16 items-center gap-2.5 px-5 border-b border-slate-800">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <Compass className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <span className="font-heading text-sm font-bold text-white block truncate">L&amp;F Detective</span>
          <span className="text-[11px] text-slate-400 uppercase tracking-wider">{user?.role.replace('_', ' ')}</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
              {item.badge && item.badge > 0 ? (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {item.badge}
                </span>
              ) : null}
            </NavLink>
          );
        })}

        {isAdmin && (
          <div className="pt-4 mt-4 border-t border-slate-800">
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Administration
            </p>
            <NavLink
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-indigo-600 text-white' : 'text-amber-300 hover:bg-slate-800'
                }`
              }
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Admin Command Center
            </NavLink>
          </div>
        )}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-indigo-300">
            {user?.fullName?.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white truncate">{user?.fullName}</p>
            <p className="text-xs text-slate-400 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-xs flex-1">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 flex-1">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <form onSubmit={handleGlobalSearch} className="relative max-w-md w-full hidden sm:block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search item name, color, brand, location, or report ID..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            {user?.isEmailVerified && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verified
              </span>
            )}
            <Link
              to="/notifications"
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500" />
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
