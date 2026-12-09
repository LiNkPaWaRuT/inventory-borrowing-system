import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  buildItemsQueryUrl,
  CatalogFilterBar,
  CatalogStatusBadge,
  CatalogStatusType
} from '../components/CatalogControls';

interface Borrower {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface Item {
  id: string;
  title: string;
  serialNumber: string;
  category: string;
  isAvailable: boolean;
  catalogStatus?: CatalogStatusType;
}

interface Loan {
  id: string;
  itemId: string;
  borrowerId: string;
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
  borrower: Borrower;
}

interface AuditSummary {
  totalLoans: number;
  activeLoans: number;
  overdueLoans: number;
  returnedLoans: number;
  damagedItems: number;
  totalPenaltyFines: number;
}

export const CustodianDashboard: React.FC = () => {
  const { token } = useAuth();
  const [loans, setLoans] = useState<Loan[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [auditSummary, setAuditSummary] = useState<AuditSummary | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [processingLoanId, setProcessingLoanId] = useState<string | null>(null);
  const [returnModalLoan, setReturnModalLoan] = useState<Loan | null>(null);
  const [conditionGrade, setConditionGrade] = useState<'GOOD' | 'FAIR' | 'DAMAGED'>('GOOD');
  const [returnNotes, setReturnNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const itemsUrl = buildItemsQueryUrl(searchQuery, selectedCategory, selectedStatus);
      const [loansRes, itemsRes, auditRes] = await Promise.all([
        fetch('/api/custodian/loans', { headers: { Authorization: `Bearer ${token}` } }),
        fetch(itemsUrl, { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/custodian/export?format=json', { headers: { Authorization: `Bearer ${token}` } })
      ]);

      const loansData = await loansRes.json();
      const itemsData = await itemsRes.json();
      const auditData = await auditRes.json();

      if (loansData.success) setLoans(loansData.loans);
      if (auditRes.ok && auditData.success) setAuditSummary(auditData.summary);
      if (!itemsRes.ok || !itemsData.success) {
        throw new Error(itemsData.error?.message || 'Failed to fetch department inventory.');
      }

      setItems(itemsData.items);
      if (itemsData.items.length > 0) {
        setCategories((prev) => {
          const merged = new Set([...prev, ...itemsData.items.map((item: Item) => item.category)]);
          return Array.from(merged).sort();
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to fetch custodian operations data.' });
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

  const handleCheckout = async (loanId: string, itemTitle: string, borrowerName: string) => {
    setFeedback(null);
    setProcessingLoanId(loanId);

    try {
      const res = await fetch(`/api/loans/${loanId}/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to complete checkout.');
      }

      setFeedback({
        type: 'success',
        message: `Checkout confirmed! "${itemTitle}" has been checked out to ${borrowerName}. Item is now marked unavailable.`
      });
      await fetchData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Checkout failed.'
      });
    } finally {
      setProcessingLoanId(null);
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnModalLoan) return;

    setFeedback(null);
    setProcessingLoanId(returnModalLoan.id);

    try {
      const res = await fetch(`/api/loans/${returnModalLoan.id}/return`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ conditionGrade, returnNotes })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to process equipment return.');
      }

      setFeedback({
        type: 'success',
        message: `Equipment return confirmed for "${returnModalLoan.item?.title}"! Condition assessed as ${conditionGrade}. Item ${conditionGrade === 'DAMAGED' ? 'quarantined in MAINTENANCE' : 'restored to AVAILABLE'}.`
      });
      setReturnModalLoan(null);
      setConditionGrade('GOOD');
      setReturnNotes('');
      await fetchData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Equipment return failed.'
      });
    } finally {
      setProcessingLoanId(null);
    }
  };

  const handleExportAudit = async (format: 'csv' | 'json') => {
    setFeedback(null);
    setExportingFormat(format);

    try {
      const res = await fetch(`/api/custodian/export?format=${format}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error?.message || `Failed to export ${format.toUpperCase()} audit report.`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = format === 'csv' ? 'inventory-audit-report.csv' : 'inventory-audit-report.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setFeedback({
        type: 'success',
        message: `Inventory audit report downloaded (${link.download}).`
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Audit export failed.'
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const pendingRequests = loans.filter((l) => l.status === 'REQUESTED');
  const activeLoans = loans.filter((l) => l.status === 'ACTIVE');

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

      {/* Inventory Audit Summary & Export Section (F-07) */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>
              📑 Inventory Audit Log &amp; Reporting Export
            </h2>
            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
              Department loan lifecycle metrics and downloadable audit records (Custodian only).
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={() => handleExportAudit('csv')}
              disabled={exportingFormat !== null}
              style={{
                padding: '8px 14px',
                fontSize: '13px',
                fontWeight: 600,
                borderRadius: '6px',
                border: 'none',
                cursor: exportingFormat !== null ? 'not-allowed' : 'pointer',
                background: '#0f766e',
                color: '#fff'
              }}
            >
              {exportingFormat === 'csv' ? 'Exporting CSV...' : 'Download CSV Audit Report'}
            </button>
            <button
              type="button"
              onClick={() => handleExportAudit('json')}
              disabled={exportingFormat !== null}
              style={{
                padding: '8px 14px',
                fontSize: '13px',
                fontWeight: 600,
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                cursor: exportingFormat !== null ? 'not-allowed' : 'pointer',
                background: '#f8fafc',
                color: '#1e293b'
              }}
            >
              {exportingFormat === 'json' ? 'Exporting JSON...' : 'Download JSON'}
            </button>
          </div>
        </div>

        {auditSummary && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px' }}>
            {[
              { label: 'Total Loans', value: auditSummary.totalLoans, color: '#1e3a8a' },
              { label: 'Active Loans', value: auditSummary.activeLoans, color: '#1d4ed8' },
              { label: 'Overdue Loans', value: auditSummary.overdueLoans, color: '#b91c1c' },
              { label: 'Returned Loans', value: auditSummary.returnedLoans, color: '#15803d' },
              { label: 'Damaged / Maint.', value: auditSummary.damagedItems, color: '#b45309' },
              { label: 'Total Fines', value: `$${auditSummary.totalPenaltyFines.toFixed(2)}`, color: '#991b1b' }
            ].map((kpi) => (
              <div
                key={kpi.label}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '10px 12px'
                }}
              >
                <div style={{ fontSize: '12px', color: '#64748b' }}>{kpi.label}</div>
                <div style={{ fontSize: '18px', fontWeight: 700, color: kpi.color, marginTop: '2px' }}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pending Borrow Requests Section */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>
              ⏳ Pending Equipment Requests ({pendingRequests.length})
            </h2>
            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#64748b' }}>
              Borrow requests requiring custodian review and physical checkout confirmation.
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
            Refresh
          </button>
        </div>

        {loading ? (
          <p style={{ color: '#64748b', fontSize: '14px' }}>Loading requests...</p>
        ) : pendingRequests.length === 0 ? (
          <p style={{ color: '#94a3b8', fontSize: '14px', fontStyle: 'italic' }}>
            No pending borrow requests right now. All requests have been processed.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '10px 12px' }}>Borrower</th>
                  <th style={{ padding: '10px 12px' }}>Requested Item</th>
                  <th style={{ padding: '10px 12px' }}>Requested Time</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Custodian Action</th>
                </tr>
              </thead>
              <tbody>
                {pendingRequests.map((loan) => (
                  <tr key={loan.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px' }}>
                      <strong style={{ color: '#0f172a' }}>{loan.borrower?.name}</strong>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>{loan.borrower?.email}</div>
                    </td>
                    <td style={{ padding: '12px' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>{loan.item?.title}</div>
                      <div style={{ fontSize: '12px', color: '#64748b', fontFamily: 'monospace' }}>
                        SN: {loan.item?.serialNumber}
                      </div>
                    </td>
                    <td style={{ padding: '12px', color: '#475569', fontSize: '13px' }}>
                      {new Date(loan.requestedAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '12px', textAlign: 'right' }}>
                      <button
                        onClick={() => handleCheckout(loan.id, loan.item.title, loan.borrower.name)}
                        disabled={processingLoanId === loan.id}
                        style={{
                          padding: '8px 16px',
                          fontSize: '13px',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: 'none',
                          cursor: processingLoanId === loan.id ? 'not-allowed' : 'pointer',
                          background: '#059669',
                          color: '#fff'
                        }}
                      >
                        {processingLoanId === loan.id ? 'Processing...' : 'Approve Checkout'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Loans Section */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px' }}>
        <h2 style={{ margin: '0 0 4px 0', fontSize: '18px', color: '#1e293b' }}>
          📦 Active Checked-Out Equipment ({activeLoans.length})
        </h2>
        <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
          Items currently in possession of department borrowers.
        </p>

        {activeLoans.length === 0 ? (
          <p style={{ color: '#94a3b8', fontSize: '14px', fontStyle: 'italic' }}>
            No items are currently checked out.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                  <th style={{ padding: '10px 12px' }}>Item Title</th>
                  <th style={{ padding: '10px 12px' }}>Current Holder</th>
                  <th style={{ padding: '10px 12px' }}>Checked Out At</th>
                  <th style={{ padding: '10px 12px' }}>Due Date</th>
                  <th style={{ padding: '10px 12px' }}>Status & Penalty</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {activeLoans.map((loan) => (
                  <tr key={loan.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px' }}>
                      <strong style={{ color: '#0f172a' }}>{loan.item?.title}</strong>
                      <div style={{ fontSize: '12px', color: '#64748b', fontFamily: 'monospace' }}>
                        SN: {loan.item?.serialNumber}
                      </div>
                    </td>
                    <td style={{ padding: '12px' }}>
                      <div style={{ color: '#1e293b', fontWeight: 500 }}>{loan.borrower?.name}</div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>{loan.borrower?.email}</div>
                    </td>
                    <td style={{ padding: '12px', color: '#475569', fontSize: '13px' }}>
                      {loan.checkedOutAt ? new Date(loan.checkedOutAt).toLocaleString() : 'N/A'}
                    </td>
                    <td style={{ padding: '12px', color: loan.isOverdue ? '#dc2626' : '#475569', fontSize: '13px', fontWeight: loan.isOverdue ? 600 : 400 }}>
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
                            background: loan.isOverdue ? '#fee2e2' : '#dbeafe',
                            color: loan.isOverdue ? '#b91c1c' : '#1d4ed8'
                          }}
                        >
                          {loan.isOverdue ? '⚠️ OVERDUE' : 'ACTIVE'}
                        </span>
                        {(loan.accruedFine || 0) > 0 && (
                          <span style={{ fontSize: '12px', fontWeight: 700, color: '#b91c1c' }}>
                            Fine: ${(loan.accruedFine || 0).toFixed(2)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '12px', textAlign: 'right' }}>
                      <button
                        onClick={() => {
                          setReturnModalLoan(loan);
                          setConditionGrade('GOOD');
                          setReturnNotes('');
                        }}
                        disabled={processingLoanId === loan.id}
                        style={{
                          padding: '6px 14px',
                          fontSize: '13px',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: 'none',
                          cursor: processingLoanId === loan.id ? 'not-allowed' : 'pointer',
                          background: '#2563eb',
                          color: '#fff'
                        }}
                      >
                        {processingLoanId === loan.id ? 'Processing...' : 'Check-in Return'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Return & Condition Grading Modal */}
      {returnModalLoan && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '12px',
              padding: '24px',
              width: '100%',
              maxWidth: '480px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)'
            }}
          >
            <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', color: '#0f172a' }}>
              Equipment Return & Physical Condition Grading
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
              Assessing return of <strong>{returnModalLoan.item?.title}</strong> (SN: {returnModalLoan.item?.serialNumber}) from {returnModalLoan.borrower?.name}.
            </p>

            <form onSubmit={handleReturn} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Physical Condition Assessment
                </label>
                <select
                  value={conditionGrade}
                  onChange={(e) => setConditionGrade(e.target.value as any)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '14px'
                  }}
                >
                  <option value="GOOD">GOOD — Normal wear, all functional (Item restored to Available)</option>
                  <option value="FAIR">FAIR — Minor cosmetic blemishes, functional (Item restored to Available)</option>
                  <option value="DAMAGED">DAMAGED — Physical damage/defect (Quarantined in Maintenance)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Inspection Notes (Optional)
                </label>
                <textarea
                  rows={3}
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  placeholder="e.g. Returned with original probe leads and carrying case."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '13px',
                    fontFamily: 'inherit',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setReturnModalLoan(null);
                    setConditionGrade('GOOD');
                    setReturnNotes('');
                  }}
                  style={{
                    padding: '8px 16px',
                    fontSize: '13px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#475569',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingLoanId === returnModalLoan.id}
                  style={{
                    padding: '8px 18px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: 'none',
                    background: conditionGrade === 'DAMAGED' ? '#dc2626' : '#2563eb',
                    color: '#fff',
                    cursor: processingLoanId === returnModalLoan.id ? 'not-allowed' : 'pointer'
                  }}
                >
                  {processingLoanId === returnModalLoan.id ? 'Confirming...' : 'Confirm Return & Check-in'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Live Inventory Overview Section */}
      <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '20px' }}>
        <h2 style={{ margin: '0 0 4px 0', fontSize: '18px', color: '#1e293b' }}>
          📊 Department Inventory Status
        </h2>
        <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
          Real-time exclusivity and availability status across all department assets.
        </p>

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
          <p style={{ color: '#64748b', fontSize: '14px' }}>Loading department inventory...</p>
        ) : items.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#64748b', fontSize: '14px' }}>
            <p style={{ margin: '0 0 10px 0' }}>No department assets match the current search or filter criteria.</p>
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
                <th style={{ padding: '10px 12px' }}>Item</th>
                <th style={{ padding: '10px 12px' }}>Serial Number</th>
                <th style={{ padding: '10px 12px' }}>Category</th>
                <th style={{ padding: '10px 12px' }}>Availability</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px', fontWeight: 600, color: '#0f172a' }}>{item.title}</td>
                  <td style={{ padding: '12px', color: '#64748b', fontFamily: 'monospace' }}>{item.serialNumber}</td>
                  <td style={{ padding: '12px', color: '#475569' }}>{item.category}</td>
                  <td style={{ padding: '12px' }}>
                    <CatalogStatusBadge catalogStatus={item.catalogStatus} isAvailable={item.isAvailable} />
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
