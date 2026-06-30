import React, { useState, useEffect, useRef } from 'react';
import HoverButton from './HoverButton';
import SkeletonLoader from './SkeletonLoader';
import { PageId, Report } from '../types';
import { createReport, uploadReportPhoto, updateReportClassification, escalateReportIfNeeded, resolveReport, mapFirestoreReport } from '../utils/db-helpers';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { 
  MapPin, 
  ShieldAlert, 
  Loader2, 
  Info, 
  ArrowLeft, 
  Camera, 
  Image,
  AlertTriangle,
  Search,
  CheckCircle,
  CheckSquare,
  Users
} from 'lucide-react';
import { APIProvider, Map, Marker } from '@vis.gl/react-google-maps';

interface ReportViewProps {
  onReportSubmitted: (newReport: Report) => void;
  setCurrentPage: (page: PageId) => void;
}

const API_KEY =
  process.env.GOOGLE_MAPS_PLATFORM_KEY ||
  (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
  (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
  '';
const hasValidKey = Boolean(API_KEY) && API_KEY !== 'YOUR_API_KEY';

// Geocode helper calling OpenStreetMap Nominatim first (free, client-safe, CORS-friendly) and Google Maps Geocoding API if key is present
async function geocodeAddress(address: string): Promise<{ lat: number; lng: number; displayName: string } | null> {
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`, {
      headers: {
        'Accept-Language': 'en',
        'User-Agent': 'EchoCity-Civic-Applet'
      }
    });
    if (response.ok) {
      const data = await response.json();
      if (data && data[0]) {
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        return { lat, lng, displayName: data[0].display_name };
      }
    }
  } catch (e) {
    console.warn('Nominatim geocoding search failed, trying fallback', e);
  }

  // Fallback to Google Geocoding API if key is configured
  const googleKey = (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY || '';
  if (googleKey) {
    try {
      const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${googleKey}`);
      const data = await response.json();
      if (data.status === 'OK' && data.results && data.results[0]) {
        const loc = data.results[0].geometry.location;
        return {
          lat: loc.lat,
          lng: loc.lng,
          displayName: data.results[0].formatted_address
        };
      }
    } catch (e) {
      console.warn('Google Maps geocoding failed', e);
    }
  }

  return null;
}

