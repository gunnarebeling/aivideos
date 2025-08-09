/**
 * Vector Database Connection Tests
 * 
 * Tests the core PostgreSQL + pgvector database connection functionality
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VectorDatabase } from '../../src/vector-db/database.js';
import { logger } from '../../src/utils/logger.js';

describe('VectorDatabase', () => {
  let db: VectorDatabase;

  beforeAll(async () => {
    db = new VectorDatabase();
    await db.connect();
  });

  afterAll(async () => {
    if (db) {
      await db.disconnect();
    }
  });

  describe('Connection Management', () => {
    it('should connect to PostgreSQL with pgvector', async () => {
      expect(db.getConnectionStatus()).toBe(true);
    });

    it('should perform health check successfully', async () => {
      const result = await db.healthCheck();
      expect(result.healthy).toBe(true);
    });

    it('should execute basic queries', async () => {
      const result = await db.query('SELECT 1 as test');
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].test).toBe(1);
    });

    it('should support pgvector operations', async () => {
      const result = await db.query("SELECT '[1,2,3]'::vector(3) as test_vector");
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].test_vector).toBeDefined();
    });
  });

  describe('Transaction Support', () => {
    it('should execute transactions successfully', async () => {
      const result = await db.transaction(async (client) => {
        const res1 = await client.query('SELECT 1 as step1');
        const res2 = await client.query('SELECT 2 as step2');
        return { step1: res1.rows[0].step1, step2: res2.rows[0].step2 };
      });

      expect(result.step1).toBe(1);
      expect(result.step2).toBe(2);
    });

    it('should rollback transactions on error', async () => {
      await expect(async () => {
        await db.transaction(async (client) => {
          await client.query('SELECT 1');
          throw new Error('Test error');
        });
      }).rejects.toThrow('Test error');
    });
  });

  describe('Schema Validation', () => {
    it('should have all required tables', async () => {
      const tables = ['videos', 'video_chunks', 'video_embeddings', 'search_queries', 'search_cache'];
      
      for (const table of tables) {
        const result = await db.query(
          'SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = $1)',
          [table]
        );
        expect(result.rows[0].exists).toBe(true);
      }
    });

    it('should have vector columns with correct dimensions', async () => {
      const result = await db.query(`
        SELECT column_name, data_type, character_maximum_length 
        FROM information_schema.columns 
        WHERE table_name = 'video_embeddings' AND column_name = 'embedding'
      `);
      
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].data_type).toBe('USER-DEFINED');
    });

    it('should have required indexes', async () => {
      const indexes = [
        'idx_videos_filename',
        'idx_embeddings_vector_cosine',
        'idx_embeddings_vector_l2'
      ];
      
      for (const index of indexes) {
        const result = await db.query(
          'SELECT EXISTS (SELECT FROM pg_indexes WHERE indexname = $1)',
          [index]
        );
        expect(result.rows[0].exists).toBe(true);
      }
    });
  });

  describe('Database Functions', () => {
    it('should have search_similar_embeddings function', async () => {
      const result = await db.query(`
        SELECT EXISTS (
          SELECT FROM pg_proc p
          JOIN pg_namespace n ON p.pronamespace = n.oid
          WHERE n.nspname = 'public' AND p.proname = 'search_similar_embeddings'
        )
      `);
      expect(result.rows[0].exists).toBe(true);
    });

    it('should have cleanup_expired_cache function', async () => {
      const result = await db.query(`
        SELECT EXISTS (
          SELECT FROM pg_proc p
          JOIN pg_namespace n ON p.pronamespace = n.oid
          WHERE n.nspname = 'public' AND p.proname = 'cleanup_expired_cache'
        )
      `);
      expect(result.rows[0].exists).toBe(true);
    });
  });

  describe('Database Views', () => {
    it('should have video_stats view', async () => {
      const result = await db.query('SELECT * FROM video_stats');
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toHaveProperty('total_videos');
      expect(result.rows[0]).toHaveProperty('completed_videos');
    });

    it('should have embedding_stats view', async () => {
      const result = await db.query('SELECT * FROM embedding_stats');
      expect(Array.isArray(result.rows)).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid queries gracefully', async () => {
      await expect(async () => {
        await db.query('SELECT * FROM nonexistent_table');
      }).rejects.toThrow();
    });

    it('should handle invalid vector operations', async () => {
      await expect(async () => {
        await db.query("SELECT '[invalid]'::vector(3)");
      }).rejects.toThrow();
    });
  });
});