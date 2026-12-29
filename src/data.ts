/* =====================================================================
   YOUR CONTENT LIVES HERE. This is the only source file you need to edit.
   Facts come from Ritesh's résumés and backend/data/profile.json.
   ===================================================================== */

/** The two résumés. Each has its PDF and a picture of page 1 (made by
    scripts/resume_to_image.py) that the 3D monitor shows. */
export const resumes = {
  sde: { label: "SDE", title: "Software / Full-Stack", pdf: "/Ritesh_Kumar_Resume_SDE.pdf", image: "/images/resume-sde.png" },
  ml: { label: "ML", title: "AI / ML", pdf: "/Ritesh_Kumar_Resume_ML.pdf", image: "/images/resume-ml.png" },
} as const;
export type ResumeKind = keyof typeof resumes;

export const profile = {
  name: "Ritesh Kumar",
  first: "Ritesh",
  role: "AI/ML & Full-Stack Engineer",
  stack: ["Python", "PyTorch", "TensorFlow", "FastAPI", "React"],
  location: "Jamshedpur, India",
  /** IANA time zone, e.g. "Asia/Kolkata", "Europe/London", "America/New_York" */
  timezone: "Asia/Kolkata",
  /** Short label shown after the clock, e.g. "IST", "GMT", "EST" */
  timezoneLabel: "IST",
  intro:
    "I build production AI systems and scalable web apps, from deep-learning models to the async FastAPI backends that serve them to real users.",
  links: {
    github: "https://github.com/RiteshKumar2e",
    linkedin: "https://www.linkedin.com/in/riteshkumar-tech",
    email: "riteshkumar90359@gmail.com",
    orcid: "https://orcid.org/0009-0009-0057-6839",
    /** Default résumé (SDE). Both are listed in `resumes` above. */
    resume: resumes.sde.pdf,
  },
};

/** Meta tags (browser tab, search results, link previews). */
export const site = {
  url: "https://riteshkr.info",
  title: "Ritesh Kumar · AI/ML & Full-Stack Engineer",
  description:
    "Ritesh Kumar, Computer Science engineer from Jamshedpur. AI/ML research on steel-defect detection at NIT Jamshedpur, and full-stack web platforms with FastAPI and React.",
};

/** Signature shown in the header, loading screen and book covers.
    It is drawn automatically from `text`. */
export const signature = {
  text: "Ritesh Kumar",
};

/** Headings and short sentences across the page. */
export const copy = {
  status: "Open to work",
  workMode: "Onsite, hybrid or remote · anywhere in India",
  headline: "I build AI models and the web platforms that ship them.",
  work: {
    heading: "Three problems I owned end to end.",
    intro: "My flagship builds: an AI support system, a live platform with real users and a research model with an accepted first-author paper.",
  },
  projects: {
    heading: "More things I've shipped.",
    moreTitle: "More on GitHub.",
  },
  roadmapHeading: "How I got here.",
  skillsHeading: "What I reach for.",
  contactIntro:
    "Everything about me is on this desk. Drag things around, open a résumé, take my card or stamp your way to LinkedIn.",
  deskNote: "Open to AI/ML, SDE & Full-Stack roles",
  deskNoteSmall: "Jamshedpur, India",
  photoCaption: "Jamshedpur, 2026",
  year: "2026",
};

/** Text inside the book pages. Keep it short so it fits on a page. */
export const about = {
  paragraphs: [
    "Computer Science engineer (B.Tech, Arka Jain University, CGPA 8.47). I build production AI systems and scalable web apps, from deep-learning models to the async FastAPI backends that serve them to real users.",
    "Research intern at the Machine Vision & Intelligence Lab, NIT Jamshedpur. General Secretary of the Code & Compute Society and Community Lead of GDG on Campus.",
  ],
  values: [
    "Keep it running: every AI feature I ship has a fallback when a provider fails.",
    "Results that hold up: leakage-free splits, several seeds and strong baselines.",
    "Build for real constraints: slow networks, shared phones, many languages.",
    "Ground AI in evidence: answers come from real documents, not guesses.",
  ],
  /** Set to "" to hide */
  award: "Finalist, AutonomousHacks '26 (2,000+ participants) & IBM Hackathon 2025",
};

