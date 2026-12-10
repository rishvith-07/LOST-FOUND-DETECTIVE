import React, { useEffect, useState } from 'react';
import { AlertOctagon, CheckCircle2, Clock, Handshake, Send } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { RecoveryRequestItem } from '../types';

export function RecoveryCenterPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [recoveries, setRecoveries] = useState<RecoveryRequestItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<{
    recovery: RecoveryRequestItem;
    history: Array<{ id: string; previous_status: string | null; new_status: string; notes: string; created_at: string }>;
    messages: Array<{ id: string; senderUserId: string; senderDisplayName: string; messageText: string; createdAt: string }>;
  } | null>(null);
  const [handoverLocation, setHandoverLocation] = useState('');
  const [messageText, setMessageText] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeDesc, setDisputeDesc] = useState('');
  const [showDispute, setShowDispute] = useState(false);

  const loadList = () => {
    api
      .get('/recovery')
      .then((res) => {
        const list: RecoveryRequestItem[] = res.data.data.recoveries;
        setRecoveries(list);
        if (!selectedId && list.length > 0) setSelectedId(list[0].id);
      })
      .catch(() => {});
  };

  const loadDetail = (id: string) => {
    if (!id) return;
    api
      .get(`/recovery/${id}`)
      .then((res) => {
        setDetail(res.data.data);
        setHandoverLocation(res.data.data.recovery.handoverLocation || res.data.data.recovery.custodyLocation || '');
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId]);

  const scheduleHandover = async () => {
    if (!selectedId) return;
    try {
      await api.put(`/recovery/${selectedId}/status`, {
        status: 'HANDOVER_PENDING',
        handoverLocation,
        notes: `Handover arranged at ${handoverLocation}`,
      });
      showToast('Handover scheduled!', 'success');
      loadList();
      loadDetail(selectedId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const confirmHandover = async () => {
    if (!selectedId) return;
    try {
      const res = await api.post(`/recovery/${selectedId}/confirm`);
      showToast(
        res.data.data.bothConfirmed
          ? 'Both parties confirmed! Item marked as RECOVERED.'
          : 'Your handover confirmation has been recorded.',
        'success'
      );
      loadList();
      loadDetail(selectedId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const closeReport = async () => {
    if (!selectedId) return;
    try {
      await api.put(`/recovery/${selectedId}/status`, {
        status: 'CLOSED',
        notes: 'Recovery completed and case closed.',
      });
      showToast('Recovery case closed.', 'success');
      loadList();
      loadDetail(selectedId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !messageText.trim()) return;
    try {
      await api.post(`/recovery/${selectedId}/messages`, { messageText });
      setMessageText('');
      loadDetail(selectedId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const submitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await api.post(`/recovery/${selectedId}/dispute`, {
        reason: disputeReason,
        description: disputeDesc,
      });
      showToast('Dispute filed and escalated to administration.', 'info');
      setShowDispute(false);
      loadList();
      loadDetail(selectedId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Handshake className="h-6 w-6 text-emerald-600" />
            Recovery &amp; Handover Center
          </h1>
          <p className="text-sm text-slate-500">
            Coordinate secure handover, communicate with the other party, and confirm final recovery.
          </p>
        </div>

        {recoveries.length === 0 ? (
          <EmptyState
            title="No active recovery workflows"
            description="Recovery requests appear here once a match initiates ownership verification."
          />
        ) : (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="space-y-2.5">
              {recoveries.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full text-left rounded-xl border p-3.5 ${
                    selectedId === r.id ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{r.lostItemName}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{r.lostCode} ↔ {r.foundCode}</p>
                </button>
              ))}
            </div>

            {detail && (
              <div className="lg:col-span-2 space-y-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="font-heading text-lg font-semibold text-slate-900">
                        {detail.recovery.lostItemName}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Claimant: {detail.recovery.claimantName} · Finder: {detail.recovery.finderDisplayName}
                      </p>
                    </div>
                    <StatusBadge status={detail.recovery.status} />
                  </div>

                  {/* Dual Confirmation Status */}
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className={`rounded-xl border p-3 text-xs ${detail.recovery.claimantConfirmed ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                      Claimant Receipt Confirmed: <strong>{detail.recovery.claimantConfirmed ? 'Yes' : 'Pending'}</strong>
                    </div>
                    <div className={`rounded-xl border p-3 text-xs ${detail.recovery.finderConfirmed ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                      Finder / Custody Handover Confirmed: <strong>{detail.recovery.finderConfirmed ? 'Yes' : 'Pending'}</strong>
                    </div>
                  </div>

                  {/* Handover actions */}
                  {detail.recovery.status === 'VERIFICATION_APPROVED' && (
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      <input
                        value={handoverLocation}
                        onChange={(e) => setHandoverLocation(e.target.value)}
                        placeholder="Handover desk / campus location"
                        className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button
                        onClick={scheduleHandover}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                      >
                        Schedule Handover
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {['VERIFICATION_APPROVED', 'HANDOVER_PENDING'].includes(detail.recovery.status) && (
                      <button
                        onClick={confirmHandover}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Confirm Handover
                      </button>
                    )}

                    {detail.recovery.status === 'RECOVERED' && (
                      <button
                        onClick={closeReport}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                      >
                        Close Completed Case
                      </button>
                    )}

                    {!['CLOSED', 'REJECTED', 'DISPUTED'].includes(detail.recovery.status) && (
                      <button
                        onClick={() => setShowDispute(!showDispute)}
                        className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <AlertOctagon className="h-4 w-4" />
                        Report Dispute
                      </button>
                    )}
                  </div>

                  {showDispute && (
                    <form onSubmit={submitDispute} className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3">
                      <input
                        required
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder="Dispute reason summary..."
                        className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm"
                      />
                      <textarea
                        required
                        rows={2}
                        value={disputeDesc}
                        onChange={(e) => setDisputeDesc(e.target.value)}
                        placeholder="Describe the issue for campus administrators..."
                        className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm"
                      />
                      <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
                        Submit Dispute
                      </button>
                    </form>
                  )}
                </div>

                {/* Secure Messaging */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                  <h3 className="font-heading text-base font-semibold text-slate-900">Secure Handover Coordination Chat</h3>
                  <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
                    {detail.messages.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">No messages yet. Opens after verification approval.</p>
                    ) : (
                      detail.messages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-xl p-3 text-sm ${
                            m.senderUserId === user?.id ? 'bg-indigo-50 border border-indigo-100 ml-8' : 'bg-slate-50 border border-slate-200 mr-8'
                          }`}
                        >
                          <p className="text-[11px] font-semibold text-slate-500 mb-0.5">{m.senderDisplayName}</p>
                          <p className="text-slate-800">{m.messageText}</p>
                        </div>
                      ))
                    )}
                  </div>

                  {['VERIFICATION_APPROVED', 'HANDOVER_PENDING', 'RECOVERED'].includes(detail.recovery.status) && (
                    <form onSubmit={sendMessage} className="flex gap-2">
                      <input
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        placeholder="Coordinate pickup time or campus desk..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
                        <Send className="h-4 w-4" />
                        Send
                      </button>
                    </form>
                  )}
                </div>

                {/* Audit Trail */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="font-heading text-base font-semibold text-slate-900 mb-3 flex items-center gap-2">
                    <Clock className="h-4 w-4 text-slate-500" />
                    Status Audit Trail
                  </h3>
                  <div className="space-y-2.5">
                    {detail.history.map((h) => (
                      <div key={h.id} className="flex items-start justify-between gap-4 text-xs border-b border-slate-100 pb-2">
                        <div>
                          <span className="font-semibold text-slate-800">{h.new_status.replaceAll('_', ' ')}</span>
                          <p className="text-slate-500">{h.notes}</p>
                        </div>
                        <span className="text-slate-400 shrink-0">{new Date(h.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
