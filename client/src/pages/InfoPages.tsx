import { Link } from 'react-router-dom';
import { Bot, CheckCircle, FileText, Search, Shield, Sparkles } from 'lucide-react';
import { PublicNavbar } from '../components/Layout';

export function AboutPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <PublicNavbar />
      <div className="mx-auto max-w-4xl px-4 py-14 space-y-8">
        <div>
          <h1 className="font-heading text-3xl font-bold text-slate-900">About Lost &amp; Found Detective</h1>
          <p className="mt-3 text-slate-600 leading-relaxed">
            Lost &amp; Found Detective is a centralized, security-first platform built for colleges, universities,
            conferences, and public venues. Instead of disorganized bulletin boards or spreadsheets that expose
            private details, our platform combines multi-agent AI analysis with human-in-the-loop administration.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <Shield className="h-6 w-6 text-indigo-600 mb-3" />
            <h2 className="font-heading text-lg font-semibold text-slate-900">Built for Privacy &amp; Trust</h2>
            <p className="mt-2 text-sm text-slate-600">
              Sensitive marks, serial numbers, ID numbers, and finder identities (when anonymous) are protected
              by backend access control and automated redaction.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <Bot className="h-6 w-6 text-indigo-600 mb-3" />
            <h2 className="font-heading text-lg font-semibold text-slate-900">Transparent AI &amp; Fallbacks</h2>
            <p className="mt-2 text-sm text-slate-600">
              AI providers extract attributes and similarity rankings as decision-support indicators—never
              as sole proof of ownership. When AI APIs are unavailable, our deterministic fallback explicitly labels
              results as non-AI heuristics.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  const steps = [
    { icon: FileText, title: '1. Report Lost or Found Item', desc: 'Submit structured item attributes, location, date, photos, and private distinguishing marks.' },
    { icon: Sparkles, title: '2. Multi-Agent AI Analysis', desc: 'Image Analysis, Lost/Found Analysis, and Matching Agents extract embeddings and score candidate pairs.' },
    { icon: Search, title: '3. Review Match Breakdown', desc: 'Inspect image similarity, description overlap, category, color, location, and timeline scores.' },
    { icon: Shield, title: '4. Ownership Verification', desc: 'Claimants answer tailored questions derived from undisclosed item details without exposing answers.' },
    { icon: CheckCircle, title: '5. Secure Handover & Closure', desc: 'Coordinate handover safely, confirm receipt from both parties, and close the recovery lifecycle.' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicNavbar />
      <div className="mx-auto max-w-4xl px-4 py-14">
        <h1 className="font-heading text-3xl font-bold text-slate-900">How It Works</h1>
        <p className="mt-2 text-slate-600">From initial report to verified recovery in five controlled steps.</p>

        <div className="mt-8 space-y-4">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.title} className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-heading text-base font-semibold text-slate-900">{s.title}</h2>
                  <p className="mt-1 text-sm text-slate-600">{s.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-8">
          <Link
            to="/register"
            className="inline-flex items-center rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Get Started Now
          </Link>
        </div>
      </div>
    </div>
  );
}
