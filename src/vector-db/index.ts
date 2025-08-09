/**
 * Vector Database Module Index
 * 
 * Central exports for the vector database integration system.
 * Provides access to all vector database operations, embedding services, and pipeline functionality.
 */

// Core database operations
export { VectorDatabase, vectorDb } from './database.js';
export { VectorDbOperationsImpl, vectorDbOps } from './operations.js';

// Embedding services
export { EmbeddingService, embeddingService } from './embeddings.js';

// Video embedding pipeline
export { 
  VideoEmbeddingPipelineImpl, 
  videoEmbeddingPipeline,
  type VideoEmbeddingPipeline,
  type VideoEmbeddingRequest,
  type VideoEmbeddingResult,
  type BatchVideoEmbeddingResult,
  type ProcessingStats
} from './pipeline.js';

// Type definitions
export type {
  // Database entities
  Video,
  VideoChunkDb,
  VideoEmbedding,
  SearchQuery,
  SearchCache,
  
  // Status and enum types
  VideoStatus,
  EmbeddingType,
  
  // Operation interfaces
  VectorDbOperations,
  SimilaritySearchOptions,
  SimilaritySearchResult,
  SemanticSearchOptions,
  SemanticSearchResult,
  
  // Batch operations
  BatchEmbeddingRequest,
  BatchEmbeddingResult,
  VideoStorageRequest,
  VideoStorageResult,
  
  // Statistics
  VideoStats,
  EmbeddingStats
} from './types.js';

// Re-export embedding result types
export type { EmbeddingResult, BatchEmbeddingResult as EmbeddingBatchResult } from './embeddings.js';