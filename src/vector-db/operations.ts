/**
 * Vector Database Operations Implementation
 * 
 * This class provides complete CRUD operations for the PostgreSQL + pgvector database.
 * It implements the VectorDbOperations interface with:
 * 
 * 1. Video storage and management
 * 2. Embedding storage and retrieval
 * 3. Semantic search with similarity scoring
 * 4. Batch operations for performance
 * 5. Caching and optimization
 * 6. Statistics and monitoring
 */

import { v4 as uuidv4 } from 'uuid';
import { vectorDb, VectorDatabase } from './database.js';
import { logger } from '../utils/logger.js';
import { vectorConfig } from '../config/index.js';
import {
  VectorDbOperations,
  Video,
  VideoChunkDb,
  VideoEmbedding,
  SearchQuery,
  VideoStorageRequest,
  VideoStorageResult,
  BatchEmbeddingRequest,
  BatchEmbeddingResult,
  SimilaritySearchOptions,
  SimilaritySearchResult,
  SemanticSearchOptions,
  SemanticSearchResult,
  VideoStats,
  EmbeddingStats,
  VideoStatus,
  EmbeddingType
} from './types.js';

/**
 * Complete vector database operations implementation
 * 
 * This class handles all database operations for video embeddings and semantic search.
 * Key features:
 * - Connection management with automatic reconnection
 * - Transaction support for data consistency
 * - Batch operations for performance
 * - Built-in caching for search optimization
 * - Comprehensive error handling and logging
 */
export class VectorDbOperationsImpl implements VectorDbOperations {
  private db: VectorDatabase;

  constructor(database?: VectorDatabase) {
    this.db = database || vectorDb;
  }

  // =================================================================
  // CONNECTION MANAGEMENT
  // =================================================================

  /**
   * Connect to the database
   * Initializes the connection pool and verifies pgvector extension
   */
  async connect(): Promise<void> {
    try {
      await this.db.connect();
      logger.info('VectorDbOperations: Connected to database');
    } catch (error) {
      logger.error('VectorDbOperations: Failed to connect', error);
      throw error;
    }
  }

  /**
   * Disconnect from the database
   * Closes all connections gracefully
   */
  async disconnect(): Promise<void> {
    try {
      await this.db.disconnect();
      logger.info('VectorDbOperations: Disconnected from database');
    } catch (error) {
      logger.error('VectorDbOperations: Error during disconnect', error);
      throw error;
    }
  }

  /**
   * Check if database is connected
   */
  isConnected(): boolean {
    return this.db.getConnectionStatus();
  }

  // =================================================================
  // VIDEO OPERATIONS
  // =================================================================

