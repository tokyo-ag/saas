import { IsString, IsOptional, IsInt, Matches, MaxLength, Min } from 'class-validator';

export class CreateFeatureDefinitionDto {
  @IsString()
  @Matches(/^[a-z0-9_]+$/, { message: 'key は小文字英数字とアンダースコアのみ使用できます' })
  @MaxLength(60)
  key: string;

  @IsString()
  @MaxLength(100)
  label: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateFeatureDefinitionDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9_]+$/, { message: 'key は小文字英数字とアンダースコアのみ使用できます' })
  @MaxLength(60)
  key?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
