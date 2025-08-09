/**
 * Embedding service using OpenAI text-embedding-3-small
 * This service generates vector embeddings for video content analysis and semantic search
 */

import { OpenAI } from 'openai';
import { openaiConfig } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

/**
 * Interface for embedding results
 */
export interface EmbeddingResult {
  embedding: number[];
  dimensions: number;
  model: string;
  usage: {
    promptTokens: number;
    totalTokens: number;
  };
}

/**
 * Interface for batch embedding results
 */
export interface BatchEmbeddingResult {
  embeddings: Array<{
    embedding: number[];
    index: number;
  }>;
  dimensions: number;
  model: string;
  totalUsage: {
    promptTokens: number;
    totalTokens: number;
  };
}

/**
 * OpenAI embedding service for video content
 * Uses text-embedding-3-small model for optimal cost/performance balance
 */
export class EmbeddingService {
  private openai: OpenAI;
  private readonly model = 'text-embedding-3-small';
  private readonly dimensions = 1536; // OpenAI text-embedding-3-small dimensions

  constructor() {
    // Initialize OpenAI client
    this.openai = new OpenAI({
      apiKey: openaiConfig.apiKey,
    });
  }

  /**
   * Generate embeddings for a single text input
   * This is the primary method for converting video metadata/descriptions to vectors
   */
  async generateEmbedding(text: string): Promise<EmbeddingResult> {
    if (!text || text.trim().length === 0) {
      throw new AppError('Text input is required for embedding generation', 400);
    }

    // Trim text to reasonable length (OpenAI has token limits)
    const processedText = this.preprocessText(text);

    try {
      logger.debug('Generating embedding for text', { 
        textLength: processedText.length,
        model: this.model 
      });

      const response = await this.openai.embeddings.create({
        model: this.model,
        input: processedText,
        dimensions: this.dimensions,
      });

      const embedding = response.data[0]?.embedding;
      if (!embedding) {
        throw new Error('No embedding returned from OpenAI');
      }

      // Validate embedding dimensions
      if (embedding.length !== this.dimensions) {
        throw new Error(`Expected ${this.dimensions} dimensions, got ${embedding.length}`);
      }

      const result: EmbeddingResult = {
        embedding,
        dimensions: embedding.length,
        model: this.model,
        usage: {
          promptTokens: response.usage?.prompt_tokens || 0,
          totalTokens: response.usage?.total_tokens || 0,
        },
      };

      logger.debug('Embedding generated successfully', {
        dimensions: result.dimensions,
        usage: result.usage,
      });

      return result;

    } catch (error) {
      logger.error('Failed to generate embedding', {
        error: error instanceof Error ? error.message : 'Unknown error',
        textLength: processedText.length,
        model: this.model,
      });
      
      throw new AppError(
        `Embedding generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        500
      );
    }
  }

  /**
   * Generate embeddings for multiple text inputs in a single API call
   * More efficient for processing multiple video descriptions at once
   */
  async generateBatchEmbeddings(texts: string[]): Promise<BatchEmbeddingResult> {
    if (!texts || texts.length === 0) {
      throw new AppError('At least one text input is required for batch embedding', 400);
    }

    // Validate batch size (OpenAI has limits)
    if (texts.length > 2048) {
      throw new AppError('Batch size too large, maximum 2048 texts allowed', 400);
    }

    // Preprocess all texts
    const processedTexts = texts.map(text => this.preprocessText(text));

    try {
      logger.debug('Generating batch embeddings', { 
        batchSize: processedTexts.length,
        model: this.model 
      });

      const response = await this.openai.embeddings.create({
        model: this.model,
        input: processedTexts,
        dimensions: this.dimensions,
      });

      if (!response.data || response.data.length !== processedTexts.length) {
        throw new Error('Batch embedding response data mismatch');
      }

      // Process embeddings with their original indices
      const embeddings = response.data.map((item, index) => ({
        embedding: item.embedding,
        index,
      }));

      // Validate all embeddings have correct dimensions
      for (const { embedding, index } of embeddings) {
        if (embedding.length !== this.dimensions) {
          throw new Error(`Embedding at index ${index}: expected ${this.dimensions} dimensions, got ${embedding.length}`);
        }
      }

      const result: BatchEmbeddingResult = {
        embeddings,
        dimensions: this.dimensions,
        model: this.model,
        totalUsage: {
          promptTokens: response.usage?.prompt_tokens || 0,
          totalTokens: response.usage?.total_tokens || 0,
        },
      };

      logger.info('Batch embeddings generated successfully', {
        batchSize: result.embeddings.length,
        dimensions: result.dimensions,
        totalUsage: result.totalUsage,
      });

      return result;

    } catch (error) {
      logger.error('Failed to generate batch embeddings', {
        error: error instanceof Error ? error.message : 'Unknown error',
        batchSize: processedTexts.length,
        model: this.model,
      });
      
      throw new AppError(
        `Batch embedding generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        500
      );
    }
  }

