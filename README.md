<div align="center">

# Ritesh Kumar · Portfolio

**A night-time desk you scroll through, with an AI that answers questions about my work.**

Full-stack and AI/ML engineer. B.Tech CSE, Arka Jain University. Research intern at NIT Jamshedpur.

[![Live](https://img.shields.io/badge/Live-riteshkr.info-f2a65a?style=flat-square)](https://riteshkr.info)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Three.js](https://img.shields.io/badge/Three.js-r170-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev)

[**Visit the site**](https://riteshkr.info) · [Résumé (SDE)](https://riteshkr.info/Ritesh_Kumar_Resume_SDE.pdf) · [Résumé (ML)](https://riteshkr.info/Ritesh_Kumar_Resume_ML.pdf) · [LinkedIn](https://www.linkedin.com/in/riteshkumar-tech)

</div>

---

## Contents

- [What's on the site](#whats-on-the-site)
- [The AI representative](#the-ai-representative)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Running it locally](#running-it-locally)
- [Updating the content](#updating-the-content)
- [Deployment](#deployment)
- [Credits and licence](#credits-and-licence)
- [Contact](#contact)

---

## What's on the site

| Section | What you'll find |
| --- | --- |
| **Hero** | A 3D desk scene. The monitor shows live code, and switches to my SDE or ML résumé on request. |
| **Selected work** | Three case studies (QuickFix AI, Community AI, steel-defect research), each with a pipeline that lights up as you scroll. |
| **Ask AI** | A chat that answers recruiters' questions about me, grounded only in my résumé data. |
| **Projects** | A horizontal gallery of shipped projects with live demos and source links. |
| **Journey** | A scroll-driven roadmap from 2022 to today. |
| **Skills** | Logo tiles grouped by area. Click a skill to see how well I know it and where I've used it, then open a project for the step-by-step story. |
| **Achievements** | Hackathon results, NPTEL certificates, research papers and leadership roles. |
| **Contact** | A desk of draggable items: the résumé book, a business card, LinkedIn and GitHub stamps. |

**Two résumés.** Visitors pick the one that fits the role they're hiring for: **SDE** (software / full-stack) or **ML** (AI / research). Both can be viewed on the monitor or downloaded.

**Built for every screen.** The layout is tested from 360 px phones to wide desktops. Heavy scroll effects are simplified on small screens, and `prefers-reduced-motion` is respected.

---

## The AI representative

Instead of reading a résumé, a recruiter can ask *"Walk me through his strongest project"* and get an answer streamed back in real time.

- **Grounded, not guessed.** Every answer comes from one structured file, [`backend/data/profile.json`](backend/data/profile.json). The system prompt forbids inventing facts or rounding numbers, and the AI says so when it doesn't know.
- **Remembers the conversation**, so follow-ups like *"which one was hardest?"* work.
- **Stays up under load.** An ordered chain of Groq and Gemini models; if one is rate-limited, the next one answers.
- **English, Hindi or auto**, chosen per question.
- **Knows who's asking.** Before the first answer, visitors give their name, email and LinkedIn once (company optional); this is remembered in their browser.
- **Owner-only question log.** Every question is logged with the asker's details and can be exported to Excel. Visitors can't read or delete it.
- **Handles abuse before the model sees it.** Two warnings, then that visitor's chat is turned off.

The backend also offers job-description scoring and interview-question generation through its API. See [`backend/README.md`](backend/README.md) for every endpoint and setting.

---

## Tech stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6 |
| **3D and motion** | Three.js, React Three Fiber, drei, postprocessing, GSAP ScrollTrigger, Lenis smooth scroll |
| **Backend** | FastAPI, Pydantic v2, httpx (async, server-sent events), Uvicorn |
| **AI** | Groq (LLaMA 3.3) and Gemini APIs, streaming responses, multi-model failover |
| **Storage** | Turso (libSQL) for the question log, with a local JSONL fallback |
| **Hosting** | Vercel (frontend), Render (backend) |

---

## Project structure

```
├── frontend/                            # the website (React + Vite)
│   ├── public/
│   │   ├── models/night-desk.glb        # the 3D desk scene
│   │   ├── images/                      # résumé previews, project screenshots, profile photo
│   │   ├── Ritesh_Kumar_Resume_SDE.pdf
│   │   └── Ritesh_Kumar_Resume_ML.pdf
│   ├── src/
│   │   ├── data.ts                      # all page content: profile, projects, journey, achievements…
│   │   ├── skillsData.ts                # skills, levels, where each was used, project stories
│   │   ├── App.tsx                      # page layout and scroll animations
│   │   ├── scene/DeskScene.tsx          # the 3D desk and the monitor screen
│   │   ├── components/
│   │   │   ├── AskAI.tsx                # chat UI
│   │   │   ├── SkillsExplorer.tsx       # skill tiles and the details pop-up
│   │   │   ├── Achievements.tsx
│   │   │   ├── Roadmap.tsx
│   │   │   ├── ContactDesk.tsx
│   │   │   └── ResumeBook.tsx
│   │   └── ai/                          # chat client, streaming, visitor details, markdown renderer
│   ├── scripts/resume_to_image.py       # turns the résumé PDFs into monitor images
│   └── package.json
├── backend/                             # the AI service (FastAPI, has its own README)
│   ├── app/                             # routes, prompts, LLM failover, question log, moderation
│   └── data/profile.json                # everything the AI knows about me
├── README.md
└── LICENSE
```

---

## Running it locally

**Needs:** Node.js 18+ and npm. For the backend, also Python 3.10+ and a free [Groq API key](https://console.groq.com/keys).

### Frontend

```bash
cd frontend
npm install
npm run dev          # opens http://localhost:3000
```

The chat talks to the deployed backend by default, so the frontend works on its own. The deployed backend only accepts requests from `localhost:3000`, so keep that port.

### Backend (optional)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # macOS/Linux: cp .env.example .env, then add GROQ_API_KEY
uvicorn app.main:app --reload --port 8000
```

Then point the frontend at it: create `frontend/.env` with `VITE_AI_API_URL=http://localhost:8000` and restart `npm run dev`. Health check: `http://localhost:8000/api/health`. API docs: `/docs`.

### Other commands

Run these inside `frontend/`.

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build for production into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run ESLint |

---

## Updating the content

| To change… | Edit |
| --- | --- |
| Text, projects, journey, achievements, papers, links | [`frontend/src/data.ts`](frontend/src/data.ts) |
| Skills, comfort levels, where each skill was used | [`frontend/src/skillsData.ts`](frontend/src/skillsData.ts) |
| What the AI knows | [`backend/data/profile.json`](backend/data/profile.json), validated at startup, so a mistake fails loudly |
| A résumé | Replace the PDF in `frontend/public/`, then run `python scripts/resume_to_image.py` inside `frontend/` to refresh the monitor image |

Keep `data.ts` and `profile.json` in step, so the page and the AI tell the same story.

---

## Deployment

**Frontend (Vercel).** Import the repo, set **Root Directory** to `frontend` and use the **Vite** preset: build command `npm run build`, output folder `dist`. Set `VITE_AI_API_URL` only if you use your own backend.

**Backend (Render).** Create a web service with root directory `backend`:

- **Build:** `pip install -r requirements.txt`
- **Start:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health check:** `/api/health`
- **Environment:** `GROQ_API_KEY`, `ALLOWED_ORIGINS`, plus optional Gemini, Turso and admin settings (all listed in [`backend/README.md`](backend/README.md))

`render.yaml` works as a Render Blueprint, and the `Dockerfile` covers other hosts. Render's free tier sleeps when idle, so the first reply can take about 30 seconds; the chat shows this instead of failing.

---

## Credits and licence

The site design, 3D desk and most of the frontend come from the **Night Desk Portfolio** template by **Mohammad Hassim**, used under a purchased licence that does not allow the template to be reused or redistributed.

My own code is MIT-licensed: the AI backend, the chat client and the skills and achievements sections. My name, photo, résumés and written content are all rights reserved. See [`LICENSE`](LICENSE) for exactly which files fall under which terms.

---

## Contact

**Ritesh Kumar**, Jamshedpur, India. Open to software engineering and AI/ML roles.

- Website: [riteshkr.info](https://riteshkr.info)
- LinkedIn: [riteshkumar-tech](https://www.linkedin.com/in/riteshkumar-tech)
- GitHub: [@RiteshKumar2e](https://github.com/RiteshKumar2e)
- Email: [riteshkumar90359@gmail.com](mailto:riteshkumar90359@gmail.com)
- ORCID: [0009-0009-0057-6839](https://orcid.org/0009-0009-0057-6839)
