/**
 * Embedding Service Tests
 * 
 * Tests the OpenAI embedding service functionality
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { embeddingService, EmbeddingService } from '../../src/vector-db/embeddings.js';
import { logger } from '../../src/utils/logger.js';

describe('EmbeddingService', () => {
  beforeAll(async () => {
    // Verify OpenAI API key is configured
    const isValid = await embeddingService.validateApiKey();
    if (!isValid) {
      throw new Error('OpenAI API key is not configured or invalid. Please set OPENAI_API_KEY environment variable.');
    }
  });

  describe('Model Configuration', () => {
    it('should have correct model configuration', () => {
      const modelInfo = embeddingService.getModelInfo();
      expect(modelInfo.model).toBe('text-embedding-3-small');
      expect(modelInfo.dimensions).toBe(1536);
    });

    it('should validate API key successfully', async () => {
      const isValid = await embeddingService.validateApiKey();
      expect(isValid).toBe(true);
    });
  });

  describe('Single Embedding Generation', () => {
    it('should generate embedding for simple text', async () => {
      const result = await embeddingService.generateEmbedding('test video description');
      
      expect(result).toHaveProperty('embedding');
      expect(result).toHaveProperty('dimensions');
      expect(result).toHaveProperty('model');
      expect(result).toHaveProperty('usage');
      
      expect(result.embedding).toHaveLength(1536);
      expect(result.dimensions).toBe(1536);
      expect(result.model).toBe('text-embedding-3-small');
      expect(result.usage.totalTokens).toBeGreaterThan(0);
    });

    it('should generate embedding for long text', async () => {
      const longText = 'This is a long video description that contains multiple sentences and provides detailed information about the video content, including scenes, objects, actions, and other relevant metadata. '.repeat(10);
      
      const result = await embeddingService.generateEmbedding(longText);
      
      expect(result.embedding).toHaveLength(1536);
      expect(result.usage.totalTokens).toBeGreaterThan(50);
    });

    it('should handle empty text gracefully', async () => {
      await expect(async () => {
        await embeddingService.generateEmbedding('');
      }).rejects.toThrow();
    });

    it('should handle whitespace-only text', async () => {
      await expect(async () => {
        await embeddingService.generateEmbedding('   \n\t   ');
      }).rejects.toThrow();
    });

    it('should preprocess text correctly', async () => {
      const textWithExtraSpaces = '  This   has   extra   spaces  ';
      const result = await embeddingService.generateEmbedding(textWithExtraSpaces);
      
      expect(result.embedding).toHaveLength(1536);
      expect(result.usage.totalTokens).toBeGreaterThan(0);
    });
  });

  describe('Batch Embedding Generation', () => {
    it('should generate embeddings for multiple texts', async () => {
      const texts = [
        'First video description',
        'Second video about nature',
        'Third video with action scenes'
      ];
      
      const result = await embeddingService.generateBatchEmbeddings(texts);
      
      expect(result.embeddings).toHaveLength(3);
      expect(result.dimensions).toBe(1536);
      expect(result.model).toBe('text-embedding-3-small');
      expect(result.totalUsage.totalTokens).toBeGreaterThan(0);
      
      result.embeddings.forEach((embedding, index) => {
        expect(embedding.embedding).toHaveLength(1536);
        expect(embedding.index).toBe(index);
      });
    });

    it('should handle large batch sizes', async () => {
      const texts = Array.from({ length: 50 }, (_, i) => `Video description number ${i + 1}`);
      
      const result = await embeddingService.generateBatchEmbeddings(texts);
      
      expect(result.embeddings).toHaveLength(50);
      expect(result.totalUsage.totalTokens).toBeGreaterThan(100);
    });

    it('should reject oversized batches', async () => {
      const texts = Array.from({ length: 3000 }, (_, i) => `Text ${i}`);
      
      await expect(async () => {
        await embeddingService.generateBatchEmbeddings(texts);
      }).rejects.toThrow('Batch size too large');
    });

    it('should handle empty batch', async () => {
      await expect(async () => {
        await embeddingService.generateBatchEmbeddings([]);
      }).rejects.toThrow();
    });
  });

  describe('Video Metadata Embedding', () => {
    it('should generate embedding from video metadata', async () => {
      const metadata = {
        filename: 'test_video.mp4',
        description: 'A test video showing various scenes',
        tags: ['test', 'demo', 'sample'],
        transcription: 'Hello world, this is a test video',
        scenes: ['intro scene', 'main content', 'outro']
      };
      
      const result = await embeddingService.generateVideoMetadataEmbedding(metadata);
      
      expect(result.embedding).toHaveLength(1536);
      expect(result.usage.totalTokens).toBeGreaterThan(0);
    });

    it('should handle metadata with only filename', async () => {
      const metadata = {
        filename: 'simple_video.mp4'
      };
      
      const result = await embeddingService.generateVideoMetadataEmbedding(metadata);
      
      expect(result.embedding).toHaveLength(1536);
    });

    it('should clean filename properly', async () => {
      const metadata = {
        filename: 'test-video_with_underscores-and-dashes.mp4'
      };
      
      const result = await embeddingService.generateVideoMetadataEmbedding(metadata);
      
      expect(result.embedding).toHaveLength(1536);
    });

    it('should handle long transcriptions', async () => {
      const longTranscription = 'This is a very long transcription that would normally exceed token limits. '.repeat(100);
      
      const metadata = {
        filename: 'long_video.mp4',
        transcription: longTranscription
      };
      
      const result = await embeddingService.generateVideoMetadataEmbedding(metadata);
      
      expect(result.embedding).toHaveLength(1536);
    });

    it('should reject empty metadata', async () => {
      await expect(async () => {
        await embeddingService.generateVideoMetadataEmbedding({});
      }).rejects.toThrow('No metadata provided');
    });
  });

  describe('Similarity Calculations', () => {
    it('should calculate cosine similarity correctly', () => {
      const vectorA = [1, 0, 0];
      const vectorB = [0, 1, 0];
      const vectorC = [1, 0, 0];
      
      const similarityAB = EmbeddingService.calculateCosineSimilarity(vectorA, vectorB);
      const similarityAC = EmbeddingService.calculateCosineSimilarity(vectorA, vectorC);
      
      expect(similarityAB).toBeCloseTo(0, 5);
      expect(similarityAC).toBeCloseTo(1, 5);
    });

    it('should handle identical vectors', () => {
      const vector = [1, 2, 3, 4, 5];
      const similarity = EmbeddingService.calculateCosineSimilarity(vector, vector);
      
      expect(similarity).toBeCloseTo(1, 5);
    });

    it('should handle zero vectors', () => {
      const zeroVector = [0, 0, 0];
      const regularVector = [1, 2, 3];
      
      const similarity = EmbeddingService.calculateCosineSimilarity(zeroVector, regularVector);
      
      // Cosine similarity with zero vector should be NaN
      expect(similarity).toBeNaN();
    });

    it('should reject different dimension vectors', () => {
      const vectorA = [1, 2, 3];
      const vectorB = [1, 2, 3, 4];
      
      expect(() => {
        EmbeddingService.calculateCosineSimilarity(vectorA, vectorB);
      }).toThrow('Vectors must have the same dimensions');
    });
  });

  describe('Performance Tests', () => {
    it('should generate single embedding within reasonable time', async () => {
      const startTime = Date.now();
      
      await embeddingService.generateEmbedding('Performance test text');
      
      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(5000); // Should complete within 5 seconds
    });

    it('should generate batch embeddings efficiently', async () => {
      const texts = Array.from({ length: 10 }, (_, i) => `Batch performance test ${i}`);
      const startTime = Date.now();
      
      await embeddingService.generateBatchEmbeddings(texts);
      
      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(10000); // Should complete within 10 seconds
    });
  });

  describe('Error Handling', () => {
    it('should handle API errors gracefully', async () => {
      // This test would require mocking the OpenAI client to simulate an error
      // For now, we'll test with invalid input that should cause an API error
      
      const invalidText = 'x'.repeat(100000); // Very long text that might exceed limits
      
      await expect(async () => {
        await embeddingService.generateEmbedding(invalidText);
      }).rejects.toThrow();
    });
  });
});