/**
 * Video Embedding Pipeline
 * 
 * This pipeline connects video processing outputs with the vector database,
 * generating and storing embeddings for video content analysis and semantic search.
 * 
 * Key Features:
 * - Converts video processing results to vector embeddings
 * - Handles different embedding types (metadata, transcript, visual descriptions)
 * - Batch processing for efficient API usage
 * - Error recovery and validation
 * - Progress tracking for large video collections
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';
import { embeddingService } from './embeddings.js';
import { vectorDbOps } from './operations.js';
import { VideoMetadata, VideoChunk } from '../video-processing/types.js';
import {
  VideoStorageRequest,
  VideoStorageResult,
  BatchEmbeddingRequest,
  BatchEmbeddingResult,
  EmbeddingType,
  VideoEmbedding
} from './types.js';

/**
 * Interface for video embedding pipeline operations
 */
export interface VideoEmbeddingPipeline {
  // Pipeline operations
  processVideo(metadata: VideoMetadata, chunks?: VideoChunk[]): Promise<VideoEmbeddingResult>;
  processBatch(requests: VideoEmbeddingRequest[]): Promise<BatchVideoEmbeddingResult>;
  
  // Individual operations
  generateVideoMetadataEmbedding(videoId: string, metadata: VideoMetadata): Promise<string>;
  generateChunkEmbeddings(videoId: string, chunks: VideoChunk[]): Promise<string[]>;
  
  // Utility operations
  validateVideo(metadata: VideoMetadata): Promise<ValidationResult>;
  getProcessingStats(): Promise<ProcessingStats>;
}

/**
 * Request for processing a single video through the embedding pipeline
 */
export interface VideoEmbeddingRequest {
  metadata: VideoMetadata;
  chunks?: VideoChunk[];
  embeddingTypes?: EmbeddingType[];
  processingOptions?: {
    skipExisting?: boolean;
    batchSize?: number;
    confidenceThreshold?: number;
  };
}

/**
 * Result of processing a video through the embedding pipeline
 */
export interface VideoEmbeddingResult {
  success: boolean;
  videoId?: string;
  embeddingIds?: string[];
  processingTime: number;
  error?: string;
  stats?: {
    embeddingsGenerated: number;
    embeddingsStored: number;
    chunksProcessed: number;
    tokensUsed: number;
  };
}

/**
 * Result of batch processing multiple videos
 */
export interface BatchVideoEmbeddingResult {
  success: boolean;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalProcessingTime: number;
  results: VideoEmbeddingResult[];
  aggregateStats: {
    totalEmbeddings: number;
    totalTokensUsed: number;
    averageProcessingTime: number;
  };
}

/**
 * Processing statistics
 */
export interface ProcessingStats {
  totalVideosProcessed: number;
  totalEmbeddingsGenerated: number;
  averageProcessingTime: number;
  totalTokensUsed: number;
  lastProcessedAt: Date;
}

/**
 * Validation result for video processing
 */
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  estimatedTokens: number;
}

/**
 * Complete video embedding pipeline implementation
 * 
 * This class orchestrates the entire process from video metadata to stored embeddings:
 * 1. Validates video metadata and content
 * 2. Stores video information in the database
 * 3. Generates appropriate embeddings based on content type
 * 4. Stores embeddings with proper indexing
 * 5. Provides error recovery and progress tracking
 */
export class VideoEmbeddingPipelineImpl implements VideoEmbeddingPipeline {
  private readonly defaultBatchSize = 10;
  private readonly defaultConfidenceThreshold = 0.8;
  
  constructor() {
    logger.info('VideoEmbeddingPipeline: Initialized');
  }

