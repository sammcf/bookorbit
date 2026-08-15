import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Put, Query } from '@nestjs/common';
import { Permission } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  ReadingInsightsAccessHistoryQueryDto,
  ReadingInsightsViewerListQueryDto,
  SharedReadingInsightsQueryDto,
  UpdateReadingInsightsSharingDto,
} from './dto/shared-reading-insights.dto';
import { SharedReadingInsightsService } from './shared-reading-insights.service';

@Controller('reading-insights-sharing')
export class ReadingInsightsSharingController {
  constructor(private readonly service: SharedReadingInsightsService) {}

  @Get('me')
  getMySettings(@CurrentUser() user: RequestUser) {
    return this.service.getMySettings(user.id);
  }

  @Patch('me')
  updateMySettings(@CurrentUser() user: RequestUser, @Body() dto: UpdateReadingInsightsSharingDto) {
    return this.service.updateMySettings(user, dto.sharingLevel);
  }

  @Get('me/preview')
  getMyPreview(@CurrentUser() user: RequestUser, @Query() query: SharedReadingInsightsQueryDto) {
    return this.service.getMyPreview(user.id, query.days);
  }

  @Get('me/access-history')
  getMyAccessHistory(@CurrentUser() user: RequestUser, @Query() query: ReadingInsightsAccessHistoryQueryDto) {
    return this.service.getMyAccessHistory(user.id, query.page, query.pageSize);
  }

  @Get('me/viewers')
  @RequirePermission(Permission.ManageUsers)
  getMyViewers(@CurrentUser() user: RequestUser, @Query() query: ReadingInsightsViewerListQueryDto) {
    return this.service.listMyViewers(user.id, query.page, query.pageSize, query.search);
  }

  @Get('me/eligible-viewers')
  @RequirePermission(Permission.ManageUsers)
  getEligibleViewers(@CurrentUser() user: RequestUser, @Query() query: ReadingInsightsViewerListQueryDto) {
    return this.service.listEligibleViewers(user.id, query.page, query.pageSize, query.search);
  }

  @Put('me/viewers/:viewerUserId')
  @RequirePermission(Permission.ManageUsers)
  grantViewer(@CurrentUser() user: RequestUser, @Param('viewerUserId', ParseIntPipe) viewerUserId: number) {
    return this.service.grantViewer(user, viewerUserId);
  }

  @Delete('me/viewers/:viewerUserId')
  @RequirePermission(Permission.ManageUsers)
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeViewer(@CurrentUser() user: RequestUser, @Param('viewerUserId', ParseIntPipe) viewerUserId: number) {
    return this.service.revokeViewer(user, viewerUserId);
  }
}
