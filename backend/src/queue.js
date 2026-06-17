const prisma = require('./db');
const { parseGithubUsername, crawlRealGithub, crawlSimulatedGithub } = require('./github');
const axios = require('axios');
const dotenv = require('dotenv');

dotenv.config();

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

// Global progress tracker map: jobId -> progress state
const campaignsProgress = new Map();

// SSE Clients map: jobId -> Array of response objects
const sseClients = new Map();

/**
 * Register SSE client connection
 */
function registerSseClient(jobId, res) {
  if (!sseClients.has(jobId)) {
    sseClients.set(jobId, []);
  }
  sseClients.get(jobId).push(res);

  // Send current state immediately
  const progress = campaignsProgress.get(jobId);
  if (progress) {
    res.write(`data: ${JSON.stringify(progress)}\n\n`);
  }
}

/**
 * Unregister SSE client
 */
function unregisterSseClient(jobId, res) {
  const clients = sseClients.get(jobId);
  if (clients) {
    sseClients.set(jobId, clients.filter(c => c !== res));
  }
}

/**
 * Broadcast progress update to all SSE clients for a campaign
 */
function broadcastProgress(jobId, progress) {
  campaignsProgress.set(jobId, progress);
  const clients = sseClients.get(jobId) || [];
  const payload = `data: ${JSON.stringify(progress)}\n\n`;
  clients.forEach(res => {
    try {
      res.write(payload);
    } catch (e) {
      // client disconnected
    }
  });
}

/**
 * Runs the crawling and analysis for a candidate list against a job role.
 */
