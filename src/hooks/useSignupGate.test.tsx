import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { fetchGateStatus, useSignupGate } from "./useInvites";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("waiting admission status", () => {
  it.each(["paused", "full"])("reads a reopening after %s without reloading the page", async (closed) => {
    rpc.mockResolvedValueOnce({ data: closed, error: null }).mockResolvedValueOnce({ data: "open", error: null });
    const { result } = renderHook(() => useSignupGate(), { wrapper });
    await waitFor(() => expect(result.current.data).toBe(closed));
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.data).toBe("open"));
    expect(rpc).toHaveBeenCalledWith("signup_gate_status");
  });

  it("does not report open when the status request fails", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("Offline") });
    await expect(fetchGateStatus()).rejects.toThrow("Offline");
  });

  it("does not report open for a missing status", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchGateStatus()).rejects.toThrow("Admission status is unavailable");
  });
});