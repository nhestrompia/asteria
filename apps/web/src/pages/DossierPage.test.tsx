import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { DossierPage } from "./DossierPage";

const investigation = {
  id: "investigation:1",
  candidate_id: "ZTF23demo001",
  status: "complete",
  revision: 1,
  created_at: "2023-01-01T00:00:00Z",
  updated_at: "2023-01-01T00:00:01Z",
  options: { offline: true, refresh: false, use_llm: false },
  candidate: { id: "fink:ZTF23demo001", source_id: "ZTF23demo001", ra_deg: 150, dec_deg: 2, observed_at: "2023-01-01T00:00:00Z", classifications: [], photometry: {}, metadata: {} },
  stages: [], findings: [], papers: [], source_failures: [], artifacts: [],
  resolution: { status: "selected", selected_id: "counterpart:a", human_selected: false, matches: [{ id: "counterpart:a", identifier: "Gaia DR3 1", catalogs: ["Gaia DR3"], ra_deg: 150.0002, dec_deg: 2.0001, propagated_ra_deg: 150.0002, propagated_dec_deg: 2.0001, separation_arcsec: 0.8, acceptance_radius_arcsec: 2, classification: "star", viable: true }] },
  evidence: [{ id: "evidence:fink:ZTF23demo001", kind: "candidate", source: "Fink fixture", title: "Candidate coordinates", value: { ra_deg: 150 }, retrieved_at: "2023-01-01T00:00:00Z", related_claims: [] }],
  dossier: { generation_mode: "deterministic", generation_metadata: {}, open_questions: [], suggested_followup: [], summary: [{ id: "claim:1", text: "The candidate position is recorded.", evidence_refs: ["evidence:fink:ZTF23demo001"] }] },
};

afterEach(() => vi.unstubAllGlobals());

it("opens cited evidence without leaving the dossier", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(investigation), { status: 200 })));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/investigations/investigation:1"]}>
        <Routes><Route path="/investigations/:id" element={<DossierPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("img", { name: /counterpart field centered on ztf23demo001/i })).toBeVisible();
  expect(screen.getByText("Observation plate")).toBeVisible();
  expect(screen.getByText("Catalog evidence", { selector: "summary *" })).toBeVisible();
  await userEvent.click(await screen.findByRole("button", { name: /open evidence candidate coordinates/i }));
  expect(screen.getByRole("heading", { name: "Candidate coordinates" })).toBeVisible();
  expect(screen.getByText("Fink fixture")).toBeVisible();
});
