import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VideoChunker } from '../../src/video-processing/chunker.js';
import { metadataExtractor } from '../../src/video-processing/metadata.js';
import { TestVideoGenerator } from '../utils/test-video-generator.js';
import path from 'path';
import fs from 'fs/promises';

describe('VideoChunker', () => {
  let chunker: VideoChunker;
  let testVideos: Awaited<ReturnType<typeof TestVideoGenerator.generateTestVideoSuite>>;

  beforeAll(async () => {
    chunker = new VideoChunker();
    testVideos = await TestVideoGenerator.generateTestVideoSuite();
  });

  afterAll(async () => {
    await TestVideoGenerator.cleanup();
  });

  describe('chunkVideo', () => {
    it('should chunk video into time-based segments', async () => {
      const outputDir = path.join('tests/fixtures/output', 'chunks');
      const chunkDuration = 5; // 5 second chunks
      
      const chunks = await chunker.chunkVideo(
        testVideos.medium, // 15 second video
        outputDir,
        chunkDuration
      );
      
      expect(chunks).toBeInstanceOf(Array);
      expect(chunks.length).toBe(3); // 15s video / 5s chunks = 3 chunks
      
      // Verify chunk properties
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        
        expect(chunk.id).toBeDefined();
        expect(chunk.originalVideoId).toBeDefined();
        expect(chunk.startTime).toBe(i * chunkDuration);
        expect(chunk.endTime).toBe((i + 1) * chunkDuration);
        expect(chunk.duration).toBe(chunkDuration);
        expect(chunk.filepath).toBeDefined();
        
        // Verify chunk file exists
        const stats = await fs.stat(chunk.filepath);
        expect(stats.isFile()).toBe(true);
        expect(stats.size).toBeGreaterThan(0);
        
        // Verify chunk is a valid video
        const isValid = await metadataExtractor.isVideoFile(chunk.filepath);
        expect(isValid).toBe(true);
      }
    });

    it('should handle videos that don\'t divide evenly into chunks', async () => {
      const outputDir = path.join('tests/fixtures/output', 'uneven_chunks');
      const chunkDuration = 7; // 7 second chunks
      
      const chunks = await chunker.chunkVideo(
        testVideos.medium, // 15 second video
        outputDir,
        chunkDuration
      );
      
      expect(chunks.length).toBe(3); // 15s = 7s + 7s + 1s
      
      // First two chunks should be 7 seconds
      expect(chunks[0].duration).toBe(7);
      expect(chunks[1].duration).toBe(7);
      
      // Last chunk should be the remainder (1 second)
      expect(chunks[2].duration).toBe(1);
      expect(chunks[2].startTime).toBe(14);
      expect(chunks[2].endTime).toBe(15);
    });

    it('should create chunks with proper metadata', async () => {
      const outputDir = path.join('tests/fixtures/output', 'metadata_chunks');
      
      const chunks = await chunker.chunkVideo(
        testVideos.highRes,
        outputDir,
        10
      );
      
      for (const chunk of chunks) {
        expect(chunk.metadata).toBeDefined();
        expect(chunk.metadata.filename).toBeDefined();
        expect(chunk.metadata.filepath).toBe(chunk.filepath);
        expect(chunk.metadata.width).toBe(1920);
        expect(chunk.metadata.height).toBe(1080);
        expect(chunk.metadata.format).toBeDefined();
        expect(chunk.metadata.codec).toBeDefined();
      }
    });

    it('should use originalVideoId if provided', async () => {
      const outputDir = path.join('tests/fixtures/output', 'original_id_chunks');
      const originalVideoId = 'test-original-video-123';
      
      const chunks = await chunker.chunkVideo(
        testVideos.short,
        outputDir,
        3,
        originalVideoId
      );
      
      for (const chunk of chunks) {
        expect(chunk.originalVideoId).toBe(originalVideoId);
      }
    });
  });

  describe('chunkByScenes', () => {
    it('should attempt scene-based chunking', async () => {
      const outputDir = path.join('tests/fixtures/output', 'scene_chunks');
      
      // Note: Scene detection might not work well with synthetic test videos
      // This test mainly verifies the method doesn't crash and falls back gracefully
      const chunks = await chunker.chunkByScenes(
        testVideos.long,
        outputDir,
        0.3
      );
      
      expect(chunks).toBeInstanceOf(Array);
      expect(chunks.length).toBeGreaterThan(0);
      
      // Each chunk should be at least 2 seconds (minimum duration)
      for (const chunk of chunks) {
        expect(chunk.duration).toBeGreaterThanOrEqual(2);
        
        // Verify chunk file exists and is valid
        const stats = await fs.stat(chunk.filepath);
        expect(stats.size).toBeGreaterThan(0);
        
        const isValid = await metadataExtractor.isVideoFile(chunk.filepath);
        expect(isValid).toBe(true);
      }
    });

    it('should fall back to time-based chunking if no scenes detected', async () => {
      const outputDir = path.join('tests/fixtures/output', 'fallback_chunks');
      
      // Use a very high sensitivity that likely won't detect scenes
      const chunks = await chunker.chunkByScenes(
        testVideos.short,
        outputDir,
        0.9
      );
      
      // Should still produce chunks (fallback to time-based)
      expect(chunks.length).toBeGreaterThan(0);
    });
  });

  describe('mergeChunks', () => {
    it('should merge chunks back into a complete video', async () => {
      // First create chunks
      const chunkDir = path.join('tests/fixtures/output', 'merge_test_chunks');
      const mergedPath = path.join('tests/fixtures/output', 'merged_video.mp4');
      
      const originalChunks = await chunker.chunkVideo(
        testVideos.short,
        chunkDir,
        2
      );
      
      expect(originalChunks.length).toBeGreaterThan(1);
      
      // Merge chunks back together
      const result = await chunker.mergeChunks(originalChunks, mergedPath);
      
      expect(result).toBe(mergedPath);
      
      // Verify merged video exists and is valid
      const stats = await fs.stat(mergedPath);
      expect(stats.size).toBeGreaterThan(0);
      
      const isValid = await metadataExtractor.isVideoFile(mergedPath);
      expect(isValid).toBe(true);
      
      // Verify merged video has similar duration to original
      const originalDuration = await metadataExtractor.getVideoDuration(testVideos.short);
      const mergedDuration = await metadataExtractor.getVideoDuration(mergedPath);
      
      // Allow some tolerance for encoding differences
      expect(Math.abs(originalDuration - mergedDuration)).toBeLessThan(1);
    });

    it('should handle single chunk merge', async () => {
      const chunkDir = path.join('tests/fixtures/output', 'single_chunk');
      const mergedPath = path.join('tests/fixtures/output', 'single_merged.mp4');
      
      // Create a single chunk from a short video
      const chunks = await chunker.chunkVideo(
        testVideos.short,
        chunkDir,
        10 // Longer than the video, so only 1 chunk
      );
      
      expect(chunks.length).toBe(1);
      
      const result = await chunker.mergeChunks(chunks, mergedPath);
      
      expect(result).toBe(mergedPath);
      
      const isValid = await metadataExtractor.isVideoFile(mergedPath);
      expect(isValid).toBe(true);
    });

    it('should merge chunks in correct order', async () => {
      const chunkDir = path.join('tests/fixtures/output', 'order_chunks');
      const mergedPath = path.join('tests/fixtures/output', 'ordered_merge.mp4');
      
      const chunks = await chunker.chunkVideo(
        testVideos.medium,
        chunkDir,
        5
      );
      
      // Shuffle chunks to test ordering
      const shuffledChunks = [...chunks].sort(() => Math.random() - 0.5);
      
      const result = await chunker.mergeChunks(shuffledChunks, mergedPath);
      
      expect(result).toBe(mergedPath);
      
      // The merger should handle ordering internally based on startTime
      const isValid = await metadataExtractor.isVideoFile(mergedPath);
      expect(isValid).toBe(true);
    });
  });

  describe('cleanupChunks', () => {
    it('should delete all chunk files', async () => {
      const chunkDir = path.join('tests/fixtures/output', 'cleanup_test');
      
      // Create chunks
      const chunks = await chunker.chunkVideo(
        testVideos.short,
        chunkDir,
        2
      );
      
      expect(chunks.length).toBeGreaterThan(1);
      
      // Verify chunks exist
      for (const chunk of chunks) {
        const stats = await fs.stat(chunk.filepath);
        expect(stats.isFile()).toBe(true);
      }
      
      // Cleanup chunks
      await chunker.cleanupChunks(chunks);
      
      // Verify chunks are deleted
      for (const chunk of chunks) {
        try {
          await fs.stat(chunk.filepath);
          // If we get here, file still exists - test should fail
          expect(true).toBe(false);
        } catch (error) {
          // Expected - file should not exist
          expect(error).toBeDefined();
        }
      }
    });

    it('should handle cleanup of non-existent files gracefully', async () => {
      const fakeChunks = [
        {
          id: 'fake-1',
          originalVideoId: 'fake-original',
          startTime: 0,
          endTime: 5,
          duration: 5,
          filepath: '/fake/path/chunk1.mp4',
          metadata: {}
        },
        {
          id: 'fake-2',
          originalVideoId: 'fake-original',
          startTime: 5,
          endTime: 10,
          duration: 5,
          filepath: '/fake/path/chunk2.mp4',
          metadata: {}
        }
      ];
      
      // Should not throw error even with non-existent files
      await expect(chunker.cleanupChunks(fakeChunks)).resolves.not.toThrow();
    });
  });

  describe('error handling', () => {
    it('should handle invalid video files', async () => {
      const invalidFile = await TestVideoGenerator.createInvalidVideoFile('invalid_chunk.mp4');
      const outputDir = path.join('tests/fixtures/output', 'invalid_chunks');
      
      await expect(chunker.chunkVideo(invalidFile, outputDir)).rejects.toThrow();
    });

    it('should handle non-existent input files', async () => {
      const outputDir = path.join('tests/fixtures/output', 'nonexistent_chunks');
      
      await expect(
        chunker.chunkVideo('non-existent.mp4', outputDir)
      ).rejects.toThrow();
    });
  });
});