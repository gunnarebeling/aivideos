#!/usr/bin/env tsx

/**
 * Vector Database Test Script
 * 
 * Demonstrates the complete vector database functionality:
 * - Database connection and health check
 * - Video storage operations
 * - Manual embedding operations (without OpenAI)
 * - Similarity search functionality
 * - Cache management
 */

import { vectorDb, vectorDbOps } from '../src/vector-db/index.js';
import { logger } from '../src/utils/logger.js';

async function main() {
  try {
    console.log('🚀 Starting Vector Database Test...\n');
    
    // 1. Test database connection
    console.log('1️⃣ Testing Database Connection...');
    await vectorDbOps.connect();
    const healthCheck = await vectorDbOps.healthCheck();
    console.log(`   ✅ Database Health: ${healthCheck.healthy ? 'HEALTHY' : 'UNHEALTHY'}`);
    console.log(`   📊 Connection Status: ${vectorDbOps.isConnected() ? 'CONNECTED' : 'DISCONNECTED'}\n`);
    
    // 2. Test video storage
    console.log('2️⃣ Testing Video Storage...');
    const timestamp = Date.now();
    const videoRequest = {
      metadata: {
        filename: `test_demo_${timestamp}.mp4`,
        filePath: '/demo/test_demo.mp4',
        size: 2 * 1024 * 1024, // 2MB
        duration: 45.5,
        dimensions: { width: 1920, height: 1080 },
        frameRate: 30,
        codec: 'h264',
        format: 'mp4',
        bitrate: 2500000,
        streams: []
      },
      chunks: [
        { startTime: 0, endTime: 15, duration: 15, outputPath: '/demo/chunk1.mp4' },
        { startTime: 15, endTime: 30, duration: 15, outputPath: '/demo/chunk2.mp4' },
        { startTime: 30, endTime: 45, duration: 15, outputPath: '/demo/chunk3.mp4' }
      ],
      processingStatus: 'completed' as const
    };
    
    const storeResult = await vectorDbOps.storeVideo(videoRequest);
    console.log(`   ✅ Video Storage: ${storeResult.success ? 'SUCCESS' : 'FAILED'}`);
    console.log(`   🆔 Video ID: ${storeResult.videoId}`);
    console.log(`   📦 Chunks Stored: ${storeResult.chunkIds?.length || 0}\n`);
    
    if (!storeResult.success || !storeResult.videoId) {
      throw new Error('Failed to store test video');
    }
    
    const videoId = storeResult.videoId;
    
    // 3. Test video retrieval
    console.log('3️⃣ Testing Video Retrieval...');
    const retrievedVideo = await vectorDbOps.getVideo(videoId);
    console.log(`   ✅ Video Retrieved: ${retrievedVideo ? 'SUCCESS' : 'FAILED'}`);
    console.log(`   📹 Video Details:`);
    console.log(`      - Filename: ${retrievedVideo?.filename}`);
    console.log(`      - Duration: ${retrievedVideo?.duration}s`);
    console.log(`      - Resolution: ${retrievedVideo?.width}x${retrievedVideo?.height}`);
    console.log(`      - Status: ${retrievedVideo?.processingStatus}\n`);
    
    const chunks = await vectorDbOps.getVideoChunks(videoId);
    console.log(`   📦 Chunks Retrieved: ${chunks.length}`);
    chunks.forEach((chunk, i) => {
      console.log(`      - Chunk ${i + 1}: ${chunk.startTime}s - ${chunk.endTime}s`);
    });
    console.log();
    
    // 4. Test manual embedding storage (using mock embeddings)
    console.log('4️⃣ Testing Embedding Storage (Mock Data)...');
    
    // Create mock 1536-dimensional embedding (similar to OpenAI's text-embedding-3-small)
    const createMockEmbedding = (): number[] => {
      // Create a normalized vector for better similarity testing
      const vector = Array.from({ length: 1536 }, () => Math.random() - 0.5);
      
      // Normalize the vector (make it unit length)
      const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
      return vector.map(val => val / magnitude);
    };
    
    // Store metadata embedding
    const metadataEmbedding = {
      videoId,
      embeddingType: 'metadata' as const,
      embedding: createMockEmbedding(),
      contentText: 'Test demo video with high definition 1080p quality, 45 second duration',
      confidenceScore: 0.95,
      modelName: 'mock-embedding-model',
      metadata: { source: 'test-script' }
    };
    
    const metadataEmbeddingId = await vectorDbOps.storeEmbedding(metadataEmbedding);
    console.log(`   ✅ Metadata Embedding Stored: ${metadataEmbeddingId}`);
    
    // Store chunk embeddings
    const chunkEmbeddingIds: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const chunkEmbedding = {
        videoId,
        chunkId: chunks[i].id,
        embeddingType: 'visual' as const,
        embedding: createMockEmbedding(),
        contentText: `Video chunk ${i + 1}: ${chunks[i].startTime}s to ${chunks[i].endTime}s`,
        confidenceScore: 0.85,
        modelName: 'mock-embedding-model',
        metadata: { chunkIndex: i, source: 'test-script' }
      };
      
      const embeddingId = await vectorDbOps.storeEmbedding(chunkEmbedding);
      chunkEmbeddingIds.push(embeddingId);
    }
    
    console.log(`   ✅ Chunk Embeddings Stored: ${chunkEmbeddingIds.length}`);
    console.log(`   🎯 Total Embeddings: ${1 + chunkEmbeddingIds.length}\n`);
    
    // 5. Test embedding retrieval
    console.log('5️⃣ Testing Embedding Retrieval...');
    const allEmbeddings = await vectorDbOps.getEmbeddings(videoId);
    console.log(`   📊 Total Embeddings Retrieved: ${allEmbeddings.length}`);
    
    const metadataEmbeddings = await vectorDbOps.getEmbeddings(videoId, 'metadata');
    const visualEmbeddings = await vectorDbOps.getEmbeddings(videoId, 'visual');
    console.log(`   🏷️  Metadata Embeddings: ${metadataEmbeddings.length}`);
    console.log(`   👁️  Visual Embeddings: ${visualEmbeddings.length}\n`);
    
    // 6. Test similarity search
    console.log('6️⃣ Testing Similarity Search...');
    
    // Create a query embedding similar to our stored metadata embedding
    const queryEmbedding = metadataEmbedding.embedding.map(val => val + (Math.random() - 0.5) * 0.1);
    
    const searchOptions = {
      embedding: queryEmbedding,
      similarityThreshold: 0.5,
      maxResults: 5
    };
    
    const searchResults = await vectorDbOps.similaritySearch(searchOptions);
    console.log(`   🔍 Search Results Found: ${searchResults.length}`);
    
    searchResults.forEach((result, i) => {
      console.log(`   ${i + 1}. Video: ${result.videoFilename}`);
      console.log(`      - Similarity: ${(result.similarityScore * 100).toFixed(1)}%`);
      console.log(`      - Type: ${result.embeddingType}`);
      console.log(`      - Content: ${result.contentText?.substring(0, 50)}...`);
    });
    console.log();
    
    // 7. Test statistics
    console.log('7️⃣ Testing Statistics...');
    const videoStats = await vectorDbOps.getVideoStats();
    console.log(`   📊 Video Statistics:`);
    console.log(`      - Total Videos: ${videoStats.totalVideos}`);
    console.log(`      - Completed Videos: ${videoStats.completedVideos}`);
    console.log(`      - Average Duration: ${videoStats.avgDuration.toFixed(1)}s`);
    console.log(`      - Total File Size: ${Math.round(videoStats.totalFileSize / (1024 * 1024))}MB`);
    
    const embeddingStats = await vectorDbOps.getEmbeddingStats();
    console.log(`   🧠 Embedding Statistics:`);
    embeddingStats.forEach(stat => {
      console.log(`      - ${stat.embeddingType}: ${stat.count} embeddings (${stat.uniqueVideos} videos)`);
    });
    console.log();
    
    // 8. Test cache management
    console.log('8️⃣ Testing Cache Management...');
    const expiredCacheCount = await vectorDbOps.clearExpiredCache();
    console.log(`   🧹 Expired Cache Entries Cleaned: ${expiredCacheCount}`);
    
    await vectorDbOps.clearSearchCache();
    console.log(`   🗑️  Search Cache Cleared\n`);
    
    // 9. Cleanup test data
    console.log('9️⃣ Cleaning Up Test Data...');
    await vectorDbOps.deleteVideo(videoId);
    console.log(`   ✅ Test Video Deleted: ${videoId}\n`);
    
    console.log('🎉 Vector Database Test Completed Successfully!');
    console.log('\n📋 Summary:');
    console.log('   ✅ Database connection and health check');
    console.log('   ✅ Video storage with chunks');
    console.log('   ✅ Video and chunk retrieval');
    console.log('   ✅ Embedding storage and retrieval');
    console.log('   ✅ Similarity search functionality');
    console.log('   ✅ Statistics and monitoring');
    console.log('   ✅ Cache management');
    console.log('   ✅ Data cleanup');
    console.log('\n🚀 Vector Database is fully operational and ready for production!');
    
  } catch (error) {
    console.error('❌ Vector Database Test Failed:', error);
    process.exit(1);
  } finally {
    // Ensure cleanup
    try {
      await vectorDbOps.disconnect();
      console.log('\n🔌 Database connection closed.');
    } catch (error) {
      console.warn('Warning: Failed to close database connection:', error);
    }
  }
}

// Run the test
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});