import { useEffect, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Bookmark,
  Archive,
  MessageCircle,
  Grid3X3,
  Bell,
  Lock,
  Shield,
  User,
  Eye,
  Heart,
  Tag,
  AtSign,
  Languages,
  Moon,
  Sun,
  HelpCircle,
  FileText,
  Info,
  LogOut,
  ChevronRight,
  Search,
  Music,
  Users,
  Ban,
  Clock,
  Smartphone,
  Download,
  Activity,
  CreditCard,
  Megaphone,
  Star,
  ChevronLeft,
  Volume2,
  Wifi,
  Trash2,
  Gavel,
  RefreshCw,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useTheme } from "@/hooks/useTheme";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import SavedPostsView from "@/components/SavedPostsView";
import ArchiveView from "@/components/ArchiveView";
import ActivityView from "@/components/ActivityView";
import ErrorBanner from "@/components/ErrorBanner";
import MessageContactSettings from "@/components/MessageContactSettings";
interface SettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SettingsPage =
  | "main"
  | "notifications"
  | "privacy"
  | "messages"
  | "account"
  | "saved"
  | "archive"
  | "activity"
  | "comments"
  | "posts"
  | "blocked"
  | "close-friends"
  | "language"
  | "data"
  | "help"
  | "about";

interface SettingsItem {
  icon: any;
  label: string;
  sublabel?: string;
  action?: () => void;
  toggle?: { value: boolean; onChange: (v: boolean) => void };
  slider?: { value: number[]; onChange: (v: number[]) => void };
  destructive?: boolean;
  badge?: string;
}

interface SettingsGroup {
  title?: string;
  items: SettingsItem[];
}

