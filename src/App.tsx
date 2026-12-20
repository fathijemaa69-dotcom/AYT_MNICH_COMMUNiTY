import { SpeedInsights } from '@vercel/speed-insights/react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { OnboardingModal } from './components/modals/OnboardingModal.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { ExplorePage } from './pages/ExplorePage.tsx';
import { FeedPage } from './pages/FeedPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { FriendsPage } from './pages/FriendsPage.tsx';
import { MessagesPage } from './pages/MessagesPage.tsx';
import { CommunitiesPage } from './pages/CommunitiesPage.tsx';
import { ServersPage } from './pages/ServersPage.tsx';
import { GamingPage } from './pages/GamingPage.tsx';
import { VideosPage } from './pages/VideosPage.tsx';
import { MarketplacePage } from './pages/MarketplacePage.tsx';
import { NotificationsPage } from './pages/NotificationsPage.tsx';
import { SearchPage } from './pages/SearchPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { LibraryPage } from './pages/LibraryPage.tsx';
import { CreatorStudioPage } from './pages/CreatorStudioPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { HelpPage } from './pages/HelpPage.tsx';
import { SubscriptionsPage } from './pages/SubscriptionsPage.tsx';

function RouteView() {
  const { routeId } = useApp();

  switch (routeId) {
    case 'home':
      return <HomePage />;
    case 'explore':
      return <ExplorePage />;
    case 'feed':
      return <FeedPage />;
    case 'profile':
      return <ProfilePage />;
    case 'friends':
      return <FriendsPage />;
    case 'messages':
      return <MessagesPage />;
    case 'communities':
      return <CommunitiesPage mode="all" />;
    case 'servers':
      return <ServersPage />;
    case 'groups':
      return <CommunitiesPage mode="group" />;
    case 'gaming':
      return <GamingPage />;
    case 'videos':
      return <VideosPage />;
    case 'marketplace':
      return <MarketplacePage section="marketplace" />;
    case 'design_market':
      return <MarketplacePage section="design_market" />;
    case 'subscriptions':
      return <SubscriptionsPage />;
    case 'notifications':
      return <NotificationsPage />;
    case 'search':
      return <SearchPage />;
    case 'settings':
      return <SettingsPage />;
    case 'library':
      return <LibraryPage />;
    case 'creator_studio':
      return <CreatorStudioPage />;
    case 'admin':
      return <AdminPage />;
    case 'help':
      return <HelpPage />;
    default:
      return <HomePage />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <AppShell>
        <RouteView />
      </AppShell>
      <OnboardingModal />
      <SpeedInsights />
    </AppProvider>
  );
}
