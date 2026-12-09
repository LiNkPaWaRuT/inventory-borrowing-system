import { Router, Response } from 'express';
import { prisma } from '../prisma.js';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth.js';
import { computeLoanOverdueDetails } from './loans.js';

const router = Router();

const CSV_HEADERS = [
  'loanId',
  'itemTitle',
  'serialNumber',
  'category',
  'borrowerName',
  'borrowerEmail',
  'status',
  'conditionGrade',
  'penaltyFine',
  'requestedAt',
  'checkedOutAt',
  'dueAt',
  'returnedAt'
] as const;

function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// GET /api/custodian/check [RBAC verification check]
router.get('/check', requireAuth, requireRole('CUSTODIAN'), (req: AuthenticatedRequest, res: Response) => {
  return res.status(200).json({ success: true, message: 'Custodian access confirmed.' });
});

// GET /api/custodian/loans [FR-07, AC-12, FR-09, AC-19]
// Custodian views all loan requests and active loans across the department with computed overdue details
router.get('/loans', requireAuth, requireRole('CUSTODIAN'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawLoans = await prisma.loan.findMany({
      include: {
        item: true,
        borrower: {
          select: { id: true, name: true, email: true, role: true }
        }
      },
      orderBy: { requestedAt: 'desc' }
    });

    const loans = rawLoans.map(computeLoanOverdueDetails);

    return res.status(200).json({
      success: true,
      loans
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to retrieve custodian loans.' }
    });
  }
});

// GET /api/custodian/export?format=csv|json [FR-12, AC-25, AC-26]
// Custodian exports historical loan audit records and summary metrics in CSV or JSON format
router.get('/export', requireAuth, requireRole('CUSTODIAN'), async (req: AuthenticatedRequest, res: Response) => {
  const rawFormat = typeof req.query.format === 'string' ? req.query.format.trim().toLowerCase() : 'csv';
  const format = rawFormat === '' ? 'csv' : rawFormat;

  if (format !== 'csv' && format !== 'json') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_FORMAT',
        message: 'Invalid export format. Allowed values: csv, json.'
      }
    });
  }

  try {
    const [rawLoans, damagedItems] = await Promise.all([
      prisma.loan.findMany({
        include: {
          item: true,
          borrower: {
            select: { id: true, name: true, email: true, role: true }
          }
        },
        orderBy: { requestedAt: 'desc' }
      }),
      prisma.item.count({
        where: { status: 'MAINTENANCE' }
      })
    ]);

    const enrichedLoans = rawLoans.map(computeLoanOverdueDetails);

    let activeLoans = 0;
    let overdueLoans = 0;
    let returnedLoans = 0;
    let totalPenaltyFines = 0;

    const records = enrichedLoans.map((loan: any) => {
      if (loan.status === 'ACTIVE') {
        activeLoans += 1;
        if (loan.isOverdue) overdueLoans += 1;
      } else if (loan.status === 'RETURNED') {
        returnedLoans += 1;
      }

      const fine = Number((loan.accruedFine ?? loan.penaltyFine ?? 0).toFixed(2));
      totalPenaltyFines += fine;

      return {
        loanId: loan.id,
        itemTitle: loan.item?.title || '',
        serialNumber: loan.item?.serialNumber || '',
        category: loan.item?.category || '',
        borrowerName: loan.borrower?.name || '',
        borrowerEmail: loan.borrower?.email || '',
        status: loan.status === 'ACTIVE' && loan.isOverdue ? 'OVERDUE' : loan.status,
        conditionGrade: loan.conditionGrade || '',
        penaltyFine: fine,
        requestedAt: loan.requestedAt ? new Date(loan.requestedAt).toISOString() : '',
        checkedOutAt: loan.checkedOutAt ? new Date(loan.checkedOutAt).toISOString() : '',
        dueAt: loan.dueAt ? new Date(loan.dueAt).toISOString() : '',
        returnedAt: loan.returnedAt ? new Date(loan.returnedAt).toISOString() : ''
      };
    });

    const summary = {
      totalLoans: records.length,
      activeLoans,
      overdueLoans,
      returnedLoans,
      damagedItems,
      totalPenaltyFines: Number(totalPenaltyFines.toFixed(2))
    };

    if (format === 'json') {
      return res.status(200).json({
        success: true,
        summary,
        records
      });
    }

    const csvRows = [
      CSV_HEADERS.join(','),
      ...records.map((rec: Record<string, unknown>) =>
        CSV_HEADERS.map((col) => escapeCsvField(rec[col])).join(',')
      )
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inventory-audit-report.csv"');
    return res.status(200).send(csvRows.join('\n'));
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Failed to export custodian audit report.' }
    });
  }
});

export default router;
