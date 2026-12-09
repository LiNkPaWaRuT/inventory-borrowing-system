import React from 'react';

export type CatalogStatusType = 'AVAILABLE' | 'PENDING_APPROVAL' | 'CHECKED_OUT' | 'MAINTENANCE';

/**
 * Builds the /api/items request URL with active search and filter query parameters.
 */
export function buildItemsQueryUrl(q: string, category: string, status: string): string {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (category && category !== 'ALL') params.set('category', category);
  if (status && status !== 'ALL') params.set('status', status);
  const queryString = params.toString();
  return queryString ? `/api/items?${queryString}` : '/api/items';
}

interface CatalogStatusBadgeProps {
  catalogStatus?: CatalogStatusType;
  isAvailable: boolean;
}

const BADGE_CONFIG: Record<CatalogStatusType, { label: string; bg: string; color: string }> = {
  AVAILABLE: { label: '● Available', bg: '#dcfce7', color: '#15803d' },
  PENDING_APPROVAL: { label: '● Pending Review', bg: '#fef3c7', color: '#b45309' },
  CHECKED_OUT: { label: '○ Checked Out', bg: '#fee2e2', color: '#b91c1c' },
  MAINTENANCE: { label: '⚠️ Maintenance', bg: '#fef2f2', color: '#991b1b' }
};

/**
 * Unified catalog status badge rendering AVAILABLE, PENDING_APPROVAL, CHECKED_OUT, and MAINTENANCE.
 */
export const CatalogStatusBadge: React.FC<CatalogStatusBadgeProps> = ({ catalogStatus, isAvailable }) => {
  const resolvedStatus: CatalogStatusType = catalogStatus || (isAvailable ? 'AVAILABLE' : 'CHECKED_OUT');
  const style = BADGE_CONFIG[resolvedStatus];

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '3px 8px',
        borderRadius: '12px',
        fontSize: '12px',
        fontWeight: 600,
        background: style.bg,
        color: style.color
      }}
    >
      {style.label}
    </span>
  );
};

interface CatalogFilterBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedCategory: string;
  onCategoryChange: (value: string) => void;
  selectedStatus: string;
  onStatusChange: (value: string) => void;
  categories: string[];
  onClearFilters: () => void;
  totalDisplayed: number;
}

/**
 * Reusable search & category/status filter bar for Borrower and Custodian catalogs (F-06).
 */
export const CatalogFilterBar: React.FC<CatalogFilterBarProps> = ({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  selectedStatus,
  onStatusChange,
  categories,
  onClearFilters,
  totalDisplayed
}) => {
  const hasActiveFilter = searchQuery.trim() !== '' || selectedCategory !== 'ALL' || selectedStatus !== 'ALL';

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '10px',
        alignItems: 'center',
        marginBottom: '16px',
        padding: '12px',
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '8px'
      }}
    >
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Search by title, serial number, or category..."
        aria-label="Search equipment catalog"
        style={{
          flex: '1 1 240px',
          padding: '7px 12px',
          fontSize: '13px',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          background: '#fff'
        }}
      />

      <select
        value={selectedCategory}
        onChange={(e) => onCategoryChange(e.target.value)}
        aria-label="Filter by category"
        style={{
          padding: '7px 10px',
          fontSize: '13px',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          background: '#fff'
        }}
      >
        <option value="ALL">All Categories</option>
        {categories.map((cat) => (
          <option key={cat} value={cat}>
            {cat}
          </option>
        ))}
      </select>

      <select
        value={selectedStatus}
        onChange={(e) => onStatusChange(e.target.value)}
        aria-label="Filter by catalog status"
        style={{
          padding: '7px 10px',
          fontSize: '13px',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          background: '#fff'
        }}
      >
        <option value="ALL">All Statuses</option>
        <option value="AVAILABLE">Available</option>
        <option value="PENDING_APPROVAL">Pending Review</option>
        <option value="CHECKED_OUT">Checked Out</option>
        <option value="MAINTENANCE">Maintenance</option>
      </select>

      {hasActiveFilter && (
        <button
          type="button"
          onClick={onClearFilters}
          style={{
            padding: '7px 12px',
            fontSize: '12px',
            fontWeight: 600,
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            background: '#fff',
            color: '#475569',
            cursor: 'pointer'
          }}
        >
          Clear Filters
        </button>
      )}

      <span style={{ fontSize: '12px', color: '#64748b', marginLeft: 'auto' }}>
        Showing {totalDisplayed} item(s)
      </span>
    </div>
  );
};
