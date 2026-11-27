import React, { useState, useEffect } from 'react';
import { X, MapPin, AlertTriangle, MessageCircle, Edit3, Trash2, Clock, ShieldCheck } from 'lucide-react';
import { Listing, Claim } from '../types';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useNotifications } from '../context/NotificationContext';
import { dbService } from '../services/db';
import { formatDate, formatRelativeTime, getCampusPlaceholderImage, getListingStatusStyle } from '../utils/formatters';

interface ItemDetailModalProps {
  listing: Listing | null;
  onClose: () => void;
  onOpenClaimModal: (listing: Listing) => void;
  onOpenEditModal: (listing: Listing) => void;
  onOpenReportModal: (type: 'listing' | 'user', id: string, ownerId: string, ownerName: string, snippet: string) => void;
  onListingUpdated: () => void;
  onListingDeleted?: () => void;
}

/**
 * Detail modal for a found-item listing.
 * Finders use it to manage claims, status transitions, and item return confirmation;
 * Lookers use it to submit a claim, check claim status, or report violations.
 */
export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  listing,
  onClose,
  onOpenClaimModal,
  onOpenEditModal,
  onOpenReportModal,
  onListingUpdated,
  onListingDeleted,
}) => {
  const { user } = useAuth();
  const { openChatForClaim, openChatWithConversation, refreshConversations, conversations } = useChat();
  const { refreshNotifications } = useNotifications();

  const [claimError, setClaimError] = useState('');
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [statusActionLoading, setStatusActionLoading] = useState(false);

  const isOwner = Boolean(user && listing && user.id === listing.finderId);

  const loadClaims = async () => {
    if (!listing) return;
    try {
      setClaims(await dbService.getClaimsForListing(listing.id));
      setClaimError('');
    } catch (error) {
      setClaimError(error instanceof Error ? error.message : 'Could not load claims.');
    } finally {
      setLoadingClaims(false);
    }
  };

  useEffect(() => {
    if (!listing || !user) {
      setClaims([]);
      setLoadingClaims(false);
      return;
    }

    setLoadingClaims(true);
    void loadClaims();
    const timer = setInterval(() => void loadClaims(), 5000);
    return () => clearInterval(timer);
  }, [listing?.id, user?.id, listing?.status, conversations.length]);

  if (!listing) return null;

  const handleUpdateStatus = async (newStatus: Listing['status']) => {
    if (!isOwner) return;
    setStatusActionLoading(true);
    try {
      if (newStatus === 'Returned' && !window.confirm('Confirm that you have handed this item back to its accepted owner.')) {
        return;
      }
      await dbService.updateListingStatus(
        listing.id,
        newStatus,
        newStatus === 'Returned' && user ? { confirmedBy: user.id } : undefined
      );
      onListingUpdated();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setStatusActionLoading(false);
    }
  };

  const handleClaimStatusChange = async (claimId: string, newStatus: 'Accepted' | 'Rejected') => {
    if (statusActionLoading) return;
    setStatusActionLoading(true);
    setClaimError('');
    try {
      await dbService.updateClaimStatus(claimId, newStatus);
      onListingUpdated();
      await loadClaims();
      void refreshConversations();
      void refreshNotifications();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Failed to update claim.');
    } finally {
      setStatusActionLoading(false);
    }
  };

  const handleDeleteListing = async () => {
    if (!isOwner || statusActionLoading) return;
    if (!window.confirm('Delete this listing permanently? This will remove the listing and any claims or conversations for it.')) {
      return;
    }
    setStatusActionLoading(true);
    setClaimError('');
    try {
      await dbService.deleteListing(listing.id);
      onClose();
      onListingDeleted?.();
      void refreshConversations();
      void refreshNotifications();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Failed to delete listing.');
    } finally {
      setStatusActionLoading(false);
    }
  };

  const activeClaim = claims.find((c) => c.status !== 'Rejected');
  const existingConversation = user
    ? conversations.find((c) => c.listingId === listing.id && c.claimantId === user.id)
    : undefined;
  const hasSubmittedClaim = Boolean(activeClaim || (claims.length === 0 && existingConversation));

  const statusBadge = getListingStatusStyle(listing.status);
  const nextStatusActions =
    listing.status === 'Available'
      ? (['Pending'] as const)
      : listing.status === 'Pending'
      ? (['Available'] as const)
      : listing.status === 'Claimed'
      ? (['Returned'] as const)
      : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="relative bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-neutral-200 overflow-hidden my-auto max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-neutral-700 bg-neutral-100 px-2.5 py-1 rounded-lg">
              {listing.category}
            </span>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${statusBadge.bg}`}>
              {listing.status}
            </span>
          </div>

          <button
            aria-label="Close dialog"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5 flex-1">
          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <div className="w-full sm:w-48 h-44 sm:h-48 rounded-2xl overflow-hidden bg-neutral-100 border border-neutral-200 shrink-0">
              <img
                src={listing.photoUrl || getCampusPlaceholderImage(listing.category, listing.title)}
                alt={listing.title}
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = getCampusPlaceholderImage(listing.category, listing.title);
                }}
              />
            </div>

            <div className="flex-1 min-w-0 space-y-2.5">
              <h2 className="text-base sm:text-lg font-bold text-neutral-900 leading-snug">
                {listing.title}
              </h2>

              <div className="space-y-1 text-xs text-neutral-600">
                <div className="flex items-center gap-1.5 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-sjsu-600 shrink-0" />
                  <span>{listing.locationFound}</span>
                </div>
                <div className="flex items-center gap-1.5 text-neutral-400">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Found on {formatDate(listing.dateFound)} ({formatRelativeTime(listing.createdAt)})
                  </span>
                </div>
              </div>

              <div className="bg-neutral-50 p-3 rounded-xl border border-neutral-100 text-xs text-neutral-700 leading-relaxed whitespace-pre-line">
                {listing.description}
              </div>

              <div className="text-[11px] text-neutral-400 pt-0.5">
                Reported by <span className="font-semibold text-neutral-700">{listing.finderName}</span>
              </div>
            </div>
          </div>

          {claimError && (
            <p role="alert" className="text-xs text-red-600">
              {claimError}
            </p>
          )}

          {!isOwner && (
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-neutral-100">
              <div className="text-[11px] text-neutral-500">
                {hasSubmittedClaim
                  ? 'You have already submitted an ownership claim for this item.'
                  : 'To claim, describe proof of ownership only the true owner would know.'}
              </div>

              {hasSubmittedClaim ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (activeClaim) {
                      void openChatForClaim(activeClaim.id);
                    } else if (existingConversation) {
                      void openChatWithConversation(existingConversation.id);
                    }
                  }}
                  className="w-full sm:w-auto px-5 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors shrink-0 flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Open Chat</span>
                </button>
              ) : (
                <button
                  onClick={() => onOpenClaimModal(listing)}
                  disabled={loadingClaims || listing.status !== 'Available'}
                  className="w-full sm:w-auto px-5 py-2.5 bg-sjsu-600 hover:bg-sjsu-700 disabled:bg-neutral-200 text-white font-bold text-xs rounded-xl shadow-xs transition-colors shrink-0 flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {listing.status === 'Available' ? 'Submit Ownership Claim' : 'Claims closed'}
                  </span>
                </button>
              )}
            </div>
          )}

          {isOwner && (
            <div className="pt-3 border-t border-neutral-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Finder Controls
                </span>
                <div className="flex items-center gap-3">
                  <button
                    disabled={listing.status === 'Returned' || statusActionLoading}
                    onClick={() => onOpenEditModal(listing)}
                    className="text-xs font-semibold text-sjsu-600 hover:text-sjsu-700 flex items-center gap-1 disabled:opacity-50"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Listing</span>
                  </button>
                  <button
                    type="button"
                    disabled={statusActionLoading}
                    onClick={handleDeleteListing}
                    className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Listing</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-neutral-500">Change Status:</span>
                {nextStatusActions.map((st) => (
                  <button
                    key={st}
                    onClick={() => handleUpdateStatus(st)}
                    disabled={statusActionLoading || listing.status === st}
                    className="px-3 py-1 rounded-lg text-xs font-semibold transition-colors bg-neutral-100 hover:bg-neutral-200 text-neutral-700"
                  >
                    {st === 'Returned'
                      ? 'Confirm item returned'
                      : st === 'Pending'
                      ? 'Review claims (Pending)'
                      : 'Reopen as Available'}
                  </button>
                ))}
              </div>

              {claims.length > 0 && (
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-bold text-neutral-800">Claims Received ({claims.length})</span>
                  <div className="space-y-2">
                    {claims.map((claim) => (
                      <div
                        key={claim.id}
                        className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-neutral-900">{claim.claimantName}</span>
                          <span className="text-[10px] font-semibold text-neutral-500">{claim.status}</span>
                        </div>
                        <p className="text-neutral-500">
                          {claim.claimantEmail} · {new Date(claim.createdAt).toLocaleString()}
                        </p>
                        <p className="text-neutral-600 text-xs italic">"{claim.proofDescription}"</p>
                        <div className="flex items-center gap-2 pt-1">
                          {claim.status === 'Pending' && listing.status !== 'Returned' && (
                            <>
                              <button
                                disabled={statusActionLoading || (listing.status !== 'Available' && listing.status !== 'Pending')}
                                title="Accept this claimant"
                                onClick={() => handleClaimStatusChange(claim.id, 'Accepted')}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold"
                              >
                                Accept Claim
                              </button>
                              <button
                                disabled={statusActionLoading}
                                onClick={() => handleClaimStatusChange(claim.id, 'Rejected')}
                                className="px-3 py-1 bg-neutral-200 hover:bg-neutral-300 disabled:opacity-50 text-neutral-700 rounded-lg text-xs font-semibold"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            onClick={async () => {
                              onClose();
                              await openChatForClaim(claim.id);
                            }}
                            className="px-3 py-1 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1 ml-auto"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Message</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!isOwner && claims.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <h3 className="text-xs font-bold">Your claims</h3>
              {claims.map((claim) => (
                <div key={claim.id} className="text-xs bg-neutral-50 p-3 rounded-xl">
                  <p>
                    {claim.status} · {new Date(claim.createdAt).toLocaleString()}
                  </p>
                  <p>{claim.proofDescription}</p>
                  <button
                    className="mt-2 text-sjsu-600 font-semibold"
                    onClick={() => {
                      onClose();
                      void openChatForClaim(claim.id);
                    }}
                  >
                    Open conversation
                  </button>
                </div>
              ))}
            </div>
          )}

          {listing.status === 'Returned' && (
            <p className="text-xs text-emerald-700">
              Returned {listing.returnDate ? new Date(listing.returnDate).toLocaleString() : ''}. This record is read-only.
            </p>
          )}

          <div className="pt-1 text-right space-x-3">
            {user && !isOwner && (
              <button
                className="text-[11px] text-neutral-400 hover:text-red-600"
                onClick={() => {
                  onClose();
                  onOpenReportModal('user', listing.finderId, listing.finderId, listing.finderName, listing.finderName);
                }}
              >
                Report account
              </button>
            )}
            <button
              onClick={() => {
                onClose();
                onOpenReportModal('listing', listing.id, listing.finderId, listing.finderName, listing.title);
              }}
              className="text-[11px] text-neutral-400 hover:text-red-600 transition-colors inline-flex items-center gap-1"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>Report violation or inaccurate listing</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
