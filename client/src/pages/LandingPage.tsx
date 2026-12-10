import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  Cpu,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PublicNavbar } from '../components/Layout';

export function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <PublicNavbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/15 border border-indigo-400/30 px-3.5 py-1 text-xs font-medium text-indigo-300 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              Multi-Agent AI Recovery Platform for Campuses &amp; Public Spaces
            </div>
            <h1 className="font-heading text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight">
              Reunite lost belongings with their rightful owners — safely and fast.
            </h1>
            <p className="mt-6 text-lg text-slate-300 leading-relaxed max-w-2xl">
              Lost &amp; Found Detective pairs multimodal image understanding, weighted semantic matching,
              and hidden-attribute ownership verification so campus and event teams recover items without
              exposing private details.
            </p>
            <div className="mt-9 flex flex-wrap gap-4">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
              >
                Report Lost or Found Item
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/found-browse"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-6 py-3.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
              >
                <Search className="h-4 w-4" />
                Browse Found Items
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-12">
          <h2 className="font-heading text-2xl sm:text-3xl font-bold text-slate-900">
            Intelligent matching meets strict ownership verification
          </h2>
          <p className="mt-3 text-slate-600">
            Designed for universities, transit hubs, conferences, and large campuses with end-to-end auditability.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Camera,
              title: 'AI Image Intelligence',
              desc: 'Extracts item type, dominant colors, visible brands, and visual embeddings while flagging uncertainty rather than guessing hidden details.',
            },
            {
              icon: Cpu,
              title: 'Weighted Multi-Factor Matching',
              desc: 'Ranks candidate pairs across visual similarity, semantic description, category, color, location proximity, date timeline, and brand features.',
            },
            {
              icon: ShieldCheck,
              title: 'Zero-Leak Verification',
              desc: 'Generates ownership questions exclusively from undisclosed attributes. Expected answers are never exposed to claimants.',
            },
            {
              icon: Bot,
              title: '7-Agent Orchestration',
              desc: 'Coordinated specialized agents handle image analysis, normalization, matching, verification, notifications, and handover tracking.',
            },
            {
              icon: Lock,
              title: 'Privacy-First Custody',
              desc: 'Supports anonymous finder submissions to campus security and automatically redacts serial numbers and ID digits from public listings.',
            },
            {
              icon: CheckCircle2,
              title: 'Dual-Confirmed Handover',
              desc: 'Requires both claimant and finder confirmation (or admin custody release) before marking any item recovered.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 mb-4">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-heading text-lg font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="mt-auto border-t border-slate-200 bg-white py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500">
          <p>Lost &amp; Found Detective — Intelligent Recovery &amp; Verification Platform</p>
          <div className="flex gap-6">
            <Link to="/about" className="hover:text-slate-900">About</Link>
            <Link to="/how-it-works" className="hover:text-slate-900">How It Works</Link>
            <Link to="/found-browse" className="hover:text-slate-900">Found Listings</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
