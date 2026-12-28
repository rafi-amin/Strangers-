import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import { Schema, ValidationErrorItem } from 'joi';

@Injectable()
export class JoiValidationPipe implements PipeTransform {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    const { error, value: validatedValue } = this.schema.validate(value, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const details = error.details.map((detail: ValidationErrorItem) => ({
        field: detail.path.join('.'),
        message: detail.message,
      }));
      throw new BadRequestException({
        message: 'Validation failed',
        errors: details,
      });
    }

    return validatedValue;
  }
}
