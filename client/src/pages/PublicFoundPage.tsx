import { useEffect, useState } from 'react';
import { Calendar, MapPin, Search, Shield } from 'lucide-react';
import { PublicNavbar } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import { api } from '../services/api';
import type { Category, FoundReport } from '../types';

export function PublicFoundPage() {
  const [items, setItems] = useState<FoundReport[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/categories').then((res) => setCategories(res.data.data.categories)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (categoryId) params.set('categoryId', categoryId);

    api
      .get(`/found?${params.toString()}`)
      .then((res) => setItems(res.data.data.items))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [search, categoryId]);

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicNavbar />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-slate-900">Public Found Item Listings</h1>
            <p className="mt-1 text-sm text-slate-600 flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-emerald-600" />
              Sensitive serial numbers, private marks, and custody locker IDs are automatically hidden.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, color, location..."
                className="w-full sm:w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 rounded-2xl border border-slate-200 bg-white animate-pulse p-5" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No found items match your filter"
            description="Try clearing your search filter or report your lost item so our AI Matching Agent notifies you automatically."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                {item.images[0] ? (
                  <img
                    src={item.images[0].publicUrl}
                    alt={item.itemName}
                    className="h-44 w-full object-cover bg-slate-100"
                  />
                ) : (
                  <div className="h-44 w-full bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                    No photograph uploaded
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-mono text-slate-500">{item.reportCode}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <h2 className="font-heading text-base font-semibold text-slate-900">{item.itemName}</h2>
                  <p className="mt-1 text-xs text-indigo-600 font-medium">
                    {item.categoryName} · {item.color}{item.brand ? ` · ${item.brand}` : ''}
                  </p>
                  <p className="mt-2 text-sm text-slate-600 line-clamp-2 flex-1">{item.description}</p>
                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" />
                      {item.foundLocation}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      Found on {item.dateFound.slice(0, 10)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
