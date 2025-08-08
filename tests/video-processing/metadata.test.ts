import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VideoMetadataExtractor } from '../../src/video-processing/metadata.js';
import { TestVideoGenerator } from '../utils/test-video-generator.js';
import path from 'path';
import fs from 'fs/promises';

describe('VideoMetadataExtractor', () => {
  let extractor: VideoMetadataExtractor;
  let testVideos: Awaited<ReturnType<typeof TestVideoGenerator.generateTestVideoSuite>>;

  beforeAll(async () => {
    extractor = new VideoMetadataExtractor();
    testVideos = await TestVideoGenerator.generateTestVideoSuite();
  });

  afterAll(async () => {
    await TestVideoGenerator.cleanup();
  });

  describe('extractMetadata', () => {
    it('should extract complete metadata from a video file', async () => {
      const metadata = await extractor.extractMetadata(testVideos.medium);

      expect(metadata).toBeDefined();
      expect(metadata.filename).toBe('test_medium_15s.mp4');
      expect(metadata.filepath).toBe(testVideos.medium);
      expect(metadata.duration).toBeGreaterThan(14); // Should be ~15 seconds
      expect(metadata.duration).toBeLessThan(16);
      expect(metadata.width).toBe(1280);
      expect(metadata.height).toBe(720);
      expect(metadata.format).toBe('mov,mp4,m4a,3gp,3g2,mj2');
      expect(metadata.codec.video).toBe('h264');
      expect(metadata.codec.audio).toBe('aac');
      expect(metadata.streams).toBeInstanceOf(Array);
      expect(metadata.streams.length).toBeGreaterThan(0);
    });

    it('should handle different video resolutions', async () => {
      const highResMetadata = await extractor.extractMetadata(testVideos.highRes);
      
      expect(highResMetadata.width).toBe(1920);
      expect(highResMetadata.height).toBe(1080);
    });

    it('should extract stream information correctly', async () => {
      const metadata = await extractor.extractMetadata(testVideos.short);
      
      expect(metadata.streams).toBeInstanceOf(Array);
      expect(metadata.streams.length).toBeGreaterThanOrEqual(2); // Video + Audio
      
      const videoStream = metadata.streams.find(stream => stream.type === 'video');
      const audioStream = metadata.streams.find(stream => stream.type === 'audio');
      
      expect(videoStream).toBeDefined();
      expect(videoStream?.width).toBeGreaterThan(0);
      expect(videoStream?.height).toBeGreaterThan(0);
      expect(videoStream?.codec).toBe('h264');
      
      expect(audioStream).toBeDefined();
      expect(audioStream?.codec).toBe('aac');
      expect(audioStream?.sampleRate).toBeGreaterThan(0);
    });

    it('should calculate frame rates correctly', async () => {
      const metadata = await extractor.extractMetadata(testVideos.different);
      
      expect(metadata.framerate).toBeGreaterThan(0);
      expect(metadata.framerate).toBeLessThanOrEqual(60); // Reasonable framerate range
    });

    it('should handle file size information', async () => {
      const metadata = await extractor.extractMetadata(testVideos.long);
      
      expect(metadata.size).toBeGreaterThan(0);
      expect(metadata.bitrate).toBeGreaterThan(0);
    });

    it('should throw error for invalid video files', async () => {
      const invalidFile = await TestVideoGenerator.createInvalidVideoFile('invalid.mp4');
      
      await expect(extractor.extractMetadata(invalidFile)).rejects.toThrow();
    });

    it('should throw error for non-existent files', async () => {
      await expect(extractor.extractMetadata('non-existent.mp4')).rejects.toThrow();
    });
  });

  describe('getVideoDuration', () => {
    it('should return correct duration for various videos', async () => {
      const shortDuration = await extractor.getVideoDuration(testVideos.short);
      const mediumDuration = await extractor.getVideoDuration(testVideos.medium);
      const longDuration = await extractor.getVideoDuration(testVideos.long);

      expect(shortDuration).toBeGreaterThan(4);
      expect(shortDuration).toBeLessThan(6);
      
      expect(mediumDuration).toBeGreaterThan(14);
      expect(mediumDuration).toBeLessThan(16);
      
      expect(longDuration).toBeGreaterThan(29);
      expect(longDuration).toBeLessThan(31);
    });

    it('should throw error for invalid files', async () => {
      await expect(extractor.getVideoDuration('non-existent.mp4')).rejects.toThrow();
    });
  });

  describe('isVideoFile', () => {
    it('should return true for valid video files', async () => {
      const isVideo1 = await extractor.isVideoFile(testVideos.short);
      const isVideo2 = await extractor.isVideoFile(testVideos.medium);
      
      expect(isVideo1).toBe(true);
      expect(isVideo2).toBe(true);
    });

    it('should return false for invalid video files', async () => {
      const invalidFile = await TestVideoGenerator.createInvalidVideoFile('fake_video.mp4');
      const isVideo = await extractor.isVideoFile(invalidFile);
      
      expect(isVideo).toBe(false);
    });

    it('should return false for non-existent files', async () => {
      const isVideo = await extractor.isVideoFile('non-existent.mp4');
      
      expect(isVideo).toBe(false);
    });
  });

  describe('generateThumbnail', () => {
    it('should generate thumbnail from video', async () => {
      const outputPath = path.join('tests/fixtures/output', 'test_thumbnail.png');
      
      const result = await extractor.generateThumbnail(
        testVideos.medium,
        outputPath,
        2 // Extract at 2 seconds
      );
      
      expect(result).toBe(outputPath);
      
      // Verify thumbnail file was created
      const stats = await fs.stat(outputPath);
      expect(stats.isFile()).toBe(true);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('should generate thumbnail at different timestamps', async () => {
      const outputPath1 = path.join('tests/fixtures/output', 'thumbnail_1s.png');
      const outputPath2 = path.join('tests/fixtures/output', 'thumbnail_5s.png');
      
      await Promise.all([
        extractor.generateThumbnail(testVideos.long, outputPath1, 1),
        extractor.generateThumbnail(testVideos.long, outputPath2, 5)
      ]);
      
      const [stats1, stats2] = await Promise.all([
        fs.stat(outputPath1),
        fs.stat(outputPath2)
      ]);
      
      expect(stats1.size).toBeGreaterThan(0);
      expect(stats2.size).toBeGreaterThan(0);
      // Thumbnails from different timestamps should likely be different sizes
      expect(stats1.size).not.toBe(stats2.size);
    });

    it('should throw error for invalid video files', async () => {
      const invalidFile = await TestVideoGenerator.createInvalidVideoFile('invalid_thumb.mp4');
      const outputPath = path.join('tests/fixtures/output', 'invalid_thumbnail.png');
      
      await expect(
        extractor.generateThumbnail(invalidFile, outputPath)
      ).rejects.toThrow();
    });
  });
});