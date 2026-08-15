import 'reflect-metadata';

import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { GrantedReadingInsightsController } from './granted-reading-insights.controller';
import { ReadingInsightsSharingController } from './reading-insights-sharing.controller';

describe('ReadingInsightsSharingController', () => {
  it('requires user-directory authority for every recipient-management endpoint', () => {
    for (const method of ['getMyViewers', 'getEligibleViewers', 'grantViewer', 'revokeViewer'] as const) {
      expect(Reflect.getMetadata(PERMISSION_KEY, ReadingInsightsSharingController.prototype[method])).toBe(Permission.ManageUsers);
    }
  });

  it('does not require the administrator activity permission for grant-scoped peer endpoints', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, GrantedReadingInsightsController)).toBeUndefined();
  });
});
