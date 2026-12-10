import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  FileSearch,
  Handshake,
  PackageCheck,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { LostReport, NotificationItem, PotentialMatch, RecoveryRequestItem } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState({
    totalLostReports: 0,
    totalFoundReports: 0,
    potentialMatches: 0,
    pendingVerification: 0,
    recoveredItems: 0,
  });
  const [recentLost, setRecentLost] = useState<LostReport[]>([]);
  const [matches, setMatches] = useState<PotentialMatch[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/dashboard/summary'),
      api.get('/lost?mine=true&limit=5'),
      api.get('/matches'),
      api.get('/notifications?limit=5'),
      api.get('/recovery'),
    ])
      .then(([sumRes, lostRes, matchRes, notifRes, recRes]) => {
        setSummary(sumRes.data.data);
        setRecentLost(lostRes.data.data.items);
        setMatches(matchRes.data.data.matches.slice(0, 4));
        setNotifications(notifRes.data.data.notifications);
        setRecoveries(recRes.data.data.recoveries.slice(0, 4));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const kpis = [
    { label: 'Lost Reports', value: summary.totalLostReports, icon: FileSearch, color: 'text-amber-600 bg-amber-50' },
    { label: 'Found Submissions', value: summary.totalFoundReports, icon: PackageCheck, color: 'text-sky-600 bg-sky-50' },
    { label: 'Potential Matches', value: summary.potentialMatches, icon: Sparkles, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'Pending Verification', value: summary.pendingVerification, icon: ShieldCheck, color: 'text-violet-600 bg-violet-50' },
    { label: 'Recovered Items', value: summary.recoveredItems, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50' },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900">
              Welcome back, {user?.fullName}
            </h1>
            <p className="text-sm text-slate-500">
              {user?.organization} {user?.department ? `· ${user.department}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/report-lost"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <PlusCircle className="h-4 w-4" />
              Report Lost Item
            </Link>
            <Link
              to="/report-found"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <PackageCheck className="h-4 w-4" />
              Submit Found Item
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
          {kpis.map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">{k.label}</span>
                  <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${k.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2 font-heading text-2xl font-bold text-slate-900">
                  {loading ? '—' : k.value}
                </p>
              </div>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Potential Matches */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-base font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                AI Potential Matches
              </h2>
              <Link to="/matches" className="text-xs font-medium text-indigo-600 hover:underline">
                View Match Center
              </Link>
            </div>
            {matches.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No matches detected yet.</p>
            ) : (
              <div className="space-y-3">
                {matches.map((m) => (
                  <Link
                    key={m.id}
                    to="/matches"
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:bg-slate-100/80"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {m.lostReport.itemName} ↔ {m.foundReport.itemName}
                      </p>
                      <p className="text-xs text-slate-500">{m.categoryName} · Score: {m.overallScore}%</p>
                    </div>
                    <StatusBadge status={m.status} />
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Notifications */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-base font-semibold text-slate-900 flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-600" />
                Recent Notifications
              </h2>
              <Link to="/notifications" className="text-xs font-medium text-indigo-600 hover:underline">
                All Notifications
              </Link>
            </div>
            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">You have no notifications yet.</p>
            ) : (
              <div className="space-y-3">
                {notifications.map((n) => (
                  <div key={n.id} className={`rounded-xl border p-3 ${n.isRead ? 'border-slate-100 bg-white' : 'border-indigo-100 bg-indigo-50/50'}`}>
                    <p className="text-sm font-medium text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Lost Reports */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-base font-semibold text-slate-900">Recent Lost Reports</h2>
              <Link to="/lost-items" className="text-xs font-medium text-indigo-600 hover:underline">
                Manage Reports
              </Link>
            </div>
            {recentLost.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No lost items reported.</p>
            ) : (
              <div className="space-y-2.5">
                {recentLost.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{r.itemName}</p>
                      <p className="text-xs text-slate-500">{r.reportCode} · {r.lastKnownLocation}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recovery Progress */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-base font-semibold text-slate-900 flex items-center gap-2">
                <Handshake className="h-4 w-4 text-emerald-600" />
                Recovery Progress
              </h2>
              <Link to="/recovery" className="text-xs font-medium text-indigo-600 hover:underline">
                Open Recovery Center
              </Link>
            </div>
            {recoveries.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No active recovery workflows.</p>
            ) : (
              <div className="space-y-2.5">
                {recoveries.map((rec) => (
                  <Link
                    key={rec.id}
                    to="/recovery"
                    className="flex items-center justify-between rounded-xl border border-slate-100 p-3 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{rec.lostItemName}</p>
                      <p className="text-xs text-slate-500">
                        Claimant confirmed: {rec.claimantConfirmed ? 'Yes' : 'No'} · Finder confirmed: {rec.finderConfirmed ? 'Yes' : 'No'}
                      </p>
                    </div>
                    <StatusBadge status={rec.status} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
