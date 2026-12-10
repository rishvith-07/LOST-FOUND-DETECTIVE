import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ImagePlus, Sparkles, X } from 'lucide-react';
import { DashboardLayout } from '../components/Layout';
import { useToast } from '../context/ToastContext';
import { api, extractErrorMessage } from '../services/api';
import type { Category } from '../types';

const lostSchema = z.object({
  categoryId: z.string().uuid('Please select a category'),
  itemName: z.string().min(2, 'Item name is required'),
  description: z.string().min(10, 'Provide at least 10 characters'),
  brand: z.string().optional(),
  color: z.string().min(2, 'Primary color is required'),
  distinctiveFeatures: z.string().optional(),
  dateLost: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  timeLost: z.string().optional(),
  lastKnownLocation: z.string().min(2, 'Last known location is required'),
  buildingBlock: z.string().optional(),
  contactPreference: z.enum(['in_app', 'email', 'phone']),
});

export function ReportLostPage() {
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
  } = useForm<z.infer<typeof lostSchema>>({
    resolver: zodResolver(lostSchema),
    defaultValues: {
      dateLost: new Date().toISOString().slice(0, 10),
      contactPreference: 'in_app',
    },
  });

  useEffect(() => {
    api.get('/categories').then((res) => setCategories(res.data.data.categories)).catch(() => {});
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    const valid = selected.filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 5 * 1024 * 1024);
    if (valid.length !== selected.length) {
      showToast('Some files were skipped (only JPEG/PNG/WEBP under 5MB allowed).', 'error');
    }
    const combined = [...files, ...valid].slice(0, 5);
    setFiles(combined);
    setPreviews(combined.map((f) => URL.createObjectURL(f)));
  };

  const removeFile = (idx: number) => {
    const next = files.filter((_, i) => i !== idx);
    setFiles(next);
    setPreviews(next.map((f) => URL.createObjectURL(f)));
  };

  const submitForm = async (data: z.infer<typeof lostSchema>, isDraft: boolean) => {
    setSubmitting(true);
    try {
      const formData = new FormData();
      Object.entries(data).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') formData.append(k, String(v));
      });
      formData.append('isDraft', String(isDraft));
      files.forEach((f) => formData.append('images', f));

      const res = await api.post('/lost', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const matchCount = res.data.data.workflow?.matches?.length || 0;
      if (isDraft) {
        showToast('Draft saved!', 'info');
        navigate('/lost-items');
      } else if (matchCount > 0) {
        showToast(`Lost report submitted! AI found ${matchCount} potential match(es).`, 'success');
        navigate('/matches');
      } else {
        showToast('Lost report submitted and analyzed by AI agents.', 'success');
        navigate('/lost-items');
      }
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to submit lost report'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <h1 className="font-heading text-2xl font-bold text-slate-900">Report a Lost Item</h1>
          <p className="text-sm text-slate-500 mt-1">
            Provide accurate attributes and private distinguishing marks. Our multi-agent pipeline will analyze
            photos and scan found reports automatically.
          </p>
        </div>

        <form className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Item Name *</label>
              <input {...register('itemName')} placeholder="e.g., Black Wireless Headphones" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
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
              <label className="block text-sm font-medium text-slate-700 mb-1">Primary Color *</label>
              <input {...register('color')} placeholder="e.g., Black" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.color && <p className="mt-1 text-xs text-rose-600">{errors.color.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Brand (Optional)</label>
              <input {...register('brand')} placeholder="e.g., Sony, Apple, Fossil" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Detailed Description *</label>
            <textarea {...register('description')} rows={3} placeholder="Describe appearance, model, case, or context..." className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {errors.description && <p className="mt-1 text-xs text-rose-600">{errors.description.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Private Distinctive Features (Kept hidden for ownership verification)
            </label>
            <textarea
              {...register('distinctiveFeatures')}
              rows={2}
              placeholder="Scratches, stickers, engravings, items inside pocket..."
              className="w-full rounded-lg border border-indigo-200 bg-indigo-50/30 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Date Lost *</label>
              <input type="date" {...register('dateLost')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.dateLost && <p className="mt-1 text-xs text-rose-600">{errors.dateLost.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Approximate Time</label>
              <input type="time" {...register('timeLost')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Last Known Location *</label>
              <input {...register('lastKnownLocation')} placeholder="e.g., Central Library 2nd Floor" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              {errors.lastKnownLocation && <p className="mt-1 text-xs text-rose-600">{errors.lastKnownLocation.message}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Building / Block</label>
              <input {...register('buildingBlock')} placeholder="e.g., North Wing / Block B" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Contact Preference</label>
            <select {...register('contactPreference')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="in_app">In-App Secure Messaging (Recommended)</option>
              <option value="email">Email Notification</option>
              <option value="phone">Phone Contact</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Upload Item Photos (Up to 5)</label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 hover:border-indigo-400">
              <ImagePlus className="h-7 w-7 text-slate-400 mb-2" />
              <span className="text-sm font-medium text-slate-700">Click to select JPEG, PNG, or WEBP images</span>
              <span className="text-xs text-slate-500 mt-0.5">Max 5MB per image · Analyzed by Image Analysis Agent</span>
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} className="hidden" />
            </label>

            {previews.length > 0 && (
              <div className="mt-3 grid grid-cols-3 sm:grid-cols-5 gap-3">
                {previews.map((src, idx) => (
                  <div key={src} className="relative rounded-lg overflow-hidden border border-slate-200 aspect-square">
                    <img src={src} alt={`Preview ${idx + 1}`} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="absolute top-1 right-1 rounded-full bg-slate-900/75 p-1 text-white"
                      aria-label="Remove image"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 flex flex-wrap justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit((d) => submitForm(d, true))}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit((d) => submitForm(d, false))}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? 'Analyzing & Submitting...' : 'Submit Lost Report'}
            </button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
