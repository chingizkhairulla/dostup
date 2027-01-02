import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

const { invokeApi } = vi.hoisted(() => ({ invokeApi: vi.fn() }));
vi.mock("@/lib/sessionApi", () => ({ invokeApi, creatorCreds: () => ({}) }));

import { useApplications } from "./CreatorApplications";

it("does not show one seller's applications to another", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  localStorage.setItem("profile_id", "seller-a");
  invokeApi.mockResolvedValueOnce({ applications: [{ id: "first" }] });
  const first = renderHook(() => useApplications(), { wrapper });
  await waitFor(() => expect(first.result.current.data).toBeTruthy());
  first.unmount();

  localStorage.setItem("profile_id", "seller-b");
  invokeApi.mockReturnValueOnce(new Promise(() => undefined));
  const second = renderHook(() => useApplications(), { wrapper });
  expect(second.result.current.data).toBeUndefined();
});
