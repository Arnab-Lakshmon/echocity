import { 
  collection, 
  getDocs, 
  setDoc, 
  doc, 
  addDoc, 
  query, 
  orderBy, 
  Timestamp,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../firebase';
import { Report, Case, ReportStatus } from '../types';

// Helper to resize image client-side to max 800px width and compress to JPEG 0.6 quality, returning a Base64 string
export async function uploadReportPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Resize if width exceeds 800px
        const maxWidth = 800;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not get 2D canvas context'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        // Compress to JPEG with 0.6 quality (ensures size stays well under 700KB)
        const base64String = canvas.toDataURL('image/jpeg', 0.6);
        resolve(base64String);
      };
      img.onerror = (err) => {
        reject(new Error('Failed to load image element: ' + String(err)));
      };
      img.src = e.target?.result as string;
    };
    reader.onerror = (err) => {
      reject(new Error('Failed to read file as DataURL: ' + String(err)));
    };
    reader.readAsDataURL(file);
  });
}

// Mock/Seed Data (obsolete/unused since automatic seeding was disabled, updated to match Report interface type safety)
const SEED_REPORTS: Report[] = [
  {
    id: "rep-001",
    photoBase64: "",
    geoLat: 37.7749,
    geoLng: -122.4194,
    issueType: "Structural Road Damage",
    severity: "High",
    credibilityScore: 92,
    status: "Verified",
    caseId: "case-001",
    createdAt: "2026-06-25T10:30:00Z"
  },
  {
    id: "rep-002",
    photoBase64: "",
    geoLat: 37.7833,
    geoLng: -122.4167,
    issueType: "Broken Streetlight",
    severity: "Medium",
    credibilityScore: 85,
    status: "Reported",
    caseId: "case-002",
    createdAt: "2026-06-26T02:15:00Z"
  },
  {
    id: "rep-003",
    photoBase64: "",
    geoLat: 37.7599,
    geoLng: -122.4367,
    issueType: "Vandalism & Graffiti",
    severity: "Low",
    credibilityScore: 78,
    status: "Resolved",
    caseId: "case-003",
    createdAt: "2026-06-23T14:20:00Z"
  },
  {
    id: "rep-004",
    photoBase64: "",
    geoLat: 37.7699,
    geoLng: -122.4467,
    issueType: "Water Main Burst",
    severity: "Critical",
    credibilityScore: 99,
    status: "Escalated",
    caseId: "case-004",
    createdAt: "2026-06-26T04:00:00Z"
  }
];

const SEED_CASES: Case[] = [
  {
    id: "case-001",
    issueType: "Structural Road Damage",
    geoLat: 37.7749,
    geoLng: -122.4194,
    communityWeight: 5,
    status: "Verified & Grouped",
    complaintLetter: "Dear Public Works Director,\n\nWe are writing to alert you regarding a significant hazard on Elmwood Avenue (Coordinates: 37.7749, -122.4194). Over five distinct citizen reports have highlighted severe structural road degradation and multiple hazardous potholes. This is posing a serious risk to bicycle and vehicle traffic.\n\nPlease address this within standard SLA frameworks.\n\nSincerely,\nEchoCity Civic Agent",
    escalationLetter: "URGENT ESCALATION: To the Office of District Supervisor,\n\nThis is a critical escalation regarding the unresolved structural road hazard at Elmwood Avenue. Despite verification on June 25th, active repair workflows have not yet commenced. We request direct intervention.\n\nEchoCity Civic Escalation Bot",
    slaDeadline: "2026-07-02T10:30:00Z",
    createdAt: "2026-06-25T11:00:00Z",
    lastEscalatedAt: "2026-06-26T01:00:00Z"
  },
  {
    id: "case-002",
    issueType: "Broken Streetlight",
    geoLat: 37.7833,
    geoLng: -122.4167,
    communityWeight: 2,
    status: "Filed with Utility Provider",
    complaintLetter: "Dear Grid Operations Manager,\n\nA cluster of reports indicates multiple streetlights are completely non-operational near 14th St and Mission (37.7833, -122.4167). The area is currently in pitch darkness, presenting a pedestrian safety hazard.\n\nSincerely,\nEchoCity Civic Agent",
    escalationLetter: "",
    slaDeadline: "2026-07-05T02:15:00Z",
    createdAt: "2026-06-26T03:00:00Z",
    lastEscalatedAt: ""
  },
  {
    id: "case-003",
    issueType: "Vandalism & Graffiti",
    geoLat: 37.7599,
    geoLng: -122.4367,
    communityWeight: 1,
    status: "Resolved",
    complaintLetter: "Dear Community Beautification Dept,\n\nA report of extensive graffiti on the retaining wall near 24th Street has been received. Please dispatch paint crews to clean this up.\n\nSincerely,\nEchoCity Civic Agent",
    escalationLetter: "",
    slaDeadline: "2026-06-30T14:20:00Z",
    createdAt: "2026-06-23T15:00:00Z",
    lastEscalatedAt: ""
  },
  {
    id: "case-004",
    issueType: "Water Main Burst",
    geoLat: 37.7699,
    geoLng: -122.4467,
    communityWeight: 12,
    status: "Escalated to Municipal Management",
    complaintLetter: "Dear Water Utility Lead,\n\nA severe water main rupture is flooding the roadway on 24th Ave (37.7699, -122.4467). Immediate shutoff and repair is required.\n\nSincerely,\nEchoCity Water Monitor",
    escalationLetter: "CRITICAL ESCALATION: To the Mayor's Emergency Service Council,\n\nWater flow remains uncontrolled on 24th Ave. Community impact is severe, risking structural damage to nearby foundations. Level 3 priority response requested.\n\nEchoCity Civic Agent",
    slaDeadline: "2026-06-26T12:00:00Z",
    createdAt: "2026-06-26T04:10:00Z",
    lastEscalatedAt: "2026-06-26T04:25:00Z"
  }
];