/** The code that types itself on the 3D monitor. Keep values short. */
export const screenCode = {
  shipped: [
    { key: "accuracy", value: "99.67% NEU-DET" },
    { key: "papers", value: "4, first author on 1" },
    { key: "latency", value: "2.5s -> 0.5s" },
    { key: "users", value: "100+ active" },
  ],
};

/** The 4 big numbers under the hero. */
export const metrics = [
  { value: "99.67%", label: "SteelSense accuracy on NEU-DET" },
  { value: "2.5s → 0.5s", label: "QuickFix API response time" },
  { value: "100+", label: "active users on Community AI" },
  { value: "5", label: "internships in research & engineering" },
];

export type CaseStudy = {
  id: string;
  /** Short name for the case film playlist. */
  short: string;
  tag: string;
  title: string;
  summary: string;
  problem: string;
  approach: string[];
  result: { value: string; label: string }[];
  stack: string[];
  diagram: { label: string; kind: "in" | "aws" | "ai" | "db" | "out" }[];
};

export const caseStudies: CaseStudy[] = [
  {
    id: "quickfix",
    short: "QuickFix AI",
    tag: "AI systems · Backend",
    title: "Complaints answered from policy, not guesses.",
    summary: "QuickFix: parallel AI agents triage each complaint and draft a reply grounded in the real policy.",
    problem: "Support teams are slow and inconsistent at resolving complex customer complaints across many policy edge cases.",
    approach: [
      "An async orchestrator runs category, sentiment and priority agents in parallel",
      "RAG drafts every reply from the company's actual policy",
      "3-tier LLM fallback: Groq LLaMA 3.3 → Gemini 2.0 Flash → local TF-IDF/TextBlob",
      "An in-memory cache for repeated queries; Google OAuth, email OTP and JWT RBAC",
    ],
    result: [
      { value: "2.5s → 0.5s", label: "API response" },
      { value: "3-tier", label: "LLM fallback" },
      { value: "3", label: "languages (EN, HI, Hinglish)" },
    ],
    stack: ["FastAPI", "React 19", "SQLAlchemy", "Turso", "Groq", "Gemini", "RAG"],
    diagram: [
      { label: "Complaint", kind: "in" },
      { label: "Orchestrator", kind: "aws" },
      { label: "Parallel agents", kind: "ai" },
      { label: "Policy RAG", kind: "db" },
      { label: "Grounded reply", kind: "out" },
    ],
  },
  {
    id: "community-ai",
    short: "Community AI",
    tag: "Full-stack · Applied AI",
    title: "Government help that people can actually find.",
    summary: "Community AI: a live platform where people find schemes, courses and jobs, with an assistant in 5 Indian languages.",
    problem: "Government help is spread across dozens of sites, written in complex English and buried in PDFs, so the people it is meant for never find it.",
    approach: [
      "A multi-model assistant (Amazon Q → Groq → Gemini) so answers keep coming if one provider fails",
      "An automated scanner pulls new schemes and courses from the News and YouTube APIs and emails summaries",
      "27 async REST endpoints with background tasks, connection pooling and indexed queries",
      "JWT + bcrypt auth, Pydantic validation and rate limiting",
    ],
    result: [
      { value: "100+", label: "active users" },
      { value: "50+", label: "schemes, courses & jobs" },
      { value: "5", label: "Indian languages" },
    ],
    stack: ["FastAPI", "React", "SQLAlchemy", "Turso", "Amazon Q", "Groq", "Gemini"],
    diagram: [
      { label: "News & YouTube", kind: "in" },
      { label: "Content scanner", kind: "aws" },
      { label: "Turso DB", kind: "db" },
      { label: "AI assistant", kind: "ai" },
      { label: "Citizen", kind: "out" },
    ],
  },
  {
    id: "steel",
    short: "SteelSense research",
    tag: "ML research · Computer vision",
    title: "Spotting steel defects with 99.67% accuracy.",
    summary: "Three original steel-defect classifiers at NIT Jamshedpur; first-author paper accepted in Discover Computing (Springer Nature, SCIE-indexed).",
    problem: "Manual quality control on steel surfaces is slow, costly and inconsistent at spotting fine defects on a production line.",
    approach: [
      "AMFF-CNN: a 3.4M-parameter MobileNetV2 + FPN with channel/spatial attention",
      "TinySteelLLM: a 2-layer Transformer trained from scratch on descriptor text",
      "SteelSense-BiLSTM: 92 OpenCV descriptors turned into ~94 tokens for an attention BiLSTM",
      "Benchmarked against XGBoost, Random Forest, SVM, MobileNetV3 and ShuffleNetV2 over 5 seeds",
    ],
    result: [
      { value: "99.67%", label: "NEU-DET (5 seeds)" },
      { value: "99.02%", label: "SteelDefectX" },
      { value: "118 ms", label: "CPU inference" },
    ],
    stack: ["Python", "PyTorch", "TensorFlow", "OpenCV", "BiLSTM", "Grad-CAM"],
    diagram: [
      { label: "Steel image", kind: "in" },
      { label: "OpenCV features", kind: "aws" },
      { label: "~94 tokens", kind: "db" },
      { label: "BiLSTM", kind: "ai" },
      { label: "Defect class", kind: "out" },
    ],
  },
];

