import os
import json
import re
import numpy as np
from sentence_transformers import SentenceTransformer
from huggingface_hub import InferenceClient
from dotenv import load_dotenv

load_dotenv()

HF_API_KEY = os.getenv("HF_API_KEY")
HF_MODEL = os.getenv("HF_MODEL", "nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-NVFP4")

# Fallback LLM models if Nemotron is unavailable
FALLBACK_MODELS = [
    "meta-llama/Meta-Llama-3-8B-Instruct",
    "mistralai/Mistral-7B-Instruct-v0.3",
    "HuggingFaceH4/zephyr-7b-beta"
]

# Initialize local embedding model for semantic search
print("Loading local SentenceTransformer model 'all-MiniLM-L6-v2'...")
try:
    embedding_model = SentenceTransformer("all-MiniLM-L6-v2")
    print("Local embedding model loaded successfully.")
except Exception as e:
    print(f"Error loading sentence-transformers, using keyword matches: {e}")
    embedding_model = None

# Initialize HF Client
hf_client = InferenceClient(token=HF_API_KEY) if HF_API_KEY else None

def call_hf_llm(prompt: str) -> str:
    """
    Attempts to call HuggingFace Serverless Inference API with the user's model,
    trying chat_completion first (conversational), falling back to text_generation,
    and iterating over fallback models if needed.
    """
    if not hf_client:
        return ""
    
    models_to_try = [HF_MODEL] + FALLBACK_MODELS
    for model in models_to_try:
        # Try chat_completion first since most modern instruct models require conversational format
        try:
            print(f"Attempting conversational chat completion using model: {model}...")
            chat_res = hf_client.chat_completion(
                messages=[{"role": "user", "content": prompt}],
                model=model,
                max_tokens=1500,
                temperature=0.1,
            )
            response = chat_res.choices[0].message.content
            if response and len(response.strip()) > 0:
                print(f"Successfully received chat response from model {model}.")
                return response
        except Exception as e_chat:
            print(f"Chat completion failed for model {model}: {e_chat}. Trying text generation fallback...")
            
            # Fallback to text_generation
            try:
                response = hf_client.text_generation(
                    prompt=prompt,
                    model=model,
                    max_new_tokens=1500,
                    temperature=0.1,
                    top_p=0.9,
                    return_full_text=False
                )
                if response and len(response.strip()) > 0:
                    print(f"Successfully received text response from model {model}.")
                    return response
            except Exception as e_text:
                print(f"Text generation failed for model {model}: {e_text}")
                continue
    return ""

def extract_skills_with_llm(name: str, bio: str, repositories: list, skills_to_check: list) -> list:
    """
    Asks the LLM to inspect repositories and profile to extract evidence checklist
    and proficiency level for each skill.
    """
    # Format repos list for LLM context
    repos_context = []
    for r in repositories:
        repos_context.append({
            "name": r.get("name"),
            "description": r.get("description", ""),
            "languages": r.get("languages", []),
            "readme_snippet": r.get("readmeSnippet", "")[:800] # truncate to save tokens
        })

    prompt = f"""
System: You are an expert technical recruiter and code analyzer. Analyze the candidate's GitHub repositories and profile, and verify whether they have the requested skills.
For each skill in the checklist, return:
1. Proficiency: "Expert" (multiple repositories using it, deep usage in README), "Intermediate" (found in some repositories), "Beginner" (mentioned briefly in bio or 1 minor repo), or "None" (no evidence found).
2. Verification Status: "Verified" (explicit code, languages, or setups in repos), "Low Evidence" (only self-declared in bio or mentioned in readme without context), or "No Evidence".
3. Evidence: A list of repositories and descriptions of where this skill is demonstrated.

Candidate Profile:
Name: {name}
Bio: {bio}
Skills to check: {', '.join(skills_to_check)}

Candidate Repositories:
{json.dumps(repos_context, indent=2)}

You MUST respond ONLY with a valid JSON array of skills. Do not include markdown code block formatting (like ```json) in your final response, just the raw JSON. The format must be exactly like this:
[
  {{
    "skillName": "Node.js",
    "proficiency": "Expert",
    "verificationStatus": "Verified",
    "evidence": [
      {{"repoName": "food-delivery-api", "details": "Core API built with Node.js and Express. README documents start scripts.", "url": "url_here"}}
    ]
  }}
]
"""
    response_text = call_hf_llm(prompt)
    if response_text:
        try:
            # Clean possible markdown wrapping if returned
            cleaned = response_text.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\n", "", cleaned)
                cleaned = re.sub(r"\n```$", "", cleaned)
            return json.loads(cleaned)
        except Exception as err:
            print(f"Failed to parse LLM response as JSON: {err}. Raw response: {response_text[:300]}")
    
    # Return empty list if failed - caller will fall back to local heuristics
    return []

