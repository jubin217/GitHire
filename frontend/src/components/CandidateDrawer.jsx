import React, { useState } from 'react';
import { X, CheckCircle, AlertTriangle, HelpCircle, GitBranch, Star, Terminal, BookOpen, ExternalLink, Mail, MapPin } from 'lucide-react';

export default function CandidateDrawer({ candidate, onClose }) {
  if (!candidate) return null;

  const [activeTab, setActiveTab] = useState('evidence'); // 'evidence' | 'repos'

  // Helper for proficiency pills colors
  const getProficiencyClass = (level) => {
    switch (level?.toLowerCase()) {
      case 'expert':
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case 'intermediate':
        return 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20';
      case 'beginner':
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      default:
        return 'bg-slate-500/10 text-slate-400 border border-slate-500/20';
    }
  };

  // Helper for verification status badge
  const getStatusIcon = (status) => {
    switch (status?.toLowerCase()) {
      case 'verified':
        return <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />;
      case 'low evidence':
        return <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />;
      default:
        return <HelpCircle className="w-5 h-5 text-slate-500 shrink-0" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" aria-labelledby="slide-over-title" role="dialog" aria-modal="true">
      {/* Background overlay */}
      <div 
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity duration-300"
        onClick={onClose}
      />

      <div className="absolute inset-y-0 right-0 pl-10 max-w-full flex">
        <div className="w-screen max-w-2xl transform transition-all duration-300 animate-slide-over">
          <div className="h-full flex flex-col bg-slate-900/95 border-l border-brand-500/20 shadow-2xl backdrop-blur-lg overflow-y-scroll">
            
            {/* Header */}
            <div className="p-6 border-b border-brand-500/10 bg-slate-950/50">
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-4">
                  <img 
                    src={candidate.avatarUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${candidate.name}`} 
                    alt={candidate.name}
                    className="w-16 h-16 rounded-xl border border-brand-500/30 object-cover"
                  />
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                      {candidate.name}
                      <span className="text-sm font-semibold px-2 py-0.5 rounded bg-brand-500/20 text-brand-300 border border-brand-500/30">
                        Rank {candidate.rank || '#'}
                      </span>
                    </h2>
                    <p className="text-sm text-slate-400 flex items-center mt-1">
                      <Mail className="w-4 h-4 mr-1 text-slate-500" />
                      {candidate.email}
                    </p>
                    {candidate.location && (
                      <p className="text-xs text-slate-500 flex items-center mt-0.5">
                        <MapPin className="w-3.5 h-3.5 mr-1" />
                        {candidate.location}
                      </p>
                    )}
                  </div>
                </div>
                <button 
                  onClick={onClose}
                  className="rounded-md text-slate-400 hover:text-slate-200 focus:outline-none hover:bg-slate-800 p-1.5 transition"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Bio snippet */}
              {candidate.bio && (
                <p className="mt-4 text-sm text-slate-300 italic bg-slate-900/40 p-3 rounded-lg border border-slate-800">
                  "{candidate.bio}"
                </p>
              )}

              {/* Metrics summary boxes */}
              <div className="grid grid-cols-5 gap-2.5 mt-5">
                <div className="bg-brand-500/10 border border-brand-500/20 rounded-lg p-2.5 text-center">
                  <div className="text-xs text-brand-300 font-medium">Overall</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">{Math.round(candidate.overallScore * 100)}%</div>
                </div>
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5 text-center">
                  <div className="text-xs text-emerald-400 font-medium">Skills</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">{Math.round(candidate.skillMatchScore * 100)}%</div>
                </div>
                <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-lg p-2.5 text-center">
                  <div className="text-xs text-cyan-400 font-medium">Complexity</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">{Math.round(candidate.complexityScore * 100)}%</div>
                </div>
                <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5 text-center">
                  <div className="text-xs text-purple-400 font-medium">OS Activity</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">{Math.round(candidate.openSourceScore * 100)}%</div>
                </div>
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5 text-center">
                  <div className="text-xs text-amber-400 font-medium">Docs</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">{Math.round(candidate.docQualityScore * 100)}%</div>
                </div>
              </div>
            </div>

            {/* Explainability Summary banner */}
            <div className="p-5 bg-indigo-950/20 border-b border-brand-500/10 flex items-start space-x-3">
              <Terminal className="w-5 h-5 text-brand-400 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-xs uppercase tracking-wider text-brand-300 font-semibold">AI Match Report</h4>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{candidate.matchExplanation}</p>
              </div>
            </div>

            {/* Tabs selector */}
            <div className="flex bg-slate-950/30 border-b border-brand-500/10">
              <button 
                onClick={() => setActiveTab('evidence')}
                className={`flex-1 py-3.5 text-sm font-semibold transition border-b-2 text-center ${
                  activeTab === 'evidence' 
                    ? 'border-brand-500 text-brand-400 bg-brand-500/5' 
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Skills Verification ({candidate.skills?.filter(s => s.verificationStatus === 'Verified').length || 0})
              </button>
              <button 
                onClick={() => setActiveTab('repos')}
                className={`flex-1 py-3.5 text-sm font-semibold transition border-b-2 text-center ${
                  activeTab === 'repos' 
                    ? 'border-brand-500 text-brand-400 bg-brand-500/5' 
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                Repositories ({candidate.repositories?.length || 0})
              </button>
            </div>

            {/* Tab content area */}
            <div className="flex-1 p-6">
              {activeTab === 'evidence' && (
                <div className="space-y-4">
                  {candidate.skills?.map((skill, index) => (
                    <div 
                      key={index} 
                      className="bg-slate-900 border border-slate-800 rounded-xl p-4 transition duration-200 hover:border-slate-700/60"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-2.5">
                          {getStatusIcon(skill.verificationStatus)}
                          <div>
                            <h4 className="font-semibold text-slate-200 text-sm">{skill.skillName}</h4>
                            <span className="text-xs text-slate-400 font-light mt-0.5 block">
                              Status: <span className="font-medium">{skill.verificationStatus}</span>
                            </span>
                          </div>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${getProficiencyClass(skill.proficiency)}`}>
                          {skill.proficiency}
                        </span>
                      </div>

                      {/* Evidence Accordion/List */}
                      {skill.evidence && skill.evidence.length > 0 ? (
                        <div className="mt-3.5 pt-3 border-t border-slate-800 space-y-2">
                          <h5 className="text-[10px] font-semibold text-brand-400 uppercase tracking-wide">Project Evidence</h5>
                          {skill.evidence.map((ev, evIdx) => (
                            <div key={evIdx} className="bg-slate-950/40 p-2.5 rounded border border-slate-800 text-xs">
                              <div className="flex items-center justify-between font-semibold text-slate-300">
                                <span className="flex items-center text-slate-300">
                                  <GitBranch className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                                  {ev.repoName}
                                </span>
                                {ev.url && (
                                  <a 
                                    href={ev.url} 
                                    target="_blank" 
                                    rel="noreferrer" 
                                    className="text-brand-400 hover:text-brand-300 flex items-center transition"
                                  >
                                    View Repo
                                    <ExternalLink className="w-3 h-3 ml-1" />
                                  </a>
                                )}
                              </div>
                              <p className="text-slate-400 mt-1">{ev.details}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 italic mt-2.5">No explicit project files or configurations detected matching this skill.</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'repos' && (
                <div className="space-y-3.5">
                  {candidate.repositories?.map((repo, index) => (
                    <div 
                      key={index} 
                      className="bg-slate-900 border border-slate-800 rounded-xl p-4 transition duration-200 hover:border-brand-500/25 hover:shadow"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <a 
                            href={repo.htmlUrl} 
                            target="_blank" 
                            rel="noreferrer"
                            className="font-bold text-slate-100 hover:text-brand-400 flex items-center gap-1 transition text-sm"
                          >
                            {repo.name}
                            <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                          </a>
                          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{repo.description || 'No repository description provided.'}</p>
                        </div>
                      </div>

                      {/* Repo tags and stats */}
                      <div className="flex flex-wrap items-center gap-3 mt-4 text-xs text-slate-400">
                        {repo.languages && repo.languages.length > 0 && (
                          <div className="flex flex-wrap gap-1 mr-1">
                            {repo.languages.slice(0, 3).map((l, lIdx) => (
                              <span key={lIdx} className="bg-slate-800 text-slate-300 text-[10px] px-2 py-0.5 rounded">
                                {l}
                              </span>
                            ))}
                          </div>
                        )}
                        <span className="flex items-center text-amber-500 text-[11px]">
                          <Star className="w-3.5 h-3.5 mr-1 fill-amber-500/10" />
                          {repo.stars} stars
                        </span>
                        <span className="flex items-center text-indigo-400 text-[11px]">
                          <GitBranch className="w-3.5 h-3.5 mr-1" />
                          {repo.commitCount} commits
                        </span>
                        {repo.openPrs > 0 && (
                          <span className="flex items-center text-rose-400 text-[11px]">
                            <BookOpen className="w-3.5 h-3.5 mr-1" />
                            {repo.openPrs} PRs
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-brand-500/10 bg-slate-950/50 flex justify-end">
              <a 
                href={candidate.githubUrl}
                target="_blank"
                rel="noreferrer"
                className="glow-btn flex items-center justify-center gap-2 text-sm w-full py-3"
              >
                Open Candidate GitHub Profile
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