  /**
   * Process a single video through the complete embedding pipeline
   * 
   * This is the main entry point for converting video processing results
   * into searchable vector embeddings.
   */
  async processVideo(
    metadata: VideoMetadata, 
    chunks?: VideoChunk[]
  ): Promise<VideoEmbeddingResult> {
    const startTime = Date.now();
    const stats = {
      embeddingsGenerated: 0,
      embeddingsStored: 0,
      chunksProcessed: 0,
      tokensUsed: 0
    };

    try {
      // Step 1: Validate input
      const validation = await this.validateVideo(metadata);
      if (!validation.isValid) {
        throw new AppError(`Video validation failed: ${validation.errors.join(', ')}`, 400);
      }

      stats.tokensUsed += validation.estimatedTokens;

      // Step 2: Store video metadata in database
      const storageRequest: VideoStorageRequest = {
        metadata: this.convertVideoMetadata(metadata),
        chunks: chunks?.map(chunk => this.convertVideoChunk(chunk)),
        processingStatus: 'processing'
      };

      const storageResult = await vectorDbOps.storeVideo(storageRequest);
      if (!storageResult.success || !storageResult.videoId) {
        throw new AppError(`Failed to store video: ${storageResult.error}`, 500);
      }

      const videoId = storageResult.videoId;
      const embeddingIds: string[] = [];

      try {
        // Step 3: Generate video metadata embedding
        logger.debug('VideoEmbeddingPipeline: Generating metadata embedding', {
          videoId,
          filename: metadata.filename
        });

        const metadataEmbeddingId = await this.generateVideoMetadataEmbedding(videoId, metadata);
        embeddingIds.push(metadataEmbeddingId);
        stats.embeddingsGenerated++;
        stats.embeddingsStored++;

        // Step 4: Generate chunk embeddings if chunks are provided
        if (chunks && chunks.length > 0) {
          logger.debug('VideoEmbeddingPipeline: Generating chunk embeddings', {
            videoId,
            chunkCount: chunks.length
          });

          const chunkEmbeddingIds = await this.generateChunkEmbeddings(videoId, chunks);
          embeddingIds.push(...chunkEmbeddingIds);
          stats.embeddingsGenerated += chunkEmbeddingIds.length;
          stats.embeddingsStored += chunkEmbeddingIds.length;
          stats.chunksProcessed = chunks.length;
        }

        // Step 5: Update video status to completed
        await vectorDbOps.updateVideoStatus(videoId, 'completed');

        const processingTime = Date.now() - startTime;
        logger.info('VideoEmbeddingPipeline: Video processing completed', {
          videoId,
          filename: metadata.filename,
          embeddingCount: embeddingIds.length,
          processingTime: `${processingTime}ms`
        });

        return {
          success: true,
          videoId,
          embeddingIds,
          processingTime,
          stats
        };

      } catch (embeddingError) {
        // Update video status to failed if embedding generation fails
        await vectorDbOps.updateVideoStatus(
          videoId, 
          'failed', 
          embeddingError instanceof Error ? embeddingError.message : 'Embedding generation failed'
        );
        throw embeddingError;
      }

    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      logger.error('VideoEmbeddingPipeline: Video processing failed', {
        filename: metadata.filename,
        processingTime: `${processingTime}ms`,
        error: errorMessage
      });

      return {
        success: false,
        processingTime,
        error: errorMessage,
        stats
      };
    }
  }

  /**
   * Process multiple videos in batch
   * Optimizes API usage and provides progress tracking
   */
  async processBatch(requests: VideoEmbeddingRequest[]): Promise<BatchVideoEmbeddingResult> {
    const startTime = Date.now();
    const results: VideoEmbeddingResult[] = [];
    let totalTokensUsed = 0;
    let totalEmbeddings = 0;

    logger.info('VideoEmbeddingPipeline: Starting batch processing', {
      totalRequests: requests.length
    });

    for (let i = 0; i < requests.length; i++) {
      const request = requests[i];
      
      logger.debug('VideoEmbeddingPipeline: Processing video in batch', {
        batchIndex: i + 1,
        totalVideos: requests.length,
        filename: request.metadata.filename
      });

      try {
        const result = await this.processVideo(request.metadata, request.chunks);
        results.push(result);
        
        if (result.stats) {
          totalTokensUsed += result.stats.tokensUsed;
          totalEmbeddings += result.stats.embeddingsGenerated;
        }

      } catch (error) {
        const errorResult: VideoEmbeddingResult = {
          success: false,
          processingTime: 0,
          error: error instanceof Error ? error.message : 'Unknown error',
          stats: {
            embeddingsGenerated: 0,
            embeddingsStored: 0,
            chunksProcessed: 0,
            tokensUsed: 0
          }
        };
        results.push(errorResult);
      }
    }

    const totalProcessingTime = Date.now() - startTime;
    const successfulRequests = results.filter(r => r.success).length;
    const failedRequests = results.length - successfulRequests;

    logger.info('VideoEmbeddingPipeline: Batch processing completed', {
      totalRequests: requests.length,
      successfulRequests,
      failedRequests,
      totalProcessingTime: `${totalProcessingTime}ms`,
      totalEmbeddings
    });

    return {
      success: failedRequests === 0,
      totalRequests: requests.length,
      successfulRequests,
      failedRequests,
      totalProcessingTime,
      results,
      aggregateStats: {
        totalEmbeddings,
        totalTokensUsed,
        averageProcessingTime: totalProcessingTime / requests.length
      }
    };
  }