def local_heuristic_analysis(name: str, bio: str, repositories: list, skills_to_check: list) -> list:
    """
    Local Regex and Keyword extraction if HuggingFace API fails or is not configured.
    """
    skills_extracted = []
    bio_lower = bio.lower() if bio else ""

    for skill in skills_to_check:
        skill_lower = skill.lower()
        evidence = []
        hits = 0

        for repo in repositories:
            repo_name = repo.get("name", "")
            repo_desc = repo.get("description") or ""
            readme = repo.get("readmeSnippet") or ""
            languages = [l.lower() for l in repo.get("languages", [])]
            
            repo_name_lower = repo_name.lower()
            desc_lower = repo_desc.lower()
            readme_lower = readme.lower()

            # 1. Direct language check
            lang_match = False
            for lang in languages:
                if skill_lower in lang or lang in skill_lower:
                    lang_match = True
            
            # 2. Tech stack mapping rules
            mappings = {
                "node.js": ["node", "express", "npm", "package.json"],
                "postgresql": ["postgres", "postgresql", "pg-pool", "sequelize", "prisma"],
                "docker": ["docker", "dockerfile", "docker-compose"],
                "rest apis": ["api", "rest", "graphql", "endpoints", "swagger", "postman"],
                "aws": ["aws", "s3", "ec2", "rds", "lambda", "ecs", "fargate"],
                "ci/cd": ["ci/cd", "github actions", "jenkins", "gitlab-ci", "workflow"]
            }

            regex_match = False
            if skill_lower in mappings:
                for keyword in mappings[skill_lower]:
                    if keyword in repo_name_lower or keyword in desc_lower or keyword in readme_lower:
                        regex_match = True
            else:
                if skill_lower in repo_name_lower or skill_lower in desc_lower or skill_lower in readme_lower:
                    regex_match = True

            if lang_match or regex_match:
                hits += 1
                details = "Verified in repository languages." if lang_match else "Keywords detected in codebase/README documentation."
                evidence.append({
                  "repoName": repo_name,
                  "details": details,
                  "url": repo.get("htmlUrl", "")
                })

        # Set proficiency
        if hits >= 2:
            proficiency = "Expert"
            verification_status = "Verified"
        elif hits == 1:
            proficiency = "Intermediate"
            verification_status = "Verified"
        elif skill_lower in bio_lower:
            proficiency = "Beginner"
            verification_status = "Low Evidence"
            evidence.append({
                "repoName": "Profile Bio",
                "details": "Declared in Candidate GitHub Biography summary.",
                "url": ""
            })
        else:
            proficiency = "None"
            verification_status = "No Evidence"

        skills_extracted.append({
            "skillName": skill,
            "proficiency": proficiency,
            "verificationStatus": verification_status,
            "evidence": evidence
        })

    return skills_extracted

def analyze_candidate_profile(name: str, bio: str, repositories: list, skills_to_check: list) -> dict:
    """
    Main entry point for candidate skill verification.
    """
    # 1. Try LLM first
    skills = []
    if hf_client:
        try:
            skills = extract_skills_with_llm(name, bio, repositories, skills_to_check)
        except Exception as e:
            print(f"LLM extraction failed: {e}. Falling back to heuristics.")
    
    # 2. Fallback to heuristics if LLM failed or not available
    if not skills:
        skills = local_heuristic_analysis(name, bio, repositories, skills_to_check)
        
    return {"skills": skills}

