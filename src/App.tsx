import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { ThemeProvider } from "@/hooks/useTheme";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import PageTransition, { ScreenLoading } from "@/components/PageTransition";
import MiniPlayer from "@/components/MiniPlayer";
import SignupRefusedNotice from "@/components/SignupRefusedNotice";
import { PlayerProvider } from "@/hooks/usePlayer";
import { SavedListsProvider } from "@/hooks/useSavedLists";
import { ChartsProvider } from "@/hooks/useChartsStore";
import { MusicMetaProvider } from "@/hooks/useMusicMeta";
import { LiveProvider } from "@/hooks/useLiveStore";
import { WalletProvider } from "@/hooks/useWallet";
import { OfficialProvider } from "@/hooks/useOfficial";
import { GroupBuysProvider } from "@/hooks/useGroupBuys";
import { NotificationCenterProvider } from "@/hooks/useNotificationCenter";
import { PredictProvider } from "@/hooks/usePredictStore";
import ProtectedRoute from "@/components/ProtectedRoute";
import BottomNav from "@/components/BottomNav";
import { useNotificationToasts } from "@/hooks/useNotificationToasts";
import ErrorBanner from "@/components/ErrorBanner";
import DevPanel from "@/components/DevPanel";
import { AppTourProvider } from "@/hooks/useAppTour";
import AppTourOverlay from "@/components/AppTourOverlay";