/** First entry = your current/main job. The rest = other roles and education. */
export const experience = [
  {
    role: "Research Intern",
    company: "Machine Vision & Intelligence Lab, NIT Jamshedpur",
    period: "May 2025 – Present",
    place: "On-site",
    points: [
      "Steel-defect classification on NEU-DET and SteelDefectX (3,431 images)",
      "AMFF-CNN: 92.95% macro-F1, 118 ms CPU inference",
      "SteelSense-BiLSTM: 99.67% ± 0.23 on NEU-DET over 5 seeds",
      "TinySteelLLM: a Transformer trained from scratch",
      "First-author paper accepted for publication (Springer Nature, SCIE)",
    ],
  },
  {
    role: "Research Project Intern (BIS)",
    company: "NIT Jamshedpur",
    period: "May – Aug 2026",
    place: "On-site",
    points: [
      "BPE vs SentencePiece on low-resource North-East Indian languages",
      "Compared fertility, vocabulary coverage and OOV rate across 3 languages and vocab sizes",
    ],
  },
  {
    role: "Web Development Intern",
    company: "TechMantra Global",
    period: "May – Jul 2024",
    place: "Remote",
    points: ["Node/Express API, JWT auth and a React 19 frontend"],
  },
  {
    role: "ML & Data Science Intern",
    company: "AICTE–Slash Mark",
    period: "2024 – 2025",
    place: "Remote",
    points: ["Regression, trees, K-Means, EDA and visualisation"],
  },
  {
    role: "B.Tech, Computer Science",
    company: "Arka Jain University",
    period: "2022 – 2026",
    place: "Jamshedpur",
    points: ["CGPA 8.47"],
  },
];

