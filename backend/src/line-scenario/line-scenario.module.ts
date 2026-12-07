import { Module } from '@nestjs/common';
import { LineScenarioService } from './line-scenario.service';
import { LineScenarioController } from './line-scenario.controller';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [LineScenarioController],
  providers: [LineScenarioService],
  exports: [LineScenarioService],
})
export class LineScenarioModule {}
