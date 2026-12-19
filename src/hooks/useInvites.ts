import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { INVITE_ALLOWANCE, inviteLink, inviteView, parseGateStatus, placesLeft, reservesPlace, type GateStatus } from "@/lib/invitations";

export type { InviteStatus } from "@/lib/invitations";
import type { InviteStatus } from "@/lib/invitations";
export type InviteType = "email" | "sms" | "share_link";

export interface Invite {
  id: string;
  code: string;
  inviter_user_id: string;
  invitee_user_id: string | null;
  invitee_email: string | null;
  invitee_phone: string | null;
  invite_type: InviteType;
  status: InviteStatus;
  created_at: string;
  claimed_at: string | null;
  used_at: string | null;
  expires_at: string;
  revoked_at: string | null;
}

const ALLOWANCE_DEFAULT = INVITE_ALLOWANCE;

export const inviteUrl = (code: string) => inviteLink(window.location.origin, code);

const LEFT_KEY = "invites-left";

/** Places the signed-in member can still give away, for the button at the top of the app. */
export const useInvitesLeft = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: [LEFT_KEY, user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("invites_remaining" as any, { _user_id: user!.id });
      if (error) throw error;
      return (data as unknown as number) ?? 0;
    },
  });
};

/** Whether new members are being admitted: open, paused or full. */
export const fetchGateStatus = async (): Promise<GateStatus> => {
  const { data, error } = await supabase.rpc("signup_gate_status" as any);
  if (error) throw error;
  if (data !== "open" && data !== "paused" && data !== "full") throw new Error("Admission status is unavailable");
  return parseGateStatus(data);
};

/** Public admission status, refreshed while the waiting screen is open and on return. */
export const useSignupGate = (enabled = true) => useQuery({
  queryKey: ["signup-gate-status"],
  queryFn: fetchGateStatus,
  enabled,
  refetchInterval: 30_000,
  refetchOnWindowFocus: "always",
});

export const useInvites = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [allowance, setAllowance] = useState(ALLOWANCE_DEFAULT);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!user) { setInvites([]); setLoading(false); return; }
    setLoading(true);
    const [{ data: inv }, { data: prof }] = await Promise.all([
      supabase.from("invites" as any).select("*").eq("inviter_user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("profiles").select("invite_allowance" as any).eq("id", user.id).maybeSingle(),
    ]);
    setInvites(((inv as any) ?? []) as Invite[]);
    setAllowance(((prof as any)?.invite_allowance ?? ALLOWANCE_DEFAULT) as number);
    setLoading(false);
    queryClient.invalidateQueries({ queryKey: [LEFT_KEY] });
  }, [user, queryClient]);

  useEffect(() => { reload(); }, [reload]);

  const usedCount = invites.filter(i => inviteView(i) === "joined").length;
  const pendingCount = invites.filter(i => reservesPlace(i)).length;
  const remaining = placesLeft(allowance, invites);

  const createInvite = useCallback(async (payload: {
    invite_type: InviteType; invitee_email?: string; invitee_phone?: string;
  }) => {
    const { data, error } = await supabase.rpc("create_invite" as any, {
      _invite_type: payload.invite_type,
      _invitee_email: payload.invitee_email ?? null,
      _invitee_phone: payload.invitee_phone ?? null,
    });
    if (error) throw error;
    await reload();
    return data as unknown as Invite;
  }, [reload]);

  const revokeInvite = useCallback(async (id: string) => {
    const { error } = await supabase.rpc("revoke_invite" as any, { _invite_id: id });
    if (error) throw error;
    await reload();
  }, [reload]);

  return { invites, allowance, usedCount, pendingCount, remaining, loading, reload, createInvite, revokeInvite };
};

export const validateInviteCode = async (code: string, email?: string, phone?: string) => {
  const { data, error } = await supabase.rpc("validate_invite_code" as any, {
    _code: code, _email: email ?? null, _phone: phone ?? null,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as { valid: boolean; reason: string; inviter_username: string | null; invite_id: string | null };
};

export const consumeInvite = async (code: string) => {
  const { data, error } = await supabase.rpc("consume_invite" as any, { _code: code });
  if (error) throw error;
  return data;
};

export const claimInvite = async (code: string) => {
  await supabase.rpc("claim_invite" as any, { _code: code });
};

/** Bind a share or email invite to the address that will own the account. */
export const claimInviteForEmail = async (code: string, email: string) => {
  const { error } = await supabase.rpc("claim_invite_for_email" as any, {
    _code: code.trim().toUpperCase(), _email: email.trim().toLowerCase(),
  });
  if (error) throw error;
};

/** Social sign-in can redeem on another device, where no code was stored. */
export const consumeClaimedInvite = async () => {
  const { error } = await supabase.rpc("consume_claimed_invite" as any);
  if (error) throw error;
};
