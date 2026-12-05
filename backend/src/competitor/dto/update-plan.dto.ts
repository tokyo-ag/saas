import {
  IsString,
  IsOptional,
  IsInt,
  IsBoolean,
  IsIn,
  IsDateString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  planName?: string;

  @IsOptional()
  @IsIn(['free', 'paid', 'enterprise'])
  planType?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  initialFeeJpy?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyFeeJpy?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractPeriod?: string;

  @IsOptional()
  @IsBoolean()
  taxIncluded?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsDateString()
  confirmedAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
