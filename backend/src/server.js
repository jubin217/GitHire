const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const prisma = require('./db');
const { processCampaign, registerSseClient, unregisterSseClient } = require('./queue');
const { parseGithubUsername, crawlRealGithub, crawlSimulatedGithub } = require('./github');
const axios = require('axios');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

app.use(cors());
app.use(express.json());

// Log requests
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

/**
 * 1. Fetch campaigns/jobs
 */
app.get('/api/jobs', async (req, res) => {
  try {
    const jobs = await prisma.job.findMany({
      include: {
        matches: {
          select: { id: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // Format for recruiter display
    const formattedJobs = jobs.map(j => ({
      id: j.id,
      role: j.role,
      description: j.description,
      requiredSkills: JSON.parse(j.requiredSkills),
      niceToHaveSkills: JSON.parse(j.niceToHaveSkills),
      targetCount: j.targetCount,
      applicantCount: j.matches.length,
      createdAt: j.createdAt
    }));

    res.json(formattedJobs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve campaigns: ' + err.message });
  }
});

/**
 * 2. Create a job campaign
 */
app.post('/api/jobs', async (req, res) => {
  const { role, description, requiredSkills, niceToHaveSkills, targetCount } = req.body;
  
  if (!role || !requiredSkills || !requiredSkills.length) {
    return res.status(400).json({ error: 'Role name and at least one required skill are required.' });
  }

  try {
    const job = await prisma.job.create({
      data: {
        role,
        description: description || '',
        requiredSkills: JSON.stringify(requiredSkills),
        niceToHaveSkills: JSON.stringify(niceToHaveSkills || []),
        targetCount: targetCount || 20
      }
    });
    res.status(201).json({
      id: job.id,
      role: job.role,
      description: job.description,
      requiredSkills,
      niceToHaveSkills,
      targetCount: job.targetCount
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create job: ' + err.message });
  }
});

/**
 * 3. Upload candidate CSV/TXT list and start background crawl
 */
app.post('/api/jobs/:id/candidates/upload', async (req, res) => {
  const jobId = req.params.id;
  const { candidates, simulate } = req.body; // candidates: Array of github urls or objects {name, email, url}
  
  if (!candidates || !candidates.length) {
    return res.status(400).json({ error: 'Candidate links or details list is required.' });
  }

  try {
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    if (!job) {
      return res.status(404).json({ error: 'Campaign job not found.' });
    }

    // Extract raw github URLs
    const githubUrls = candidates.map(c => {
      if (typeof c === 'string') return c;
      return c.githubUrl || c.url || c.link || '';
    }).filter(Boolean);

    if (!githubUrls.length) {
      return res.status(400).json({ error: 'No valid GitHub profile URLs found.' });
    }

    // Start background crawler (non-blocking)
    processCampaign(jobId, githubUrls, simulate === undefined ? true : simulate);

    res.json({ message: 'Scraping and matching processing started in background.', count: githubUrls.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to upload candidates: ' + err.message });
  }
});

/**
 * 4. Get ranked candidates matching a campaign
 */
app.get('/api/jobs/:id/candidates', async (req, res) => {
  const jobId = req.params.id;
  try {
    const matches = await prisma.jobCandidateMatch.findMany({
      where: { jobId },
      include: {
        candidate: {
          include: {
            skills: true,
            repositories: true
          }
        }
      },
      orderBy: { overallScore: 'desc' }
    });

    const formattedMatches = matches.map(m => {
      const skills = m.candidate.skills.map(s => ({
        skillName: s.skillName,
        proficiency: s.proficiency,
        verificationStatus: s.verificationStatus,
        evidence: JSON.parse(s.evidence)
      }));

      const repos = m.candidate.repositories.map(r => ({
        name: r.name,
        description: r.description,
        htmlUrl: r.htmlUrl,
        languages: JSON.parse(r.languages),
        stars: r.stars,
        forks: r.forks,
        commitCount: r.commitCount,
        openPrs: r.openPrs
      }));

      return {
        matchId: m.id,
        candidateId: m.candidate.id,
        name: m.candidate.name,
        email: m.candidate.email,
        githubUrl: m.candidate.githubUrl,
        avatarUrl: m.candidate.avatarUrl,
        bio: m.candidate.bio,
        location: m.candidate.location,
        overallScore: m.overallScore,
        skillMatchScore: m.skillMatchScore,
        complexityScore: m.complexityScore,
        openSourceScore: m.openSourceScore,
        docQualityScore: m.docQualityScore,
        matchExplanation: m.matchExplanation,
        skills,
        repositories: repos
      };
    });

    res.json(formattedMatches);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load candidates matching campaign: ' + err.message });
  }
});

/**
 * 5. SSE Endpoint for campaign processing logs and progress
 */
app.get('/api/jobs/:id/progress', (req, res) => {
  const jobId = req.params.id;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  registerSseClient(jobId, res);

  req.on('close', () => {
    unregisterSseClient(jobId, res);
  });
});

/**
 * 6. Get single candidate detailed profiles
 */
app.get('/api/candidates/:id/detail', async (req, res) => {
  const candidateId = req.params.id;
  const jobId = req.query.jobId; // Optional: include match details for this campaign
  
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        skills: true,
        repositories: true
      }
    });

    if (!candidate) {
      return res.status(404).json({ error: 'Candidate not found.' });
    }

    let matchInfo = null;
    if (jobId) {
      matchInfo = await prisma.jobCandidateMatch.findUnique({
        where: {
          jobId_candidateId: {
            jobId,
            candidateId
          }
        }
      });
    }

    res.json({
      id: candidate.id,
      name: candidate.name,
      email: candidate.email,
      githubUrl: candidate.githubUrl,
      avatarUrl: candidate.avatarUrl,
      bio: candidate.bio,
      location: candidate.location,
      skills: candidate.skills.map(s => ({
        skillName: s.skillName,
        proficiency: s.proficiency,
        verificationStatus: s.verificationStatus,
        evidence: JSON.parse(s.evidence)
      })),
      repositories: candidate.repositories.map(r => ({
        name: r.name,
        description: r.description,
        htmlUrl: r.htmlUrl,
        languages: JSON.parse(r.languages),
        stars: r.stars,
        forks: r.forks,
        commitCount: r.commitCount,
        openPrs: r.openPrs,
        readmeSnippet: r.readmeSnippet
      })),
      match: matchInfo ? {
        overallScore: matchInfo.overallScore,
        skillMatchScore: matchInfo.skillMatchScore,
        complexityScore: matchInfo.complexityScore,
        openSourceScore: matchInfo.openSourceScore,
        docQualityScore: matchInfo.docQualityScore,
        matchExplanation: matchInfo.matchExplanation
      } : null
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve candidate profile detail: ' + err.message });
  }
});

/**
 * 7. Natural Language Search
 */
app.post('/api/jobs/:id/search', async (req, res) => {
  const jobId = req.params.id;
  const { query, limit } = req.body;

  if (!query) {
    return res.status(400).json({ error: 'Search query is required.' });
  }

  try {
    // 1. Fetch all candidates matching this job
    const matches = await prisma.jobCandidateMatch.findMany({
      where: { jobId },
      include: {
        candidate: {
          include: {
            skills: true,
            repositories: true
          }
        }
      }
    });

    if (!matches.length) {
      return res.json([]);
    }

    const candidateData = matches.map(m => ({
      id: m.candidate.id,
      name: m.candidate.name,
      githubUrl: m.candidate.githubUrl,
      bio: m.candidate.bio || '',
      location: m.candidate.location || '',
      skills: m.candidate.skills.map(s => s.skillName),
      repositories: m.candidate.repositories.map(r => ({
        name: r.name,
        description: r.description || '',
        languages: JSON.parse(r.languages)
      }))
    }));

    // 2. Query AI Python Service for vector semantic search ranking
    let rankedResults;
    try {
      const aiRes = await axios.post(`${AI_SERVICE_URL}/search`, {
        query,
        candidates: candidateData,
        limit: limit || 15
      });
      rankedResults = aiRes.data; // Array of { id, score }
    } catch (err) {
      console.warn('AI search service failed, using keyword matching fallback:', err.message);
      // Fallback Keyword Scoring
      rankedResults = keywordFallbackSearch(query, candidateData, limit || 15);
    }

    // 3. Assemble and map candidates in order
    const orderedCandidateIds = rankedResults.map(r => r.id);
    const matchedCandidatesMap = new Map();
    
    matches.forEach(m => {
      const skills = m.candidate.skills.map(s => ({
        skillName: s.skillName,
        proficiency: s.proficiency,
        verificationStatus: s.verificationStatus,
        evidence: JSON.parse(s.evidence)
      }));

      const repos = m.candidate.repositories.map(r => ({
        name: r.name,
        description: r.description,
        htmlUrl: r.htmlUrl,
        languages: JSON.parse(r.languages),
        stars: r.stars,
        forks: r.forks,
        commitCount: r.commitCount,
        openPrs: r.openPrs
      }));

      matchedCandidatesMap.set(m.candidate.id, {
        matchId: m.id,
        candidateId: m.candidate.id,
        name: m.candidate.name,
        email: m.candidate.email,
        githubUrl: m.candidate.githubUrl,
        avatarUrl: m.candidate.avatarUrl,
        bio: m.candidate.bio,
        location: m.candidate.location,
        overallScore: m.overallScore,
        skillMatchScore: m.skillMatchScore,
        complexityScore: m.complexityScore,
        openSourceScore: m.openSourceScore,
        docQualityScore: m.docQualityScore,
        matchExplanation: m.matchExplanation,
        skills,
        repositories: repos
      });
    });

    const finalRanked = rankedResults
      .map(item => {
        const fullCandidate = matchedCandidatesMap.get(item.id);
        if (!fullCandidate) return null;
        return {
          ...fullCandidate,
          searchRelevance: item.score
        };
      })
      .filter(Boolean);

    res.json(finalRanked);
  } catch (err) {
    res.status(500).json({ error: 'Failed to perform semantic search: ' + err.message });
  }
});

/**
 * 8. Team Building
 */
app.post('/api/jobs/:id/team-builder', async (req, res) => {
  const jobId = req.params.id;
  const { roles } = req.body; // Map: { Backend: 2, Frontend: 2, DevOps: 1 } or list

  if (!roles || !Object.keys(roles).length) {
    return res.status(400).json({ error: 'Required team role counts are required.' });
  }

  try {
    // 1. Fetch candidates and matches
    const matches = await prisma.jobCandidateMatch.findMany({
      where: { jobId },
      include: {
        candidate: {
          include: {
            skills: true
          }
        }
      }
    });

    if (matches.length === 0) {
      return res.status(400).json({ error: 'No candidates available to form a team. Crawl candidates first.' });
    }

    const candidateData = matches.map(m => ({
      id: m.candidate.id,
      name: m.candidate.name,
      githubUrl: m.candidate.githubUrl,
      overallScore: m.overallScore,
      skills: m.candidate.skills.map(s => ({
        name: s.skillName,
        proficiency: s.proficiency,
        status: s.verificationStatus
      }))
    }));

    // 2. Call Python AI Service team-builder optimization
    let teamResult;
    try {
      const aiRes = await axios.post(`${AI_SERVICE_URL}/build-team`, {
        team_requirements: roles,
        candidates: candidateData
      });
      teamResult = aiRes.data;
    } catch (err) {
      console.warn('AI Team Builder failed, running fallback greedy engine:', err.message);
      teamResult = fallbackTeamBuilder(roles, candidateData);
    }

    // 3. Populate full candidate profile details for the selected team members
    const teamCandidateIds = teamResult.selected_team.map(m => m.id);
    const fullCandidates = await prisma.candidate.findMany({
      where: { id: { in: teamCandidateIds } },
      include: {
        skills: true,
        repositories: true
      }
    });

    const matchedScores = await prisma.jobCandidateMatch.findMany({
      where: { jobId, candidateId: { in: teamCandidateIds } }
    });

    const fullCandidatesFormatted = fullCandidates.map(c => {
      const matchScore = matchedScores.find(s => s.candidateId === c.id);
      return {
        id: c.id,
        name: c.name,
        email: c.email,
        githubUrl: c.githubUrl,
        avatarUrl: c.avatarUrl,
        bio: c.bio,
        location: c.location,
        overallScore: matchScore ? matchScore.overallScore : 0,
        skills: c.skills.map(s => ({
          skillName: s.skillName,
          proficiency: s.proficiency,
          verificationStatus: s.verificationStatus
        })),
        assignedRole: teamResult.selected_team.find(m => m.id === c.id).role
      };
    });

    res.json({
      selectedTeam: fullCandidatesFormatted,
      skillCoverage: teamResult.skill_coverage,
      unmatchedRoles: teamResult.unmatched_roles || [],
      averageFit: teamResult.average_fit || 0
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to build team: ' + err.message });
  }
});

/**
 * Helper Keyword Fallback Search
 */
function keywordFallbackSearch(query, candidates, limit) {
  const queryWords = query.toLowerCase().split(/\s+/);
  const scored = candidates.map(c => {
    let score = 0;
    const textContent = `${c.name} ${c.bio} ${c.location} ${c.skills.join(' ')} ${c.repositories.map(r => `${r.name} ${r.description} ${r.languages.join(' ')}`).join(' ')}`.toLowerCase();
    
    queryWords.forEach(word => {
      if (textContent.includes(word)) {
        score += 1;
        // Boost for skills exact match
        if (c.skills.map(s => s.toLowerCase()).includes(word)) {
          score += 2;
        }
      }
    });

    return {
      id: c.id,
      score: score > 0 ? (score / (queryWords.length * 3)) : 0
    };
  });

  return scored
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Fallback greedy Team Builder
 */
function fallbackTeamBuilder(roles, candidates) {
  const selected_team = [];
  const assigned = new Set();
  const skill_coverage = {};
  
  // Flatten needed positions
  const slots = [];
  Object.keys(roles).forEach(role => {
    for (let j = 0; j < roles[role]; j++) {
      slots.push(role);
    }
  });

  slots.forEach(slotRole => {
    // Score each candidate for this role
    let bestCandidate = null;
    let bestScore = -1;

    candidates.forEach(c => {
      if (assigned.has(c.id)) return;

      let score = c.overallScore; // base score
      // Boost if candidate has keywords matching slotRole (e.g. Frontend vs Backend)
      const isFrontend = slotRole.toLowerCase().includes('front') || slotRole.toLowerCase().includes('ui') || slotRole.toLowerCase().includes('react');
      const isDevops = slotRole.toLowerCase().includes('devops') || slotRole.toLowerCase().includes('infra') || slotRole.toLowerCase().includes('docker') || slotRole.toLowerCase().includes('kubernetes') || slotRole.toLowerCase().includes('ci');
      const isBackend = slotRole.toLowerCase().includes('back') || slotRole.toLowerCase().includes('api') || slotRole.toLowerCase().includes('node') || slotRole.toLowerCase().includes('django');

      c.skills.forEach(s => {
        const skillName = s.name.toLowerCase();
        if (isFrontend && (skillName.includes('react') || skillName.includes('tailwind') || skillName.includes('typescript') || skillName.includes('css') || skillName.includes('html'))) {
          score += 0.2;
        }
        if (isDevops && (skillName.includes('docker') || skillName.includes('kubernetes') || skillName.includes('aws') || skillName.includes('ci') || skillName.includes('ansible') || skillName.includes('terraform'))) {
          score += 0.2;
        }
        if (isBackend && (skillName.includes('node') || skillName.includes('express') || skillName.includes('django') || skillName.includes('postgres') || skillName.includes('api') || skillName.includes('rest') || skillName.includes('python') || skillName.includes('go'))) {
          score += 0.2;
        }
      });

      if (score > bestScore) {
        bestScore = score;
        bestCandidate = c;
      }
    });

    if (bestCandidate) {
      selected_team.push({ id: bestCandidate.id, role: slotRole });
      assigned.add(bestCandidate.id);
      
      // Update coverage metrics
      bestCandidate.skills.forEach(s => {
        if (s.status === 'Verified') {
          skill_coverage[s.name] = (skill_coverage[s.name] || 0) + 1;
        }
      });
    }
  });

  const avgFit = selected_team.length 
    ? (selected_team.reduce((acc, curr) => acc + (candidates.find(c => c.id === curr.id).overallScore), 0) / selected_team.length)
    : 0;

  return {
    selected_team,
    skill_coverage,
    unmatched_roles: slots.slice(selected_team.length),
    average_fit: avgFit
  };
}

/**
 * 9. Analyze Self GitHub
 */
app.post('/api/analyze-self', async (req, res) => {
  const { githubUrl, role, description, simulate } = req.body;

  if (!githubUrl || !role || !description) {
    return res.status(400).json({ error: 'GitHub URL, target role, and job description are required.' });
  }

  const username = parseGithubUsername(githubUrl);
  if (!username) {
    return res.status(400).json({ error: 'Invalid GitHub URL format.' });
  }

  try {
    const isSimulated = simulate === undefined ? true : simulate;
    const crawler = isSimulated ? crawlSimulatedGithub : crawlRealGithub;
    
    const profile = await crawler(username, (logMsg) => {
      console.log(`[Self-Analysis] ${username}: ${logMsg}`);
    });

    const aiRes = await axios.post(`${AI_SERVICE_URL}/analyze-self`, {
      name: profile.name,
      bio: profile.bio || '',
      repositories: profile.repositories,
      target_role: role,
      job_description: description
    });

    res.json({
      profile: {
        name: profile.name,
        email: profile.email,
        githubUrl: profile.githubUrl,
        avatarUrl: profile.avatarUrl,
        bio: profile.bio,
        location: profile.location
      },
      ...aiRes.data
    });
  } catch (err) {
    console.error('Error in self analysis:', err);
    res.status(500).json({ error: 'Failed to perform self-assessment: ' + err.message });
  }
});

// Start Server
app.listen(PORT, async () => {
  console.log(`GitHire Express Backend server running on port ${PORT}`);
  
  // Run Prisma generate/migration checks dynamically if needed, 
  // but we will script this on setup.
});
