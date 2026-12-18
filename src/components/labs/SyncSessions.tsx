import { useState } from "react";
import { Link } from "react-router-dom";
import { Headphones, Plus, Radio, Users } from "lucide-react";
import { useLive } from "@/hooks/useLiveStore";
import GoLiveDialog from "@/components/live/GoLiveDialog";

/** Real saved listening parties; the old hard-coded song and listeners are gone. */
export default function SyncSessions() {
  const { rooms } = useLive();
  const [createOpen, setCreateOpen] = useState(false);
  const listeningRooms = rooms.filter((room) => room.kind === "sync" && room.real);

  return (
    <div className="space-y-4">
      <div className="neo-card-inset rounded-3xl p-5 space-y-3">
        <div className="neo-button-icon w-12 h-12 rounded-2xl flex items-center justify-center"><Headphones className="w-5 h-5 text-primary" /></div>
        <h2 className="font-bold tracking-tight">Listen at the same moment</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">The host chooses a real uploaded song and controls playback. Approved listeners hear the same position, chat and react together.</p>
        <button onClick={() => setCreateOpen(true)} className="action-button action-button-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"><Plus className="w-4 h-4" /> Start a listening party</button>
      </div>

      <div className="flex items-center gap-2 px-1">
        <Radio className="w-4 h-4 text-destructive" />
        <h3 className="text-xs font-bold uppercase tracking-widest">Live listening rooms</h3>
      </div>

      {listeningRooms.length === 0 ? (
        <div className="neo-card rounded-3xl p-6 text-center text-sm text-muted-foreground">No listening parties are live right now. Start the first one.</div>
      ) : (
        <div className="space-y-3">
          {listeningRooms.map((room) => (
            <Link key={room.id} to={`/live/${room.id}`} className="neo-card rounded-3xl p-3 flex items-center gap-3">
              <img src={room.cover} alt="" className="w-16 h-16 rounded-2xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{room.title}</p>
                <p className="text-xs text-muted-foreground truncate">Hosted by {room.host.name}</p>
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1"><Users className="w-3 h-3" /> {room.viewers} listening</p>
              </div>
              <span className="action-button action-button-primary px-3 py-1.5 text-xs">Join</span>
            </Link>
          ))}
        </div>
      )}
      <GoLiveDialog open={createOpen} onOpenChange={setCreateOpen} initialKind="sync" />
    </div>
  );
}