/** The first project gets the large card. */
export const projects = [
  {
    title: "Steel Surface Defect Detection",
    tag: "Featured · ML research · NIT Jamshedpur",
    description: "Three original defect classifiers on NEU-DET and SteelDefectX; the best, SteelSense-BiLSTM, reaches 99.67% ± 0.23. First-author paper accepted for publication.",
    stack: ["PyTorch", "TensorFlow", "OpenCV", "MobileNetV2", "BiLSTM"],
    repo: "https://github.com/RiteshKumar2e/Steel_Surface_Defect_NEU_DET-DATASET",
    live: "",
    stats: [
      ["99.67%", "NEU-DET, 5 seeds"],
      ["99.02%", "SteelDefectX"],
      ["92.95%", "AMFF-CNN macro-F1"],
      ["118 ms", "CPU inference"],
    ],
  },
  {
    title: "MobileNetV2 Defect Research",
    tag: "Computer vision · Reproducible research",
    description: "Classifies steel defects and shows where they are with Grad-CAM, on two datasets, with every baseline trained on the same frozen split and seed.",
    stack: ["TensorFlow", "MobileNetV2", "FPN", "Grad-CAM", "YOLO"],
    repo: "https://github.com/RiteshKumar2e/MobileNetV2",
    live: "",
    stats: [
      ["2", "datasets: NEU-DET + GC10-DET"],
      ["11", "classification baselines"],
      ["v8 · 11 · 12", "YOLO detection baselines"],
      ["Grad-CAM", "defect localization"],
    ],
  },
  {
    title: "QuickFix AI Customer Agent",
    tag: "Multi-agent · RAG",
    description: "Parallel AI agents triage every complaint and draft a policy-grounded reply in English, Hindi or Hinglish; caching cut replies from 2.5 s to ~0.5 s.",
    stack: ["FastAPI", "React 19", "Turso", "Groq LLaMA 3.3", "Gemini", "RAG"],
    repo: "https://github.com/RiteshKumar2e/customer-complaint-agent_new",
    live: "https://riteshkr.online",
    image: "/projects/Quickfix.png",
  },
  {
    title: "FormPilot",
    tag: "Applied NLP · RAG",
    description: "Upload documents once; a browser extension fills forms on any website from that profile, and you approve every answer.",
    stack: ["FastAPI", "React 19", "Qdrant", "Groq", "Chrome MV3"],
    repo: "https://github.com/RiteshKumar2e/Formpilot",
    live: "https://formpilot-six.vercel.app",
    image: "/images/project-formpilot.png",
  },
  {
    title: "Digital Dark Spot",
    tag: "Evidence-first LLM · Hackathon Top 10",
    description: "Finds gaps, contradictions and outdated facts across sources, with the exact quote behind every finding.",
    stack: ["React", "Node.js", "Express", "Groq"],
    repo: "https://github.com/RiteshKumar2e/DIGITAL-DARK-SPOT",
    live: "https://digital-dark-spot-tau.vercel.app",
    image: "/images/project-darkspot.png",
  },
  {
    title: "GURUKUL AI",
    tag: "AI for education · PWA",
    description: "A Hindi-first AI tutor for Classes 1–12 that keeps working offline, with a ~340 KB first load.",
    stack: ["React", "TypeScript", "Node.js", "Turso", "Groq"],
    repo: "https://github.com/RiteshKumar2e/GURUKUL-AI",
    live: "https://gurukul-ai.vercel.app",
    image: "/images/project-gurukul.png",
  },
  {
    title: "Community AI Platform",
    tag: "Full-stack · Multilingual AI",
    description: "100+ active users find 50+ government schemes, courses and jobs, with an AI assistant that answers in 5 Indian languages.",
    stack: ["FastAPI", "React", "SQLAlchemy", "Turso", "Groq", "Gemini"],
    repo: "https://github.com/RiteshKumar2e/Community-Empowering-2.0",
    live: "https://communityai.co.in",
    image: "/projects/community-ai.png",
  },
  {
    title: "SOEIT Achievement Portal",
    tag: "Full-stack · RBAC",
    description: "Students upload certificates, faculty verify them and admins see analytics, with a weekly leaderboard and one-click ATS résumé export.",
    stack: ["Node.js", "Express 5", "React 19", "Turso", "JWT"],
    repo: "https://github.com/RiteshKumar2e/SOEIT-Acheivement-portal",
    live: "https://soeit-acheivement-portal.vercel.app",
    image: "/projects/soeit.png",
  },
];

/** One look per book: the 3D book on the desk and the reader's cover share it.
    Keep the keys; change titles, subtitles and colours. */