// Helper to save data to localStorage as a robust local fallback
const getLocalReports = (): Report[] => {
  const data = localStorage.getItem('echocity_local_reports');
  return data ? JSON.parse(data) : [];
};

const saveLocalReports = (reports: Report[]) => {
  localStorage.setItem('echocity_local_reports', JSON.stringify(reports));
};

const getLocalCases = (): Case[] => {
  const data = localStorage.getItem('echocity_local_cases');
  return data ? JSON.parse(data) : [];
};

const saveLocalCases = (cases: Case[]) => {
  localStorage.setItem('echocity_local_cases', JSON.stringify(cases));
};

// Seed Firestore or LocalStorage
export async function seedDatabaseIfEmpty(): Promise<boolean> {
  // Purge any lingering mock/seeded data from localStorage to ensure only real user reports show
  try {
    const mockReportIds = ['rep-001', 'rep-002', 'rep-003', 'rep-004'];
    const localReps = getLocalReports();
    const filteredReps = localReps.filter(r => !mockReportIds.includes(r.id));
    if (filteredReps.length !== localReps.length) {
      saveLocalReports(filteredReps);
    }

    const mockCaseIds = ['case-001', 'case-002', 'case-003', 'case-004'];
    const localCases = getLocalCases();
    const filteredCases = localCases.filter(c => !mockCaseIds.includes(c.id));
    if (filteredCases.length !== localCases.length) {
      saveLocalCases(filteredCases);
    }
  } catch (e) {
    console.warn('Failed to clear old mock seed data from local storage', e);
  }

  // Auto-generation of mock/seed data is disabled. Only real user reports allowed.
  return false;
}

// Helper to map Firestore report document to frontend Report format
export function mapFirestoreReport(docId: string, data: any): Report {
  const report: any = {
    id: docId,
    ...data,
  };
  
  if (data.location && typeof data.location === 'object') {
    report.geoLat = data.location.lat;
    report.geoLng = data.location.lng;
  }
  
  if (data.photo !== undefined) {
    report.photoBase64 = data.photo;
  }
  
  if (data.createdAt) {
    if (typeof data.createdAt.toDate === 'function') {
      report.createdAt = data.createdAt.toDate().toISOString();
    } else if (data.createdAt.seconds !== undefined) {
      report.createdAt = new Date(data.createdAt.seconds * 1000).toISOString();
    }
  }

  return report as Report;
}

