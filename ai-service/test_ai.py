import sys
import os

# Ensure local directory is in path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

try:
    from nlp_engine import (
        analyze_candidate_profile, 
        calculate_match_metrics, 
        vector_semantic_search, 
        solve_team_composition
    )
    print("[PASS] All NLP module imports successful!")
except Exception as e:
    print(f"[x] Import test failed: {e}")
    sys.exit(1)

# Dummy test data
mock_repos = [
    {
        "name": "food-delivery-api",
        "description": "API using Node.js and Postgres",
        "languages": ["JavaScript"],
        "readmeSnippet": "# Food Delivery\nBuilt with Node.js and PostgreSQL. Runs on Docker.",
        "stars": 5,
        "forks": 1,
        "commitCount": 50,
        "openPrs": 0
    }
]

# Test 1: Local Heuristics Skill Extraction
print("Test 1: Skill Verification Heuristics...")
skills_to_check = ["Node.js", "PostgreSQL", "Docker", "AWS"]
result = analyze_candidate_profile("Test User", "Backend engineer with Node.js experience.", mock_repos, skills_to_check)
skills = result.get("skills", [])

verified_skills = [s["skillName"] for s in skills if s["verificationStatus"] == "Verified"]
print(f" -> Verified skills extracted: {verified_skills}")
assert "Node.js" in verified_skills, "Node.js should be verified"
assert "PostgreSQL" in verified_skills, "PostgreSQL should be verified"
print("[PASS] Skill extraction verification passed!")

# Test 2: Match Calculations
print("Test 2: Matching Engine Score Calculation...")
job_reqs = {"required": ["Node.js", "PostgreSQL"], "preferred": ["Docker", "AWS"]}
match_metrics = calculate_match_metrics(skills, job_reqs, mock_repos)
print(f" -> Match scores computed: {match_metrics}")
assert match_metrics["overallScore"] > 0, "Overall score should be positive"
assert match_metrics["skillMatchScore"] > 0, "Skill score should be positive"
print("[PASS] Matching calculation passed!")

# Test 3: Team Solver
print("Test 3: Team Builder Allocator...")
team_reqs = {"Backend": 1}
candidates_data = [
    {
        "id": "cand-1",
        "name": "John Backend",
        "overallScore": 0.85,
        "skills": [
            {"name": "Node.js", "proficiency": "Expert", "status": "Verified"}
        ]
    }
]
team_result = solve_team_composition(team_reqs, candidates_data)
print(f" -> Team result: {team_result}")
assert len(team_result["selected_team"]) == 1, "Should allocate 1 team member"
assert team_result["selected_team"][0]["id"] == "cand-1", "Should select cand-1"
print("[PASS] Team composition passed!")

print("\n[SUCCESS] ALL AI ENGINE LOCAL HEURISTIC TESTS PASSED SUCCESSFULLY!")