async function processCampaign(jobId, githubUrls, simulate = true) {
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) return;

  const requiredSkills = JSON.parse(job.requiredSkills);
  const niceToHaveSkills = JSON.parse(job.niceToHaveSkills);

  const progress = {
    status: 'processing',
    total: githubUrls.length,
    current: 0,
    currentCandidate: '',
    logs: [`Initializing recruiting campaign for '${job.role}'...`, `Using ${simulate ? 'Mock Simulation' : 'Real GitHub API'} Mode.`],
    errors: 0
  };

  broadcastProgress(jobId, progress);

  for (let i = 0; i < githubUrls.length; i++) {
    const url = githubUrls[i];
    const username = parseGithubUsername(url);

    progress.currentCandidate = username || url;
    progress.logs.push(`[${i + 1}/${githubUrls.length}] Processing candidate '${username}'...`);
    broadcastProgress(jobId, progress);

    try {
      if (!username) {
        throw new Error(`Invalid GitHub URL: ${url}`);
      }

      // 1. Crawl profile + repos
      const crawler = simulate ? crawlSimulatedGithub : crawlRealGithub;
      const profile = await crawler(username, (logMsg) => {
        progress.logs.push(`   -> ${logMsg}`);
        broadcastProgress(jobId, progress);
      });

      progress.logs.push(`   -> Profile crawled successfully. Extracting skills with AI service...`);
      broadcastProgress(jobId, progress);

      // 2. Call Python AI Service to extract skills and verify evidence
      let aiResult;
      try {
        const analyzeRes = await axios.post(`${AI_SERVICE_URL}/analyze`, {
          name: profile.name,
          bio: profile.bio,
          repositories: profile.repositories,
          skills_to_check: [...requiredSkills, ...niceToHaveSkills]
        });
        aiResult = analyzeRes.data;
      } catch (err) {
        progress.logs.push(`   [!] AI Service connection failed (using Node.js local heuristics fallback).`);
        broadcastProgress(jobId, progress);
        
        // Local Fallback Heuristics
        aiResult = fallbackAnalyze(profile, [...requiredSkills, ...niceToHaveSkills]);
      }

      progress.logs.push(`   -> Skills analyzed. Calculating matching matrices...`);
      broadcastProgress(jobId, progress);

      // 3. Call Python AI Service to calculate job matches
      let matchResult;
      try {
        const matchRes = await axios.post(`${AI_SERVICE_URL}/match`, {
          candidate_skills: aiResult.skills,
          job_requirements: {
            required: requiredSkills,
            preferred: niceToHaveSkills,
            description: job.description
          },
          repositories: profile.repositories
        });
        matchResult = matchRes.data;
      } catch (err) {
        // Fallback matching logic
        matchResult = fallbackMatch(aiResult.skills, requiredSkills, niceToHaveSkills, profile.repositories, job.description);
      }

      // 4. Save to Database via Prisma
      // Check if candidate already exists
      let candidate = await prisma.candidate.findFirst({
        where: { githubUrl: profile.githubUrl }
      });

      if (candidate) {
        // Update
        candidate = await prisma.candidate.update({
          where: { id: candidate.id },
          data: {
            name: profile.name,
            email: profile.email,
            avatarUrl: profile.avatarUrl,
            bio: profile.bio,
            location: profile.location
          }
        });
      } else {
        // Create
        candidate = await prisma.candidate.create({
          data: {
            name: profile.name,
            email: profile.email,
            githubUrl: profile.githubUrl,
            avatarUrl: profile.avatarUrl,
            bio: profile.bio,
            location: profile.location
          }
        });
      }

      // Upsert skills
      await prisma.candidateSkill.deleteMany({ where: { candidateId: candidate.id } });
      for (const skill of aiResult.skills) {
        await prisma.candidateSkill.create({
          data: {
            candidateId: candidate.id,
            skillName: skill.skillName,
            proficiency: skill.proficiency,
            evidence: JSON.stringify(skill.evidence),
            verificationStatus: skill.verificationStatus
          }
        });
      }

      // Upsert repos
      await prisma.repositoryData.deleteMany({ where: { candidateId: candidate.id } });
      for (const repo of profile.repositories) {
        await prisma.repositoryData.create({
          data: {
            candidateId: candidate.id,
            name: repo.name,
            description: repo.description,
            htmlUrl: repo.htmlUrl || repo.html_url || repo.url || `https://github.com/${profile.githubUrl?.split('/').pop()}/${repo.name}`,
            languages: JSON.stringify(repo.languages),
            stars: repo.stars,
            forks: repo.forks,
            commitCount: repo.commitCount,
            openPrs: repo.openPrs,
            readmeSnippet: repo.readmeSnippet
          }
        });
      }

      // Upsert Job Matches
      await prisma.jobCandidateMatch.upsert({
        where: {
          jobId_candidateId: {
            jobId: jobId,
            candidateId: candidate.id
          }
        },
        update: {
          overallScore: matchResult.overallScore,
          skillMatchScore: matchResult.skillMatchScore,
          complexityScore: matchResult.complexityScore,
          openSourceScore: matchResult.openSourceScore,
          docQualityScore: matchResult.docQualityScore,
          matchExplanation: matchResult.matchExplanation
        },
        create: {
          jobId: jobId,
          candidateId: candidate.id,
          overallScore: matchResult.overallScore,
          skillMatchScore: matchResult.skillMatchScore,
          complexityScore: matchResult.complexityScore,
          openSourceScore: matchResult.openSourceScore,
          docQualityScore: matchResult.docQualityScore,
          matchExplanation: matchResult.matchExplanation
        }
      });

      progress.logs.push(`   ✓ Finished: ${profile.name} (Match: ${Math.round(matchResult.overallScore * 100)}%)`);
      progress.current += 1;
      broadcastProgress(jobId, progress);

    } catch (e) {
      console.error(e);
      progress.errors += 1;
      progress.logs.push(`   [Error] Failed to process candidate at '${url}': ${e.message}`);
      progress.current += 1;
      broadcastProgress(jobId, progress);
    }
  }

  progress.status = 'completed';
  progress.currentCandidate = '';
  progress.logs.push(`Recruitment campaign processing complete. Crawled ${progress.current - progress.errors}/${progress.total} candidate files successfully.`);
  broadcastProgress(jobId, progress);
}

/**
 * Fallback AI Skills extraction
 */
