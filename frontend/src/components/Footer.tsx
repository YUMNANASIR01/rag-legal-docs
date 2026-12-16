"use client";

import Link from "next/link";
import Logo from "./Logo";
import { API_BASE } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { usePathname } from "next/navigation";

export default function Footer() {
  const { user, loading } = useAuth();
  const pathname = usePathname() ?? "";

  // Hide Footer on Admin Dashboard, Welcome Screen (unauthenticated visitor on protected routes) and Auth routes
  const isAuthRoute = ["/login", "/signup", "/forgot-password", "/reset-password"].some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  if (isAuthRoute || isAdminRoute || (!loading && !user)) {
    return null;
  }

  return (
    <footer className="mt-24 border-t border-pak-800/60 bg-pak-950 text-pak-100">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <Logo size={34} />
            <span className="font-display text-lg text-white">Legal Assistant</span>
          </div>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-pak-200">
            Universal AI legal intelligence drawn directly from your uploaded documents, contracts, and statutes.
            It does not constitute professional legal advice. Always verify current texts and consult a licensed
            legal practitioner before acting.
          </p>
        </div>
        <div>
          <h2 className="font-display text-base text-brass-200">Navigation</h2>
          <ul className="mt-4 space-y-2.5 text-[15px]">
            <li><Link className="hover:text-white transition-colors" href="/ask">Ask a question</Link></li>
            <li><Link className="hover:text-white transition-colors" href="/documents">Browse library</Link></li>
            <li><Link className="hover:text-white transition-colors" href="/upload">Upload document</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="font-display text-base text-brass-200">Developers</h2>
          <ul className="mt-4 space-y-2.5 text-[15px]">
            <li>
              <a className="hover:text-white transition-colors" href={`${API_BASE}/docs`} target="_blank" rel="noreferrer">
                API Reference (FastAPI Swagger)
              </a>
            </li>
            <li className="break-all text-pak-300">Backend: {API_BASE}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-[13px] text-pak-300">
        Universal Legal Assistant · Grounded RAG with Qdrant and Gemini.
      </div>
    </footer>
  );
}