// Reverse geocode helper to fetch locality/area/city name from coordinates
async function reverseGeocode(lat: number, lng: number): Promise<string> {
  // Try OSM Nominatim first
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, {
      headers: {
        'Accept-Language': 'en',
        'User-Agent': 'EchoCity-Civic-Applet'
      }
    });
    if (response.ok) {
      const data = await response.json();
      const addr = data.address || {};
      
      // Get the best readable descriptive locality components
      const neighborhood = addr.neighbourhood || addr.suburb || addr.village || addr.sublocality || '';
      const city = addr.city || addr.town || addr.municipality || '';
      const state = addr.state || addr.region || '';
      
      const parts = [neighborhood, city, state].filter(Boolean);
      if (parts.length > 0) {
        return parts.join(', ');
      }
      return data.display_name || 'Selected Location';
    }
  } catch (e) {
    console.warn('Nominatim reverse geocoding failed', e);
  }

  // Fallback to Google Geocoding API if key is configured
  const googleKey = (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY || '';
  if (googleKey) {
    try {
      const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${googleKey}`);
      const data = await response.json();
      if (data.status === 'OK' && data.results && data.results[0]) {
        const components = data.results[0].address_components;
        let sublocality = '';
        let locality = '';
        let adminArea = '';
        for (const comp of components) {
          if (comp.types.includes('sublocality') || comp.types.includes('neighborhood')) {
            sublocality = comp.long_name;
          } else if (comp.types.includes('locality')) {
            locality = comp.long_name;
          } else if (comp.types.includes('administrative_area_level_1')) {
            adminArea = comp.long_name;
          }
        }
        const parts = [sublocality, locality, adminArea].filter(Boolean);
        if (parts.length > 0) {
          return parts.join(', ');
        }
        return data.results[0].formatted_address;
      }
    } catch (e) {
      console.warn('Google Maps reverse geocoding failed', e);
    }
  }

  return 'Unknown Locality';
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
    <div className="flex items-center gap-1.5 self-start bg-[#FF6B35]/10 border border-[#FF6B35]/20 text-[#14213D] px-2.5 py-1.5 rounded-[3px] font-sans text-xs font-bold leading-none my-1">
      <Users className="w-3.5 h-3.5 text-[#FF6B35]" />
      <span>
        {weight === 1 ? "You're the first to report this" : `${weight} people reported this issue`}
      </span>
    </div>
  );
}

export default function ReportView({ onReportSubmitted, setCurrentPage }: ReportViewProps) {
  // Coordinates State - starts completely empty/null with no hardcoding
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(true);

  // Address lookup state
  const [resolvedAddress, setResolvedAddress] = useState<string>('');
  const [addressLoading, setAddressLoading] = useState(false);

  // File Upload State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState(false);

  // Description (MANDATORY, min 15 chars)
  const [description, setDescription] = useState('');

  // Manual Location Panel State
  const [showManualEdit, setShowManualEdit] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [geocodingLoading, setGeocodingLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Submission States
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [createdReport, setCreatedReport] = useState<Report | null>(null);
  const [showValidationWarning, setShowValidationWarning] = useState(false);

  // Classification States
  const [isClassifying, setIsClassifying] = useState(false);
  const [classificationError, setClassificationError] = useState<string | null>(null);

  // Real-time listener for the submitted report to get status/AI classification updates live
  useEffect(() => {
    if (!createdReport || !createdReport.id) return;

    const reportRef = doc(db, 'reports', createdReport.id);
    const unsubscribe = onSnapshot(reportRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setCreatedReport(mapFirestoreReport(snapshot.id, data));
      }
    }, (error) => {
      console.error("Error listening to submitted report in real-time:", error);
    });

    return () => unsubscribe();
  }, [createdReport?.id]);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // 1. Trigger live device geolocation on page load
  useEffect(() => {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser.');
      setGeoLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lLat = Number(position.coords.latitude.toFixed(6));
        const lLng = Number(position.coords.longitude.toFixed(6));
        setLat(lLat);
        setLng(lLng);
        setGeoLoading(false);
      },
      (error) => {
        console.warn('Device geolocation failed:', error.message);
        setGeoError('Could not auto-detect location. Please confirm location manually below.');
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  // Check and trigger SLA escalation on visit/load of successful report detail
  useEffect(() => {
    if (success && createdReport && !createdReport.escalationLetter && createdReport.status !== 'Resolved') {
      const runEscalationCheck = async () => {
        const updated = await escalateReportIfNeeded(createdReport);
        if (updated) {
          setCreatedReport(updated);
        }
      };
      runEscalationCheck();
    }
  }, [success, createdReport]);

  // 2. Automatically reverse-geocode lat/lng whenever coordinates change
  useEffect(() => {
    if (lat !== null && lng !== null) {
      setAddressLoading(true);
      reverseGeocode(lat, lng).then((addr) => {
        setResolvedAddress(addr);
        setAddressLoading(false);
      });
    }
  }, [lat, lng]);

  // Geocode address search
  const handleAddressSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;

    setGeocodingLoading(true);
    setSearchError(null);

    const result = await geocodeAddress(searchQuery);
    if (result) {
      setLat(Number(result.lat.toFixed(6)));
      setLng(Number(result.lng.toFixed(6)));
      setResolvedAddress(result.displayName);
    } else {
      setSearchError('Address not found. Please try a different query or drag the pin manually.');
    }
    setGeocodingLoading(false);
  };

  // Drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('image/')) {
        handleImageSelection(file);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleImageSelection(e.target.files[0]);
    }
  };

  const handleImageSelection = (file: File) => {
    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setShowValidationWarning(false);
  };

  // Form validator
  const isFormValid = Boolean(previewUrl) && (description.trim().length >= 15) && (lat !== null && lng !== null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Clicking the disabled submit button triggers inline feedback instead of browser alert
    if (!isFormValid) {
      setShowValidationWarning(true);
      return;
    }

    setSubmitting(true);
    setShowValidationWarning(false);

    try {
      let finalPhotoBase64 = '';

      if (selectedFile) {
        finalPhotoBase64 = await uploadReportPhoto(selectedFile);
      }

      const report = await createReport({
        photoBase64: finalPhotoBase64,
        geoLat: lat as number,
        geoLng: lng as number,
        description: description.trim(),
        issueType: '',
        severity: ''
      });

      setCreatedReport(report);
      setSuccess(true);
      
      // Fire classification API in background/inline
      setIsClassifying(true);
      setClassificationError(null);
      
      (async () => {
        try {
          const res = await fetch('/api/classify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              reportId: report.id,
              description: description.trim(),
              photoBase64: finalPhotoBase64,
              geoLat: lat,
              geoLng: lng,
              locality: resolvedAddress || 'Unknown Locality',
              communityWeight: 1
            })
          });
          
          if (!res.ok) {
            throw new Error(`Server classification failed with status ${res.status}`);
          }
          
          const data = await res.json();
          if (!data.success) {
            throw new Error(data.error || 'Classification failed');
          }
        } catch (err: any) {
          console.error('Error classifying report:', err);
          setClassificationError(err.message || 'An error occurred during classification');
        } finally {
          setIsClassifying(false);
        }
      })();

    } catch (error) {
      console.error('Failed to submit report:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-6 py-12 flex flex-col gap-8">
      {/* Back to Home CTA */}
      <button 
        onClick={() => setCurrentPage('home')}
        className="flex items-center gap-2 text-sm font-bold text-[#14213D] hover:text-[#FF6B35] cursor-pointer self-start transition-colors font-sans"
      >
        <ArrowLeft className="w-4 h-4 stroke-[2]" />
        Back to Registry Home
      </button>

      {success && createdReport ? (
        /* Confirmation view with placeholder "Processing..." */
        <div 
          className="bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] p-8 shadow-hard flex flex-col items-center text-center gap-6 animate-fade-in"
          id="submission-success-card"
        >
          {/* Real-time processing agent alert badge */}
          {isClassifying ? (
            <div className="bg-[#FF6B35] text-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider rounded-sm flex items-center gap-1.5 animate-pulse shadow-[2px_2px_0px_#14213D]">
              <SkeletonLoader width="12px" height="12px" className="rounded-full shrink-0" />
              AI Processing Active
            </div>
          ) : classificationError ? (
            <div className="bg-[#FF6B35] text-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider rounded-sm flex items-center gap-1.5 shadow-[2px_2px_0px_#14213D]">
              <AlertTriangle className="w-3 h-3 text-white" />
              AI Analysis Failed
            </div>
          ) : (
            <div className="bg-[#3A5A40] text-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider rounded-sm flex items-center gap-1.5 shadow-[2px_2px_0px_#14213D]">
              <CheckCircle className="w-3 h-3 text-white" />
              AI Analysis Complete
            </div>
          )}

          <div className="flex flex-col gap-2">
            <h2 className="font-serif text-3xl font-bold text-[#14213D]">Report Registered</h2>
            <p className="font-sans text-sm text-[#14213D]/70 max-w-md mx-auto">
              Your civic hazard report is now securely written to our Firestore registry.
            </p>
          </div>

          {/* Emergency Warning Banner */}
          {createdReport.isLifeThreateningEmergency && (
            <div className="w-full bg-[#FF6B35]/10 border border-[#FF6B35] text-[#14213D] p-5 rounded-[6px] shadow-[4px_4px_0px_0px_#14213D] flex items-start gap-4 text-left animate-pulse">
              <AlertTriangle className="w-6 h-6 text-[#FF6B35] shrink-0 mt-0.5 stroke-[2]" />
              <div className="flex flex-col gap-1">
                <h3 className="font-serif text-base font-bold uppercase tracking-wide text-[#FF6B35]">
                  Life-Threatening Emergency Detected
                </h3>
                <p className="font-sans text-xs leading-relaxed font-bold text-[#14213D]">
                  This appears to be a life-threatening emergency. Please contact emergency services immediately (All Emergencies: 112 | Police: 100 | Fire: 101 | Ambulance: 108) — this report has also been logged for civic follow-up but is not a substitute for emergency response.
                </p>
              </div>
            </div>
          )}

          {/* Show Uploaded Photo Preview */}
          {createdReport.photoBase64 && (
            <div className="w-full max-w-md h-56 rounded-[6px] overflow-hidden border border-[#14213D]/15 shadow-hard relative">
              <img 
                src={createdReport.photoBase64.startsWith('data:') ? createdReport.photoBase64 : `data:image/jpeg;base64,${createdReport.photoBase64}`} 
                alt="Uploaded civic hazard" 
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              {isClassifying && (
                <div className="absolute inset-0 bg-[#14213D]/65 flex flex-col items-center justify-center p-4 text-center">
                  <SkeletonLoader width="32px" height="32px" className="mb-3 rounded-full" />
                  <span className="font-serif text-lg font-bold text-[#F7F3EE]">Autonomous Classification pending...</span>
                  <p className="text-[10px] font-mono text-[#F7F3EE]/80 mt-1 max-w-xs">
                    Background agent is spinning up to determine municipal department and severity.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Report Meta Data */}
          <div className="w-full bg-[#14213D]/5 border border-[#14213D]/15 p-5 rounded-sm text-left flex flex-col gap-2.5 font-mono text-xs">
            <div className="flex justify-between border-b border-[#14213D]/10 pb-2">
              <span className="text-[#14213D]/60">REPORT ID</span>
              <span className="font-bold text-[#14213D]">{createdReport.id}</span>
            </div>
            <div className="flex justify-between border-b border-[#14213D]/10 pb-2">
              <span className="text-[#14213D]/60">COORDINATES</span>
              <span className="font-bold text-[#14213D]">{createdReport.geoLat.toFixed(5)}°N, {createdReport.geoLng.toFixed(5)}°E</span>
            </div>
            {createdReport.caseId && (
              <div className="flex flex-col gap-1 border-b border-[#14213D]/10 pb-2 text-left">
                <span className="text-[#14213D]/60">CONSOLIDATED CASE</span>
                <span className="font-bold text-[#14213D]">{createdReport.caseId}</span>
                <CommunityWeightBadge caseId={createdReport.caseId} />
              </div>
            )}
            {createdReport.description && (
              <div className="flex flex-col gap-1 border-b border-[#14213D]/10 pb-2">
                <span className="text-[#14213D]/60">DESCRIPTION</span>
                <p className="text-[#1A1A1A] font-sans leading-relaxed text-xs">{createdReport.description}</p>
              </div>
            )}
            
            {/* Show classification results once loaded */}
            {createdReport.issueType && (
              <div className="flex justify-between border-b border-[#14213D]/10 pb-2">
                <span className="text-[#14213D]/60">CLASSIFIED ISSUE TYPE</span>
                <span className="font-bold text-[#14213D] uppercase">{createdReport.issueType}</span>
              </div>
            )}
            {createdReport.severity && (
              <div className="flex justify-between border-b border-[#14213D]/10 pb-2">
                <span className="text-[#14213D]/60">DETERMINED SEVERITY</span>
                <span className={`font-bold uppercase ${createdReport.severity === 'High' || createdReport.severity === 'Critical' ? 'text-[#FF6B35]' : 'text-[#14213D]'}`}>{createdReport.severity}</span>
              </div>
            )}
            {createdReport.reasoning && (
              <div className="flex flex-col gap-1 border-b border-[#14213D]/10 pb-2">
                <span className="text-[#14213D]/60">AI REASONING MEMORANDUM</span>
                <p className="text-[#1A1A1A] font-sans leading-relaxed text-xs italic">"{createdReport.reasoning}"</p>
              </div>
            )}

            <div className="flex justify-between border-b border-[#14213D]/10 pb-2 items-center">
              <span className="text-[#14213D]/60">AI CREDIBILITY RATING</span>
              <div className="flex items-center gap-2">
                {createdReport.credibilityScore === undefined || createdReport.credibilityScore === null ? (
                  <span className="bg-[#14213D]/10 text-[#14213D]/60 px-2 py-0.5 rounded-sm text-[10px] font-bold font-mono">
                    Pending verification
                  </span>
                ) : (
                  <span 
                    title={createdReport.credibilityReasoning || `${createdReport.credibilityScore}% Credibility Rating`}
                    className={`px-2 py-0.5 font-bold rounded-sm text-[10px] uppercase font-mono ${
                      createdReport.credibilityScore >= 70
                        ? 'bg-[#3A5A40] text-white'
                        : createdReport.credibilityScore >= 40
                        ? 'bg-[#D97706] text-white'
                        : 'bg-[#EF4444] text-white'
                    }`}
                  >
                    {createdReport.credibilityScore}%
                  </span>
                )}
                {(createdReport.needsReview || createdReport.flaggedForReview) && (
                  <span className="bg-[#FF6B35] text-white px-2 py-0.5 font-bold rounded-sm text-[9px] uppercase font-mono animate-pulse">
                    Needs Review
                  </span>
                )}
              </div>
            </div>

            {createdReport.credibilityReasoning && (
              <div className="flex flex-col gap-1 border-b border-[#14213D]/10 pb-2">
                <span className="text-[#14213D]/60">VERIFICATION INTELLIGENCE REPORT</span>
                <p className="text-[#1A1A1A] font-sans leading-relaxed text-xs italic">"{createdReport.credibilityReasoning}"</p>
              </div>
            )}

            {createdReport.status === 'Resolved' && (
              <div className="bg-[#3A5A40]/10 border border-[#3A5A40]/25 p-4 rounded-sm flex items-center gap-3 text-left">
                <CheckSquare className="w-5 h-5 text-[#3A5A40] shrink-0" />
                <div>
                  <h4 className="font-serif text-sm font-bold text-[#3A5A40]">Report Resolved</h4>
                  <p className="font-sans text-xs text-[#3A5A40]/80 leading-normal">
                    This public hazard has been marked as resolved. Thank you for making EchoCity safer.
                  </p>
                </div>
              </div>
            )}

            {createdReport.slaDeadline && createdReport.status !== 'Resolved' && (
              <div className="flex justify-between border-b border-[#14213D]/10 pb-2 items-center">
                <span className="text-[#14213D]/60">SLA RESOLUTION DEADLINE</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#14213D]">
                    {new Date(createdReport.slaDeadline.toDate ? createdReport.slaDeadline.toDate() : createdReport.slaDeadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {(() => {
                    const now = new Date();
                    const deadline = new Date(createdReport.slaDeadline.toDate ? createdReport.slaDeadline.toDate() : createdReport.slaDeadline);
                    const isOverdue = now > deadline;
                    let label = "On track";
                    let style = "bg-[#3A5A40] text-white";
                    
                    if (createdReport.escalationLetter) {
                      label = "Escalated";
                      style = "bg-[#FF6B35] text-white shadow-[1px_1px_0px_#14213D]";
                    } else if (isOverdue) {
                      label = "Overdue";
                      style = "bg-red-600 text-white animate-pulse";
                    }
                    
                    return (
                      <span className={`text-[8px] font-mono uppercase font-bold px-1.5 py-0.5 rounded-sm tracking-wider ${style}`}>
                        {label}
                      </span>
                    );
                  })()}
                </div>
              </div>
            )}

            {createdReport.status !== 'Reported' && createdReport.complaintLetter && (
              <div className="flex flex-col gap-1.5 border-b border-[#14213D]/10 pb-2 text-left">
                <span className="text-[#14213D]/60">PRIMARY COMPLAINT LETTER</span>
                <pre className="text-[#1A1A1A] font-mono leading-relaxed text-[11px] bg-[#14213D]/5 p-3 rounded-sm whitespace-pre-wrap max-h-48 overflow-y-auto border border-[#14213D]/10">
                  {createdReport.complaintLetter}
                </pre>
              </div>
            )}

            {createdReport.escalationLetter && (
              <div className="flex flex-col gap-1.5 border-b border-[#14213D]/10 pb-2 text-left">
                <span className="text-[#FF6B35] font-bold">ESCALATION NOTICE</span>
                <pre className="text-[#1A1A1A] font-mono leading-relaxed text-[11px] bg-[#FF6B35]/5 p-3 rounded-sm whitespace-pre-wrap max-h-48 overflow-y-auto border border-[#FF6B35]/20 border-l-4 border-l-[#FF6B35]">
                  {createdReport.escalationLetter}
                </pre>
              </div>
            )}

            <div className="flex justify-between">
              <span className="text-[#14213D]/60">CURRENT STATE</span>
              {isClassifying ? (
                <SkeletonLoader width="140px" height="16px" />
              ) : (
                <span className={`font-bold ${classificationError ? 'text-[#FF6B35]' : 'text-[#3A5A40]'}`}>
                  {classificationError ? 'CLASSIFICATION FAILED' : createdReport.status.toUpperCase()}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 w-full">
            {createdReport.status !== 'Resolved' && (
              <button
                onClick={async () => {
                  const updated = await resolveReport(createdReport.id, createdReport);
                  if (updated) {
                    setCreatedReport(updated);
                  }
                }}
                className="flex-grow sm:flex-1 px-4 py-3 bg-[#3A5A40] text-[#F7F3EE] text-sm font-bold border border-[#14213D] rounded-[6px] shadow-hard hover:shadow-none hover:translate-x-0.5 hover:translate-y-0.5 transition-all cursor-pointer text-center font-sans"
              >
                Mark Resolved
              </button>
            )}
            <button
              onClick={() => {
                setSuccess(false);
                setCreatedReport(null);
                setPreviewUrl('');
                setSelectedFile(null);
                setDescription('');
                setLat(null);
                setLng(null);
                setResolvedAddress('');
                setShowManualEdit(false);
              }}
              className="flex-grow sm:flex-1 px-4 py-3 border border-[#14213D]/30 text-[#14213D] text-sm font-bold rounded-[6px] hover:bg-[#14213D]/5 transition-all cursor-pointer text-center font-sans"
            >
              Submit Another Echo
            </button>
            <button
              onClick={() => {
                onReportSubmitted(createdReport);
              }}
              className="flex-grow sm:flex-1 px-4 py-3 bg-[#14213D] text-[#F7F3EE] border border-[#14213D] text-sm font-bold rounded-[6px] shadow-hard hover:shadow-[2px_2px_0px_#14213D] transition-all cursor-pointer text-center font-sans"
            >
              Continue to Dashboard
            </button>
          </div>
        </div>
      ) : (
        /* Form View */
        <div className="bg-[#F7F3EE] border border-[#14213D]/15 rounded-[6px] p-8 shadow-hard flex flex-col gap-6" id="report-form-card">
          <div className="border-b border-[#14213D]/15 pb-4">
            <h2 className="font-serif text-3xl font-bold text-[#14213D]">Public Echo Submission</h2>
            <p className="font-sans text-sm text-[#14213D]/70 mt-1">
              Initiate public tracking of municipal decay. Geolocation and photo required.
            </p>
          </div>

          {/* Revised AI Classification Memorandum */}
          <div className="bg-[#FF6B35]/5 border border-[#FF6B35]/25 p-4 rounded-sm flex gap-3">
            <Info className="w-5 h-5 text-[#FF6B35] shrink-0 stroke-[2] mt-0.5" />
            <div className="text-xs text-[#1A1A1A]/90 leading-relaxed font-sans">
              <span className="font-bold text-[#FF6B35] block mb-0.5">AI CLASSIFICATION MEMORANDUM</span>
              The autonomous agent determines the municipal issue type and severity primarily from the description text you provide, using the uploaded photo as supporting/secondary context. Please write a clear description of at least 15 characters.
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            
            {/* 1. Real Photo Upload Field */}
            <div className="flex flex-col gap-3">
              <label className="font-sans text-xs font-bold text-[#14213D]/80 uppercase tracking-wider">
                1. Civic Issue Photo (Primary Input) <span className="text-[#FF6B35]">*</span>
              </label>

              {/* Two separate buttons side by side for mobile camera and gallery picking */}
              <div className="flex flex-col sm:flex-row gap-3 w-full">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-[#14213D] text-[#F7F3EE] border border-[#14213D] text-xs font-bold rounded-[6px] shadow-hard hover:shadow-none hover:translate-x-0.5 hover:translate-y-0.5 transition-all cursor-pointer text-center font-sans"
                >
                  <Camera className="w-4 h-4 stroke-[2]" />
                  <span>Take Photo</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-white text-[#14213D] border border-[#14213D] text-xs font-bold rounded-[6px] shadow-hard hover:shadow-none hover:translate-x-0.5 hover:translate-y-0.5 transition-all cursor-pointer text-center font-sans"
                >
                  <Image className="w-4 h-4 stroke-[2]" />
                  <span>Choose from Gallery</span>
                </button>
              </div>

              {/* Hidden file inputs */}
              <input
                type="file"
                ref={cameraInputRef}
                onChange={handleFileChange}
                accept="image/*"
                capture="environment"
                className="hidden"
              />
              <input
                type="file"
                ref={galleryInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
              />

              {/* Drag and Drop Container */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => galleryInputRef.current?.click()}
                className={`border-2 border-dashed rounded-[6px] p-8 text-center flex flex-col items-center justify-center gap-4 cursor-pointer transition-all ${
                  isDragOver 
                    ? 'border-[#FF6B35] bg-[#FF6B35]/5' 
                    : 'border-[#14213D]/25 hover:border-[#14213D]/50 bg-white'
                }`}
              >
                {previewUrl ? (
                  <div className="relative w-full max-w-sm h-48 rounded-[4px] overflow-hidden border border-[#14213D]/15">
                    <img 
                      src={previewUrl} 
                      alt="Civic Issue Preview" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute bottom-2 right-2 bg-[#14213D] text-[#F7F3EE] px-2 py-1 text-[9px] font-mono font-bold rounded-sm">
                      Change Photo
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="p-4 bg-[#14213D]/5 text-[#14213D] rounded-sm">
                      <Camera className="w-8 h-8 stroke-[1.5]" />
                    </div>
                    <div className="flex flex-col gap-1 font-sans">
                      <span className="font-sans text-sm font-bold text-[#14213D]">
                        Or Drag & Drop Image Here
                      </span>
                      <span className="text-xs text-[#14213D]/60 font-mono">
                        Supports JPEG, PNG formats
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* 2. Geolocation Section */}
            <div className="flex flex-col gap-2">
              <label className="font-sans text-xs font-bold text-[#14213D]/80 uppercase tracking-wider">
                2. Geographic Geolocation <span className="text-[#FF6B35]">*</span>
              </label>

              {/* Geolocation Status Card */}
              <div className="bg-white border border-[#14213D]/15 p-4 rounded-sm flex flex-col gap-3 shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-[#14213D]/10 pb-2.5">
                  <div className="flex items-center gap-2">
                    <MapPin className={`w-4 h-4 ${geoLoading ? 'text-[#FF6B35] animate-bounce' : 'text-[#3A5A40]'}`} />
                    <span className="font-sans text-xs font-bold text-[#14213D]">
                      {geoLoading 
                        ? 'Tracking device GPS coordinates...' 
                        : lat !== null && lng !== null 
                          ? 'Civic Coordinates Established' 
                          : 'Coordinates Pending Entry'
                      }
                    </span>
                  </div>
                </div>

                {/* Location Display Chip (Maps AI Chip style representation) */}
                <div className="bg-[#14213D]/5 border border-[#14213D]/15 p-3 rounded-[6px] flex flex-col gap-1">
                  <span className="text-[10px] font-mono text-[#14213D]/50 uppercase tracking-wider block">
                    Current Echo Location:
                  </span>
                  {geoLoading ? (
                    <div className="flex items-center gap-2 font-mono text-xs text-[#14213D]/60">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF6B35]" />
                      Querying browser location module...
                    </div>
                  ) : lat !== null && lng !== null ? (
                    <div className="flex flex-col gap-0.5">
                      <span className="font-sans text-sm font-bold text-[#14213D] leading-tight">
                        {addressLoading ? (
                          <span className="flex items-center gap-1 font-mono text-xs text-[#14213D]/60">
                            <Loader2 className="w-3 h-3 animate-spin" /> Resolving address...
                          </span>
                        ) : (
                          resolvedAddress || 'Coordinates established'
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-[#3A5A40] font-bold">
                        ({lat.toFixed(5)}°N, {lng.toFixed(5)}°E)
                      </span>
                    </div>
                  ) : (
                    <div className="font-mono text-xs text-[#FF6B35] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      No device location captured. Please enter manually below.
                    </div>
                  )}
                </div>

                {/* Geolocation Manual Edit Toggle (Always available) */}
                <button
                  type="button"
                  onClick={() => setShowManualEdit(!showManualEdit)}
                  className="text-[11px] text-[#FF6B35] font-sans font-bold uppercase tracking-wider text-left underline cursor-pointer hover:text-[#FF6B35]/80 self-start"
                >
                  {showManualEdit ? '▲ Hide Location Editor' : '▼ Edit Location Manually'}
                </button>

                {/* Manual Edit Panel */}
                {showManualEdit && (
                  <div className="flex flex-col gap-4 mt-2 border-t border-[#14213D]/10 pt-4 animate-fade-in">
                    
                    {/* Geocoding Address Search */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-sans font-bold text-[#14213D] uppercase tracking-wide">
                        Search Address or Landmark
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="e.g. Bistupur, Jamshedpur or Golden Gate Bridge"
                          className="flex-1 px-3 py-2 bg-white border border-[#14213D]/25 focus:border-[#FF6B35] font-sans text-sm rounded-sm outline-none"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddressSearch();
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleAddressSearch()}
                          disabled={geocodingLoading}
                          className="px-4 py-2 bg-[#14213D] text-[#F7F3EE] font-sans font-bold text-xs rounded-sm hover:bg-[#14213D]/90 border border-[#14213D] transition-all cursor-pointer flex items-center gap-1.5"
                        >
                          {geocodingLoading ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <>
                              <Search className="w-3.5 h-3.5" />
                              Search
                            </>
                          )}
                        </button>
                      </div>
                      {searchError && (
                        <span className="text-[11px] text-[#FF6B35] font-mono block mt-1">{searchError}</span>
                      )}
                    </div>

                    {/* Draggable Map Interface */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-sans font-bold text-[#14213D] uppercase tracking-wide">
                        Interactive Locator Map
                      </span>
                      {!hasValidKey ? (
                        <div className="w-full min-h-[224px] bg-[#F7F3EE] border border-[#14213D]/15 rounded-sm p-4 text-left flex flex-col justify-center shadow-[4px_4px_0px_#14213D]">
                          <h4 className="font-serif font-bold text-sm text-[#14213D] uppercase tracking-wide mb-2 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-[#FF6B35]" />
                            Google Maps API Key Required
                          </h4>
                          <p className="font-sans text-xs text-[#14213D]/80 leading-normal mb-3">
                            To activate the Interactive Locator Map for EchoCity, please configure a Google Maps Platform API key in your environment.
                          </p>
                          <div className="bg-[#14213D]/5 border border-[#14213D]/10 p-3 rounded-sm font-sans text-[11px] text-[#14213D]/90 space-y-2 leading-relaxed">
                            <p><strong>Step 1:</strong> Get an API key from the <a href="https://console.cloud.google.com/google/maps-apis/start?utm_campaign=gmp-code-assist-ais" target="_blank" rel="noopener noreferrer" className="text-[#FF6B35] underline font-bold">Google Cloud Console</a></p>
                            <p><strong>Step 2:</strong> Open <strong>Settings</strong> (⚙️ gear icon, top-right corner) → <strong>Secrets</strong> → add <code>GOOGLE_MAPS_PLATFORM_KEY</code> → paste your key.</p>
                          </div>
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="w-full h-56 rounded-[6px] border border-[#14213D]/20 shadow-[2px_2px_0px_0px_#14213D] overflow-hidden z-0" style={{ minHeight: '224px' }}>
                            <APIProvider apiKey={API_KEY}>
                              <Map
                                defaultZoom={14}
                                center={{ lat: lat ?? 22.8015, lng: lng ?? 86.2029 }}
                                mapId="8b1fc1d7a833177129d9d931"
                                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                                style={{ width: '100%', height: '100%' }}
                                onClick={(e) => {
                                  const latLng = e.detail?.latLng || (e as any).latLng;
                                  if (latLng) {
                                    const newLat = typeof latLng.lat === 'function' ? latLng.lat() : latLng.lat;
                                    const newLng = typeof latLng.lng === 'function' ? latLng.lng() : latLng.lng;
                                    setLat(Number(newLat.toFixed(6)));
                                    setLng(Number(newLng.toFixed(6)));
                                  }
                                }}
                              >
                                <Marker
                                  position={{ lat: lat ?? 22.8015, lng: lng ?? 86.2029 }}
                                  draggable={true}
                                  onDragEnd={(e) => {
                                    const latLng = e.detail?.latLng || (e as any).latLng;
                                    if (latLng) {
                                      const newLat = typeof latLng.lat === 'function' ? latLng.lat() : latLng.lat;
                                      const newLng = typeof latLng.lng === 'function' ? latLng.lng() : latLng.lng;
                                      setLat(Number(newLat.toFixed(6)));
                                      setLng(Number(newLng.toFixed(6)));
                                    }
                                  }}
                                />
                              </Map>
                            </APIProvider>
                          </div>
                          <div className="absolute bottom-2 left-2 bg-[#14213D]/80 text-[#F7F3EE] px-2 py-1 text-[9px] font-mono rounded-sm pointer-events-none z-[1000] shadow-sm">
                            Drag the pin or click anywhere on map to define coordinates
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Latitude and Longitude Raw Inputs */}
                    <div className="grid grid-cols-2 gap-3 bg-[#14213D]/5 p-3 rounded-sm">
                      <div>
                        <label className="text-[10px] font-mono text-[#14213D]/60 uppercase font-bold">Latitude</label>
                        <input
                          type="number"
                          step="any"
                          value={lat ?? ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setLat(isNaN(val) ? null : Number(val.toFixed(6)));
                          }}
                          placeholder="e.g. 22.8015"
                          className="w-full px-2 py-1.5 border border-[#14213D]/25 font-mono text-xs rounded-sm outline-none bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-mono text-[#14213D]/60 uppercase font-bold">Longitude</label>
                        <input
                          type="number"
                          step="any"
                          value={lng ?? ''}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setLng(isNaN(val) ? null : Number(val.toFixed(6)));
                          }}
                          placeholder="e.g. 86.2029"
                          className="w-full px-2 py-1.5 border border-[#14213D]/25 font-mono text-xs rounded-sm outline-none bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 3. Description field */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="font-sans text-xs font-bold text-[#14213D]/80 uppercase tracking-wider">
                  3. Description & Additional Context <span className="text-[#FF6B35]">*</span>
                </label>
                <span className="font-mono text-[10px] text-[#14213D]/50">
                  {description.length}/200 chars (min 15)
                </span>
              </div>

              {/* Common Issue Template Tags */}
              <div className="flex flex-col gap-1.5 mb-1 bg-[#14213D]/5 border border-[#14213D]/10 p-3 rounded-sm">
                <span className="text-[10px] font-mono text-[#14213D]/60 uppercase tracking-wider font-bold">
                  Click a tag to autofill starter description:
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { name: 'Road Pothole', text: 'There is a deep road pothole that poses a severe safety hazard to passing vehicles.' },
                    { name: 'Broken Light', text: 'The street light at this location is broken, leaving the area in total darkness at night.' },
                    { name: 'Graffiti/Vandalism', text: 'Acts of vandalism and graffiti have defaced public property at this location.' },
                    { name: 'Burst Water Main', text: 'A burst water main is actively flooding the street and sidewalk with heavy water flow.' }
                  ].map((tag) => (
                    <button
                      key={tag.name}
                      type="button"
                      onClick={() => {
                        setDescription(tag.text);
                        setShowValidationWarning(false);
                      }}
                      className="px-2.5 py-1 text-[10px] font-sans border border-[#14213D]/20 bg-white text-[#14213D] hover:border-[#FF6B35] hover:text-[#FF6B35] transition-all cursor-pointer rounded-sm shadow-[1px_1px_0px_0px_#14213D]"
                    >
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value.slice(0, 200));
                  setShowValidationWarning(false);
                }}
                placeholder="Detail the issue visible in the photo (minimum 15 characters)..."
                rows={3}
                className="w-full px-4 py-3 bg-white border border-[#14213D]/25 focus:border-[#FF6B35] focus:ring-0 text-sm font-sans rounded-sm outline-none transition-colors"
                maxLength={200}
                required
              />
            </div>

            {/* Inline warning message above submit button */}
            {showValidationWarning && !isFormValid && (
              <div className="bg-[#FF6B35]/10 border border-[#FF6B35] p-3.5 text-xs font-sans text-[#14213D] rounded-sm flex items-start gap-2.5 animate-fade-in shadow-sm">
                <AlertTriangle className="w-4 h-4 text-[#FF6B35] shrink-0 mt-0.5" />
                <span className="leading-normal">
                  Please add a photo, a short description, and confirm your location before submitting.
                </span>
              </div>
            )}

            {/* Submit Button */}
            <HoverButton
              id="btn-submit-report"
              type="submit"
              className={`mt-4 w-full py-4 font-sans font-bold rounded-[6px] border transition-all flex items-center justify-center gap-2 ${
                isFormValid 
                  ? 'bg-[#FF6B35] text-white border-[#14213D] hover:bg-[#FF6B35]/90 hover:shadow-[2px_2px_0px_#14213D] shadow-hard-amber cursor-pointer' 
                  : 'bg-neutral-300 text-neutral-500 border-neutral-300 shadow-none cursor-not-allowed'
              }`}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  Uploading and broadcasting report...
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 stroke-[2]" />
                  Broadcast Civic Report
                </>
              )}
            </HoverButton>
          </form>
        </div>
      )}
    </div>
  );
}