export const bookCovers: Record<string, { title: string; sub: string; color: string }> = {
  resume: { title: "Ritesh Kumar", sub: "AI/ML & Full-Stack Engineer", color: "#1c2a5c" },
  about: { title: "About me", sub: "Who I am and how I work", color: "#22396e" },
  work: { title: "Selected work", sub: "Problems I owned", color: "#8a6420" },
  projects: { title: "Projects", sub: "Things I've shipped", color: "#7a2a22" },
  journey: { title: "My journey", sub: "How I got here", color: "#1f4a5e" },
  skills: { title: "Skills", sub: "The toolbox", color: "#6b2433" },
  contact: { title: "Contact", sub: "Let's build something", color: "#8f5a1e" },
};

/** The roadmap. 8 entries looks best. The first 4 and the rest fill two book pages. */
export const journey = [
  { year: "2022", title: "Started B.Tech CSE", place: "Arka Jain University", text: "Computer Science & Engineering; graduated with a CGPA of 8.47.", tag: "Education" },
  { year: "2024", title: "ML Intern", place: "AICTE–Slash Mark", text: "Regression, decision trees and K-Means on real datasets.", tag: "First internship" },
  { year: "2024", title: "Web Development Intern", place: "TechMantra Global", text: "A recipe API with JWT auth and a React 19 frontend.", tag: "Engineering" },
  { year: "2025", title: "Research Intern", place: "MVI Lab, NIT Jamshedpur", text: "Steel-defect models; SteelSense reached 99.67% on NEU-DET.", tag: "Research" },
  { year: "2025", title: "IBM Hackathon finalist", place: "National round", text: "Qualified through IBM HackerRank for a 24-hour national round.", tag: "Hackathon" },
  { year: "2026", title: "Shipped Community AI", place: "communityai.co.in", text: "100+ active users, help in 5 Indian languages.", tag: "Impact" },
  { year: "2026", title: "BIS research project", place: "NIT Jamshedpur", text: "Compared BPE and SentencePiece on North-East Indian languages.", tag: "NLP" },
  { year: "Next", title: "Your team?", place: "SDE · Full-Stack · AI/ML", text: "Looking for software and AI/ML engineering roles.", tag: "Open to work" },
];

export const moreRepos = [
  { name: "ArthaNova", note: "Personal finance dashboard with clear charts" },
  { name: "This portfolio", note: "React, Three.js and a FastAPI AI representative" },
];

export const skills = [
  { group: "AI & ML", items: ["PyTorch", "TensorFlow", "Keras", "scikit-learn", "OpenCV", "RAG", "LLM APIs", "Transformers"] },
  { group: "Backend", items: ["FastAPI", "Node.js", "Express", "REST APIs", "SQLAlchemy", "Pydantic", "JWT / OAuth 2.0"] },
  { group: "Frontend", items: ["React", "TypeScript", "JavaScript", "Tailwind CSS", "Vite", "Three.js"] },
  { group: "Data", items: ["PostgreSQL", "MySQL", "MongoDB", "Turso", "Qdrant", "Pandas", "NumPy"] },
  { group: "Tools & DevOps", items: ["Python", "C++", "Git", "GitHub Actions", "Docker", "Vercel", "Render"] },
];