def calculate_match_metrics(candidate_skills: list, job_requirements: dict, repositories: list) -> dict:
    """
    Computes scores for matching logic:
    - Skill Match (Required + Nice-to-Have)
    - Complexity (commits, stars, forks)
    - Open Source Activity (number of repos, PRs)
    - Documentation Quality (readme lengths, headers)
    """
    required_skills = job_requirements.get("required", [])
    preferred_skills = job_requirements.get("preferred", [])

    # 1. Skill Match Score
    req_matches = 0
    pref_matches = 0

    for s in candidate_skills:
        skill_name = s.get("skillName")
        status = s.get("verificationStatus")
        prof = s.get("proficiency")

        if status == "Verified":
            weight = 1.0 if prof == "Expert" else 0.75
            if skill_name in required_skills:
                req_matches += weight
            elif skill_name in preferred_skills:
                pref_matches += weight

    req_score = (req_matches / len(required_skills)) if required_skills else 1.0
    pref_score = (pref_matches / len(preferred_skills)) if preferred_skills else 1.0
    
    # Skill match overall (80% weight required, 20% preferred)
    skill_match_score = (req_score * 0.8) + (pref_score * 0.2)

    # 2. Complexity Score
    total_stars = 0
    total_forks = 0
    total_commits = 0
    
    for r in repositories:
        total_stars += r.get("stars", 0)
        total_forks += r.get("forks", 0)
        total_commits += r.get("commitCount", 0)

    star_score = min(total_stars / 50.0, 1.0) # max 50 stars
    fork_score = min(total_forks / 20.0, 1.0) # max 20 forks
    commit_score = min(total_commits / 200.0, 1.0) # max 200 commits

    complexity_score = (star_score * 0.3) + (fork_score * 0.2) + (commit_score * 0.5)

    # 3. Open Source Activity Score
    repo_count_score = min(len(repositories) / 8.0, 1.0) # max 8 repos
    # commit activity
    activity_score = min(total_commits / 150.0, 1.0)
    open_source_score = (repo_count_score * 0.4) + (activity_score * 0.6)

    # 4. Documentation Quality
    readme_scores = []
    for r in repositories:
        readme = r.get("readmeSnippet", "")
        if not readme:
            readme_scores.append(0.0)
            continue
            
        score = 0.0
        # README length
        if len(readme) > 800:
            score += 0.4
        elif len(readme) > 200:
            score += 0.2
            
        # Structure check (markdown headers #, ##)
        if "##" in readme or "###" in readme:
            score += 0.3
            
        # Code block check (``` or code examples)
        if "```" in readme:
            score += 0.3
            
        readme_scores.append(score)

    doc_quality_score = np.mean(readme_scores) if readme_scores else 0.0

