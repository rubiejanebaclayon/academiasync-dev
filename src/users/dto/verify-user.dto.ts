import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';

export class VerifyUserDto {
  @ApiProperty({
    enum: ['VERIFIED', 'REJECTED'],
    example: 'VERIFIED',
    description: 'The student identity verification result.',
  })
  @IsIn(['VERIFIED', 'REJECTED'])
  status!: 'VERIFIED' | 'REJECTED';

  @ApiPropertyOptional({
    example: 'Please upload a clearer student ID.',
    description: 'Required when rejecting a student.',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  notes?: string;
}
