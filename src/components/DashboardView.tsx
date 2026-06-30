import React, { useState, useEffect } from 'react';
import { PageId, Case, Report } from '../types';
import { escalateCaseIfNeeded, escalateReportIfNeeded, resolveCase } from '../utils/db-helpers';
import { 
  Building, 
  MapPin, 
  Users, 
  Clock, 
  FileText, 
  TrendingUp, 
  CheckSquare, 
  Calendar, 
  ArrowRight,
  ChevronRight,
  ShieldCheck,
  AlertOctagon,
  Map as MapIcon,
  AlertTriangle
} from 'lucide-react';
import { APIProvider, Map as GoogleMap, AdvancedMarker, Pin, InfoWindow, useAdvancedMarkerRef } from '@vis.gl/react-google-maps';

const API_KEY =
  process.env.GOOGLE_MAPS_PLATFORM_KEY ||
  (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
  (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
  '';
const hasValidKey = Boolean(API_KEY) && API_KEY !== 'YOUR_API_KEY';

function CaseMarker({ cs, isSelected, onSelect }: { cs: Case; isSelected: boolean; onSelect: () => void; key?: any }) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [showInfoWindow, setShowInfoWindow] = useState(false);

  // Scale and styling based on communityWeight
  let pinColor = '#14213D'; // Default Ink Navy for 1-2
  let scale = 0.9;
  
  if (cs.communityWeight >= 6) {
    pinColor = '#EF4444'; // Red for 6+
    scale = 1.35;
  } else if (cs.communityWeight >= 3) {
    pinColor = '#FF6B35'; // Signal Amber for 3-5
    scale = 1.15;
  }

  // If selected, make it pop out a bit more
  if (isSelected) {
    scale += 0.15;
  }

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: cs.geoLat, lng: cs.geoLng }}
        onClick={() => {
          onSelect();
          setShowInfoWindow(true);
        }}
        onMouseEnter={() => setShowInfoWindow(true)}
        onMouseLeave={() => setShowInfoWindow(false)}
      >
        <Pin 
          background={pinColor} 
          borderColor="#F7F3EE" 
          glyphColor="#F7F3EE"
          scale={scale}
        />
      </AdvancedMarker>
      {showInfoWindow && (
        <InfoWindow 
          anchor={marker} 
          onCloseClick={() => setShowInfoWindow(false)}
          headerDisabled={true}
        >
          <div className="p-1 font-sans text-xs flex flex-col gap-0.5">
            <span className="font-bold text-[#14213D]">{cs.issueType}</span>
            <span className="text-[10px] font-mono text-[#FF6B35] font-bold">
              {cs.issueType} — {cs.communityWeight} {cs.communityWeight === 1 ? 'report' : 'reports'}
            </span>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface DashboardViewProps {
  cases: Case[];
  reports: Report[];
  setCurrentPage: (page: PageId) => void;
  onRefresh: () => void;
  isSeeding: boolean;
}

export default function DashboardView({ cases, reports, setCurrentPage, onRefresh, isSeeding }: DashboardViewProps) {
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(cases[0]?.id || null);
  const [isEscalating, setIsEscalating] = useState(false);

  const selectedCase = cases.find(c => c.id === selectedCaseId) || cases[0];

  useEffect(() => {
    if (selectedCase) {
      const checkSla = async () => {
        // Find reports belonging to this case
        const caseReports = reports.filter(r => r.caseId === selectedCase.id);
        
        // Check case escalation
        if (!selectedCase.escalationLetter && selectedCase.status !== 'Resolved' && !selectedCase.status.includes('Resolved')) {
          const deadlineDate = new Date(selectedCase.slaDeadline);
          const now = new Date();
          if (now > deadlineDate) {
            setIsEscalating(true);
            try {
              const updated = await escalateCaseIfNeeded(selectedCase, reports);
              if (updated) {
                onRefresh();
                return; // refresh will trigger state reload
              }
            } catch (e) {
              console.error("Failed to escalate case", e);
            } finally {
              setIsEscalating(false);
            }
          }
        }

        // Check report escalations for any of the reports under this case
        let reportsUpdated = false;
        for (const report of caseReports) {
          if (!report.escalationLetter && report.status !== 'Resolved' && report.slaDeadline) {
            const deadlineDate = new Date(report.slaDeadline.toDate ? report.slaDeadline.toDate() : report.slaDeadline);
            const now = new Date();
            if (now > deadlineDate) {
              try {
                const updated = await escalateReportIfNeeded(report);
                if (updated) {
                  reportsUpdated = true;
                }
              } catch (e) {
                console.error("Failed to escalate report under case", e);
              }
            }
          }
        }

        if (reportsUpdated) {
          onRefresh();
        }
      };
      
      checkSla();
    }
  }, [selectedCaseId, selectedCase, reports, onRefresh]);

  const getCaseStatusColor = (status: string) => {
    if (status.includes('Escalated')) {
      return 'bg-[#FF6B35] text-white shadow-[2px_2px_0px_#14213D]';
    } else if (status.includes('Resolved')) {
      return 'bg-[#3A5A40] text-white';
    } else if (status.includes('Filed')) {
      return 'bg-[#3A5A40] text-white';
    } else {
      return 'bg-[#14213D] text-[#F7F3EE]';
    }
  };

  // Compute metrics
  const activeReportsCount = reports.length;
  const activeCasesCount = cases.length;
  const escalatedCasesCount = cases.filter(c => c.status.includes('Escalated')).length;
  const resolvedCasesCount = cases.filter(c => c.status === 'Resolved').length;

  return (
    <div className="w-full max-w-7xl mx-auto px-6 py-12 flex flex-col gap-10">
      {/* Header and Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#14213D]/15 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-4xl font-bold text-[#14213D]">District Case Index</h1>
          <p className="font-sans text-sm text-[#14213D]/70">
            Real-time public dashboard monitoring agent operations and municipal notifications.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {isSeeding && (
            <span className="text-xs font-mono text-[#FF6B35] animate-pulse bg-[#FF6B35]/10 px-2.5 py-1 border border-[#FF6B35]/25 rounded-sm">
              Syncing...
            </span>
          )}
          <button 
            onClick={onRefresh}
            className="px-4 py-2 font-sans text-xs font-bold border border-[#14213D]/30 bg-white hover:bg-[#14213D]/5 rounded-sm transition-all cursor-pointer"
          >
            Sync Database
          </button>
          <button
            onClick={() => setCurrentPage('report')}
            className="px-4 py-2 font-sans text-xs font-bold bg-[#FF6B35] text-white border border-[#14213D] rounded-sm shadow-[2px_2px_0px_#14213D] hover:shadow-none transition-all cursor-pointer"
          >
            File New Echo
          </button>
        </div>
      </div>

      {/* Metric Grid - Flat cards, asymmetric styling */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6" id="dashboard-metrics">
        <div className="bg-[#F7F3EE] border border-[#14213D]/15 p-5 rounded-[6px] shadow-hard flex flex-col justify-between">
          <span className="font-mono text-[10px] text-[#14213D]/60 uppercase tracking-wider font-bold">Consolidated Cases</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-serif text-3xl font-bold text-[#14213D]">{activeCasesCount}</span>
            <span className="text-xs font-mono text-[#3A5A40] flex items-center">▲ Active</span>
          </div>
        </div>

        <div className="bg-[#F7F3EE] border border-[#14213D]/15 p-5 rounded-[6px] shadow-hard flex flex-col justify-between">
          <span className="font-mono text-[10px] text-[#14213D]/60 uppercase tracking-wider font-bold">Total Citizen Echoes</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-serif text-3xl font-bold text-[#14213D]">{activeReportsCount}</span>
            <span className="text-xs font-mono text-[#3A5A40]">100% Geotagged</span>
          </div>
        </div>

        <div className="bg-[#F7F3EE] border border-[#14213D]/15 p-5 rounded-[6px] shadow-hard flex flex-col justify-between">
          <span className="font-mono text-[10px] text-[#FF6B35] uppercase tracking-wider font-bold">Active Escalations</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-serif text-3xl font-bold text-[#FF6B35]">{escalatedCasesCount}</span>
            <span className="text-xs font-mono text-[#FF6B35] bg-[#FF6B35]/10 px-1 py-0.2 rounded-sm font-bold">Critical SLA</span>
          </div>
        </div>

        <div className="bg-[#3A5A40] text-white p-5 rounded-[6px] shadow-hard flex flex-col justify-between">
          <span className="font-mono text-[10px] text-white/70 uppercase tracking-wider font-bold font-normal">Closed / Resolved</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-serif text-3xl font-bold text-white">{resolvedCasesCount}</span>
            <span className="text-xs font-mono text-white/80">SLA Met</span>
          </div>
        </div>
      </div>

      {cases.length > 0 && (
        <div className="bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] p-5 shadow-hard flex flex-col gap-4" id="district-incident-map-container">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-serif text-2xl font-bold text-[#14213D] flex items-center gap-2">
              <MapIcon className="w-5 h-5 text-[#FF6B35] stroke-[1.5]" />
              District Incident Map
            </h2>
            <p className="font-sans text-xs text-[#14213D]/70">
              Geotagged distribution of active citizen reports. Pin scale and intensity indicate community support density.
            </p>
          </div>

          {!hasValidKey ? (
            <div className="w-full h-80 bg-[#14213D]/5 border border-[#14213D]/15 rounded-sm p-6 text-center flex flex-col items-center justify-center gap-2">
              <AlertTriangle className="w-8 h-8 text-[#FF6B35]" />
              <h4 className="font-serif font-bold text-sm text-[#14213D] uppercase tracking-wide">
                Interactive District Map Unavailable
              </h4>
              <p className="font-sans text-xs text-[#14213D]/70 max-w-md">
                Please configure a valid Google Maps Platform API key in your Secrets environment to visualize active public case markers.
              </p>
            </div>
          ) : (
            <div className="w-full h-96 rounded-[6px] border border-[#14213D]/20 shadow-[2px_2px_0px_0px_#14213D] overflow-hidden relative" style={{ minHeight: '380px' }}>
              <APIProvider apiKey={API_KEY}>
                <GoogleMap
                  defaultZoom={12}
                  defaultCenter={{ lat: cases[0]?.geoLat || 22.8015, lng: cases[0]?.geoLng || 86.2029 }}
                  mapId="8b1fc1d7a833177129d9d931"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  {cases.map((cs) => (
                    <CaseMarker 
                      key={cs.id} 
                      cs={cs} 
                      isSelected={selectedCase?.id === cs.id} 
                      onSelect={() => setSelectedCaseId(cs.id)} 
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            </div>
          )}
        </div>
      )}

      {cases.length === 0 ? (
        <div className="bg-[#F7F3EE] border border-dashed border-[#14213D]/25 rounded-[6px] py-16 text-center flex flex-col items-center justify-center gap-4">
          <FileText className="w-12 h-12 text-[#14213D]/40 stroke-[1.5]" />
          <div>
            <p className="font-serif text-xl font-bold text-[#14213D]">No consolidated cases exist yet.</p>
            <p className="font-sans text-sm text-[#14213D]/70 mt-1 max-w-sm mx-auto">
              Once reports are filed, they will be combined into high-impact case files by the EchoCity agent.
            </p>
          </div>
        </div>
      ) : (
        /* Asymmetric Layout Grid for Case Index and Selected Case Actions */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start" id="dashboard-asymmetric-grid">
          {/* Left Panel: Main Cases list (7 cols) */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <h2 className="font-serif text-2xl font-bold text-[#14213D] flex items-center gap-2">
              <Building className="w-5 h-5 text-[#FF6B35] stroke-[1.5]" />
              Active Case Log
            </h2>

            <div className="flex flex-col gap-4">
              {cases.map((cs) => {
                const isSelected = selectedCase?.id === cs.id;
                return (
                  <div
                    key={cs.id}
                    onClick={() => setSelectedCaseId(cs.id)}
                    className={`bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] p-5 shadow-hard transition-all cursor-pointer flex justify-between items-start gap-4 ${
                      isSelected 
                        ? 'ring-2 ring-[#14213D] shadow-[6px_6px_0px_#14213D] bg-[#14213D]/5' 
                        : 'hover:bg-[#14213D]/5'
                    }`}
                  >
                    <div className="flex flex-col gap-2 flex-grow min-w-0">
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold text-[#14213D]/65 bg-[#14213D]/10 px-2 py-0.5 rounded-sm">
                          {cs.id}
                        </span>
                        <span className="font-serif text-lg font-bold text-[#14213D] truncate">
                          {cs.issueType || 'Analyzing...'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs font-mono text-[#14213D]/70">
                        <span className="flex items-center gap-1 shrink-0">
                          <MapPin className="w-3.5 h-3.5 text-[#FF6B35]" />
                          Lat: {cs.geoLat.toFixed(4)}, Lng: {cs.geoLng.toFixed(4)}
                        </span>
                        <span className="flex items-center gap-1 shrink-0 font-bold text-[#3A5A40]">
                          <Users className="w-3.5 h-3.5" />
                          Weight: {cs.communityWeight}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <span className={`text-[10px] font-mono uppercase font-bold px-2 py-0.5 rounded-sm ${getCaseStatusColor(cs.status)}`}>
                        {cs.status.split(' ')[0]} {/* Grab first word */}
                      </span>
                      <span className="text-[10px] font-mono text-[#14213D]/50 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        SLA: {new Date(cs.slaDeadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Selected Case action/letters (5 cols) */}
          <div className="lg:col-span-5 flex flex-col gap-6" id="dashboard-action-panel">
            {selectedCase ? (
              <div className="bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] p-6 shadow-hard flex flex-col gap-6">
                {/* Panel Header */}
                <div className="border-b border-[#14213D]/15 pb-4">
                  <span className="text-[10px] font-mono text-[#FF6B35] uppercase tracking-widest font-bold">
                    CORRESPONDENCE DESK
                  </span>
                  <h3 className="font-serif text-2xl font-bold text-[#14213D] mt-1">
                    Action Suite: {selectedCase.id}
                  </h3>
                  <p className="text-xs text-[#14213D]/70 font-sans mt-0.5">
                    Municipal complaints generated autonomously for this case.
                  </p>
                </div>

                {/* Case parameters & SLA status / Resolved Confirmation / Mark Resolved */}
                {selectedCase.status === 'Resolved' || selectedCase.status.includes('Resolved') ? (
                  <div className="bg-[#3A5A40]/10 border border-[#3A5A40]/25 p-4 rounded-sm flex items-center gap-3">
                    <CheckSquare className="w-5 h-5 text-[#3A5A40] shrink-0" />
                    <div>
                      <h4 className="font-serif text-sm font-bold text-[#3A5A40]">Case Resolved</h4>
                      <p className="font-sans text-xs text-[#3A5A40]/85 leading-normal">
                        This civic issue has been resolved by municipal crew dispatch. Public hazard closed.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-4 bg-[#14213D]/5 border border-[#14213D]/10 p-4 rounded-sm">
                      <div className="flex flex-col justify-center">
                        <span className="text-[10px] font-mono text-[#14213D]/65 uppercase">Community Impact</span>
                        <span className="font-serif text-lg font-bold text-[#3A5A40] flex items-center gap-1 mt-0.5">
                          <TrendingUp className="w-4 h-4" />
                          {selectedCase.communityWeight} Reports
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-mono text-[#14213D]/65 uppercase">SLA Deadline</span>
                        <span className="font-sans text-xs font-bold text-[#14213D] mt-1 flex flex-col gap-1">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#FF6B35]" />
                            {new Date(selectedCase.slaDeadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {(() => {
                            const now = new Date();
                            const deadline = new Date(selectedCase.slaDeadline);
                            const isOverdue = now > deadline;
                            let label = "On track";
                            let style = "bg-[#3A5A40] text-[#F7F3EE]";
                            
                            if (selectedCase.escalationLetter) {
                              label = "Escalated";
                              style = "bg-[#FF6B35] text-[#F7F3EE] shadow-[1px_1px_0px_#14213D]";
                            } else if (isOverdue) {
                              label = "Overdue";
                              style = "bg-red-600 text-[#F7F3EE] animate-pulse";
                            }
                            
                            return (
                              <span className={`text-[8px] font-mono uppercase font-bold px-1.5 py-0.5 rounded-sm tracking-wider self-start ${style}`}>
                                {label}
                              </span>
                            );
                          })()}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={async () => {
                        const updated = await resolveCase(selectedCase.id, selectedCase);
                        if (updated) {
                          onRefresh();
                        }
                      }}
                      className="w-full py-2 bg-[#3A5A40] text-[#F7F3EE] border border-[#14213D] text-xs font-mono font-bold uppercase tracking-wider rounded-sm shadow-[3px_3px_0px_#14213D] hover:shadow-none hover:translate-x-0.5 hover:translate-y-0.5 transition-all cursor-pointer text-center"
                    >
                      Mark Resolved
                    </button>
                  </div>
                )}

                {/* Complaint Document - typewriter look */}
                {(selectedCase.status !== 'Reported' && selectedCase.status !== 'Reported & Logging' && selectedCase.complaintLetter) ? (
                  <div className="flex flex-col gap-3">
                    <h4 className="font-serif text-base font-bold text-[#14213D] flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-[#14213D]/70" />
                      Primary Complaint Letter
                    </h4>
                    <div className="bg-white border border-[#14213D]/15 p-4 rounded-sm font-mono text-xs text-[#1A1A1A]/90 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto shadow-inner">
                      {selectedCase.complaintLetter}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs font-sans text-[#14213D]/60 italic py-4 border border-dashed border-[#14213D]/20 rounded-sm text-center">
                    No complaint letter dispatched yet. Drafts are generated upon verification.
                  </div>
                )}

                {/* Escalation Notice Section */}
                {isEscalating ? (
                  <div className="text-xs font-sans text-[#FF6B35] bg-[#FF6B35]/5 border border-[#FF6B35]/20 rounded-sm p-6 text-center flex flex-col items-center justify-center gap-2 animate-pulse">
                    <div className="w-5 h-5 border-2 border-[#FF6B35] border-t-transparent rounded-full animate-spin"></div>
                    <span>Drafting Urgent Escalation Document via Gemini...</span>
                  </div>
                ) : selectedCase.escalationLetter ? (
                  <div className="flex flex-col gap-3 border-t border-[#14213D]/10 pt-4">
                    <h4 className="font-serif text-base font-bold text-[#FF6B35] flex items-center gap-1.5">
                      <AlertOctagon className="w-4 h-4 text-[#FF6B35]" />
                      Escalation Notice
                    </h4>
                    <div className="bg-[#FF6B35]/5 border border-[#FF6B35]/25 p-4 rounded-sm font-mono text-xs text-[#1A1A1A]/90 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto shadow-inner border-l-4 border-l-[#FF6B35]">
                      {selectedCase.escalationLetter}
                    </div>
                  </div>
                ) : null}

                {/* Agent Action Badge */}
                <div className="border-t border-[#14213D]/15 pt-4 flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[#14213D]/65">
                    Last sync: {new Date().toLocaleTimeString()}
                  </span>
                  <div className="flex items-center gap-1 text-xs font-mono font-bold text-[#3A5A40]">
                    <ShieldCheck className="w-4 h-4" />
                    Agent Monitored
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-[#F7F3EE] border border-dashed border-[#14213D]/25 rounded-[6px] py-16 text-center text-sm font-sans text-[#14213D]/60 italic">
                Select an active case from the registry to view correspondence.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
