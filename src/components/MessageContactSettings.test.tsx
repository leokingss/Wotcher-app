import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MessageContactSettings from "./MessageContactSettings";

const mocks = vi.hoisted(() => ({ update: vi.fn(), success: vi.fn(), error: vi.fn(), selected: "everyone", fail: false }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "member" } }) }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({
  select: () => ({ eq: () => ({ single: async () => ({ data: { message_contact_policy: mocks.selected }, error: null }) }) }),
  update: (patch: any) => {
    mocks.update(patch);
    return { eq: () => ({ select: () => ({ single: async () => mocks.fail ? { data: null, error: new Error("failed") } : { data: patch, error: null } }) }) };
  },
}) } }));

function setup() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MessageContactSettings /></QueryClientProvider>);
}

describe("member private message settings", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.selected = "everyone"; mocks.fail = false; });
  it.each([ ["People I follow", "following"], ["Followers", "followers"], ["Everyone", "everyone"] ])("saves %s as the recipient's choice", async (label, value) => {
    mocks.selected = value === "everyone" ? "following" : "everyone";
    setup();
    const radio = await screen.findByRole("radio", { name: new RegExp(`^${label}`) });
    fireEvent.click(radio);
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ message_contact_policy: value }));
    await waitFor(() => expect(radio).toBeChecked());
    expect(mocks.success).toHaveBeenCalledWith("Private message setting saved");
  });
  it("keeps the saved choice when a change fails", async () => {
    mocks.fail = true;
    setup();
    const everyone = await screen.findByRole("radio", { name: /^Everyone/ });
    fireEvent.click(screen.getByRole("radio", { name: /^Followers/ }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(everyone).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Followers/ })).not.toBeChecked();
  });
});