import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { PotentialMatch } from '../types';

export function MatchCenterPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [matches, setMatches] = useState<PotentialMatch[]>([]);
  const [tierFilter, setTierFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMatches = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (tierFilter) params.set('confidenceTier', tierFilter);
    api
      .get(`/matches?${params.toString()}`)
      .then((res) => setMatches(res.data.data.matches))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMatches();
  }, [tierFilter]);

  const startVerification = async (matchId: string) => {
    try {
      await api.post(`/verification/${matchId}/start`);
      showToast('Ownership verification questions generated!', 'success');
      navigate(`/verification?matchId=${matchId}`);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const rejectMatch = async (matchId: string) => {
    try {
      await api.post(`/matches/${matchId}/review`, {
        decision: 'reject_match',
        notes: 'Rejected as non-matching by participant.',
      });
      showToast('Match marked as rejected.', 'info');
      loadMatches();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-indigo-600" />
              AI Match Center
            </h1>
            <p className="text-sm text-slate-500">
              Weighted similarity breakdown across image, semantic text, category, color, location, and timeline.
            </p>
          </div>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Confidence Tiers</option>
            <option value="HIGH_POTENTIAL_MATCH">High Potential (85–100%)</option>
            <option value="POSSIBLE_MATCH">Possible Match (65–84%)</option>
            <option value="WEAK_MATCH">Weak Match (40–64%)</option>
          </select>
        </div>

        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => <div key={n} className="h-56 rounded-2xl border border-slate-200 bg-white animate-pulse" />)}
          </div>
        ) : matches.length === 0 ? (
          <EmptyState
            title="No potential matches yet"
            description="When a lost report and found report share compatible attributes, our Matching Agent will rank them here."
          />
        ) : (
          <div className="space-y-6">
            {matches.map((m) => {
              const factorBars = [
                { label: 'Image Similarity', val: m.scores.imageSimilarity },
                { label: 'Description', val: m.scores.descriptionSimilarity },
                { label: 'Category', val: m.scores.categorySimilarity },
                { label: 'Color', val: m.scores.colorSimilarity },
                { label: 'Location', val: m.scores.locationProximity },
                { label: 'Date Timeline', val: m.scores.dateProximity },
                { label: 'Brand & Features', val: m.scores.brandFeatureSimilarity },
              ];

              return (
                <div key={m.id} className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-indigo-600 px-3.5 py-2 text-center text-white">
                        <span className="text-lg font-bold leading-none block">{Math.round(m.overallScore)}%</span>
                        <span className="text-[10px] uppercase tracking-wider opacity-85">Match Score</span>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={m.confidenceTier} />
                          <StatusBadge status={m.status} />
                        </div>
                        <p className="text-xs text-slate-500 mt-1">{m.categoryName} · Source: {m.matchSource.replace('_', ' ')}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {m.viewerRoleInMatch === 'claimant' && m.status === 'POTENTIAL_MATCH' && (
                        <button
                          onClick={() => startVerification(m.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          Verify Ownership
                        </button>
                      )}
                      {['VERIFICATION_PENDING', 'VERIFICATION_IN_PROGRESS', 'ADMIN_REVIEW_REQUIRED'].includes(m.status) && (
                        <button
                          onClick={() => navigate(`/verification?matchId=${m.id}`)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
                        >
                          Open Verification
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      )}
                      {['VERIFICATION_APPROVED', 'HANDOVER_PENDING', 'RECOVERED'].includes(m.status) && (
                        <button
                          onClick={() => navigate('/recovery')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                        >
                          Recovery Center
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      )}
                      {!['REJECTED', 'RECOVERED', 'CLOSED'].includes(m.status) && (
                        <button
                          onClick={() => rejectMatch(m.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <XCircle className="h-4 w-4 text-rose-500" />
                          Not My Item
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Side-by-side comparison */}
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-amber-200/70 bg-amber-50/30 p-4 flex gap-4">
                      {m.lostReport.images[0] && (
                        <img src={m.lostReport.images[0].publicUrl} alt={m.lostReport.itemName} className="h-20 w-20 rounded-lg object-cover shrink-0 border border-slate-200" />
                      )}
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                          Lost Report · {m.lostReport.reportCode}
                        </span>
                        <h3 className="font-semibold text-slate-900 text-sm mt-0.5">{m.lostReport.itemName}</h3>
                        <p className="text-xs text-slate-600 mt-1">{m.lostReport.color}{m.lostReport.brand ? ` · ${m.lostReport.brand}` : ''}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{m.lostReport.location} ({m.lostReport.dateLost.slice(0, 10)})</p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-sky-200/70 bg-sky-50/30 p-4 flex gap-4">
                      {m.foundReport.images[0] && (
                        <img src={m.foundReport.images[0].publicUrl} alt={m.foundReport.itemName} className="h-20 w-20 rounded-lg object-cover shrink-0 border border-slate-200" />
                      )}
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                          Found Report · {m.foundReport.reportCode}
                        </span>
                        <h3 className="font-semibold text-slate-900 text-sm mt-0.5">{m.foundReport.itemName}</h3>
                        <p className="text-xs text-slate-600 mt-1">{m.foundReport.color}{m.foundReport.brand ? ` · ${m.foundReport.brand}` : ''}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{m.foundReport.location} ({m.foundReport.dateFound.slice(0, 10)})</p>
                      </div>
                    </div>
                  </div>

                  {/* Similarity Breakdown */}
                  <div className="rounded-xl bg-slate-50 p-4 space-y-3">
                    <p className="text-xs text-slate-700">{m.explanation}</p>
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                      {factorBars.map((fb) => (
                        <div key={fb.label}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-slate-600">{fb.label}</span>
                            <span className="font-semibold text-slate-900">{Math.round(fb.val)}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${Math.min(100, Math.round(fb.val))}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
