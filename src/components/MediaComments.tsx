import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useTargetComments, type CommentTarget } from "@/hooks/useTargetComments";
import { useAuth } from "@/hooks/useAuth";
import CommentComposer from "./CommentComposer";
import VoiceNotePlayer from "./VoiceNotePlayer";

export default function MediaComments(target: CommentTarget) {
  const comments = useTargetComments(target);
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);
  const submit = async () => {
    try { await comments.addComment(text); setText(""); setExpanded(true); }
    catch { toast.error("Couldn’t post your comment. Please try again."); }
  };
  return (
    <div className="px-4 pb-4 space-y-3">
      {(expanded ? comments.comments : comments.comments.slice(0, 3)).map((comment) => (
        <div key={comment.id} className="flex items-start gap-2 text-sm">
          <div className="neo-button-icon p-0.5 rounded-full"><img className="w-7 h-7 rounded-full" src={comment.profile?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${comment.profile?.username || "member"}`} alt={comment.profile?.username || "Member"} /></div>
          <div className="flex-1 min-w-0">
            <Link className="font-semibold" to={`/profile/${comment.profile?.username || ""}`}>{comment.profile?.username || "Member"}</Link>
            {comments.editingId === comment.id ? (
              <div className="flex gap-2"><input aria-label="Edit comment text" className="neo-input flex-1 px-2 py-1" value={comments.editText} onChange={(e) => comments.setEditText(e.target.value)} /><button onClick={() => comments.saveEdit(comment.id).catch(() => toast.error("Couldn’t save the edit"))}>Save edit</button><button onClick={comments.cancelEdit}>Cancel</button></div>
            ) : comment.voice_url ? <VoiceNotePlayer src={comment.voice_url} durationSec={comment.voice_duration_seconds ?? undefined} /> : <p>{comment.text}{comment.edited && <span className="text-xs text-muted-foreground"> (edited)</span>}</p>}
            {comments.canEdit(comment) && comments.editingId !== comment.id && <button className="text-xs text-primary" onClick={() => comments.startEdit(comment)}>Edit comment</button>}
          </div>
        </div>
      ))}
      {!expanded && comments.count > 3 && <button className="text-sm text-primary" onClick={() => setExpanded(true)}>View all {comments.count} comments</button>}
      {comments.count === 0 && <p className="text-sm text-muted-foreground">Be the first to comment</p>}
      {user ? <CommentComposer value={text} onChange={setText} onSubmit={submit} onSubmitVoice={async (blob, seconds) => { try { await comments.addVoiceComment(blob, seconds); setExpanded(true); } catch { toast.error("Couldn’t post your voice note"); } }} /> : <p className="text-sm text-muted-foreground">Sign in to comment</p>}
    </div>
  );
}
