import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Calendar, MapPin, PackageCheck, Search } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { api } from '../services/api';
import type { Category, FoundReport } from '../types';

export function FoundItemsPage() {
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState<FoundReport[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [categoryId, setCategoryId] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/categories').then((res) => setCategories(res.data.data.categories)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '9', sort });
    if (mineOnly) params.set('mine', 'true');
    if (search.trim()) params.set('search', search.trim());
    if (categoryId) params.set('categoryId', categoryId);

    api
      .get(`/found?${params.toString()}`)
      .then((res) => {
        setItems(res.data.data.items);
        setTotalPages(Math.max(1, res.data.data.pagination.totalPages));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [search, categoryId, mineOnly, sort, page]);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900">Found Item Listings</h1>
            <p className="text-sm text-slate-500">
              Browse found belongings across campus. Sensitive verification details are protected.
            </p>
          </div>
          <Link
            to="/report-found"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <PackageCheck className="h-4 w-4" />
            Submit Found Item
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 bg-white p-4 rounded-2xl border border-slate-200 items-center">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name, color, brand..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>
          <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="recent">Most Recent</option>
            <option value="oldest">Oldest First</option>
          </select>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer px-2">
            <input type="checkbox" checked={mineOnly} onChange={(e) => { setMineOnly(e.target.checked); setPage(1); }} className="h-4 w-4 rounded text-indigo-600" />
            My Found Submissions Only
          </label>
        </div>

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => <div key={n} className="h-60 rounded-2xl border border-slate-200 bg-white animate-pulse" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No found items match"
            description="Adjust your filters or submit a found item report if you discovered a lost belonging."
          />
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <div key={item.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                  {item.images[0] ? (
                    <img src={item.images[0].publicUrl} alt={item.itemName} className="h-40 w-full object-cover bg-slate-100" />
                  ) : (
                    <div className="h-40 w-full bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                      No photo uploaded
                    </div>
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
                    <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                      <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {item.foundLocation}</div>
                      <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> Found {item.dateFound.slice(0, 10)}</div>
                      <p className="text-[11px] text-slate-400">Custody: {item.custodyLocation}</p>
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
