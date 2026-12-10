import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, KeyRound, Trash2, User } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { EmptyState } from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { NotificationItem } from '../types';

export function NotificationsPage() {
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = () => {
    api
      .get('/notifications?limit=40')
      .then((res) => {
        setNotifications(res.data.data.notifications);
        setUnreadCount(res.data.data.unreadCount);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    await api.put(`/notifications/${id}/read`);
    load();
  };

  const markAllRead = async () => {
    await api.put('/notifications/read-all');
    showToast('All notifications marked as read.', 'success');
    load();
  };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Bell className="h-6 w-6 text-indigo-600" />
              Notification Center
            </h1>
            <p className="text-sm text-slate-500">{unreadCount} unread notification(s)</p>
          </div>
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <CheckCheck className="h-4 w-4" />
              Mark All Read
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <EmptyState title="No notifications yet" description="Matches, verification updates, and handover alerts will appear here." />
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 flex items-start justify-between gap-4 ${
                  n.isRead ? 'border-slate-200 bg-white' : 'border-indigo-200 bg-indigo-50/40'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                    {!n.isRead && <span className="h-2 w-2 rounded-full bg-indigo-600" />}
                  </div>
                  <p className="text-sm text-slate-600 mt-1">{n.message}</p>
                  <p className="text-xs text-slate-400 mt-1.5">
                    {new Date(n.createdAt).toLocaleString()} · Channel: {n.deliveryChannel}
                  </p>
                </div>
                {!n.isRead && (
                  <button
                    onClick={() => markRead(n.id)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shrink-0 hover:bg-slate-50"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export function ProfileSettingsPage() {
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [organization, setOrganization] = useState(user?.organization || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [bio, setBio] = useState(user?.bio || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [prefs, setPrefs] = useState({
    inAppEnabled: true,
    emailEnabled: true,
    notifyOnMatch: true,
    notifyOnVerification: true,
    notifyOnHandover: true,
  });

  useEffect(() => {
    api.get('/notifications/preferences').then((res) => setPrefs(res.data.data.preferences)).catch(() => {});
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/auth/profile', { fullName, phone, organization, department, bio });
      await refreshUser();
      showToast('Profile updated successfully.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/auth/change-password', { currentPassword, newPassword, confirmPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated successfully.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const savePrefs = async () => {
    try {
      await api.put('/notifications/preferences', prefs);
      showToast('Notification preferences saved.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm('Are you sure? This will anonymize and deactivate your account.')) return;
    try {
      await api.delete('/auth/account');
      await logout();
      showToast('Account deleted.', 'info');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <h1 className="font-heading text-2xl font-bold text-slate-900">Profile &amp; Settings</h1>

        <form onSubmit={saveProfile} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-heading text-base font-semibold text-slate-900 flex items-center gap-2">
            <User className="h-4 w-4 text-indigo-600" />
            Account Information
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Organization</label>
              <input value={organization} onChange={(e) => setOrganization(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <input value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Bio</label>
            <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
            Save Profile
          </button>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="font-heading text-base font-semibold text-slate-900">Notification Preferences</h2>
          {[
            { key: 'inAppEnabled', label: 'In-app notifications' },
            { key: 'emailEnabled', label: 'Email notifications (when SMTP configured)' },
            { key: 'notifyOnMatch', label: 'Alert me on new potential matches' },
            { key: 'notifyOnVerification', label: 'Alert me on verification requests & updates' },
            { key: 'notifyOnHandover', label: 'Alert me on handover & recovery updates' },
          ].map((item) => (
            <label key={item.key} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(prefs[item.key as keyof typeof prefs])}
                onChange={(e) => setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                className="h-4 w-4 rounded text-indigo-600"
              />
              {item.label}
            </label>
          ))}
          <button onClick={savePrefs} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Save Preferences
          </button>
        </div>

        <form onSubmit={changePassword} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="font-heading text-base font-semibold text-slate-900 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            Change Password
          </h2>
          <div className="grid sm:grid-cols-3 gap-3">
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Current password" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
            Update Password
          </button>
        </form>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-heading text-base font-semibold text-rose-900">Delete Account</h2>
            <p className="text-xs text-rose-700">Permanently deactivate your account and anonymize personal details.</p>
          </div>
          <button onClick={deleteAccount} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
            <Trash2 className="h-4 w-4" />
            Delete Account
          </button>
        </div>
      </div>
    </DashboardLayout>
  );
}