  /**
   * Store video metadata and chunks in the database
   * 
   * This operation:
   * 1. Inserts video metadata into the videos table
   * 2. Creates video_chunks entries if chunks are provided
   * 3. Uses transactions to ensure data consistency
   * 4. Returns video and chunk IDs for embedding operations
   */
  async storeVideo(request: VideoStorageRequest): Promise<VideoStorageResult> {
    const startTime = Date.now();
    
    try {
      const result = await this.db.transaction(async (client) => {
        const videoId = uuidv4();
        
        // Insert video metadata
        const videoInsertQuery = `
          INSERT INTO videos (
            id, filename, original_path, file_size, duration, 
            width, height, fps, codec, format, bitrate, 
            processing_status, metadata
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
          ) RETURNING id, created_at
        `;
        
        const videoParams = [
          videoId,
          request.metadata.filename,
          request.metadata.filePath,
          request.metadata.size,
          request.metadata.duration,
          request.metadata.dimensions.width,
          request.metadata.dimensions.height,
          request.metadata.frameRate,
          request.metadata.codec || null,
          request.metadata.format || null,
          request.metadata.bitrate || null,
          request.processingStatus || 'pending',
          JSON.stringify(request.metadata.streams || {})
        ];
        
        const videoResult = await client.query(videoInsertQuery, videoParams);
        logger.debug('VectorDbOperations: Video stored', {
          videoId,
          filename: request.metadata.filename,
          duration: request.metadata.duration
        });
        
        // Insert video chunks if provided
        const chunkIds: string[] = [];
        if (request.chunks && request.chunks.length > 0) {
          const chunkInsertQuery = `
            INSERT INTO video_chunks (
              id, video_id, chunk_index, start_time, end_time, duration, chunk_path
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING id
          `;
          
          for (let i = 0; i < request.chunks.length; i++) {
            const chunk = request.chunks[i];
            const chunkId = uuidv4();
            
            await client.query(chunkInsertQuery, [
              chunkId,
              videoId,
              i,
              chunk.startTime,
              chunk.endTime,
              chunk.duration,
              chunk.outputPath || null
            ]);
            
            chunkIds.push(chunkId);
          }
          
          logger.debug('VectorDbOperations: Video chunks stored', {
            videoId,
            chunkCount: chunkIds.length
          });
        }
        
        return { videoId, chunkIds };
      });
      
      const duration = Date.now() - startTime;
      logger.info('VectorDbOperations: Video storage completed', {
        videoId: result.videoId,
        chunkCount: result.chunkIds.length,
        duration: `${duration}ms`
      });
      
      return {
        success: true,
        videoId: result.videoId,
        chunkIds: result.chunkIds
      };
      
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('VectorDbOperations: Video storage failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duration: `${duration}ms`,
        filename: request.metadata.filename
      });
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Update video processing status
   * Used to track video processing pipeline progress
   */
  async updateVideoStatus(
    videoId: string, 
    status: VideoStatus, 
    errorMessage?: string
  ): Promise<void> {
    try {
      const query = `
        UPDATE videos 
        SET processing_status = $1, error_message = $2, updated_at = NOW()
        WHERE id = $3
      `;
      
      await this.db.query(query, [status, errorMessage || null, videoId]);
      
      logger.debug('VectorDbOperations: Video status updated', {
        videoId,
        status,
        hasError: !!errorMessage
      });
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to update video status', {
        videoId,
        status,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get video by ID
   * Returns complete video metadata
   */
  async getVideo(videoId: string): Promise<Video | null> {
    try {
      const query = `
        SELECT 
          id, filename, original_path as "originalPath", file_size as "fileSize",
          duration, width, height, fps, codec, format, bitrate,
          created_at as "createdAt", updated_at as "updatedAt",
          processing_status as "processingStatus", error_message as "errorMessage",
          metadata
        FROM videos 
        WHERE id = $1
      `;
      
      const result = await this.db.query<Video>(query, [videoId]);
      return result.rows.length > 0 ? result.rows[0] : null;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get video', {
        videoId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get video by filename
   * Useful for duplicate detection and file-based lookups
   */
  async getVideoByFilename(filename: string): Promise<Video | null> {
    try {
      const query = `
        SELECT 
          id, filename, original_path as "originalPath", file_size as "fileSize",
          duration, width, height, fps, codec, format, bitrate,
          created_at as "createdAt", updated_at as "updatedAt",
          processing_status as "processingStatus", error_message as "errorMessage",
          metadata
        FROM videos 
        WHERE filename = $1
      `;
      
      const result = await this.db.query<Video>(query, [filename]);
      return result.rows.length > 0 ? result.rows[0] : null;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get video by filename', {
        filename,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Delete video and all associated data
   * Cascades to chunks, embeddings, and search cache
   */
  async deleteVideo(videoId: string): Promise<void> {
    try {
      await this.db.transaction(async (client) => {
        // Delete from search cache first (no cascade)
        await client.query('DELETE FROM search_cache WHERE video_id = $1', [videoId]);
        
        // Delete video (cascades to chunks and embeddings)
        const result = await client.query('DELETE FROM videos WHERE id = $1', [videoId]);
        
        if (result.rowCount === 0) {
          throw new Error(`Video with ID ${videoId} not found`);
        }
        
        logger.info('VectorDbOperations: Video deleted', { videoId });
      });
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to delete video', {
        videoId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // =================================================================
  // CHUNK OPERATIONS
  // =================================================================

  /**
   * Get all chunks for a video
   * Returns ordered list of video chunks
   */
  async getVideoChunks(videoId: string): Promise<VideoChunkDb[]> {
    try {
      const query = `
        SELECT 
          id, video_id as "videoId", chunk_index as "chunkIndex",
          start_time as "startTime", end_time as "endTime", duration,
          chunk_path as "chunkPath", created_at as "createdAt"
        FROM video_chunks 
        WHERE video_id = $1 
        ORDER BY chunk_index
      `;
      
      const result = await this.db.query<VideoChunkDb>(query, [videoId]);
      return result.rows;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get video chunks', {
        videoId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // =================================================================
  // EMBEDDING OPERATIONS
  // =================================================================

  /**
   * Store a single embedding
   * Used for individual embedding storage after generation
   */
  async storeEmbedding(
    embedding: Omit<VideoEmbedding, 'id' | 'createdAt'>
  ): Promise<string> {
    try {
      const embeddingId = uuidv4();
      
      const query = `
        INSERT INTO video_embeddings (
          id, video_id, chunk_id, embedding_type, embedding, 
          content_text, confidence_score, model_name, metadata
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9
        )
        RETURNING id
      `;
      
      // Convert embedding array to PostgreSQL vector format
      const vectorString = `[${embedding.embedding.join(',')}]`;
      
      const params = [
        embeddingId,
        embedding.videoId,
        embedding.chunkId || null,
        embedding.embeddingType,
        vectorString, // Pass as string, PostgreSQL will cast to vector
        embedding.contentText || null,
        embedding.confidenceScore || null,
        embedding.modelName,
        JSON.stringify(embedding.metadata || {})
      ];
      
      await this.db.query(query, params);
      
      logger.debug('VectorDbOperations: Embedding stored', {
        embeddingId,
        videoId: embedding.videoId,
        type: embedding.embeddingType,
        dimensions: embedding.embedding.length
      });
      
      return embeddingId;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to store embedding', {
        videoId: embedding.videoId,
        type: embedding.embeddingType,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Store multiple embeddings in a batch operation
   * This method generates embeddings from content text and stores them
   * Optimized for bulk embedding storage with transaction support
   */
  async storeEmbeddingsBatch(
    embeddings: BatchEmbeddingRequest[], 
    modelName: string
  ): Promise<BatchEmbeddingResult[]> {
    const startTime = Date.now();
    const results: BatchEmbeddingResult[] = [];
    const { embeddingService } = await import('./embeddings.js');
    
    try {
      // First, generate embeddings for all content texts in batch
      const contentTexts = embeddings.map(req => req.contentText);
      
      logger.debug('VectorDbOperations: Generating batch embeddings', {
        batchSize: contentTexts.length,
        modelName
      });

      const batchEmbeddingResult = await embeddingService.generateBatchEmbeddings(contentTexts);
      
      // Now store all embeddings in a database transaction
      await this.db.transaction(async (client) => {
        const query = `
          INSERT INTO video_embeddings (
            id, video_id, chunk_id, embedding_type, embedding, 
            content_text, confidence_score, model_name, metadata
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9
          )
          RETURNING id
        `;
        
        for (let i = 0; i < embeddings.length; i++) {
          const request = embeddings[i];
          const embeddingData = batchEmbeddingResult.embeddings[i];
          
          try {
            const embeddingId = uuidv4();
            
            // Convert embedding array to PostgreSQL vector format
            const vectorString = `[${embeddingData.embedding.join(',')}]`;
            
            const params = [
              embeddingId,
              request.videoId,
              request.chunkId || null,
              request.embeddingType,
              vectorString, // Pass as string, PostgreSQL will cast to vector
              request.contentText,
              0.9, // Default confidence score for batch operations
              modelName,
              JSON.stringify({
                ...request.metadata,
                tokensUsed: Math.round(batchEmbeddingResult.totalUsage.totalTokens / embeddings.length),
                dimensions: batchEmbeddingResult.dimensions,
                batchIndex: i
              })
            ];
            
            const result = await client.query(query, params);
            
            results.push({
              success: true,
              embeddingId: result.rows[0].id,
              request: request
            });
            
          } catch (error) {
            logger.warn('VectorDbOperations: Failed to store individual embedding', {
              videoId: request.videoId,
              type: request.embeddingType,
              batchIndex: i,
              error: error instanceof Error ? error.message : 'Unknown error'
            });
            
            results.push({
              success: false,
              error: error instanceof Error ? error.message : 'Unknown error',
              request: request
            });
          }
        }
      });
      
      const duration = Date.now() - startTime;
      const successCount = results.filter(r => r.success).length;
      
      logger.info('VectorDbOperations: Batch embedding storage completed', {
        totalRequests: embeddings.length,
        successCount,
        failureCount: embeddings.length - successCount,
        totalTokensUsed: batchEmbeddingResult.totalUsage.totalTokens,
        duration: `${duration}ms`
      });
      
      return results;
      
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('VectorDbOperations: Batch embedding storage failed', {
        totalRequests: embeddings.length,
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get embeddings for a video
   * Optionally filter by embedding type
   */
  async getEmbeddings(
    videoId: string, 
    embeddingType?: EmbeddingType
  ): Promise<VideoEmbedding[]> {
    try {
      let query = `
        SELECT 
          id, video_id as "videoId", chunk_id as "chunkId",
          embedding_type as "embeddingType", embedding,
          content_text as "contentText", confidence_score as "confidenceScore",
          model_name as "modelName", created_at as "createdAt", metadata
        FROM video_embeddings 
        WHERE video_id = $1
      `;
      
      const params: any[] = [videoId];
      
      if (embeddingType) {
        query += ' AND embedding_type = $2';
        params.push(embeddingType);
      }
      
      query += ' ORDER BY created_at';
      
      const result = await this.db.query<VideoEmbedding>(query, params);
      return result.rows;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get embeddings', {
        videoId,
        embeddingType,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Delete embeddings for a video
   * Optionally filter by embedding type
   */
  async deleteEmbeddings(
    videoId: string, 
    embeddingType?: EmbeddingType
  ): Promise<void> {
    try {
      let query = 'DELETE FROM video_embeddings WHERE video_id = $1';
      const params: any[] = [videoId];
      
      if (embeddingType) {
        query += ' AND embedding_type = $2';
        params.push(embeddingType);
      }
      
      const result = await this.db.query(query, params);
      
      logger.info('VectorDbOperations: Embeddings deleted', {
        videoId,
        embeddingType,
        deletedCount: result.rowCount
      });
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to delete embeddings', {
        videoId,
        embeddingType,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // =================================================================
  // SEARCH OPERATIONS
  // =================================================================

  /**
   * Perform similarity search using vector embeddings
   * Core function for semantic search functionality
   */
  async similaritySearch(options: SimilaritySearchOptions): Promise<SimilaritySearchResult[]> {
    const startTime = Date.now();
    
    try {
      // Use the stored function for optimized similarity search
      const query = `
        SELECT * FROM search_similar_embeddings(
          $1::vector(${vectorConfig.dimensions}),
          $2,
          $3,
          $4,
          $5,
          $6
        )
      `;
      
      // Convert embedding array to PostgreSQL vector format
      const vectorString = `[${options.embedding.join(',')}]`;
      
      const params = [
        vectorString,
        options.similarityThreshold || vectorConfig.similarityThreshold,
        options.maxResults || vectorConfig.maxResults,
        options.embeddingTypeFilter || null,
        options.videoDurationMin || null,
        options.videoDurationMax || null
      ];
      
      const result = await this.db.query(query, params);
      
      const searchResults: SimilaritySearchResult[] = result.rows.map(row => ({
        videoId: row.video_id,
        chunkId: row.chunk_id || undefined,
        similarityScore: row.similarity_score,
        embeddingType: row.embedding_type,
        contentText: row.content_text || undefined,
        videoFilename: row.video_filename,
        videoDuration: row.video_duration,
        chunkStartTime: row.chunk_start_time || undefined,
        chunkEndTime: row.chunk_end_time || undefined
      }));
      
      const duration = Date.now() - startTime;
      logger.debug('VectorDbOperations: Similarity search completed', {
        resultCount: searchResults.length,
        threshold: options.similarityThreshold || vectorConfig.similarityThreshold,
        duration: `${duration}ms`
      });
      
      return searchResults;
      
    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('VectorDbOperations: Similarity search failed', {
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Perform semantic search with text query
   * Converts text to embeddings and performs similarity search
   * 
   * This implementation:
   * 1. Checks cache for existing query embeddings
   * 2. Generates embedding for new queries using OpenAI service
   * 3. Performs similarity search using the embedding
   * 4. Caches results for future use
   * 5. Returns enriched results with query metadata
   */
  async semanticSearch(options: SemanticSearchOptions): Promise<SemanticSearchResult[]> {
    const startTime = Date.now();
    const { embeddingService } = await import('./embeddings.js');
    
    try {
      let queryEmbedding: number[];
      let queryId: string | undefined;
      let cached = false;

      // Check if we should use cache and if query exists
      if (options.useCache !== false) {
        const existingQuery = await this.getCachedQuery(options.query);
        if (existingQuery) {
          queryEmbedding = existingQuery.queryEmbedding;
          queryId = existingQuery.id;
          cached = true;
          
          // Update usage statistics
          await this.updateQueryUsage(existingQuery.id);
          
          logger.debug('VectorDbOperations: Using cached query embedding', {
            queryId,
            queryText: options.query.substring(0, 100)
          });
        }
      }

      // Generate new embedding if not cached
      if (!queryEmbedding!) {
        logger.debug('VectorDbOperations: Generating embedding for query', {
          queryLength: options.query.length
        });

        const embeddingResult = await embeddingService.generateEmbedding(options.query);
        queryEmbedding = embeddingResult.embedding;

        // Store query and embedding for future use
        if (options.useCache !== false) {
          queryId = await this.storeQuery(options.query, queryEmbedding);
          logger.debug('VectorDbOperations: Query embedding cached', { queryId });
        }
      }

      // Perform similarity search
      const similarityOptions: SimilaritySearchOptions = {
        embedding: queryEmbedding,
        similarityThreshold: options.similarityThreshold,
        maxResults: options.maxResults,
        embeddingTypeFilter: options.embeddingTypeFilter,
        videoDurationMin: options.videoDurationMin,
        videoDurationMax: options.videoDurationMax
      };

      const similarityResults = await this.similaritySearch(similarityOptions);

      // Convert to semantic search results with additional metadata
      const semanticResults: SemanticSearchResult[] = similarityResults.map(result => ({
        ...result,
        queryId,
        cached
      }));

      // Cache search results if enabled and query was stored
      if (options.useCache !== false && queryId && semanticResults.length > 0) {
        await this.cacheSearchResults(queryId, semanticResults);
      }

      const duration = Date.now() - startTime;
      logger.info('VectorDbOperations: Semantic search completed', {
        query: options.query.substring(0, 100),
        resultCount: semanticResults.length,
        cached,
        duration: `${duration}ms`
      });

      return semanticResults;

    } catch (error) {
      const duration = Date.now() - startTime;
      logger.error('VectorDbOperations: Semantic search failed', {
        query: options.query.substring(0, 100),
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // =================================================================
  // CACHE MANAGEMENT AND QUERY OPERATIONS
  // =================================================================

  /**
   * Get cached query by text
   * Returns the stored query with embedding if found
   */
  private async getCachedQuery(queryText: string): Promise<SearchQuery | null> {
    try {
      const query = `
        SELECT 
          id, query_text as "queryText", query_embedding as "queryEmbedding",
          created_at as "createdAt", last_used_at as "lastUsedAt", usage_count as "usageCount"
        FROM search_queries 
        WHERE query_text = $1
      `;
      
      const result = await this.db.query<SearchQuery>(query, [queryText]);
      return result.rows.length > 0 ? result.rows[0] : null;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get cached query', {
        queryText: queryText.substring(0, 100),
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return null; // Return null on error to trigger new embedding generation
    }
  }

  /**
   * Store query text and embedding for future use
   * Returns the query ID
   */
  private async storeQuery(queryText: string, queryEmbedding: number[]): Promise<string> {
    try {
      const query = `
        INSERT INTO search_queries (query_text, query_embedding)
        VALUES ($1, $2::vector(${vectorConfig.dimensions}))
        ON CONFLICT (query_text) DO UPDATE SET
          last_used_at = NOW(),
          usage_count = search_queries.usage_count + 1
        RETURNING id
      `;
      
      // Convert embedding array to PostgreSQL vector format
      const vectorString = `[${queryEmbedding.join(',')}]`;
      
      const result = await this.db.query(query, [queryText, vectorString]);
      return result.rows[0].id;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to store query', {
        queryText: queryText.substring(0, 100),
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Update query usage statistics
   */
  private async updateQueryUsage(queryId: string): Promise<void> {
    try {
      const query = `
        UPDATE search_queries 
        SET last_used_at = NOW(), usage_count = usage_count + 1
        WHERE id = $1
      `;
      
      await this.db.query(query, [queryId]);
      
    } catch (error) {
      logger.warn('VectorDbOperations: Failed to update query usage', {
        queryId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      // Don't throw error - this is non-critical functionality
    }
  }

  /**
   * Cache search results for a query
   */
  private async cacheSearchResults(queryId: string, results: SemanticSearchResult[]): Promise<void> {
    try {
      // First clear any existing cache for this query
      await this.db.query('DELETE FROM search_cache WHERE query_id = $1', [queryId]);

      // Insert new results
      const insertQuery = `
        INSERT INTO search_cache (query_id, video_id, similarity_score, rank_position)
        VALUES ($1, $2, $3, $4)
      `;

      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        await this.db.query(insertQuery, [queryId, result.videoId, result.similarityScore, i + 1]);
      }

      logger.debug('VectorDbOperations: Search results cached', {
        queryId,
        resultCount: results.length
      });

    } catch (error) {
      logger.warn('VectorDbOperations: Failed to cache search results', {
        queryId,
        resultCount: results.length,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      // Don't throw error - caching is non-critical
    }
  }

  /**
   * Clear expired search cache entries
   * Returns the number of entries deleted
   */
  async clearExpiredCache(): Promise<number> {
    try {
      const result = await this.db.query('SELECT cleanup_expired_cache()');
      const deletedCount = result.rows[0]?.cleanup_expired_cache || 0;
      
      logger.debug('VectorDbOperations: Expired cache cleared', { deletedCount });
      return deletedCount;
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to clear expired cache', error);
      throw error;
    }
  }

  /**
   * Clear search cache entries
   * Optionally clear for a specific query ID
   */
  async clearSearchCache(queryId?: string): Promise<void> {
    try {
      let query = 'DELETE FROM search_cache';
      const params: string[] = [];
      
      if (queryId) {
        query += ' WHERE query_id = $1';
        params.push(queryId);
      }
      
      const result = await this.db.query(query, params);
      
      logger.info('VectorDbOperations: Search cache cleared', {
        queryId,
        deletedCount: result.rowCount
      });
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to clear search cache', {
        queryId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // =================================================================
  // STATISTICS AND MONITORING
  // =================================================================

  /**
   * Get video statistics
   * Returns comprehensive stats about videos in the database
   */
  async getVideoStats(): Promise<VideoStats> {
    try {
      const result = await this.db.query('SELECT * FROM video_stats');
      const stats = result.rows[0];
      
      return {
        totalVideos: parseInt(stats?.total_videos || '0'),
        completedVideos: parseInt(stats?.completed_videos || '0'),
        processingVideos: parseInt(stats?.processing_videos || '0'),
        failedVideos: parseInt(stats?.failed_videos || '0'),
        pendingVideos: parseInt(stats?.pending_videos || '0'),
        avgDuration: parseFloat(stats?.avg_duration || '0'),
        totalFileSize: parseInt(stats?.total_file_size || '0'),
        daysWithUploads: parseInt(stats?.days_with_uploads || '0')
      };
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get video stats', error);
      throw error;
    }
  }

  /**
   * Get embedding statistics
   * Returns stats about embeddings by type and model
   */
  async getEmbeddingStats(): Promise<EmbeddingStats[]> {
    try {
      const result = await this.db.query('SELECT * FROM embedding_stats ORDER BY embedding_type');
      
      return result.rows.map(row => ({
        embeddingType: row.embedding_type,
        count: parseInt(row.count),
        uniqueVideos: parseInt(row.unique_videos),
        avgConfidence: parseFloat(row.avg_confidence || '0'),
        modelName: row.model_name
      }));
      
    } catch (error) {
      logger.error('VectorDbOperations: Failed to get embedding stats', error);
      throw error;
    }
  }

  /**
   * Perform database health check
   * Tests basic connectivity and pgvector functionality
   */
  async healthCheck(): Promise<{ healthy: boolean; details?: string }> {
    try {
      return await this.db.healthCheck();
    } catch (error) {
      logger.error('VectorDbOperations: Health check failed', error);
      return {
        healthy: false,
        details: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }
}

// Export singleton instance
export const vectorDbOps = new VectorDbOperationsImpl();