import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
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
  const feedback = {
    id: "feedback:1",
    investigation_id: investigation.id,
    target_id: "counterpart:a",
    judgment: "support",
    reviewer: "local",
    created_at: "2023-01-01T00:01:00Z",
  };
  const fetchMock = vi.fn().mockImplementation((_input: string | URL | Request, init?: RequestInit) => (
    init?.method === "POST"
      ? Promise.resolve(new Response(JSON.stringify(feedback), { status: 200 }))
      : Promise.resolve(new Response(JSON.stringify(
          String(_input).endsWith("/feedback") ? [] : investigation,
        ), { status: 200 }))
  ));
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/investigations/investigation:1"]}>
        <Routes><Route path="/investigations/:id" element={<DossierPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("img", { name: /finder chart centered on ztf23demo001/i })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Finder chart" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Light curve" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Evidence ledger" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Related literature" })).toBeVisible();
  const findings = document.querySelector("#findings");
  expect(findings).not.toBeNull();
  await user.click(within(findings as HTMLElement).getByRole("button", { name: /open evidence candidate coordinates/i }));
  expect(screen.getByRole("heading", { name: "Candidate coordinates" })).toBeVisible();
  expect(screen.getByText("Fink fixture")).toBeVisible();
  expect(screen.getByText("2023-01-01 00:00:00 UTC")).toBeVisible();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("heading", { name: "Candidate coordinates" })).not.toBeInTheDocument();

  const counterpartRow = document.querySelector(".counterpart-table tbody tr");
  expect(counterpartRow).not.toBeNull();
  const support = within(counterpartRow as HTMLElement).getByRole("button", { name: "Support" });
  await user.click(support);
  expect(support).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByRole("status")).toHaveTextContent("Gaia DR3 1 marked Support");
});
