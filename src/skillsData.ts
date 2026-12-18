import type { IconType } from "react-icons";
import {
  SiReact, SiJavascript, SiTypescript, SiThreedotjs, SiNodedotjs, SiMongodb, SiHtml5, SiCss,
  SiPython, SiTensorflow, SiCplusplus, SiPytorch, SiPandas, SiNumpy,
  SiMysql, SiGit, SiGithub, SiGooglecloud, SiJupyter, SiOpencv,
  SiExpress, SiScikitlearn, SiKeras, SiFastapi, SiPostgresql,
  SiJsonwebtokens, SiSqlalchemy, SiPydantic, SiPlotly, SiHuggingface,
  SiGooglegemini, SiMui, SiTurso, SiDocker, SiRender,
  SiVercel, SiBrevo, SiGoogle, SiReactrouter, SiGithubactions,
} from "react-icons/si";
import { VscVscode } from "react-icons/vsc";
import {
  FaLaptopCode, FaServer, FaDatabase, FaBrain, FaTools, FaCloud,
  FaCodeBranch, FaCube, FaGlobe, FaShapes, FaLayerGroup,
  FaEye, FaLanguage, FaNetworkWired, FaChartLine, FaChartBar, FaTree, FaSitemap,
  FaBolt, FaBullseye, FaMobileAlt, FaMemory, FaRedoAlt,
  FaTachometerAlt, FaStream, FaCubes, FaUserShield, FaProjectDiagram,
} from "react-icons/fa";

/* The interactive skill explorer: click a skill to see how well I know it and
   where I used it, then click a project for the step-by-step story.
   Keys of projectDetails must match the `project` names in each skill's usedIn. */

export type Level = "Proficient" | "Good" | "Decent" | "Coursework" | "Interest";
export type Use = { project: string; detail: string };
export type Skill = { name: string; icon: IconType; color: string; level?: Level; description: string; usedIn?: Use[] };
export type SkillGroup = { title: string; icon: IconType; skills: Skill[] };
export type ProjectStory = { role: string; code: string; live: string; summary: string; steps: { title: string; text: string }[] };

const INK = "#16181d"; // for logos that are black/white by brand

