import React, { useState, useEffect } from 'react';
import FuzzyText from './FuzzyText';
import SplitTextCSS from './SplitTextCSS';
import { PageId, Report } from '../types';
import { Megaphone, MapPin, AlertTriangle, CheckSquare, ArrowRight, ShieldAlert, Sparkles, Database, Users } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

interface HomeViewProps {
  reports: Report[];
  setCurrentPage: (page: PageId) => void;
  onRefresh: () => void;
  isSeeding: boolean;
}

function CommunityWeightBadge({ caseId }: { caseId?: string }) {
  const [weight, setWeight] = useState<number | null>(null);

  useEffect(() => {
    if (!caseId) {
      setWeight(null);
      return;
    }
    const docRef = doc(db, 'cases', caseId);
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setWeight(data?.communityWeight || 1);
      } else {
        setWeight(1);
      }
    }, (error) => {
      console.warn("Failed to watch case communityWeight:", error);
    });
    return () => unsubscribe();
  }, [caseId]);

  if (!caseId || weight === null) return null;

  return (
    <div className="flex items-center gap-1.5 self-start bg-[#FF6B35]/10 border border-[#FF6B35]/20 text-[#14213D] px-2 py-1 rounded-[3px] font-sans text-xs font-bold leading-none mt-1">
      <Users className="w-3.5 h-3.5 text-[#FF6B35]" />
      <span>
        {weight === 1 ? "You're the first to report this" : `${weight} people reported this issue`}
      </span>
    </div>
  );
}

