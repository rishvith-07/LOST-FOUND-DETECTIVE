import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, PlusCircle, Search, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { Category, LostReport } from '../types';

export function LostItemsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<LostReport[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams({ mine: 'true', page: String(page), limit: '9', sort });
    if (search.trim()) params.set('search', search.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (status) params.set('status', status);

    api
      .get(`/lost?${params.toString()}`)
      .then((res) => {
        setItems(res.data.data.items);
        setTotalPages(Math.max(1, res.data.data.pagination.totalPages));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    api.get('/categories').then((res) => setCategories(res.data.data.categories)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [search, categoryId, status, sort, page]);

  const publishDraft = async (id: string) => {
    try {
      await api.put(`/lost/${id}`, { isDraft: false, status: 'LOST_REPORTED' });
      showToast('Draft published and sent to AI Matching Agent!', 'success');
      load();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const withdrawReport = async (id: string) => {
    try {
      await api.put(`/lost/${id}`, { status: 'WITHDRAWN' });
      showToast('Report withdrawn.', 'info');
      load();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const deleteReport = async (id: string) => {
    try {
      await api.delete(`/lost/${id}`);
      showToast('Report deleted.', 'info');
      load();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900">My Lost Reports</h1>
            <p className="text-sm text-slate-500">Track submitted items, publish drafts, and inspect AI image analysis.</p>
          </div>
          <Link
            to="/report-lost"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <PlusCircle className="h-4 w-4" />
            New Lost Report
          </Link>
        </div>

        {/* Filters */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 bg-white p-4 rounded-2xl border border-slate-200">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name, code, location..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="LOST_REPORTED">Lost Reported</option>
            <option value="POTENTIAL_MATCH">Potential Match</option>
            <option value="VERIFICATION_PENDING">Verification Pending</option>
            <option value="RECOVERED">Recovered</option>
            <option value="CLOSED">Closed</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="recent">Most Recent</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => <div key={n} className="h-60 rounded-2xl border border-slate-200 bg-white animate-pulse" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No lost reports found"
            description="Report a lost item so our AI Matching Agent can scan incoming found items automatically."
            action={
              <Link to="/report-lost" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
                Report Lost Item
              </Link>
            }
          />
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <div key={item.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                  {item.images[0] && (
                    <img src={item.images[0].publicUrl} alt={item.itemName} className="h-40 w-full object-cover bg-slate-100" />
                  )}
                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-mono text-slate-500">{item.reportCode}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <h2 className="font-heading text-base font-semibold text-slate-900">{item.itemName}</h2>
                    <p className="text-xs text-indigo-600 font-medium mt-0.5">
                      {item.categoryName} · {item.color}{item.brand ? ` · ${item.brand}` : ''}
                    </p>
                    <p className="mt-2 text-sm text-slate-600 line-clamp-2 flex-1">{item.description}</p>

                    {item.images[0]?.analysis && (
                      <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {item.images[0].analysis.aiProcessed ? 'AI Vision:' : 'Fallback Analysis:'}
                        </span>{' '}
                        {item.images[0].analysis.detectedItemType} ({item.images[0].analysis.primaryColor})
                      </div>
                    )}

                    <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                      <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {item.lastKnownLocation}</div>
                      <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> Lost {item.dateLost.slice(0, 10)}</div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      {item.isDraft && (
                        <button onClick={() => publishDraft(item.id)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
                          Publish Report
                        </button>
                      )}
                      {!['RECOVERED', 'CLOSED', 'WITHDRAWN'].includes(item.status) && (
                        <button onClick={() => withdrawReport(item.id)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          Withdraw
                        </button>
                      )}
                      <button onClick={() => deleteReport(item.id)} className="ml-auto rounded-lg p-1.5 text-rose-600 hover:bg-rose-50" aria-label="Delete report">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex justify-center gap-2 pt-2">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40">
                  Previous
                </button>
                <span className="px-3 py-1.5 text-sm text-slate-600">Page {page} of {totalPages}</span>
                <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40">
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
