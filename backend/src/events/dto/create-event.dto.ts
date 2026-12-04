import {
  IsString,
  IsOptional,
  IsDateString,
  IsInt,
  IsBoolean,
  IsEnum,
  IsArray,
  IsUrl,
  Min,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

export enum EventStatusDto {
  draft = 'draft',
  open = 'open',
  closed = 'closed',
}

export class CreateEventDto {
  @IsString()
  @MaxLength(100)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionMale?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionFemale?: string | null;

  @IsDateString()
  heldAt: string;

  @IsOptional()
  @IsInt()
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  maleDelayMinutes?: number | null;

  @IsOptional()
  @IsDateString()
  endAt?: string | null;

  @IsString()
  @MaxLength(200)
  location: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  locationUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  locationHint?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  capacity?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  capacityMale?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  capacityFemale?: number | null;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  bellGenderRatioAuto?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === undefined ? undefined : Boolean(value))
  bellApprovalRequired?: boolean;

  @IsEnum(EventStatusDto)
  status: EventStatusDto;

  @IsInt()
  @Min(0)
  @Transform(({ value }) => Number(value))
  price: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  priceMale?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  priceFemale?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  advancePrice?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  advancePriceMale?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) =>
    value === null || value === '' ? null : Number(value),
  )
  advancePriceFemale?: number | null;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === undefined ? undefined : Boolean(value))
  advanceDiscountEnabled?: boolean;

  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  paymentRequired: boolean;

  @IsOptional()
  @IsString()
  paymentTiming?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === undefined ? undefined : Boolean(value))
  paymentNotifyEnabled?: boolean;

  @IsOptional()
  @IsString()
  paymentNotifyTemplate?: string | null;

  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  notifyOnReserve: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  flexMessageEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  followFlexEnabled?: boolean;

  @IsOptional()
  @IsString()
  reservationMessageTemplate?: string | null;

  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  remindEnabled: boolean;

  @IsOptional()
  @IsDateString()
  remindAt?: string | null;

  @IsOptional()
  @IsString()
  reminderMessageTemplate?: string | null;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  levelEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  rosterShareEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => Boolean(value))
  rosterGenderSort?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  reserveActionStyle?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  imageUrl?: string | null;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  iconUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  categories?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
