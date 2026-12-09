import { Router, Response } from 'express';
import { prisma } from '../prisma.js';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

const ALLOWED_CATALOG_STATUSES = ['AVAILABLE', 'PENDING_APPROVAL', 'CHECKED_OUT', 'MAINTENANCE'] as const;

// GET /api/items [AC-07, FR-11, AC-23, AC-24: Catalog listing with optional keyword search and category/status filtering]
router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  if (
    rawStatus &&
    rawStatus.toUpperCase() !== 'ALL' &&
    !ALLOWED_CATALOG_STATUSES.includes(rawStatus.toUpperCase() as any)
  ) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_FILTER',
        message: 'Invalid status filter. Allowed values: AVAILABLE, PENDING_APPROVAL, CHECKED_OUT, MAINTENANCE.'
      }
    });
  }

  try {
    const rawItems = await prisma.item.findMany({
      include: {
        loans: {
          where: { status: { in: ['REQUESTED', 'ACTIVE'] } }
        }
      },
      orderBy: { title: 'asc' }
    });

    // An item status:
    // - MAINTENANCE: Item quarantined due to damaged return
    // - PENDING_APPROVAL: Has a loan in REQUESTED status awaiting Custodian checkout
    // - CHECKED_OUT: Has an ACTIVE loan or DB flag is false
    // - AVAILABLE: DB flag is true and no active or requested loans
    const allItems = rawItems.map((item: any) => {
      const hasRequestedLoan = item.loans.some((l: any) => l.status === 'REQUESTED');
      const hasActiveLoan = item.loans.some((l: any) => l.status === 'ACTIVE');

      let catalogStatus: 'AVAILABLE' | 'PENDING_APPROVAL' | 'CHECKED_OUT' | 'MAINTENANCE' = 'AVAILABLE';
      if (item.status === 'MAINTENANCE') {
        catalogStatus = 'MAINTENANCE';
      } else if (hasRequestedLoan) {
        catalogStatus = 'PENDING_APPROVAL';
      } else if (hasActiveLoan || !item.isAvailable) {
        catalogStatus = 'CHECKED_OUT';
      }

      return {
        id: item.id,
        title: item.title,
        serialNumber: item.serialNumber,
        category: item.category,
        isAvailable: item.isAvailable && item.status !== 'MAINTENANCE' && item.loans.length === 0,
        hasPendingOrActiveLoan: item.loans.length > 0,
        catalogStatus
      };
    });

    const normalizedQuery = rawQuery.toLowerCase();
    const normalizedStatus = rawStatus.toUpperCase();

    const items = allItems.filter((item) => {
      if (normalizedQuery) {
        const matchesKeyword =
          item.title.toLowerCase().includes(normalizedQuery) ||
          item.serialNumber.toLowerCase().includes(normalizedQuery) ||
          item.category.toLowerCase().includes(normalizedQuery);
        if (!matchesKeyword) return false;
      }

      if (rawCategory && rawCategory.toUpperCase() !== 'ALL') {
        if (item.category.toLowerCase() !== rawCategory.toLowerCase()) return false;
      }

      if (normalizedStatus && normalizedStatus !== 'ALL') {
        if (item.catalogStatus !== normalizedStatus) return false;
      }

      return true;
    });

    return res.status(200).json({
      success: true,
      items
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve item catalog.' }
    });
  }
});

export default router;