// Fetch all reports
export async function getReports(): Promise<Report[]> {
  try {
    const reportCol = collection(db, 'reports');
    const reportSnap = await getDocs(reportCol);
    if (reportSnap.empty) {
      return getLocalReports();
    }
    const reports: Report[] = [];
    reportSnap.forEach(doc => {
      reports.push(mapFirestoreReport(doc.id, doc.data()));
    });
    // Sort by date descending
    return reports.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.warn('Firestore fetch reports failed, using local storage.', error);
    const local = getLocalReports();
    return local.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

// Fetch all cases
export async function getCases(): Promise<Case[]> {
  try {
    const caseCol = collection(db, 'cases');
    const caseSnap = await getDocs(caseCol);
    if (caseSnap.empty) {
      return getLocalCases();
    }
    const cases: Case[] = [];
    caseSnap.forEach(doc => {
      cases.push({ id: doc.id, ...doc.data() } as Case);
    });
    return cases.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    console.warn('Firestore fetch cases failed, using local storage.', error);
    const local = getLocalCases();
    return local.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

// Save a new report
export async function createReport(reportData: Omit<Report, 'id' | 'createdAt' | 'status' | 'credibilityScore'>): Promise<Report> {
  const id = `rep-${Math.floor(100000 + Math.random() * 900000)}`;
  const timestamp = new Date().toISOString();
  
  const newReport: Report = {
    ...reportData,
    id,
    status: 'Reported',
    createdAt: timestamp
  };

  try {
    const firestoreData = {
      description: reportData.description || '',
      photo: reportData.photoBase64 || '',
      location: {
        lat: reportData.geoLat,
        lng: reportData.geoLng
      },
      status: 'Reported',
      createdAt: serverTimestamp()
    };
    await setDoc(doc(db, 'reports', id), firestoreData);
    console.log('Saved report to Firestore:', id);
  } catch (error) {
    console.warn('Failed saving report to Firestore, using LocalStorage:', error);
  }

  // Always save locally as well
  const local = getLocalReports();
  local.unshift(newReport);
  saveLocalReports(local);

  return newReport;
}

// Update a report's classification details, save to Firestore and LocalStorage, and perform auto-grouping
export async function updateReportClassification(
  reportId: string, 
  classification: { issueType: string; severity: string; reasoning: string },
  verification?: { credibilityScore: number; credibilityReasoning: string; flaggedForReview: boolean },
  complaintLetter?: string
): Promise<Report | null> {
  const localReps = getLocalReports();
  const repIndex = localReps.findIndex(r => r.id === reportId);
  if (repIndex === -1) {
    console.warn('Report not found in local storage:', reportId);
    return null;
  }

  // Map low/medium/high to Low/Medium/High to fit strict Report severity schema if needed
  let severityFormatted: 'Low' | 'Medium' | 'High' | 'Critical' | '' = '';
  const sevLower = classification.severity.toLowerCase();
  if (sevLower === 'low') severityFormatted = 'Low';
  else if (sevLower === 'medium') severityFormatted = 'Medium';
  else if (sevLower === 'high') severityFormatted = 'High';
  else if (sevLower === 'critical') severityFormatted = 'Critical';

  // Format issueType to be human readable
  let issueTypeFormatted = classification.issueType;
  if (classification.issueType === 'pothole') issueTypeFormatted = 'Pothole';
  else if (classification.issueType === 'streetlight') issueTypeFormatted = 'Streetlight';
  else if (classification.issueType === 'garbage') issueTypeFormatted = 'Garbage';
  else if (classification.issueType === 'water_leakage') issueTypeFormatted = 'Water Leakage';
  else if (classification.issueType === 'other') issueTypeFormatted = 'Other';

  const needsReviewVal = verification ? verification.flaggedForReview : false;
  const credibilityScoreVal = verification ? verification.credibilityScore : 50;
  const statusVal: ReportStatus = needsReviewVal ? 'Verified - Needs Review' : 'Verified';

  // Determine SLA deadline:
  // - severity "critical" → 48 hours
  // - severity "high" → 72 hours
  // - severity "medium" → 120 hours
  // - severity "low" → 240 hours
  const verifiedDate = new Date();
  let slaHours = 240;
  if (sevLower === 'critical') slaHours = 48;
  else if (sevLower === 'high') slaHours = 72;
  else if (sevLower === 'medium') slaHours = 120;
  else if (sevLower === 'low') slaHours = 240;

  const slaDeadlineDate = new Date(verifiedDate.getTime() + slaHours * 60 * 60 * 1000);

  const updatedReport: Report = {
    ...localReps[repIndex],
    issueType: issueTypeFormatted,
    severity: severityFormatted,
    reasoning: classification.reasoning,
    credibilityScore: credibilityScoreVal,
    credibilityReasoning: verification ? verification.credibilityReasoning : undefined,
    flaggedForReview: verification ? verification.flaggedForReview : undefined,
    needsReview: needsReviewVal,
    status: statusVal,
    verifiedAt: verifiedDate.toISOString(),
    slaDeadline: slaDeadlineDate.toISOString(),
    complaintLetter: complaintLetter || undefined,
    letterDraftedAt: complaintLetter ? verifiedDate.toISOString() : undefined
  };

  localReps[repIndex] = updatedReport;
  saveLocalReports(localReps);

  try {
    await setDoc(doc(db, 'reports', reportId), {
      ...updatedReport,
      verifiedAt: serverTimestamp(),
      slaDeadline: Timestamp.fromDate(slaDeadlineDate),
      letterDraftedAt: complaintLetter ? serverTimestamp() : null
    });
    console.log('Updated report in Firestore:', reportId);
  } catch (error) {
    console.warn('Failed to update report in Firestore:', error);
  }

  return updatedReport;
}

// Check if a report's SLA has expired and trigger Gemini to draft an escalation letter
export async function escalateReportIfNeeded(report: Report): Promise<Report | null> {
  if (report.status === 'Resolved') {
    return null;
  }

  if (!report.slaDeadline) {
    return null;
  }

  // If already has escalationLetter, skip
  if (report.escalationLetter) {
    return null;
  }

  // Check if past deadline
  const deadlineDate = new Date(report.slaDeadline.toDate ? report.slaDeadline.toDate() : report.slaDeadline);
  const now = new Date();
  if (now <= deadlineDate) {
    return null;
  }

  console.log('SLA Deadline has passed for report', report.id, '. Triggering escalation agent...');

  try {
    const response = await fetch('/api/escalate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        reportId: report.id, // Let the backend do the write with Admin SDK
        description: report.description || 'Unresolved civic hazard',
        issueType: report.issueType,
        severity: report.severity,
        locality: 'District area near coordinates: ' + report.geoLat.toFixed(5) + '°N, ' + report.geoLng.toFixed(5) + '°E',
        credibilityScore: report.credibilityScore,
        communityWeight: report.communityWeight || 1,
        slaDeadline: deadlineDate.toLocaleString()
      })
    });

    if (!response.ok) {
      throw new Error(`Escalation drafting failed with status ${response.status}`);
    }

    const data = await response.json();
    if (!data.success || !data.escalationLetter) {
      throw new Error('No escalation letter returned');
    }

    // Update report
    const updatedReport: Report = {
      ...report,
      escalationLetter: data.escalationLetter,
      escalatedAt: now.toISOString(),
      status: 'Escalated'
    };

    // Update local storage
    const localReps = getLocalReports().map(r => r.id === report.id ? updatedReport : r);
    saveLocalReports(localReps);

    return updatedReport;
  } catch (error) {
    console.error('Error escalating report:', error);
    return null;
  }
}

// Check if a case's SLA has expired and trigger Gemini to draft an escalation letter
export async function escalateCaseIfNeeded(cs: Case, caseReports: Report[]): Promise<Case | null> {
  if (cs.status === 'Resolved' || cs.status.includes('Resolved')) {
    return null;
  }

  if (!cs.slaDeadline) {
    return null;
  }

  // If already has escalationLetter, skip
  if (cs.escalationLetter) {
    return null;
  }

  // Check if past deadline
  const deadlineDate = new Date(cs.slaDeadline);
  const now = new Date();
  if (now <= deadlineDate) {
    return null;
  }

  console.log('SLA Deadline has passed for case', cs.id, '. Triggering escalation agent...');

  try {
    // Get details from first report or aggregate
    const mainReport = caseReports.find(r => r.caseId === cs.id) || caseReports[0];
    const desc = mainReport ? mainReport.description : 'Unresolved case cluster';
    const credibility = mainReport ? mainReport.credibilityScore : 75;

    const response = await fetch('/api/escalate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        caseId: cs.id, // Let the backend do the write with Admin SDK
        description: desc,
        issueType: cs.issueType,
        severity: mainReport?.severity || 'High',
        locality: 'District area near coordinates: ' + cs.geoLat.toFixed(5) + '°N, ' + cs.geoLng.toFixed(5) + '°E',
        credibilityScore: credibility,
        communityWeight: cs.communityWeight || 1,
        slaDeadline: deadlineDate.toLocaleString()
      })
    });

    if (!response.ok) {
      throw new Error(`Escalation drafting failed with status ${response.status}`);
    }

    const data = await response.json();
    if (!data.success || !data.escalationLetter) {
      throw new Error('No escalation letter returned');
    }

    // Update case
    const updatedCase: Case = {
      ...cs,
      escalationLetter: data.escalationLetter,
      lastEscalatedAt: now.toISOString(),
      status: 'Escalated to Municipal Management'
    };

    // Update local storage
    const localCases = getLocalCases().map(c => c.id === cs.id ? updatedCase : c);
    saveLocalCases(localCases);

    return updatedCase;
  } catch (error) {
    console.error('Error escalating case:', error);
    return null;
  }
}

