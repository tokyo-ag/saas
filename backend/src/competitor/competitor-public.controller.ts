import { Controller, Get, Param } from '@nestjs/common';
import { CompetitorService } from './competitor.service';

@Controller('public')
export class CompetitorPublicController {
  constructor(private readonly competitorService: CompetitorService) {}

  @Get('competitors')
  listPublishedCompetitors() {
    return this.competitorService.listPublishedCompetitors();
  }

  @Get('competitors/:slug')
  getPublishedCompetitorBySlug(@Param('slug') slug: string) {
    return this.competitorService.getPublishedCompetitorBySlug(slug);
  }

  @Get('feature-definitions')
  listFeatureCategories() {
    return this.competitorService.listFeatureCategories();
  }
}