def generate_candidate_report(candidate_skills: list, required_skills: list, preferred_skills: list, repositories: list, job_desc: str) -> str:
    """
    Generates a professional 3-sentence recruiter assessment report using LLM or local fallbacks.
    """
    total_stars = sum([r.get("stars", 0) for r in repositories])
    total_commits = sum([r.get("commitCount", 0) for r in repositories])
    verified_reqs = [s.get("skillName") for s in candidate_skills if s.get("skillName") in required_skills and s.get("verificationStatus") == "Verified"]
    verified_prefs = [s.get("skillName") for s in candidate_skills if s.get("skillName") in preferred_skills and s.get("verificationStatus") == "Verified"]
    
    # Baseline fallback text report
    skills_text = f"Skill Usage: Candidate demonstrates verified hands-on usage of required tools ({', '.join(verified_reqs) if verified_reqs else 'none'}) and nice-to-have items ({', '.join(verified_prefs) if verified_prefs else 'none'})."
    activity_text = f"GitHub Activity: Demonstrates active development with {len(repositories)} repositories, a total of {total_commits} commits, and engagement with {total_stars} stars."
    
    fit_text = "Job Alignment: Candidate shows suitable general technical competencies for engineering positions."
    if job_desc:
        desc_lower = job_desc.lower()
        matched_words = [w for w in (verified_reqs + verified_prefs) if w.lower() in desc_lower]
        if matched_words:
            fit_text = f"Job Alignment: Highly recommended applicant for this specific role; their verified projects utilizing {', '.join(matched_words)} directly align with the requirements specified in the job description."
        else:
            fit_text = f"Job Alignment: Moderately recommended; while they have established engineering foundations, direct alignment with custom domain descriptors in the job description is indirect."

    fallback_report = f"{skills_text} {activity_text} {fit_text}"

    if hf_client:
        prompt = f"""
System: You are an elite AI technical recruiter. Generate a concise, highly professional 3-sentence candidate evaluation report paragraph.
Discuss:
1. Tech Stack Skill Usage: Discuss how much they used required/preferred skills based on their verified list.
2. Coding & Repository Activity: Summarize their commits, repository count, and quality.
3. Candidate Fit Recommendation: Assess if they are a good candidate according to the provided Job Description.

Input Details:
- Verified Technologies: {', '.join(verified_reqs + verified_prefs) or 'None'}
- Developer Metrics: {len(repositories)} repos, {total_commits} commits, {total_stars} stars.
- Job Description: {job_desc or 'Standard Backend Developer role'}

Output Rules:
- Return ONLY the 3-sentence evaluation paragraph.
- Do NOT add headings, labels, greetings, or markdown quotes.
"""
        try:
            print("Querying HuggingFace LLM for candidate match report...")
            response = call_hf_llm(prompt)
            if response and len(response.strip()) > 30:
                return response.strip()
        except Exception as e:
            print(f"Failed to query LLM for report, using template fallback: {e}")
            
    return fallback_report

def calculate_match_metrics(candidate_skills: list, job_requirements: dict, repositories: list) -> dict:
    """
    Computes scores for matching logic:
    - Skill Match (Required + Nice-to-Have)
    - Complexity (commits, stars, forks)
    - Open Source Activity (number of repos, PRs)
    - Documentation Quality (readme lengths, headers)
    """
    required_skills = job_requirements.get("required", [])
    preferred_skills = job_requirements.get("preferred", [])
    job_desc = job_requirements.get("description", "")

    # 1. Skill Match Score
    req_matches = 0
    pref_matches = 0

    for s in candidate_skills:
        skill_name = s.get("skillName")
        status = s.get("verificationStatus")
        prof = s.get("proficiency")

        if status == "Verified":
            weight = 1.0 if prof == "Expert" else 0.75
            if skill_name in required_skills:
                req_matches += weight
            elif skill_name in preferred_skills:
                pref_matches += weight

    req_score = (req_matches / len(required_skills)) if required_skills else 1.0
    pref_score = (pref_matches / len(preferred_skills)) if preferred_skills else 1.0
    
    # Skill match overall (80% weight required, 20% preferred)
    skill_match_score = (req_score * 0.8) + (pref_score * 0.2)

    # 2. Complexity Score
    total_stars = 0
    total_forks = 0
    total_commits = 0
    
    for r in repositories:
        total_stars += r.get("stars", 0)
        total_forks += r.get("forks", 0)
        total_commits += r.get("commitCount", 0)

    star_score = min(total_stars / 50.0, 1.0) # max 50 stars
    fork_score = min(total_forks / 20.0, 1.0) # max 20 forks
    commit_score = min(total_commits / 200.0, 1.0) # max 200 commits

    complexity_score = (star_score * 0.3) + (fork_score * 0.2) + (commit_score * 0.5)

    # 3. Open Source Activity Score
    repo_count_score = min(len(repositories) / 8.0, 1.0) # max 8 repos
    # commit activity
    activity_score = min(total_commits / 150.0, 1.0)
    open_source_score = (repo_count_score * 0.4) + (activity_score * 0.6)

    # 4. Documentation Quality
    readme_scores = []
    for r in repositories:
        readme = r.get("readmeSnippet", "")
        if not readme:
            readme_scores.append(0.0)
            continue
            
        score = 0.0
        # README length
        if len(readme) > 800:
            score += 0.4
        elif len(readme) > 200:
            score += 0.2
            
        # Structure check (markdown headers #, ##)
        if "##" in readme or "###" in readme:
            score += 0.3
            
        # Code block check (``` or code examples)
        if "```" in readme:
            score += 0.3
            
        readme_scores.append(score)

    doc_quality_score = np.mean(readme_scores) if readme_scores else 0.0

    # 5. Overall Score
    overall_score = (skill_match_score * 0.45) + (complexity_score * 0.25) + (open_source_score * 0.15) + (doc_quality_score * 0.15)

    # 6. Natural Language Matching Explanation / Professional Assessment
    explanation = generate_candidate_report(candidate_skills, required_skills, preferred_skills, repositories, job_desc)

    return {
        "overallScore": float(overall_score),
        "skillMatchScore": float(skill_match_score),
        "complexityScore": float(complexity_score),
        "openSourceScore": float(open_source_score),
        "docQualityScore": float(doc_quality_score),
        "matchExplanation": explanation
    }

