import path from 'path';
import fs from 'fs/promises';
import { config } from '../config/index.js';
import { ValidationResult } from './types.js';
import { VideoProcessingError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export class VideoValidator {
  private readonly supportedFormats = config.processing.supportedFormats;
  private readonly maxFileSize = config.processing.maxFileSize * 1024 * 1024; // Convert MB to bytes

  async validateVideoFile(filepath: string): Promise<ValidationResult> {
    const result: ValidationResult = {
      isValid: true,
      errors: [],
      warnings: []
    };

    try {
      // Check if file exists
      await this.validateFileExists(filepath, result);
      
      // Check file extension
      await this.validateFileExtension(filepath, result);
      
      // Check file size
      await this.validateFileSize(filepath, result);
      
      // Check file permissions
      await this.validateFilePermissions(filepath, result);

      // Check if file content is actually a valid video
      await this.validateVideoContent(filepath, result);

      // Set overall validity
      result.isValid = result.errors.length === 0;

      logger.debug('Video validation completed', {
        filepath,
        isValid: result.isValid,
        errors: result.errors,
        warnings: result.warnings
      });

      return result;

    } catch (error) {
      logger.error('Video validation failed unexpectedly', { filepath, error });
      throw new VideoProcessingError(
        'Video validation failed',
        { filepath, originalError: error }
      );
    }
  }

  private async validateFileExists(filepath: string, result: ValidationResult): Promise<void> {
    try {
      await fs.access(filepath);
    } catch (error) {
      result.errors.push(`File does not exist: ${filepath}`);
    }
  }

  private async validateFileExtension(filepath: string, result: ValidationResult): Promise<void> {
    const extension = path.extname(filepath).toLowerCase().replace('.', '');
    
    if (!this.supportedFormats.includes(extension)) {
      result.errors.push(
        `Unsupported file format: .${extension}. Supported formats: ${this.supportedFormats.join(', ')}`
      );
    }
  }

  private async validateFileSize(filepath: string, result: ValidationResult): Promise<void> {
    try {
      const stats = await fs.stat(filepath);
      const fileSizeInMB = stats.size / (1024 * 1024);

      if (stats.size > this.maxFileSize) {
        result.errors.push(
          `File size ${fileSizeInMB.toFixed(2)}MB exceeds maximum allowed size of ${config.processing.maxFileSize}MB`
        );
      }

      // Warning for very large files
      if (fileSizeInMB > config.processing.maxFileSize * 0.8) {
        result.warnings.push(
          `Large file size ${fileSizeInMB.toFixed(2)}MB may take longer to process`
        );
      }

      // Store basic metadata
      result.metadata = {
        size: stats.size,
        filepath
      };

    } catch (error) {
      result.errors.push(`Could not read file stats: ${filepath}`);
    }
  }

  private async validateFilePermissions(filepath: string, result: ValidationResult): Promise<void> {
    try {
      await fs.access(filepath, fs.constants.R_OK);
    } catch (error) {
      result.errors.push(`File is not readable: ${filepath}`);
    }
  }

  validateVideoFormat(format: string): boolean {
    return this.supportedFormats.includes(format.toLowerCase());
  }

  validateVideoDimensions(width: number, height: number): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];
    
    // Check minimum dimensions
    if (width < 64 || height < 64) {
      errors.push('Video dimensions too small (minimum 64x64)');
    }
    
    // Check maximum dimensions (4K)
    if (width > 4096 || height > 4096) {
      errors.push('Video dimensions too large (maximum 4096x4096)');
    }
    
    // Check aspect ratio extremes
    const aspectRatio = width / height;
    if (aspectRatio > 4 || aspectRatio < 0.25) {
      errors.push('Invalid aspect ratio (must be between 1:4 and 4:1)');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  validateDuration(duration: number): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];
    
    if (duration <= 0) {
      errors.push('Video duration must be greater than 0');
    }
    
    // Maximum duration (2 hours)
    if (duration > 7200) {
      errors.push('Video duration exceeds maximum allowed (2 hours)');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  private async validateVideoContent(filepath: string, result: ValidationResult): Promise<void> {
    try {
      // Try to read basic file header to check if it's a valid media file
      const fs = await import('fs/promises');
      const buffer = await fs.readFile(filepath, { encoding: null, flag: 'r' });
      
      // Check for common video file signatures
      const header = buffer.subarray(0, 12);
      
      // MP4/MOV signatures
      const mp4Signatures = [
        'ftyp',     // MP4/MOV
        'moov',     // QuickTime
        'mdat',     // Media data
        'free',     // Free space
        'skip',     // Skip
        'wide'      // Wide
      ];
      
      // WebM/MKV signatures (EBML)
      const webmSignature = Buffer.from([0x1A, 0x45, 0xDF, 0xA3]);
      
      // AVI signature
      const aviSignature = Buffer.from('RIFF', 'ascii');
      
      const headerStr = header.toString('ascii', 4, 8);
      
      // Check MP4/MOV
      if (mp4Signatures.includes(headerStr)) {
        return;
      }
      
      // Check WebM/MKV (EBML signature)
      if (header.subarray(0, 4).equals(webmSignature)) {
        return;
      }
      
      // Check AVI
      if (header.subarray(0, 4).equals(aviSignature)) {
        const aviType = header.toString('ascii', 8, 12);
        if (aviType === 'AVI ') {
          return;
        }
      }
      
      // If we get here, it's not a recognized video format
      result.errors.push('File content is not a valid video format');
      
    } catch (error) {
      result.errors.push('Unable to read file content for validation');
    }
  }
}

// Export singleton instance
export const videoValidator = new VideoValidator();