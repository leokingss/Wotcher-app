export interface AppTourStep {
  id: string;
  route: string;
  target?: string;
  title: string;
  description: string;
}

/** The guided tour visits the working app; it never performs member actions itself. */
export const APP_TOUR_STEPS: AppTourStep[] = [
  {
    id: "feed-rules",
    route: "/",
    target: "feed-menu",
    title: "Your feed, your rules",
    description: "Open the app menu to choose Latest, Popular or For You, and switch between dark and light. Your feed choice is saved.",
  },
  {
    id: "feed-interactions",
    route: "/",
    target: "feed-posts",
    title: "Posts you can interact with",
    description: "Like, dislike, comment, save and open real posts here. The tour never reacts or comments for you.",
  },
  {
    id: "create",
    route: "/",
    target: "create-post",
    title: "Post, sell or go live",
    description: "Use + to upload photos, video or audio, choose an audience, list Buy now or an auction, or open Go Live for a Hang Out.",
  },
  {
    id: "marketplace",
    route: "/marketplace",
    target: "marketplace-catalogue",
    title: "Compare Buy now and auctions",
    description: "Filter by category, price and kind of sale. Open an item to bid, buy or message the seller. Every bid and purchase still needs your confirmation.",
  },
  {
    id: "profile-player",
    route: "/profile",
    target: "profile-featured-music",
    title: "Music on your profile",
    description: "Play featured songs and open More music for the full library.",
  },
  {
    id: "music-library",
    route: "/profile?tab=music",
    target: "profile-music-library",
    title: "A music library you can discuss",
    description: "Play songs, like or dislike, open comments and write your own. Video comments work the same way in the Videos tab.",
  },
  {
    id: "hangout",
    route: "/live",
    target: "start-hangout",
    title: "Hang Out live",
    description: "Start a real Hang Out here, or open a live room below to chat and request a seat. Hosts can approve up to four guests with camera and microphone.",
  },
  {
    id: "search",
    route: "/search",
    target: "search-discovery",
    title: "Search and discover",
    description: "Browse photos, music, movies, Shop and Auctions, with filters for source and content type.",
  },
  {
    id: "charts",
    route: "/charts",
    target: "music-charts",
    title: "Charts and your Top 10",
    description: "Rank your Top 10, share your chart and compare with friends and global picks.",
  },
  {
    id: "activity",
    route: "/activity",
    target: "activity-feed",
    title: "Keep up with activity",
    description: "Filter likes, comments, follows and marketplace updates; open an item to go back to it.",
  },
  {
    id: "messages",
    route: "/messages",
    target: "messages-inbox",
    title: "Private messages",
    description: "Start a conversation by username. Item chats keep the item attached so buyer and seller have context.",
  },
  {
    id: "buying",
    route: "/buying",
    target: "buyer-dashboard",
    title: "Your buying, in one place",
    description: "Follow active auctions, purchases and seller chats. Your Buyer profile holds contact, verification and delivery details.",
  },
  {
    id: "selling",
    route: "/seller",
    target: "seller-dashboard",
    title: "Your selling, in one place",
    description: "List items after seller approval, follow bids, mark paid orders as sent and review earnings.",
  },
  {
    id: "finish",
    route: "/",
    title: "Ready to explore",
    description: "That’s the real Wotcher app. Restart the tour anytime from the feed menu.",
  },
];

/** A new member sees the welcome screen once, before their first feed. */
export const needsWelcome = (profile: { welcomed_at: string | null } | null | undefined) =>
  !!profile && !profile.welcomed_at;

export const clampTourIndex = (index: number): number =>
  Math.min(APP_TOUR_STEPS.length - 1, Math.max(0, Math.trunc(index) || 0));
