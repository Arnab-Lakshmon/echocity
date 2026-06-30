export type ReportStatus = 'Reported' | 'Verified' | 'Verified - Needs Review' | 'Filed' | 'Escalated' | 'Resolved';

export interface Report {
  id: string;
  photoBase64?: string;
  geoLat: number;
  geoLng: number;
  issueType?: string;
  severity?: 'Low' | 'Medium' | 'High' | 'Critical' | '';
  credibilityScore?: number;
  status: ReportStatus;
  caseId?: string;
  createdAt: string;
  description?: string;
  reasoning?: string;
  credibilityReasoning?: string;
  flaggedForReview?: boolean;
  needsReview?: boolean;
  verifiedAt?: any;
  slaDeadline?: any;
  complaintLetter?: string;
  letterDraftedAt?: any;
  communityWeight?: number;
  escalationLetter?: string;
  escalatedAt?: any;
  isLifeThreateningEmergency?: boolean;
}

export interface Case {
  id: string;
  issueType: string;
  geoLat: number;
  geoLng: number;
  communityWeight: number; // defaults to 1
  status: string;
  complaintLetter: string;
  escalationLetter: string;
  slaDeadline: string;
  createdAt: string;
  lastEscalatedAt: string;
}

export type PageId = 'home' | 'report' | 'dashboard';