def vector_semantic_search(query: str, candidates: list, limit: int) -> list:
    """
    Performs cosine similarity ranking on search queries against candidate profile texts.
    """
    if not embedding_model or not candidates:
        return []

    # 1. Build profile text for each candidate
    profile_texts = []
    for c in candidates:
        repos_text = " ".join([f"{r.get('name')} {r.get('description', '')} {' '.join(r.get('languages', []))}" for r in c.get("repositories", [])])
        text = f"{c.get('name')} {c.get('bio', '')} {c.get('location', '')} {' '.join(c.get('skills', []))} {repos_text}"
        profile_texts.append(text.lower())

    # 2. Vector embed everything
    candidate_embeddings = embedding_model.encode(profile_texts)
    query_embedding = embedding_model.encode(query.lower())

    # 3. Calculate similarity
    scores = []
    for i, c in enumerate(candidates):
        # Cosine similarity
        c_emb = candidate_embeddings[i]
        sim = np.dot(query_embedding, c_emb) / (np.linalg.norm(query_embedding) * np.linalg.norm(c_emb) + 1e-9)
        scores.append({
            "id": c.get("id"),
            "score": float(sim)
        })

    # Sort descending
    scores.sort(key=lambda x: x["score"], reverse=True)
    return scores[:limit]

def solve_team_composition(team_requirements: dict, candidates: list) -> dict:
    """
    Solves optimal team allocation:
    Roles dictionary, e.g. {"Backend": 2, "Frontend": 1, "DevOps": 1}
    Selects candidates maximizing score & skill fit, minimizing redundant matches.
    """
    selected_team = []
    assigned_ids = set()
    skill_coverage = {}

    # Map candidate skills for quick checking
    candidate_map = {}
    for c in candidates:
        c_skills = {s["name"].lower(): s for s in c.get("skills", [])}
        candidate_map[c["id"]] = {
            "name": c["name"],
            "skills_dict": c_skills,
            "overallScore": c["overallScore"]
        }

    # Flatten the slots: [("Backend", 1), ("Backend", 2), ("Frontend", 1)...]
    slots = []
    for role, count in team_requirements.items():
        for i in range(count):
            slots.append(role)

    # Let's iterate slots and choose the best matching candidate for each role
    for slot_role in slots:
        best_candidate_id = None
        best_score = -1.0
        
        # Mapping criteria for roles
        is_frontend = "front" in slot_role.lower() or "ui" in slot_role.lower() or "react" in slot_role.lower()
        is_devops = "devops" in slot_role.lower() or "infra" in slot_role.lower() or "cloud" in slot_role.lower() or "docker" in slot_role.lower()
        is_backend = "back" in slot_role.lower() or "database" in slot_role.lower() or "api" in slot_role.lower() or "node" in slot_role.lower()

        for c in candidates:
            c_id = c["id"]
            if c_id in assigned_ids:
                continue

            score = c["overallScore"] # start with general overall match
            c_skills = candidate_map[c_id]["skills_dict"]

            # Award bonuses for role-specific skills
            role_bonus = 0.0
            if is_frontend:
                for f_skill in ["react", "frontend", "typescript", "javascript", "css", "html"]:
                    if f_skill in c_skills and c_skills[f_skill]["status"] == "Verified":
                        role_bonus += 0.15
            elif is_devops:
                for d_skill in ["docker", "kubernetes", "aws", "ci/cd", "terraform", "ansible"]:
                    if d_skill in c_skills and c_skills[d_skill]["status"] == "Verified":
                        role_bonus += 0.15
            elif is_backend:
                for b_skill in ["node.js", "postgresql", "rest apis", "backend", "docker", "python", "go"]:
                    if b_skill in c_skills and c_skills[b_skill]["status"] == "Verified":
                        role_bonus += 0.15

            total_score = score + role_bonus
            if total_score > best_score:
                best_score = total_score
                best_candidate_id = c_id

        if best_candidate_id:
            selected_team.append({
                "id": best_candidate_id,
                "role": slot_role
            })
            assigned_ids.add(best_candidate_id)
            
            # Add to skill coverage count
            c_skills = candidate_map[best_candidate_id]["skills_dict"]
            for skill_name, s_obj in c_skills.items():
                if s_obj["status"] == "Verified":
                    capitalized_name = s_obj["name"]
                    skill_coverage[capitalized_name] = skill_coverage.get(capitalized_name, 0) + 1

    # Formulate results
    avg_fit = np.mean([candidate_map[m["id"]]["overallScore"] for m in selected_team]) if selected_team else 0.0

    return {
        "selected_team": selected_team,
        "skill_coverage": skill_coverage,
        "unmatched_roles": slots[len(selected_team):],
        "average_fit": float(avg_fit)
    }

