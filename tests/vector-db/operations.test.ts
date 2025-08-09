/**
 * Vector Database Operations Tests
 * 
 * Tests the complete vector database operations functionality
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { vectorDbOps } from '../../src/vector-db/operations.js';
import { embeddingService } from '../../src/vector-db/embeddings.js';
import {
  VideoStorageRequest,
  Video,
  VideoEmbedding,
  BatchEmbeddingRequest,
  EmbeddingType,
  SimilaritySearchOptions,
  SemanticSearchOptions
} from '../../src/vector-db/types.js';
import { logger } from '../../src/utils/logger.js';

describe('VectorDbOperations', () => {
  let testVideoIds: string[] = [];
  let testEmbeddingIds: string[] = [];

  beforeAll(async () => {
    await vectorDbOps.connect();
    
    // Verify OpenAI API key is configured for embedding tests
    const isValid = await embeddingService.validateApiKey();
    if (!isValid) {
      throw new Error('OpenAI API key is required for operations tests');
    }
  });

  afterAll(async () => {
    await vectorDbOps.disconnect();
  });

  beforeEach(async () => {
    // Clear test data arrays
    testVideoIds = [];
    testEmbeddingIds = [];
  });

  afterEach(async () => {
    // Cleanup test data
    for (const videoId of testVideoIds) {
      try {
        await vectorDbOps.deleteVideo(videoId);
      } catch (error) {
        logger.warn('Failed to cleanup test video', { videoId, error });
      }
    }
  });

  describe('Connection Management', () => {
    it('should be connected after initialization', () => {
      expect(vectorDbOps.isConnected()).toBe(true);
    });

    it('should pass health check', async () => {
      const result = await vectorDbOps.healthCheck();
      expect(result.healthy).toBe(true);
    });
  });

  describe('Video Storage Operations', () => {
    it('should store video metadata successfully', async () => {
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'test_video.mp4',
          filePath: '/test/path/test_video.mp4',
          size: 1024 * 1024, // 1MB
          duration: 30.5,
          dimensions: { width: 1920, height: 1080 },
          frameRate: 30,
          codec: 'h264',
          format: 'mp4',
          bitrate: 2000000
        },
        processingStatus: 'pending'
      };

      const result = await vectorDbOps.storeVideo(request);
      expect(result.success).toBe(true);
      expect(result.videoId).toBeDefined();
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
      }
    });

    it('should store video with chunks', async () => {
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'chunked_video.mp4',
          filePath: '/test/path/chunked_video.mp4',
          size: 2048 * 1024,
          duration: 60,
          dimensions: { width: 1280, height: 720 },
          frameRate: 24
        },
        chunks: [
          {
            startTime: 0,
            endTime: 20,
            duration: 20,
            outputPath: '/test/chunks/chunk_0.mp4'
          },
          {
            startTime: 20,
            endTime: 40,
            duration: 20,
            outputPath: '/test/chunks/chunk_1.mp4'
          },
          {
            startTime: 40,
            endTime: 60,
            duration: 20,
            outputPath: '/test/chunks/chunk_2.mp4'
          }
        ]
      };

      const result = await vectorDbOps.storeVideo(request);
      expect(result.success).toBe(true);
      expect(result.videoId).toBeDefined();
      expect(result.chunkIds).toHaveLength(3);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
      }
    });

    it('should retrieve stored video', async () => {
      // First store a video
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'retrieve_test.mp4',
          filePath: '/test/retrieve_test.mp4',
          size: 1024,
          duration: 10,
          dimensions: { width: 640, height: 480 },
          frameRate: 30
        }
      };

      const storeResult = await vectorDbOps.storeVideo(request);
      expect(storeResult.success).toBe(true);
      
      if (storeResult.videoId) {
        testVideoIds.push(storeResult.videoId);

        // Retrieve the video
        const video = await vectorDbOps.getVideo(storeResult.videoId);
        expect(video).toBeDefined();
        expect(video?.filename).toBe('retrieve_test.mp4');
        expect(video?.duration).toBe(10);
        expect(video?.width).toBe(640);
        expect(video?.height).toBe(480);
      }
    });

    it('should retrieve video by filename', async () => {
      const filename = `filename_test_${uuidv4()}.mp4`;
      const request: VideoStorageRequest = {
        metadata: {
          filename,
          filePath: `/test/${filename}`,
          size: 1024,
          duration: 5,
          dimensions: { width: 320, height: 240 },
          frameRate: 15
        }
      };

      const storeResult = await vectorDbOps.storeVideo(request);
      if (storeResult.videoId) {
        testVideoIds.push(storeResult.videoId);
      }

      const video = await vectorDbOps.getVideoByFilename(filename);
      expect(video).toBeDefined();
      expect(video?.filename).toBe(filename);
    });

    it('should update video status', async () => {
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'status_test.mp4',
          filePath: '/test/status_test.mp4',
          size: 1024,
          duration: 15,
          dimensions: { width: 800, height: 600 },
          frameRate: 25
        },
        processingStatus: 'pending'
      };

      const storeResult = await vectorDbOps.storeVideo(request);
      expect(storeResult.videoId).toBeDefined();

      if (storeResult.videoId) {
        testVideoIds.push(storeResult.videoId);

        await vectorDbOps.updateVideoStatus(storeResult.videoId, 'processing');
        
        const video = await vectorDbOps.getVideo(storeResult.videoId);
        expect(video?.processingStatus).toBe('processing');

        await vectorDbOps.updateVideoStatus(storeResult.videoId, 'completed');
        
        const completedVideo = await vectorDbOps.getVideo(storeResult.videoId);
        expect(completedVideo?.processingStatus).toBe('completed');
      }
    });

    it('should get video chunks', async () => {
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'chunks_test.mp4',
          filePath: '/test/chunks_test.mp4',
          size: 1024,
          duration: 30,
          dimensions: { width: 1280, height: 720 },
          frameRate: 30
        },
        chunks: [
          { startTime: 0, endTime: 10, duration: 10 },
          { startTime: 10, endTime: 20, duration: 10 },
          { startTime: 20, endTime: 30, duration: 10 }
        ]
      };

      const storeResult = await vectorDbOps.storeVideo(request);
      if (storeResult.videoId) {
        testVideoIds.push(storeResult.videoId);

        const chunks = await vectorDbOps.getVideoChunks(storeResult.videoId);
        expect(chunks).toHaveLength(3);
        expect(chunks[0].chunkIndex).toBe(0);
        expect(chunks[0].startTime).toBe(0);
        expect(chunks[0].endTime).toBe(10);
      }
    });
  });

  describe('Embedding Operations', () => {
    let videoId: string;

    beforeEach(async () => {
      // Create a test video for embedding operations
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'embedding_test.mp4',
          filePath: '/test/embedding_test.mp4',
          size: 1024,
          duration: 20,
          dimensions: { width: 1280, height: 720 },
          frameRate: 30
        }
      };

      const result = await vectorDbOps.storeVideo(request);
      expect(result.success).toBe(true);
      
      if (result.videoId) {
        videoId = result.videoId;
        testVideoIds.push(videoId);
      }
    });

    it('should store single embedding', async () => {
      const embeddingResult = await embeddingService.generateEmbedding('Test video content');
      
      const embedding = {
        videoId,
        embeddingType: 'metadata' as EmbeddingType,
        embedding: embeddingResult.embedding,
        contentText: 'Test video content',
        confidenceScore: 0.95,
        modelName: embeddingResult.model,
        metadata: { test: true }
      };

      const embeddingId = await vectorDbOps.storeEmbedding(embedding);
      expect(embeddingId).toBeDefined();
      testEmbeddingIds.push(embeddingId);
    });

    it('should store batch embeddings', async () => {
      const batchRequest: BatchEmbeddingRequest[] = [
        {
          videoId,
          embeddingType: 'metadata',
          contentText: 'First test content'
        },
        {
          videoId,
          embeddingType: 'visual',
          contentText: 'Second test content with visual description'
        },
        {
          videoId,
          embeddingType: 'transcript',
          contentText: 'Third test content as transcript'
        }
      ];

      const results = await vectorDbOps.storeEmbeddingsBatch(batchRequest, 'text-embedding-3-small');
      expect(results).toHaveLength(3);
      expect(results.every(r => r.success)).toBe(true);
      
      results.forEach(result => {
        if (result.embeddingId) {
          testEmbeddingIds.push(result.embeddingId);
        }
      });
    });

    it('should retrieve embeddings for video', async () => {
      // First store some embeddings
      const batchRequest: BatchEmbeddingRequest[] = [
        {
          videoId,
          embeddingType: 'metadata',
          contentText: 'Video metadata description'
        },
        {
          videoId,
          embeddingType: 'visual',
          contentText: 'Visual content description'
        }
      ];

      await vectorDbOps.storeEmbeddingsBatch(batchRequest, 'text-embedding-3-small');

      // Retrieve all embeddings
      const embeddings = await vectorDbOps.getEmbeddings(videoId);
      expect(embeddings.length).toBeGreaterThanOrEqual(2);

      // Retrieve filtered embeddings
      const metadataEmbeddings = await vectorDbOps.getEmbeddings(videoId, 'metadata');
      expect(metadataEmbeddings.length).toBeGreaterThanOrEqual(1);
      expect(metadataEmbeddings.every(e => e.embeddingType === 'metadata')).toBe(true);
    });

    it('should delete embeddings', async () => {
      // First store embeddings
      const batchRequest: BatchEmbeddingRequest[] = [
        {
          videoId,
          embeddingType: 'metadata',
          contentText: 'To be deleted'
        }
      ];

      await vectorDbOps.storeEmbeddingsBatch(batchRequest, 'text-embedding-3-small');

      // Verify embeddings exist
      let embeddings = await vectorDbOps.getEmbeddings(videoId);
      const initialCount = embeddings.length;
      expect(initialCount).toBeGreaterThan(0);

      // Delete specific type
      await vectorDbOps.deleteEmbeddings(videoId, 'metadata');

      // Verify deletion
      embeddings = await vectorDbOps.getEmbeddings(videoId, 'metadata');
      expect(embeddings).toHaveLength(0);
    });
  });

  describe('Search Operations', () => {
    let videoId: string;
    let searchEmbedding: number[];

    beforeEach(async () => {
      // Create test video with embeddings for search
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'search_test.mp4',
          filePath: '/test/search_test.mp4',
          size: 1024,
          duration: 25,
          dimensions: { width: 1920, height: 1080 },
          frameRate: 30
        }
      };

      const storeResult = await vectorDbOps.storeVideo(request);
      if (storeResult.videoId) {
        videoId = storeResult.videoId;
        testVideoIds.push(videoId);

        // Store test embeddings
        const batchRequest: BatchEmbeddingRequest[] = [
          {
            videoId,
            embeddingType: 'metadata',
            contentText: 'Beautiful sunset over mountains with wildlife'
          },
          {
            videoId,
            embeddingType: 'visual',
            contentText: 'Mountain landscape with golden hour lighting'
          }
        ];

        await vectorDbOps.storeEmbeddingsBatch(batchRequest, 'text-embedding-3-small');

        // Generate search embedding
        const embeddingResult = await embeddingService.generateEmbedding('sunset mountains nature');
        searchEmbedding = embeddingResult.embedding;
      }
    });

    it('should perform similarity search', async () => {
      const searchOptions: SimilaritySearchOptions = {
        embedding: searchEmbedding,
        similarityThreshold: 0.5,
        maxResults: 10
      };

      const results = await vectorDbOps.similaritySearch(searchOptions);
      expect(results.length).toBeGreaterThan(0);
      
      // Verify result structure
      results.forEach(result => {
        expect(result).toHaveProperty('videoId');
        expect(result).toHaveProperty('similarityScore');
        expect(result).toHaveProperty('embeddingType');
        expect(result.similarityScore).toBeGreaterThanOrEqual(0.5);
      });
    });

    it('should perform semantic search', async () => {
      const searchOptions: SemanticSearchOptions = {
        query: 'sunset mountains beautiful nature scenery',
        similarityThreshold: 0.4,
        maxResults: 5,
        useCache: true
      };

      const results = await vectorDbOps.semanticSearch(searchOptions);
      expect(results.length).toBeGreaterThan(0);
      
      // Verify semantic search results include query metadata
      results.forEach(result => {
        expect(result).toHaveProperty('videoId');
        expect(result).toHaveProperty('similarityScore');
        expect(result).toHaveProperty('cached');
      });
    });

    it('should use cached queries for semantic search', async () => {
      const query = 'mountain sunset golden hour';
      
      // First search should generate and cache embedding
      const firstResults = await vectorDbOps.semanticSearch({
        query,
        useCache: true
      });
      
      // Second search should use cached embedding
      const secondResults = await vectorDbOps.semanticSearch({
        query,
        useCache: true
      });
      
      expect(firstResults.length).toEqual(secondResults.length);
      
      // At least one result should indicate it was cached
      expect(secondResults.some(r => r.cached === true)).toBe(true);
    });

    it('should filter search results', async () => {
      const searchOptions: SimilaritySearchOptions = {
        embedding: searchEmbedding,
        similarityThreshold: 0.3,
        maxResults: 10,
        embeddingTypeFilter: 'metadata'
      };

      const results = await vectorDbOps.similaritySearch(searchOptions);
      expect(results.every(r => r.embeddingType === 'metadata')).toBe(true);
    });
  });

  describe('Cache Management', () => {
    it('should clear expired cache entries', async () => {
      const deletedCount = await vectorDbOps.clearExpiredCache();
      expect(typeof deletedCount).toBe('number');
      expect(deletedCount).toBeGreaterThanOrEqual(0);
    });

    it('should clear search cache', async () => {
      // Generate some search results to cache
      await vectorDbOps.semanticSearch({
        query: 'test cache clear',
        useCache: true
      });

      // Clear all cache
      await vectorDbOps.clearSearchCache();
      
      // This should complete without error
      expect(true).toBe(true);
    });
  });

  describe('Statistics', () => {
    it('should get video statistics', async () => {
      const stats = await vectorDbOps.getVideoStats();
      
      expect(stats).toHaveProperty('totalVideos');
      expect(stats).toHaveProperty('completedVideos');
      expect(stats).toHaveProperty('processingVideos');
      expect(stats).toHaveProperty('failedVideos');
      expect(stats).toHaveProperty('pendingVideos');
      expect(stats).toHaveProperty('avgDuration');
      expect(stats).toHaveProperty('totalFileSize');
      
      expect(typeof stats.totalVideos).toBe('number');
      expect(typeof stats.avgDuration).toBe('number');
    });

    it('should get embedding statistics', async () => {
      const stats = await vectorDbOps.getEmbeddingStats();
      
      expect(Array.isArray(stats)).toBe(true);
      
      if (stats.length > 0) {
        stats.forEach(stat => {
          expect(stat).toHaveProperty('embeddingType');
          expect(stat).toHaveProperty('count');
          expect(stat).toHaveProperty('uniqueVideos');
          expect(stat).toHaveProperty('modelName');
          expect(typeof stat.count).toBe('number');
        });
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle non-existent video retrieval', async () => {
      const nonExistentId = uuidv4();
      const video = await vectorDbOps.getVideo(nonExistentId);
      expect(video).toBeNull();
    });

    it('should handle invalid embedding dimensions', async () => {
      const request: VideoStorageRequest = {
        metadata: {
          filename: 'invalid_embedding_test.mp4',
          filePath: '/test/invalid.mp4',
          size: 1024,
          duration: 10,
          dimensions: { width: 640, height: 480 },
          frameRate: 30
        }
      };

      const storeResult = await vectorDbOps.storeVideo(request);
      if (storeResult.videoId) {
        testVideoIds.push(storeResult.videoId);

        const invalidEmbedding = {
          videoId: storeResult.videoId,
          embeddingType: 'metadata' as EmbeddingType,
          embedding: [1, 2, 3], // Wrong dimensions
          contentText: 'Invalid embedding',
          modelName: 'test-model'
        };

        await expect(async () => {
          await vectorDbOps.storeEmbedding(invalidEmbedding);
        }).rejects.toThrow();
      }
    });

    it('should handle search with invalid embedding', async () => {
      const invalidSearchOptions: SimilaritySearchOptions = {
        embedding: [1, 2, 3], // Wrong dimensions
        similarityThreshold: 0.7
      };

      await expect(async () => {
        await vectorDbOps.similaritySearch(invalidSearchOptions);
      }).rejects.toThrow();
    });
  });
});