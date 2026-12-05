import {
  IsString,
  IsOptional,
  IsIn,
  IsDateString,
  IsUrl,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class UpsertFeatureDto {
  @IsString()
  @MaxLength(60)
  featureKey: string;

  @IsOptional()
  @IsUUID()
  planId?: string;

  @IsIn(['support', 'unsupported', 'conditional', 'unconfirmed'])
  status: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsDateString()
  confirmedAt?: string;
}
