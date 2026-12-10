import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bot,
  Flag,
  FolderPlus,
  History,
  Settings2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';

type AdminTab = 'overview' | 'users' | 'reports' | 'disputes' | 'agents' | 'audit' | 'settings';

const PIE_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#64748b'];

export function AdminDashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isSuperAdmin = user?.role === 'super_admin';

  const [tab, setTab] = useState<AdminTab>('overview');
  const [dashboard, setDashboard] = useState<{
    kpis: Record<string, number>;
    aiStats: { totalExecutions: number; completedExecutions: number; failedExecutions: number; fallbackExecutions: number };
  } | null>(null);
  const [analytics, setAnalytics] = useState<{
    byCategory: Array<{ name: string; lost_count: number; found_count: number }>;
    confidenceTierBreakdown: Array<{ tier: string; count: number }>;
  } | null>(null);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<{ lostReports: Array<Record<string, unknown>>; foundReports: Array<Record<string, unknown>> }>({
    lostReports: [],
    foundReports: [],
  });
  const [disputes, setDisputes] = useState<Array<Record<string, unknown>>>([]);
  const [agents, setAgents] = useState<{ executions: Array<Record<string, unknown>>; workflowEvents: Array<Record<string, unknown>> }>({
    executions: [],
    workflowEvents: [],
  });
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Array<{ setting_key: string; setting_value: Record<string, unknown>; description: string }>>([]);

  // Manual match inputs
  const [manualLostId, setManualLostId] = useState('');
  const [manualFoundId, setManualFoundId] = useState('');
  const [manualNotes, setManualNotes] = useState('');

  // New category
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');

  const loadAll = () => {
    api.get('/admin/dashboard').then((r) => setDashboard(r.data.data)).catch(() => {});
    api.get('/admin/analytics').then((r) => setAnalytics(r.data.data)).catch(() => {});
    api.get('/admin/users').then((r) => setUsers(r.data.data.users)).catch(() => {});
    api.get('/admin/reports').then((r) => setReports(r.data.data)).catch(() => {});
    api.get('/admin/disputes').then((r) => setDisputes(r.data.data.disputes)).catch(() => {});
    api.get('/admin/agents').then((r) => setAgents(r.data.data)).catch(() => {});
    api.get('/admin/audit-logs').then((r) => setAuditLogs(r.data.data.logs)).catch(() => {});
    api.get('/admin/settings').then((r) => setSettings(r.data.data.settings)).catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleSuspend = async (userId: string, currentSuspended: boolean) => {
    try {
      await api.put(`/admin/users/${userId}/status`, {
        isSuspended: !currentSuspended,
        suspensionReason: !currentSuspended ? 'Suspended by administrator review' : null,
      });
      showToast(currentSuspended ? 'Account reactivated.' : 'Account suspended.', 'info');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const changeUserRole = async (userId: string, role: string) => {
    try {
      await api.put(`/admin/users/${userId}/role`, { role });
      showToast(`Role updated to ${role}.`, 'success');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const toggleFlagReport = async (type: 'lost' | 'found', id: string, currentFlag: boolean) => {
    try {
      await api.put(`/admin/reports/${type}/${id}/flag`, {
        isFlagged: !currentFlag,
        flagReason: !currentFlag ? 'Flagged for moderation review' : null,
      });
      showToast('Report moderation status updated.', 'info');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const createManualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/matches/manual', {
        lostReportId: manualLostId,
        foundReportId: manualFoundId,
        notes: manualNotes,
      });
      showToast('Manual match created and user notified!', 'success');
      setManualLostId('');
      setManualFoundId('');
      setManualNotes('');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const resolveDispute = async (id: string, status: string) => {
    try {
      await api.put(`/admin/disputes/${id}`, {
        status,
        resolutionNotes: `Marked ${status} by administrator ${user?.fullName}`,
      });
      showToast('Dispute updated.', 'success');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const updateProviderPref = async (preferredProvider: string) => {
    const existing = settings.find((s) => s.setting_key === 'ai_provider_config')?.setting_value || {};
    try {
      await api.put('/admin/settings/ai_provider_config', {
        value: { ...existing, preferredProvider },
      });
      showToast(`AI provider set to ${preferredProvider}.`, 'success');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/categories', { name: catName, slug: catSlug });
      showToast('Category added!', 'success');
      setCatName('');
      setCatSlug('');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Analytics', icon: BarChart3 },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'reports', label: 'Reports & Match', icon: Flag },
    { id: 'disputes', label: 'Disputes', icon: ShieldAlert },
    { id: 'agents', label: 'AI Agents', icon: Bot },
    { id: 'audit', label: 'Audit Logs', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings2 },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900">Admin Command Center</h1>
            <p className="text-sm text-slate-500">
              Platform governance, AI agent telemetry, verification moderation, and audit logs.
            </p>
          </div>
          <Link
            to="/verification"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Review Pending Verifications
          </Link>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'overview' && dashboard && (
          <div className="space-y-6">
            <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
              {[
                { label: 'Registered Users', val: dashboard.kpis.totalUsers },
                { label: 'Lost Reports', val: dashboard.kpis.totalLostReports },
                { label: 'Found Reports', val: dashboard.kpis.totalFoundReports },
                { label: 'Potential Matches', val: dashboard.kpis.totalMatches },
                { label: 'Successful Recoveries', val: dashboard.kpis.successfulRecoveries },
                { label: 'Pending Verifications', val: dashboard.kpis.pendingVerifications },
                { label: 'Open Disputes', val: dashboard.kpis.openDisputes },
                { label: 'AI Agent Runs', val: dashboard.aiStats.totalExecutions },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-medium text-slate-500">{k.label}</p>
                  <p className="mt-1 font-heading text-2xl font-bold text-slate-900">{k.val}</p>
                </div>
              ))}
            </div>

            {analytics && (
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h2 className="font-heading text-base font-semibold text-slate-900 mb-4">
                    Reports by Category
                  </h2>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.byCategory.slice(0, 8)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="lost_count" name="Lost" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="found_count" name="Found" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h2 className="font-heading text-base font-semibold text-slate-900 mb-4">
                    Match Confidence Tiers
                  </h2>
                  <div className="h-72">
                    {analytics.confidenceTierBreakdown.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-sm text-slate-400">
                        No matches scored yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={analytics.confidenceTierBreakdown}
                            dataKey="count"
                            nameKey="tier"
                            cx="50%"
                            cy="50%"
                            outerRadius={95}
                            label
                          >
                            {analytics.confidenceTierBreakdown.map((_, idx) => (
                              <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'users' && (
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const id = String(u.id);
                  const role = String(u.role);
                  const suspended = Boolean(u.is_suspended);
                  return (
                    <tr key={id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{String(u.full_name)}</p>
                        <p className="text-xs text-slate-500">{String(u.email)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{String(u.organization)}</td>
                      <td className="px-4 py-3">
                        {isSuperAdmin && id !== user?.id ? (
                          <select
                            value={role}
                            onChange={(e) => changeUserRole(id, e.target.value)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                          >
                            <option value="student">student</option>
                            <option value="finder">finder</option>
                            <option value="admin">admin</option>
                            <option value="super_admin">super_admin</option>
                          </select>
                        ) : (
                          <span className="text-xs font-semibold uppercase text-slate-700">{role}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${suspended ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          {suspended ? 'Suspended' : 'Active'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {id !== user?.id && (
                          <button
                            onClick={() => toggleSuspend(id, suspended)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
                          >
                            {suspended ? 'Reactivate' : 'Suspend'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-6">
            <form onSubmit={createManualMatch} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="font-heading text-base font-semibold text-slate-900">Create Manual Admin Match</h2>
              <div className="grid sm:grid-cols-3 gap-3">
                <select value={manualLostId} onChange={(e) => setManualLostId(e.target.value)} required className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option value="">Select Lost Report...</option>
                  {reports.lostReports.map((r) => (
                    <option key={String(r.id)} value={String(r.id)}>
                      {String(r.report_code)} — {String(r.item_name)}
                    </option>
                  ))}
                </select>
                <select value={manualFoundId} onChange={(e) => setManualFoundId(e.target.value)} required className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option value="">Select Found Report...</option>
                  {reports.foundReports.map((r) => (
                    <option key={String(r.id)} value={String(r.id)}>
                      {String(r.report_code)} — {String(r.item_name)}
                    </option>
                  ))}
                </select>
                <input
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  placeholder="Optional admin note..."
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">
                Link Reports Manually
              </button>
            </form>

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-heading text-sm font-semibold text-slate-900">Lost Reports ({reports.lostReports.length})</h3>
                {reports.lostReports.map((r) => (
                  <div key={String(r.id)} className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{String(r.item_name)} ({String(r.report_code)})</p>
                      <p className="text-slate-500">{String(r.reporter_name)} · {String(r.last_known_location)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={String(r.status)} />
                      <button
                        onClick={() => toggleFlagReport('lost', String(r.id), Boolean(r.is_flagged))}
                        className={`rounded px-2 py-1 border ${r.is_flagged ? 'bg-rose-50 border-rose-200 text-rose-700' : 'border-slate-200 text-slate-600'}`}
                      >
                        {r.is_flagged ? 'Flagged' : 'Flag'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-heading text-sm font-semibold text-slate-900">Found Reports ({reports.foundReports.length})</h3>
                {reports.foundReports.map((r) => (
                  <div key={String(r.id)} className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{String(r.item_name)} ({String(r.report_code)})</p>
                      <p className="text-slate-500">{String(r.reporter_name)} · {String(r.found_location)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={String(r.status)} />
                      <button
                        onClick={() => toggleFlagReport('found', String(r.id), Boolean(r.is_flagged))}
                        className={`rounded px-2 py-1 border ${r.is_flagged ? 'bg-rose-50 border-rose-200 text-rose-700' : 'border-slate-200 text-slate-600'}`}
                      >
                        {r.is_flagged ? 'Flagged' : 'Flag'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'disputes' && (
          <div className="space-y-3">
            {disputes.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No disputes reported.
              </div>
            ) : (
              disputes.map((d) => (
                <div key={String(d.id)} className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 text-sm">{String(d.reason)}</span>
                      <StatusBadge status={String(d.status)} />
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{String(d.description)}</p>
                    <p className="text-[11px] text-slate-400 mt-1">Raised by {String(d.raised_by_name)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => resolveDispute(String(d.id), 'RESOLVED_CLAIMANT')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                      Resolve Claimant
                    </button>
                    <button onClick={() => resolveDispute(String(d.id), 'RESOLVED_FINDER')} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
                      Resolve Finder
                    </button>
                    <button onClick={() => resolveDispute(String(d.id), 'DISMISSED')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium">
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'agents' && (
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Agent</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Fallback</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agents.executions.map((ex) => (
                  <tr key={String(ex.id)}>
                    <td className="px-4 py-3 font-semibold text-slate-900 flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5 text-indigo-600" />
                      {String(ex.agent_name)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{String(ex.trigger_entity_type)}</td>
                    <td className="px-4 py-3 text-slate-700">{String(ex.provider_used || '—')}</td>
                    <td className="px-4 py-3">{ex.fallback_used ? 'Yes (Non-AI)' : 'No'}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium uppercase">{String(ex.status)}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{ex.duration_ms ? `${ex.duration_ms} ms` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'audit' && (
          <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Resource</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={String(log.id)}>
                    <td className="px-4 py-3 text-slate-500">{new Date(String(log.created_at)).toLocaleString()}</td>
                    <td className="px-4 py-3">{String(log.actor_name || log.actor_email || 'System')} ({String(log.actor_role || 'system')})</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{String(log.action)}</td>
                    <td className="px-4 py-3 text-slate-600">{String(log.resource_type)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-heading text-base font-semibold text-slate-900">AI Provider Configuration</h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? 'Select the active AI provider mode. Keys are configured safely via server environment variables.'
                  : 'Read-only view. Super Admin role is required to modify system-wide AI provider settings.'}
              </p>
              <div className="flex flex-wrap gap-2">
                {['auto', 'gemini', 'openai', 'fallback'].map((mode) => {
                  const current = String(
                    settings.find((s) => s.setting_key === 'ai_provider_config')?.setting_value?.preferredProvider || 'auto'
                  );
                  return (
                    <button
                      key={mode}
                      disabled={!isSuperAdmin}
                      onClick={() => updateProviderPref(mode)}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold border ${
                        current === mode
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      } disabled:opacity-60`}
                    >
                      {mode.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={addCategory} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="font-heading text-base font-semibold text-slate-900 flex items-center gap-2">
                <FolderPlus className="h-4 w-4 text-indigo-600" />
                Add Item Category
              </h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category name (e.g., Musical Instruments)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <input required value={catSlug} onChange={(e) => setCatSlug(e.target.value)} placeholder="Slug (e.g., musical-instruments)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white">
                Create Category
              </button>
            </form>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