const SettingsSheet = ({ open, onOpenChange }: SettingsSheetProps) => {
  const { theme, toggleTheme } = useTheme();
  const { user, signOut, profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState<SettingsPage>("main");
  const [search, setSearch] = useState("");
  const [settingsFetchError, setSettingsFetchError] = useState<string | null>(null);

  // Notification settings — DB-backed
  interface NotifSettings {
    toast_likes: boolean;
    toast_comments: boolean;
    toast_follows: boolean;
    toast_dms: boolean;
    toast_auctions: boolean;
    toast_volume: number;
  }
  const [notifSettings, setNotifSettings] = useState<NotifSettings>({
    toast_likes: true,
    toast_comments: true,
    toast_follows: true,
    toast_dms: true,
    toast_auctions: true,
    toast_volume: 100,
  });

  const loadSettings = () => {
    if (!user) return;
    setSettingsFetchError(null);
    supabase
      .from("notification_settings")
      .select("toast_likes, toast_comments, toast_follows, toast_dms, toast_auctions, toast_volume")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setSettingsFetchError("Could not load notification settings.");
          return;
        }
        if (data) setNotifSettings(data as NotifSettings);
        else {
          supabase.from("notification_settings").insert({ user_id: user.id }).then(({ error: insertErr }) => {
            if (insertErr) {
              console.error("create notification_settings", insertErr);
              setSettingsFetchError("Could not create notification settings.");
            }
          });
        }
      });
  };

  useEffect(() => {
    loadSettings();
  }, [user]);

  const updateNotif = async (patch: Partial<NotifSettings>) => {
    if (!user) return;
    setNotifSettings((prev) => ({ ...prev, ...patch }));
    const { error } = await supabase
      .from("notification_settings")
      .update(patch)
      .eq("user_id", user.id);
    if (error) {
      console.error("update notification_settings", error);
      toast.error("Could not save setting");
    }
  };

  // Mock toggle states
  const [notifPosts, setNotifPosts] = useState(true);
  const [notifStories, setNotifStories] = useState(true);
  const [notifPause, setNotifPause] = useState(false);

  const privateProfile = !!profile?.is_private;
  const setPrivateProfile = async (value: boolean) => {
    if (!user) return;
    const { error } = await supabase.from("profiles").update({ is_private: value }).eq("id", user.id);
    if (error) { toast.error("Could not save setting"); return; }
    await refreshProfile();
    toast.success(value ? "Your profile is now private" : "Your profile is now public");
  };
  const [activityStatus, setActivityStatus] = useState(true);
  const [storyResharing, setStoryResharing] = useState(true);
  const [hideStoryFromOthers, setHideStoryFromOthers] = useState(false);
  const [tagApproval, setTagApproval] = useState(true);
  const [readReceipts, setReadReceipts] = useState(true);
  const [allowMentions, setAllowMentions] = useState(true);

  const [autoplay, setAutoplay] = useState(true);
  const [dataSaver, setDataSaver] = useState(false);
  const [hdMedia, setHdMedia] = useState(true);

  const [allowComments, setAllowComments] = useState(true);
  const [hideOffensive, setHideOffensive] = useState(true);
  const [manualFilter, setManualFilter] = useState(false);
  const handleClose = () => {
    onOpenChange(false);
    setTimeout(() => setPage("main"), 250);
  };

  const handleLogout = async () => {
    handleClose();
    await signOut();
    toast.success("Signed out");
  };

  const handleHardRefresh = () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
      toast.success("Cache cleared — reloading app");
      setTimeout(() => {
        window.location.reload();
      }, 400);
    } catch {
      toast.error("Could not clear cache");
    }
  };

  const goTo = (p: SettingsPage) => setPage(p);
  const back = () => setPage("main");

  // Build group structure for each page
  const mainGroups: SettingsGroup[] = [
    {
      title: "Your activity",
      items: [
        { icon: Bookmark, label: "Saved", sublabel: "Posts, songs and lists you saved", action: () => goTo("saved") },
        { icon: Archive, label: "Archive", sublabel: "Stories and posts archived", action: () => goTo("archive") },
        { icon: Activity, label: "Your activity", sublabel: "Posts, comments, videos and stories you've shared", action: () => goTo("activity") },
      ],
    },
    {
      title: "How others can interact with you",
      items: [
        { icon: Lock, label: "Privacy", sublabel: "Account privacy, story controls", action: () => goTo("privacy") },
        { icon: MessageCircle, label: "Private messages", sublabel: "Choose who can contact you", action: () => goTo("messages") },
        { icon: MessageCircle, label: "Comments", sublabel: "Filters, blocked words, allow list", action: () => goTo("comments") },
        { icon: Grid3X3, label: "Posts", sublabel: "Tagging, mentions, sharing", action: () => goTo("posts") },
        { icon: AtSign, label: "Tags & mentions", sublabel: "Who can tag or mention you", toggle: { value: tagApproval, onChange: setTagApproval } },
        { icon: Ban, label: "Blocked accounts", sublabel: "Manage blocked users", action: () => goTo("blocked") },
        { icon: Star, label: "Close friends", sublabel: "Curate your inner circle", action: () => goTo("close-friends") },
        { icon: Users, label: "Restricted accounts", sublabel: "Limit visibility without blocking" },
      ],
    },
    {
      title: "What you see",
      items: [
        { icon: Bell, label: "Notifications", sublabel: "Posts, comments, messages, sounds", action: () => goTo("notifications") },
        { icon: Eye, label: "Content preferences", sublabel: "Sensitive content, suggested posts" },
        { icon: Heart, label: "Like & share counts", sublabel: "Hide counts on others' posts", toggle: { value: false, onChange: () => {} } },
        { icon: Music, label: "Audio autoplay", sublabel: "Auto-play music in feed", toggle: { value: autoplay, onChange: setAutoplay } },
      ],
    },
    {
      title: "Your app and media",
      items: [
        { icon: theme === "dark" ? Moon : Sun, label: "Theme", sublabel: theme === "dark" ? "Dark mode" : "Light mode", toggle: { value: theme === "dark", onChange: toggleTheme } },
        { icon: Languages, label: "Language", sublabel: "English", action: () => goTo("language") },
        { icon: Wifi, label: "Data usage and media quality", sublabel: "Data saver, HD uploads", action: () => goTo("data") },
        { icon: Volume2, label: "Sound effects", sublabel: "In-app sounds and haptics", toggle: { value: true, onChange: () => {} } },
      ],
    },
    {
      title: "Account",
      items: [
        { icon: User, label: "Account", sublabel: profile?.username ? `@${profile.username}` : "Personal info, password", action: () => goTo("account") },
        { icon: Shield, label: "Security", sublabel: "Password, two-factor, sessions" },
        { icon: Smartphone, label: "Devices", sublabel: "Where you're signed in" },
        { icon: Download, label: "Download your data", sublabel: "Export posts, songs, and lists" },
        { icon: CreditCard, label: "Subscriptions", sublabel: "Manage active plans" },
        { icon: Megaphone, label: "Ads", sublabel: "Ad preferences and topics" },
      ],
    },
    {
      title: "More info and support",
      items: [
        { icon: HelpCircle, label: "Help", sublabel: "Help center, report a problem", action: () => goTo("help") },
        { icon: FileText, label: "Terms & policies", sublabel: "Terms, privacy, guidelines, buyer and seller protection", action: () => { handleClose(); navigate("/policies"); } },
        { icon: Info, label: "About Wotcher", action: () => goTo("about") },
      ],
    },
    {
      title: "Login",
      items: [
        { icon: User, label: "Add account", sublabel: "Manage multiple profiles" },
        { icon: LogOut, label: "Log out", destructive: true, action: handleLogout },
        { icon: Trash2, label: "Delete account", destructive: true },
      ],
    },
  ];

  const notificationGroups: SettingsGroup[] = [
    {
      title: "Toast types",
      items: [
        { icon: Heart, label: "Likes", toggle: { value: notifSettings.toast_likes, onChange: (v) => updateNotif({ toast_likes: v }) } },
        { icon: MessageCircle, label: "Comments", toggle: { value: notifSettings.toast_comments, onChange: (v) => updateNotif({ toast_comments: v }) } },
        { icon: Users, label: "Follows", toggle: { value: notifSettings.toast_follows, onChange: (v) => updateNotif({ toast_follows: v }) } },
        { icon: MessageCircle, label: "Direct messages", toggle: { value: notifSettings.toast_dms, onChange: (v) => updateNotif({ toast_dms: v }) } },
        { icon: Gavel, label: "Auctions", toggle: { value: notifSettings.toast_auctions, onChange: (v) => updateNotif({ toast_auctions: v }) } },
      ],
    },
    {
      title: "In-app sounds",
      items: [
        {
          icon: Volume2,
          label: "Toast volume",
          sublabel: `${notifSettings.toast_volume}%`,
          slider: { value: [notifSettings.toast_volume], onChange: ([v]) => updateNotif({ toast_volume: v }) },
        },
      ],
    },
    {
      title: "Posts, stories and comments",
      items: [
        { icon: Grid3X3, label: "Posts from people you follow", toggle: { value: notifPosts, onChange: setNotifPosts } },
        { icon: Activity, label: "Story replies & reactions", toggle: { value: notifStories, onChange: setNotifStories } },
      ],
    },
    {
      title: "Email notifications",
      items: [
        { icon: Bell, label: "Reminders & feedback", toggle: { value: false, onChange: () => {} } },
        { icon: Megaphone, label: "Product news", toggle: { value: false, onChange: () => {} } },
      ],
    },
  ];

  const privacyGroups: SettingsGroup[] = [
    {
      title: "Account privacy",
      items: [
        { icon: Lock, label: "Private account", sublabel: "Only approved followers see your posts", toggle: { value: privateProfile, onChange: setPrivateProfile } },
      ],
    },
    {
      title: "Interactions",
      items: [
        { icon: MessageCircle, label: "Private messages", sublabel: "Choose who can contact you", action: () => goTo("messages") },
        { icon: Activity, label: "Activity status", sublabel: "Show when you're active", toggle: { value: activityStatus, onChange: setActivityStatus } },
        { icon: Eye, label: "Read receipts", sublabel: "Show when you've read messages", toggle: { value: readReceipts, onChange: setReadReceipts } },
        { icon: AtSign, label: "Allow @mentions", toggle: { value: allowMentions, onChange: setAllowMentions } },
      ],
    },
    {
      title: "Story",
      items: [
        { icon: Eye, label: "Hide story from selected people", toggle: { value: hideStoryFromOthers, onChange: setHideStoryFromOthers } },
        { icon: Heart, label: "Allow story sharing", toggle: { value: storyResharing, onChange: setStoryResharing } },
        { icon: Star, label: "Close friends only", sublabel: "Restrict default audience" },
      ],
    },
    {
      title: "Connections",
      items: [
        { icon: Ban, label: "Blocked", sublabel: "0 accounts", action: () => goTo("blocked") },
        { icon: Users, label: "Restricted", sublabel: "0 accounts" },
        { icon: Shield, label: "Muted accounts", sublabel: "Posts and stories" },
      ],
    },
  ];

  const commentsGroups: SettingsGroup[] = [
    {
      title: "Allow comments",
      items: [
        { icon: MessageCircle, label: "Allow comments on your posts", toggle: { value: allowComments, onChange: setAllowComments } },
      ],
    },
    {
      title: "Filter",
      items: [
        { icon: Shield, label: "Hide offensive comments", sublabel: "Auto-detect with AI", toggle: { value: hideOffensive, onChange: setHideOffensive } },
        { icon: Ban, label: "Manual filter", sublabel: "Hide comments containing your words", toggle: { value: manualFilter, onChange: setManualFilter } },
        { icon: Tag, label: "Custom blocked words", sublabel: "Manage your filter list" },
      ],
    },
    {
      title: "Audience",
      items: [
        { icon: Users, label: "Allow comments from", sublabel: "Everyone" },
        { icon: Star, label: "Pin a comment", sublabel: "Highlight up to 3 comments" },
      ],
    },
  ];

  const postsGroups: SettingsGroup[] = [
    {
      title: "Tagging",
      items: [
        { icon: AtSign, label: "Allow tags from", sublabel: "Everyone" },
        { icon: Eye, label: "Manually approve tags", toggle: { value: tagApproval, onChange: setTagApproval } },
      ],
    },
    {
      title: "Mentions",
      items: [
        { icon: AtSign, label: "Allow mentions from", sublabel: "People you follow" },
      ],
    },
    {
      title: "Sharing",
      items: [
        { icon: Heart, label: "Allow resharing to stories", toggle: { value: storyResharing, onChange: setStoryResharing } },
        { icon: MessageCircle, label: "Allow sharing in messages", toggle: { value: true, onChange: () => {} } },
      ],
    },
    {
      title: "Original audio",
      items: [
        { icon: Music, label: "Let others use your audio", toggle: { value: true, onChange: () => {} } },
      ],
    },
  ];

  const accountGroups: SettingsGroup[] = [
    {
      title: "Personal information",
      items: [
        { icon: User, label: "Edit profile", sublabel: "Name, username, bio" },
        { icon: AtSign, label: "Email and phone" },
        { icon: Shield, label: "Change password" },
      ],
    },
    {
      title: "Security",
      items: [
        { icon: Smartphone, label: "Two-factor authentication", sublabel: "Off" },
        { icon: Activity, label: "Login activity" },
        { icon: Smartphone, label: "Active sessions" },
      ],
    },
    {
      title: "Account type",
      items: [
        { icon: Star, label: "Switch to artist account", sublabel: profile?.account_type === "artist" ? "Currently artist" : "Currently fan" },
      ],
    },
    {
      title: "Danger zone",
      items: [
        { icon: Archive, label: "Deactivate account", destructive: true },
        { icon: Trash2, label: "Delete account", destructive: true },
      ],
    },
  ];

  const dataGroups: SettingsGroup[] = [
    {
      title: "Quality",
      items: [
        { icon: Wifi, label: "Data saver", sublabel: "Reduce mobile data usage", toggle: { value: dataSaver, onChange: setDataSaver } },
        { icon: Download, label: "Upload at highest quality", toggle: { value: hdMedia, onChange: setHdMedia } },
        { icon: Music, label: "Streaming quality", sublabel: "Auto" },
      ],
    },
    {
      title: "Storage",
      items: [
        { icon: Trash2, label: "Clear cache", sublabel: "124 MB" },
        { icon: RefreshCw, label: "Hard refresh", sublabel: "Clear local state and reload", action: handleHardRefresh },
        { icon: Download, label: "Download original media", toggle: { value: false, onChange: () => {} } },
      ],
    },
  ];

  const simpleListPages: Record<string, { title: string; description: string }> = {
    blocked: { title: "Blocked accounts", description: "You haven't blocked anyone. Blocked users can't see your posts or message you." },
    "close-friends": { title: "Close friends", description: "Add people to your close friends list. Share stories and posts with only this group." },
    language: { title: "Language", description: "Choose your app language. Currently set to English." },
    help: { title: "Help center", description: "Browse common topics, contact support, or report a problem with the app." },
    about: { title: "About Wotcher", description: "Version 1.0.0\nWotcher — a neumorphic social platform for music lovers, artists and fans." },
  };

  const renderItem = (item: SettingsItem, idx: number) => {
    const Icon = item.icon;
    const colorClass = item.destructive ? "text-destructive" : "text-foreground";
    const Row: any = item.toggle || item.slider ? "div" : "button";
    const rowProps = Row === "button" ? { onClick: item.action, disabled: !item.action } : {};
    return (
      <Row
        key={idx}
        {...rowProps}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/40 active:bg-muted/60 transition-colors disabled:cursor-default text-left"
      >
        <div className="neo-button-icon w-9 h-9 flex items-center justify-center flex-shrink-0">
          <Icon className={`w-4 h-4 ${colorClass}`} />
        </div>
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-medium truncate ${colorClass}`}>{item.label}</p>
          {item.sublabel && (
            <p className="text-xs text-muted-foreground truncate">{item.sublabel}</p>
          )}
          {item.slider && (
            <div className="mt-2 pr-2">
              <Slider
                value={item.slider.value}
                onValueChange={item.slider.onChange}
                max={100}
                step={5}
                className="w-full [&_[role=slider]]:bg-primary"
              />
            </div>
          )}
        </div>
        {item.badge && (
          <span className="text-[10px] font-semibold text-primary neo-card-inset px-2 py-0.5 rounded-full">
            {item.badge}
          </span>
        )}
        {item.toggle ? (
          <Switch
            checked={item.toggle.value}
            onCheckedChange={item.toggle.onChange}
            aria-label={item.label}
          />
        ) : item.action && !item.slider ? (
          <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        ) : null}
      </Row>
    );
  };

  const renderGroups = (groups: SettingsGroup[]) => (
    <div className="space-y-5 pb-8">
      {groups.map((group, gi) => {
        const filtered = search
          ? group.items.filter((i) =>
              (i.label + " " + (i.sublabel ?? "")).toLowerCase().includes(search.toLowerCase())
            )
          : group.items;
        if (filtered.length === 0) return null;
        return (
          <div key={gi}>
            {group.title && (
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-4 mb-2">
                {group.title}
              </h3>
            )}
            <div className="neo-card-inset rounded-2xl overflow-hidden divide-y divide-border/40">
              {filtered.map(renderItem)}
            </div>
          </div>
        );
      })}
    </div>
  );

  const titleMap: Record<SettingsPage, string> = {
    main: "Settings and activity",
    notifications: "Notifications",
    privacy: "Privacy",
    messages: "Private messages",
    account: "Account center",
    saved: "Saved",
    archive: "Archive",
    activity: "Your activity",
    comments: "Comments",
    posts: "Posts",
    blocked: "Blocked accounts",
    "close-friends": "Close friends",
    language: "Language",
    data: "Data and media",
    help: "Help",
    about: "About",
  };

  let body: React.ReactNode;
  if (page === "main") body = renderGroups(mainGroups);
  else if (page === "notifications") body = renderGroups(notificationGroups);
  else if (page === "privacy") body = renderGroups(privacyGroups);
  else if (page === "messages") body = <MessageContactSettings />;
  else if (page === "comments") body = renderGroups(commentsGroups);
  else if (page === "posts") body = renderGroups(postsGroups);
  else if (page === "account") body = renderGroups(accountGroups);
  else if (page === "data") body = renderGroups(dataGroups);
  else if (page === "saved") body = <SavedPostsView />;
  else if (page === "archive") body = <ArchiveView />;
  else if (page === "activity") body = <ActivityView />;
  else {
    const info = simpleListPages[page];
    body = (
      <div className="px-4 pb-8">
        <div className="neo-card-inset rounded-2xl p-5">
          <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
            {info?.description}
          </p>
        </div>
      </div>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md p-0 bg-background border-l border-border/50 overflow-hidden flex flex-col"
      >
        <SheetHeader className="px-4 pt-4 pb-3 border-b border-border/40">
          <div className="flex items-center gap-2">
            {page !== "main" && (
              <button
                onClick={back}
                className="neo-button-icon w-9 h-9 flex items-center justify-center flex-shrink-0"
                aria-label="Back"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <SheetTitle className="flex-1 text-left text-lg font-bold">
              {titleMap[page]}
            </SheetTitle>
          </div>
          {page === "main" && (
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search settings"
                className="neo-input pl-9 h-10 border-0"
              />
            </div>
          )}
        </SheetHeader>

        {settingsFetchError && page === "notifications" && (
          <ErrorBanner
            message={settingsFetchError}
            onReload={loadSettings}
            onDismiss={() => setSettingsFetchError(null)}
          />
        )}

        <div className="flex-1 overflow-y-auto pt-4">{body}</div>
      </SheetContent>
    </Sheet>
  );
};

export default SettingsSheet;