  /**
   * Generate embedding specifically for video metadata
   * Combines multiple metadata fields into a single searchable embedding
   */
  async generateVideoMetadataEmbedding(metadata: {
    filename?: string;
    description?: string;
    tags?: string[];
    transcription?: string;
    scenes?: string[];
  }): Promise<EmbeddingResult> {
    // Combine metadata into a searchable text representation
    const textComponents: string[] = [];

    if (metadata.filename) {
      // Extract meaningful info from filename (remove extensions, underscores, etc.)
      const cleanFilename = metadata.filename
        .replace(/\.[^/.]+$/, '') // Remove extension
        .replace(/[_-]/g, ' ') // Replace underscores/dashes with spaces
        .toLowerCase();
      textComponents.push(`Video: ${cleanFilename}`);
    }

    if (metadata.description) {
      textComponents.push(`Description: ${metadata.description}`);
    }

    if (metadata.tags && metadata.tags.length > 0) {
      textComponents.push(`Tags: ${metadata.tags.join(', ')}`);
    }

    if (metadata.transcription) {
      // Limit transcription length to avoid token limits
      const truncatedTranscription = metadata.transcription.length > 2000 
        ? metadata.transcription.substring(0, 2000) + '...'
        : metadata.transcription;
      textComponents.push(`Transcript: ${truncatedTranscription}`);
    }

    if (metadata.scenes && metadata.scenes.length > 0) {
      textComponents.push(`Scenes: ${metadata.scenes.join('; ')}`);
    }

    if (textComponents.length === 0) {
      throw new AppError('No metadata provided for embedding generation', 400);
    }

    const combinedText = textComponents.join('\n');
    
    logger.debug('Generating video metadata embedding', {
      components: textComponents.length,
      totalLength: combinedText.length,
    });

    return this.generateEmbedding(combinedText);
  }

  /**
   * Preprocess text for optimal embedding generation
   * Cleans and normalizes text input
   */
  private preprocessText(text: string): string {
    if (!text) return '';

    return text
      .trim()
      .replace(/\s+/g, ' ') // Normalize whitespace
      .substring(0, 8000); // Limit to reasonable length (OpenAI has ~8192 token limit)
  }

  /**
   * Get model information
   */
  getModelInfo(): { model: string; dimensions: number } {
    return {
      model: this.model,
      dimensions: this.dimensions,
    };
  }

  /**
   * Validate that the OpenAI API key is configured correctly
   */
  async validateApiKey(): Promise<boolean> {
    try {
      // Test with a simple embedding generation
      await this.generateEmbedding('test');
      return true;
    } catch (error) {
      logger.error('OpenAI API key validation failed', error);
      return false;
    }
  }

  /**
   * Calculate embedding similarity using cosine similarity
   * Useful for local similarity calculations without database queries
   */
  static calculateCosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Vectors must have the same dimensions');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}

// Export singleton instance
export const embeddingService = new EmbeddingService();