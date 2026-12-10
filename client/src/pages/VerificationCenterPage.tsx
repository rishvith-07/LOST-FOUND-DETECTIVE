import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { PotentialMatch, VerificationQuestion } from '../types';

export function VerificationCenterPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [matches, setMatches] = useState<PotentialMatch[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState(params.get('matchId') || '');
  const [questions, setQuestions] = useState<VerificationQuestion[]>([]);
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [matchStatus, setMatchStatus] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  useEffect(() => {
    api
      .get('/matches')
      .then((res) => {
        const list: PotentialMatch[] = res.data.data.matches;
        setMatches(list);
        if (!selectedMatchId && list.length > 0) {
          setSelectedMatchId(list[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const loadQuestions = (matchId: string) => {
    if (!matchId) return;
    api
      .get(`/verification/${matchId}/questions`)
      .then((res) => {
        setQuestions(res.data.data.questions);
        setAttemptsUsed(res.data.data.attemptsUsed);
        setMaxAttempts(res.data.data.maxAttempts);
        setMatchStatus(res.data.data.matchStatus);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadQuestions(selectedMatchId);
  }, [selectedMatchId]);

  const handleStart = async () => {
    if (!selectedMatchId) return;
    setSubmitting(true);
    try {
      await api.post(`/verification/${selectedMatchId}/start`);
      showToast('Verification questions generated!', 'success');
      loadQuestions(selectedMatchId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAnswers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatchId) return;
    const answers = questions.map((q) => ({
      questionId: q.id,
      answerText: (answersMap[q.id] || '').trim(),
    }));
    if (answers.some((a) => !a.answerText)) {
      showToast('Please answer all verification questions.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post(`/verification/${selectedMatchId}/answers`, { answers });
      const status = res.data.data.status;
      showToast(res.data.data.message, status === 'VERIFICATION_APPROVED' ? 'success' : 'info');
      loadQuestions(selectedMatchId);
      if (status === 'VERIFICATION_APPROVED') {
        navigate('/recovery');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminDecision = async (decision: 'APPROVE' | 'REJECT') => {
    if (!selectedMatchId || adminNotes.trim().length < 3) {
      showToast('Enter admin review notes (at least 3 characters).', 'error');
      return;
    }
    try {
      await api.post(`/verification/${selectedMatchId}/admin-decision`, {
        decision,
        notes: adminNotes,
      });
      showToast(`Verification ${decision.toLowerCase()}d by admin.`, 'success');
      loadQuestions(selectedMatchId);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const activeMatch = matches.find((m) => m.id === selectedMatchId);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-indigo-600" />
            Ownership Verification Center
          </h1>
          <p className="text-sm text-slate-500">
            Answer challenge questions based on undisclosed item attributes. Maximum {maxAttempts} attempts allowed.
          </p>
        </div>

        {matches.length === 0 ? (
          <EmptyState
            title="No matches requiring verification"
            description="Once our Matching Agent detects a potential match for your report, you can verify ownership here."
          />
        ) : (
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Your Match Cases</p>
              {matches.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSelectedMatchId(m.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
                    selectedMatchId === m.id
                      ? 'border-indigo-500 bg-indigo-50/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">{m.lostReport.itemName}</span>
                    <span className="text-xs font-bold text-indigo-600">{Math.round(m.overallScore)}%</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-xs text-slate-500">{m.foundReport.reportCode}</span>
                    <StatusBadge status={m.status} />
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              {activeMatch && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="font-heading text-lg font-semibold text-slate-900">
                        {activeMatch.lostReport.itemName} ↔ {activeMatch.foundReport.itemName}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Attempts used: {attemptsUsed} / {maxAttempts}
                      </p>
                    </div>
                    <StatusBadge status={matchStatus || activeMatch.status} />
                  </div>

                  {matchStatus === 'VERIFICATION_APPROVED' && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 text-sm text-emerald-900">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                        <span>Ownership verified! Proceed to the Recovery Center to coordinate handover.</span>
                      </div>
                      <button
                        onClick={() => navigate('/recovery')}
                        className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shrink-0"
                      >
                        Go to Recovery
                      </button>
                    </div>
                  )}

                  {matchStatus === 'ADMIN_REVIEW_REQUIRED' && (
                    <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 flex items-start gap-2.5 text-sm text-orange-900">
                      <AlertTriangle className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Administrator Review Required</p>
                        <p className="text-xs mt-0.5">
                          An administrator will review your responses against the hidden item custody record before authorizing handover.
                        </p>
                      </div>
                    </div>
                  )}

                  {questions.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                      <Lock className="h-8 w-8 text-slate-400 mx-auto" />
                      <p className="text-sm text-slate-600">
                        Verification questions have not been generated for this match yet.
                      </p>
                      {(activeMatch.viewerRoleInMatch === 'claimant' || isAdmin) && (
                        <button
                          onClick={handleStart}
                          disabled={submitting}
                          className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                        >
                          {submitting ? 'Generating Questions...' : 'Start Ownership Verification'}
                        </button>
                      )}
                    </div>
                  ) : activeMatch.viewerRoleInMatch === 'finder' && !isAdmin ? (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-600">
                      Verification is currently handled between the claimant and our Verification Agent / Campus Administration.
                      You will be notified once ownership is confirmed.
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitAnswers} className="space-y-4">
                      {questions.map((q) => (
                        <div key={q.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                          <label className="block text-sm font-medium text-slate-900">
                            Q{q.questionOrder}. {q.questionText}
                          </label>
                          {isAdmin && q.expectedAnswerSummary && (
                            <p className="text-xs text-indigo-700 bg-indigo-50 rounded px-2.5 py-1">
                              <strong>Admin Expected Baseline:</strong> {q.expectedAnswerSummary}
                            </p>
                          )}
                          {!['VERIFICATION_APPROVED', 'RECOVERED', 'CLOSED', 'REJECTED'].includes(matchStatus) &&
                            activeMatch.viewerRoleInMatch === 'claimant' && (
                              <textarea
                                rows={2}
                                value={answersMap[q.id] || ''}
                                onChange={(e) => setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                placeholder="Enter specific details only the owner would know..."
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              />
                            )}
                        </div>
                      ))}

                      {activeMatch.viewerRoleInMatch === 'claimant' &&
                        !['VERIFICATION_APPROVED', 'RECOVERED', 'CLOSED', 'REJECTED'].includes(matchStatus) &&
                        attemptsUsed < maxAttempts && (
                          <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                          >
                            {submitting ? 'Evaluating Answers...' : 'Submit Verification Answers'}
                          </button>
                        )}
                    </form>
                  )}

                  {isAdmin && (
                    <div className="border-t border-slate-200 pt-4 space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Administrator Verification Decision
                      </p>
                      <input
                        value={adminNotes}
                        onChange={(e) => setAdminNotes(e.target.value)}
                        placeholder="Enter audit decision rationale..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                      <div className="flex gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleAdminDecision('APPROVE')}
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Approve Ownership
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminDecision('REJECT')}
                          className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Reject Claim
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
