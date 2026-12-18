import { SELLER_FEE_BPS } from "@/lib/sellerEarnings";

/**
 * Who runs the app. legalName and contactEmail are the owner's chosen
 * placeholders until they supply the real ones.
 */
export const OPERATOR = {
  appName: "Wotcher",
  legalName: "Company name here",
  contactEmail: "add email here",
  governingLaw: "England and Wales",
};

export const POLICIES_UPDATED = "18 December 2026";
export const MIN_MEMBER_AGE = 16;
export const MIN_SELLER_AGE = 18;
export const DISPUTE_WINDOW_DAYS = 30;
export const PAYOUT_WAIT_DAYS = 7;
export const NEW_SELLER_PAYOUT_WAIT_DAYS = 14;
export const SELLER_FEE_PERCENT = SELLER_FEE_BPS / 100;

export type PolicySlug = "terms" | "privacy" | "guidelines" | "protection";

export interface PolicySection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface Policy {
  slug: PolicySlug;
  path: string;
  title: string;
  summary: string;
  sections: PolicySection[];
}

const app = OPERATOR.appName;
const operator = OPERATOR.legalName || app;

export const POLICIES: Policy[] = [
  {
    slug: "terms",
    path: "/terms",
    title: "Terms of Use",
    summary: "The agreement between you and us when you use the app.",
    sections: [
      {
        heading: "About these terms",
        paragraphs: [
          `${app} is a social app for music, posts, stories, live rooms and a members' marketplace, run by ${operator}. By creating an account or using ${app} you agree to these terms, our Community Guidelines, our Privacy Policy and, when you buy or sell, our Buyer & Seller Protection rules.`,
        ],
      },
      {
        heading: "Who can join",
        bullets: [
          `You must be at least ${MIN_MEMBER_AGE} years old and give your real date of birth.`,
          `Joining is by invitation. An invitation is for the person it was sent to and cannot be sold.`,
          `To sell items you must be at least ${MIN_SELLER_AGE} and pass seller verification. To bid in auctions you must be an approved bidder.`,
          "One person, one account that they control. Keep your sign-in details to yourself; you are responsible for what happens on your account.",
        ],
      },
      {
        heading: "Your content",
        paragraphs: [
          "You keep ownership of the photos, videos, songs, stories, comments and messages you share. You give us permission to store, display and deliver them inside the app to the audience you chose, for as long as they stay on the app.",
          "Only share things you have the right to share. Music, images and video belonging to someone else need their permission. We may remove content that breaks these terms or the Community Guidelines.",
        ],
      },
      {
        heading: "Privacy choices",
        paragraphs: [
          "You can make your profile private, limit a post, song, video or story to one circle, choose who may send you private messages, and block members. These choices are applied by the app itself, not only hidden on screen.",
        ],
      },
      {
        heading: "Buying, selling and auctions",
        bullets: [
          "Sales are agreements between the buyer and the seller. We provide the place to meet, the payment step and help with problems; we are not the seller of members' items.",
          "A bid is a commitment to buy at that price. If you place the highest bid when an auction ends, you are expected to pay.",
          `We keep ${SELLER_FEE_PERCENT}% of each sale. The seller receives the rest after the buyer confirms delivery and a short waiting period.`,
          "Card payments are handled by Stripe. We never see or store full card numbers.",
          "Details are in Buyer & Seller Protection, which forms part of these terms.",
        ],
      },
      {
        heading: "Live rooms and messages",
        paragraphs: [
          "Hang Out rooms, live auctions, comments, voice notes and private messages are covered by the Community Guidelines. Hosts can approve and remove guests. Do not record or share other members' live rooms or messages without their agreement.",
        ],
      },
      {
        heading: "Suspension and closing accounts",
        paragraphs: [
          "We may warn, limit, suspend or close an account, remove content or listings, or hold a payout while we look into a report, a dispute or suspected fraud. Where we can, we tell you why. You may stop using the app at any time and ask us to close your account.",
        ],
      },
      {
        heading: "The service",
        paragraphs: [
          `We work to keep ${app} available and safe, but it is provided as it is: features may change, and there may be interruptions. Nothing in these terms removes rights you have under the consumer law that applies to you.`,
          "Samples and demonstrations inside the app, such as the guided tour and sample live rooms, are for illustration and are not real offers.",
        ],
      },
      {
        heading: "Changes to these terms",
        paragraphs: [
          "If we change these terms in a way that matters, we will tell members in the app before the change applies. Continuing to use the app after that means you accept the new terms.",
        ],
      },
    ],
  },
  {
    slug: "privacy",
    path: "/privacy",
    title: "Privacy Policy",
    summary: "What we collect, why, who sees it and the choices you have.",
    sections: [
      {
        heading: "What you give us",
        bullets: [
          "Account: email address, date of birth, username, name, profile picture and bio. If you sign in with Google or Apple, that company confirms who you are to us.",
          "What you share: posts, photos, videos, songs, stories, comments, voice notes, reactions, playlists, charts and private messages.",
          "Connections: who you follow, your circles, follow requests, blocks and invitations you send (including the email address or phone number you invite).",
          "Buying: your full name, contact details and delivery address; your bids, purchases, saved items and reminders.",
          "Bidder and seller verification: legal name, date of birth, address, phone number, identity document and, for sellers, proof of address.",
          "Reports and disputes you open, and what you tell us about them.",
        ],
      },
      {
        heading: "How we use it",
        bullets: [
          "To run the app: show your content to the audience you chose, deliver messages and notifications, and run auctions, orders and payouts.",
          "To keep members safe: check who may bid and sell, review reports and disputes, and prevent fraud and abuse.",
          "To suggest posts: if you set interests, an automated AI service compares them with posts you are allowed to see to order your For You feed. It does not decide anything about your account.",
          "To send you emails about your account and activity, such as sign-in confirmations and auction results. You can unsubscribe from non-essential emails using the link in them.",
        ],
      },
      {
        heading: "Who can see what",
        bullets: [
          "Public profiles and public posts can be seen by anyone. On a private profile, people you have not approved see only your name, picture and follower counts.",
          "A post, song, video or story limited to a circle is shown only to that circle. Uploaded files follow the same rule as the post that uses them.",
          "Private messages are seen by the people in the chat. Our staff may look at reported messages and content to handle a report.",
          "Your private playlists, saved items, buyer details and verification documents are not shown to other members.",
          "When you buy an item, the seller receives the name and delivery details needed to send it. When you bid, your username is shown with your bid.",
          "In Hang Out rooms, video and voice travel directly between members' devices, so other people in the room can technically see your internet (IP) address.",
          "Verification documents are seen only by the staff who review them.",
        ],
      },
      {
        heading: "Companies that help us run the app",
        bullets: [
          "Lovable hosts the app, its database and file storage, and delivers our emails.",
          "Stripe handles card payments, seller bank payouts and its own identity checks. Stripe receives what it needs for those steps and tells us the result.",
          "Google and Apple, only if you choose to sign in with them.",
          "Google Maps, when you search for a place to tag: the words you type are sent to find matching places.",
          "An AI service, through Lovable, receives the text of your interests and of posts to score them for your For You feed.",
          "Fontshare supplies the app's typeface, so your browser requests it from their servers when a page loads.",
        ],
        paragraphs: ["We do not sell your personal information."],
      },
      {
        heading: "Visit statistics",
        paragraphs: [
          "We use Lovable's visitor analytics on the published site. It uses no cookies, stores nothing on your device, doesn't keep IP addresses and doesn't identify visitors. Lovable collects this data for us. Lovable's privacy policy (https://lovable.dev/privacy) explains how it handles it.",
          "It records the pages visited, where visitors came from, their country, browser, operating system and device type, how long they stay, how fast pages load, errors, and which buttons and links are clicked. Detailed data is kept for 90 days and daily summaries for a year.",
          "We record clicks for every visitor, unless your browser sends a Global Privacy Control signal. We count basic visit statistics for every visitor: pages visited, time on page, page speed and errors. This uses no cookies and doesn't identify you.",
        ],
      },
      {
        heading: "Cookies and storage on your device",
        paragraphs: [
          "Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the same version of the site. It holds no information about you and expires within 7 days.",
          "The app also keeps a few things in your browser's own storage so it works: that you are signed in, your light or dark theme, a pending invitation code, and small preferences such as your daily streak. We do not use advertising cookies.",
        ],
      },
      {
        heading: "How long we keep things",
        bullets: [
          "Your account and what you share stay until you delete them or your account is closed.",
          "Stories disappear from view after 24 hours unless you pin them to a highlight.",
          "An approved bidder verification lasts 12 months and then needs renewing.",
          "Records of orders, payments, disputes and reports are kept after an account closes where we need them for accounts, legal duties or to prevent fraud.",
        ],
      },
      {
        heading: "Your choices and rights",
        bullets: [
          "In the app you can edit your profile, delete your posts, make your profile private, choose audiences, choose who can message you and block members.",
          "You can ask us for a copy of your information, to correct it, or to delete your account and information. Depending on where you live you may have further rights, including to object and to complain to your data protection authority.",
        ],
      },
      {
        heading: "Age",
        paragraphs: [
          `${app} is not for anyone under ${MIN_MEMBER_AGE}. If we learn that a member is younger, we close the account.`,
        ],
      },
    ],
  },
  {
    slug: "guidelines",
    path: "/guidelines",
    title: "Community Guidelines",
    summary: "How we expect members to treat each other and what is not allowed.",
    sections: [
      {
        heading: "The short version",
        paragraphs: [
          `${app} is for sharing music and moments with people you choose, and for buying and selling honestly. Be yourself, be kind, and only share what is yours to share.`,
        ],
      },
      {
        heading: "Respect other members",
        bullets: [
          "No harassment, bullying, threats or hate towards anyone because of who they are.",
          "No sexual content involving anyone under 18, and no sexual content shared without the consent of the people in it.",
          "Do not share someone else's private details, messages or images without their agreement.",
          "Respect a block, a declined follow request and a member's choice about who may message them. Do not create another account to get round them.",
        ],
      },
      {
        heading: "Be real",
        bullets: [
          "No fake accounts or pretending to be another person, artist or brand.",
          "No spam, fake followers, fake likes, or misleading links.",
          "Official and verified accounts must be who they say they are.",
        ],
      },
      {
        heading: "Share only what you have the right to",
        paragraphs: [
          "Upload songs, videos and images that are your own or that you have permission to use. If you believe your work has been used without permission, report it and we will look into it and remove it where the claim is sound.",
        ],
      },
      {
        heading: "Live rooms and voice",
        bullets: [
          "The host is responsible for their room and can approve or remove guests.",
          "The same rules apply on camera, on microphone, in chat and in voice notes as in posts.",
          "Do not record or re-share a room without everyone's agreement.",
        ],
      },
      {
        heading: "Selling and bidding",
        bullets: [
          "Describe items truthfully, with your own photos. No counterfeit, stolen, unsafe or illegal items, and nothing you are not allowed to sell.",
          "Do not bid on your own items, ask others to bid for you to push the price up, or bid without meaning to pay.",
          "Keep payment inside the app. Asking a buyer to pay another way removes their protection and is not allowed.",
          "No scams, and no pressure on a buyer or seller to cancel a dispute or leave a review.",
        ],
      },
      {
        heading: "Reporting",
        paragraphs: [
          "Use Report on a post, profile, story, item or live room to tell us about a scam, a fake or prohibited item, harassment, spam, a fake account or anything suspicious. Reports are reviewed by our team and the person you report is not told who reported them.",
        ],
      },
      {
        heading: "What happens when rules are broken",
        paragraphs: [
          "Depending on how serious it is, we may remove the content or listing, warn the member, pause their selling, hold a payout, or suspend or close the account. Serious harm may be reported to the authorities.",
        ],
      },
    ],
  },
  {
    slug: "protection",
    path: "/protection",
    title: "Buyer & Seller Protection",
    summary: "How auctions, payment, delivery, refunds, disputes and payouts work.",
    sections: [
      {
        heading: "How a sale works",
        bullets: [
          "Buy now: you pay the listed price inside the app. You need your name, contact details and a delivery address on your Buyer profile.",
          "Auction: the highest bidder when the timer ends wins and then pays inside the app.",
          "The seller sends the item and adds a tracking number. The buyer confirms when it arrives.",
          "The seller is paid after delivery is confirmed and a waiting period has passed.",
        ],
      },
      {
        heading: "Auction rules",
        bullets: [
          "Only approved bidders can bid, up to the spending limit approved for them. Approval is by our staff, never automatic.",
          "An auction opens and closes at the times the seller set. Before it opens it is shown as scheduled and nobody can bid.",
          "The first bid may equal the starting bid. Every later bid must be at least 1 above the highest bid.",
          "Bids cannot be edited or withdrawn. Sellers cannot bid on their own items.",
          "Once someone has bid, the seller cannot change the times or the starting bid. A seller may cancel an auction.",
          "When time runs out the winner is confirmed shortly afterwards; payment opens once it is confirmed.",
          "A live auction room shows the same auction and follows the same rules. Ending the live room does not end the auction.",
        ],
      },
      {
        heading: "Protection for buyers",
        bullets: [
          "Your payment is not passed to the seller straight away. It is released only after you confirm delivery and the waiting period ends.",
          `If something goes wrong you can open a case from Orders within ${DISPUTE_WINDOW_DAYS} days of paying: item not received, not as described, arrived damaged, counterfeit, or another problem.`,
          "While a case is open the seller's payout for that order is held. Our team reviews what both sides say and decides whether to refund you or close the case.",
          "Refunds go back to the card you paid with. A seller can also refund you directly at any time before or after sending.",
          "You are only protected for payments made inside the app.",
        ],
      },
      {
        heading: "What we ask of buyers",
        bullets: [
          "Pay promptly when you win an auction or choose Buy now.",
          "Keep your delivery address up to date before you pay.",
          "Confirm delivery when the item arrives, and message the seller first if there is a small problem.",
          "Open a case honestly. False claims can lead to losing bidder approval or your account.",
        ],
      },
      {
        heading: "Seller responsibilities",
        bullets: [
          `Be at least ${MIN_SELLER_AGE} and pass seller verification (identity and proof of address) before listing. Sending new documents pauses listing until they are reviewed.`,
          "Describe each item accurately, choose the right category and use your own photos.",
          "Send paid items promptly, well packed, and add the tracking number in your Seller dashboard.",
          "Answer buyers' messages and respond when a case is opened.",
          "Follow the law that applies to you as a seller, including any tax you owe on your sales.",
        ],
      },
      {
        heading: "Fees and payouts for sellers",
        bullets: [
          `We keep ${SELLER_FEE_PERCENT}% of each sale. There is no charge for listing.`,
          `Your share is released ${PAYOUT_WAIT_DAYS} days after the buyer confirms delivery. For new sellers it is ${NEW_SELLER_PAYOUT_WAIT_DAYS} days, and it can be longer while an account is under review.`,
          "Payouts go to the bank account you connect through Stripe. Earnings are recorded from the moment of sale and paid once a bank account is connected.",
          "A payout is held while a case is open on that order. If an order is refunded, the seller's share of it is returned to the buyer.",
          "A suspended seller cannot list new items.",
        ],
      },
      {
        heading: "How cases are decided",
        paragraphs: [
          "A member of our team looks at the order, the tracking information, the messages about the item and what each side tells us. We may ask for photos or other proof. The outcome is a refund to the buyer or the case being closed in the seller's favour, and both sides are told. This is in addition to, not instead of, any rights you have under consumer law or with your card provider.",
        ],
      },
    ],
  },
];

export const policyBySlug = (slug: string | undefined) => POLICIES.find((p) => p.slug === slug);
