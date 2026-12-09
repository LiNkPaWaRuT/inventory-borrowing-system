import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  buildItemsQueryUrl,
  CatalogFilterBar,
  CatalogStatusBadge,
  CatalogStatusType
} from '../components/CatalogControls';

interface Item {
  id: string;
  title: string;
  serialNumber: string;
  category: string;
  isAvailable: boolean;
  hasPendingOrActiveLoan?: boolean;
  catalogStatus?: CatalogStatusType;
}

interface Loan {
  id: string;
  itemId: string;
  status: 'REQUESTED' | 'ACTIVE' | 'RETURNED' | 'OVERDUE';
  conditionGrade?: 'GOOD' | 'FAIR' | 'DAMAGED';
  returnNotes?: string;
  penaltyFine?: number;
  dueAt?: string;
  isOverdue?: boolean;
  daysOverdue?: number;
  accruedFine?: number;
  requestedAt: string;
  checkedOutAt?: string;
  returnedAt?: string;
  item: Item;
}

export const BorrowerDashboard: React.FC = () => {
  const { token } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [myLoans, setMyLoans] = useState<Loan[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingItemId, setSubmittingItemId] = useState<string | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const itemsUrl = buildItemsQueryUrl(searchQuery, selectedCategory, selectedStatus);
      const [itemsRes, loansRes] = await Promise.all([
        fetch(itemsUrl, { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/loans/my-loans', { headers: { Authorization: `Bearer ${token}` } })
      ]);

      const itemsData = await itemsRes.json();
      const loansData = await loansRes.json();

      if (!itemsRes.ok || !itemsData.success) {
        throw new Error(itemsData.error?.message || 'Failed to fetch catalog items.');
      }

      setItems(itemsData.items);
      if (itemsData.items.length > 0) {
        setCategories((prev) => {
          const merged = new Set([...prev, ...itemsData.items.map((item: Item) => item.category)]);
          return Array.from(merged).sort();
        });
      }
      if (loansData.success) setMyLoans(loansData.loans);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to fetch inventory data.' });
    } finally {
      setLoading(false);
    }
  }, [token, searchQuery, selectedCategory, selectedStatus]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchData();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchData]);

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSelectedStatus('ALL');
  };

  const handleRequestBorrow = async (itemId: string, title: string) => {
    setFeedback(null);
    setSubmittingItemId(itemId);

    try {
      const res = await fetch('/api/loans/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ itemId })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error?.message || (typeof data.error === 'string' ? data.error : 'Failed to request borrow.'));
      }

      setFeedback({
        type: 'success',
        message: `Successfully requested "${title}"! Status is REQUESTED, awaiting Custodian checkout approval.`
      });
      await fetchData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An error occurred while submitting borrow request.'
      });
    } finally {
      setSubmittingItemId(null);
    }
  };

  const activeLoanCount = myLoans.filter(
    (loan) => loan.status === 'REQUESTED' || loan.status === 'ACTIVE'
  ).length;
  const isQuotaReached = activeLoanCount >= 2;
  const remainingQuota = Math.max(0, 2 - activeLoanCount);

  const handleToggleSelect = (itemId: string) => {
    setFeedback(null);
    setSelectedItemIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((id) => id !== itemId);
      } else {
        if (prev.length >= remainingQuota) {
          setFeedback({
            type: 'error',
            message: `Cannot select more items. Your remaining concurrent loan quota is ${remainingQuota}.`
          });
          return prev;
        }
        return [...prev, itemId];
      }
    });
  };

  const handleBatchBorrow = async () => {
    if (selectedItemIds.length === 0) return;
    setFeedback(null);
    setBatchSubmitting(true);

    try {
      const res = await fetch('/api/loans/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ itemIds: selectedItemIds })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error?.message || (typeof data.error === 'string' ? data.error : 'Failed to process batch request.'));
      }

      setFeedback({
        type: 'success',
        message: `Successfully requested batch of ${data.count} items! Status is REQUESTED, awaiting Custodian checkout approval.`
      });
      setSelectedItemIds([]);
      await fetchData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An error occurred during batch borrow request.'
      });
    } finally {
      setBatchSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      {feedback && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            fontSize: '14px',
            background: feedback.type === 'success' ? '#dcfce7' : '#fee2e2',
            color: feedback.type === 'success' ? '#166534' : '#991b1b',
            border: `1px solid ${feedback.type === 'success' ? '#86efac' : '#fca5a5'}`
          }}
        >
          {feedback.message}
        </div>
      )}

      {/* Item Catalog Section */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>📦 Equipment Catalog</h2>
              <span
                style={{
                  padding: '3px 8px',
                  borderRadius: '12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  background: isQuotaReached ? '#fee2e2' : '#e0f2fe',
                  color: isQuotaReached ? '#991b1b' : '#0369a1',
                  border: `1px solid ${isQuotaReached ? '#fca5a5' : '#bae6fd'}`
                }}
              >
                Active Quota: {activeLoanCount} / 2
              </span>
            </div>
            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
              Browse department lab hardware and request items for checkout (max 2 concurrent loans).
            </p>
          </div>
          <button
            onClick={fetchData}
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              background: '#f1f5f9',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              cursor: 'pointer'
            }}
          >
            Refresh Catalog
          </button>
        </div>

        {isQuotaReached && (
          <div
            style={{
              marginBottom: '16px',
              padding: '10px 14px',
              borderRadius: '6px',
              background: '#fffbeb',
              border: '1px solid #fef3c7',
              color: '#92400e',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <span>⚠️</span>
            <span>
              <strong>Loan Limit Reached (2/2):</strong> You currently hold the maximum allowed concurrent loans (requested or active). Return an existing item or await custodian check-in before requesting more equipment.
            </span>
          </div>
        )}

        {selectedItemIds.length > 0 && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              borderRadius: '8px',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#1e40af', fontSize: '14px', fontWeight: 500 }}>
              <span>🛒</span>
              <span>{selectedItemIds.length} item(s) selected for batch borrow (Remaining quota: {remainingQuota})</span>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => setSelectedItemIds([])}
                style={{
                  padding: '6px 12px',
                  fontSize: '13px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  cursor: 'pointer'
                }}
              >
                Clear Selection
              </button>
              <button
                onClick={handleBatchBorrow}
                disabled={batchSubmitting || isQuotaReached}
                style={{
                  padding: '6px 16px',
                  fontSize: '13px',
                  fontWeight: 600,
                  borderRadius: '6px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  cursor: batchSubmitting ? 'not-allowed' : 'pointer'
                }}
              >
                {batchSubmitting ? 'Requesting Batch...' : `Submit Batch Request (${selectedItemIds.length})`}
              </button>
            </div>
          </div>
        )}

        <CatalogFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedCategory={selectedCategory}
          onCategoryChange={setSelectedCategory}
          selectedStatus={selectedStatus}
          onStatusChange={setSelectedStatus}
          categories={categories}
          onClearFilters={handleClearFilters}
          totalDisplayed={items.length}
        />

        {loading ? (
          <p style={{ color: '#64748b', fontSize: '14px' }}>Loading catalog...</p>
        ) : items.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#64748b', fontSize: '14px' }}>
            <p style={{ margin: '0 0 10px 0' }}>No inventory items match the current search or filter criteria.</p>
            <button
              type="button"
              onClick={handleClearFilters}
              style={{
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 600,
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                cursor: 'pointer'
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '10px 12px', width: '40px', textAlign: 'center' }}>Select</th>
                  <th style={{ padding: '10px 12px' }}>Item Title</th>
                  <th style={{ padding: '10px 12px' }}>Serial Number</th>
                  <th style={{ padding: '10px 12px' }}>Category</th>
                  <th style={{ padding: '10px 12px' }}>Availability</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={selectedItemIds.includes(item.id)}
                        disabled={!item.isAvailable || isQuotaReached}
                        onChange={() => handleToggleSelect(item.id)}
                        aria-label={`Select ${item.title}`}
                        style={{ cursor: !item.isAvailable || isQuotaReached ? 'not-allowed' : 'pointer', width: '16px', height: '16px' }}
                      />
                    </td>
                    <td style={{ padding: '12px', fontWeight: 600, color: '#0f172a' }}>{item.title}</td>
                    <td style={{ padding: '12px', color: '#64748b', fontFamily: 'monospace' }}>{item.serialNumber}</td>
                    <td style={{ padding: '12px', color: '#475569' }}>{item.category}</td>
                    <td style={{ padding: '12px' }}>
                      <CatalogStatusBadge catalogStatus={item.catalogStatus} isAvailable={item.isAvailable} />
                    </td>
                    <td style={{ padding: '12px', textAlign: 'right' }}>
                      <button
                        onClick={() => handleRequestBorrow(item.id, item.title)}
                        disabled={!item.isAvailable || submittingItemId === item.id || isQuotaReached}
                        title={isQuotaReached ? 'Loan quota reached (max 2 concurrent loans)' : undefined}
                        style={{
                          padding: '6px 14px',
                          fontSize: '13px',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: 'none',
                          cursor: !item.isAvailable || submittingItemId === item.id || isQuotaReached ? 'not-allowed' : 'pointer',
                          background: isQuotaReached ? '#94a3b8' : item.isAvailable ? '#2563eb' : '#cbd5e1',
                          color: isQuotaReached ? '#f1f5f9' : item.isAvailable ? '#fff' : '#64748b'
                        }}
                      >
                        {submittingItemId === item.id
                          ? 'Requesting...'
                          : isQuotaReached
                          ? 'Limit Reached'
                          : item.isAvailable
                          ? 'Request Borrow'
                          : 'Unavailable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* My Loans Section */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px' }}>
        <h2 style={{ margin: '0 0 4px 0', fontSize: '18px', color: '#1e293b' }}>📋 My Loan Requests & History</h2>
        <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
          Personal borrowing transactions and real-time approval status.
        </p>

        {myLoans.length === 0 ? (
          <p style={{ color: '#94a3b8', fontSize: '14px', fontStyle: 'italic' }}>
            No loan requests submitted yet. Select an available item from the catalog above to request equipment.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '10px 12px' }}>Loan ID</th>
                  <th style={{ padding: '10px 12px' }}>Item</th>
                  <th style={{ padding: '10px 12px' }}>Requested At</th>
                  <th style={{ padding: '10px 12px' }}>Due Date</th>
                  <th style={{ padding: '10px 12px' }}>Status & Penalty</th>
                </tr>
              </thead>
              <tbody>
                {myLoans.map((loan) => (
                  <tr key={loan.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px', fontFamily: 'monospace', color: '#64748b', fontSize: '12px' }}>
                      {loan.id.slice(0, 8)}...
                    </td>
                    <td style={{ padding: '12px', fontWeight: 600, color: '#1e293b' }}>
                      {loan.item?.title || 'Unknown Item'}
                      <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 400 }}>
                        {loan.item?.serialNumber}
                      </div>
                    </td>
                    <td style={{ padding: '12px', color: '#475569' }}>
                      {new Date(loan.requestedAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '12px', color: loan.isOverdue ? '#dc2626' : '#475569', fontWeight: loan.isOverdue ? 600 : 400 }}>
                      {loan.dueAt ? new Date(loan.dueAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: '12px',
                            fontSize: '12px',
                            fontWeight: 600,
                            background:
                              loan.isOverdue
                                ? '#fee2e2'
                                : loan.status === 'REQUESTED'
                                ? '#fef3c7'
                                : loan.status === 'ACTIVE'
                                ? '#dbeafe'
                                : '#dcfce7',
                            color:
                              loan.isOverdue
                                ? '#b91c1c'
                                : loan.status === 'REQUESTED'
                                ? '#b45309'
                                : loan.status === 'ACTIVE'
                                ? '#1d4ed8'
                                : '#15803d'
                          }}
                        >
                          {loan.isOverdue ? '⚠️ OVERDUE' : loan.status}
                        </span>
                        {(loan.accruedFine || 0) > 0 && (
                          <span style={{ fontSize: '12px', fontWeight: 700, color: '#b91c1c' }}>
                            Fine: ${(loan.accruedFine || 0).toFixed(2)}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
