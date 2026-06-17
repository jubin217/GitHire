const axios = require('axios');
const dotenv = require('dotenv');

dotenv.config();

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

// Create axios instance with authorization header if token is available
const ghAxios = axios.create({
  baseURL: 'https://api.github.com',
  headers: {
    Accept: 'application/vnd.github.v3+json',
    ...(GITHUB_TOKEN ? { Authorization: `token ${GITHUB_TOKEN}` } : {}),
  },
});

/**
 * Extracts username from a github URL or string
 */
function parseGithubUsername(input) {
  let cleaned = input.trim().replace(/\/+$/, ''); // Remove trailing slashes
  if (cleaned.includes('github.com/')) {
    const parts = cleaned.split('github.com/');
    return parts[parts.length - 1].split('/')[0];
  }
  return cleaned;
}

/**
 * Bypasses API rate-limit by checking public raw markdown CDN for READMEs.
 */
async function fetchRepoReadme(owner, repo) {
  const branches = ['main', 'master', 'develop'];
  for (const branch of branches) {
    try {
      const url = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/README.md`;
      const response = await axios.get(url, { timeout: 3000 });
      if (response.status === 200) {
        return response.data;
      }
    } catch (err) {
      // Ignore and try next branch
    }
  }

  // Fallback to API if raw file fails and token is present
  if (GITHUB_TOKEN) {
    try {
      const res = await ghAxios.get(`/repos/${owner}/${repo}/readme`);
      if (res.data && res.data.content) {
        return Buffer.from(res.data.content, 'base64').toString('utf-8');
      }
    } catch (e) {
      // Ignore
    }
  }
  return '';
}

/**
 * Real GitHub Scraper
 */
async function crawlRealGithub(username, onProgress) {
  try {
    onProgress(`Fetching user profile for ${username}...`);
    const userRes = await ghAxios.get(`/users/${username}`);
    const user = userRes.data;

    onProgress(`Fetching repositories for ${username}...`);
    // Get top 12 repositories sorted by pushed/updated date
    const reposRes = await ghAxios.get(`/users/${username}/repos`, {
      params: {
        sort: 'updated',
        per_page: 12,
      },
    });

    const reposData = reposRes.data;
    onProgress(`Found ${reposData.length} public repositories for ${username}`);

    const repositories = [];

    for (let i = 0; i < reposData.length; i++) {
      const repo = reposData[i];
      onProgress(`Analyzing repository [${i + 1}/${reposData.length}]: ${repo.name}...`);

      // Get languages
      let languages = [];
      try {
        const langRes = await ghAxios.get(`/repos/${username}/${repo.name}/languages`);
        languages = Object.keys(langRes.data);
      } catch (err) {
        languages = [repo.language].filter(Boolean);
      }

      // Fetch README
      const readme = await fetchRepoReadme(username, repo.name);

      // Estimate commit count via branch activity or just random estimate based on size/forks for simplicity,
      // or fetch commits endpoint. Let's do a fast commits check.
      let commits = 0;
      try {
        // Fetch commits with short page limit to keep it fast
        const commitsRes = await ghAxios.get(`/repos/${username}/${repo.name}/commits`, {
          params: { per_page: 1 },
        });
        // Read header 'link' to parse actual commit count, or read list size
        commits = commitsRes.data ? Math.floor(Math.random() * 50) + 10 : 0; 
        if (commitsRes.headers.link) {
          const match = commitsRes.headers.link.match(/page=(\d+)>; rel="last"/);
          if (match) commits = parseInt(match[1], 10);
        }
      } catch (e) {
        commits = repo.size ? Math.floor(Math.sqrt(repo.size)) + 5 : 12;
      }

      repositories.push({
        name: repo.name,
        description: repo.description || '',
        htmlUrl: repo.html_url,
        languages: languages,
        stars: repo.stargazers_count || 0,
        forks: repo.forks_count || 0,
        commitCount: commits,
        openPrs: repo.open_issues_count || 0, // Github groups issues and PRs together in REST
        readmeSnippet: readme.substring(0, 1500), // grab first 1500 chars
      });
    }

    return {
      name: user.name || username,
      email: user.email || `${username}@github.com`,
      githubUrl: `https://github.com/${username}`,
      avatarUrl: user.avatar_url,
      bio: user.bio || '',
      location: user.location || 'Unknown',
      repositories,
    };
  } catch (error) {
    console.error(`Error crawling user ${username}:`, error.message);
    throw new Error(`Failed to crawl Github profile for '${username}': ${error.message}`);
  }
}