export default function HomeView({ reports, setCurrentPage, onRefresh, isSeeding }: HomeViewProps) {
  // Get latest 3 reports for summary
  const recentReports = reports.slice(0, 3);

  // Status mapping to color/badge text
  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'Reported':
        return 'bg-[#14213D] text-[#F7F3EE]';
      case 'Verified':
        return 'bg-[#3A5A40] text-white';
      case 'Verified - Needs Review':
        return 'bg-[#FF6B35] text-[#F7F3EE]';
      case 'Filed':
        return 'bg-[#3A5A40] text-white';
      case 'Escalated':
        return 'bg-[#FF6B35] text-white shadow-[2px_2px_0px_#14213D]';
      case 'Resolved':
        return 'bg-[#3A5A40] text-white';
      default:
        return 'bg-[#14213D]/20 text-[#14213D]';
    }
  };

  const getSeverityStyle = (severity: string) => {
    switch (severity.toLowerCase()) {
      case 'critical':
      case 'high':
        return 'bg-[#FF6B35] text-[#F7F3EE] border-none';
      case 'medium':
        return 'bg-[#14213D] text-[#F7F3EE] border-none';
      case 'low':
        return 'bg-[#14213D]/20 text-[#14213D] border-none';
      default:
        return 'bg-[#14213D]/10 text-[#14213D]/60 border-none';
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-6 py-12 flex flex-col gap-16">
      {/* SECTION 1: Asymmetric Hero Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start" id="hero-grid">
        {/* Left Column: Bold Typographical Header & Mission (7 cols) */}
        <div className="lg:col-span-7 flex flex-col items-start gap-8">
          <div className="flex flex-col gap-4">
            <span className="text-xs font-mono tracking-widest text-[#FF6B35] uppercase font-bold bg-[#FF6B35]/10 px-2.5 py-1 border border-[#FF6B35]/20 rounded-sm">
              MUNICIPAL MONITORING SYSTEM
            </span>
            <h1 className="font-serif text-5xl md:text-6xl text-[#14213D] leading-[1.1] tracking-tight font-bold">
              <FuzzyText>Every civic report echoes until it is resolved.</FuzzyText>
            </h1>
          </div>
          
          <p className="font-sans text-lg text-[#1A1A1A]/85 leading-relaxed max-w-xl">
            EchoCity is an autonomous civic action portal. When you log an issue, our backend agent structures the data, clusters it with neighboring reports into an official municipal case, drafts formal complaints to responsible departments, and continuously escalates to higher district supervisors until real-world resolution is logged.
          </p>

          <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
            <button
              id="cta-report-issue"
              onClick={() => setCurrentPage('report')}
              className="w-full sm:w-auto px-8 py-4 font-sans font-bold text-[#F7F3EE] bg-[#FF6B35] hover:bg-[#FF6B35]/90 border border-[#14213D] rounded-[6px] shadow-hard-amber hover:shadow-[2px_2px_0px_#14213D] active:translate-x-0.5 active:translate-y-0.5 transition-all cursor-pointer text-center"
            >
              Report a Civic Issue
            </button>
            <button
              id="cta-view-dashboard"
              onClick={() => setCurrentPage('dashboard')}
              className="w-full sm:w-auto px-8 py-4 font-sans font-medium text-[#14213D] bg-transparent hover:bg-[#14213D]/5 border border-[#14213D]/30 rounded-[6px] transition-all cursor-pointer text-center"
            >
              Browse Public Cases
            </button>
          </div>
        </div>

        {/* Right Column: Platform Process & Hard Shadow Card (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-6" id="process-info-card">
          <div className="bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] p-6 shadow-hard flex flex-col gap-6">
            <h3 className="font-serif text-2xl font-bold text-[#14213D] border-b border-[#14213D]/15 pb-3 flex items-center justify-between">
              <span>The Echo Mechanism</span>
              <span className="font-mono text-xs font-normal text-[#14213D]/55 bg-[#14213D]/5 px-2 py-0.5 rounded-sm">AGENT-LED</span>
            </h3>

            <div className="flex flex-col gap-4">
              {/* Step 1 */}
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-sm bg-[#14213D] text-[#F7F3EE] font-mono text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                <div>
                  <h4 className="font-serif text-base font-bold text-[#14213D]">Citizen Submits Report</h4>
                  <p className="text-xs text-[#1A1A1A]/75 mt-0.5">Submit geotagged photos of infrastructure decay, lighting failure, or public hazards.</p>
                </div>
              </div>

              {/* Step 2 */}
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-sm bg-[#14213D] text-[#F7F3EE] font-mono text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                <div>
                  <h4 className="font-serif text-base font-bold text-[#14213D]">Autonomous Consolidation</h4>
                  <p className="text-xs text-[#1A1A1A]/75 mt-0.5">Agent clusters reports spatially and content-wise into high-priority "Cases" to build community weight.</p>
                </div>
              </div>

              {/* Step 3 */}
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-sm bg-[#14213D] text-[#F7F3EE] font-mono text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                <div>
                  <h4 className="font-serif text-base font-bold text-[#14213D]">Official Dispatch & Escalation</h4>
                  <p className="text-xs text-[#1A1A1A]/75 mt-0.5">Formal complaints are auto-generated and dispatched. If unanswered within standard SLA, the agent escalates to district leaders.</p>
                </div>
              </div>

              {/* Step 4 */}
              <div className="flex gap-4 items-start">
                <div className="w-6 h-6 rounded-sm bg-[#3A5A40] text-[#F7F3EE] font-mono text-xs flex items-center justify-center shrink-0 mt-0.5">✓</div>
                <div>
                  <h4 className="font-serif text-base font-bold text-[#3A5A40]">Verified Resolution</h4>
                  <p className="text-xs text-[#1A1A1A]/75 mt-0.5">Case is marked resolved only when physical verification or municipal service log matches.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: Dynamic Live Echo Stream */}
      <div className="flex flex-col gap-6" id="echo-registry-section">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#14213D]/15 pb-4">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-serif text-3xl font-bold text-[#14213D] flex items-center gap-2">
              <Database className="w-5 h-5 stroke-[1.5] text-[#FF6B35]" />
              <SplitTextCSS text="Active Public Registry" />
            </h2>
            <p className="font-sans text-sm text-[#14213D]/70">
              Live updates from across the district. Real Firestore synchronized records.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isSeeding && (
              <span className="text-xs font-mono text-[#FF6B35] animate-pulse bg-[#FF6B35]/10 px-2 py-1 rounded-sm">
                Syncing database...
              </span>
            )}
            <button 
              onClick={onRefresh}
              className="px-3 py-1.5 font-sans text-xs border border-[#14213D]/30 bg-white hover:bg-[#14213D]/5 rounded-sm transition-all cursor-pointer font-medium"
            >
              Refresh Stream
            </button>
            <button 
              onClick={() => setCurrentPage('dashboard')}
              className="font-sans text-xs font-bold text-[#14213D] hover:text-[#FF6B35] flex items-center gap-1 group cursor-pointer transition-all"
            >
              View Cases Registry
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5] transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>

        {reports.length === 0 ? (
          <div className="bg-[#F7F3EE] border border-dashed border-[#14213D]/25 rounded-[6px] py-16 px-6 text-center flex flex-col items-center justify-center gap-4">
            <AlertTriangle className="w-12 h-12 text-[#FF6B35] stroke-[1.5]" />
            <div>
              <p className="font-serif text-xl font-bold text-[#14213D]">No reports registered in the database yet.</p>
              <p className="font-sans text-sm text-[#14213D]/70 mt-1 max-w-md mx-auto">
                Be the first to project your voice. Submit a geotagged public report to initiate local agency notification.
              </p>
            </div>
            <button
              onClick={() => setCurrentPage('report')}
              className="mt-2 px-6 py-2.5 bg-[#FF6B35] text-white font-sans font-bold border border-[#14213D] rounded-[6px] shadow-hard-amber hover:shadow-[2px_2px_0px_#14213D] transition-all cursor-pointer"
            >
              File First Report
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="reports-grid">
            {recentReports.map((report) => (
              <div 
                key={report.id}
                className="bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] overflow-hidden shadow-hard flex flex-col justify-between"
              >
                {/* Header info */}
                <div className="p-4 border-b border-[#14213D]/10 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div>
                      <h3 className="font-serif text-lg font-bold text-[#14213D] truncate max-w-[180px]" title={report.issueType || 'Analyzing...'}>
                        {report.issueType || 'Analyzing...'}
                      </h3>
                      <p className="text-[11px] font-mono text-[#14213D]/65 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-[#FF6B35]" />
                        Lat: {report.geoLat.toFixed(4)}, Lng: {report.geoLng.toFixed(4)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className={`text-[10px] font-mono uppercase font-bold px-1.5 py-0.5 rounded-sm tracking-wider ${getStatusStyle(report.status)}`}>
                        {report.status}
                      </span>
                      <span className={`text-[9px] font-mono uppercase font-bold px-1.5 py-0.5 rounded-sm ${getSeverityStyle(report.severity || '')}`}>
                        {report.severity ? `${report.severity} Priority` : 'Analyzing...'}
                      </span>
                    </div>
                  </div>
                  <CommunityWeightBadge caseId={report.caseId} />
                </div>

                {/* Body Content with optional image */}
                {report.photoBase64 && (
                  <div className="h-44 w-full bg-neutral-200 overflow-hidden border-b border-[#14213D]/10 relative">
                    <img 
                      src={report.photoBase64.startsWith('data:') ? report.photoBase64 : `data:image/jpeg;base64,${report.photoBase64}`} 
                      alt={report.issueType || 'Civic Issue'}
                      className="w-full h-full object-cover transition-transform duration-500 hover:scale-105"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                <div className="p-4 flex-grow flex flex-col justify-between gap-4">
                  <div className="flex flex-col gap-2">
                    {report.description && (
                      <p className="text-xs text-[#14213D] line-clamp-2 italic mb-1 font-sans">
                        "{report.description}"
                      </p>
                    )}
                    {report.isLifeThreateningEmergency && (
                      <div className="bg-[#FF6B35]/10 border border-[#FF6B35] text-[#14213D] p-3 rounded-sm flex items-start gap-2.5 my-1 shadow-[2px_2px_0px_#14213D]">
                        <AlertTriangle className="w-4 h-4 text-[#FF6B35] shrink-0 mt-0.5" />
                        <div className="flex flex-col gap-0.5 text-left">
                          <span className="font-serif text-[10px] font-bold text-[#FF6B35] uppercase tracking-wider">Emergency Alert</span>
                          <p className="text-[10px] font-sans leading-normal font-semibold text-[#14213D]">
                            Life-threatening emergency detected. Please call immediately: All Emergencies: 112 | Police: 100 | Fire: 101 | Ambulance: 108
                          </p>
                        </div>
                      </div>
                    )}
                    {report.reasoning && (
                      <p className="text-[11px] font-sans text-[#14213D]/75 bg-[#14213D]/5 p-2 rounded-sm border-l-2 border-[#FF6B35] leading-relaxed mb-1">
                        <span className="font-mono text-[9px] text-[#FF6B35] block mb-0.5 font-bold uppercase tracking-wider">AI ANALYSIS:</span>
                        {report.reasoning}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[#14213D]/60">ECHO ID</span>
                      <span className="font-bold text-[#14213D]">{report.id}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[#14213D]/60">CREDIBILITY RATING</span>
                      <div className="flex items-center gap-1.5">
                        {report.credibilityScore === undefined || report.credibilityScore === null ? (
                          <span className="bg-[#14213D]/10 text-[#14213D]/60 px-1.5 py-0.5 rounded-sm text-[10px] font-bold">
                            Pending verification
                          </span>
                        ) : (
                          <span 
                            title={report.credibilityReasoning || `${report.credibilityScore}% Credibility Rating`}
                            className={`font-bold px-1.5 py-0.5 rounded-sm text-[10px] ${
                              report.credibilityScore >= 70 
                                ? 'bg-[#3A5A40] text-white' 
                                : report.credibilityScore >= 40 
                                ? 'bg-[#D97706] text-white' 
                                : 'bg-[#EF4444] text-white'
                            }`}
                          >
                            {report.credibilityScore}%
                          </span>
                        )}
                        {(report.needsReview || report.flaggedForReview) && (
                          <span className="bg-[#FF6B35] text-white text-[8px] font-bold px-1 py-0.5 rounded-sm animate-pulse">
                            Needs Review
                          </span>
                        )}
                      </div>
                    </div>
                    {report.credibilityReasoning && (
                      <p className="text-[10px] font-sans text-[#14213D]/70 bg-[#14213D]/5 p-2 rounded-sm border-l-2 border-[#3A5A40] leading-relaxed mb-1 italic">
                        <span className="font-mono text-[8px] text-[#3A5A40] block mb-0.5 font-bold uppercase tracking-wider">VERIFICATION LOG:</span>
                        "{report.credibilityReasoning}"
                      </p>
                    )}
                    {report.caseId && (
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-[#14213D]/60">CONSOLIDATED CASE</span>
                        <span className="font-bold text-[#14213D] underline cursor-pointer" onClick={() => setCurrentPage('dashboard')}>
                          {report.caseId}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-[#14213D]/10 pt-3 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-[#14213D]/60">
                      Logged: {new Date(report.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <button 
                      onClick={() => setCurrentPage('dashboard')}
                      className="text-xs font-sans font-bold text-[#14213D] hover:text-[#FF6B35] flex items-center gap-0.5"
                    >
                      Track Echo
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION 3: Bottom Statistics Callout Asymmetric Layout */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#14213D]/15 pt-12" id="stats-section">
        <div className="bg-[#14213D] text-[#F7F3EE] p-6 rounded-[6px] shadow-hard flex flex-col justify-between h-44">
          <div>
            <h4 className="font-mono text-xs text-[#F7F3EE]/60 uppercase tracking-widest font-bold">DISPATCH SLA RATE</h4>
            <p className="font-serif text-4xl font-bold mt-2">100%</p>
          </div>
          <p className="text-xs text-[#F7F3EE]/75 font-sans leading-normal">
            Every verified public report generates formal legal notifications within 2 hours.
          </p>
        </div>

        <div className="bg-[#3A5A40] text-white p-6 rounded-[6px] shadow-hard flex flex-col justify-between h-44">
          <div>
            <h4 className="font-mono text-xs text-white/60 uppercase tracking-widest font-bold font-normal">MUNICIPAL WEIGHT</h4>
            <p className="font-serif text-4xl font-bold mt-2">x4.5 Escalation</p>
          </div>
          <p className="text-xs text-white/80 font-sans leading-normal">
            Clustered case files yield a 4.5x higher municipal response speed compared to individual calls.
          </p>
        </div>

        <div className="bg-transparent border border-[#14213D]/25 p-6 rounded-[6px] shadow-hard flex flex-col justify-between h-44">
          <div>
            <h4 className="font-mono text-xs text-[#14213D]/60 uppercase tracking-widest font-bold">TOTAL PUBLIC ARCHIVES</h4>
            <p className="font-serif text-4xl font-bold mt-2 text-[#14213D]">{reports.length} Echoes</p>
          </div>
          <p className="text-xs text-[#1A1A1A]/75 font-sans leading-normal">
            Fully transparent database index logged on immutable local ledger & cloud registry.
          </p>
        </div>
      </div>
    </div>
  );
}
