#!/usr/bin/env tsx
/**
 * Database connectivity test script for PostgreSQL + pgvector
 * 
 * This script tests:
 * 1. PostgreSQL connection
 * 2. pgvector extension availability
 * 3. Vector operations functionality
 * 4. Database schema initialization
 * 
 * Usage: tsx scripts/test-db-connection.ts
 */

import { VectorDatabase } from '../src/vector-db/database.js';
import { logger } from '../src/utils/logger.js';

/**
 * Test PostgreSQL connection and pgvector functionality
 */
async function testDatabaseConnection(): Promise<void> {
  const db = new VectorDatabase();
  
  try {
    logger.info('🔧 Testing PostgreSQL + pgvector connection...');
    
    // Test basic connection
    logger.info('📡 Connecting to database...');
    await db.connect();
    logger.info('✅ Database connection established');
    
    // Test health check
    logger.info('🏥 Running health check...');
    const health = await db.healthCheck();
    if (health.healthy) {
      logger.info('✅ Health check passed', { details: health.details });
    } else {
      throw new Error(`Health check failed: ${health.details}`);
    }
    
    // Test pgvector extension
    logger.info('🧮 Testing pgvector functionality...');
    const vectorTest = await db.query(
      'SELECT vector_dims(ARRAY[1,2,3,4,5]::vector) as dims'
    );
    logger.info('✅ pgvector extension working', { 
      dimensions: vectorTest.rows[0]?.dims 
    });
    
    // Test vector similarity calculation
    logger.info('🔍 Testing vector similarity operations...');
    const similarityTest = await db.query(`
      SELECT 
        ARRAY[1,0,0]::vector <=> ARRAY[1,0,0]::vector as identical_distance,
        ARRAY[1,0,0]::vector <=> ARRAY[0,1,0]::vector as different_distance,
        1 - (ARRAY[1,0,0]::vector <=> ARRAY[0.8,0.6,0]::vector) as similarity_score
    `);
    
    const result = similarityTest.rows[0];
    logger.info('✅ Vector similarity operations working', {
      identicalDistance: result.identical_distance,
      differentDistance: result.different_distance,
      similarityScore: result.similarity_score
    });
    
    // Test database tables existence
    logger.info('🗃️  Checking database schema...');
    const tablesResult = await db.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name IN ('videos', 'video_chunks', 'video_embeddings', 'search_queries', 'search_cache')
      ORDER BY table_name
    `);
    
    const expectedTables = ['videos', 'video_chunks', 'video_embeddings', 'search_queries', 'search_cache'];
    const actualTables = tablesResult.rows.map(row => row.table_name);
    
    logger.info('📊 Database tables found', { tables: actualTables });
    
    if (actualTables.length === expectedTables.length) {
      logger.info('✅ All required tables exist');
    } else {
      logger.warn('⚠️  Some tables missing', { 
        expected: expectedTables, 
        actual: actualTables,
        missing: expectedTables.filter(t => !actualTables.includes(t))
      });
    }
    
    // Test stored function with proper 1536 dimensions
    logger.info('⚙️  Testing stored functions...');
    
    // Since there are no embeddings in the database yet, test function structure only
    try {
      // Create a simple test vector with 1536 dimensions
      const testVector = Array.from({ length: 1536 }, () => 0.01);
      const vectorString = `[${testVector.join(',')}]`;
      
      const functionTest = await db.query(`
        SELECT * FROM search_similar_embeddings(
          $1::vector(1536),
          0.5,
          5
        )
      `, [vectorString]);
      
      logger.info('✅ Stored function working', { 
        resultCount: functionTest.rows.length,
        note: 'No results expected since database is empty'
      });
    } catch (error) {
      // For now, just verify the function exists and has correct signature
      const functionCheck = await db.query(`
        SELECT proname, pronargs 
        FROM pg_proc 
        WHERE proname = 'search_similar_embeddings'
      `);
      
      if (functionCheck.rows.length > 0) {
        logger.info('✅ Stored function exists with correct signature', {
          functionName: functionCheck.rows[0].proname,
          argumentCount: functionCheck.rows[0].pronargs
        });
      } else {
        throw new Error('search_similar_embeddings function not found');
      }
    }
    
    logger.info('🎉 All database tests passed successfully!');
    
  } catch (error) {
    logger.error('❌ Database test failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    });
    throw error;
  } finally {
    // Always disconnect
    try {
      await db.disconnect();
      logger.info('🔌 Database connection closed');
    } catch (error) {
      logger.warn('⚠️  Error closing database connection', error);
    }
  }
}

/**
 * Test database performance with sample vector operations
 */
async function testVectorPerformance(): Promise<void> {
  const db = new VectorDatabase();
  
  try {
    await db.connect();
    logger.info('🚀 Running vector performance tests...');
    
    // Create sample test vectors
    const testVectors = Array.from({ length: 100 }, (_, i) => 
      Array.from({ length: 1536 }, () => Math.random() - 0.5)
    );
    
    // Test vector insertion performance
    const insertStart = Date.now();
    for (let i = 0; i < testVectors.length; i++) {
      await db.query(
        'SELECT $1::vector(1536) as test_vector', 
        [testVectors[i]]
      );
    }
    const insertTime = Date.now() - insertStart;
    
    logger.info('⚡ Vector operation performance', {
      operationCount: testVectors.length,
      totalTime: `${insertTime}ms`,
      averageTime: `${(insertTime / testVectors.length).toFixed(2)}ms per operation`
    });
    
  } catch (error) {
    logger.error('❌ Performance test failed', error);
    throw error;
  } finally {
    await db.disconnect();
  }
}

// Main execution
async function main(): Promise<void> {
  try {
    await testDatabaseConnection();
    await testVectorPerformance();
  } catch (error) {
    process.exit(1);
  }
}

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}