/** Achievements section: hackathons and awards. */
export const achievements: { year: string; title: string; text: string; link: string; feature?: boolean }[] = [
  { year: "2026", title: "Hackday 2.0: Rank 10 (Top 10 Achiever)", text: "Certificate of Excellence for a Top 10 finish at Hackday 2.0, a 24-hour national online hackathon by DECODEP (19–20 Dec 2026), sponsored by Unstop, Tech Turf and UptoSkills.", link: "" },
  { year: "2026", title: "Shinchan Online Hackathon 2026: Rank 8 (Top 10)", text: "My project Digital Dark Spot placed 8th in the 24-hour Shinchan Online Hackathon by Devengers on Unstop, with Top 50 recognition.", link: "https://digital-dark-spot-tau.vercel.app", feature: true },
  { year: "2026", title: "ACE Builders Global Hackathon 2026: Top 20 Finalist", text: "Top 20 from 1,000+ project submissions and 10,000+ registrations with GURUKUL AI, organised by Codebenders.", link: "https://gurukul-ai.vercel.app" },
  { year: "2026", title: "AutonomousHacks '26: Offline Finalist", text: "Selected from 2,000+ participants for the Agentic AI track finale, organised by GDG Gandhinagar.", link: "" },
  { year: "2026", title: "AI Quiz Off 2026: Rank 11", text: "Ranked 11th of 3,410 ranked participants (16,500+ registrations from 34+ countries), by Devengers.", link: "", feature: true },
  { year: "2025", title: "IBM Hackathon 2025: National Finalist", text: "Qualified through the IBM HackerRank challenge for a 24-hour national round.", link: "" },
  { year: "2026", title: "Hack in Hills '26: Top 500 Teams", text: "Shortlisted in the top 500 teams from 10,000+ registered developers and thousands of PPT submissions. National-level, powered by TinyFish, 20–21 Nov 2026.", link: "" },
  { year: "2025 & 2026", title: "Naukri Campus Young Turks: 98.61 & 97.01 percentile", text: "Certificates of Merit in India's largest skill contest: 98.61 percentile in 2025, 97.01 percentile in 2026 (presented by HCLTech).", link: "" },
  { year: "", title: "CodeFest, Arka Jain University: 2nd place", text: "Runner-up in the Engineering Day coding competition.", link: "" },
  { year: "NPTEL", title: "NPTEL: Database Management Systems", text: "Earned the NPTEL certificate in Database Management Systems through the NPTEL online learning platform.", link: "" },
  { year: "NPTEL", title: "NPTEL: Ethical Hacking", text: "Earned the NPTEL certificate in Ethical Hacking through the NPTEL online learning platform.", link: "" },
];

/** Research papers. */
export const publications = [
  { title: "SteelSense: A BiLSTM-Based Feature Prompt Learning Framework for Steel Surface Defect Classification with Auxiliary Localization", venue: "Discover Computing, Springer Nature (SCIE-indexed)", role: "First author", status: "Accepted for publication" },
  { title: "Reliability-Weighted Morphological Evidence and Ontology-Graph Reasoning for Explainable Steel Surface Defect Inspection: A Controlled Evaluation", venue: "Int. J. of Advanced Manufacturing Technology, Springer Nature", role: "Co-author", status: "Under review" },
  { title: "SDF-YOLO: Residual Integration of Spatial Context into a Pretrained Detector for Steel Surface Defect Detection", venue: "SN Computer Science, Springer Nature", role: "Co-author", status: "Under review" },
  { title: "Risk-Controlled Selective Inspection for Steel Surface Defect Detection Across Multiple Datasets", venue: "IJCIS, Springer Nature", role: "Co-author", status: "Under review" },
  { title: "A Local Feature-Prompt Transformer Framework for Steel Surface Defect Classification & Localization using LLM-Based Steel Surface Defect Detection", venue: "MAI-2026, SVNIT Surat (Sep 2026)", role: "Co-author", status: "Presented" },
];

/** Leadership roles. */
export const leadership = [
  { role: "General Secretary (2026–present) · President (2025)", org: "Code & Compute Society, Arka Jain University" },
  { role: "Community Lead", org: "Google Developer Groups on Campus, Arka Jain University" },
  { role: "Organiser, Hack Horizon 2.0 (2026)", org: "National-level hackathon: 170+ teams, 750+ participants" },
  { role: "Organiser, Hack Horizon 1.0 (2025)", org: "University-level hackathon" },
];

/** The latest news, shown once per browser as a small card after the page loads.
 *  Change `id` when there is a new update, so returning visitors see it too. */
export const announcement = {
  id: "steelsense-accepted-2026-12",
  label: "New update",
  title: "First-author paper accepted",
  text: "SteelSense: a BiLSTM-based feature prompt learning framework for steel surface defect classification, accepted in Discover Computing (Springer Nature, SCIE-indexed).",
  cta: "See my research",
  target: "achievements",
};
