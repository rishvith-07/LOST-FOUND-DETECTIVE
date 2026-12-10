import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ImagePlus, ShieldAlert, Sparkles, X } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { Category } from '../types';

const foundSchema = z.object({
  categoryId: z.string().uuid('Please select a category'),
  itemName: z.string().min(2, 'Item name or estimated type is required'),
  description: z.string().min(10, 'Provide at least 10 characters'),
  brand: z.string().optional(),
  color: z.string().min(2, 'Color is required'),
  dateFound: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  timeFound: z.string().optional(),
  foundLocation: z.string().min(2, 'Found location is required'),
  buildingBlock: z.string().optional(),
  custodyLocation: z.string().min(2, 'Current custody location is required'),
  additionalObservations: z.string().optional(),
  isAnonymousToPublic: z.boolean().optional(),
});

export function ReportFoundPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof foundSchema>>({
    resolver: zodResolver(foundSchema),
    defaultValues: {
      dateFound: new Date().toISOString().slice(0, 10),
      isAnonymousToPublic: false,
    },
  });

  useEffect(() => {
    api.get('/categories').then((res) => setCategories(res.data.data.categories)).catch(() => {});
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    const valid = selected.filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 5 * 1024 * 1024);
    const combined = [...files, ...valid].slice(0, 5);
    setFiles(combined);
    setPreviews(combined.map((f) => URL.createObjectURL(f)));
  };

  const removeFile = (idx: number) => {
    const next = files.filter((_, i) => i !== idx);
    setFiles(next);
    setPreviews(next.map((f) => URL.createObjectURL(f)));
  };

  const onSubmit = async (data: z.infer<typeof foundSchema>) => {
    setSubmitting(true);
    try {
      const formData = new FormData();
      Object.entries(data).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') formData.append(k, String(v));
      });
      files.forEach((f) => formData.append('images', f));

      const res = await api.post('/found', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const matchCount = res.data.data.workflow?.matches?.length || 0;
      if (matchCount > 0) {
        showToast(`Found report submitted! AI matched ${matchCount} lost report(s).`, 'success');
        navigate('/matches');
      } else {
        showToast('Found report submitted and indexed securely.', 'success');
        navigate('/found-items');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to submit found item'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <h1 className="font-heading text-2xl font-bold text-slate-900">Submit a Found Item</h1>
          <p className="text-sm text-slate-500 mt-1">
            Help return a found item securely. Never post full ID numbers or private serial numbers in the public description.
          </p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              <strong>Privacy Guard:</strong> Keep secret marks, stickers, or contents inside <em>Private Additional Observations</em>.
              Our Ownership Verification Agent uses those hidden notes to challenge claimants without exposing them.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Item Name / Estimated Type *</label>
              <input {...register('itemName')} placeholder="e.g., Wireless Headphones" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.itemName && <p className="mt-1 text-xs text-rose-600">{errors.itemName.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Category *</label>
              <select {...register('categoryId')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {errors.categoryId && <p className="mt-1 text-xs text-rose-600">{errors.categoryId.message}</p>}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Color *</label>
              <input {...register('color')} placeholder="e.g., Black" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.color && <p className="mt-1 text-xs text-rose-600">{errors.color.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Brand (If identifiable)</label>
              <input {...register('brand')} placeholder="e.g., Sony" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Public Description *</label>
            <textarea {...register('description')} rows={3} placeholder="General appearance without revealing private verifying marks..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {errors.description && <p className="mt-1 text-xs text-rose-600">{errors.description.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Private Additional Observations (Hidden from public &amp; claimants)
            </label>
            <textarea
              {...register('additionalObservations')}
              rows={2}
              placeholder="Unique scratches, stickers, pouch contents, initials..."
              className="w-full rounded-lg border border-emerald-200 bg-emerald-50/30 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Date Found *</label>
              <input type="date" {...register('dateFound')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Time Found</label>
              <input type="time" {...register('timeFound')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Found Location *</label>
              <input {...register('foundLocation')} placeholder="e.g., Central Library 2nd Floor" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.foundLocation && <p className="mt-1 text-xs text-rose-600">{errors.foundLocation.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Building / Block</label>
              <input {...register('buildingBlock')} placeholder="e.g., North Wing" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Current Item Custody Location *</label>
            <input {...register('custodyLocation')} placeholder="e.g., Campus Security Desk Locker 2 or Personal Safekeeping" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {errors.custodyLocation && <p className="mt-1 text-xs text-rose-600">{errors.custodyLocation.message}</p>}
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" {...register('isAnonymousToPublic')} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
            Submit anonymously to administration (hide my name from public &amp; claimants)
          </label>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Upload Item Photos (Up to 5)</label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 hover:border-indigo-400">
              <ImagePlus className="h-7 w-7 text-slate-400 mb-2" />
              <span className="text-sm font-medium text-slate-700">Select JPEG, PNG, or WEBP photos</span>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} className="hidden" />
            </label>
            {previews.length > 0 && (
              <div className="mt-3 grid grid-cols-3 sm:grid-cols-5 gap-3">
                {previews.map((src, idx) => (
                  <div key={src} className="relative rounded-lg overflow-hidden border border-slate-200 aspect-square">
                    <img src={src} alt={`Found preview ${idx + 1}`} className="h-full w-full object-cover" />
                    <button type="button" onClick={() => removeFile(idx)} className="absolute top-1 right-1 rounded-full bg-slate-900/75 p-1 text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 flex justify-end border-t border-slate-100">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? 'Analyzing & Submitting...' : 'Submit Found Report'}
            </button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