export async function resolveReport(reportId: string, currentReport?: Report): Promise<Report | null> {
  const localReps = getLocalReports();
  const repIndex = localReps.findIndex(r => r.id === reportId);

  let baseReport = currentReport;
  if (repIndex !== -1) {
    baseReport = localReps[repIndex];
  }

  if (!baseReport) {
    console.warn(`[resolveReport] Report ${reportId} not found in local storage and no currentReport provided.`);
    baseReport = {
      id: reportId,
      title: 'Civic Report',
      description: 'Report resolved by municipal authority',
      photoUrl: '',
      status: 'Reported',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      locality: 'Unknown Locality',
      issueType: 'Other',
      severity: 'Medium',
      geoLat: 0,
      geoLng: 0,
      credibilityScore: 70,
      communityWeight: 1
    } as any;
  }

  const updatedReport: Report = {
    ...baseReport,
    status: 'Resolved'
  };

  if (repIndex !== -1) {
    localReps[repIndex] = updatedReport;
  } else {
    localReps.push(updatedReport);
  }
  saveLocalReports(localReps);

  try {
    const response = await fetch('/api/resolve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ reportId })
    });
    if (!response.ok) {
      throw new Error('Failed to resolve report on backend');
    }
    console.log('Marked report as Resolved via backend API:', reportId);
  } catch (error) {
    console.warn('Failed to resolve report via backend:', error);
  }

  return updatedReport;
}

