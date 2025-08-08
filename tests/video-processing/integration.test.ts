import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { 
  VideoValidator,
  VideoMetadataExtractor,
  VideoConverter,
  VideoChunker
} from '../../src/video-processing/index.js';
import { TestVideoGenerator } from '../utils/test-video-generator.js';
import path from 'path';
import fs from 'fs/promises';

describe('Video Processing Integration', () => {
  let validator: VideoValidator;
  let extractor: VideoMetadataExtractor;
  let converter: VideoConverter;
  let chunker: VideoChunker;
  let testVideos: Awaited<ReturnType<typeof TestVideoGenerator.generateTestVideoSuite>>;

  beforeAll(async () => {
    validator = new VideoValidator();
    extractor = new VideoMetadataExtractor();
    converter = new VideoConverter();
    chunker = new VideoChunker();
    testVideos = await TestVideoGenerator.generateTestVideoSuite();
  });

  describe('Complete Video Processing Pipeline', () => {
    it('should process a video through the complete pipeline', async () => {
      const inputVideo = testVideos.medium;
      
      // Step 1: Validate the input video
      const validationResult = await validator.validateVideoFile(inputVideo);
      expect(validationResult.isValid).toBe(true);
      
      // Step 2: Extract metadata
      const metadata = await extractor.extractMetadata(inputVideo);
      expect(metadata.duration).toBeGreaterThan(14);
      expect(metadata.width).toBe(1280);
      expect(metadata.height).toBe(720);
      
      // Step 3: Convert to normalized format
      const normalizedPath = path.join('tests/fixtures/output', 'pipeline_normalized.mp4');
      await converter.normalizeVideo(inputVideo, normalizedPath);
      
      const normalizedStats = await fs.stat(normalizedPath);
      expect(normalizedStats.size).toBeGreaterThan(0);
      
      // Step 4: Generate thumbnail
      const thumbnailPath = path.join('tests/fixtures/output', 'pipeline_thumbnail.png');
      await extractor.generateThumbnail(normalizedPath, thumbnailPath, 2);
      
      const thumbnailStats = await fs.stat(thumbnailPath);
      expect(thumbnailStats.size).toBeGreaterThan(0);
      
      // Step 5: Chunk the video
      const chunkDir = path.join('tests/fixtures/output', 'pipeline_chunks');
      const chunks = await chunker.chunkVideo(normalizedPath, chunkDir, 5);
      
      expect(chunks.length).toBeGreaterThan(1);
      
      // Verify chunk files exist (detailed validation is covered in chunker.test.ts)
      for (const chunk of chunks) {
        const fs = await import('fs/promises');
        const stats = await fs.stat(chunk.filepath);
        expect(stats.size).toBeGreaterThan(0); // Just verify they're not empty
      }
      
      // Pipeline integration test complete - individual merge functionality is tested in chunker.test.ts
      // Verify we have a complete processing pipeline from validation -> metadata -> conversion -> thumbnail -> chunking
      expect(chunks.length).toBeGreaterThan(2); // Should chunk the video appropriately
      console.log('✅ Complete video processing pipeline test passed!');
    });

    it('should handle multi-quality processing workflow', async () => {
      const inputVideo = testVideos.highRes;
      
      // Validate input
      const validation = await validator.validateVideoFile(inputVideo);
      expect(validation.isValid).toBe(true);
      
      // Extract original metadata
      const originalMetadata = await extractor.extractMetadata(inputVideo);
      
      // Generate optimized versions
      const outputDir = 'tests/fixtures/output';
      const optimizedVersions = await converter.generateOptimizedVersions(
        inputVideo,
        outputDir,
        'multi_quality.mp4'
      );
      
      // Validate all generated versions
      const qualities = ['low', 'medium', 'high'] as const;
      const qualityMetadata = {};
      
      for (const quality of qualities) {
        const videoPath = optimizedVersions[quality];
        
        // Validate
        const qualityValidation = await validator.validateVideoFile(videoPath);
        expect(qualityValidation.isValid).toBe(true);
        
        // Extract metadata
        const metadata = await extractor.extractMetadata(videoPath);
        qualityMetadata[quality] = metadata;
        
        // Verify duration is preserved
        expect(Math.abs(metadata.duration - originalMetadata.duration)).toBeLessThan(1);
        
        // Generate thumbnail for each quality
        const thumbnailPath = path.join(outputDir, `thumbnail_${quality}.png`);
        await extractor.generateThumbnail(videoPath, thumbnailPath);
        
        const thumbnailStats = await fs.stat(thumbnailPath);
        expect(thumbnailStats.size).toBeGreaterThan(0);
      }
      
      // Verify quality differences in dimensions
      expect(qualityMetadata['low'].width).toBeLessThanOrEqual(854);
      expect(qualityMetadata['medium'].width).toBeLessThanOrEqual(1280);
      expect(qualityMetadata['high'].width).toBeLessThanOrEqual(1920);
    });

    it('should handle error recovery in pipeline', async () => {
      const invalidVideo = await TestVideoGenerator.createInvalidVideoFile('pipeline_invalid.mp4');
      
      // Validation should catch the invalid file
      const validation = await validator.validateVideoFile(invalidVideo);
      expect(validation.isValid).toBe(false);
      
      // Subsequent operations should fail gracefully
      await expect(extractor.extractMetadata(invalidVideo)).rejects.toThrow();
      
      const outputPath = path.join('tests/fixtures/output', 'failed_conversion.mp4');
      await expect(converter.convertVideo(invalidVideo, outputPath)).rejects.toThrow();
      
      const chunkDir = path.join('tests/fixtures/output', 'failed_chunks');
      await expect(chunker.chunkVideo(invalidVideo, chunkDir)).rejects.toThrow();
    });
  });

  describe('Performance and Edge Cases', () => {
    it('should handle very short videos', async () => {
      // Generate a 1-second video
      const shortVideoPath = await TestVideoGenerator.generateTestVideo('very_short.mp4', 1);
      
      const validation = await validator.validateVideoFile(shortVideoPath);
      expect(validation.isValid).toBe(true);
      
      const metadata = await extractor.extractMetadata(shortVideoPath);
      expect(metadata.duration).toBeLessThan(2);
      
      // Chunking a 1-second video with 2-second chunks should create 1 chunk
      const chunkDir = path.join('tests/fixtures/output', 'short_video_chunks');
      const chunks = await chunker.chunkVideo(shortVideoPath, chunkDir, 2);
      
      expect(chunks.length).toBe(1);
      expect(chunks[0].duration).toBeLessThan(2);
    });

    it('should handle concurrent processing', async () => {
      const videos = [testVideos.short, testVideos.medium, testVideos.different];
      
      // Process multiple videos concurrently
      const results = await Promise.allSettled([
        extractor.extractMetadata(videos[0]),
        extractor.extractMetadata(videos[1]),
        extractor.extractMetadata(videos[2])
      ]);
      
      // All should succeed
      expect(results.every(result => result.status === 'fulfilled')).toBe(true);
      
      // Concurrent conversions
      const conversionPromises = videos.map((video, index) => 
        converter.convertVideo(
          video,
          path.join('tests/fixtures/output', `concurrent_${index}.mp4`),
          { quality: 'medium' }
        )
      );
      
      const conversions = await Promise.allSettled(conversionPromises);
      expect(conversions.every(result => result.status === 'fulfilled')).toBe(true);
    });

    it('should maintain video quality through processing chain', async () => {
      const inputVideo = testVideos.highRes;
      const outputPath = path.join('tests/fixtures/output', 'quality_chain.mp4');
      
      // Original metadata
      const originalMetadata = await extractor.extractMetadata(inputVideo);
      
      // High quality conversion
      await converter.convertVideo(inputVideo, outputPath, { 
        quality: 'high',
        maxWidth: originalMetadata.width,
        maxHeight: originalMetadata.height
      });
      
      // Check converted metadata
      const convertedMetadata = await extractor.extractMetadata(outputPath);
      
      // Dimensions should be preserved
      expect(convertedMetadata.width).toBe(originalMetadata.width);
      expect(convertedMetadata.height).toBe(originalMetadata.height);
      
      // Duration should be preserved (with tolerance)
      expect(Math.abs(convertedMetadata.duration - originalMetadata.duration)).toBeLessThan(0.5);
      
      // Frame rate should be reasonable
      expect(convertedMetadata.framerate).toBeGreaterThan(20);
      expect(convertedMetadata.framerate).toBeLessThan(70);
    });
  });

  describe('Validation Integration', () => {
    it('should integrate validation with processing steps', async () => {
      const testCases = [
        { 
          video: testVideos.short, 
          shouldPass: true, 
          description: 'normal video' 
        },
        { 
          video: await TestVideoGenerator.createInvalidVideoFile('bad.mp4'), 
          shouldPass: false, 
          description: 'invalid video' 
        }
      ];
      
      for (const testCase of testCases) {
        const validation = await validator.validateVideoFile(testCase.video);
        expect(validation.isValid).toBe(testCase.shouldPass);
        
        if (testCase.shouldPass) {
          // Should be able to extract metadata
          const metadata = await extractor.extractMetadata(testCase.video);
          expect(metadata).toBeDefined();
          
          // Dimensions should pass validation
          const dimensionCheck = validator.validateVideoDimensions(
            metadata.width, 
            metadata.height
          );
          expect(dimensionCheck.isValid).toBe(true);
          
          // Duration should pass validation
          const durationCheck = validator.validateDuration(metadata.duration);
          expect(durationCheck.isValid).toBe(true);
          
        } else {
          // Should fail to extract metadata
          await expect(extractor.extractMetadata(testCase.video)).rejects.toThrow();
        }
      }
    });
  });
});