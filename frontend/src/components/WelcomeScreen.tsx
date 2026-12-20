"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { 
  LogIn, 
  UserPlus, 
  Sparkles, 
  ArrowRight,
  ShieldCheck,
  BookOpenCheck,
  Scale,
  CheckCircle2,
  Lock,
  Paperclip,
  Gavel,
  FileText,
  Search
} from "lucide-react";
import Logo from "./Logo";

interface WelcomeScreenProps {
  redirectPath?: string;
}

export default function WelcomeScreen({ redirectPath = "/" }: WelcomeScreenProps) {
  const loginUrl = `/login?redirect=${encodeURIComponent(redirectPath)}`;
  const signupUrl = `/signup?redirect=${encodeURIComponent(redirectPath)}`;

  // Lock body scroll on desktop only so mobile users can scroll freely
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    if (window.innerWidth >= 1024) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  return (
    <div className="relative z-50 flex min-h-screen w-full flex-col justify-between overflow-x-hidden overflow-y-auto bg-pak-950 text-white select-none lg:fixed lg:inset-0 lg:h-screen lg:w-screen lg:overflow-hidden">
      {/* Background Decorative Gold Pattern & Ambient Radial Glows */}
      <div 
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{ backgroundImage: "url(/images/legal-pattern-gold.svg)" }}
        aria-hidden="true"
      />
      <div 
        className="pointer-events-none absolute -top-40 left-1/4 h-[500px] w-[650px] -translate-x-1/2 rounded-full bg-brass-400/10 blur-[120px]" 
        aria-hidden="true" 
      />
      <div 
        className="pointer-events-none absolute -bottom-40 right-1/4 h-[500px] w-[650px] rounded-full bg-indigo-600/15 blur-[120px]" 
        aria-hidden="true" 
      />
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-brass-400/40 to-transparent" />

      {/* ================= TOP BRAND HEADER ================= */}
      <header className="relative z-10 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 sm:px-10 lg:px-14 backdrop-blur-sm bg-pak-950/60">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Logo size={34} />
          <div className="min-w-0 leading-tight">
            <span className="block truncate font-display text-sm sm:text-base tracking-wide text-white">
              Legal Assistant
            </span>
            <span className="hidden sm:block text-[10px] font-semibold tracking-widest text-brass-300 uppercase">
              Universal Document Intelligence
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Link
            href={loginUrl}
            className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogIn size={14} />
            <span>Sign In</span>
          </Link>
          <Link
            href={signupUrl}
            className="flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-brass-300 px-3 sm:px-4 py-1.5 text-xs font-semibold text-pak-950 transition-all hover:bg-brass-200 active:scale-95 shadow-xs"
          >
            <UserPlus size={14} />
            <span>Create Account</span>
          </Link>
        </div>
      </header>

      {/* ================= MAIN HERO (2-COLUMN FITTED GRID) ================= */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-6 sm:px-10 sm:py-4 lg:px-12 lg:py-2">
        <div className="grid w-full items-center gap-8 lg:grid-cols-[1.12fr_0.88fr] lg:gap-12">
          
          {/* Left Column: Welcome Text & Primary Actions */}
          <div className="flex flex-col justify-center">
            {/* Category Pill */}
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-brass-400/35 bg-brass-400/10 px-3.5 py-1 text-[11px] font-semibold tracking-wider text-brass-300 uppercase backdrop-blur-sm">
              <Sparkles size={13} className="text-brass-300 animate-pulse" />
              <span>Universal Document Intelligence</span>
            </div>

            {/* Main Welcome Headline */}
            <h1 className="mt-3.5 font-display text-3xl font-bold leading-[1.1] text-white sm:text-4xl lg:text-[42px]">
              Welcome to <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-brass-200 via-brass-300 to-amber-400">
                Legal Assistant
              </span>
            </h1>

            {/* Sub-headline / Tagline */}
            <p className="mt-2.5 font-display text-lg text-pak-100 sm:text-xl font-normal">
              Ask any legal document. See the exact clause.
            </p>

            {/* Concise Description */}
            <p className="mt-2.5 max-w-xl text-xs sm:text-[14px] leading-relaxed text-pak-200/90">
              A grounded AI research assistant for contracts, agreements, statutes, constitutions, and regulatory compliance. 
              Answers strictly from your documents with verifiable clause, section, and page citations.
            </p>

            {/* Large Call-to-Action Buttons */}
            <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-3.5">
              <Link 
                href={loginUrl}
                className="btn-gilt !px-7 !py-2.5 !text-sm flex w-full sm:w-auto items-center justify-center gap-2 font-bold shadow-lift hover:brightness-105 active:scale-95"
              >
                <LogIn size={16} />
                <span>Log In to Workspace</span>
                <ArrowRight size={15} className="opacity-80" />
              </Link>

              <Link 
                href={signupUrl}
                className="btn-ghost-dark !px-6 !py-2.5 !text-sm flex w-full sm:w-auto items-center justify-center gap-2 font-semibold hover:bg-white/15 active:scale-95"
              >
                <UserPlus size={16} className="text-brass-300" />
                <span>Create Free Account</span>
              </Link>
            </div>

            {/* 3 Core Value Props Mini-Grid */}
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-white/10 pt-4">
              <div className="flex items-start gap-2">
                <BookOpenCheck size={16} className="mt-0.5 shrink-0 text-brass-300" />
                <div>
                  <div className="text-xs font-semibold text-white">Clause Citations</div>
                  <div className="text-[11px] text-pak-200/75">Every claim verified</div>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Scale size={16} className="mt-0.5 shrink-0 text-brass-300" />
                <div>
                  <div className="text-xs font-semibold text-white">Semantic RAG</div>
                  <div className="text-[11px] text-pak-200/75">Across contracts &amp; acts</div>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Lock size={16} className="mt-0.5 shrink-0 text-brass-300" />
                <div>
                  <div className="text-xs font-semibold text-white">100% Private</div>
                  <div className="text-[11px] text-pak-200/75">Encrypted workspace</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Frosted Glass Interactive Panel (Styled exactly like Reference Image) */}
          <div className="relative flex items-center justify-center">
            {/* Ambient Back Glow */}
            <div className="absolute -inset-4 rounded-3xl bg-indigo-500/20 blur-2xl" aria-hidden="true" />
            <div className="absolute -inset-1 rounded-3xl bg-brass-400/10 blur-xl" aria-hidden="true" />

            {/* Glassmorphic Panel Container */}
            <div className="relative w-full max-w-[390px] overflow-hidden rounded-2xl border border-indigo-400/30 bg-[#0d1033]/85 p-5 shadow-[0_20px_50px_rgba(8,10,31,0.7)] backdrop-blur-xl">
              
              {/* Subtle Inner Glow Border */}
              <div className="pointer-events-none absolute inset-0 rounded-2xl border border-white/10" aria-hidden="true" />

              {/* Watermark Legal Icons in Background */}
              <div className="pointer-events-none absolute right-4 top-14 opacity-[0.06]" aria-hidden="true">
                <Scale size={110} />
              </div>
              <div className="pointer-events-none absolute bottom-6 right-6 opacity-[0.08]" aria-hidden="true">
                <Gavel size={90} />
              </div>

              {/* Panel Header */}
              <div className="relative flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-brass-400 animate-pulse" />
                  <span className="font-display text-sm font-semibold tracking-wide text-white">
                    Chat &amp; Document Panel
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-brass-300/80">
                  <Sparkles size={12} />
                  <span>AI Grounded</span>
                </div>
              </div>

              {/* Chat Simulation Area */}
              <div className="relative my-4 space-y-3">
                {/* User Message (Right-aligned frosted pill) */}
                <div className="flex justify-end">
                  <div className="rounded-2xl rounded-tr-xs border border-white/15 bg-white/10 px-4 py-2 text-xs font-medium text-white shadow-sm backdrop-blur-md">
                    Termination clauses?
                  </div>
                </div>

                {/* AI Response (Left-aligned golden-glow card) */}
                <div className="flex flex-col items-start gap-1.5">
                  <div className="rounded-2xl rounded-tl-xs border border-brass-400/60 bg-[#161a47]/95 px-4 py-2.5 text-xs text-pak-100 shadow-[0_0_20px_rgba(250,216,137,0.18)]">
                    <span className="font-semibold text-brass-300">AI:</span> Found 3 clauses. See section 9.2.
                  </div>
                  
                  {/* Clickable Citation Tag */}
                  <div className="ml-1 inline-flex items-center gap-1.5 rounded-md border border-brass-400/40 bg-brass-400/10 px-2 py-0.5 text-[10px] font-medium text-brass-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    <span>[S1] Clause 9.2 • Immediate Termination</span>
                  </div>
                </div>
              </div>

              {/* Divider Line */}
              <div className="my-3.5 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />

              {/* Drag & Drop Upload Zone (Matching Reference Image) */}
              <div className="relative overflow-hidden rounded-xl border border-dashed border-brass-400/40 bg-white/[0.03] p-4 text-center transition-all hover:border-brass-400/70 hover:bg-white/[0.05]">
                {/* Paperclip in Top Right */}
                <div className="absolute right-3 top-3 text-brass-300/80">
                  <Paperclip size={16} />
                </div>

                {/* Gavel & Document Watermark */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.05]">
                  <FileText size={70} />
                </div>

                {/* Drag & Drop Content */}
                <div className="relative z-10 flex flex-col items-center">
                  <span className="text-xs font-semibold text-brass-300">
                    Drag &amp; Drop
                  </span>
                  <p className="mt-0.5 text-[11px] text-pak-200/80">
                    Drag &amp; drop your PDF, agreement or contract here
                  </p>
                  <Link 
                    href={loginUrl}
                    className="mt-2 text-[11px] font-medium text-brass-400 underline underline-offset-4 hover:text-brass-300 transition-colors"
                  >
                    Browse Files
                  </Link>
                </div>
              </div>

              {/* Bottom Micro Footer */}
              <div className="mt-3 flex items-center justify-between text-[10.5px] text-pak-300/70">
                <span className="flex items-center gap-1">
                  <ShieldCheck size={12} className="text-emerald-400" />
                  <span>Confidential &amp; Verified</span>
                </span>
                <span>PDF, DOCX, TXT</span>
              </div>

            </div>
          </div>

        </div>
      </main>

      {/* ================= BOTTOM BAR ================= */}
      <footer className="relative z-10 flex h-11 shrink-0 items-center justify-between border-t border-white/10 px-6 sm:px-10 lg:px-14 text-[11.5px] text-pak-300/80 backdrop-blur-sm bg-pak-950/70">
        <div className="flex items-center gap-2">
          <CheckCircle2 size={13} className="text-emerald-400" />
          <span>Universal Legal Assistant · Grounded RAG with Vector Search</span>
        </div>
        <div className="hidden sm:flex items-center gap-4 text-pak-300/70">
          <span>Clause-Level Grounding</span>
          <span>•</span>
          <span>Zero Hallucinations</span>
          <span>•</span>
          <span className="flex items-center gap-1 text-brass-300/90">
            <ShieldCheck size={13} />
            <span>Supabase Authenticated</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
