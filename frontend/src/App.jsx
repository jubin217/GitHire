import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { 
  Users, Briefcase, Plus, Upload, Play, Search, AlertCircle, 
  Settings, CheckCircle2, ChevronRight, UserPlus, RefreshCw, 
  Award, FileText, Database, ShieldAlert, Sparkles, LayoutGrid, ListTodo
} from 'lucide-react';
import CandidateDrawer from './components/CandidateDrawer';

const API_BASE = 'http://localhost:5000/api';

export default function App() {
  // Navigation states
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'campaigns' | 'campaign-view' | 'self-assessment'
  
  // Scroll reveal Intersection Observer setup
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
        }
      });
    }, { threshold: 0.1 });

    const timer = setTimeout(() => {
      const elements = document.querySelectorAll('.scroll-reveal');
      elements.forEach(el => observer.observe(el));
    }, 100);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [activeTab]);
  
  // Job Campaign lists
  const [campaigns, setCampaigns] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  
  // Create Campaign modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRole, setNewRole] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTargetCount, setNewTargetCount] = useState(20);
  const [newReqSkills, setNewReqSkills] = useState(['Node.js', 'PostgreSQL', 'Docker', 'REST APIs']);
  const [newNiceSkills, setNewNiceSkills] = useState(['AWS', 'CI/CD', 'Open Source']);
  const [skillInput, setSkillInput] = useState('');
  const [niceSkillInput, setNiceSkillInput] = useState('');

  // Active Campaign states
  const [candidatesText, setCandidatesText] = useState('');
  const [simulateCrawler, setSimulateCrawler] = useState(true);
  const [candidates, setCandidates] = useState([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  
  // Crawler progress status from SSE
  const [crawlProgress, setCrawlProgress] = useState(null);
  const sseSource = useRef(null);

  // Natural Language Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  
  // Team Building states
  const [teamRoles, setTeamRoles] = useState({ Backend: 2, Frontend: 2, DevOps: 1 });
  const [teamResult, setTeamResult] = useState(null);
  const [buildingTeam, setBuildingTeam] = useState(false);

  // Self assessment state variables
  const [selfGithubUrl, setSelfGithubUrl] = useState('');
  const [selfRole, setSelfRole] = useState('Backend Developer');
  const [selfDesc, setSelfDesc] = useState('');
  const [selfSimulate, setSelfSimulate] = useState(true);
  const [selfResult, setSelfResult] = useState(null);
  const [loadingSelf, setLoadingSelf] = useState(false);
  const [selfActiveTab, setSelfActiveTab] = useState('fit'); // 'fit' | 'roadmap' | 'projects'

  // Load jobs initially
  useEffect(() => {
    loadCampaigns();
  }, []);

  // Poll progress / handle SSE when job is active
  useEffect(() => {
    if (selectedJob) {
      loadCandidates(selectedJob.id);
      setupSseProgress(selectedJob.id);
    } else {
      cleanupSse();
    }
    return () => cleanupSse();
  }, [selectedJob]);

  const loadCampaigns = async () => {
    try {
      const res = await axios.get(`${API_BASE}/jobs`);
      setCampaigns(res.data);
    } catch (err) {
      console.error('Error fetching jobs:', err);
    }
  };

  const loadCandidates = async (jobId) => {
    setLoadingCandidates(true);
    try {
      const res = await axios.get(`${API_BASE}/jobs/${jobId}/candidates`);
      // Attach index rank
      const ranked = res.data.map((c, i) => ({ ...c, rank: i + 1 }));
      setCandidates(ranked);
    } catch (err) {
      console.error('Error loading candidates:', err);
    } finally {
      setLoadingCandidates(false);
    }
  };

  const setupSseProgress = (jobId) => {
    cleanupSse();
    const url = `${API_BASE}/jobs/${jobId}/progress`;
    console.log('Connecting to SSE:', url);
    
    sseSource.current = new EventSource(url);
    
    sseSource.current.onmessage = (event) => {
      const progress = JSON.parse(event.data);
      console.log('SSE Progress Update:', progress);
      setCrawlProgress(progress);

      // Auto refresh candidates list when completed
      if (progress.status === 'completed') {
        loadCandidates(jobId);
        loadCampaigns();
      }
    };

    sseSource.current.onerror = (err) => {
      console.error('SSE connection error:', err);
    };
  };

  const cleanupSse = () => {
    if (sseSource.current) {
      sseSource.current.close();
      sseSource.current = null;
    }
    setCrawlProgress(null);
  };

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    if (!newRole || !newReqSkills.length) return;

    try {
      const res = await axios.post(`${API_BASE}/jobs`, {
        role: newRole,
        description: newDescription,
        requiredSkills: newReqSkills,
        niceToHaveSkills: newNiceSkills,
        targetCount: newTargetCount
      });
      setShowCreateModal(false);
      // Reset form
      setNewRole('');
      setNewDescription('');
      setNewReqSkills(['Node.js', 'PostgreSQL', 'Docker', 'REST APIs']);
      setNewNiceSkills(['AWS', 'CI/CD', 'Open Source']);
      loadCampaigns();
      
      // Select the new campaign immediately
      setSelectedJob(res.data);
      setActiveTab('campaign-view');
    } catch (err) {
      console.error('Error creating campaign:', err);
    }
  };

  const extractGithubLinks = (text) => {
    const regex = /(?:github\.com\/)([a-zA-Z0-9_-]+)/gi;
    const matches = [];
    let match;
    while ((match = regex.exec(text)) !== null) {
      matches.push(`github.com/${match[1]}`);
    }
    return Array.from(new Set(matches));
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    const fileExtension = file.name.split('.').pop().toLowerCase();

    if (fileExtension === 'xlsx' || fileExtension === 'xls') {
      reader.onload = (evt) => {
        try {
          const data = new Uint8Array(evt.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          let combinedText = '';
          workbook.SheetNames.forEach((sheetName) => {
            const sheet = workbook.Sheets[sheetName];
            const csv = XLSX.utils.sheet_to_csv(sheet);
            combinedText += csv + '\n';
          });
          const links = extractGithubLinks(combinedText);
          if (links.length > 0) {
            setCandidatesText(prev => (prev ? prev + '\n' + links.join('\n') : links.join('\n')));
            alert(`Successfully extracted ${links.length} candidate GitHub profile links from spreadsheet cells!`);
          } else {
            alert('No GitHub profile links found in this spreadsheet.');
          }
        } catch (err) {
          console.error(err);
          alert('Error parsing spreadsheet file.');
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      // txt or csv
      reader.onload = (evt) => {
        const text = evt.target.result;
        const links = extractGithubLinks(text);
        if (links.length > 0) {
          setCandidatesText(prev => (prev ? prev + '\n' + links.join('\n') : links.join('\n')));
          alert(`Successfully extracted ${links.length} candidate GitHub profile links from file!`);
        } else {
          alert('No GitHub profile links found in this file.');
        }
      };
      reader.readAsText(file);
    }
    // Reset file input
    e.target.value = '';
  };

  const handleStartCrawl = async () => {
    if (!candidatesText.trim() || !selectedJob) return;

    // Parse candidate names/URLs (newline separated)
    const lines = candidatesText.split('\n').map(l => l.trim()).filter(Boolean);
    
    try {
      await axios.post(`${API_BASE}/jobs/${selectedJob.id}/candidates/upload`, {
        candidates: lines,
        simulate: simulateCrawler
      });
      // Clear textbox
      setCandidatesText('');
      // Open progress tracker
      setupSseProgress(selectedJob.id);
    } catch (err) {
      console.error('Error starting crawl:', err);
    }
  };

  const handleSemanticSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim() || !selectedJob) {
      loadCandidates(selectedJob.id); // reset if search is cleared
      return;
    }

    setIsSearching(true);
    try {
      const res = await axios.post(`${API_BASE}/jobs/${selectedJob.id}/search`, {
        query: searchQuery,
        limit: 20
      });
      const ranked = res.data.map((c, i) => ({ ...c, rank: i + 1 }));
      setCandidates(ranked);
    } catch (err) {
      console.error('Error in semantic search:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleBuildTeam = async () => {
    if (!selectedJob) return;
    setBuildingTeam(true);
    try {
      const res = await axios.post(`${API_BASE}/jobs/${selectedJob.id}/team-builder`, {
        roles: teamRoles
      });
      setTeamResult(res.data);
    } catch (err) {
      console.error('Error assembling team:', err);
    } finally {
      setBuildingTeam(false);
    }
  };

  const handleSelfAssessment = async () => {
    if (!selfGithubUrl.trim() || !selfRole.trim() || !selfDesc.trim()) return;
    
    setLoadingSelf(true);
    setSelfResult(null);
    
    try {
      const res = await axios.post(`${API_BASE}/analyze-self`, {
        githubUrl: selfGithubUrl,
        role: selfRole,
        description: selfDesc,
        simulate: selfSimulate
      });
      setSelfResult(res.data);
    } catch (err) {
      console.error(err);
      alert('Failed to run self assessment: ' + (err.response?.data?.error || err.message));
    } finally {
      setLoadingSelf(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-950">
      
      {/* Top Navbar */}
      <header className="border-b border-brand-500/10 bg-slate-900/60 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => { setSelectedJob(null); setActiveTab('home'); }}>
            <img src="/ll.png" alt="GitHire Logo" className="w-10 h-10 object-contain rounded-xl border border-brand-500/20 shadow-lg shadow-brand-500/10" />
            <div>
              <span className="font-extrabold text-xl tracking-tight text-white">Git<span className="text-brand-400">Hire</span></span>
              <span className="text-[10px] text-brand-300/80 block -mt-1 font-medium font-mono">Evidence-Based Recruitment</span>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <button 
              onClick={() => { setSelectedJob(null); setActiveTab('home'); }} 
              className={`text-xs px-3 py-1.5 rounded-xl font-medium transition cursor-pointer ${
                activeTab === 'home'
                  ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)]' 
                  : 'text-slate-200'
              }`}
            >
              Home
            </button>
            <button 
              onClick={() => { setSelectedJob(null); setActiveTab('campaigns'); }} 
              className={`text-xs px-3 py-1.5 rounded-xl font-medium transition cursor-pointer ${
                activeTab === 'campaigns' || activeTab === 'campaign-view'
                  ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)]' 
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Recruiter Hub
            </button>
            <button 
              onClick={() => { setSelectedJob(null); setActiveTab('self-assessment'); }} 
              className={`text-xs px-3 py-1.5 rounded-xl font-medium transition cursor-pointer ${
                activeTab === 'self-assessment' 
                  ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20 shadow-[0_0_15px_rgba(99,102,241,0.1)]' 
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Self Assessment
            </button>
            <div className="h-4 w-px bg-slate-800 mx-1" />
            <button 
              onClick={() => setShowCreateModal(true)} 
              className="glow-btn flex items-center gap-1.5 text-xs py-2 px-4 rounded-xl"
            >
              <Plus className="w-3.5 h-3.5" />
              New Job Campaign
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        
        {/* VIEW 0: Home / Landing Page */}
        {activeTab === 'home' && (
          <div className="space-y-24 py-6">
            
            {/* HERO SECTION */}
            <div className="grid lg:grid-cols-5 gap-12 items-center">
              
              {/* Left Column: Core CTA and Marketing */}
              <div className="lg:col-span-3 space-y-6 text-left animate-fade-in-up">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-300 text-xs font-semibold shadow-[0_0_15px_rgba(16,185,129,0.1)]">
                  <Sparkles className="w-3.5 h-3.5 text-brand-400" />
                  <span>Next-Gen Developer Portfolio Intelligence</span>
                </div>
                <h1 className="text-4xl md:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.1]">
                  Verify Raw Code.<br />
                  <span className="gradient-text">Not Self-Claims.</span>
                </h1>
                <p className="text-slate-400 text-sm md:text-base leading-relaxed max-w-xl font-light">
                  GitHire scans candidate commit histories, pulls README documentation structures, checks coding active frequencies, and verifies languages directly from GitHub to short-list matches based on concrete evidence.
                </p>

                <div className="flex flex-wrap gap-4 pt-2">
                  <button 
                    onClick={() => setActiveTab('campaigns')}
                    className="glow-btn flex items-center gap-2 text-sm px-6 py-3.5"
                  >
                    <Briefcase className="w-4 h-4" />
                    Recruiter Hub
                  </button>
                  <button 
                    onClick={() => setActiveTab('self-assessment')}
                    className="glow-btn-secondary flex items-center gap-2 text-sm px-6 py-3.5"
                  >
                    <UserPlus className="w-4 h-4 text-purple-400" />
                    Developer Self-Assessment
                  </button>
                </div>
              </div>

              {/* Right Column: Floating Visual Interactive Mockup */}
              <div className="lg:col-span-2 flex justify-center animate-float">
                <div className="w-full max-w-sm glass-card p-6 rounded-2xl border border-brand-500/20 shadow-[0_0_50px_rgba(16,185,129,0.1)] space-y-5">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-3">
                      <img src="/ll.png" alt="logo" className="w-10 h-10 object-contain rounded-xl border border-brand-500/20" />
                      <div>
                        <h4 className="text-xs font-bold text-slate-200">Carlos Dubois</h4>
                        <span className="text-[9px] text-slate-500 font-mono">@carlosdubois</span>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded">Mock Profile</span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-semibold uppercase tracking-wider">Overall Fit Compatibility</span>
                      <span className="font-bold text-brand-400 text-xs">88%</span>
                    </div>
                    <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-brand-500 h-full rounded-full" style={{ width: '88%' }} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="bg-slate-950/40 p-2.5 rounded-xl border border-slate-850 text-center">
                      <span className="text-[9px] text-slate-500 block">Skill Match</span>
                      <span className="text-xs font-bold text-slate-200">92%</span>
                    </div>
                    <div className="bg-slate-950/40 p-2.5 rounded-xl border border-slate-850 text-center">
                      <span className="text-[9px] text-slate-500 block">Repository Stars</span>
                      <span className="text-xs font-bold text-slate-200">23 ★</span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 block">Verified Evidence checklist</span>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-[9px] font-bold bg-brand-500/15 text-brand-300 border border-brand-500/20 px-2 py-0.5 rounded">✓ Node.js</span>
                      <span className="text-[9px] font-bold bg-brand-500/15 text-brand-300 border border-brand-500/20 px-2 py-0.5 rounded">✓ PostgreSQL</span>
                      <span className="text-[9px] font-bold bg-brand-500/15 text-brand-300 border border-brand-500/20 px-2 py-0.5 rounded">✓ Docker</span>
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* STATS TICKER */}
            <div className="w-full bg-slate-900/20 border-y border-slate-800/60 py-6 overflow-hidden relative">
              <div className="flex justify-around items-center gap-8 text-center max-w-5xl mx-auto scroll-reveal">
                <div>
                  <div className="text-3xl font-black text-brand-300">1,200+</div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 mt-1 font-semibold">GitHub Profiles Analyzed</div>
                </div>
                <div className="h-8 w-px bg-slate-800" />
                <div>
                  <div className="text-3xl font-black text-brand-300">98%</div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 mt-1 font-semibold">AI Semantic Match Accuracy</div>
                </div>
                <div className="h-8 w-px bg-slate-800" />
                <div>
                  <div className="text-3xl font-black text-brand-300">12s</div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 mt-1 font-semibold">Average Crawl & Audit Time</div>
                </div>
              </div>
            </div>

            {/* FEATURES GRID SECTION - WITH SCROLL REVEAL */}
            <div className="space-y-12 scroll-reveal">
              <div className="text-center space-y-3">
                <h2 className="text-3xl font-extrabold text-white">Full-Suite Portfolio Auditing</h2>
                <p className="text-slate-400 text-sm max-w-xl mx-auto font-light leading-relaxed">
                  GitHire parses public files, executes semantic searches, and runs allocation optimization algorithms.
                </p>
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                
                {/* Feature 1 */}
                <div className="glass-card glass-card-hover p-6 rounded-2xl text-left space-y-4">
                  <div className="w-10 h-10 rounded-xl feature-icon-container flex items-center justify-center text-brand-400">
                    <Database className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-200 text-sm">Deep Profile Crawling</h3>
                  <p className="text-slate-400 text-xs font-light leading-relaxed">
                    Automatically crawl repositories, commit frequencies, pull requests, and readme files to pull authentic codebase evidence.
                  </p>
                </div>

                {/* Feature 2 */}
                <div className="glass-card glass-card-hover p-6 rounded-2xl text-left space-y-4">
                  <div className="w-10 h-10 rounded-xl feature-icon-container flex items-center justify-center text-brand-400">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-200 text-sm">NLP Skill Verification</h3>
                  <p className="text-slate-400 text-xs font-light leading-relaxed">
                    AI models parse README documentation and codebase indicators to distinguish between "expert" and "low-evidence" skills.
                  </p>
                </div>

                {/* Feature 3 */}
                <div className="glass-card glass-card-hover p-6 rounded-2xl text-left space-y-4">
                  <div className="w-10 h-10 rounded-xl feature-icon-container flex items-center justify-center text-brand-400">
                    <Search className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-200 text-sm">Semantic Candidate Search</h3>
                  <p className="text-slate-400 text-xs font-light leading-relaxed">
                    Search candidate profiles using natural language queries (e.g. "React developer who works on Kubernetes CI/CD actions").
                  </p>
                </div>

                {/* Feature 4 */}
                <div className="glass-card glass-card-hover p-6 rounded-2xl text-left space-y-4">
                  <div className="w-10 h-10 rounded-xl feature-icon-container flex items-center justify-center text-brand-400">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-200 text-sm">AI Team Composition Solver</h3>
                  <p className="text-slate-400 text-xs font-light leading-relaxed">
                    Enter team requirements and let our Python optimizer form the most compatible engineering squad based on candidate portfolios.
                  </p>
                </div>

                {/* Feature 5 */}
                <div className="glass-card glass-card-hover p-6 rounded-2xl text-left space-y-4">
                  <div className="w-10 h-10 rounded-xl feature-icon-container flex items-center justify-center text-brand-400">
                    <Award className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-200 text-sm">Bespoke Candidate Coaching</h3>
                  <p className="text-slate-400 text-xs font-light leading-relaxed">
                    Analyze your own portfolio compatibility. Get clear roadmap targets, list of projects to showcase, and portfolio checklists.
                  </p>
                </div>

                {/* Feature 6 */}
                <div className="glass-card glass-card-hover p-6 rounded-2xl text-left space-y-4">
                  <div className="w-10 h-10 rounded-xl feature-icon-container flex items-center justify-center text-brand-400">
                    <Upload className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-200 text-sm">Spreadsheet Bulk Upload</h3>
                  <p className="text-slate-400 text-xs font-light leading-relaxed">
                    Drag and drop Excel (.xlsx) or CSV files directly. Our frontend scanner parses spreadsheet contents to pull raw candidate URLs.
                  </p>
                </div>

              </div>
            </div>

            {/* HOW IT WORKS STEPPER */}
            <div className="space-y-12 scroll-reveal text-center">
              <div className="space-y-3">
                <span className="text-[10px] font-bold uppercase tracking-widest text-brand-400 font-mono">Process Pipeline</span>
                <h2 className="text-3xl font-extrabold text-white">How GitHire Works</h2>
                <p className="text-slate-400 text-sm max-w-md mx-auto font-light">
                  A high-performance pipeline extracting developer evidence.
                </p>
              </div>

              <div className="grid md:grid-cols-3 gap-8 max-w-4xl mx-auto relative pt-4">
                <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-slate-900 -translate-y-1/2 hidden md:block z-0" />
                
                {/* Step 1 */}
                <div className="bg-slate-950 p-6 rounded-2xl border border-slate-900 text-center space-y-3 relative z-10 hover:border-brand-500/30 transition duration-300">
                  <div className="w-10 h-10 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 font-bold flex items-center justify-center mx-auto text-sm">1</div>
                  <h4 className="font-bold text-slate-200 text-xs">Crawl & Scrape</h4>
                  <p className="text-slate-500 text-[11px] font-light leading-relaxed">We download public repository structures, readmes, and commit feeds directly.</p>
                </div>

                {/* Step 2 */}
                <div className="bg-slate-950 p-6 rounded-2xl border border-slate-900 text-center space-y-3 relative z-10 hover:border-brand-500/30 transition duration-300">
                  <div className="w-10 h-10 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 font-bold flex items-center justify-center mx-auto text-sm">2</div>
                  <h4 className="font-bold text-slate-200 text-xs">AI Extraction</h4>
                  <p className="text-slate-500 text-[11px] font-light leading-relaxed">NVIDIA-Nemotron analyzes markdown readmes and verifies specific skill markers.</p>
                </div>

                {/* Step 3 */}
                <div className="bg-slate-950 p-6 rounded-2xl border border-slate-900 text-center space-y-3 relative z-10 hover:border-brand-500/30 transition duration-300">
                  <div className="w-10 h-10 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 font-bold flex items-center justify-center mx-auto text-sm">3</div>
                  <h4 className="font-bold text-slate-200 text-xs">Match & Form</h4>
                  <p className="text-slate-500 text-[11px] font-light leading-relaxed">We score candidate alignment, enable vector searches, and build teams.</p>
                </div>
              </div>
            </div>

            {/* METHODOLOGY SECTION - SPLIT LAYOUT WITH SCROLL REVEAL */}
            <div className="grid lg:grid-cols-2 gap-12 items-center border-t border-slate-900 pt-16 scroll-reveal">
              <div className="text-left space-y-4">
                <span className="text-[10px] font-bold uppercase tracking-widest text-brand-400 font-mono">Our Methodology</span>
                <h2 className="text-3xl font-extrabold text-white leading-tight">Evidence-Based Recruitment Metrics</h2>
                <p className="text-slate-400 text-sm leading-relaxed font-light">
                  Traditional resumes rely on self-declarations. GitHire shifts the paradigm by scoring code repos directly. We analyze code quality, document standards, commit patterns, and open-source forks.
                </p>
                <div className="space-y-3 pt-2 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                    <span className="text-slate-300 font-light"><strong className="text-slate-200">1. Node.js Crawling:</strong> Reads repositories in real time or mock sandbox mode.</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                    <span className="text-slate-300 font-light"><strong className="text-slate-200">2. HuggingFace Nemotron Inference:</strong> Inspects files for technical evidence.</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                    <span className="text-slate-300 font-light"><strong className="text-slate-200">3. Vector Search Engine:</strong> Embeds profiles using local sentence transformers.</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800 text-left space-y-5">
                <h3 className="font-bold text-slate-200 text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-brand-400" />
                  Sample Candidate Evidence Report
                </h3>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-850 font-mono text-[11px] text-slate-400 leading-relaxed">
                  <div className="text-brand-300 font-bold mb-1">// AI Recruiter Verification Summary</div>
                  Candidate exhibits intermediate experience in Node.js, demonstrated through the "food-delivery-api" repository. PostgreSQL connection pooling is verified via Prisma migrations. However, no evidence was found for cloud deployment or unit testing coverage. Highly active on GitHub with consistent weekly commits.
                </div>
              </div>
            </div>

            {/* CALL TO ACTION */}
            <div className="bg-gradient-to-tr from-brand-900/20 to-purple-950/10 border border-brand-500/15 rounded-3xl p-8 md:p-12 text-center space-y-6 scroll-reveal relative overflow-hidden">
              <div className="absolute inset-0 bg-grid-white/[0.01] pointer-events-none" />
              <h2 className="text-3xl font-extrabold text-white">Start Auditing Portfolios Instantly</h2>
              <p className="text-slate-400 text-xs md:text-sm max-w-lg mx-auto font-light leading-relaxed">
                Whether you are shortlisting 1,000 resumes or auditing your own engineering profile, GitHire gives you the evidence you need.
              </p>
              <div className="flex justify-center gap-4 pt-2">
                <button 
                  onClick={() => setActiveTab('campaigns')}
                  className="glow-btn text-xs px-6 py-3"
                >
                  Enter Recruiter Hub
                </button>
                <button 
                  onClick={() => setActiveTab('self-assessment')}
                  className="glow-btn-secondary text-xs px-6 py-3"
                >
                  Run Self-Assessment
                </button>
              </div>
            </div>

          </div>
        )}

        {/* VIEW 1: Campaigns list */}
        {activeTab === 'campaigns' && (
          <div className="animate-fade-in-up space-y-8">
            <div className="grid lg:grid-cols-3 gap-8 items-start">
              
              {/* Left 2 Columns: Recruitment Campaigns list */}
              <div className="lg:col-span-2 space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
                      Recruitment Campaigns
                      <span className="text-xs bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full font-semibold">{campaigns.length} Active</span>
                    </h1>
                    <p className="text-slate-400 text-sm mt-1 font-light">Select an active campaign job description to crawl and rank applicant portfolios.</p>
                  </div>
                </div>

                {campaigns.length === 0 ? (
                  <div className="text-center py-20 bg-slate-900/40 border border-brand-500/10 rounded-2xl p-8 shadow-2xl glass-card">
                    <Briefcase className="w-12 h-12 text-brand-500/60 mx-auto mb-4" />
                    <h3 className="text-lg font-bold text-slate-200">No active job campaigns</h3>
                    <p className="text-slate-400 text-sm mt-2 mb-6 font-light">Create a job campaign to define required skills, nice-to-haves, and start scanning portfolios.</p>
                    <button 
                      onClick={() => setShowCreateModal(true)} 
                      className="glow-btn inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Add your first campaign
                    </button>
                  </div>
                ) : (
                  <div className="grid md:grid-cols-2 gap-6">
                    {campaigns.map((job) => (
                      <div 
                        key={job.id} 
                        onClick={() => { setSelectedJob(job); setActiveTab('campaign-view'); }}
                        className="glass-card glass-card-hover rounded-2xl p-6 cursor-pointer flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-start justify-between">
                            <h3 className="font-bold text-lg text-slate-100 hover:text-brand-400 transition">{job.role}</h3>
                            <ChevronRight className="w-5 h-5 text-slate-500" />
                          </div>
                          
                          <div className="mt-4 space-y-2">
                            <div className="text-xs text-slate-400 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-brand-400" />
                              <span className="font-medium text-slate-300">Required:</span> 
                              <span className="truncate">{job.requiredSkills.join(', ')}</span>
                            </div>
                            {job.niceToHaveSkills && job.niceToHaveSkills.length > 0 && (
                              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                                <Plus className="w-3.5 h-3.5 text-indigo-400" />
                                <span className="font-medium text-slate-400">Nice to have:</span> 
                                <span className="truncate">{job.niceToHaveSkills.join(', ')}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-1 text-slate-400">
                            <Users className="w-4 h-4 text-brand-500/70" />
                            <span className="font-bold text-slate-300">{job.applicantCount}</span> applicants analyzed
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono">Target: Top {job.targetCount}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Direct Self Assessment Card */}
              <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-6 shadow-xl glass-card space-y-5">
                <div className="flex items-center gap-2">
                  <img src="/ll.png" alt="logo" className="w-9 h-9 object-contain rounded-xl border border-brand-500/20" />
                  <div>
                    <h3 className="font-bold text-slate-100 text-sm">Developer Self-Assessment</h3>
                    <p className="text-[10px] text-slate-500">Analyze your own GitHub profile</p>
                  </div>
                </div>

                <p className="text-slate-400 text-xs leading-relaxed font-light">
                  Input your GitHub profile, the role you are targeting, and copy the job description. GitHire AI will check your alignment score, identify missing skills, recommend showcase projects, and suggest resume adjustments.
                </p>

                <div className="space-y-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">My GitHub URL</label>
                    <input 
                      type="text"
                      value={selfGithubUrl}
                      onChange={(e) => setSelfGithubUrl(e.target.value)}
                      placeholder="github.com/myusername"
                      className="w-full glass-input text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Target Job Role</label>
                    <input 
                      type="text"
                      value={selfRole}
                      onChange={(e) => setSelfRole(e.target.value)}
                      placeholder="e.g. Backend Developer"
                      className="w-full glass-input text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Target Job Description Details</label>
                    <textarea 
                      value={selfDesc}
                      onChange={(e) => setSelfDesc(e.target.value)}
                      placeholder="Paste the job requirements description to optimize your recommendations..."
                      className="w-full h-28 glass-input text-xs"
                    />
                  </div>

                  {/* Toggle Simulation */}
                  <div className="flex items-center justify-between bg-slate-950/40 border border-slate-800 p-2.5 rounded-lg">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-300 block">Simulation Mode</span>
                      <span className="text-[9px] text-slate-500">Use pre-seeded sandbox accounts.</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={selfSimulate} 
                        onChange={() => selfSimulate(!selfSimulate)}
                        className="sr-only peer" 
                      />
                      <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500 peer-checked:after:bg-white peer-checked:after:border-brand-500"></div>
                    </label>
                  </div>

                  <button 
                    onClick={() => {
                      setActiveTab('self-assessment');
                      handleSelfAssessment();
                    }}
                    disabled={!selfGithubUrl.trim() || !selfRole.trim() || !selfDesc.trim()}
                    className="w-full glow-btn flex items-center justify-center gap-1.5 py-3 text-xs disabled:opacity-50"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    Analyze My Compatibility
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* VIEW 2: Single Campaign Dashboard */}
        {activeTab === 'campaign-view' && selectedJob && (
          <div className="animate-fade-in-up space-y-8">
            
            {/* Header info */}
            <div className="bg-slate-900/60 border border-brand-500/15 p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xl glass">
              <div>
                <button 
                  onClick={() => { setSelectedJob(null); setActiveTab('campaigns'); }} 
                  className="text-xs text-brand-400 font-semibold mb-2 hover:underline inline-block cursor-pointer"
                >
                  &larr; Back to Campaigns
                </button>
                <h1 className="text-2xl font-extrabold text-white">{selectedJob.role}</h1>
                {selectedJob.description && (
                  <p className="text-slate-400 text-xs mt-1.5 max-w-2xl bg-slate-950/40 p-3 rounded-lg border border-slate-800/80 leading-relaxed font-light">
                    <span className="font-semibold text-slate-300 block text-[10px] uppercase tracking-wider mb-1">Job Description Context</span>
                    {selectedJob.description}
                  </p>
                )}
                
                <div className="flex flex-wrap gap-2.5 mt-3">
                  {selectedJob.requiredSkills.map((s, idx) => (
                    <span key={idx} className="text-xs font-semibold px-2.5 py-1 rounded bg-brand-500/10 text-brand-300 border border-brand-500/20">
                      ✓ {s}
                    </span>
                  ))}
                  {selectedJob.niceToHaveSkills?.map((s, idx) => (
                    <span key={idx} className="text-xs font-semibold px-2.5 py-1 rounded bg-indigo-500/5 text-slate-400 border border-indigo-500/10">
                      + {s}
                    </span>
                  ))}
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 p-4 rounded-xl flex items-center gap-4">
                <div className="text-center">
                  <div className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold">Matches</div>
                  <div className="text-2xl font-bold text-brand-400">{candidates.length}</div>
                </div>
                <div className="h-8 w-px bg-slate-800" />
                <div className="text-center">
                  <div className="text-[10px] text-slate-500 uppercase tracking-wide font-semibold">Target</div>
                  <div className="text-2xl font-bold text-slate-300">{selectedJob.targetCount}</div>
                </div>
              </div>
            </div>

            {/* SSE Crawler progress if currently running */}
            {crawlProgress && (
              <div className="bg-slate-900 border border-brand-500/20 rounded-2xl p-6 shadow-2xl space-y-4 animate-pulse-glow">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <RefreshCw className="w-5 h-5 text-brand-400 animate-spin" />
                    <div>
                      <h3 className="font-bold text-slate-200 text-sm">GitHub Crawler Active</h3>
                      {crawlProgress.currentCandidate && (
                        <p className="text-xs text-slate-400">Processing profile: <span className="font-mono text-brand-300">@{crawlProgress.currentCandidate}</span></p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-bold font-mono bg-brand-500/20 text-brand-300 px-3 py-1 rounded-full border border-brand-500/30">
                    {crawlProgress.current} / {crawlProgress.total} Complete ({Math.round((crawlProgress.current / crawlProgress.total) * 100)}%)
                  </span>
                </div>

                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden">
                  <div 
                    className="bg-gradient-to-r from-brand-600 to-emerald-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${(crawlProgress.current / crawlProgress.total) * 100}%` }}
                  />
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-850 h-32 overflow-y-auto font-mono text-[10px] text-slate-400 space-y-1.5 scrollbar-thin">
                  {crawlProgress.logs.map((log, lIdx) => (
                    <div key={lIdx} className={log.includes('[Error]') ? 'text-rose-400' : log.includes('✓') ? 'text-emerald-400' : 'text-slate-400'}>
                      {log}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Split layout structure for Details Workspace */}
            <div className="grid lg:grid-cols-3 gap-8 items-start">
              
              {/* Left Column (1/3): Sidebar Control Panel */}
              <div className="space-y-6">
                
                {/* File Upload / Queue Panel */}
                <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-6 shadow-xl glass-card space-y-5">
                  <div>
                    <h3 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                      <Upload className="w-4 h-4 text-brand-400" />
                      Queue Candidates
                    </h3>
                    <p className="text-[10px] text-slate-500 mt-0.5">Bulk upload list of GitHub urls to crawl</p>
                  </div>

                  <div className="space-y-4 pt-1">
                    {/* Excel Drag and drop box */}
                    <div>
                      <div className="flex items-center justify-center w-full">
                        <label className="flex flex-col items-center justify-center w-full h-20 border border-dashed border-slate-800 rounded-xl cursor-pointer bg-slate-950/20 hover:bg-slate-900/20 transition">
                          <div className="flex flex-col items-center justify-center pt-2 pb-2">
                            <FileText className="w-5 h-5 text-slate-600 mb-1" />
                            <p className="text-[9px] text-slate-400 font-medium">Click to upload .xlsx, .csv, or .txt</p>
                          </div>
                          <input 
                            type="file" 
                            accept=".xlsx,.xls,.csv,.txt"
                            onChange={handleFileUpload}
                            className="hidden" 
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <textarea 
                        value={candidatesText}
                        onChange={(e) => setCandidatesText(e.target.value)}
                        placeholder="github.com/john&#10;github.com/alex"
                        className="w-full h-28 glass-input text-xs font-mono resize-none"
                      />
                    </div>

                    <div className="flex items-center justify-between bg-slate-950/40 border border-slate-850 p-2 rounded-lg text-xs">
                      <div>
                        <span className="font-semibold text-slate-300 block">Simulation Mode</span>
                        <span className="text-[9px] text-slate-500">Run sandbox mocks to bypass limits.</span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input 
                          type="checkbox" 
                          checked={simulateCrawler} 
                          onChange={() => setSimulateCrawler(!simulateCrawler)}
                          className="sr-only peer" 
                        />
                        <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500 peer-checked:after:bg-white peer-checked:after:border-brand-500"></div>
                      </label>
                    </div>

                    <button 
                      onClick={handleStartCrawl}
                      disabled={!candidatesText.trim() || (crawlProgress && crawlProgress.status === 'processing')}
                      className="w-full glow-btn flex items-center justify-center gap-1.5 py-2.5 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      Run Verification Scans
                    </button>
                  </div>
                </div>

                {/* Squad headcounts parameters */}
                <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-6 shadow-xl glass-card space-y-5">
                  <div>
                    <h3 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                      <UserPlus className="w-4 h-4 text-brand-400" />
                      Squad Optimizer
                    </h3>
                    <p className="text-[10px] text-slate-500 mt-0.5">Assembles complementary teams from portfolio scores</p>
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-3 gap-2 bg-slate-950/40 p-3 rounded-lg border border-slate-850">
                      <div className="text-center">
                        <span className="text-[9px] text-slate-500 block uppercase tracking-wider mb-1 font-semibold">Backend</span>
                        <input 
                          type="number" 
                          min="0"
                          value={teamRoles.Backend}
                          onChange={(e) => setTeamRoles({ ...teamRoles, Backend: parseInt(e.target.value) || 0 })}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 text-xs text-center text-slate-200 focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="text-center">
                        <span className="text-[9px] text-slate-500 block uppercase tracking-wider mb-1 font-semibold">Frontend</span>
                        <input 
                          type="number" 
                          min="0"
                          value={teamRoles.Frontend}
                          onChange={(e) => setTeamRoles({ ...teamRoles, Frontend: parseInt(e.target.value) || 0 })}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 text-xs text-center text-slate-200 focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="text-center">
                        <span className="text-[9px] text-slate-500 block uppercase tracking-wider mb-1 font-semibold">DevOps</span>
                        <input 
                          type="number" 
                          min="0"
                          value={teamRoles.DevOps}
                          onChange={(e) => setTeamRoles({ ...teamRoles, DevOps: parseInt(e.target.value) || 0 })}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 text-xs text-center text-slate-200 focus:outline-none focus:border-brand-500"
                        />
                      </div>
                    </div>

                    <button 
                      onClick={handleBuildTeam}
                      disabled={buildingTeam || candidates.length === 0}
                      className="w-full glow-btn flex items-center justify-center gap-1 py-2.5 text-xs disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Assemble Optimal Squad
                    </button>
                  </div>
                </div>

              </div>

              {/* Right Column (2/3): Workspace Dashboard */}
              <div className="lg:col-span-2 space-y-6">
                
                {/* Semantic Search bar styled as glowing command bar */}
                <form onSubmit={handleSemanticSearch} className="bg-slate-900/40 border border-slate-800 p-3 rounded-2xl flex items-center gap-3 shadow-lg glass-card">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-500" />
                    <input 
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search candidate index semantically using plain english description..."
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-950/60 border border-slate-850 rounded-xl focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/50 text-xs text-slate-100 placeholder:text-slate-600"
                    />
                  </div>
                  <button 
                    type="submit"
                    disabled={isSearching}
                    className="glow-btn flex items-center gap-1 px-4 py-2.5 text-xs"
                  >
                    {isSearching ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Search
                  </button>
                </form>

                {/* Candidate Results array - sleek floating cards stack instead of tables */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between px-1">
                    <div>
                      <h2 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                        <Award className="w-4 h-4 text-brand-400" />
                        Shortlisted Matches
                      </h2>
                    </div>
                    {candidates.length > 0 && (
                      <button 
                        onClick={() => loadCandidates(selectedJob.id)} 
                        className="text-slate-500 hover:text-slate-300 p-1.5 rounded-lg bg-slate-950/60 border border-slate-800 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {loadingCandidates ? (
                    <div className="text-center py-20 bg-slate-900/10 border border-slate-800 rounded-2xl glass-card">
                      <RefreshCw className="w-8 h-8 text-brand-400 animate-spin mx-auto mb-3" />
                      <p className="text-slate-400 text-xs font-light">Analyzing codebase repositories evidence...</p>
                    </div>
                  ) : candidates.length === 0 ? (
                    <div className="text-center py-16 bg-slate-900/10 border border-slate-800 rounded-2xl glass-card">
                      <Users className="w-8 h-8 text-slate-700 mx-auto mb-3" />
                      <h4 className="text-xs font-semibold text-slate-300">No verification results active</h4>
                      <p className="text-[10px] text-slate-500 mt-1 max-w-xs mx-auto">Upload candidates spreadsheet or type profile links on the left panel to execute scans.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {candidates.map((c) => (
                        <div 
                          key={c.candidateId}
                          onClick={() => setSelectedCandidate(c)}
                          className="glass-card glass-card-hover p-4 rounded-xl flex items-center justify-between cursor-pointer border border-brand-500/10 relative overflow-hidden"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="font-mono text-xs font-black text-slate-500 w-5 text-center shrink-0">#{c.rank}</div>
                            <img 
                              src={c.avatarUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${c.name}`} 
                              alt={c.name}
                              className="w-10 h-10 rounded-lg border border-slate-800 object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <h4 className="font-bold text-slate-200 text-xs truncate">{c.name}</h4>
                              <p className="text-[9px] text-slate-500 truncate mt-0.5">{c.email}</p>
                              {c.location && (
                                <span className="inline-flex items-center text-[9px] text-slate-400 mt-1 px-1.5 py-0.5 rounded bg-slate-950/40 border border-slate-850">
                                  {c.location}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Center: Scores visualization metrics */}
                          <div className="hidden md:flex items-center gap-8 px-6 flex-1 justify-end shrink-0">
                            <div className="text-center">
                              <span className="text-[8px] uppercase tracking-wider text-slate-500 block">Skills</span>
                              <span className="text-xs font-bold text-slate-300 mt-0.5 block">{Math.round(c.skillMatchScore * 100)}%</span>
                            </div>
                            <div className="text-center">
                              <span className="text-[8px] uppercase tracking-wider text-slate-500 block">Complexity</span>
                              <span className="text-xs font-bold text-slate-300 mt-0.5 block">{Math.round(c.complexityScore * 100)}%</span>
                            </div>
                            <div className="text-center">
                              <span className="text-[8px] uppercase tracking-wider text-slate-500 block">Doc Quality</span>
                              <span className="text-xs font-bold text-slate-300 mt-0.5 block">{Math.round(c.docQualityScore * 100)}%</span>
                            </div>
                          </div>

                          {/* Right: Overall alignment badge */}
                          <div className="text-right pl-4 shrink-0 flex items-center gap-3">
                            <div>
                              <span className="text-[8px] uppercase tracking-wider text-brand-400 block font-semibold">Overall Alignment</span>
                              <span className="text-sm font-black text-slate-200 block mt-0.5">{Math.round(c.overallScore * 100)}%</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-600" />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Dynamic Team builder slots grid */}
                {teamResult && (
                  <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-6 shadow-xl glass-card space-y-5 animate-fade-in-up">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                      <div>
                        <h3 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-brand-400 animate-pulse" />
                          Optimized Engineering Team
                        </h3>
                        <p className="text-[10px] text-slate-500 mt-0.5">Assembled compatible engineers</p>
                      </div>
                      <div className="bg-brand-500/10 border border-brand-500/20 px-3 py-1 text-center rounded-xl">
                        <span className="text-[8px] text-brand-300 block tracking-wider font-semibold">Average Fit Compatibility</span>
                        <span className="text-sm font-black text-slate-200">{Math.round(teamResult.averageFit * 100)}%</span>
                      </div>
                    </div>

                    {/* Role Slots swimlanes */}
                    <div className="grid md:grid-cols-3 gap-4">
                      
                      {/* Slot 1: Backend */}
                      <div className="bg-slate-950/50 p-3 rounded-xl border border-slate-850 space-y-3">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block border-b border-slate-800 pb-1.5">Backend Developers ({teamResult.selectedTeam.filter(m => m.assignedRole === 'Backend').length})</span>
                        {teamResult.selectedTeam.filter(m => m.assignedRole === 'Backend').map(member => (
                          <div key={member.id} className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800 flex items-center gap-2">
                            <img src={member.avatarUrl} className="w-7 h-7 rounded border border-slate-700 object-cover" alt="" />
                            <div className="min-w-0">
                              <h5 className="font-bold text-slate-200 text-[10px] truncate">{member.name}</h5>
                              <span className="text-[9px] text-brand-300 font-bold block">{member.overallScore ? Math.round(member.overallScore * 100) : 0}% Fit</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Slot 2: Frontend */}
                      <div className="bg-slate-950/50 p-3 rounded-xl border border-slate-850 space-y-3">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block border-b border-slate-800 pb-1.5">Frontend Developers ({teamResult.selectedTeam.filter(m => m.assignedRole === 'Frontend').length})</span>
                        {teamResult.selectedTeam.filter(m => m.assignedRole === 'Frontend').map(member => (
                          <div key={member.id} className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800 flex items-center gap-2">
                            <img src={member.avatarUrl} className="w-7 h-7 rounded border border-slate-700 object-cover" alt="" />
                            <div className="min-w-0">
                              <h5 className="font-bold text-slate-200 text-[10px] truncate">{member.name}</h5>
                              <span className="text-[9px] text-brand-300 font-bold block">{member.overallScore ? Math.round(member.overallScore * 100) : 0}% Fit</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Slot 3: DevOps */}
                      <div className="bg-slate-950/50 p-3 rounded-xl border border-slate-850 space-y-3">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block border-b border-slate-800 pb-1.5">DevOps Engineers ({teamResult.selectedTeam.filter(m => m.assignedRole === 'DevOps').length})</span>
                        {teamResult.selectedTeam.filter(m => m.assignedRole === 'DevOps').map(member => (
                          <div key={member.id} className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800 flex items-center gap-2">
                            <img src={member.avatarUrl} className="w-7 h-7 rounded border border-slate-700 object-cover" alt="" />
                            <div className="min-w-0">
                              <h5 className="font-bold text-slate-200 text-[10px] truncate">{member.name}</h5>
                              <span className="text-[9px] text-brand-300 font-bold block">{member.overallScore ? Math.round(member.overallScore * 100) : 0}% Fit</span>
                            </div>
                          </div>
                        ))}
                      </div>

                    </div>
                  </div>
                )}

              </div>

            </div>

          </div>
        )}

        {/* VIEW 3: Self Assessment Workspace */}
        {activeTab === 'self-assessment' && (
          <div className="animate-fade-in-up space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-2">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  <Sparkles className="w-6 h-6 text-brand-400" />
                  Analyze My GitHub Portfolio
                </h1>
                <p className="text-slate-400 text-sm mt-1">Submit your GitHub link and target job description to get scoring alignments and actionable profile improvement advice.</p>
              </div>
            </div>

            <div className="grid lg:grid-cols-3 gap-8 items-start">
              
              {/* Left Column: Criteria form card */}
              <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-6 shadow-xl glass-card space-y-5">
                <h3 className="font-bold text-slate-100 text-sm flex items-center gap-2">
                  <Settings className="w-4.5 h-4.5 text-brand-400" />
                  Assessment Criteria
                </h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">My GitHub URL</label>
                    <input 
                      type="text"
                      value={selfGithubUrl}
                      onChange={(e) => setSelfGithubUrl(e.target.value)}
                      placeholder="github.com/myusername"
                      className="w-full glass-input text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Target Job Role</label>
                    <input 
                      type="text"
                      value={selfRole}
                      onChange={(e) => setSelfRole(e.target.value)}
                      placeholder="DevOps Engineer"
                      className="w-full glass-input text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Target Job Description Details</label>
                    <textarea 
                      value={selfDesc}
                      onChange={(e) => setSelfDesc(e.target.value)}
                      placeholder="Paste the job requirements description to optimize your recommendations..."
                      className="w-full h-36 glass-input text-xs font-light"
                    />
                  </div>

                  {/* Toggle Simulation */}
                  <div className="flex items-center justify-between bg-slate-950/40 border border-slate-800 p-3 rounded-lg">
                    <div>
                      <span className="text-xs font-semibold text-slate-300 block">Simulation Mode</span>
                      <span className="text-[10px] text-slate-500">Use pre-seeded sandbox accounts.</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={selfSimulate} 
                        onChange={() => setSelfSimulate(!selfSimulate)}
                        className="sr-only peer" 
                      />
                      <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-slate-400 after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-brand-500 peer-checked:after:bg-white peer-checked:after:border-brand-500"></div>
                    </label>
                  </div>

                  <button 
                    onClick={handleSelfAssessment}
                    disabled={loadingSelf || !selfGithubUrl.trim() || !selfRole.trim() || !selfDesc.trim()}
                    className="w-full glow-btn flex items-center justify-center gap-1.5 py-3 text-xs disabled:opacity-50"
                  >
                    {loadingSelf ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-white" />}
                    Analyze Profile
                  </button>
                </div>
              </div>

              {/* Right Column: Diagnostic Dashboard */}
              <div className="lg:col-span-2 space-y-6">
                {loadingSelf && (
                  <div className="text-center py-24 bg-slate-900/10 border border-slate-800 rounded-2xl glass-card">
                    <RefreshCw className="w-12 h-12 text-brand-400 animate-spin mx-auto mb-4" />
                    <h3 className="text-slate-200 font-bold text-sm">Running Profile Assessment...</h3>
                    <p className="text-slate-500 text-xs mt-1">AI is scanning your repositories and matching tech stack alignments.</p>
                  </div>
                )}

                {!loadingSelf && !selfResult && (
                  <div className="text-center py-20 bg-slate-900/10 border border-slate-800 rounded-2xl glass-card">
                    <Briefcase className="w-12 h-12 text-slate-700 mx-auto mb-4" />
                    <h3 className="text-slate-300 font-semibold text-sm">No analysis performed yet</h3>
                    <p className="text-slate-500 text-xs mt-1">Enter your GitHub portfolio and targeted role criteria on the left to review metrics.</p>
                  </div>
                )}

                {!loadingSelf && selfResult && (
                  <div className="space-y-6 animate-fade-in-up">
                    
                    {/* Candidate bio header banner */}
                    <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl flex items-center justify-between shadow-lg">
                      <div className="flex items-center space-x-4">
                        <img 
                          src={selfResult.profile?.avatarUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${selfResult.profile?.name}`} 
                          alt="avatar" 
                          className="w-14 h-14 rounded-xl border border-slate-700 object-cover"
                        />
                        <div>
                          <h3 className="text-base font-bold text-slate-100">{selfResult.profile?.name}</h3>
                          <p className="text-xs text-slate-400">{selfResult.profile?.githubUrl}</p>
                          {selfResult.profile?.bio && <p className="text-xs text-slate-500 mt-1 max-w-lg truncate">{selfResult.profile?.bio}</p>}
                        </div>
                      </div>

                      <div className="bg-brand-500/10 border border-brand-500/20 px-4 py-2 text-center rounded-xl shrink-0">
                        <div className="text-[10px] text-brand-300 uppercase tracking-wide font-semibold">Overall Alignment</div>
                        <div className="text-2xl font-black text-slate-100">{Math.round(selfResult.scores?.overallScore * 100)}%</div>
                      </div>
                    </div>

                    {/* Diagnostics tab switcher */}
                    <div className="flex items-center border-b border-slate-800 pb-px gap-2">
                      <button 
                        onClick={() => setSelfActiveTab('fit')}
                        className={`text-xs px-4 py-2.5 font-semibold transition border-b-2 cursor-pointer ${
                          selfActiveTab === 'fit'
                            ? 'border-brand-500 text-slate-100'
                            : 'border-transparent text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        Diagnostic Fit
                      </button>
                      <button 
                        onClick={() => setSelfActiveTab('roadmap')}
                        className={`text-xs px-4 py-2.5 font-semibold transition border-b-2 cursor-pointer ${
                          selfActiveTab === 'roadmap'
                            ? 'border-brand-500 text-slate-100'
                            : 'border-transparent text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        Roadmap Advice
                      </button>
                      <button 
                        onClick={() => setSelfActiveTab('projects')}
                        className={`text-xs px-4 py-2.5 font-semibold transition border-b-2 cursor-pointer ${
                          selfActiveTab === 'projects'
                            ? 'border-brand-500 text-slate-100'
                            : 'border-transparent text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        Recommended Projects
                      </button>
                    </div>

                    {/* Tab 1: Diagnostic Fit */}
                    {selfActiveTab === 'fit' && (
                      <div className="space-y-6 animate-fade-in-up">
                        {/* Scores dashboard grid */}
                        <div className="grid grid-cols-4 gap-4">
                          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                            <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">Skill Match</div>
                            <div className="text-xl font-extrabold text-slate-200 mt-1">{Math.round(selfResult.scores?.skillMatchScore * 100)}%</div>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                            <div className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider">Complexity</div>
                            <div className="text-xl font-extrabold text-slate-200 mt-1">{Math.round(selfResult.scores?.complexityScore * 100)}%</div>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                            <div className="text-[10px] text-purple-400 font-bold uppercase tracking-wider">OS Activity</div>
                            <div className="text-xl font-extrabold text-slate-200 mt-1">{Math.round(selfResult.scores?.openSourceScore * 100)}%</div>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
                            <div className="text-[10px] text-amber-400 font-bold uppercase tracking-wider">Documentation</div>
                            <div className="text-xl font-extrabold text-slate-200 mt-1">{Math.round(selfResult.scores?.docQualityScore * 100)}%</div>
                          </div>
                        </div>

                        {/* Report Textbox card */}
                        <div className="bg-brand-950/40 p-5 border border-brand-500/10 rounded-2xl">
                          <h4 className="text-[10px] font-bold text-brand-300 uppercase tracking-widest mb-1.5">AI Mentorship Report Statement</h4>
                          <p className="text-xs text-slate-300 leading-relaxed font-light">{selfResult.scores?.matchExplanation}</p>
                        </div>
                      </div>
                    )}

                    {/* Tab 2: Roadmap Advice */}
                    {selfActiveTab === 'roadmap' && (
                      <div className="grid md:grid-cols-2 gap-6 items-start animate-fade-in-up">
                        {/* Skills to develop */}
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                          <div>
                            <h4 className="font-bold text-xs uppercase tracking-wider text-brand-400">Skills to Develop</h4>
                            <p className="text-[10px] text-slate-500 mt-0.5">Focus on these core competencies targeted in the description.</p>
                          </div>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {selfResult.skillsToDevelop?.map((skill, idx) => (
                              <span key={idx} className="bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs px-2.5 py-1.5 rounded-lg font-semibold">
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Action items */}
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                          <div>
                            <h4 className="font-bold text-xs uppercase tracking-wider text-brand-400">Action Items checklist</h4>
                            <p className="text-[10px] text-slate-500 mt-0.5">Actionable fixes to maximize your GitHub portfolio index scoring.</p>
                          </div>
                          <ul className="space-y-2.5 pt-1 text-xs text-slate-300">
                            {selfResult.actionItems?.map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2 bg-slate-950/20 p-2.5 rounded border border-slate-800/80">
                                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="font-light leading-relaxed">{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    {/* Tab 3: Recommended Projects */}
                    {selfActiveTab === 'projects' && (
                      <div className="space-y-4 animate-fade-in-up">
                        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                          <div>
                            <h4 className="font-bold text-xs uppercase tracking-wider text-brand-400">Bespoke Recommended Showcase Projects</h4>
                            <p className="text-[10px] text-slate-500 mt-0.5">Build and publish these repositories to illustrate missing technical requirements.</p>
                          </div>

                          <div className="grid md:grid-cols-2 gap-4">
                            {selfResult.projectsToShowcase?.map((proj, idx) => (
                              <div key={idx} className="bg-slate-950/40 p-4 border border-slate-800 rounded-xl space-y-2 hover:border-brand-500/30 transition duration-300">
                                <h5 className="font-bold text-slate-200 text-xs">{proj.title}</h5>
                                <span className="inline-block text-[9px] font-semibold px-2 py-0.5 rounded bg-brand-500/10 text-brand-300 border border-brand-500/20">
                                  Stack: {proj.stack}
                                </span>
                                <p className="text-[11px] text-slate-400 leading-relaxed pt-1.5 font-light">{proj.goal}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                  </div>
                )}
              </div>

            </div>
          </div>
        )}

      </main>

      {/* MODAL: Create Campaign Wizard */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay */}
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setShowCreateModal(false)} />
          
          <div className="relative w-full max-w-lg bg-slate-900 border border-brand-500/20 rounded-2xl shadow-2xl p-6 glass overflow-hidden">
            <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2 mb-2">
              <Briefcase className="w-5 h-5 text-brand-400" />
              Configure Recruitment Campaign
            </h2>
            <p className="text-xs text-slate-400 mb-5">Define job requirements to automatically generate NLP verification rules.</p>
            
            <form onSubmit={handleCreateCampaign} className="space-y-4">
              
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Job Role Title</label>
                <input 
                  type="text"
                  required
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Backend Developer Intern"
                  className="w-full glass-input text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Full Job Description Details</label>
                <textarea 
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Enter detailed job description, target environments, and custom AWS/Docker/Node requirements..."
                  className="w-full glass-input text-xs h-24"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Target Matches Count</label>
                  <input 
                    type="number"
                    min="1"
                    value={newTargetCount}
                    onChange={(e) => setNewTargetCount(parseInt(e.target.value) || 20)}
                    className="w-full glass-input text-xs"
                  />
                </div>
              </div>

              {/* Required skills tags manager */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Required Skills (Primary)</label>
                <div className="flex flex-wrap gap-1.5 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800 min-h-12 items-center">
                  {newReqSkills.map((s, idx) => (
                    <span key={idx} className="bg-brand-500/20 text-brand-300 border border-brand-500/30 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
                      {s}
                      <button 
                        type="button" 
                        onClick={() => setNewReqSkills(newReqSkills.filter(val => val !== s))}
                        className="text-slate-400 hover:text-white hover:bg-slate-800 rounded-full w-3 h-3 flex items-center justify-center font-bold text-[8px]"
                      >
                        x
                      </button>
                    </span>
                  ))}
                  <input 
                    type="text"
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && skillInput.trim()) {
                        e.preventDefault();
                        if (!newReqSkills.includes(skillInput.trim())) {
                          setNewReqSkills([...newReqSkills, skillInput.trim()]);
                        }
                        setSkillInput('');
                      }
                    }}
                    placeholder="+ Add Skill"
                    className="bg-transparent border-none text-[11px] font-medium text-slate-300 focus:outline-none flex-1 min-w-16 h-6 ml-1.5"
                  />
                </div>
              </div>

              {/* Nice to have skills tags manager */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Preferred Nice-To-Have Skills</label>
                <div className="flex flex-wrap gap-1.5 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800 min-h-12 items-center">
                  {newNiceSkills.map((s, idx) => (
                    <span key={idx} className="bg-slate-800 text-slate-400 border border-slate-700 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
                      {s}
                      <button 
                        type="button" 
                        onClick={() => setNewNiceSkills(newNiceSkills.filter(val => val !== s))}
                        className="text-slate-400 hover:text-white hover:bg-slate-800 rounded-full w-3 h-3 flex items-center justify-center font-bold text-[8px]"
                      >
                        x
                      </button>
                    </span>
                  ))}
                  <input 
                    type="text"
                    value={niceSkillInput}
                    onChange={(e) => setNiceSkillInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && niceSkillInput.trim()) {
                        e.preventDefault();
                        if (!newNiceSkills.includes(niceSkillInput.trim())) {
                          setNewNiceSkills([...newNiceSkills, niceSkillInput.trim()]);
                        }
                        setNiceSkillInput('');
                      }
                    }}
                    placeholder="+ Add Skill"
                    className="bg-transparent border-none text-[11px] font-medium text-slate-300 focus:outline-none flex-1 min-w-16 h-6 ml-1.5"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button 
                  type="button" 
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="glow-btn px-5 py-2 text-xs"
                >
                  Create Campaign
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Candidate slide-out Detail Drawer */}
      <CandidateDrawer 
        candidate={selectedCandidate}
        onClose={() => setSelectedCandidate(null)}
      />

    </div>
  );
}