// Each screen downloads only when it is first opened, so a slow connection
// does not wait for the whole app before showing anything.
const Wallet = lazy(() => import("./pages/Wallet"));
const Playlist = lazy(() => import("./pages/Playlist"));
const LiveIndex = lazy(() => import("./pages/LiveIndex"));
const LiveRoom = lazy(() => import("./pages/LiveRoom"));
const Root = lazy(() => import("./pages/Root"));
const Profile = lazy(() => import("./pages/Profile"));
const Search = lazy(() => import("./pages/Search"));
const Activity = lazy(() => import("./pages/Activity"));
const Create = lazy(() => import("./pages/Create"));
const Auth = lazy(() => import("./pages/Auth"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Messages = lazy(() => import("./pages/Messages"));
const Conversation = lazy(() => import("./pages/Conversation"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe"));
const AdminEmails = lazy(() => import("./pages/AdminEmails"));
const AdminSellers = lazy(() => import("./pages/AdminSellers"));
const ListDetail = lazy(() => import("./pages/ListDetail"));
const Logos = lazy(() => import("./pages/Logos"));
const Charts = lazy(() => import("./pages/Charts"));
const Labs = lazy(() => import("./pages/Labs"));
const Showcase = lazy(() => import("./pages/Showcase"));
const BidderRegistration = lazy(() => import("./pages/BidderRegistration"));
const SellerPayouts = lazy(() => import("./pages/SellerPayouts"));
const Orders = lazy(() => import("./pages/Orders"));
const Marketplace = lazy(() => import("./pages/Marketplace"));
const BuyerProfile = lazy(() => import("./pages/BuyerProfile"));
const BuyerDashboard = lazy(() => import("./pages/BuyerDashboard"));
const SellerDashboard = lazy(() => import("./pages/SellerDashboard"));
const SellerVerification = lazy(() => import("./pages/SellerVerification"));
const AdminSellerVerification = lazy(() => import("./pages/AdminSellerVerification"));
const AdminBidders = lazy(() => import("./pages/AdminBidders"));
const AdminHome = lazy(() => import("./pages/AdminHome"));
const AdminReports = lazy(() => import("./pages/AdminReports"));
const AdminDisputes = lazy(() => import("./pages/AdminDisputes"));
const AdminOrders = lazy(() => import("./pages/AdminOrders"));
const InviteFriends = lazy(() => import("./pages/InviteFriends"));
const AdminInvites = lazy(() => import("./pages/AdminInvites"));
const Policies = lazy(() => import("./pages/Policies"));

export const queryClient = new QueryClient();

const AnimatedRoutes = () => {
  const location = useLocation();
  const { user } = useAuth();
  const hideNav = !user || location.pathname === "/auth" || location.pathname === "/join" || location.pathname === "/reset-password" || location.pathname === "/showcase" || location.pathname.startsWith("/live/");
  return (
    <>
    <main>
    <AnimatePresence mode="wait" initial={false}>
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<PageTransition><Root /></PageTransition>} />
        <Route path="/auth" element={<PageTransition><Auth /></PageTransition>} />
        <Route path="/join" element={<PageTransition><Auth join /></PageTransition>} />
        <Route path="/reset-password" element={<PageTransition><ResetPassword /></PageTransition>} />
        <Route path="/profile" element={<PageTransition><ProtectedRoute><Profile /></ProtectedRoute></PageTransition>} />
        <Route path="/profile/:username" element={<PageTransition><Profile /></PageTransition>} />
        <Route path="/search" element={<PageTransition><Search /></PageTransition>} />
        <Route path="/marketplace" element={<PageTransition><Marketplace /></PageTransition>} />
        <Route path="/charts" element={<PageTransition><Charts /></PageTransition>} />
        <Route path="/activity" element={<PageTransition><ProtectedRoute><Activity /></ProtectedRoute></PageTransition>} />
        <Route path="/create" element={<PageTransition><ProtectedRoute><Create /></ProtectedRoute></PageTransition>} />
        <Route path="/messages" element={<PageTransition><ProtectedRoute><Messages /></ProtectedRoute></PageTransition>} />
        <Route path="/messages/:conversationId" element={<PageTransition><ProtectedRoute><Conversation /></ProtectedRoute></PageTransition>} />
        <Route path="/unsubscribe" element={<PageTransition><Unsubscribe /></PageTransition>} />
        <Route path="/admin/emails" element={<PageTransition><ProtectedRoute><AdminEmails /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/sellers" element={<PageTransition><ProtectedRoute><AdminSellers /></ProtectedRoute></PageTransition>} />
        <Route path="/list/:id" element={<PageTransition><ListDetail /></PageTransition>} />
        <Route path="/logos" element={<PageTransition><Logos /></PageTransition>} />
        <Route path="/showcase" element={<Suspense fallback={<ScreenLoading />}><Showcase /></Suspense>} />
        <Route path="/labs" element={<PageTransition><Labs /></PageTransition>} />
        <Route path="/bidder-registration" element={<PageTransition><ProtectedRoute><BidderRegistration /></ProtectedRoute></PageTransition>} />
        <Route path="/payouts" element={<PageTransition><ProtectedRoute><SellerPayouts /></ProtectedRoute></PageTransition>} />
        <Route path="/seller-verification" element={<PageTransition><ProtectedRoute><SellerVerification /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/seller-verification" element={<PageTransition><ProtectedRoute><AdminSellerVerification /></ProtectedRoute></PageTransition>} />
        <Route path="/seller" element={<PageTransition><ProtectedRoute><SellerDashboard /></ProtectedRoute></PageTransition>} />
        <Route path="/buying" element={<PageTransition><ProtectedRoute><BuyerDashboard /></ProtectedRoute></PageTransition>} />
        <Route path="/buyer" element={<PageTransition><ProtectedRoute><BuyerProfile /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/bidders" element={<PageTransition><ProtectedRoute><AdminBidders /></ProtectedRoute></PageTransition>} />
        <Route path="/orders" element={<PageTransition><ProtectedRoute><Orders /></ProtectedRoute></PageTransition>} />
        <Route path="/admin" element={<PageTransition><ProtectedRoute><AdminHome /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/reports" element={<PageTransition><ProtectedRoute><AdminReports /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/disputes" element={<PageTransition><ProtectedRoute><AdminDisputes /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/orders" element={<PageTransition><ProtectedRoute><AdminOrders /></ProtectedRoute></PageTransition>} />
        <Route path="/admin/invites" element={<PageTransition><ProtectedRoute><AdminInvites /></ProtectedRoute></PageTransition>} />
        <Route path="/invite" element={<PageTransition><ProtectedRoute><InviteFriends /></ProtectedRoute></PageTransition>} />
        <Route path="/playlists/:id" element={<PageTransition><Playlist /></PageTransition>} />
        <Route path="/live" element={<PageTransition><LiveIndex /></PageTransition>} />
        <Route path="/live/:id" element={<PageTransition><LiveRoom /></PageTransition>} />
        <Route path="/wallet" element={<PageTransition><ProtectedRoute><Wallet /></ProtectedRoute></PageTransition>} />
        <Route path="/policies" element={<PageTransition><Policies /></PageTransition>} />
        <Route path="/terms" element={<PageTransition><Policies slug="terms" /></PageTransition>} />
        <Route path="/privacy" element={<PageTransition><Policies slug="privacy" /></PageTransition>} />
        <Route path="/guidelines" element={<PageTransition><Policies slug="guidelines" /></PageTransition>} />
        <Route path="/protection" element={<PageTransition><Policies slug="protection" /></PageTransition>} />
        <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
      </Routes>
    </AnimatePresence>
    </main>
    {!hideNav && <BottomNav />}
    </>
  );
};

const NotificationToastManager = () => {
  const { fetchError, retrySettings } = useNotificationToasts();

  if (!fetchError) return null;

  return (
    <ErrorBanner
      message={fetchError}
      onReload={retrySettings}
      onDismiss={retrySettings}
    />
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <AppTourProvider>
            <PlayerProvider>
              <SavedListsProvider>
              <ChartsProvider>
                <MusicMetaProvider>
                  <LiveProvider>
                    <WalletProvider>
                      <OfficialProvider>
                        <GroupBuysProvider>
                          <NotificationCenterProvider>
                            <PredictProvider>
                              <MotionConfig reducedMotion="user">
                              <TooltipProvider>
                                <Toaster />
                                <Sonner />
                                <NotificationToastManager />
                                <SignupRefusedNotice />
                                <AnimatedRoutes />
                                <DevPanel />
                                <AppTourOverlay />
                                <MiniPlayer />
                              </TooltipProvider>
                              </MotionConfig>
                            </PredictProvider>
                          </NotificationCenterProvider>
                        </GroupBuysProvider>
                      </OfficialProvider>
                    </WalletProvider>
                  </LiveProvider>
                </MusicMetaProvider>
              </ChartsProvider>
              </SavedListsProvider>
            </PlayerProvider>
          </AppTourProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
