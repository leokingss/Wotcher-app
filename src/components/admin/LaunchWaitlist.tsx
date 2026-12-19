import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export default function LaunchWaitlist() {
  const [page, setPage] = useState(0);
  const query = useQuery({ queryKey: ["launch-waitlist", page], queryFn: async () => {
    const { data, error, count } = await supabase.from("launch_waitlist").select("id,email,created_at", { count: "exact" }).order("created_at", { ascending: true }).order("id", { ascending: true }).range(page * 20, page * 20 + 19);
    if (error) throw error;
    return { rows: data, count: count ?? 0 };
  }});
  return <section className="mb-8 space-y-4" aria-label="Launch waiting list">
    <h2 className="text-xl font-semibold">Launch waiting list</h2>
    <p className="text-sm text-muted-foreground">Email requests, earliest first. Joining this list does not create an account or send an invitation automatically.</p>
    {query.isLoading ? <p role="status">Loading waiting list…</p> : query.isError ? <div role="alert">Couldn't load the waiting list. <button onClick={() => query.refetch()} className="underline">Try again</button></div> : <>
      <p className="text-sm text-muted-foreground">{query.data.count} people registered</p>
      {query.data.rows.length === 0 ? <p className="text-sm">No waiting-list requests yet.</p> : <ul className="divide-y divide-border">{query.data.rows.map(row => <li key={row.id} className="py-3 flex flex-wrap justify-between gap-2 text-sm"><span className="break-all">{row.email}</span><time className="text-muted-foreground" dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString()}</time></li>)}</ul>}
      <div className="flex gap-3"><button className="neo-button-icon rounded-full px-4 py-2 disabled:opacity-40" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button><button className="neo-button-icon rounded-full px-4 py-2 disabled:opacity-40" disabled={(page + 1) * 20 >= query.data.count} onClick={() => setPage(p => p + 1)}>Next</button></div>
    </>}
  </section>;
}
