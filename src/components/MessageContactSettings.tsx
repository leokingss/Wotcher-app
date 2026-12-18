import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { MESSAGE_CONTACT_CHOICES, type MessageContactPolicy } from "@/lib/messageContacts";

export default function MessageContactSettings() {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ["message-contact-policy", user?.id];
  const preference = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("message_contact_policy").eq("id", user!.id).single();
      if (error) throw error;
      return data.message_contact_policy as MessageContactPolicy;
    },
  });
  const save = useMutation({
    mutationFn: async (value: MessageContactPolicy) => {
      const { data, error } = await supabase.from("profiles").update({ message_contact_policy: value }).eq("id", user!.id).select("message_contact_policy").single();
      if (error) throw error;
      return data.message_contact_policy as MessageContactPolicy;
    },
    onSuccess: (value) => { client.setQueryData(key, value); toast.success("Private message setting saved"); },
    onError: () => toast.error("Could not save your private message setting. Please try again."),
  });

  return <section className="px-4 pb-8 space-y-4">
    <p className="text-sm text-muted-foreground">Choose who can contact you by private message.</p>
    {preference.isLoading ? <p role="status" className="text-sm">Loading your choice…</p> : preference.isError ?
      <div role="alert"><p className="text-sm">Could not load your private message setting.</p><button className="neo-button px-4 py-2 mt-3" onClick={() => preference.refetch()}>Try again</button></div> :
      <fieldset disabled={save.isPending || !user} className="space-y-3">
        <legend className="sr-only">Who can message you</legend>
        {MESSAGE_CONTACT_CHOICES.map(choice => <label key={choice.value} className="flex items-center gap-3 cursor-pointer py-2">
          <input type="radio" name="message-contacts" value={choice.value} checked={preference.data === choice.value} onChange={() => save.mutate(choice.value)} className="accent-primary w-5 h-5 shrink-0" />
          <span><span className="block text-sm font-semibold">{choice.label}</span><span className="block text-xs text-muted-foreground">{choice.description}</span></span>
        </label>)}
      </fieldset>}
    {save.isPending && <p role="status" className="text-sm text-muted-foreground">Saving…</p>}
    <p className="text-xs text-muted-foreground leading-relaxed">This applies to new and existing chats, including messages about items and story replies. Pending follow requests do not count. Blocked members cannot message you. Your past messages stay visible.</p>
  </section>;
}