def extract_job_skills(target_role: str, job_desc: str) -> dict:
    """
    Extracts required and preferred skills from target role and job description.
    Tries LLM first, falls back to keyword mapping.
    """
    if hf_client:
        prompt = f"""
System: Extract the top required technical skills (max 6) and preferred nice-to-have skills (max 4) for the following job role.
Role: {target_role}
Description: {job_desc}

Respond ONLY with a valid JSON object of the format:
{{
  "required": ["Node.js", "Docker"],
  "preferred": ["AWS", "CI/CD"]
}}
"""
        try:
            res_text = call_hf_llm(prompt)
            if res_text:
                cleaned = res_text.strip()
                if cleaned.startswith("```"):
                    cleaned = re.sub(r"^```(?:json)?\n", "", cleaned)
                    cleaned = re.sub(r"\n```$", "", cleaned)
                return json.loads(cleaned)
        except Exception as e:
            print(f"LLM skill extraction failed: {e}. Using fallback.")

    # Fallback keyword matching
    desc_lower = job_desc.lower() + " " + target_role.lower()
    tech_pool = [
        "Node.js", "React", "Docker", "PostgreSQL", "AWS", "CI/CD", 
        "Python", "Django", "FastAPI", "Go", "Rust", "TypeScript", 
        "JavaScript", "Kubernetes", "MongoDB", "Redis", "Terraform",
        "REST APIs", "GraphQL", "Git", "Problem Solving"
    ]
    
    found = [tech for tech in tech_pool if tech.lower() in desc_lower]
    if not found:
        found = ["Node.js", "PostgreSQL", "Docker", "Git"]

    required = found[:4]
    preferred = found[4:7]
    return {"required": required, "preferred": preferred}