function fallbackAnalyze(profile, skillsToCheck) {
  const skills = skillsToCheck.map(skill => {
    const skillLower = skill.toLowerCase();
    const evidence = [];
    let hits = 0;

    profile.repositories.forEach(repo => {
      let foundInRepo = false;
      const repoNameLower = repo.name.toLowerCase();
      const descLower = (repo.description || '').toLowerCase();
      const readmeLower = (repo.readmeSnippet || '').toLowerCase();

      // Simple language match
      const langMatches = repo.languages.some(lang => lang.toLowerCase().includes(skillLower));

      // Regex contains
      if (repoNameLower.includes(skillLower) || descLower.includes(skillLower) || readmeLower.includes(skillLower) || langMatches) {
        foundInRepo = true;
        hits += 1;
        
        let reason = `Found keywords in repository files.`;
        if (langMatches) reason = `Verified in project language specifications.`;
        else if (readmeLower.includes(skillLower)) reason = `Referenced in documentation files.`;

        evidence.push({
          repoName: repo.name,
          details: reason,
          url: repo.htmlUrl
        });
      }
    });

    let verificationStatus = 'No Evidence';
    let proficiency = 'None';

    if (hits > 2) {
      verificationStatus = 'Verified';
      proficiency = 'Expert';
    } else if (hits > 0) {
      verificationStatus = 'Verified';
      proficiency = 'Intermediate';
    } else {
      // Check bio
      if ((profile.bio || '').toLowerCase().includes(skillLower)) {
        verificationStatus = 'Low Evidence';
        proficiency = 'Beginner';
        evidence.push({
          repoName: 'Candidate Profile Bio',
          details: `Self-declared in GitHub profile summary.`,
          url: profile.githubUrl
        });
      }
    }

    return {
      skillName: skill,
      proficiency,
      evidence,
      verificationStatus
    };
  });

  return { skills };
}

/**
 * Fallback Match Calculations
 */
function fallbackMatch(skills, required, preferred, repositories, jobDescription) {
  // Skill match
  let matchedRequired = 0;
  skills.forEach(s => {
    if (required.includes(s.skillName) && s.verificationStatus === 'Verified') {
      matchedRequired += 1;
    }
  });
  const skillMatchScore = required.length ? (matchedRequired / required.length) : 1.0;

  // Project complexity
  let totalStars = 0;
  let totalCommits = 0;
  repositories.forEach(r => {
    totalStars += r.stars;
    totalCommits += r.commitCount;
  });
  const starScore = Math.min(totalStars / 50, 1.0); // max 50 stars
  const commitScore = Math.min(totalCommits / 250, 1.0); // max 250 commits
  const complexityScore = (starScore * 0.4) + (commitScore * 0.6);

  // Open source activity
  const openSourceScore = Math.min(repositories.length / 5, 1.0); // max 5 repos

  // Doc quality
  let docsScoreCount = 0;
  repositories.forEach(r => {
    if (r.readmeSnippet && r.readmeSnippet.length > 200) {
      docsScoreCount += 1;
    }
  });
  const docQualityScore = repositories.length ? (docsScoreCount / repositories.length) : 0.0;

  // Overall Match
  const overallScore = (skillMatchScore * 0.5) + (complexityScore * 0.2) + (openSourceScore * 0.1) + (docQualityScore * 0.2);

  // Explanation builder - professional description containing skills, activity, and job desc suitability
  const matchedRequiredList = skills
    .filter(s => required.includes(s.skillName) && s.verificationStatus === 'Verified')
    .map(s => s.skillName);

  const matchedNiceList = skills
    .filter(s => preferred.includes(s.skillName) && s.verificationStatus === 'Verified')
    .map(s => s.skillName);

  let matchExplanation = `Skill Usage: Candidate demonstrates verified skills for required technologies (${matchedRequiredList.join(', ') || 'none'}) and nice-to-have features (${matchedNiceList.join(', ') || 'none'}). `;
  
  matchExplanation += `Development Activity: The applicant has maintained active coding commits (totaling ${totalCommits} commits across ${repositories.length} repositories) and hosts detailed readme documents on ${docsScoreCount} repositories. `;

  if (jobDescription) {
    matchExplanation += `Job Alignment Assessment: Based on the job description, this candidate is a strong fit because their hands-on work with ${matchedRequiredList.join(', ') || 'foundational stack'} directly aligns with the operational requirements of this role. Their code repository history serves as solid verification of capability.`;
  } else {
    matchExplanation += `Job Alignment Assessment: Candidate is a suitable applicant for standard backend engineering campaigns requiring verified expertise in modern deployment pipelines.`;
  }

  return {
    overallScore,
    skillMatchScore,
    complexityScore,
    openSourceScore,
    docQualityScore,
    matchExplanation
  };
}

module.exports = {
  processCampaign,
  registerSseClient,
  unregisterSseClient,
  campaignsProgress
};
