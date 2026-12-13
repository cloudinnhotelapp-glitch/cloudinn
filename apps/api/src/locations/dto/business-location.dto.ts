// Request body for a business Admin editing the active location's details from Settings (owner request 2026-11-24).
// Only the fields in BUSINESS_LOCATION_EDITABLE_FIELDS are accepted (the attendance area and rules since owner request
// 2026-12-13); anything else (code, time zone, currency, status) is refused by the global validation pipe
// (forbidNonWhitelisted) and stays with the Super Admin.
import { PartialType, PickType } from '@nestjs/swagger';
import { BUSINESS_LOCATION_EDITABLE_FIELDS } from '@hms/shared';
import { CreateLocationDto } from './location.dto.js';

// Same rules as the Super Admin's form for these fields; every field is optional (send only what changed).
export class UpdateBusinessLocationDto extends PartialType(PickType(CreateLocationDto, BUSINESS_LOCATION_EDITABLE_FIELDS)) {}