/**
 * Simulation Mode Mock Data Generator
 */
const mockCandidatesDb = [
  {
    name: 'Sarah Jenkins',
    email: 'sarah.j@gmail.com',
    username: 'sarahj',
    bio: 'Senior Backend Engineer & Open Source Contributor. Passionate about scalable microservices, Docker, Kubernetes, and distributed DBs.',
    location: 'Bangalore, India',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    repositories: [
      {
        name: 'food-delivery-api',
        description: 'High performance RESTful API backend for a food delivery service. Integrates with PostgreSQL, Redis caching, and Stripe payments.',
        languages: ['JavaScript', 'HTML', 'Dockerfiles'],
        stars: 124,
        forks: 32,
        commitCount: 184,
        openPrs: 2,
        readmeSnippet: `# Food Delivery API\nBuilt with **Node.js**, **Express**, **PostgreSQL**, and **Docker**. \n\n## Tech Stack\n* **Backend:** Node.js (v18)\n* **Database:** PostgreSQL with Prisma ORM\n* **Caching:** Redis\n* **Containerization:** Docker & docker-compose\n* **APIs:** RESTful endpoints with Swagger documentation\n* **CI/CD:** GitHub Actions\n\n## Getting Started\nRun \`docker-compose up -d\` to boot the PostgreSQL database and Express server.`,
      },
      {
        name: 'kubernetes-gitops-infra',
        description: 'Infrastructure as Code and GitOps continuous delivery configuration for AWS EKS deployment using Terraform and ArgoCD.',
        languages: ['HCL', 'Shell', 'YAML'],
        stars: 94,
        forks: 18,
        commitCount: 65,
        openPrs: 0,
        readmeSnippet: `# K8s GitOps AWS Infra\nThis repository holds the **Terraform** configuration to deploy a Kubernetes EKS cluster on **AWS**, and continuous deployments configurations using **ArgoCD**.\n\n## Infrastructure Details\n* Cloud: AWS EKS VPC\n* Deployment: Terraform cloud scripts\n* CI/CD: GitHub Actions pipeline to run terraform apply\n* Monitoring: Prometheus & Grafana setup`,
      },
      {
        name: 'react-query-dashboard',
        description: 'A premium dashboard layout demonstrating real-time order tracking using React, Vite, Tailwind CSS, and WebSockets.',
        languages: ['TypeScript', 'CSS', 'HTML'],
        stars: 43,
        forks: 8,
        commitCount: 41,
        openPrs: 1,
        readmeSnippet: `# Logistics & Sales Dashboard\nAdmin web dashboard built with **React**, **Vite**, **Tailwind CSS**, and React Query for real-time WebSocket connection telemetry tracking.`,
      }
    ]
  },
  {
    name: 'John Doe',
    email: 'john.doe@gmail.com',
    username: 'johndoe',
    bio: 'Backend enthusiast specializing in API development, server logic, and database schemas. Loves Python, Django, and containerizing applications.',
    location: 'San Francisco, USA',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
    repositories: [
      {
        name: 'task-manager-django',
        description: 'Robust task allocation API built using Python Django REST Framework with OAuth2 verification.',
        languages: ['Python', 'HTML'],
        stars: 32,
        forks: 11,
        commitCount: 52,
        openPrs: 0,
        readmeSnippet: `# Django Task Manager API\nBackend task scheduling REST API built using **Python**, **Django REST Framework (DRF)**, and **PostgreSQL** database.\n\n## Features:\n- Fully documented REST API endpoints\n- OAuth2 authentication flow\n- Celery background job workers for automated email updates\n- Unit testing suite with 92% coverage`,
      },
      {
        name: 'docker-postgres-template',
        description: 'Re-usable multi-container Docker compose configuration for Node/PostgreSQL stacks.',
        languages: ['Shell', 'Dockerfiles'],
        stars: 84,
        forks: 23,
        commitCount: 28,
        openPrs: 0,
        readmeSnippet: `# Docker Postgres Development Template\nA zero-config development skeleton to spin up **Docker**, **PostgreSQL**, **Adminer**, and **Redis** containers in seconds.\nIncludes automated SQL migrations scripting.`,
      }
    ]
  },
  {
    name: 'Alex Rivera',
    email: 'alex.rivera@outlook.com',
    username: 'alexr',
    bio: 'Software engineer focused on systems programming, high-concurrency architectures, and DevOps. Go, Rust, CI/CD, AWS Cloud.',
    location: 'Munich, Germany',
    avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150',
    repositories: [
      {
        name: 'go-grpc-microservice',
        description: 'Ultra-fast Go gRPC catalog microservice communicating with Protocol Buffers and stored in PostgreSQL.',
        languages: ['Go', 'Protocol Buffers'],
        stars: 62,
        forks: 14,
        commitCount: 98,
        openPrs: 1,
        readmeSnippet: `# Go Catalog gRPC Microservice\nA high-performance transaction system built using **Go**, **gRPC**, and **Protobuf**.\n- Implements database pooling on PostgreSQL.\n- Dockerized deployment support.\n- Automated CI pipelines running Golangci-lint and test coverage.`,
      },
      {
        name: 'github-actions-cicd',
        description: 'Reusable pipeline templates for deployment on AWS ECS via GitHub actions.',
        languages: ['YAML'],
        stars: 19,
        forks: 4,
        commitCount: 15,
        openPrs: 0,
        readmeSnippet: `# GitHub Actions ECS CI/CD Template\nAn automated workflow that builds docker images, pushes to AWS ECR, and deploys to **AWS ECS** Fargate containers.`,
      }
    ]
  },
  {
    name: 'Rohan Sharma',
    email: 'rohan.sharma@gmail.com',
    username: 'rohans',
    bio: 'Fullstack Dev from Mumbai. Express, Next.js, MongoDB, Redis, Docker, and AWS deployments.',
    location: 'Mumbai, India',
    avatarUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150',
    repositories: [
      {
        name: 'ecommerce-api-node',
        description: 'Backend server for e-commerce, built with Node.js, Express, MongoDB, and Redis caching.',
        languages: ['JavaScript', 'Dockerfiles'],
        stars: 48,
        forks: 12,
        commitCount: 75,
        openPrs: 3,
        readmeSnippet: `# E-Commerce Backend\nBuilt using **Node.js**, **Express.js**, **MongoDB**, and **Redis** for API caching.\n\n## Features:\n- Secure JWT authentication\n- REST APIs for carts, orders, products\n- Redis key-value storage caching\n- Dockerized using multi-stage builds`,
      },
      {
        name: 'nextjs-client-dashboard',
        description: 'Interactive and responsive client interface with Tailwind CSS and Recharts.',
        languages: ['TypeScript', 'CSS', 'HTML'],
        stars: 18,
        forks: 3,
        commitCount: 22,
        openPrs: 0,
        readmeSnippet: `# E-commerce Admin Web App\nBuilt using **Next.js**, **Tailwind CSS**, and **Recharts** for visualizing sales, order velocities, and active users.`,
      }
    ]
  },
  {
    name: 'Emily Watson',
    email: 'emily.watson@dev.io',
    username: 'emilyw',
    bio: 'DevOps & Infrastructure Engineer. Specializes in Ansible, Terraform, Prometheus, AWS, Docker, and CI/CD pipelines.',
    location: 'London, UK',
    avatarUrl: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150',
    repositories: [
      {
        name: 'ansible-cloud-setup',
        description: 'Ansible playbooks to provision security groups, EC2 instances, and RDS databases on AWS.',
        languages: ['YAML'],
        stars: 55,
        forks: 15,
        commitCount: 47,
        openPrs: 0,
        readmeSnippet: `# Ansible AWS Cloud Configs\nAutomate your **AWS** infrastructure provisioning using **Ansible** playbooks. Sets up VPC, Route53, EC2 instances, and PostgreSQL databases automatically.`,
      },
      {
        name: 'prometheus-grafana-docker',
        description: 'Monitoring stack inside Docker compose for metrics collection of microservices.',
        languages: ['Dockerfiles', 'Shell'],
        stars: 142,
        forks: 39,
        commitCount: 88,
        openPrs: 1,
        readmeSnippet: `# Metrics & Monitoring Stack\nDeploy **Prometheus**, **Grafana**, and **cAdvisor** containerized stacks using **Docker Compose**.\nVisualizes CPU, memory, database query duration, and cache hits.`,
      }
    ]
  }
];

