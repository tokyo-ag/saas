import {
  IsString,
  IsOptional,
  IsInt,
  IsBoolean,
  IsIn,
  IsNumber,
  IsDateString,
  IsUrl,
  MaxLength,
  Min,
  Max,
} from 'class-validator';

export class UpdatePaymentFeeDto {
  @IsOptional()
  @IsIn(['event_advance', 'payment_link', 'subscription', 'card', 'paypay', 'other'])
  paymentType?: string;

  @IsOptional()
  @IsIn(['card', 'paypay', 'bank', 'other'])
  paymentMethod?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  feeRate?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  fixedFeeJpy?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  withdrawalFeeJpy?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  minFeeJpy?: number;

  @IsOptional()
  @IsIn(['seller', 'buyer', 'shared'])
  feePaidBy?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  applicableCondition?: string;

  @IsOptional()
  @IsBoolean()
  taxIncluded?: boolean;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsDateString()
  confirmedAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
