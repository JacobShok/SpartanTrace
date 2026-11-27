import React, { useState, useEffect, useCallback } from 'react';
import { Sparkles, Plus, ShieldCheck, Search, RotateCcw } from 'lucide-react';
import { Listing } from './types';
import { dbService } from './services/db';
import { dateBounds } from './utils/listings';
import { useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { RegistryHeader } from './components/RegistryHeader';
import { FilterDrawer } from './components/FilterDrawer';
import { ItemCard } from './components/ItemCard';
import { ItemListView } from './components/ItemListView';
import { ItemDetailModal } from './components/ItemDetailModal';
import { PostItemModal } from './components/PostItemModal';
import { EditItemModal } from './components/EditItemModal';
import { ClaimModal } from './components/ClaimModal';
import { ChatDrawer } from './components/ChatDrawer';
import { AlertsModal } from './components/AlertsModal';
import { NotificationsModal } from './components/NotificationsModal';
import { ReportModal } from './components/ReportModal';
import { AuthModal } from './components/AuthModal';
import { SupabaseModal } from './components/SupabaseModal';

const AdminPanelModal = React.lazy(() =>
  import('./components/AdminPanelModal').then((module) => ({ default: module.AdminPanelModal }))
);

/** Root application coordinating search/filtering, listings, claims, messaging, alerts, and admin views. */
export const App: React.FC = () => {
  const { user, isAuthenticated, authError } = useAuth();

  // Search and filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedLocation, setSelectedLocation] = useState('All');
  const [dateRange, setDateRange] = useState('all');
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'relevance' | 'newest'>('relevance');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'pending'>('all');
  const [viewMode, setViewMode] = useState<'all' | 'my-listings' | 'my-claims'>('all');
  const [viewLayout, setViewLayout] = useState<'grid' | 'list'>('grid');

  // Registry data
  const [listings, setListings] = useState<Listing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const requestId = React.useRef(0);

  // Modal and drawer visibility
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [publishedListing, setPublishedListing] = useState<Listing | null>(null);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [claimingListing, setClaimingListing] = useState<Listing | null>(null);
  const [isAlertsModalOpen, setIsAlertsModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);

  const [reportData, setReportData] = useState<{
    contentType: 'listing' | 'message' | 'user';
    contentId: string;
    ownerId: string;
    ownerName: string;
    contentSnippet: string;
  } | null>(null);

  const fetchListings = useCallback(async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
      setLoadError('');
    }
    const request = ++requestId.current;

    try {
      const { dateFrom, dateTo } =
        dateRange === 'custom'
          ? { dateFrom: customDateFrom || undefined, dateTo: customDateTo || undefined }
          : dateBounds(dateRange);

      const items = await dbService.getListings({
        keyword: searchTerm,
        category: selectedCategory,
        location: selectedLocation,
        dateFrom,
        dateTo,
        sort: sortBy,
        includeReturned: viewMode === 'my-listings',
        finderId: viewMode === 'my-listings' ? user?.id : undefined,
        claimantId: viewMode === 'my-claims' ? user?.id : undefined,
      });

      let processed = items;
      if (statusFilter === 'available') {
        processed = processed.filter((item) => item.status === 'Available');
      } else if (statusFilter === 'pending') {
        processed = processed.filter((item) => item.status === 'Pending');
      }

      if (request === requestId.current) {
        setListings(processed);
        setLoadError('');
      }
    } catch (error) {
      if (request === requestId.current) {
        if (!silent) setListings([]);
        setLoadError(error instanceof Error ? error.message : 'Could not load listings.');
      }
    } finally {
      if (request === requestId.current && !silent) {
        setIsLoading(false);
      }
    }
  }, [searchTerm, selectedCategory, selectedLocation, dateRange, customDateFrom, customDateTo, sortBy, statusFilter, viewMode, user]);

  useEffect(() => {
    void fetchListings();
    const timer = setInterval(() => void fetchListings(true), 30000);
    return () => clearInterval(timer);
  }, [fetchListings]);

  // Reset user-specific views and open modals on sign-out.
  useEffect(() => {
    if (!isAuthenticated) {
      setPublishedListing(null);
      setViewMode('all');
      setSelectedListing(null);
      setIsPostModalOpen(false);
      setEditingListing(null);
      setClaimingListing(null);
      setIsAlertsModalOpen(false);
      setIsNotificationsOpen(false);
      setIsAdminModalOpen(false);
      setReportData(null);
    }
  }, [isAuthenticated]);

  // Keep the open detail modal synced with backend status changes.
  useEffect(() => {
    if (!selectedListing) return;
    let cancelled = false;
    const id = selectedListing.id;

    const refresh = async () => {
      try {
        const current = await dbService.getListingById(id);
        if (!cancelled) {
          setSelectedListing((previous) =>
            previous?.id !== id ? previous : !current || current.isRemoved ? null : current
          );
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : 'Could not refresh item.');
        }
      }
    };

    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [selectedListing?.id, user?.id]);

  const activeFilterCount =
    (selectedCategory !== 'All' ? 1 : 0) +
    (selectedLocation !== 'All' ? 1 : 0) +
    (dateRange !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'relevance' ? 1 : 0);

  const resetAllFilters = () => {
    setSelectedCategory('All');
    setSelectedLocation('All');
    setDateRange('all');
    setCustomDateFrom('');
    setCustomDateTo('');
    setStatusFilter('all');
    setSortBy('relevance');
    setSearchTerm('');
  };

  const hasFilterActive = activeFilterCount > 0 || Boolean(searchTerm);

  const requireAuthThen = (openAction: () => void) => {
    if (!isAuthenticated) {
      setIsAuthModalOpen(true);
    } else {
      openAction();
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50/70 flex flex-col text-neutral-800">
      <Navbar
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onOpenFilterDrawer={() => setIsFilterDrawerOpen(true)}
        activeFilterCount={activeFilterCount}
        onOpenPostModal={() => requireAuthThen(() => setIsPostModalOpen(true))}
        onOpenAlertsModal={() => requireAuthThen(() => setIsAlertsModalOpen(true))}
        onOpenAdminModal={() => setIsAdminModalOpen(true)}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenSupabaseModal={() => setIsSupabaseModalOpen(true)}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 w-full space-y-5">
        {publishedListing && (
          <div
            role="status"
            className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800 flex items-center gap-3 flex-wrap"
          >
            <p>Your found item was published successfully.</p>
            <button className="underline font-semibold" onClick={() => setSelectedListing(publishedListing)}>
              View published listing
            </button>
            <button
              aria-label="Dismiss publication confirmation"
              className="ml-auto text-xs text-emerald-700 hover:underline"
              onClick={() => setPublishedListing(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {authError && (
          <p role="alert" className="p-3 bg-amber-50 text-amber-900 rounded-xl text-sm">
            {authError}
          </p>
        )}

        {loadError && (
          <div role="alert" className="p-4 bg-amber-50 text-amber-900 rounded-xl text-sm space-y-2">
            <p>{loadError}</p>
            <button className="underline font-semibold" onClick={() => setIsSupabaseModalOpen(true)}>
              Database Settings
            </button>
            <button className="underline ml-4" onClick={() => void fetchListings()}>
              Retry
            </button>
          </div>
        )}

        {isAuthenticated && (
          <div className="flex gap-2 text-xs">
            {(['all', 'my-listings', 'my-claims'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => {
                  setViewMode(mode);
                  resetAllFilters();
                }}
                className={`px-3 py-2 rounded-lg ${
                  viewMode === mode ? 'bg-sjsu-600 text-white' : 'bg-white border'
                }`}
              >
                {mode === 'all' ? 'All items' : mode === 'my-listings' ? 'My listings' : 'My claims'}
              </button>
            ))}
          </div>
        )}

        <RegistryHeader
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          selectedLocation={selectedLocation}
          onLocationChange={setSelectedLocation}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          searchTerm={searchTerm}
          onClearSearch={() => setSearchTerm('')}
          totalResults={listings.length}
          onOpenFilterDrawer={() => setIsFilterDrawerOpen(true)}
          activeFilterCount={activeFilterCount}
          viewLayout={viewLayout}
          onViewLayoutChange={setViewLayout}
          onOpenAlertsModal={() => requireAuthThen(() => setIsAlertsModalOpen(true))}
          onResetFilters={resetAllFilters}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          viewMode={viewMode}
        />

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div
                key={n}
                className="bg-white rounded-2xl border border-neutral-200/60 p-4 h-72 animate-pulse flex flex-col justify-between"
              >
                <div className="bg-neutral-100 aspect-4/3 rounded-xl mb-3" />
                <div className="space-y-2">
                  <div className="h-4 bg-neutral-100 rounded w-3/4" />
                  <div className="h-3 bg-neutral-100 rounded w-1/2" />
                  <div className="h-3 bg-neutral-100 rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : loadError ? null : listings.length === 0 ? (
          <div className="py-20 text-center max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 bg-sjsu-50 text-sjsu-600 rounded-2xl flex items-center justify-center mx-auto border border-sjsu-100">
              {hasFilterActive ? (
                <Search className="w-6 h-6 text-sjsu-600" />
              ) : (
                <ShieldCheck className="w-6 h-6 text-sjsu-600" />
              )}
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-bold text-neutral-900">
                {hasFilterActive ? 'No matching items found' : 'Campus registry is clear'}
              </h3>
              <p className="text-xs text-neutral-500 leading-relaxed max-w-sm mx-auto">
                {hasFilterActive
                  ? 'No active items match your current filter settings. Try resetting filters or search terms.'
                  : 'No lost items are currently registered on campus. If you found or turned in an item at a campus facility, report it below.'}
              </p>
            </div>

            <div className="pt-2 flex items-center justify-center gap-2.5">
              {hasFilterActive ? (
                <button
                  onClick={resetAllFilters}
                  className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset filters</span>
                </button>
              ) : (
                <button
                  onClick={() => requireAuthThen(() => setIsPostModalOpen(true))}
                  className="px-4 py-2.5 bg-sjsu-600 hover:bg-sjsu-700 text-white text-xs font-bold rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Report Found Item</span>
                </button>
              )}

              <button
                onClick={() => requireAuthThen(() => setIsAlertsModalOpen(true))}
                className="px-4 py-2.5 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold rounded-xl border border-neutral-200 shadow-2xs transition-colors flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-sjsu-gold" />
                <span>Set match alert</span>
              </button>
            </div>
          </div>
        ) : viewLayout === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {listings.map((item) => (
              <ItemCard
                key={item.id}
                listing={item}
                onClick={() => setSelectedListing(item)}
                isOwner={user?.id === item.finderId}
              />
            ))}
          </div>
        ) : (
          <ItemListView
            listings={listings}
            onSelectListing={(item) => setSelectedListing(item)}
            currentUserId={user?.id}
          />
        )}
      </main>

      <footer className="bg-white border-t border-neutral-200/80 py-5 text-xs text-neutral-500 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-neutral-900">SpartanTrace</span>
            <span className="text-neutral-300">|</span>
            <span className="text-neutral-500">San José State University Lost &amp; Found Network</span>
          </div>
          <div className="text-[11px] text-neutral-400">
            For emergencies or suspected theft, contact SJSU University Police Department (UPD)
          </div>
        </div>
      </footer>

      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedLocation={selectedLocation}
        onLocationChange={setSelectedLocation}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        sortBy={sortBy}
        customDateFrom={customDateFrom}
        customDateTo={customDateTo}
        onCustomDateFromChange={setCustomDateFrom}
        onCustomDateToChange={setCustomDateTo}
        onSortChange={setSortBy}
        totalResults={listings.length}
        onReset={resetAllFilters}
      />

      {selectedListing && (
        <ItemDetailModal
          listing={selectedListing}
          onClose={() => setSelectedListing(null)}
          onOpenClaimModal={(item) => requireAuthThen(() => setClaimingListing(item))}
          onOpenEditModal={(item) => setEditingListing(item)}
          onOpenReportModal={(type, id, ownerId, ownerName, snippet) => {
            requireAuthThen(() => {
              setReportData({
                contentType: type,
                contentId: id,
                ownerId,
                ownerName,
                contentSnippet: snippet,
              });
            });
          }}
          onListingUpdated={() => {
            void fetchListings();
            if (selectedListing) {
              dbService
                .getListingById(selectedListing.id)
                .then((l) => setSelectedListing(l))
                .catch((e) => setLoadError(e.message));
            }
          }}
          onListingDeleted={() => {
            setSelectedListing(null);
            setPublishedListing((prev) => (prev?.id === selectedListing.id ? null : prev));
            void fetchListings();
          }}
        />
      )}

      {isPostModalOpen && (
        <PostItemModal
          onClose={() => setIsPostModalOpen(false)}
          onSuccess={(listing) => {
            setPublishedListing(listing);
            void fetchListings();
          }}
        />
      )}

      {editingListing && (
        <EditItemModal
          listing={editingListing}
          onClose={() => setEditingListing(null)}
          onSuccess={(updated) => {
            void fetchListings();
            setSelectedListing(updated);
          }}
        />
      )}

      {claimingListing && (
        <ClaimModal
          listing={claimingListing}
          onClose={() => setClaimingListing(null)}
          onSuccess={() => void fetchListings()}
        />
      )}

      <ChatDrawer
        onOpenReportModal={(type, id, ownerId, ownerName, snippet) => {
          setReportData({
            contentType: type,
            contentId: id,
            ownerId,
            ownerName,
            contentSnippet: snippet,
          });
        }}
      />

      {isAlertsModalOpen && <AlertsModal onClose={() => setIsAlertsModalOpen(false)} />}

      {isNotificationsOpen && (
        <NotificationsModal
          onClose={() => setIsNotificationsOpen(false)}
          onOpenListing={async (id) => {
            const item = await dbService.getListingById(id);
            if (item && !item.isRemoved) setSelectedListing(item);
            else setLoadError('This listing is no longer available.');
          }}
        />
      )}

      {reportData && (
        <ReportModal
          reportData={reportData}
          onClose={() => setReportData(null)}
          onSuccess={() => {}}
        />
      )}

      {isAdminModalOpen && (
        <React.Suspense
          fallback={
            <div role="status" className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center">
              <p className="bg-white rounded-xl p-5 text-sm">Loading administration…</p>
            </div>
          }
        >
          <AdminPanelModal
            onClose={() => setIsAdminModalOpen(false)}
            onRefreshListings={() => void fetchListings()}
          />
        </React.Suspense>
      )}

      {isAuthModalOpen && <AuthModal onClose={() => setIsAuthModalOpen(false)} />}

      {isSupabaseModalOpen && (
        <SupabaseModal
          onClose={() => setIsSupabaseModalOpen(false)}
          onConfigUpdated={() => void fetchListings()}
        />
      )}
    </div>
  );
};

export default App;
