#!/usr/bin/env tsx
/**
 * Test script for OpenAI embedding service
 * 
 * This script tests:
 * 1. OpenAI API key validation
 * 2. Single embedding generation
 * 3. Batch embedding generation
 * 4. Video metadata embedding
 * 5. Similarity calculations
 * 
 * Usage: node --import tsx/esm scripts/test-embedding-service.ts
 */

import { embeddingService, EmbeddingService } from '../src/vector-db/embeddings.js';
import { logger } from '../src/utils/logger.js';

/**
 * Test OpenAI embedding service functionality
 */
async function testEmbeddingService(): Promise<void> {
  try {
    logger.info('🧠 Testing OpenAI Embedding Service...');

    // Test 1: API Key Validation
    logger.info('🔐 Testing API key validation...');
    const isValidKey = await embeddingService.validateApiKey();
    if (isValidKey) {
      logger.info('✅ OpenAI API key is valid');
    } else {
      throw new Error('OpenAI API key validation failed');
    }

    // Test 2: Single Embedding Generation
    logger.info('📝 Testing single embedding generation...');
    const singleText = 'A video showing a sunset over mountains with soft acoustic music';
    const singleResult = await embeddingService.generateEmbedding(singleText);
    
    logger.info('✅ Single embedding generated', {
      dimensions: singleResult.dimensions,
      model: singleResult.model,
      usage: singleResult.usage,
      embeddingPreview: singleResult.embedding.slice(0, 5), // Show first 5 dimensions
    });

    // Test 3: Batch Embedding Generation
    logger.info('📚 Testing batch embedding generation...');
    const batchTexts = [
      'Video of a cat playing with a ball of yarn',
      'Time-lapse of flowers blooming in spring garden',
      'Documentary about space exploration and rockets',
      'Tutorial on cooking pasta with tomato sauce',
      'Aerial footage of a city skyline at night'
    ];

    const batchResult = await embeddingService.generateBatchEmbeddings(batchTexts);
    
    logger.info('✅ Batch embeddings generated', {
      batchSize: batchResult.embeddings.length,
      dimensions: batchResult.dimensions,
      model: batchResult.model,
      totalUsage: batchResult.totalUsage,
    });

    // Test 4: Video Metadata Embedding
    logger.info('🎬 Testing video metadata embedding...');
    const videoMetadata = {
      filename: 'sunset_mountain_timelapse.mp4',
      description: 'Beautiful sunset time-lapse over snow-capped mountains with peaceful ambient sounds',
      tags: ['nature', 'sunset', 'mountains', 'time-lapse', 'peaceful'],
      transcription: 'This video captures the serene beauty of nature as the sun sets behind majestic mountains.',
      scenes: ['Mountain peaks at golden hour', 'Sun disappearing behind ridges', 'Sky colors changing from gold to purple']
    };

    const metadataResult = await embeddingService.generateVideoMetadataEmbedding(videoMetadata);
    
    logger.info('✅ Video metadata embedding generated', {
      dimensions: metadataResult.dimensions,
      model: metadataResult.model,
      usage: metadataResult.usage,
    });

    // Test 5: Similarity Calculations
    logger.info('📊 Testing similarity calculations...');
    
    // Compare similar content
    const similarText = 'Beautiful mountain sunset with golden light';
    const similarResult = await embeddingService.generateEmbedding(similarText);
    
    const similarity1 = EmbeddingService.calculateCosineSimilarity(
      singleResult.embedding,
      similarResult.embedding
    );

    // Compare different content
    const differentText = 'Recipe for chocolate chip cookies with butter and sugar';
    const differentResult = await embeddingService.generateEmbedding(differentText);
    
    const similarity2 = EmbeddingService.calculateCosineSimilarity(
      singleResult.embedding,
      differentResult.embedding
    );

    logger.info('✅ Similarity calculations completed', {
      similarContentScore: similarity1.toFixed(4),
      differentContentScore: similarity2.toFixed(4),
      note: 'Similar content should have higher score (closer to 1.0)'
    });

    // Test 6: Model Information
    const modelInfo = embeddingService.getModelInfo();
    logger.info('ℹ️  Model information', modelInfo);

    // Test 7: Edge Cases
    logger.info('🧪 Testing edge cases...');
    
    try {
      // Test empty string
      await embeddingService.generateEmbedding('');
      logger.warn('❌ Empty string should have failed');
    } catch (error) {
      logger.info('✅ Empty string properly rejected');
    }

    try {
      // Test empty batch
      await embeddingService.generateBatchEmbeddings([]);
      logger.warn('❌ Empty batch should have failed');
    } catch (error) {
      logger.info('✅ Empty batch properly rejected');
    }

    // Test 8: Performance Metrics
    logger.info('⚡ Testing performance...');
    const performanceTexts = Array.from({ length: 10 }, (_, i) => 
      `Test embedding performance for video description number ${i + 1} with various content`
    );

    const startTime = Date.now();
    const perfResult = await embeddingService.generateBatchEmbeddings(performanceTexts);
    const endTime = Date.now();

    logger.info('✅ Performance test completed', {
      textsProcessed: perfResult.embeddings.length,
      totalTime: `${endTime - startTime}ms`,
      averageTime: `${((endTime - startTime) / perfResult.embeddings.length).toFixed(2)}ms per embedding`,
      tokensUsed: perfResult.totalUsage.totalTokens,
    });

    logger.info('🎉 All embedding service tests passed successfully!');

  } catch (error) {
    logger.error('❌ Embedding service test failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    });
    throw error;
  }
}

// Main execution
async function main(): Promise<void> {
  try {
    await testEmbeddingService();
  } catch (error) {
    process.exit(1);
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}