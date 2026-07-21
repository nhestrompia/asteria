import type { components } from "./generated/api";

export type CandidateSummary = components["schemas"]["CandidateSummary"];
export type Investigation = components["schemas"]["Investigation"];
export type InvestigationPage = components["schemas"]["InvestigationPage"];
export type EvidenceRecord = components["schemas"]["EvidenceRecord"];
export type Feedback = components["schemas"]["Feedback"];
export type FeedbackJudgment = components["schemas"]["FeedbackJudgment"];

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(payload?.detail ?? `Request failed with status ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  candidates: () => request<CandidateSummary[]>("/api/candidates"),
  investigations: (search = "", status = "") => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (status) params.set("status", status);
    const suffix = params.size ? `?${params.toString()}` : "";
    return request<InvestigationPage>(`/api/investigations${suffix}`);
  },
  investigation: (id: string) => request<Investigation>(`/api/investigations/${encodeURIComponent(id)}`),
  start: (candidateId: string, useLlm: boolean, liveSources = false) => request<Investigation>("/api/investigations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ candidate_id: candidateId, options: { offline: !liveSources, use_llm: useLlm } }),
  }),
  retry: (id: string) => request<Investigation>(`/api/investigations/${encodeURIComponent(id)}/retry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: false }),
  }),
  resolve: (id: string, counterpartId: string) => request<Investigation>(`/api/investigations/${encodeURIComponent(id)}/resolve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ counterpart_id: counterpartId }),
  }),
  feedback: (id: string, targetId: string, judgment: string, note?: string) => request<Feedback>(`/api/investigations/${encodeURIComponent(id)}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_id: targetId, judgment, note: note || null }),
  }),
  feedbackHistory: (id: string) => request<Feedback[]>(`/api/investigations/${encodeURIComponent(id)}/feedback`),
};