  /**
   * Generate embedding for video metadata
   * Combines filename, duration, dimensions, and other metadata into searchable text
   */
  async generateVideoMetadataEmbedding(videoId: string, metadata: VideoMetadata): Promise<string> {
    try {
      // Create comprehensive metadata text for embedding
      const metadataForEmbedding = {
        filename: metadata.filename,
        description: `Video file: ${metadata.filename}, Duration: ${metadata.duration}s, Resolution: ${metadata.width}x${metadata.height}`,
        tags: [`${metadata.format}`, `${Math.round(metadata.duration)}s`, `${metadata.width}x${metadata.height}`, `${metadata.framerate}fps`],
        // Note: Add transcription and scene data when available from video processing
      };

      const embeddingResult = await embeddingService.generateVideoMetadataEmbedding(metadataForEmbedding);

      // Store the embedding
      const embedding: Omit<VideoEmbedding, 'id' | 'createdAt'> = {
        videoId,
        embeddingType: 'metadata',
        embedding: embeddingResult.embedding,
        contentText: metadataForEmbedding.description,
        confidenceScore: 1.0, // Metadata embeddings are always high confidence
        modelName: embeddingResult.model,
        metadata: {
          dimensions: embeddingResult.dimensions,
          tokensUsed: embeddingResult.usage.totalTokens,
          filename: metadata.filename,
          videoDuration: metadata.duration,
          videoResolution: `${metadata.width}x${metadata.height}`
        }
      };

      const embeddingId = await vectorDbOps.storeEmbedding(embedding);
      
      logger.debug('VideoEmbeddingPipeline: Metadata embedding stored', {
        videoId,
        embeddingId,
        dimensions: embeddingResult.dimensions
      });

      return embeddingId;

    } catch (error) {
      logger.error('VideoEmbeddingPipeline: Failed to generate metadata embedding', {
        videoId,
        filename: metadata.filename,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Generate embeddings for video chunks
   * Creates searchable embeddings for temporal segments of the video
   */
  async generateChunkEmbeddings(videoId: string, chunks: VideoChunk[]): Promise<string[]> {
    const embeddingIds: string[] = [];

    try {
      // Get stored chunk IDs from database
      const storedChunks = await vectorDbOps.getVideoChunks(videoId);
      
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const storedChunk = storedChunks[i]; // Chunks should be in order

        if (!storedChunk) {
          logger.warn('VideoEmbeddingPipeline: No stored chunk found for index', {
            videoId,
            chunkIndex: i
          });
          continue;
        }

        try {
          // Create chunk description for embedding
          const chunkDescription = `Video chunk ${i + 1}: ${chunk.startTime}s to ${chunk.endTime}s (${chunk.duration}s duration)`;
          
          // Generate embedding for the chunk description
          const embeddingResult = await embeddingService.generateEmbedding(chunkDescription);

          // Store the chunk embedding
          const embedding: Omit<VideoEmbedding, 'id' | 'createdAt'> = {
            videoId,
            chunkId: storedChunk.id,
            embeddingType: 'visual', // Default to visual, could be extended for audio/transcript
            embedding: embeddingResult.embedding,
            contentText: chunkDescription,
            confidenceScore: 0.8, // Chunk embeddings have lower confidence than metadata
            modelName: embeddingResult.model,
            metadata: {
              chunkIndex: i,
              startTime: chunk.startTime,
              endTime: chunk.endTime,
              duration: chunk.duration,
              dimensions: embeddingResult.dimensions,
              tokensUsed: embeddingResult.usage.totalTokens
            }
          };

          const embeddingId = await vectorDbOps.storeEmbedding(embedding);
          embeddingIds.push(embeddingId);

          logger.debug('VideoEmbeddingPipeline: Chunk embedding stored', {
            videoId,
            chunkIndex: i,
            embeddingId,
            timeRange: `${chunk.startTime}s-${chunk.endTime}s`
          });

        } catch (chunkError) {
          logger.error('VideoEmbeddingPipeline: Failed to generate chunk embedding', {
            videoId,
            chunkIndex: i,
            error: chunkError instanceof Error ? chunkError.message : 'Unknown error'
          });
          // Continue processing other chunks
        }
      }

      return embeddingIds;

    } catch (error) {
      logger.error('VideoEmbeddingPipeline: Failed to generate chunk embeddings', {
        videoId,
        chunkCount: chunks.length,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Validate video metadata before processing
   * Checks for required fields and estimates token usage
   */
  async validateVideo(metadata: VideoMetadata): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    let estimatedTokens = 0;

    // Required field validation
    if (!metadata.filename) {
      errors.push('Filename is required');
    }
    if (!metadata.filepath) {
      errors.push('Filepath is required');
    }
    if (metadata.duration <= 0) {
      errors.push('Duration must be positive');
    }
    if (metadata.width <= 0 || metadata.height <= 0) {
      errors.push('Valid dimensions are required');
    }

    // Warning checks
    if (metadata.duration > 3600) {
      warnings.push('Video is longer than 1 hour - processing may take significant time');
    }
    if (metadata.size > 5 * 1024 * 1024 * 1024) { // 5GB
      warnings.push('Video file is larger than 5GB - consider compression');
    }

    // Estimate token usage for embeddings
    const metadataText = `${metadata.filename} ${metadata.duration} ${metadata.width}x${metadata.height}`;
    estimatedTokens = Math.ceil(metadataText.length / 4); // Rough token estimation

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      estimatedTokens
    };
  }

  /**
   * Get processing statistics
   */
  async getProcessingStats(): Promise<ProcessingStats> {
    try {
      const videoStats = await vectorDbOps.getVideoStats();
      const embeddingStats = await vectorDbOps.getEmbeddingStats();
      
      const totalEmbeddingsGenerated = embeddingStats.reduce((sum, stat) => sum + stat.count, 0);
      
      return {
        totalVideosProcessed: videoStats.completedVideos,
        totalEmbeddingsGenerated,
        averageProcessingTime: 0, // Would need to track this separately
        totalTokensUsed: 0, // Would need to track this separately
        lastProcessedAt: new Date() // Would need to track this separately
      };

    } catch (error) {
      logger.error('VideoEmbeddingPipeline: Failed to get processing stats', error);
      throw error;
    }
  }

  /**
   * Convert video processing metadata to database format
   * Handles field name mapping and type conversion
   */
  private convertVideoMetadata(metadata: VideoMetadata): any {
    return {
      filename: metadata.filename,
      filePath: metadata.filepath, // Convert filepath -> filePath
      size: metadata.size,
      duration: metadata.duration,
      dimensions: {
        width: metadata.width,
        height: metadata.height
      },
      frameRate: metadata.framerate, // Convert framerate -> frameRate  
      codec: metadata.codec?.video || null,
      format: metadata.format,
      bitrate: metadata.bitrate || null,
      streams: metadata.streams || []
    };
  }

  /**
   * Convert video processing chunk to database format
   */
  private convertVideoChunk(chunk: VideoChunk): any {
    return {
      startTime: chunk.startTime,
      endTime: chunk.endTime,
      duration: chunk.duration,
      outputPath: chunk.filepath
    };
  }
}

// Export singleton instance
export const videoEmbeddingPipeline = new VideoEmbeddingPipelineImpl();