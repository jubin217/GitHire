# GitHire | AI-Powered GitHub Verification & Recruitment Dashboard

GitHire is an intelligent recruitment matching system designed to crawl candidates' GitHub profiles, extract and verify skill evidence (using HuggingFace NLP/LLMs), semantically search talent databases, and mathematically build cohesive development teams. 

It features a high-fidelity **Obsidian Void & Electric Emerald** theme with advanced glassmorphism components, scroll-driven entrance transitions, and custom matrix dot overlays.

---

## 🚀 Architectural Overview

```
                      +-----------------------------+
                      |   React + Tailwind Frontend |
                      +--------------+--------------+
                                     |  (Port 5173 REST / SSE)
                                     v
                      +--------------+--------------+
                      |   Node.js Express Backend   +----+
                      +--------------+--------------+    |
                                     |                   | (Prisma ORM)
              (REST API /            v                   v
             FastAPI Port 8000) +----+------------+  +---+--------+
                                |  Python Service |  | SQLite DB  |
                                +-----------------+  +------------+
```

---

## ✨ Primary Features

### 1. Evidence-Based Skill Verification (Recruiter Campaigns)
- **Crawl & Audit Codebases**: Automatically extracts and analyzes repository files, commit velocities, languages, and markdown readmes directly from public GitHub profiles.
- **AI-Driven Checklists**: Compares candidate repositories against job role descriptions, highlighting exact project directories where evidence of required skills exists.
- **Professional Assessment Summary**: AI summarizes each candidate's profile, including their active commit history and general suitability relative to the job requirements.

### 2. Advanced Multi-Format Bulk Uploads
- **File Parser Support**: Recruiters can upload candidates via **Excel (.xlsx, .xls)**, **CSV**, or **TXT** files.
- **Smart Link Extraction**: Automatically crawls cells, lists, or plaintext files, isolates valid GitHub profile links, and filters out candidate names or locations.

### 3. Natural Language Semantic Search
- **Vector Search Engine**: Recruiter-facing semantic search console allowing queries like *"Find backend developers with strong Node.js and Docker skills who have built APIs and contributed to open source."*
- **Cosine Similarity Ranking**: Embeds candidate profiles and natural language searches locally using `all-MiniLM-L6-v2` vector models to find conceptual matches beyond plain keywords.

### 4. Complementary Team Builder
- **Dynamic Role Allocation**: Input desired roles (e.g. 2 Backend, 2 Frontend, 1 DevOps).
- **Greedy Optimization Solver**: Analyzes candidate portfolio metrics to assemble a cohesive team that maximizes skill coverage while minimizing candidate count redundancy.

### 5. Developer Self-Assessment Hub
- **GitHub Compatibility Score**: Developers can input their own profile link, a targeted role, and copy-paste the full job description details to see their compatibility score.
- **Interactive Career Diagnostics**: Includes a tabbed analysis pane:
  - **Diagnostic Fit**: Displays a dial of overall alignment, scoring metrics (Skill Match, Complexity, OS Activity, Documentation), and mentoring statement summaries.
  - **Roadmap Advice**: Generates lists of skills to develop and a customized checklist of action items.
  - **Recommended Projects**: Recommends bespoke projects to build and showcase on GitHub, specifying target tech stacks and clear build goals.

---

## 🎨 New-Gen Premium UI System
- **Obsidian Dark Void Base**: Deep backdrop tones (`#020205`) styled with web layouts.
- **Matrix Dot Grid Overlay**: Fading radial grid points with linear loop animations.
- **Aura Glow Cards**: Hover-active glassmorphism borders (`glass-card-hover`) with radial neon shadow highlights and smooth float transitions.
- **Scroll-Driven Entrance Reveals**: Interactive scroll elements that scale and rotate dynamically as they animate into view.

---

## 🛠️ Getting Started

### Prerequisites
- **Node.js** (v18+)
- **Python** (3.10+)
- **Git**

### Environment Configuration (`.env`)
The root contains a `.env` file pre-loaded with your configuration:
```env
GITHUB_TOKEN=your_github_pat
HF_API_KEY=your_huggingface_token
HF_MODEL=nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-NVFP4
DATABASE_URL="file:./dev.db"
PORT=5000
AI_SERVICE_URL=http://localhost:8000
```

### ⚡ One-Click Startup (PowerShell)
Double-click or run the script in a PowerShell terminal:
```powershell
.\run-dev.ps1
```
This script validates dependencies and boots the following services in parallel windows:
1. **React Frontend (Vite client)**: [http://localhost:5173](http://localhost:5173)
2. **Node.js Express Server**: [http://localhost:5000](http://localhost:5000)
3. **Python AI Service (FastAPI)**: [http://localhost:8000](http://localhost:8000)

---

## 📂 Project Structure

```
├── backend/                  # Node.js + Express + Prisma Engine
│   ├── src/
│   │   ├── server.js         # API Route Handlers
│   │   ├── github.js         # Crawling Engine (Real & Seed Simulation)
│   │   ├── queue.js          # Background Crawler SSE Task Runner (Safe mapping)
│   │   └── db.js             # Prisma DB client
│   └── prisma/
│       └── schema.prisma     # SQLite Schema
│
├── ai-service/               # Python AI Service
│   ├── app.py                # FastAPI endpoints
│   ├── nlp_engine.py         # Embedding Search, LLM prompts & Team Builder
│   └── requirements.txt      # FastAPI, HuggingFace, Scikit-learn
│
└── frontend/                 # React Vite Client
    ├── src/
    │   ├── App.jsx           # Overhauled UI (Split-screen Recruiter & tabbed self-assessment)
    │   ├── index.css         # Custom Obsidian Matrix & Glassmorphism theme
    │   └── components/
    │       └── CandidateDrawer.jsx  # Evidence checklist slide-out drawer
    └── tailwind.config.js    # Customized dark themes & transitions
```
