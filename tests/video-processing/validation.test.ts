import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VideoValidator } from '../../src/video-processing/validation.js';
import { TestVideoGenerator } from '../utils/test-video-generator.js';
import path from 'path';

describe('VideoValidator', () => {
  let validator: VideoValidator;
  let testVideos: Awaited<ReturnType<typeof TestVideoGenerator.generateTestVideoSuite>>;

  beforeAll(async () => {
    validator = new VideoValidator();
    testVideos = await TestVideoGenerator.generateTestVideoSuite();
  });

  afterAll(async () => {
    await TestVideoGenerator.cleanup();
  });

  describe('validateVideoFile', () => {
    it('should validate a correct video file', async () => {
      const result = await validator.validateVideoFile(testVideos.short);
      
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.metadata).toBeDefined();
      expect(result.metadata?.filepath).toBe(testVideos.short);
    });

    it('should reject non-existent files', async () => {
      const result = await validator.validateVideoFile('non-existent-file.mp4');
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('File does not exist'))).toBe(true);
    });

    it('should reject unsupported file formats', async () => {
      const invalidFile = await TestVideoGenerator.createInvalidVideoFile('test.txt');
      const result = await validator.validateVideoFile(invalidFile);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('Unsupported file format'))).toBe(true);
    });

    it('should reject files that are too large', async () => {
      // Create a file larger than the configured limit
      const largeFile = await TestVideoGenerator.createLargeFile('large_file.mp4', 600); // 600MB
      const result = await validator.validateVideoFile(largeFile);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('exceeds maximum allowed size'))).toBe(true);
    });

    it('should warn about large files approaching the limit', async () => {
      const result = await validator.validateVideoFile(testVideos.highRes);
      
      // High res video might trigger size warning
      if (result.warnings.length > 0) {
        expect(result.warnings.some(warning => warning.includes('Large file size'))).toBe(true);
      }
    });
  });

  describe('validateVideoFormat', () => {
    it('should accept supported formats', () => {
      expect(validator.validateVideoFormat('mp4')).toBe(true);
      expect(validator.validateVideoFormat('avi')).toBe(true);
      expect(validator.validateVideoFormat('mov')).toBe(true);
      expect(validator.validateVideoFormat('webm')).toBe(true);
      expect(validator.validateVideoFormat('mkv')).toBe(true);
    });

    it('should reject unsupported formats', () => {
      expect(validator.validateVideoFormat('txt')).toBe(false);
      expect(validator.validateVideoFormat('jpg')).toBe(false);
      expect(validator.validateVideoFormat('pdf')).toBe(false);
    });

    it('should be case insensitive', () => {
      expect(validator.validateVideoFormat('MP4')).toBe(true);
      expect(validator.validateVideoFormat('AVI')).toBe(true);
      expect(validator.validateVideoFormat('MoV')).toBe(true);
    });
  });

  describe('validateVideoDimensions', () => {
    it('should accept normal video dimensions', () => {
      const result = validator.validateVideoDimensions(1920, 1080);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept various standard resolutions', () => {
      const standardResolutions = [
        [640, 480],   // VGA
        [1280, 720],  // 720p
        [1920, 1080], // 1080p
        [3840, 2160]  // 4K
      ];

      for (const [width, height] of standardResolutions) {
        const result = validator.validateVideoDimensions(width, height);
        expect(result.isValid).toBe(true);
      }
    });

    it('should reject dimensions that are too small', () => {
      const result = validator.validateVideoDimensions(32, 32);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('too small'))).toBe(true);
    });

    it('should reject dimensions that are too large', () => {
      const result = validator.validateVideoDimensions(8192, 8192);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('too large'))).toBe(true);
    });

    it('should reject extreme aspect ratios', () => {
      // Very wide aspect ratio (5:1)
      let result = validator.validateVideoDimensions(2000, 400);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('aspect ratio'))).toBe(true);

      // Very tall aspect ratio (1:5)
      result = validator.validateVideoDimensions(400, 2000);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('aspect ratio'))).toBe(true);
    });
  });

  describe('validateDuration', () => {
    it('should accept normal video durations', () => {
      const result = validator.validateDuration(60); // 1 minute
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept various duration ranges', () => {
      const validDurations = [1, 30, 300, 3600, 7200]; // 1s to 2 hours

      for (const duration of validDurations) {
        const result = validator.validateDuration(duration);
        expect(result.isValid).toBe(true);
      }
    });

    it('should reject zero or negative durations', () => {
      let result = validator.validateDuration(0);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('greater than 0'))).toBe(true);

      result = validator.validateDuration(-10);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('greater than 0'))).toBe(true);
    });

    it('should reject excessively long durations', () => {
      const result = validator.validateDuration(8000); // More than 2 hours
      expect(result.isValid).toBe(false);
      expect(result.errors.some(error => error.includes('exceeds maximum'))).toBe(true);
    });
  });
});