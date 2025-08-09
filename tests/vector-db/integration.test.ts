/**
 * Vector Database Integration Tests
 * 
 * Tests the complete integration between video processing and vector database systems
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { existsSync } from 'fs';
import { videoEmbeddingPipeline } from '../../src/vector-db/pipeline.js';
import { vectorDbOps } from '../../src/vector-db/operations.js';
import { embeddingService } from '../../src/vector-db/embeddings.js';
import { extractMetadata } from '../../src/video-processing/metadata.js';
import { chunkVideo } from '../../src/video-processing/chunker.js';
import { VideoMetadata } from '../../src/video-processing/types.js';
import { logger } from '../../src/utils/logger.js';

describe('Vector Database Integration', () => {
  let testVideoIds: string[] = [];
  const testVideoPath = join(process.cwd(), 'tests/fixtures/videos/test_short_5s.mp4');

  beforeAll(async () => {
    await vectorDbOps.connect();
    
    // Verify test video exists
    if (!existsSync(testVideoPath)) {
      throw new Error(`Test video not found: ${testVideoPath}`);
    }
    
    // Verify OpenAI API key
    const isValid = await embeddingService.validateApiKey();
    if (!isValid) {
      throw new Error('OpenAI API key is required for integration tests');
    }
  });

  afterAll(async () => {
    await vectorDbOps.disconnect();
  });

  beforeEach(() => {
    testVideoIds = [];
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

  describe('Complete Video Processing Pipeline', () => {
    it('should process real video file end-to-end', async () => {
      // Step 1: Extract metadata using video processing system
      const metadata = await extractMetadata(testVideoPath);
      expect(metadata).toBeDefined();
      expect(metadata.filename).toBeDefined();
      expect(metadata.duration).toBeGreaterThan(0);
      
      // Step 2: Process through embedding pipeline
      const result = await videoEmbeddingPipeline.processVideo(metadata);
      
      expect(result.success).toBe(true);
      expect(result.videoId).toBeDefined();
      expect(result.embeddingIds).toBeDefined();
      expect(result.embeddingIds!.length).toBeGreaterThan(0);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Step 3: Verify video was stored correctly
        const storedVideo = await vectorDbOps.getVideo(result.videoId);
        expect(storedVideo).toBeDefined();
        expect(storedVideo?.filename).toBe(metadata.filename);
        expect(storedVideo?.duration).toBeCloseTo(metadata.duration, 1);
        expect(storedVideo?.processingStatus).toBe('completed');
        
        // Step 4: Verify embeddings were created
        const embeddings = await vectorDbOps.getEmbeddings(result.videoId);
        expect(embeddings.length).toBeGreaterThan(0);
        expect(embeddings.some(e => e.embeddingType === 'metadata')).toBe(true);
        
        // Step 5: Test semantic search
        const searchResults = await vectorDbOps.semanticSearch({
          query: 'test video short duration',
          maxResults: 10,
          similarityThreshold: 0.3
        });
        
        expect(searchResults.some(r => r.videoId === result.videoId)).toBe(true);
      }
    });

    it('should process video with chunks end-to-end', async () => {
      // Step 1: Extract metadata
      const metadata = await extractMetadata(testVideoPath);
      
      // Step 2: Generate chunks
      const chunkOptions = {
        chunkDuration: 2 // 2-second chunks
      };
      
      const chunks = await chunkVideo(testVideoPath, chunkOptions);
      expect(chunks.length).toBeGreaterThan(0);
      
      // Step 3: Process through embedding pipeline
      const result = await videoEmbeddingPipeline.processVideo(metadata, chunks);
      
      expect(result.success).toBe(true);
      expect(result.videoId).toBeDefined();
      expect(result.stats?.chunksProcessed).toBe(chunks.length);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Step 4: Verify chunks were stored
        const storedChunks = await vectorDbOps.getVideoChunks(result.videoId);
        expect(storedChunks).toHaveLength(chunks.length);
        
        // Step 5: Verify chunk embeddings exist
        const embeddings = await vectorDbOps.getEmbeddings(result.videoId);
        const chunkEmbeddings = embeddings.filter(e => e.chunkId !== null);
        expect(chunkEmbeddings.length).toBe(chunks.length);
        
        // Step 6: Test chunk-specific search
        const chunkSearchResults = await vectorDbOps.semanticSearch({
          query: 'video segment temporal chunk',
          maxResults: 5,
          similarityThreshold: 0.2
        });
        
        expect(chunkSearchResults.some(r => 
          r.videoId === result.videoId && r.chunkId !== undefined
        )).toBe(true);
      }
    });
  });

  describe('Cross-System Data Consistency', () => {
    it('should maintain consistent metadata between systems', async () => {
      // Extract metadata using video processing
      const originalMetadata = await extractMetadata(testVideoPath);
      
      // Process through pipeline
      const result = await videoEmbeddingPipeline.processVideo(originalMetadata);
      expect(result.success).toBe(true);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Retrieve stored video
        const storedVideo = await vectorDbOps.getVideo(result.videoId);
        expect(storedVideo).toBeDefined();
        
        // Compare key metadata fields
        expect(storedVideo!.filename).toBe(originalMetadata.filename);
        expect(storedVideo!.duration).toBeCloseTo(originalMetadata.duration, 1);
        expect(storedVideo!.width).toBe(originalMetadata.width);
        expect(storedVideo!.height).toBe(originalMetadata.height);
        expect(storedVideo!.fps).toBeCloseTo(originalMetadata.framerate, 1);
        expect(storedVideo!.fileSize).toBe(originalMetadata.size);
      }
    });

    it('should handle type conversions correctly', async () => {
      const metadata = await extractMetadata(testVideoPath);
      
      // Verify original types from video processing
      expect(typeof metadata.duration).toBe('number');
      expect(typeof metadata.framerate).toBe('number');
      expect(typeof metadata.width).toBe('number');
      expect(typeof metadata.height).toBe('number');
      
      const result = await videoEmbeddingPipeline.processVideo(metadata);
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        const storedVideo = await vectorDbOps.getVideo(result.videoId);
        expect(storedVideo).toBeDefined();
        
        // Verify types are preserved in database
        expect(typeof storedVideo!.duration).toBe('number');
        expect(typeof storedVideo!.fps).toBe('number');
        expect(typeof storedVideo!.width).toBe('number');
        expect(typeof storedVideo!.height).toBe('number');
      }
    });
  });

  describe('Search Accuracy and Relevance', () => {
    it('should provide relevant search results', async () => {
      // Process the test video
      const metadata = await extractMetadata(testVideoPath);
      const result = await videoEmbeddingPipeline.processVideo(metadata);
      
      expect(result.success).toBe(true);
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Test various search queries
        const searchQueries = [
          'short video test',
          'mp4 video file',
          'test footage sample'
        ];
        
        for (const query of searchQueries) {
          const searchResults = await vectorDbOps.semanticSearch({
            query,
            maxResults: 5,
            similarityThreshold: 0.2
          });
          
          // Should find our test video for relevant queries
          const foundVideo = searchResults.find(r => r.videoId === result.videoId);
          expect(foundVideo).toBeDefined();
          expect(foundVideo!.similarityScore).toBeGreaterThan(0.2);
        }
      }
    });

    it('should rank results by relevance', async () => {
      // Process multiple test videos if available
      const testVideos = [
        'tests/fixtures/videos/test_short_5s.mp4',
        'tests/fixtures/videos/test_medium_15s.mp4',
        'tests/fixtures/videos/test_long_30s.mp4'
      ];
      
      const processedVideos: string[] = [];
      
      for (const videoPath of testVideos) {
        if (existsSync(videoPath)) {
          const metadata = await extractMetadata(videoPath);
          const result = await videoEmbeddingPipeline.processVideo(metadata);
          
          if (result.success && result.videoId) {
            processedVideos.push(result.videoId);
            testVideoIds.push(result.videoId);
          }
        }
      }
      
      if (processedVideos.length > 1) {
        // Search for something specific to test ranking
        const searchResults = await vectorDbOps.semanticSearch({
          query: 'short duration test video',
          maxResults: 10,
          similarityThreshold: 0.1
        });
        
        // Results should be ordered by similarity score
        for (let i = 0; i < searchResults.length - 1; i++) {
          expect(searchResults[i].similarityScore).toBeGreaterThanOrEqual(
            searchResults[i + 1].similarityScore
          );
        }
      }
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle processing within reasonable time limits', async () => {
      const metadata = await extractMetadata(testVideoPath);
      const startTime = Date.now();
      
      const result = await videoEmbeddingPipeline.processVideo(metadata);
      const processingTime = Date.now() - startTime;
      
      expect(result.success).toBe(true);
      expect(processingTime).toBeLessThan(30000); // Should complete within 30 seconds
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
      }
    });

    it('should perform searches efficiently', async () => {
      // First ensure we have a video to search
      const metadata = await extractMetadata(testVideoPath);
      const result = await videoEmbeddingPipeline.processVideo(metadata);
      
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        // Perform multiple searches to test consistency
        const queries = [
          'test video',
          'short footage',
          'sample video file'
        ];
        
        for (const query of queries) {
          const startTime = Date.now();
          
          const searchResults = await vectorDbOps.semanticSearch({
            query,
            maxResults: 10,
            useCache: false // Test raw performance
          });
          
          const searchTime = Date.now() - startTime;
          expect(searchTime).toBeLessThan(5000); // Should complete within 5 seconds
          expect(searchResults).toBeDefined();
        }
      }
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle corrupted video metadata gracefully', async () => {
      const corruptedMetadata: VideoMetadata = {
        filename: 'corrupted.mp4',
        filepath: '/nonexistent/path.mp4',
        size: -1, // Invalid
        duration: -10, // Invalid
        width: 0, // Invalid
        height: 0, // Invalid
        framerate: 0, // Invalid
        bitrate: -1000,
        format: '',
        codec: { video: '' },
        streams: []
      };
      
      const result = await videoEmbeddingPipeline.processVideo(corruptedMetadata);
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.processingTime).toBeGreaterThan(0);
    });

    it('should maintain database consistency on failures', async () => {
      const initialVideoStats = await vectorDbOps.getVideoStats();
      const initialEmbeddingStats = await vectorDbOps.getEmbeddingStats();
      
      // Attempt to process invalid metadata
      const invalidMetadata: VideoMetadata = {
        filename: 'invalid_test.mp4',
        filepath: '/invalid/path.mp4',
        size: -1,
        duration: 0,
        width: 0,
        height: 0,
        framerate: 0,
        bitrate: 0,
        format: 'mp4',
        codec: { video: 'h264' },
        streams: []
      };
      
      const result = await videoEmbeddingPipeline.processVideo(invalidMetadata);
      expect(result.success).toBe(false);
      
      // Database should remain consistent
      const finalVideoStats = await vectorDbOps.getVideoStats();
      const finalEmbeddingStats = await vectorDbOps.getEmbeddingStats();
      
      // Stats should not increase due to failed processing
      expect(finalVideoStats.completedVideos).toBe(initialVideoStats.completedVideos);
      
      const initialEmbeddingCount = initialEmbeddingStats.reduce((sum, stat) => sum + stat.count, 0);
      const finalEmbeddingCount = finalEmbeddingStats.reduce((sum, stat) => sum + stat.count, 0);
      expect(finalEmbeddingCount).toBe(initialEmbeddingCount);
    });
  });

  describe('Data Quality and Validation', () => {
    it('should generate high-quality embeddings', async () => {
      const metadata = await extractMetadata(testVideoPath);
      const result = await videoEmbeddingPipeline.processVideo(metadata);
      
      expect(result.success).toBe(true);
      if (result.videoId) {
        testVideoIds.push(result.videoId);
        
        const embeddings = await vectorDbOps.getEmbeddings(result.videoId);
        expect(embeddings.length).toBeGreaterThan(0);
        
        embeddings.forEach(embedding => {
          // Validate embedding structure
          expect(embedding.embedding).toHaveLength(1536);
          expect(embedding.modelName).toBe('text-embedding-3-small');
          expect(embedding.confidenceScore).toBeGreaterThan(0);
          expect(embedding.contentText).toBeDefined();
          
          // Validate embedding values are reasonable
          const embeddingValues = embedding.embedding;
          const hasValidValues = embeddingValues.some(val => 
            !isNaN(val) && isFinite(val)
          );
          expect(hasValidValues).toBe(true);
        });
      }
    });

    it('should maintain embedding consistency across runs', async () => {
      const metadata = await extractMetadata(testVideoPath);
      
      // Process the same video multiple times
      const result1 = await videoEmbeddingPipeline.processVideo(metadata);
      const result2 = await videoEmbeddingPipeline.processVideo({
        ...metadata,
        filename: 'duplicate_test.mp4' // Different filename to avoid conflict
      });
      
      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      
      if (result1.videoId && result2.videoId) {
        testVideoIds.push(result1.videoId, result2.videoId);
        
        const embeddings1 = await vectorDbOps.getEmbeddings(result1.videoId, 'metadata');
        const embeddings2 = await vectorDbOps.getEmbeddings(result2.videoId, 'metadata');
        
        expect(embeddings1.length).toBeGreaterThan(0);
        expect(embeddings2.length).toBeGreaterThan(0);
        
        // Embeddings for similar content should be similar
        if (embeddings1[0] && embeddings2[0]) {
          const similarity = embeddingService.constructor.calculateCosineSimilarity(
            embeddings1[0].embedding,
            embeddings2[0].embedding
          );
          
          expect(similarity).toBeGreaterThan(0.8); // Should be very similar
        }
      }
    });
  });
});