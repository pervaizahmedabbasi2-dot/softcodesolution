import express from 'express';
import { ensureColumnMigrations } from './services/school.migrations.js';
import { createSchoolContext } from './utils/school.context.js';
import { registerBranchesWingsRoutes } from './routes/branches-wings.routes.js';
import { registerStudentsAdmissionsRoutes } from './routes/students-admissions.routes.js';
import { registerFeesFinanceRoutes } from './routes/fees-finance.routes.js';
import { registerStaffAttendanceRoutes } from './routes/staff-attendance.routes.js';
import { registerAcademicsCommsRoutes } from './routes/academics-comms.routes.js';
import { registerTableWorkspaceRoutes } from './routes/table-workspace.routes.js';
import { registerPaymentGatewaysRoutes } from './routes/payment-gateways.routes.js';
import { registerQrScannerRoutes } from './routes/qr-scanner.routes.js';
import { registerLiveClassesRoutes } from './routes/live-classes.routes.js';
import { registerComplianceRoutes } from './routes/compliance.routes.js';
import { registerPortalUsersRoutes } from './routes/portal-users.routes.js';
import { registerWorkspaceNormalizedRoutes } from './routes/workspace-normalized.routes.js';
import { registerWorkspaceNormalizedOpsRoutes } from './routes/workspace-normalized-ops.routes.js';
import { registerRolloverRemindersRoutes } from './routes/rollover-reminders.routes.js';
import { registerHybridSyncRoutes } from './routes/hybrid-sync.routes.js';

export {
  SCHOOL_STUDENTS,
  SCHOOL_FEES,
  SCHOOL_TEACHERS,
  SCHOOL_STAFF,
  SCHOOL_PRINCIPALS,
  getDefaultAttendancePolicy,
  SCHOOL_AUDIT_LOGS,
  SCHOOL_FEE_RECONCILIATION,
  SCHOOL_COMPLIANCE_ITEMS,
  ROOT_TENANT_ID,
  DEFAULT_BRANCH_ID,
  DEFAULT_WING_ID,
  SCHOOL_BRANCHES,
  SCHOOL_WINGS,
  getDefaultSchoolGatewaySettings,
  getDefaultSchoolPaymentGateways
} from './models/school.seed.js';

export function createSchoolRouter(sqliteDb, db, getCollectionDocs, memorySeedData, syncEngine = null) {
  const router = express.Router();
  ensureColumnMigrations(sqliteDb);

  const ctx = createSchoolContext(sqliteDb, db, getCollectionDocs, memorySeedData);

  registerBranchesWingsRoutes(router, ctx);
  registerPortalUsersRoutes(router, ctx);
  registerRolloverRemindersRoutes(router, ctx);
  registerStudentsAdmissionsRoutes(router, ctx);
  registerFeesFinanceRoutes(router, ctx);
  registerStaffAttendanceRoutes(router, ctx);
  registerAcademicsCommsRoutes(router, ctx);
  registerTableWorkspaceRoutes(router, ctx);
  registerWorkspaceNormalizedRoutes(router, ctx);
  registerWorkspaceNormalizedOpsRoutes(router, ctx);
  registerPaymentGatewaysRoutes(router, ctx);
  registerQrScannerRoutes(router, ctx);
  registerLiveClassesRoutes(router, ctx);
  registerComplianceRoutes(router, ctx);
  registerHybridSyncRoutes(router, ctx, syncEngine);

  return router;
}
