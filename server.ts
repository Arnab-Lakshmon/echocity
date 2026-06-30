import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

dotenv.config();

const app = express();
const PORT = 3000;

// Set up large JSON limit for base64 image uploads
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Initialize GoogleGenAI server-side with User-Agent header for telemetry
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Initialize Firebase Admin SDK server-side
const firebaseApp = initializeApp({
  projectId: "vernal-day-x2t1j",
});
const db = getFirestore(firebaseApp, "ai-studio-echocity-efb4d766-b1d2-4b5c-ae8a-0f0adfd0ca5b");

function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Helper to run Gemini call with 20 seconds timeout and logging
async function callGeminiWithFallbackAndLogging(
  taskName: string,
  primaryModel: string,
  generateFn: (modelName: string) => Promise<any>
): Promise<any> {
  const universalFallback = "gemini-3.1-flash-lite";
  const timeoutMs = 20000; // 20 seconds timeout

  const runWithTimeoutAndLogging = async (modelName: string, isFallback: boolean): Promise<any> => {
    const startTime = Date.now();
    console.log(`[Gemini API] Task: "${taskName}" | Model: "${modelName}" | Status: Started...`);

    let timeoutId: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(`Timeout: Gemini request for task "${taskName}" with model "${modelName}" exceeded 20 seconds`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([
        generateFn(modelName),
        timeoutPromise
      ]);
      if (timeoutId) clearTimeout(timeoutId);

      const latency = Date.now() - startTime;
      console.log(`[Gemini API SUCCESS] Task: "${taskName}" | Model: "${modelName}" | Latency: ${latency}ms | Fallback: ${isFallback}`);
      return result;
    } catch (err: any) {
      if (timeoutId) clearTimeout(timeoutId);
      const latency = Date.now() - startTime;
      console.error(`[Gemini API FAILURE] Task: "${taskName}" | Model: "${modelName}" | Latency: ${latency}ms | Error: ${err.message || err}`);
      throw err;
    }
  };

  try {
    return await runWithTimeoutAndLogging(primaryModel, false);
  } catch (primaryError) {
    if (primaryModel === universalFallback) {
      throw primaryError;
    }
    console.warn(`[Gemini API RETRYING] Task: "${taskName}" failed with "${primaryModel}". Retrying once with fallback: "${universalFallback}"`);
    try {
      return await runWithTimeoutAndLogging(universalFallback, true);
    } catch (fallbackError) {
      console.error(`[Gemini API FINAL FAILURE] Task: "${taskName}" failed completely after fallback.`);
      throw fallbackError;
    }
  }
}

