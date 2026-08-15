import { Controller, Get, Headers, Param, ParseIntPipe, Post, Query } from '@nestjs/common';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ReadingInsightsViewerListQueryDto, SharedReadingInsightsQueryDto } from './dto/shared-reading-insights.dto';
import { SharedReadingInsightsService } from './shared-reading-insights.service';

@Controller('reading-insights-sharing/shared-with-me')
export class GrantedReadingInsightsController {
  constructor(private readonly service: SharedReadingInsightsService) {}

  @Get()
  list(@CurrentUser() viewer: RequestUser, @Query() query: ReadingInsightsViewerListQueryDto) {
    return this.service.listSharedWithMe(viewer.id, query.page, query.pageSize);
  }

  @Post(':subjectUserId/view-sessions')
  createViewSession(@CurrentUser() viewer: RequestUser, @Param('subjectUserId', ParseIntPipe) subjectUserId: number) {
    return this.service.createGrantedViewSession(viewer, subjectUserId);
  }

  @Get(':subjectUserId/summary')
  getSummary(
    @CurrentUser() viewer: RequestUser,
    @Param('subjectUserId', ParseIntPipe) subjectUserId: number,
    @Headers('x-reading-insights-view-session') viewSessionId: string | undefined,
    @Query() query: SharedReadingInsightsQueryDto,
  ) {
    return this.service.getGrantedSummary(viewer, subjectUserId, viewSessionId, query.days);
  }

  @Get(':subjectUserId/detailed')
  getDetailed(
    @CurrentUser() viewer: RequestUser,
    @Param('subjectUserId', ParseIntPipe) subjectUserId: number,
    @Headers('x-reading-insights-view-session') viewSessionId: string | undefined,
    @Query() query: SharedReadingInsightsQueryDto,
  ) {
    return this.service.getGrantedDetail(viewer, subjectUserId, viewSessionId, query.days);
  }
}
