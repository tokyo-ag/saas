import { IsString, IsOptional, IsInt, Matches, MaxLength, Min } from 'class-validator';

export class CreateFeatureCategoryDto {
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'slug は小文字英数字とハイフンのみ使用できます' })
  @MaxLength(60)
  slug: string;

  @IsString()
  @MaxLength(100)
  label: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateFeatureCategoryDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: 'slug は小文字英数字とハイフンのみ使用できます' })
  @MaxLength(60)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