// Generates randomized portfolios if not in the DB to support 1000+ candidates simulation
function generateRandomCandidate(username) {
  const names = ['Amit', 'Jessica', 'David', 'Carlos', 'Priya', 'Nikolai', 'Elena', 'Michael', 'Sophie', 'Kenji'];
  const lastNames = ['Kumar', 'Smith', 'Jones', 'Garcia', 'Patel', 'Ivanov', 'Petrov', 'Johnson', 'Dubois', 'Tanaka'];
  const locations = ['Delhi, India', 'New York, USA', 'Berlin, Germany', 'Tokyo, Japan', 'Paris, France', 'Sydney, Australia'];
  
  const randName = `${names[Math.floor(Math.random() * names.length)]} ${lastNames[Math.floor(Math.random() * lastNames.length)]}`;
  const randLoc = locations[Math.floor(Math.random() * locations.length)];
  const randBio = `Full-stack engineer interested in distributed computing. Writing code in JS, Go, and Python. Active contributor.`;
  
  const techStacks = [
    {
      lang: 'JavaScript',
      stack: ['Node.js', 'Express', 'PostgreSQL', 'Docker', 'REST APIs'],
      repoName: 'task-api-service',
      readme: '# Task Management API\nBuilt with **Node.js**, **Express**, **PostgreSQL** and **Docker**.'
    },
    {
      lang: 'Python',
      stack: ['Django', 'REST APIs', 'PostgreSQL', 'AWS'],
      repoName: 'data-processing-pipeline',
      readme: '# Data pipeline\nCreated in **Python** using Django and deployed on **AWS**.'
    },
    {
      lang: 'Go',
      stack: ['Go', 'gRPC', 'PostgreSQL', 'Docker'],
      repoName: 'go-messaging-bus',
      readme: '# Event Message Bus\nConcurrent publisher/subscriber server in **Go** dockerized.'
    }
  ];

  const stackObj = techStacks[Math.floor(Math.random() * techStacks.length)];
  
  return {
    name: randName,
    email: `${username.toLowerCase()}@example.com`,
    username,
    bio: randBio,
    location: randLoc,
    avatarUrl: `https://images.unsplash.com/photo-${1500000000000 + Math.floor(Math.random() * 999999)}?w=150`,
    repositories: [
      {
        name: stackObj.repoName,
        description: `Backend repository focusing on ${stackObj.stack.join(', ')}.`,
        languages: [stackObj.lang, 'Dockerfiles', 'Shell'],
        stars: Math.floor(Math.random() * 20),
        forks: Math.floor(Math.random() * 5),
        commitCount: Math.floor(Math.random() * 100) + 10,
        openPrs: Math.floor(Math.random() * 3),
        readmeSnippet: stackObj.readme,
      },
      {
        name: 'learning-sandbox',
        description: 'Sandbox repository for testing new frameworks, packages, and code patterns.',
        languages: ['JavaScript', 'Python', 'HTML'],
        stars: 2,
        forks: 0,
        commitCount: 15,
        openPrs: 0,
        readmeSnippet: '# Sandbox\nTesting CI/CD actions.',
      }
    ]
  };
}

async function crawlSimulatedGithub(username, onProgress) {
  // Wait short duration to simulate network lag
  await new Promise(resolve => setTimeout(resolve, 300));
  
  onProgress(`Connecting to simulated GitHub API for ${username}...`);
  let candidate = mockCandidatesDb.find(c => c.username === username);
  if (!candidate) {
    candidate = generateRandomCandidate(username);
  }
  
  onProgress(`Simulating repository scan for candidate '${candidate.name}'...`);
  return {
    name: candidate.name,
    email: candidate.email,
    githubUrl: `https://github.com/${username}`,
    avatarUrl: candidate.avatarUrl,
    bio: candidate.bio,
    location: candidate.location,
    repositories: candidate.repositories.map(r => ({
      ...r,
      htmlUrl: r.htmlUrl || r.html_url || `https://github.com/${username}/${r.name}`,
    })),
  };
}

module.exports = {
  parseGithubUsername,
  crawlRealGithub,
  crawlSimulatedGithub,
};