export const projectDetails: Record<string, ProjectStory> = {
  "Community AI Platform": {
    role: "Full-Stack Developer",
    code: "https://github.com/RiteshKumar2e/Community-Empowering-2.0",
    live: "https://communityai.co.in",
    summary: "Imagine one friendly website that tells people exactly which government schemes, courses, and jobs are out there for them — and talks to them in their own language. More than 100 people use it actively today.",
    steps: [
      { title: "Understanding the real problem", text: "Government help often exists, but people never find it: details are spread across dozens of sites, written in complex English, and buried inside PDFs. I designed the product around one simple question — 'what is out there for me, and how do I get it?'" },
      { title: "An assistant that speaks your language", text: "The centrepiece is an AI assistant that answers in 5 Indian languages. It tries Amazon Q first, then Groq, then Gemini — so if one service is down, the next one quietly takes over." },
      { title: "Keeping the catalogue fresh on its own", text: "An automated content scanner pulls new schemes and courses from 2 outside sources (the News and YouTube APIs), adds them to the platform, and emails summaries through Brevo — no manual updating needed." },
      { title: "A fast, careful backend", text: "The FastAPI backend has 27 REST endpoints built on async I/O, with background tasks for email, connection pooling, and indexed queries, so it stays quick as more people use it." },
      { title: "Locking the doors", text: "Logins use JWT tokens and bcrypt-hashed passwords, every request is checked by Pydantic before it touches the database, and rate limiting stops anyone from hammering the API." },
      { title: "Live for real users", text: "The React frontend is live at communityai.co.in, where 100+ active users browse 50+ schemes, courses, and jobs." },
    ],
  },
  "QuickFix AI Customer Agent": {
    role: "Solo Developer",
    code: "https://github.com/RiteshKumar2e/customer-complaint-agent_new",
    live: "https://riteshkr.online",
    summary: "Picture a support desk where every complaint is read by a small team of AI helpers at the same moment — one works out the category, one reads the mood, one decides how urgent it is — and then a reply is drafted straight from the company's own policy. That is QuickFix, and it works in English, Hindi, and Hinglish.",
    steps: [
      { title: "The everyday frustration", text: "When you complain to a company, you wait, repeat yourself, and often get different answers from different people. I set out to make support that is quick, consistent, and grounded in the actual rules." },
      { title: "Three agents working in parallel", text: "An async orchestrator sends each complaint to category, sentiment, and priority agents at the same time, so the system understands what the problem is, how the customer feels, and how urgent it is — all at once." },
      { title: "Reading the rulebook with RAG", text: "RAG (Retrieval-Augmented Generation) means the AI first looks up the company's policy in a ChromaDB vector store and then drafts its reply from it — so answers are policy-grounded instead of guessed." },
      { title: "Never going down: a 3-tier fallback", text: "Groq's LLaMA 3.3 answers first. If it fails or hits a rate limit, Gemini 2.0 Flash takes over (rotating across several keys), and if the cloud is unavailable, a local TF-IDF/TextBlob model still processes the complaint." },
      { title: "Making it 5× faster", text: "An in-memory cache remembers repeated questions, cutting API response time from 2.5 seconds to about 0.5 seconds." },
      { title: "Secure by default", text: "The REST APIs are protected with Google OAuth 2.0 plus email OTP, and JWT-based role access control decides who can see what. It runs on FastAPI, SQLAlchemy, and Turso, with a React 19 frontend, containerized with Docker." },
    ],
  },
  "Steel Surface Defect Detection": {
    role: "Research Intern · NIT Jamshedpur",
    code: "https://github.com/RiteshKumar2e/Steel_Surface_Defect_NEU_DET-DATASET",
    live: "",
    summary: "On a steel production line, tiny scratches and cracks can ruin a whole batch — and people inspecting fast-moving sheets get tired and miss things. At NIT Jamshedpur I built three different AI 'inspectors' for this, and the best one is right 99.67% of the time.",
    steps: [
      { title: "Why this matters", text: "Manual quality control is slow, costly, and inconsistent. I worked on two public datasets — NEU-DET and SteelDefectX, 1,800 and 1,631 images — as research at the Machine Vision & Intelligence Lab, NIT Jamshedpur." },
      { title: "Model 1 — AMFF-CNN", text: "A compact 3.4-million-parameter network (MobileNetV2 + a Feature Pyramid Network) that looks at each image at several zoom levels and uses attention to focus on what matters. It reached 92.95% macro-F1 on a leakage-free test split, runs in 118 ms on a plain CPU, and Grad-CAM shows where it is looking." },
      { title: "Testing it honestly", text: "I compared 6 versions of the design across 3 random seeds, so the results reflect the architecture, not luck." },
      { title: "Model 2 — TinySteelLLM", text: "A different idea: describe each image with ~30 hand-measured features (edges, texture, frequency, region stats) written as short text, then classify that text with a small Transformer I trained from scratch — no pretrained weights, no outside APIs." },
      { title: "Model 3 — SteelSense-BiLSTM", text: "I scaled that idea to 92 features and a 1.75-million-parameter BiLSTM. It scored 99.67% ± 0.23 on NEU-DET and 99.02% ± 0.40 on SteelDefectX across 5 seeds, and beat XGBoost, Random Forest, SVM, MobileNetV3, and ShuffleNetV2." },
      { title: "Where it stands", text: "The work is a first-author paper accepted for publication in Discover Computing (Springer Nature, SCIE-indexed), 2026." },
    ],
  },
  "GURUKUL AI": {
    role: "Solo Developer · ACE Builders Global Hackathon 2026",
    code: "https://github.com/RiteshKumar2e/GURUKUL-AI",
    live: "https://gurukul-ai.vercel.app",
    summary: "Many school students in India study on a shared, cheap phone with patchy internet and nobody at home to ask when they get stuck. GURUKUL AI is a Hindi-first tutor for Classes 1 to 12 built for exactly those conditions.",
    steps: [
      { title: "Hindi first", text: "The tutor answers in Hindi by default, with Hinglish and English one tap away, and can also reply in Telugu." },
      { title: "Hints before answers", text: "It gives a hint first, then a step-by-step solution, then a follow-up question, pitched at the student's own class, board and subjects." },
      { title: "Ask by voice or photo", text: "Students can speak a question or photograph it from a book; the photo is compressed on the phone and the extracted text can be corrected before asking." },
      { title: "Honest about AI", text: "A deterministic calculator re-checks the tutor's final number, and uncertain or unverified answers are labelled." },
      { title: "Works on a weak network", text: "Lessons and adaptive practice are stored in IndexedDB and keep working offline. The first visit downloads about 340 KB, measured on a 400 kbps connection." },
      { title: "Safe for minors", text: "Students give only a name and username. Guardians link with a 6-character code and see progress, never the tutor conversations." },
    ],
  },
  "Digital Dark Spot": {
    role: "Solo Developer · Shinchan Online Hackathon 2026, Rank 8",
    code: "https://github.com/RiteshKumar2e/DIGITAL-DARK-SPOT",
    live: "https://digital-dark-spot-tau.vercel.app",
    summary: "Search engines find pages and summarisers condense them, but neither tells you what is missing, where sources disagree, or what is out of date. Digital Dark Spot reviews the sources you collect and shows exactly that, with the evidence behind every finding.",
    steps: [
      { title: "Collect", text: "Ask a question and add sources: web pages, PDF links, uploaded PDFs, pasted text, or web-search results through Tavily or Serper." },
      { title: "Find the gaps", text: "It reports topics no source covers, values mentioned without specifics, and critical topics backed by only one source." },
      { title: "Spot contradictions", text: "Deadlines, amounts, fees, limits and document lists are compared across sources. Last year's deadline is marked as a different cycle, not a contradiction." },
      { title: "Evidence for everything", text: "Every finding opens the full source text with the exact passage highlighted. AI quotes are checked word for word, with a rule-based fallback when the AI is unavailable." },
      { title: "Verify before you act", text: "Findings become a prioritised checklist and an exportable report. It says 'not found in the sources reviewed', never 'this does not exist'." },
    ],
  },
  "MobileNetV2 Defect Research": {
    role: "Research Intern · NIT Jamshedpur",
    code: "https://github.com/RiteshKumar2e/MobileNetV2",
    live: "",
    summary: "A reproducible research pipeline that classifies steel-surface defects and shows where they are, on two datasets, with every number in the paper produced by a single notebook.",
    steps: [
      { title: "Two datasets, one contract", text: "NEU-DET (6 classes, 1,800 images) and GC10-DET (10 classes, 2,304 images after cleaning) share the same directory layout, so every function works on both." },
      { title: "The architecture", text: "A MobileNetV2 backbone feeds a lightweight FPN, with pluggable fusion attention (SE, CBAM, ECA, CoordAtt, EMA and the proposed AMFF), a SEAM spatial gate and CSAF cross-scale fusion." },
      { title: "Localization, honestly reported", text: "Defect regions come from Grad-CAM heatmaps after classification and are reported separately from supervised detection, never mixed up with it." },
      { title: "Fair baselines", text: "11 classification baselines plus YOLOv8/11/12 and a custom FCOS-style detector, all trained on the same frozen split, schedule and seed." },
      { title: "Clean data", text: "Preparing GC10-DET meant fixing a class-name typo, a garbage annotation and 12 filenames reused across class folders." },
    ],
  },
  FormPilot: {
    role: "Solo Developer",
    code: "https://github.com/RiteshKumar2e/Formpilot",
    live: "https://formpilot-six.vercel.app",
    summary: "Students and job seekers type the same facts into portal after portal. FormPilot lets you build a verified profile once and reuse it on any form.",
    steps: [
      { title: "Read your documents", text: "Pattern rules and a Groq LLM with a strict JSON schema pull name, education, experience and skills from uploaded PDFs." },
      { title: "Catch conflicts", text: "When two documents disagree, say on a date of birth, both values are shown with their sources and your choice is applied everywhere." },
      { title: "Understand any form", text: "Form labels are matched by wording, then by meaning with local embeddings, and the closest document passages are retrieved from Qdrant (RAG)." },
      { title: "Fill anywhere", text: "A Chrome/Edge extension fills forms on any website with no site-specific code, and Smart Answers drafts open-ended responses with sources shown." },
      { title: "You stay in control", text: "Every answer is reviewed and approved by you. FormPilot never submits anything, and files and personal data are encrypted at rest." },
    ],
  },
  "This Portfolio": {
    role: "Developer",
    code: "https://github.com/RiteshKumar2e",
    live: "https://riteshkr.info",
    summary: "The site you are on right now: a night-time desk you scroll through, with a 3D scene, scroll-driven motion and an AI that answers questions about my work.",
    steps: [
      { title: "React 19, TypeScript and Vite", text: "The page is a typed React app built with Vite, split into small components, with all the content in one data file." },
      { title: "A 3D desk with Three.js", text: "The desk, lamp and monitor are a real 3D scene rendered with React Three Fiber; the monitor even shows my résumé." },
      { title: "Motion with GSAP and Lenis", text: "GSAP ScrollTrigger drives the pinned sections and reveals, and Lenis gives the smooth scrolling." },
      { title: "An AI representative", text: "The Ask AI chat streams answers from a FastAPI service on Render that only uses facts from my résumé and says when it doesn't know." },
      { title: "This skill explorer", text: "Click a skill, see how well I know it and where I used it, then open a project for the full story." },
    ],
  },
  "SOEIT Achievement Portal": {
    role: "Full-Stack Developer",
    code: "https://github.com/RiteshKumar2e/SOEIT-Acheivement-portal",
    live: "https://soeit-acheivement-portal.vercel.app",
    summary: "Imagine a college where every student's achievements are scattered across emails, spreadsheets, and paperwork. I built the achievement portal for Arka Jain University's School of Engineering & IT so students upload once, faculty verify, and everyone can see the record.",
    steps: [
      { title: "The everyday challenge", text: "Managing achievements by hand is slow and error-prone: students lose track of certificates, and faculty spend hours verifying records." },
      { title: "Three roles, one workflow", text: "Students upload certificates, faculty verify them, and admins manage users and view analytics. JWT-based role access control keeps each role to what it should see." },
      { title: "Points and a weekly leaderboard", text: "Every verified achievement earns points by category, and those points feed a weekly leaderboard that makes progress visible." },
      { title: "More than records", text: "The portal also hosts a hub of 90+ curated hackathons and exports a one-click ATS resume in DOCX or PDF." },
      { title: "Fast at scale", text: "The stateless REST backend (Node.js, Express 5, Turso) uses SQL indexes for sub-100 ms lookups on 10k+ records, and stores certificates as BLOBs." },
    ],
  },
  ArthaNova: {
    role: "Full-Stack Developer",
    code: "https://github.com/RiteshKumar2e/ArthaNova",
    live: "https://arthanova.vercel.app",
    summary: "Understanding personal finances should not require complicated spreadsheets. ArthaNova turns financial data into simple dashboards that help users track spending, follow trends and make better decisions.",
    steps: [
      { title: "The everyday problem", text: "Most people know where they earn money but struggle to see where it actually goes, and traditional finance tools feel overwhelming." },
      { title: "Making the numbers meaningful", text: "An intuitive dashboard organizes financial information into simple charts, summaries and visual reports." },
      { title: "Interactive and live", text: "Reusable React components talk to backend APIs to fetch, update and display data, so users always see the latest numbers." },
      { title: "Designed for every device", text: "The interface adapts to desktops, tablets and phones, and the modular structure makes new features easy to add." },
    ],
  },
};

