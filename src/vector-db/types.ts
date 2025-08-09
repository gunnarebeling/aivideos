/**
 * Vector database types and interfaces for PostgreSQL with pgvector
 */

import { VideoMetadata, VideoChunk } from '../video-processing/types.js';

// Database table interfaces matching the SQL schema

export interface Video {
  id: string;
  filename: string;
  originalPath: string;
  fileSize: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codec?: string;
  format?: string;
  bitrate?: number;
  createdAt: Date;
  updatedAt: Date;
  processingStatus: VideoStatus;
  errorMessage?: string;
  metadata?: Record<string, any>;
}

export interface VideoChunkDb {
  id: string;
  videoId: string;
  chunkIndex: number;
  startTime: number;
  endTime: number;
  duration: number;
  chunkPath?: string;
  createdAt: Date;
}

export interface VideoEmbedding {
  id: string;
  videoId: string;
  chunkId?: string;
  embeddingType: EmbeddingType;
  embedding: number[]; // pgvector stores as array
  contentText?: string;
  confidenceScore?: number;
  modelName: string;
  createdAt: Date;
  metadata?: Record<string, any>;
}

export interface SearchQuery {
  id: string;
  queryText: string;
  queryEmbedding: number[];
  createdAt: Date;
  lastUsedAt: Date;
  usageCount: number;
}

export interface SearchCache {
  id: string;
  queryId: string;
  videoId: string;
  similarityScore: number;
  rankPosition: number;
  createdAt: Date;
  expiresAt: Date;
}

export type VideoStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type EmbeddingType = 'visual' | 'audio' | 'transcript' | 'combined' | 'metadata';

// Search and operations interfaces

export interface SimilaritySearchOptions {
  embedding: number[];
  similarityThreshold?: number;
  maxResults?: number;
  embeddingTypeFilter?: EmbeddingType;
  videoDurationMin?: number;
  videoDurationMax?: number;
}

export interface SimilaritySearchResult {
  videoId: string;
  chunkId?: string;
  similarityScore: number;
  embeddingType: EmbeddingType;
  contentText?: string;
  videoFilename: string;
  videoDuration: number;
  chunkStartTime?: number;
  chunkEndTime?: number;
}

export interface SemanticSearchOptions {
  query: string;
  similarityThreshold?: number;
  maxResults?: number;
  embeddingTypeFilter?: EmbeddingType;
  videoDurationMin?: number;
  videoDurationMax?: number;
  useCache?: boolean;
}

export interface SemanticSearchResult extends SimilaritySearchResult {
  queryId?: string;
  cached?: boolean;
}

// Batch operations

export interface BatchEmbeddingRequest {
  videoId: string;
  chunkId?: string;
  embeddingType: EmbeddingType;
  contentText: string;
  metadata?: Record<string, any>;
}

export interface BatchEmbeddingResult {
  success: boolean;
  embeddingId?: string;
  error?: string;
  request: BatchEmbeddingRequest;
}

export interface VideoStorageRequest {
  metadata: VideoMetadata;
  chunks?: VideoChunk[];
  processingStatus?: VideoStatus;
}

export interface VideoStorageResult {
  success: boolean;
  videoId?: string;
  chunkIds?: string[];
  error?: string;
}

// Statistics and monitoring

export interface VideoStats {
  totalVideos: number;
  completedVideos: number;
  processingVideos: number;
  failedVideos: number;
  pendingVideos: number;
  avgDuration: number;
  totalFileSize: number;
  daysWithUploads: number;
}

export interface EmbeddingStats {
  embeddingType: EmbeddingType;
  count: number;
  uniqueVideos: number;
  avgConfidence: number;
  modelName: string;
}

// Database operation interfaces

export interface VectorDbOperations {
  // Connection management
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  
  // Video operations
  storeVideo(request: VideoStorageRequest): Promise<VideoStorageResult>;
  updateVideoStatus(videoId: string, status: VideoStatus, errorMessage?: string): Promise<void>;
  getVideo(videoId: string): Promise<Video | null>;
  getVideoByFilename(filename: string): Promise<Video | null>;
  deleteVideo(videoId: string): Promise<void>;
  
  // Chunk operations
  getVideoChunks(videoId: string): Promise<VideoChunkDb[]>;
  
  // Embedding operations
  storeEmbedding(embedding: Omit<VideoEmbedding, 'id' | 'createdAt'>): Promise<string>;
  storeEmbeddingsBatch(embeddings: BatchEmbeddingRequest[], modelName: string): Promise<BatchEmbeddingResult[]>;
  getEmbeddings(videoId: string, embeddingType?: EmbeddingType): Promise<VideoEmbedding[]>;
  deleteEmbeddings(videoId: string, embeddingType?: EmbeddingType): Promise<void>;
  
  // Search operations
  similaritySearch(options: SimilaritySearchOptions): Promise<SimilaritySearchResult[]>;
  semanticSearch(options: SemanticSearchOptions): Promise<SemanticSearchResult[]>;
  
  // Cache management
  clearExpiredCache(): Promise<number>;
  clearSearchCache(queryId?: string): Promise<void>;
  
  // Statistics
  getVideoStats(): Promise<VideoStats>;
  getEmbeddingStats(): Promise<EmbeddingStats[]>;
  
  // Health check
  healthCheck(): Promise<{ healthy: boolean; details?: string }>;
}