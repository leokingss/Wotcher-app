import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { ThemeProvider } from "@/hooks/useTheme";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import PageTransition from "@/components/PageTransition";
import MiniPlayer from "@/components/MiniPlayer";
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
import Wallet from "./pages/Wallet";
import Playlist from "./pages/Playlist";
import LiveIndex from "./pages/LiveIndex";
import LiveRoom from "./pages/LiveRoom";
import ProtectedRoute from "@/components/ProtectedRoute";
import BottomNav from "@/components/BottomNav";
import Root from "./pages/Root";
import Profile from "./pages/Profile";
import Search from "./pages/Search";
import Activity from "./pages/Activity";
import Create from "./pages/Create";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import Messages from "./pages/Messages";
import Conversation from "./pages/Conversation";
import NotFound from "./pages/NotFound";
import Unsubscribe from "./pages/Unsubscribe";
import AdminEmails from "./pages/AdminEmails";
import AdminSellers from "./pages/AdminSellers";
import ListDetail from "./pages/ListDetail";
import Logos from "./pages/Logos";
import Charts from "./pages/Charts";
import Labs from "./pages/Labs";
import Showcase from "./pages/Showcase";
import BidderRegistration from "./pages/BidderRegistration";
import SellerPayouts from "./pages/SellerPayouts";
import Orders from "./pages/Orders";
import Marketplace from "./pages/Marketplace";
import BuyerProfile from "./pages/BuyerProfile";
import BuyerDashboard from "./pages/BuyerDashboard";
import SellerDashboard from "./pages/SellerDashboard";
import SellerVerification from "./pages/SellerVerification";
import AdminSellerVerification from "./pages/AdminSellerVerification";
import AdminBidders from "./pages/AdminBidders";
import AdminHome from "./pages/AdminHome";
import AdminReports from "./pages/AdminReports";
import AdminDisputes from "./pages/AdminDisputes";
import AdminOrders from "./pages/AdminOrders";
import InviteFriends from "./pages/InviteFriends";
import AdminInvites from "./pages/AdminInvites";
import Policies from "./pages/Policies";
import { useNotificationToasts } from "@/hooks/useNotificationToasts";
import ErrorBanner from "@/components/ErrorBanner";
import DevPanel from "@/components/DevPanel";
import { AppTourProvider } from "@/hooks/useAppTour";
import AppTourOverlay from "@/components/AppTourOverlay";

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
        <Route path="/showcase" element={<Showcase />} />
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