def self_github_assessment(name: str, bio: str, repositories: list, target_role: str, job_desc: str) -> dict:
    """
    Runs self-github assessment to evaluate candidate, generate scores, and constructive feedback.
    """
    # 1. Extract skills
    skills_map = extract_job_skills(target_role, job_desc)
    required = skills_map["required"]
    preferred = skills_map["preferred"]
    skills_to_check = required + preferred

    # 2. Analyze profile skills
    analysis_res = analyze_candidate_profile(name, bio, repositories, skills_to_check)
    skills = analysis_res["skills"]

    # 3. Calculate scores
    scores = calculate_match_metrics(skills, {"required": required, "preferred": preferred, "description": job_desc}, repositories)

    # 4. Determine verified and missing skills
    verified_skills = [s["skillName"] for s in skills if s["verificationStatus"] == "Verified"]
    missing_skills = [s for s in skills_to_check if s not in verified_skills]

    # Heuristic recommendations fallback
    rec_skills = missing_skills[:3] if missing_skills else ["CI/CD", "AWS", "Docker"]
    
    # Showcase projects heuristics mapping
    project_ideas = []
    if "Docker" in missing_skills or "Kubernetes" in missing_skills:
        project_ideas.append({
            "title": "Multi-Service Container Orchestration Sandbox",
            "stack": "Docker, Docker Compose, PostgreSQL, Redis",
            "goal": "Build a repository containing a docker-compose.yml configuration setting up your backend API service alongside PostgreSQL and Redis caching. Configure environment variables and write a startup shell script."
        })
    if "PostgreSQL" in missing_skills or "MongoDB" in missing_skills:
        project_ideas.append({
            "title": "Relational Data API with Migrations",
            "stack": f"Node.js / Express or Python, {missing_skills[0] if missing_skills else 'PostgreSQL'}, Prisma ORM",
            "goal": "Create a backend server illustrating schema relations, database connection pooling, transaction safety, and a seeding script for test databases."
        })
    if "CI/CD" in missing_skills:
        project_ideas.append({
            "title": "Automated Quality Assurance Pipeline",
            "stack": "GitHub Actions, Jest or Pytest, Linter configuration",
            "goal": "Configure a repository with unit tests and linter rules, and write a .github/workflows/ci.yml pipeline that automatically runs tests, audits dependencies, and runs linter checks on every pull request."
        })
    if not project_ideas:
        project_ideas.append({
            "title": "Full-Stack Job Search Dashboard",
            "stack": "React, Node.js / Express, SQLite, REST APIs",
            "goal": "Create a portal allowing candidates to bookmark and prioritize job search applications. Verify REST API endpoints and write a clean layout."
        })

    # Action items heuristics
    action_items = [
        "Increase commit frequency. Commit smaller increments of code frequently to prove consistent active engineering practices.",
        "Refactor project README files. Write structural headers (# Setup, # API Endpoints, # Docker), insert code blocks showing run scripts, and include schema diagrams."
    ]
    if len(repositories) < 3:
        action_items.append("Upload more repositories. Recruiter dashboards evaluate your top public repositories, so showcase your best backend APIs as separate repositories.")
    else:
        action_items.append("Introduce testing coverage. Create a suite of unit/integration tests in your projects to showcase test-driven development practices.")

    # Try LLM for bespoke career mentoring recommendations
    if hf_client:
        prompt = f"""
System: You are an elite tech recruiter and engineering career mentor. Generate constructive career feedback for the developer based on their profile.
Target Role: {target_role}
Job Description: {job_desc}
Verified Skills in Candidate Portfolios: {', '.join(verified_skills) or 'None'}
Missing Skills for Target Job: {', '.join(missing_skills) or 'None'}

Respond ONLY with a valid JSON object containing:
1. "skills_to_develop": A list of 3-4 specific technical skills/tools the candidate should study to align with the role.
2. "projects_to_showcase": A list of 2-3 specific project ideas they should build and put on GitHub. For each project, provide a "title", "stack", and "goal" detail.
3. "action_items": A list of 3-4 actionable steps to improve their GitHub portfolio (e.g. README documentation formats, tests, commits).

Strictly output ONLY valid JSON.
"""
        try:
            res_text = call_hf_llm(prompt)
            if res_text:
                cleaned = res_text.strip()
                if cleaned.startswith("```"):
                    cleaned = re.sub(r"^```(?:json)?\n", "", cleaned)
                    cleaned = re.sub(r"\n```$", "", cleaned)
                parsed = json.loads(cleaned)
                return {
                    "scores": scores,
                    "verifiedSkills": verified_skills,
                    "skillsToDevelop": parsed.get("skills_to_develop", rec_skills),
                    "projectsToShowcase": parsed.get("projects_to_showcase", project_ideas),
                    "actionItems": parsed.get("action_items", action_items)
                }
        except Exception as e:
            print(f"LLM self assessment feedback failed: {e}. Using fallback.")

    return {
        "scores": scores,
        "verifiedSkills": verified_skills,
        "skillsToDevelop": rec_skills,
        "projectsToShowcase": project_ideas,
        "actionItems": action_items
    }
