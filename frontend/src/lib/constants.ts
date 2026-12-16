export const JURISDICTIONS = [
  "Federal / National",
  "State / Provincial",
  "International / Cross-Border",
  "Commercial / Corporate",
  "Constitutional",
  "Regulatory / Statutory",
  "General / Other",
] as const;

// Kept for backward compatibility across existing components
export const PROVINCES = JURISDICTIONS;

export const DOCUMENT_TYPES = [
  { value: "contract", label: "Contract" },
  { value: "agreement", label: "Agreement / NDA" },
  { value: "constitution", label: "Constitution" },
  { value: "statute", label: "Act / Statute" },
  { value: "regulation", label: "Laws & Regulations" },
  { value: "case_law", label: "Court Judgment / Case Law" },
  { value: "notice", label: "Legal Notice" },
  { value: "policy", label: "Policy / Compliance" },
  { value: "other", label: "Other Legal Document" },
] as const;

export const ALLOWED_EXTENSIONS = [".pdf", ".txt", ".png", ".jpg", ".jpeg"];

export const SAMPLE_QUESTIONS = [
  "What are the termination conditions and notice periods defined in this agreement?",
  "What limitations of liability and indemnification clauses are specified?",
  "What dispute resolution mechanisms and governing law apply according to this document?",
  "What are the statutory obligations and penalties set forth in this regulation?",
];

export const PIPELINE = [
  {
    title: "Read & Extract",
    text: "PDFs, text files, and scanned documents are parsed. High-accuracy OCR extracts text, with AI vision fallback for complex or low-contrast pages.",
  },
  {
    title: "Clean & Structure",
    text: "Artifacts and noise are filtered out. The text is segmented into logical clauses, sections, and article chunks with retained hierarchy.",
  },
  {
    title: "Embed & Index",
    text: "Each chunk is embedded into high-dimensional vectors and stored in Qdrant, tagged with title, jurisdiction, document type, and page.",
  },
  {
    title: "Semantic Retrieval",
    text: "Your query is matched semantically against indexed documents. You can narrow the search to a specific jurisdiction or document.",
  },
  {
    title: "Grounded Answer & Citations",
    text: "The model synthesizes an accurate answer strictly from the retrieved excerpts, citing each source clause, section, and page [S1].",
  },
];

export const PRINCIPLES = [
  {
    title: "Answers strictly from indexed text",
    text: "If a document has not been uploaded, the assistant clearly states that evidence is insufficient instead of inventing answers.",
  },
  {
    title: "No fabricated provisions or citations",
    text: "Section numbers, clauses, dates, and quotations come strictly from retrieved document evidence.",
  },
  {
    title: "Jurisdiction-agnostic intelligence",
    text: "The assistant understands documents from any country or jurisdiction without hardcoded regional assumptions.",
  },
  {
    title: "Clear distinction between law and explanation",
    text: "Direct document language and analytical explanations are presented distinctly for verifiable review.",
  },
];
