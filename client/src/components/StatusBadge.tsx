const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  LOST_REPORTED: 'bg-amber-50 text-amber-800 border-amber-200',
  FOUND_REPORTED: 'bg-sky-50 text-sky-800 border-sky-200',
  POTENTIAL_MATCH: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  VERIFICATION_PENDING: 'bg-violet-50 text-violet-700 border-violet-200',
  VERIFICATION_IN_PROGRESS: 'bg-violet-50 text-violet-800 border-violet-200',
  VERIFICATION_APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HANDOVER_PENDING: 'bg-teal-50 text-teal-800 border-teal-200',
  RECOVERED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-300',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  DISPUTED: 'bg-rose-100 text-rose-800 border-rose-300',
  ADMIN_REVIEW_REQUIRED: 'bg-orange-50 text-orange-800 border-orange-200',
  WITHDRAWN: 'bg-slate-100 text-slate-500 border-slate-200',
  HIGH_POTENTIAL_MATCH: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  POSSIBLE_MATCH: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  WEAK_MATCH: 'bg-amber-50 text-amber-800 border-amber-200',
  LOW_RELEVANCE: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${style}`}>
      {status.replaceAll('_', ' ')}
    </span>
  );
}