export const skillGroups: SkillGroup[] = [
  {
    title: "Frontend Development",
    icon: FaLaptopCode,
    skills: [
      { name: "React Router", icon: SiReactrouter, color: "#CA4245", description: "Client-side routing for multi-page React apps, including protected routes.", usedIn: [
        { project: "Recipe Discovery App (TechMantra)", detail: "7 pages with protected dashboard and profile routes and a Context API auth store." },
      ] },
      { name: "React.js", icon: SiReact, color: "#149eca", level: "Decent", description: "Most of my frontend projects are built with React because it makes scalable, maintainable applications easier. I regularly work with reusable components, hooks, routing, API integration and responsive layouts.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "Built responsive role-based dashboards, reusable components, and integrated REST APIs for the student achievement system." },
        { project: "QuickFix AI Customer Agent", detail: "Developed the AI support interface with dynamic ticket management, authentication, and real-time API communication." },
        { project: "Community AI Platform", detail: "Created multilingual dashboards, interactive interfaces, and AI-powered features with reusable components." },
        { project: "This Portfolio", detail: "Built this page in React 19 and TypeScript, with reusable components and a fully responsive layout." },
        { project: "ArthaNova", detail: "Built financial dashboards, interactive data visualizations, and responsive interfaces wired to the backend." },
      ] },
      { name: "JavaScript", icon: SiJavascript, color: "#e0b400", level: "Decent", description: "The language behind all my frontend work — ES6+, async/await, and the React ecosystem.", usedIn: [
        { project: "All web projects", detail: "Client-side logic, API integration, and interactivity across every React app I've shipped." },
        { project: "This Portfolio", detail: "Powers the chat client and the interactions on this page." },
      ] },
      { name: "TypeScript", icon: SiTypescript, color: "#3178C6", level: "Decent", description: "Typed JavaScript, so mistakes show up in the editor instead of in front of users.", usedIn: [
        { project: "GURUKUL AI", detail: "Typed frontend for the offline-first tutor." },
        { project: "This Portfolio", detail: "The whole page, from the data file to the 3D scene, is written in TypeScript." },
      ] },
      { name: "Three.js", icon: SiThreedotjs, color: INK, level: "Decent", description: "3D graphics in the browser, through React Three Fiber.", usedIn: [
        { project: "This Portfolio", detail: "The night desk, lamp and monitor you scrolled past are a live Three.js scene." },
      ] },
      { name: "HTML5", icon: SiHtml5, color: "#E34F26", level: "Good", description: "The foundation of every web interface I build: semantic, well-structured markup that is accessible, responsive and SEO-friendly.", usedIn: [
        { project: "All Projects", detail: "Semantic HTML5 for the structure of every web application, keeping it accessible and maintainable." },
      ] },
      { name: "CSS3", icon: SiCss, color: "#1572B6", level: "Good", description: "Modern responsive styling with flexbox, grid and animations, by hand or with Tailwind CSS.", usedIn: [
        { project: "All Projects", detail: "Responsive layouts, reusable components, animations, and a consistent design across every project." },
      ] },
      { name: "MUI", icon: SiMui, color: "#007FFF", level: "Decent", description: "Material UI component library for consistent, accessible React interfaces without hand-rolling every control.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "MUI components for the dashboard tables, forms, and dialogs across the three user roles." },
      ] },
    ],
  },
  {
    title: "Backend Development",
    icon: FaServer,
    skills: [
      { name: "Node.js", icon: SiNodedotjs, color: "#339933", level: "Good", description: "JavaScript runtime I use for backend services, scripts, and the build tooling behind my frontends.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "Stateless REST backend with sub-100 ms lookups on 10k+ records." },
        { project: "Recipe Discovery App (TechMantra)", detail: "5 REST endpoints for search, lookup, and auth, with a hybrid local + TheMealDB search layer." },
      ] },
      { name: "FastAPI", icon: SiFastapi, color: "#009688", level: "Good", description: "My go-to Python framework for fast, async REST APIs with built-in request validation.", usedIn: [
        { project: "Community AI Platform", detail: "Built the async API backend with SQLAlchemy and JWT security." },
        { project: "QuickFix AI Customer Agent", detail: "Served the agentic RAG system through FastAPI endpoints." },
        { project: "This Portfolio", detail: "The Ask AI service streams its answers from a FastAPI backend." },
      ] },
      { name: "Express.js", icon: SiExpress, color: INK, level: "Good", description: "Minimal Node.js framework for lightweight REST APIs and web servers.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "Express 5 REST backend with JWT-based RBAC and BLOB certificate storage." },
        { project: "Recipe Discovery App (TechMantra)", detail: "Search, lookup, and auth routes for the recipe app." },
      ] },
      { name: "Python", icon: SiPython, color: "#3776AB", level: "Proficient", description: "My primary language for AI/ML, data science, and backend development.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Built the full PyTorch training and inference pipeline." },
        { project: "FormPilot", detail: "Wrote the FastAPI backend: document extraction, RAG field mapping and 72 pytest tests." },
        { project: "MobileNetV2 Defect Research", detail: "Built the full reproducible pipeline (data, model, training, evaluation, ablations) in one notebook." },
      ] },
      { name: "JWT", icon: SiJsonwebtokens, color: "#D63AFF", level: "Decent", description: "Token-based authentication for securing APIs and managing user sessions.", usedIn: [
        { project: "Community AI Platform", detail: "Secured the FastAPI backend with JWT-based auth on protected routes." },
      ] },
      { name: "Pydantic", icon: SiPydantic, color: "#E92063", level: "Good", description: "Python data-validation library that enforces correct, typed data at the edges of an API.", usedIn: [
        { project: "Community AI Platform", detail: "Validated every incoming request before it ever reached the database." },
      ] },
      { name: "C++", icon: SiCplusplus, color: "#00599C", level: "Good", description: "My language for data structures, algorithms, and performance-focused problem solving.", usedIn: [
        { project: "DSA & Problem Solving", detail: "Core language for competitive programming and coursework." },
      ] },
      { name: "Google OAuth 2.0", icon: SiGoogle, color: "#4285F4", level: "Good", description: "Sign-in with Google — delegated authentication so users never hand my apps a password.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Google OAuth 2.0 alongside email OTP, backed by JWT role-based access control." },
        { project: "SOEIT Achievement Portal", detail: "Institutional Google sign-in for students, faculty, and admins." },
      ] },
      { name: "Brevo", icon: SiBrevo, color: "#0B996E", level: "Decent", description: "Transactional email/SMTP service for OTPs, verification mails, and system notifications.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Delivered login OTPs and complaint status notifications over Brevo SMTP." },
        { project: "SOEIT Achievement Portal", detail: "Sent verification and status-update emails to students and faculty." },
      ] },
    ],
  },
  {
    title: "Database & Cloud",
    icon: FaCloud,
    skills: [
      { name: "PostgreSQL", icon: SiPostgresql, color: "#336791", level: "Decent", description: "Relational database for structured, query-heavy applications, accessed through SQLAlchemy in my Python backends." },
      { name: "MongoDB", icon: SiMongodb, color: "#47A248", level: "Good", description: "NoSQL document database for flexible, schema-less data models." },
      { name: "MySQL", icon: SiMysql, color: "#4479A1", level: "Good", description: "Relational database for transactional web applications." },
      { name: "SQLAlchemy", icon: SiSqlalchemy, color: "#D71F00", level: "Good", description: "Python ORM for clean, type-safe database access without writing raw SQL.", usedIn: [
        { project: "Community AI Platform", detail: "Modeled and queried the database through async SQLAlchemy." },
      ] },
      { name: "GCP Cloud", icon: SiGooglecloud, color: "#4285F4", level: "Decent", description: "Google Cloud Platform for hosting, deployment, and managed services." },
      { name: "GitHub Pages", icon: SiGithub, color: INK, level: "Good", description: "Static hosting for deploying frontend projects straight from a repository." },
      { name: "SQL", icon: FaDatabase, color: "#4479A1", level: "Good", description: "The query language behind every relational database I use — joins, aggregates, indexing, and query tuning.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "SQL indexes for sub-100 ms lookups on 10k+ records." },
        { project: "Community AI Platform", detail: "Indexed Turso SQL behind 27 async endpoints." },
      ] },
      { name: "Turso (LibSQL)", icon: SiTurso, color: "#11a88a", level: "Good", description: "Edge-hosted SQLite (LibSQL) — my default database for shipping full-stack apps without running a DB server.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Stored complaints, users, and agent state on Turso." },
        { project: "Community AI Platform", detail: "Backed the scheme catalogue and chat history." },
        { project: "SOEIT Achievement Portal", detail: "Held achievements, certificates, and role data for all three dashboards." },
      ] },
      { name: "Render", icon: SiRender, color: INK, level: "Good", description: "Cloud platform where I host my FastAPI and Node backends, including this portfolio's API.", usedIn: [
        { project: "This Portfolio", detail: "The backend powering the AI representative runs on Render." },
      ] },
      { name: "Vercel", icon: SiVercel, color: INK, level: "Good", description: "Frontend hosting with instant deploys straight from a Git push.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "Live frontend deployed on Vercel." },
        { project: "GURUKUL AI", detail: "Deployed on Vercel." },
      ] },
    ],
  },
  {
    title: "Data Science & AI",
    icon: FaBrain,
    skills: [
      { name: "Deep Learning", icon: FaBrain, color: "#FF6F00", level: "Decent", description: "Designing and training neural networks for computer-vision and prediction tasks.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Built AMFF-CNN and SteelSense-BiLSTM — 99.67% ± 0.23 on NEU-DET." },
        { project: "MobileNetV2 Defect Research", detail: "MobileNetV2 + FPN with pluggable fusion attention, compared against 11 classification baselines." },
      ] },
      { name: "TensorFlow", icon: SiTensorflow, color: "#FF6F00", level: "Good", description: "Framework for building and training deep-learning models and experimenting with architectures.", usedIn: [
        { project: "MobileNetV2 Defect Research", detail: "Built the MobileNetV2 + FPN/SEAM/CSAF/AMFF classifier and every baseline in TensorFlow." },
        { project: "Steel Surface Defect Detection", detail: "AMFF-CNN was built in TensorFlow/Keras." },
      ] },
      { name: "PyTorch", icon: SiPytorch, color: "#EE4C2C", level: "Decent", description: "My preferred deep-learning framework for research-style model building and training.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Trained TinySteelLLM (a 2-layer Transformer from scratch) and SteelSense-BiLSTM." },
        { project: "MobileNetV2 Defect Research", detail: "Ran the Ultralytics YOLO detection baselines and the SDF-YOLO prototype." },
      ] },
      { name: "CNN", icon: SiKeras, color: "#D00000", level: "Decent", description: "Convolutional neural networks for image classification and detection.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Designed the AMFF-CNN with attention-based multi-scale fusion." },
        { project: "MobileNetV2 Defect Research", detail: "MobileNetV2 backbone tapped at 4 strides feeding a lightweight feature pyramid." },
      ] },
      { name: "OpenCV", icon: SiOpencv, color: "#5C3EE8", level: "Good", description: "Computer-vision toolkit for image processing and feature extraction.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Extracted the handcrafted descriptors (edges, GLCM texture, FFT, region stats) behind TinySteelLLM and SteelSense-BiLSTM." },
      ] },
      { name: "Scikit-learn", icon: SiScikitlearn, color: "#F7931E", level: "Good", description: "Classic ML toolkit for modeling, evaluation, and preprocessing on tabular data.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Random Forest and SVM baselines on the handcrafted descriptors." },
      ] },
      { name: "Pandas", icon: SiPandas, color: "#150458", level: "Good", description: "Data wrangling and analysis on tabular datasets.", usedIn: [
        { project: "MobileNetV2 Defect Research", detail: "Built the per-run logs and the CSV comparison tables across all baselines." },
      ] },
      { name: "NumPy", icon: SiNumpy, color: "#4D77CF", level: "Good", description: "Numerical computing and array operations that underpin my ML pipelines.", usedIn: [
        { project: "All ML projects", detail: "Vectorized math and array handling across every model I build." },
      ] },
      { name: "Machine Learning", icon: FaChartLine, color: "#FF6F00", level: "Decent", description: "Training models that learn patterns from data to make predictions and classifications.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Benchmarked against XGBoost, Random Forest and SVM baselines." },
        { project: "MobileNetV2 Defect Research", detail: "Every baseline trained on the same frozen split, augmentation, schedule and seed." },
      ] },
      { name: "Generative AI (LLMs)", icon: SiGooglegemini, color: "#8E75B2", level: "Good", description: "Building with large language models — Gemini and LLaMA — for chat, reasoning, and AI agents.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Runs the category, sentiment, and priority agents on Groq LLaMA 3.3 and Gemini 2.0 Flash." },
        { project: "Community AI Platform", detail: "Drives the 5-language assistant through an Amazon Q → Groq → Gemini fallback." },
        { project: "GURUKUL AI", detail: "Hint-first tutor on Groq with a Gemini fallback, pitched at each student's class." },
        { project: "Digital Dark Spot", detail: "Groq finds gaps and contradictions; every quote is checked word for word against the source." },
      ] },
      { name: "RAG", icon: FaNetworkWired, color: "#10A37F", level: "Good", description: "Retrieval-Augmented Generation — grounding an LLM's answers in real source documents so it doesn't guess.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Made every agent policy-aware by retrieving real policy docs from ChromaDB before answering." },
        { project: "FormPilot", detail: "Retrieves the closest document passages from Qdrant to fill each form field." },
      ] },
      { name: "NLP", icon: FaLanguage, color: "#4B8BBE", level: "Good", description: "Natural Language Processing — teaching machines to understand, compare, and score human text.", usedIn: [
        { project: "FormPilot", detail: "Matches differently worded form labels to profile fields by wording, then by meaning." },
        { project: "Digital Dark Spot", detail: "Compares deadlines, amounts and document lists across sources to flag contradictions." },
        { project: "BIS Research Project (NIT Jamshedpur)", detail: "Compared BPE and SentencePiece tokenization for low-resource North-East Indian languages: fertility, vocabulary coverage and OOV rate." },
      ] },
      { name: "Transformers", icon: SiHuggingface, color: "#d99a00", level: "Good", description: "Modern neural architectures (via Hugging Face) that turn text into meaning-rich embeddings.", usedIn: [
        { project: "FormPilot", detail: "Local bge-small-en-v1.5 embeddings to match form fields by meaning." },
        { project: "Steel Surface Defect Detection", detail: "TinySteelLLM: a 2-layer, 4-head Transformer encoder trained from scratch." },
      ] },
      { name: "Computer Vision", icon: FaEye, color: "#5C3EE8", level: "Decent", description: "Enabling software to interpret images — detection, recognition, and classification.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Spotted fine surface defects from production-line images." },
        { project: "MobileNetV2 Defect Research", detail: "Located defects with Grad-CAM, with no bounding-box supervision." },
      ] },
      { name: "XGBoost", icon: FaTree, color: "#337AB7", level: "Good", description: "Gradient-boosted decision trees — a top performer for structured, tabular prediction.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "XGBoost baseline on the handcrafted descriptors, benchmarked against SteelSense." },
      ] },
      { name: "LightGBM", icon: FaSitemap, color: "#02a383", level: "Decent", description: "A fast, efficient gradient-boosting framework for large tabular datasets." },
      { name: "Plotly", icon: SiPlotly, color: "#3F4F75", level: "Decent", description: "Interactive data-visualization library for turning results into readable, explorable charts." },
      { name: "Data Analysis", icon: FaChartBar, color: "#150458", level: "Good", description: "Cleaning, exploring, and drawing insight from raw datasets before any modeling begins.", usedIn: [
        { project: "MobileNetV2 Defect Research", detail: "Cleaned GC10-DET: a class-name typo, a garbage annotation and 12 colliding filenames." },
      ] },
      { name: "Keras", icon: SiKeras, color: "#D00000", level: "Good", description: "High-level API over TensorFlow for assembling and training networks quickly.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Built the AMFF-CNN variants for a 6-variant ablation across 3 seeds." },
      ] },
      { name: "MobileNetV2", icon: FaMobileAlt, color: "#00A98F", level: "Good", description: "A lightweight CNN backbone built for edge devices — high accuracy at a fraction of the compute.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Backbone of AMFF-CNN, chosen so the model can run on a production line rather than a server farm." },
      ] },
      { name: "FPN", icon: FaLayerGroup, color: "#0EA5E9", level: "Good", description: "Feature Pyramid Network — lets a model see the same image at several scales, so both large blotches and hairline cracks get caught.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Multi-scale feature extraction on top of the MobileNetV2 backbone." },
      ] },
      { name: "Attention Mechanisms", icon: FaBullseye, color: "#F59E0B", level: "Decent", description: "Teaching a network where to look — weighting the parts of an image or sequence that actually carry the signal.", usedIn: [
        { project: "Steel Surface Defect Detection", detail: "Channel/spatial attention with learned cross-scale weights in AMFF-CNN, and an attention BiLSTM in SteelSense." },
      ] },
      { name: "Gemini API", icon: SiGooglegemini, color: "#8E75B2", level: "Good", description: "Google's LLM API — for reasoning, chat, and structured extraction.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Second tier of the 3-tier fallback chain behind Groq LLaMA 3.3." },
        { project: "Community AI Platform", detail: "Powers source-attributed multilingual Q&A." },
      ] },
      { name: "Groq API", icon: FaBolt, color: "#F55036", level: "Good", description: "Ultra-low-latency LLM inference (LLaMA 3.3) — the first tier of my model fallback chains.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "First tier of the fallback chain; an in-memory cache cut responses from 2.5 s to ~0.5 s." },
        { project: "Community AI Platform", detail: "Second stop in the Amazon Q → Groq → Gemini fallback pipeline." },
        { project: "FormPilot", detail: "Extracts profile fields from documents with a strict JSON schema." },
      ] },
    ],
  },
  {
    title: "System Design",
    icon: FaProjectDiagram,
    skills: [
      { name: "Caching", icon: FaMemory, color: "#b0874f", description: "Keeping hot answers in memory so repeated work is skipped.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "In-memory cache for repeated queries cut API response time from 2.5 s to ~0.5 s." },
      ] },
      { name: "Fault Tolerance & Fallbacks", icon: FaRedoAlt, color: "#d0703a", description: "Designing so one failing dependency does not take the product down.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "3-tier LLM fallback: Groq LLaMA 3.3 → Gemini 2.0 Flash (multi-key rotation) → local TF-IDF/TextBlob." },
        { project: "Community AI Platform", detail: "Amazon Q → Groq → Gemini fallback behind the multilingual assistant." },
      ] },
      { name: "Rate Limiting", icon: FaTachometerAlt, color: "#6f7a4e", description: "Protecting APIs from abuse and runaway clients.", usedIn: [
        { project: "Community AI Platform", detail: "Rate limiting on the public FastAPI endpoints." },
      ] },
      { name: "Async I/O & Concurrency", icon: FaStream, color: "#b0874f", description: "Doing independent work in parallel instead of waiting in line.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Async orchestrator runs category, sentiment, and priority agents in parallel." },
        { project: "Community AI Platform", detail: "27 async REST endpoints with background email tasks and connection pooling." },
      ] },
      { name: "Stateless Services", icon: FaCubes, color: "#6f7a4e", description: "Servers that keep no session state, so they scale and restart cleanly.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "Stateless REST backend with JWT auth." },
        { project: "Recipe Discovery App (TechMantra)", detail: "Stateless JWT auth with a 1-hour expiry." },
      ] },
      { name: "RBAC", icon: FaUserShield, color: "#d0703a", description: "Role-based access control — each role sees and does only what it should.", usedIn: [
        { project: "SOEIT Achievement Portal", detail: "Student, faculty, and admin roles enforced with JWT-based RBAC." },
        { project: "QuickFix AI Customer Agent", detail: "JWT-based RBAC behind Google OAuth 2.0 + email OTP." },
      ] },
    ],
  },
  {
    title: "Developer Tools",
    icon: FaTools,
    skills: [
      { name: "GitHub Actions", icon: SiGithubactions, color: "#2088FF", description: "CI/CD workflows for building, testing, and deploying from GitHub." },
      { name: "Git", icon: SiGit, color: "#F05032", level: "Good", description: "Version control for tracking, branching, and collaborating on every project.", usedIn: [
        { project: "Every project", detail: "All my work is version-controlled and pushed to GitHub." },
      ] },
      { name: "GitHub", icon: SiGithub, color: INK, level: "Good", description: "Where I host, version, and showcase my repositories.", usedIn: [
        { project: "Every project", detail: "Each project in the work section is on my GitHub." },
      ] },
      { name: "VS Code", icon: VscVscode, color: "#007ACC", level: "Proficient", description: "My primary editor for both web and ML development." },
      { name: "Jupyter", icon: SiJupyter, color: "#F37626", level: "Good", description: "Notebook environment for ML experimentation and data exploration.", usedIn: [
        { project: "MobileNetV2 Defect Research", detail: "The whole reproducible pipeline lives in a single notebook." },
      ] },
      { name: "Docker", icon: SiDocker, color: "#2496ED", level: "Decent", description: "Containerizing apps so they run the same on my machine, a teammate's, and the server.", usedIn: [
        { project: "QuickFix AI Customer Agent", detail: "Containerized the FastAPI service." },
        { project: "Community AI Platform", detail: "Dockerized backend and batch ingestion job." },
        { project: "SOEIT Achievement Portal", detail: "Containerized the Node/Express backend for consistent deployment." },
      ] },
    ],
  },
];

export const coursework: Skill[] = [
  { name: "DSA", icon: FaCodeBranch, color: INK, level: "Coursework", description: "Data structures and algorithms — arrays, trees, graphs, hashing, and the techniques that run on them." },
  { name: "OOPs", icon: FaCube, color: INK, level: "Coursework", description: "Object-oriented design principles I apply when structuring real applications." },
  { name: "DBMS", icon: FaDatabase, color: INK, level: "Coursework", description: "Relational design, normalization, and SQL that underpin my database work." },
  { name: "Design Patterns", icon: FaShapes, color: INK, level: "Coursework", description: "Reusable design patterns for keeping real applications maintainable." },
];

export const interests: Skill[] = [
  { name: "Machine Learning", icon: FaBrain, color: "#c06a1f", level: "Interest", description: "Building models that learn from data — the area most of my projects live in." },
  { name: "Deep Learning", icon: FaLayerGroup, color: "#c06a1f", level: "Interest", description: "Neural networks for vision and language; my main research focus." },
  { name: "Web Development", icon: FaGlobe, color: "#c06a1f", level: "Interest", description: "Crafting fast, polished full-stack web experiences." },
];
