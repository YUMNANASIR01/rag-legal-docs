import Link from "next/link";
import { ArrowRight, BookOpenCheck, FilePlus2, ScrollText, ShieldCheck, SearchX, Scale } from "lucide-react";
import LiveStats from "@/components/LiveStats";
import Ornament from "@/components/Ornament";
import ArchImage from "@/components/ArchImage";
import { PIPELINE, PRINCIPLES, PROVINCES, SAMPLE_QUESTIONS } from "@/lib/constants";
import ProtectedRoute from "@/components/ProtectedRoute";

const PRINCIPLE_ICONS = [BookOpenCheck, SearchX, Scale, ScrollText];

export default function Home() {
  return (
    <ProtectedRoute>

      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden bg-pak-900 pb-28 pt-14 text-white sm:pt-20">
        <div
          className="pointer-events-none absolute inset-0 opacity-[.13]"
          style={{ backgroundImage: "url(/images/legal-pattern-gold.svg)" }}
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-brass-400 to-transparent" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1.15fr_.85fr]">
          <div>
            <p className="text-[clamp(0.95rem,1.8vw,1.15rem)] font-semibold uppercase tracking-widest text-brass-300">
              Universal Legal Document Intelligence
            </p>
            <h1 className="mt-3 font-display text-[clamp(2.6rem,6.2vw,4.6rem)] leading-[1.04]">
              Ask any legal document. See the exact clause.
            </h1>
            <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-pak-100">
              A research assistant for contracts, agreements, statutes, constitutions, and court rulings. It answers strictly from the documents you upload, and every statement points to an exact clause, section, and page you can verify.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/ask" className="btn-gilt !px-6 !py-3.5 !text-base">
                Ask a question <ArrowRight size={18} />
              </Link>
              <Link href="/upload" className="btn-ghost-dark !px-6 !py-3.5 !text-base">
                <FilePlus2 size={18} /> Upload document
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[400px]">
            <div className="absolute -inset-6 rounded-full bg-brass-400/15 blur-3xl" aria-hidden="true" />
            <ArchImage
              eager
              src="/images/legal-scales.svg"
              alt="Universal golden scales of justice and legal pillars"
              className="relative animate-rise"
            />
          </div>
        </div>
      </section>

      <LiveStats />

      {/* ================= PIPELINE ================= */}
      <section className="mx-auto mt-28 grid max-w-6xl items-start gap-14 px-5 lg:grid-cols-[.8fr_1.2fr]">
        <div className="lg:sticky lg:top-28">
          <h2 className="font-display text-[clamp(1.9rem,4vw,2.8rem)] leading-tight text-pak-900">
            How an answer is built
          </h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-muted">
            Five verifiable steps run between your upload and a cited answer. Nothing reaches the model that was not first retrieved from your indexed library.
          </p>
          <ArchImage
            src="/images/legal-document.svg"
            alt="Universal legal document and codex analysis"
            className="mt-10 hidden w-[300px] lg:block"
          />
        </div>

        <ol className="space-y-5">
          {PIPELINE.map((s, i) => (
            <li key={s.title} className="tab-card flex gap-5 p-6">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pak-700 font-display text-lg text-brass-200">
                {i + 1}
              </span>
              <div>
                <h3 className="font-display text-xl text-pak-900">{s.title}</h3>
                <p className="mt-1.5 text-[16px] leading-relaxed text-muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* ================= SOURCE YOU CAN SEE ================= */}
      <section className="mx-auto mt-28 max-w-6xl px-5">
        <Ornament className="mb-14" />
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-[clamp(1.9rem,4vw,2.8rem)] leading-tight text-pak-900">
              Check the answer against the page
            </h2>
            <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted">
              Citations such as <span className="inline-flex h-[22px] min-w-[26px] items-center justify-center rounded-full border border-lapis-600/40 bg-lapis-50 px-1.5 align-middle text-[11.5px] font-bold text-lapis-700">S1</span>{" "}are clickable. They jump directly to the source card showing the document title, clause, page, semantic match score, and original document preview.
            </p>
            <div className="pleading mt-8 px-6 py-5 pl-8">
              <p className="text-[13px] font-semibold text-muted">Sample Query</p>
              <p className="mt-2 font-display text-lg text-pak-900">What is the liability cap under this agreement?</p>
              <blockquote className="mt-3 rounded-r-lg border-l-4 border-brass-400 bg-brass-100/45 px-4 py-3 font-display text-[15.5px] leading-relaxed text-pak-950">
                "Neither party's aggregate liability arising out of or related to this Agreement shall exceed the total amount paid by Customer hereunder in the twelve (12) months preceding the incident."
              </blockquote>
              <p className="mt-3 text-[15.5px] leading-relaxed text-ink">
                Section 14.2 of the Master Services Agreement defines the limitation of liability threshold<span className="inline-flex h-[22px] min-w-[26px] items-center justify-center rounded-full border border-lapis-600/40 bg-lapis-50 px-1.5 align-middle text-[11.5px] font-bold text-lapis-700">S1</span>.
              </p>
            </div>
            <p className="mt-3 text-[13px] text-muted">Illustration of the layout with verified clause citations.</p>
          </div>

          <figure className="mx-auto w-full max-w-md">
            <div className="tab-card overflow-hidden p-3">
              <img
                src="/images/samples/legal-contract-sample.svg"
                alt="Document preview showing Section 14.2, Limitation of Liability"
                width={520}
                height={500}
                loading="lazy"
                className="w-full rounded-lg"
              />
            </div>
            <figcaption className="mt-3 text-center text-[14px] text-muted">
              S1 · Master Services Agreement · Section 14.2
            </figcaption>
          </figure>
        </div>
      </section>

      {/* ================= JURISDICTIONS ================= */}
      <section className="mx-auto mt-28 grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex justify-center gap-5">
          <ArchImage
            src="/images/legal-tribunal.svg"
            alt="Universal High Tribunal of Law"
            className="w-[44%] max-w-[230px]"
          />
          <ArchImage
            src="/images/legal-courthouse.svg"
            alt="Universal Court of Justice with classical columns"
            className="mt-12 w-[44%] max-w-[230px]"
          />
        </div>

        <div>
          <h2 className="font-display text-[clamp(1.9rem,4vw,2.8rem)] leading-tight text-pak-900">
            Multi-jurisdiction, statutes, or contracts
          </h2>
          <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-muted">
            Narrow any inquiry to a specific jurisdiction, commercial contract, or statute. The assistant treats the jurisdiction on a document as an objective filter without geographic assumptions.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2.5">
            {PROVINCES.map((p) => (
              <li key={p}>
                <Link
                  href={`/ask?province=${encodeURIComponent(p)}`}
                  className="inline-block rounded-full border border-pak-800/20 bg-white px-4 py-2 text-[14.5px] font-medium text-pak-800 transition-colors hover:border-pak-600 hover:bg-pak-50"
                >
                  {p}
                </Link>
              </li>
            ))}
          </ul>

          <h3 className="mt-10 font-display text-xl text-pak-900">Try asking</h3>
          <ul className="mt-3 space-y-2">
            {SAMPLE_QUESTIONS.slice(0, 3).map((q) => (
              <li key={q}>
                <Link
                  href={`/ask?q=${encodeURIComponent(q)}`}
                  className="group flex items-start gap-2 text-[16px] text-lapis-600 hover:underline"
                >
                  <ArrowRight size={17} className="mt-1 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  {q}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ================= PRINCIPLES ================= */}
      <section className="mx-auto mt-28 max-w-6xl px-5">
        <div className="rounded-3xl bg-pak-900 px-6 py-14 text-white sm:px-12">
          <div className="mx-auto max-w-2xl text-center">
            <ShieldCheck className="mx-auto text-brass-300" size={34} />
            <h2 className="mt-4 font-display text-[clamp(1.9rem,4vw,2.6rem)] leading-tight">
              What it will not do
            </h2>
            <p className="mt-3 text-[17px] leading-relaxed text-pak-200">
              Strict ethical boundaries are written into the assistant’s core system instructions to ensure verifiable truth.
            </p>
          </div>

          <ul className="mt-12 grid gap-6 sm:grid-cols-2">
            {PRINCIPLES.map((p, i) => {
              const Icon = PRINCIPLE_ICONS[i];
              return (
                <li key={p.title} className="flex gap-4 rounded-xl border border-white/10 bg-white/[.04] p-6">
                  <Icon className="mt-1 shrink-0 text-brass-300" size={24} />
                  <div>
                    <h3 className="font-display text-lg text-white">{p.title}</h3>
                    <p className="mt-1.5 text-[15.5px] leading-relaxed text-pak-200">{p.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ================= CTA ================= */}
      <section className="mx-auto mt-24 max-w-3xl px-5 text-center">
        <h2 className="font-display text-[clamp(1.9rem,4vw,2.6rem)] leading-tight text-pak-900">
          Start with a question
        </h2>
        <p className="mt-3 text-[17px] text-muted">
          Or upload a legal document first, so the answers come strictly from the legal texts you care about.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/ask" className="btn-primary !px-6 !py-3.5 !text-base">
            Ask a question <ArrowRight size={18} />
          </Link>
          <Link href="/documents" className="btn-ghost !px-6 !py-3.5 !text-base">
            Browse library
          </Link>
        </div>
      </section>
    </ProtectedRoute>
  );
}