// API Routes
app.post("/api/classify", async (req, res) => {
  const { reportId, description, photoBase64, geoLat, geoLng, locality, communityWeight } = req.body;

  if (!reportId) {
    return res.status(400).json({ error: "reportId is required" });
  }
  if (!description) {
    return res.status(400).json({ error: "Description is required" });
  }

  const parts: any[] = [];
  if (photoBase64) {
    let base64Data = photoBase64;
    let mimeType = "image/jpeg";
    if (photoBase64.startsWith("data:")) {
      const match = photoBase64.match(/^data:([^;]+);base64,(.*)$/);
      if (match) {
        mimeType = match[1];
        base64Data = match[2];
      }
    }
    parts.push({
      inlineData: {
        mimeType: mimeType,
        data: base64Data,
      },
    });
  }

  let classification: any = null;
  let verification: any = null;
  let complaintLetter = "";

  try {
    // 1. Classification
    classification = await callGeminiWithFallbackAndLogging(
      "Classification",
      "gemini-3.1-flash-lite", // Primary model for classification
      async (modelName) => {
        const classificationParts = [...parts, {
          text: `Classify this civic issue. Base your classification PRIMARILY on the description text, using the photo as secondary supporting context only — photos may be unclear, poorly lit, or not fully show the issue, so do not rely on the photo alone.

Classification Criteria for Severity:
- "critical": Immediate danger to human life or safety (e.g. fire, gas leak, exposed live electrical wire, structural collapse risk, anything where someone could be seriously injured or killed if not addressed urgently), OR a major civic failure causing widespread immediate harm (e.g. major water main burst flooding a road actively causing accidents).
- "high": Significant civic issue causing real disruption or moderate risk, but not immediate danger to life (e.g. large pothole on a busy road, broken streetlight in a high-traffic area, sewage overflow).
- "medium": Civic issue causing inconvenience but not urgent (e.g. garbage not collected, minor pothole, flickering streetlight).
- "low": Minor/cosmetic issue (e.g. faded road paint, minor litter).

Return strict JSON only: {issueType: one of [pothole, streetlight, garbage, water_leakage, other], severity: one of [low, medium, high, critical], reasoning: short string under 30 words explaining the classification, isLifeThreateningEmergency: boolean}.\n\nEmergency Detection:\n- Evaluate whether the report describes an immediate, active life-threatening emergency (e.g. an active fire with people present/trapped, building/structural collapse with people inside, violence/crime in progress, active severe medical emergency) as opposed to standard/general civic or infrastructure problems. If so, set isLifeThreateningEmergency to true.\n\nDescription: ${description}`,
        }];
        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts: classificationParts },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                issueType: {
                  type: Type.STRING,
                  description: "one of [pothole, streetlight, garbage, water_leakage, other]",
                },
                severity: {
                  type: Type.STRING,
                  description: "one of [low, medium, high, critical]",
                },
                reasoning: {
                  type: Type.STRING,
                  description: "short string under 30 words explaining the classification",
                },
                isLifeThreateningEmergency: {
                  type: Type.BOOLEAN,
                  description: "true if this describes an active, immediate life-threatening emergency, false otherwise",
                },
              },
              required: ["issueType", "severity", "reasoning", "isLifeThreateningEmergency"],
            },
          },
        });
        const text = response.text;
        if (!text) throw new Error("No text returned from Gemini API during classification");
        return JSON.parse(text);
      }
    );

    // 2. Verification Agent
    verification = await callGeminiWithFallbackAndLogging(
      "Verification Agent",
      "gemini-3-flash", // Primary model for Verification
      async (modelName) => {
        const verificationParts = [...parts, {
          text: `You are the Verification Agent for civic reports. Assess the credibility of this submitted civic report.
We have already classified the report as follows:
- Issue Type: ${classification.issueType}
- Severity: ${classification.severity}
- Classification Reasoning: ${classification.reasoning}

Report details:
- Description: ${description}
- Geo Location: Latitude ${geoLat || "Unknown"}, Longitude ${geoLng || "Unknown"}

Scoring Logic & Weighting Guidelines:
1. Description is the PRIMARY signal (60-70% weight). Judge: Is it specific, consistent, and plausible for a real civic issue? Does it contain concrete details (e.g. location clues, what specifically is wrong, since when)? Vague, generic, or spammy text MUST drag the score down hard regardless of the photo quality.
2. Photo is the SECONDARY signal (30-40% weight). Judge: Does the photo plausibly match the described issue type? If the photo is blurry, low-quality, or ambiguous, do NOT penalize the score for that alone — treat it as low-confidence/neutral on the image portion and lean more heavily on the description weight instead. Only penalize the image signal if it is clearly mismatched, irrelevant, or looks duplicated/stock.
3. Final Score Rules:
   - Score HIGH (70-100) when the description is strong, even if the photo is mediocre, blurry, or ambiguous.
   - Score LOW (0-40) when the description is vague, inconsistent, or spammy, regardless of how good or clear the photo is.

Return strict JSON only:
{
  "credibilityScore": number from 0 to 100,
  "credibilityReasoning": "1-2 sentences explaining the score",
  "flaggedForReview": boolean (true if credibilityScore is below 40)
}`,
        }];
        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts: verificationParts },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                credibilityScore: {
                  type: Type.INTEGER,
                  description: "Credibility score of the report from 0 to 100",
                },
                credibilityReasoning: {
                  type: Type.STRING,
                  description: "1-2 sentences explaining the score",
                },
                flaggedForReview: {
                  type: Type.BOOLEAN,
                  description: "true if credibilityScore is below 40",
                },
              },
              required: ["credibilityScore", "credibilityReasoning", "flaggedForReview"],
            },
          },
        });
        const text = response.text;
        if (!text) throw new Error("No text returned from Verification Agent");
        return JSON.parse(text);
      }
    );

    // 3. Complaint Letter drafting
    const finalLocality = locality || "Unknown Locality";
    const finalCommunityWeight = communityWeight !== undefined ? communityWeight : 1;

    complaintLetter = await callGeminiWithFallbackAndLogging(
      "Letter Drafting",
      "gemini-3-flash", // Primary model for letter drafting
      async (modelName) => {
        const letterPrompt = `You are the Escalation Agent for EchoCity. Draft a formal complaint letter to the relevant municipal authority regarding this civic issue.
Use the following details:
- Issue Type: ${classification.issueType}
- Severity: ${classification.severity}
- Description: ${description}
- Location/Locality Name: ${finalLocality}
- Credibility Score: ${verification.credibilityScore}%
- Number of affected citizens: ${finalCommunityWeight} (always refer to the communityWeight field dynamically as the exact count of citizens affected, e.g., if it's 1, refer to 1 citizen or the reporter, if it's more, refer to that number of affected citizens)

Tone: Firm but respectful, factual, clearly cites the specific civic problem and the urgency based on its severity and location.
Output: Return ONLY the formal complaint letter as plain text. Do not include any conversational intro, outro, markdown block quotes, or extra text. Start directly with the date or recipient address.`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts: [{ text: letterPrompt }] }
        });
        return response.text?.trim() || "";
      }
    );

    // Now, let's write classification, verification, and letter-drafting results to Firestore directly!
    let severityFormatted: "Low" | "Medium" | "High" | "Critical" | "" = "";
    const sevLower = classification.severity.toLowerCase();
    if (sevLower === "low") severityFormatted = "Low";
    else if (sevLower === "medium") severityFormatted = "Medium";
    else if (sevLower === "high") severityFormatted = "High";
    else if (sevLower === "critical") severityFormatted = "Critical";

    let issueTypeFormatted = classification.issueType;
    if (classification.issueType === "pothole") issueTypeFormatted = "Pothole";
    else if (classification.issueType === "streetlight") issueTypeFormatted = "Streetlight";
    else if (classification.issueType === "garbage") issueTypeFormatted = "Garbage";
    else if (classification.issueType === "water_leakage") issueTypeFormatted = "Water Leakage";
    else if (classification.issueType === "other") issueTypeFormatted = "Other";

    const needsReviewVal = verification ? verification.flaggedForReview : false;
    const credibilityScoreVal = verification ? verification.credibilityScore : 50;
    const statusVal = needsReviewVal ? "Verified - Needs Review" : "Verified";

    const verifiedDate = new Date();
    let slaHours = 240;
    if (sevLower === "critical") slaHours = 48;
    else if (sevLower === "high") slaHours = 72;
    else if (sevLower === "medium") slaHours = 120;
    else if (sevLower === "low") slaHours = 240;

    const slaDeadlineDate = new Date(verifiedDate.getTime() + slaHours * 60 * 60 * 1000);

    const reportRef = db.collection("reports").doc(reportId);
    
    // Construct database update fields
    const updatedData: any = {
      issueType: issueTypeFormatted,
      severity: severityFormatted,
      reasoning: classification.reasoning,
      credibilityScore: credibilityScoreVal,
      credibilityReasoning: verification.credibilityReasoning,
      flaggedForReview: verification.flaggedForReview,
      needsReview: needsReviewVal,
      status: statusVal,
      verifiedAt: verifiedDate.toISOString(),
      slaDeadline: slaDeadlineDate.toISOString(),
      isLifeThreateningEmergency: !!classification.isLifeThreateningEmergency,
    };

    if (complaintLetter) {
      updatedData.complaintLetter = complaintLetter;
      updatedData.letterDraftedAt = verifiedDate.toISOString();
    }

    // Direct database write
    await reportRef.update(updatedData);
    console.log(`[Firestore Success] Updated report ${reportId} directly from server-side classification API.`);

    // Perform Auto-grouping server-side!
    try {
      const casesSnap = await db.collection("cases").get();
      const casesList: any[] = [];
      casesSnap.forEach(d => {
        casesList.push({ id: d.id, ...d.data() });
      });

      // Filter cases of same issueType, not resolved, and within 1.5km haversine distance
      const candidateCases = casesList.filter(c => {
        if (c.issueType !== issueTypeFormatted || c.status === "Resolved") {
          return false;
        }
        const dist = haversineDistanceKm(c.geoLat, c.geoLng, geoLat, geoLng);
        return dist <= 1.5;
      });

      // Sort candidate cases closest first
      candidateCases.sort((a, b) => {
        const distA = haversineDistanceKm(a.geoLat, a.geoLng, geoLat, geoLng);
        const distB = haversineDistanceKm(b.geoLat, b.geoLng, geoLat, geoLng);
        return distA - distB;
      });

      let mergedCaseId: string | null = null;

      for (const candidate of candidateCases) {
        // Fetch reports for this candidate case to compare descriptions
        const reportsSnap = await db.collection("reports").where("caseId", "==", candidate.id).get();
        const caseReports: any[] = [];
        reportsSnap.forEach(d => {
          caseReports.push({ id: d.id, ...d.data() });
        });

        // Sort by createdAt ascending to find the oldest/representative report
        const getSafeTime = (val: any) => {
          if (!val) return 0;
          if (typeof val.toDate === "function") return val.toDate().getTime();
          if (val.seconds !== undefined) return val.seconds * 1000;
          const parsed = new Date(val).getTime();
          return isNaN(parsed) ? 0 : parsed;
        };
        caseReports.sort((a, b) => getSafeTime(a.createdAt) - getSafeTime(b.createdAt));

        const repReport = caseReports[0];
        if (!repReport) continue;

        try {
          // Gemini duplicate check
          const duplicateCheck = await callGeminiWithFallbackAndLogging(
            "Duplicate Case Check",
            "gemini-3-flash",
            async (modelName) => {
              const response = await ai.models.generateContent({
                model: modelName,
                contents: {
                  parts: [{
                    text: `Compare these two civic reports. Determine if they are reporting the EXACT same local infrastructure issue (e.g., the same physical pothole, the same broken streetlight, the same pile of uncollected garbage) or if they describe distinct issues, even if they are in a similar area.

New Report Description: "${description}"
Representative Existing Report Description: "${repReport.description || ""}"

Return strict JSON only:
{
  "isSameIssue": boolean,
  "confidenceReasoning": "string under 30 words explaining the decision"
}`
                  }]
                },
                config: {
                  responseMimeType: "application/json",
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      isSameIssue: {
                        type: Type.BOOLEAN,
                        description: "true if they are reporting the exact same physical issue/hazard, false otherwise",
                      },
                      confidenceReasoning: {
                        type: Type.STRING,
                        description: "short reasoning under 30 words",
                      },
                    },
                    required: ["isSameIssue", "confidenceReasoning"],
                  },
                },
              });
              const text = response.text;
              if (!text) throw new Error("No response from Gemini during duplicate check");
              return JSON.parse(text);
            }
          );

          if (duplicateCheck.isSameIssue) {
            mergedCaseId = candidate.id;
            console.log(`[Firestore AutoGroup] Gemini confirmed merge with case: ${candidate.id}. Reasoning: ${duplicateCheck.confidenceReasoning}`);
            break;
          } else {
            console.log(`[Firestore AutoGroup] Gemini rejected merge with case: ${candidate.id}. Reasoning: ${duplicateCheck.confidenceReasoning}`);
          }
        } catch (geminiError) {
          console.error(`[Firestore AutoGroup] Gemini duplicate check failed for case ${candidate.id}:`, geminiError);
        }
      }

      if (mergedCaseId) {
        console.log(`[Firestore AutoGroup] Merging report ${reportId} into existing case: ${mergedCaseId}`);
        await db.collection("reports").doc(reportId).update({ caseId: mergedCaseId });
        const caseDocRef = db.collection("cases").doc(mergedCaseId);
        const caseDocSnap = await caseDocRef.get();
        let updatedWeight = 1;
        if (caseDocSnap.exists) {
          const caseData = caseDocSnap.data();
          updatedWeight = (caseData?.communityWeight || 1) + 1;
        }
        await caseDocRef.update({ communityWeight: updatedWeight });
      } else {
        console.log(`[Firestore AutoGroup] Creating new case...`);
        const caseId = `case-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const timestampStr = new Date().toISOString();
        const newCase = {
          id: caseId,
          issueType: issueTypeFormatted,
          geoLat: geoLat,
          geoLng: geoLng,
          communityWeight: 1,
          status: "Open",
          complaintLetter: complaintLetter || "",
          escalationLetter: "",
          slaDeadline: slaDeadlineDate.toISOString(),
          createdAt: timestampStr,
          lastEscalatedAt: timestampStr
        };
        await db.collection("cases").doc(caseId).set(newCase);
        await db.collection("reports").doc(reportId).update({ caseId: caseId });
        console.log(`[Firestore AutoGroup] Created new case: ${caseId}`);
      }
    } catch (groupError) {
      console.error("[Firestore AutoGroup Error] Failed auto-grouping server-side:", groupError);
    }

    return res.json({
      success: true,
      classification,
      verification,
      complaintLetter
    });

  } catch (error: any) {
    console.error("Gemini pipeline failed:", error);

    // Fallback status setting if anything failed
    try {
      const reportRef = db.collection("reports").doc(reportId);
      await reportRef.update({
        status: "Processing - retrying shortly"
      });
      console.log(`[Firestore Status Reset] Reset report ${reportId} status to "Processing - retrying shortly" due to pipeline failure.`);
    } catch (dbErr) {
      console.error("[Firestore Status Reset Error] Failed updating status to retry:", dbErr);
    }

    return res.status(500).json({ error: error.message || "Classification/Verification failed" });
  }
});

app.post("/api/escalate", async (req, res) => {
  try {
    const { 
      description, 
      issueType, 
      severity, 
      locality, 
      credibilityScore, 
      communityWeight, 
      slaDeadline,
      reportId,
      caseId
    } = req.body;

    const finalLocality = locality || "Unknown Locality";
    const finalCommunityWeight = communityWeight !== undefined ? communityWeight : 1;
    const finalCredibility = credibilityScore !== undefined ? credibilityScore : 75;
    const finalSeverity = severity || "Medium";
    const finalIssueType = issueType || "Civic Issue";
    const finalDescription = description || "Unresolved civic hazard";

    const escalationPrompt = `You are the Escalation Agent for EchoCity. Draft a firmer-tone formal escalation complaint letter to the relevant municipal authority regarding this civic issue, because the SLA deadline of ${slaDeadline} has passed without any resolution.
Use the following details:
- Issue Type: ${finalIssueType}
- Severity: ${finalSeverity}
- Description: ${finalDescription}
- Location/Locality Name: ${finalLocality}
- Credibility Score: ${finalCredibility}%
- Number of affected citizens: ${finalCommunityWeight} (always refer to the communityWeight field dynamically as the exact count of citizens affected, e.g., if it's 1, refer to 1 citizen or the reporter, if it's more, refer to that number of affected citizens)

Tone: Firmer, more direct, and urgent, but professional. Explicitly reference that the SLA deadline (${slaDeadline}) has passed without resolution, and request immediate, high-priority municipal action.
Output: Return ONLY the formal escalation letter as plain text. Do not include any conversational intro, outro, markdown block quotes, or extra text. Start directly with the date or recipient address.`;

    const escalationLetter = await callGeminiWithFallbackAndLogging(
      "Escalation Letter",
      "gemini-3-flash", // Primary model for escalation letter
      async (modelName) => {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts: [{ text: escalationPrompt }] }
        });
        return response.text?.trim() || "";
      }
    );

    // Save escalation details to Firestore server-side using Admin SDK (bypasses security rules)
    if (reportId) {
      await db.collection("reports").doc(reportId).update({
        escalationLetter: escalationLetter,
        escalatedAt: new Date().toISOString(),
        status: "Escalated"
      });
      console.log(`[Firestore Success] Escalated report ${reportId} via server-side Admin SDK.`);
    }

    if (caseId) {
      await db.collection("cases").doc(caseId).update({
        escalationLetter: escalationLetter,
        lastEscalatedAt: new Date().toISOString(),
        status: "Escalated to Municipal Management"
      });
      console.log(`[Firestore Success] Escalated case ${caseId} via server-side Admin SDK.`);
    }

    return res.json({ 
      success: true, 
      escalationLetter: escalationLetter
    });
  } catch (error: any) {
    console.error("Gemini escalation letter drafting failed:", error);
    return res.status(500).json({ error: error.message || "Escalation drafting failed" });
  }
});


app.post("/api/resolve", async (req, res) => {
  try {
    const { reportId, caseId } = req.body;
    
    if (reportId) {
      await db.collection("reports").doc(reportId).update({
        status: "Resolved"
      });
      console.log(`[Firestore Success] Resolved report ${reportId} via server-side Admin SDK.`);
      return res.json({ success: true });
    }
    
    if (caseId) {
      await db.collection("cases").doc(caseId).update({
        status: "Resolved"
      });
      console.log(`[Firestore Success] Resolved case ${caseId} via server-side Admin SDK.`);
      
      // Also update all associated reports to Resolved
      const reportsSnap = await db.collection("reports").where("caseId", "==", caseId).get();
      const batch = db.batch();
      reportsSnap.forEach(doc => {
        batch.update(doc.ref, { status: "Resolved" });
      });
      await batch.commit();
      console.log(`[Firestore Success] Resolved all associated reports for case ${caseId} via batch.`);
      
      return res.json({ success: true });
    }
    
    return res.status(400).json({ error: "Either reportId or caseId is required" });
  } catch (error: any) {
    console.error("Resolve endpoint failed:", error);
    return res.status(500).json({ error: error.message || "Resolution failed" });
  }
});

// Vite / static file serving middleware setup
async function setupVite() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

setupVite();
