import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import TakeExam from "../pages/student/TakeExam";

const payload = {
  id: "a1", exam: { id: "e1", title: "آزمون نمونه" }, status: "in_progress", started_at: "2026-12-05T10:00:00Z",
  expires_at: "2026-12-05T10:30:00Z", remaining_seconds: 1800, result: { results_available: false, submitted_at: null },
  questions: [{ id: "q1", type: "mcq", text: "۲+۲ چند می‌شود؟", points: "2.00", choices: [{ id: "c1", text: "۳" }, { id: "c2", text: "۴" }] }],
  answers: {},
};

test("renders the question, choices and a server-driven countdown", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/student/attempts/a1"]}>
        <Routes><Route path="/student/attempts/:id" element={<TakeExam />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("۲+۲ چند می‌شود؟")).toBeTruthy();
  expect(screen.getByLabelText("۴")).toBeTruthy();
  expect(screen.getByText("۳۰:۰۰")).toBeTruthy();
});
