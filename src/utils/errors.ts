import { logger } from './logger.js';

// Base application error class
export abstract class AppError extends Error {
  abstract statusCode: number;
  abstract isOperational: boolean;

  constructor(message: string, public context?: Record<string, any>) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}

// HTTP/API related errors
export class BadRequestError extends AppError {
  statusCode = 400;
  isOperational = true;
}

export class UnauthorizedError extends AppError {
  statusCode = 401;
  isOperational = true;
}

export class ForbiddenError extends AppError {
  statusCode = 403;
  isOperational = true;
}

export class NotFoundError extends AppError {
  statusCode = 404;
  isOperational = true;
}

export class ConflictError extends AppError {
  statusCode = 409;
  isOperational = true;
}

export class ValidationError extends AppError {
  statusCode = 422;
  isOperational = true;
}

export class InternalServerError extends AppError {
  statusCode = 500;
  isOperational = false;
}

// Domain-specific errors
export class VideoProcessingError extends AppError {
  statusCode = 500;
  isOperational = true;
}

export class VectorDatabaseError extends AppError {
  statusCode = 500;
  isOperational = true;
}

export class AIServiceError extends AppError {
  statusCode = 502;
  isOperational = true;
}

// Error handling utilities
export function handleError(error: Error): void {
  if (error instanceof AppError) {
    logger.error(`${error.name}: ${error.message}`, {
      statusCode: error.statusCode,
      isOperational: error.isOperational,
      context: error.context,
      stack: error.stack
    });
  } else {
    logger.error(`Unexpected error: ${error.message}`, {
      name: error.name,
      stack: error.stack
    });
  }
}

export function isOperationalError(error: Error): boolean {
  if (error instanceof AppError) {
    return error.isOperational;
  }
  return false;
}