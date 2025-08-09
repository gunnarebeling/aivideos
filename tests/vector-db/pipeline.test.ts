/**
 * Video Embedding Pipeline Tests
 * 
 * Tests the complete video-to-embedding pipeline functionality
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { videoEmbeddingPipeline } from '../../src/vector-db/pipeline.js';
import { vectorDbOps } from '../../src/vector-db/operations.js';
import { embeddingService } from '../../src/vector-db/embeddings.js';
import { VideoMetadata, VideoChunk } from '../../src/video-processing/types.js';
import { logger } from '../../src/utils/logger.js';

describe('VideoEmbeddingPipeline', () => {
  let testVideoIds: string[] = [];

  beforeAll(async () => {
    await vectorDbOps.connect();
    
    // Verify OpenAI API key is configured
    const isValid = await embeddingService.validateApiKey();
    if (!isValid) {
      throw new Error('OpenAI API key is required for pipeline tests');
    }
  });

  afterAll(async () => {
    await vectorDbOps.disconnect();
  });

  beforeEach(() => {
    testVideoIds = [];
  });

  afterEach(async () => {
    // Cleanup test videos
    for (const videoId of testVideoIds) {
      try {
        await vectorDbOps.deleteVideo(videoId);
      } catch (error) {
        logger.warn('Failed to cleanup test video', { videoId, error });
      }
    }
  });

  describe('Video Validation', () => {
    it('should validate video metadata successfully', async () => {
      const metadata: VideoMetadata = {
        filename: 'valid_video.mp4',
        filepath: '/test/valid_video.mp4',
        size: 1024 * 1024,
        duration: 30,
        width: 1920,
        height: 1080,
        framerate: 30,
        bitrate: 2000000,
        format: 'mp4',
        codec: {
          video: 'h264',
          audio: 'aac'
        },
        streams: []
      };

      const validation = await videoEmbeddingPipeline.validateVideo(metadata);
      
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.estimatedTokens).toBeGreaterThan(0);
    });

    it('should detect invalid video metadata', async () => {
      const metadata: VideoMetadata = {
        filename: '', // Invalid empty filename
        filepath: '',
        size: -1, // Invalid negative size
        duration: 0, // Invalid zero duration
        width: 0, // Invalid zero width
        height: 0, // Invalid zero height
        framerate: 30,
        bitrate: 2000000,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      };

      const validation = await videoEmbeddingPipeline.validateVideo(metadata);
      
      expect(validation.isValid).toBe(false);
      expect(validation.errors.length).toBeGreaterThan(0);
    });

    it('should provide warnings for large videos', async () => {
      const metadata: VideoMetadata = {
        filename: 'large_video.mp4',
        filepath: '/test/large_video.mp4',
        size: 6 * 1024 * 1024 * 1024, // 6GB
        duration: 4000, // Over 1 hour
        width: 4096,
        height: 2160,
        framerate: 60,
        bitrate: 50000000,
        format: 'mp4',
        codec: { video: 'h265' },
        streams: []
      };

      const validation = await videoEmbeddingPipeline.validateVideo(metadata);
      
      expect(validation.isValid).toBe(true);
      expect(validation.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('Single Video Processing', () => {
    it('should process video metadata without chunks', async () => {
      const metadata: VideoMetadata = {
        filename: 'metadata_only.mp4',
        filepath: '/test/metadata_only.mp4',
        size: 2 * 1024 * 1024,
        duration: 45,
        width: 1280,
        height: 720,
        framerate: 24,
        bitrate: 1500000,
        format: 'mp4',
        codec: { video: 'h264', audio: 'aac' },
        streams: []
      };

      const result = await videoEmbeddingPipeline.processVideo(metadata);
      
      expect(result.success).toBe(true);
      expect(result.videoId).toBeDefined();
      expect(result.embeddingIds).toBeDefined();
      expect(result.embeddingIds!.length).toBeGreaterThan(0);
      expect(result.stats?.embeddingsGenerated).toBeGreaterThan(0);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Verify video was stored with correct status
        const video = await vectorDbOps.getVideo(result.videoId);
        expect(video?.processingStatus).toBe('completed');
      }
    });

    it('should process video with chunks', async () => {
      const metadata: VideoMetadata = {
        filename: 'chunked_video.mp4',
        filepath: '/test/chunked_video.mp4',
        size: 5 * 1024 * 1024,
        duration: 60,
        width: 1920,
        height: 1080,
        framerate: 30,
        bitrate: 2500000,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      };

      const chunks: VideoChunk[] = [
        {
          id: 'chunk-1',
          originalVideoId: 'original-1',
          startTime: 0,
          endTime: 20,
          duration: 20,
          filepath: '/test/chunks/chunk_1.mp4',
          metadata: {}
        },
        {
          id: 'chunk-2',
          originalVideoId: 'original-1',
          startTime: 20,
          endTime: 40,
          duration: 20,
          filepath: '/test/chunks/chunk_2.mp4',
          metadata: {}
        },
        {
          id: 'chunk-3',
          originalVideoId: 'original-1',
          startTime: 40,
          endTime: 60,
          duration: 20,
          filepath: '/test/chunks/chunk_3.mp4',
          metadata: {}
        }
      ];

      const result = await videoEmbeddingPipeline.processVideo(metadata, chunks);
      
      expect(result.success).toBe(true);
      expect(result.videoId).toBeDefined();
      expect(result.embeddingIds).toBeDefined();
      expect(result.embeddingIds!.length).toBeGreaterThan(3); // Metadata + 3 chunks
      expect(result.stats?.chunksProcessed).toBe(3);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Verify chunks were stored
        const storedChunks = await vectorDbOps.getVideoChunks(result.videoId);
        expect(storedChunks).toHaveLength(3);
        
        // Verify embeddings were created for chunks
        const embeddings = await vectorDbOps.getEmbeddings(result.videoId);
        expect(embeddings.some(e => e.chunkId !== null)).toBe(true);
      }
    });

    it('should handle processing errors gracefully', async () => {
      const metadata: VideoMetadata = {
        filename: '', // Invalid filename should cause error
        filepath: '/invalid/path',
        size: 1024,
        duration: 10,
        width: 640,
        height: 480,
        framerate: 30,
        bitrate: 1000000,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      };

      const result = await videoEmbeddingPipeline.processVideo(metadata);
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.processingTime).toBeGreaterThan(0);
    });
  });

  describe('Batch Processing', () => {
    it('should process multiple videos in batch', async () => {
      const requests = [
        {
          metadata: {
            filename: 'batch_video_1.mp4',
            filepath: '/test/batch_1.mp4',
            size: 1024 * 1024,
            duration: 15,
            width: 640,
            height: 480,
            framerate: 30,
            bitrate: 1000000,
            format: 'mp4',
            codec: { video: 'h264' },
            streams: []
          }
        },
        {
          metadata: {
            filename: 'batch_video_2.mp4',
            filepath: '/test/batch_2.mp4',
            size: 2 * 1024 * 1024,
            duration: 25,
            width: 1280,
            height: 720,
            framerate: 24,
            bitrate: 1500000,
            format: 'mp4',
            codec: { video: 'h264' },
            streams: []
          }
        }
      ];

      const result = await videoEmbeddingPipeline.processBatch(requests);
      
      expect(result.totalRequests).toBe(2);
      expect(result.successfulRequests).toBe(2);
      expect(result.failedRequests).toBe(0);
      expect(result.results).toHaveLength(2);
      expect(result.aggregateStats.totalEmbeddings).toBeGreaterThan(0);
      
      // Collect video IDs for cleanup
      result.results.forEach(res => {
        if (res.videoId) {
          testVideoIds.push(res.videoId);
        }
      });
    });

    it('should handle mixed success/failure in batch', async () => {
      const requests = [
        {
          metadata: {
            filename: 'valid_batch_video.mp4',
            filepath: '/test/valid.mp4',
            size: 1024 * 1024,
            duration: 10,
            width: 640,
            height: 480,
            framerate: 30,
            bitrate: 1000000,
            format: 'mp4',
            codec: { video: 'h264' },
            streams: []
          }
        },
        {
          metadata: {
            filename: '', // Invalid
            filepath: '',
            size: -1,
            duration: 0,
            width: 0,
            height: 0,
            framerate: 30,
            bitrate: 1000000,
            format: 'mp4',
            codec: { video: 'h264' },
            streams: []
          }
        }
      ];

      const result = await videoEmbeddingPipeline.processBatch(requests);
      
      expect(result.totalRequests).toBe(2);
      expect(result.successfulRequests).toBe(1);
      expect(result.failedRequests).toBe(1);
      expect(result.success).toBe(false);
      
      // Collect successful video IDs for cleanup
      result.results.forEach(res => {
        if (res.success && res.videoId) {
          testVideoIds.push(res.videoId);
        }
      });
    });
  });

  describe('Embedding Generation', () => {
    it('should generate metadata embedding', async () => {
      const metadata: VideoMetadata = {
        filename: 'embedding_test.mp4',
        filepath: '/test/embedding_test.mp4',
        size: 1024 * 1024,
        duration: 30,
        width: 1920,
        height: 1080,
        framerate: 30,
        bitrate: 2000000,
        format: 'mp4',
        codec: { video: 'h264', audio: 'aac' },
        streams: []
      };

      // First store the video
      const processResult = await videoEmbeddingPipeline.processVideo(metadata);
      expect(processResult.success).toBe(true);
      
      if (processResult.videoId) {
        testVideoIds.push(processResult.videoId);
        
        // Generate additional metadata embedding
        const embeddingId = await videoEmbeddingPipeline.generateVideoMetadataEmbedding(
          processResult.videoId,
          metadata
        );
        
        expect(embeddingId).toBeDefined();
        
        // Verify embedding was stored
        const embeddings = await vectorDbOps.getEmbeddings(processResult.videoId, 'metadata');
        expect(embeddings.length).toBeGreaterThan(0);
        expect(embeddings.some(e => e.id === embeddingId)).toBe(true);
      }
    });

    it('should generate chunk embeddings', async () => {
      const metadata: VideoMetadata = {
        filename: 'chunk_embedding_test.mp4',
        filepath: '/test/chunk_test.mp4',
        size: 2 * 1024 * 1024,
        duration: 40,
        width: 1280,
        height: 720,
        framerate: 25,
        bitrate: 1800000,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      };

      const chunks: VideoChunk[] = [
        {
          id: 'chunk-1',
          originalVideoId: 'test',
          startTime: 0,
          endTime: 20,
          duration: 20,
          filepath: '/test/chunk1.mp4',
          metadata: {}
        },
        {
          id: 'chunk-2', 
          originalVideoId: 'test',
          startTime: 20,
          endTime: 40,
          duration: 20,
          filepath: '/test/chunk2.mp4',
          metadata: {}
        }
      ];

      // Process video with chunks
      const processResult = await videoEmbeddingPipeline.processVideo(metadata, chunks);
      expect(processResult.success).toBe(true);
      
      if (processResult.videoId) {
        testVideoIds.push(processResult.videoId);
        
        // Generate additional chunk embeddings
        const embeddingIds = await videoEmbeddingPipeline.generateChunkEmbeddings(
          processResult.videoId,
          chunks
        );
        
        expect(embeddingIds).toHaveLength(2);
        
        // Verify chunk embeddings were stored
        const embeddings = await vectorDbOps.getEmbeddings(processResult.videoId);
        const chunkEmbeddings = embeddings.filter(e => e.chunkId !== null);
        expect(chunkEmbeddings.length).toBeGreaterThanOrEqual(2);
      }
    });
  });

  describe('Processing Statistics', () => {
    it('should return processing statistics', async () => {
      const stats = await videoEmbeddingPipeline.getProcessingStats();
      
      expect(stats).toHaveProperty('totalVideosProcessed');
      expect(stats).toHaveProperty('totalEmbeddingsGenerated');
      expect(stats).toHaveProperty('averageProcessingTime');
      expect(stats).toHaveProperty('totalTokensUsed');
      expect(stats).toHaveProperty('lastProcessedAt');
      
      expect(typeof stats.totalVideosProcessed).toBe('number');
      expect(typeof stats.totalEmbeddingsGenerated).toBe('number');
    });
  });

  describe('Integration Tests', () => {
    it('should work end-to-end with similarity search', async () => {
      const metadata: VideoMetadata = {
        filename: 'search_integration_test.mp4',
        filepath: '/test/search_test.mp4',
        size: 3 * 1024 * 1024,
        duration: 35,
        width: 1920,
        height: 1080,
        framerate: 30,
        bitrate: 2500000,
        format: 'mp4',
        codec: { video: 'h264', audio: 'aac' },
        streams: []
      };

      // Process video
      const processResult = await videoEmbeddingPipeline.processVideo(metadata);
      expect(processResult.success).toBe(true);
      
      if (processResult.videoId) {
        testVideoIds.push(processResult.videoId);
        
        // Wait a moment for database consistency
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Perform semantic search for related content
        const searchResults = await vectorDbOps.semanticSearch({
          query: 'test video integration search',
          similarityThreshold: 0.3,
          maxResults: 10
        });
        
        // Should find the video we just processed
        expect(searchResults.some(r => r.videoId === processResult.videoId)).toBe(true);
      }
    });

    it('should handle concurrent processing', async () => {
      const metadataTemplates = Array.from({ length: 3 }, (_, i) => ({
        filename: `concurrent_test_${i + 1}.mp4`,
        filepath: `/test/concurrent_${i + 1}.mp4`,
        size: (i + 1) * 1024 * 1024,
        duration: 10 + (i * 5),
        width: 640,
        height: 480,
        framerate: 30,
        bitrate: 1000000,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      }));

      // Process videos concurrently
      const promises = metadataTemplates.map(metadata =>
        videoEmbeddingPipeline.processVideo(metadata)
      );

      const results = await Promise.all(promises);
      
      expect(results).toHaveLength(3);
      expect(results.every(r => r.success)).toBe(true);
      
      // Collect video IDs for cleanup
      results.forEach(result => {
        if (result.videoId) {
          testVideoIds.push(result.videoId);
        }
      });
    });
  });

  describe('Error Recovery', () => {
    it('should mark video as failed on embedding error', async () => {
      // This test simulates an embedding generation failure
      // In practice, this might happen due to API limits, network issues, etc.
      
      const metadata: VideoMetadata = {
        filename: 'error_recovery_test.mp4',
        filepath: '/test/error_test.mp4',
        size: 1024,
        duration: 10,
        width: 640,
        height: 480,
        framerate: 30,
        bitrate: 1000000,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      };

      // Create a scenario that might cause embedding failure
      // by using extremely long content that might exceed token limits
      const originalMethod = videoEmbeddingPipeline.generateVideoMetadataEmbedding;
      
      // Mock the method to throw an error
      (videoEmbeddingPipeline as any).generateVideoMetadataEmbedding = async () => {
        throw new Error('Simulated embedding failure');
      };

      try {
        const result = await videoEmbeddingPipeline.processVideo(metadata);
        
        expect(result.success).toBe(false);
        expect(result.error).toContain('embedding');
        
        if (result.videoId) {
          testVideoIds.push(result.videoId);
          
          // Video should be marked as failed
          const video = await vectorDbOps.getVideo(result.videoId);
          expect(video?.processingStatus).toBe('failed');
          expect(video?.errorMessage).toBeDefined();
        }
      } finally {
        // Restore original method
        (videoEmbeddingPipeline as any).generateVideoMetadataEmbedding = originalMethod;
      }
    });
  });
});