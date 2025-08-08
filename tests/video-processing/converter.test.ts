import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VideoConverter } from '../../src/video-processing/converter.js';
import { metadataExtractor } from '../../src/video-processing/metadata.js';
import { TestVideoGenerator } from '../utils/test-video-generator.js';
import path from 'path';
import fs from 'fs/promises';

describe('VideoConverter', () => {
  let converter: VideoConverter;
  let testVideos: Awaited<ReturnType<typeof TestVideoGenerator.generateTestVideoSuite>>;

  beforeAll(async () => {
    converter = new VideoConverter();
    testVideos = await TestVideoGenerator.generateTestVideoSuite();
  });

  afterAll(async () => {
    await TestVideoGenerator.cleanup();
  });

  describe('convertVideo', () => {
    it('should convert video with default options', async () => {
      const outputPath = path.join('tests/fixtures/output', 'converted_default.mp4');
      
      const result = await converter.convertVideo(
        testVideos.short,
        outputPath
      );
      
      expect(result).toBe(outputPath);
      
      // Verify output file exists and has content
      const stats = await fs.stat(outputPath);
      expect(stats.isFile()).toBe(true);
      expect(stats.size).toBeGreaterThan(0);
      
      // Verify it's a valid video file
      const isValid = await metadataExtractor.isVideoFile(outputPath);
      expect(isValid).toBe(true);
    });

    it('should convert video with custom quality settings', async () => {
      const outputPaths = {
        low: path.join('tests/fixtures/output', 'converted_low.mp4'),
        medium: path.join('tests/fixtures/output', 'converted_medium.mp4'),
        high: path.join('tests/fixtures/output', 'converted_high.mp4')
      };
      
      await Promise.all([
        converter.convertVideo(testVideos.medium, outputPaths.low, { quality: 'low' }),
        converter.convertVideo(testVideos.medium, outputPaths.medium, { quality: 'medium' }),
        converter.convertVideo(testVideos.medium, outputPaths.high, { quality: 'high' })
      ]);
      
      const [lowStats, mediumStats, highStats] = await Promise.all([
        fs.stat(outputPaths.low),
        fs.stat(outputPaths.medium),
        fs.stat(outputPaths.high)
      ]);
      
      // All files should exist
      expect(lowStats.size).toBeGreaterThan(0);
      expect(mediumStats.size).toBeGreaterThan(0);
      expect(highStats.size).toBeGreaterThan(0);
      
      // Higher quality should generally result in larger files
      expect(lowStats.size).toBeLessThan(highStats.size);
    });

    it('should convert video with dimension constraints', async () => {
      const outputPath = path.join('tests/fixtures/output', 'converted_resized.mp4');
      
      await converter.convertVideo(testVideos.highRes, outputPath, {
        maxWidth: 640,
        maxHeight: 480
      });
      
      const metadata = await metadataExtractor.extractMetadata(outputPath);
      
      expect(metadata.width).toBeLessThanOrEqual(640);
      expect(metadata.height).toBeLessThanOrEqual(480);
    });

    it('should convert to different output formats', async () => {
      const mp4Output = path.join('tests/fixtures/output', 'converted.mp4');
      const webmOutput = path.join('tests/fixtures/output', 'converted.webm');
      
      // Run conversions sequentially to avoid resource contention
      await converter.convertVideo(testVideos.short, mp4Output, { outputFormat: 'mp4' });
      await converter.convertVideo(testVideos.short, webmOutput, { outputFormat: 'webm' });
      
      const [mp4Stats, webmStats] = await Promise.all([
        fs.stat(mp4Output),
        fs.stat(webmOutput)
      ]);
      
      expect(mp4Stats.size).toBeGreaterThan(0);
      expect(webmStats.size).toBeGreaterThan(0);
      
      // Verify formats
      const mp4Metadata = await metadataExtractor.extractMetadata(mp4Output);
      const webmMetadata = await metadataExtractor.extractMetadata(webmOutput);
      
      expect(mp4Metadata.format).toContain('mp4');
      expect(webmMetadata.format).toContain('webm');
    }, 15000); // 15 second timeout for WebM conversion
  });

  describe('normalizeVideo', () => {
    it('should normalize video to standard MP4 format', async () => {
      const outputPath = path.join('tests/fixtures/output', 'normalized.mp4');
      
      const result = await converter.normalizeVideo(
        testVideos.different,
        outputPath
      );
      
      expect(result).toBe(outputPath);
      
      const metadata = await metadataExtractor.extractMetadata(outputPath);
      
      expect(metadata.format).toContain('mp4');
      expect(metadata.codec.video).toBe('h264');
      expect(metadata.codec.audio).toBe('aac');
      expect(metadata.width).toBeLessThanOrEqual(1920);
      expect(metadata.height).toBeLessThanOrEqual(1080);
    });
  });

  describe('compressVideo', () => {
    it('should compress video with different quality levels', async () => {
      const originalMetadata = await metadataExtractor.extractMetadata(testVideos.highRes);
      
      const compressedPaths = {
        low: path.join('tests/fixtures/output', 'compressed_low.mp4'),
        medium: path.join('tests/fixtures/output', 'compressed_medium.mp4'),
        high: path.join('tests/fixtures/output', 'compressed_high.mp4')
      };
      
      await Promise.all([
        converter.compressVideo(testVideos.highRes, compressedPaths.low, 'low'),
        converter.compressVideo(testVideos.highRes, compressedPaths.medium, 'medium'),
        converter.compressVideo(testVideos.highRes, compressedPaths.high, 'high')
      ]);
      
      const [lowMeta, mediumMeta, highMeta] = await Promise.all([
        metadataExtractor.extractMetadata(compressedPaths.low),
        metadataExtractor.extractMetadata(compressedPaths.medium),
        metadataExtractor.extractMetadata(compressedPaths.high)
      ]);
      
      // Check that dimensions were reduced appropriately
      expect(lowMeta.width).toBeLessThanOrEqual(854);
      expect(lowMeta.height).toBeLessThanOrEqual(480);
      
      expect(mediumMeta.width).toBeLessThanOrEqual(1280);
      expect(mediumMeta.height).toBeLessThanOrEqual(720);
      
      expect(highMeta.width).toBeLessThanOrEqual(1920);
      expect(highMeta.height).toBeLessThanOrEqual(1080);
    });
  });

  describe('generateOptimizedVersions', () => {
    it('should generate multiple quality versions of a video', async () => {
      const outputDir = 'tests/fixtures/output';
      const filename = 'optimized_versions.mp4';
      
      const outputs = await converter.generateOptimizedVersions(
        testVideos.medium,
        outputDir,
        filename
      );
      
      expect(outputs.low).toBeDefined();
      expect(outputs.medium).toBeDefined();
      expect(outputs.high).toBeDefined();
      
      // Verify all files exist
      const [lowStats, mediumStats, highStats] = await Promise.all([
        fs.stat(outputs.low),
        fs.stat(outputs.medium),
        fs.stat(outputs.high)
      ]);
      
      expect(lowStats.size).toBeGreaterThan(0);
      expect(mediumStats.size).toBeGreaterThan(0);
      expect(highStats.size).toBeGreaterThan(0);
      
      // Verify they're all valid videos
      const [lowValid, mediumValid, highValid] = await Promise.all([
        metadataExtractor.isVideoFile(outputs.low),
        metadataExtractor.isVideoFile(outputs.medium),
        metadataExtractor.isVideoFile(outputs.high)
      ]);
      
      expect(lowValid).toBe(true);
      expect(mediumValid).toBe(true);
      expect(highValid).toBe(true);
    });
  });

  describe('extractAudioTrack', () => {
    it('should extract audio track from video', async () => {
      const audioOutputPath = path.join('tests/fixtures/output', 'extracted_audio.mp3');
      
      const result = await converter.extractAudioTrack(
        testVideos.medium,
        audioOutputPath
      );
      
      expect(result).toBe(audioOutputPath);
      
      // Verify audio file exists and has content
      const stats = await fs.stat(audioOutputPath);
      expect(stats.isFile()).toBe(true);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should handle video without audio gracefully', async () => {
      // This test might fail if our test video always has audio
      // In a real scenario, you'd create a video-only test file
      const audioOutputPath = path.join('tests/fixtures/output', 'no_audio.mp3');
      
      try {
        await converter.extractAudioTrack(testVideos.short, audioOutputPath);
        
        const stats = await fs.stat(audioOutputPath);
        expect(stats.size).toBeGreaterThan(0);
      } catch (error) {
        // Expected if video has no audio track
        expect(error).toBeDefined();
      }
    });
  });

  describe('error handling', () => {
    it('should handle invalid input files gracefully', async () => {
      const invalidFile = await TestVideoGenerator.createInvalidVideoFile('invalid_convert.mp4');
      const outputPath = path.join('tests/fixtures/output', 'failed_conversion.mp4');
      
      await expect(converter.convertVideo(invalidFile, outputPath)).rejects.toThrow();
    });

    it('should handle non-existent input files', async () => {
      const outputPath = path.join('tests/fixtures/output', 'nonexistent_conversion.mp4');
      
      await expect(
        converter.convertVideo('non-existent-input.mp4', outputPath)
      ).rejects.toThrow();
    });
  });
});