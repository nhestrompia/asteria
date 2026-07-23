import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IndexPage } from "./IndexPage";

const candidate = {
  source_id: "ZTF23demo001",
  ra_deg: 150.116321,
  dec_deg: 2.20583,
  observed_at: "2023-07-12T22:14:00Z",
  anomaly_score: 0.982,
  fixture_name: "ZTF23demo001.json",
};

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <IndexPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("investigation index", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("launches a cached candidate from the work queue", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([candidate]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], total: 0, page: 1, page_size: 25 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "investigation:1" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("heading", { name: "General findings" })).toBeVisible();
    expect(await screen.findByRole("cell", { name: /ztf23demo001/i })).toBeVisible();
    expect(screen.getByText("Verdict breakdown")).toBeVisible();
    expect(screen.getByText("Notes on verdicts")).toBeVisible();
    expect(screen.getByText("Run settings")).toBeVisible();
    await user.keyboard("/");
    expect(screen.getByRole("textbox", { name: /search candidates/i })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: /investigate ztf23demo001/i }));

    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/investigations",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