export async function resolveCase(caseId: string, currentCase?: Case): Promise<Case | null> {
  const localCases = getLocalCases();
  const caseIndex = localCases.findIndex(c => c.id === caseId);

  let baseCase = currentCase;
  if (caseIndex !== -1) {
    baseCase = localCases[caseIndex];
  }

  if (!baseCase) {
    console.warn(`[resolveCase] Case ${caseId} not found in local storage and no currentCase provided.`);
    baseCase = {
      id: caseId,
      issueType: 'Other',
      geoLat: 0,
      geoLng: 0,
      communityWeight: 1,
      severity: 'Medium',
      status: 'Reported',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      title: 'Civic Case',
      description: 'Civic case resolved by municipal authority'
    } as any;
  }

  const updatedCase: Case = {
    ...baseCase,
    status: 'Resolved'
  };

  if (caseIndex !== -1) {
    localCases[caseIndex] = updatedCase;
  } else {
    localCases.push(updatedCase);
  }
  saveLocalCases(localCases);

  // Also set all associated reports to Resolved
  const localReps = getLocalReports();
  for (let i = 0; i < localReps.length; i++) {
    if (localReps[i].caseId === caseId) {
      localReps[i].status = 'Resolved';
    }
  }
  saveLocalReports(localReps);

  try {
    const response = await fetch('/api/resolve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ caseId })
    });
    if (!response.ok) {
      throw new Error('Failed to resolve case on backend');
    }
    console.log('Marked case as Resolved via backend API:', caseId);
  } catch (error) {
    console.warn('Failed to resolve case via backend:', error);
  }

  return updatedCase;
}



