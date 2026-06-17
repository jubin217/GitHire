import os
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional
from dotenv import load_dotenv

# Import our NLP engine
from nlp_engine import (
    analyze_candidate_profile, 
    calculate_match_metrics, 
    vector_semantic_search, 
    solve_team_composition,
    self_github_assessment
)

load_dotenv()

app = FastAPI(
    title="GitHire AI Service", 
    description="Python AI engine for GitHub candidate skill extraction, matching, semantic search, and team building."
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request Models
class AnalyzeRequest(BaseModel):
    name: str
    bio: Optional[str] = ""
    repositories: List[Dict[str, Any]]
    skills_to_check: List[str]

class MatchRequest(BaseModel):
    candidate_skills: List[Dict[str, Any]]
    job_requirements: Dict[str, Any] # {"required": [], "preferred": []}
    repositories: List[Dict[str, Any]]

class SearchRequest(BaseModel):
    query: str
    candidates: List[Dict[str, Any]] # list of candidate profiles
    limit: Optional[int] = 15

class TeamBuildRequest(BaseModel):
    team_requirements: Dict[str, int] # e.g. {"Backend": 2, "Frontend": 1}
    candidates: List[Dict[str, Any]]

class SelfAnalyzeRequest(BaseModel):
    name: str
    bio: Optional[str] = ""
    repositories: List[Dict[str, Any]]
    target_role: str
    job_description: str

# Endpoints
@app.post("/analyze")
async def analyze_candidate(req: AnalyzeRequest):
    try:
        print(f"Analyzing candidate profile for: {req.name}...")
        result = analyze_candidate_profile(req.name, req.bio or "", req.repositories, req.skills_to_check)
        return result
    except Exception as e:
        print(f"Error in /analyze endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/match")
async def match_candidate(req: MatchRequest):
    try:
        result = calculate_match_metrics(req.candidate_skills, req.job_requirements, req.repositories)
        return result
    except Exception as e:
        print(f"Error in /match endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/search")
async def search_candidates(req: SearchRequest):
    try:
        print(f"Running semantic search vector matching for query: '{req.query}'...")
        result = vector_semantic_search(req.query, req.candidates, req.limit)
        return result
    except Exception as e:
        print(f"Error in /search endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/build-team")
async def build_team(req: TeamBuildRequest):
    try:
        print("Running Team Builder allocation algorithm...")
        result = solve_team_composition(req.team_requirements, req.candidates)
        return result
    except Exception as e:
        print(f"Error in /build-team endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/analyze-self")
async def analyze_self(req: SelfAnalyzeRequest):
    try:
        print(f"Running self GitHub assessment for candidate: {req.name}...")
        result = self_github_assessment(
            req.name,
            req.bio or "",
            req.repositories,
            req.target_role,
            req.job_description
        )
        return result
    except Exception as e:
        print(f"Error in /analyze-self endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
async def health():
    return {"status": "ok", "message": "GitHire AI Service is running."}

if __name__ == "__main__":
    port = int(os.getenv("AI_PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
