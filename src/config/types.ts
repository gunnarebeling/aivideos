/**
 * Configuration types for the AI Video Generation application
 */

export interface DatabaseConfig {
  // PostgreSQL database configuration with pgvector support
  postgres: {
    host: string;
    port: number;
    database: string;
    username: string;
    password: string;
    ssl?: boolean;
    maxConnections: number;
    idleTimeoutMs: number;
    connectionTimeoutMs: number;
  };
  
  // Vector embedding configuration
  vectorConfig: {
    dimensions: number;
    similarityThreshold: number;
    maxResults: number;
    cacheExpirationMs: number;
    indexType: 'ivfflat' | 'hnsw'; // pgvector index types
    lists?: number; // for ivfflat index
    efConstruction?: number; // for hnsw index
    efSearch?: number; // for hnsw index
  };
}

export interface AIServiceConfig {
  // AI video generation services
  openai: {
    apiKey: string;
    model: string;
    maxTokens: number;
  };
  
  // Video generation services (to be expanded)
  videoServices: {
    runwayml?: {
      apiKey: string;
      baseUrl: string;
    };
    pikaLabs?: {
      apiKey: string;
      baseUrl: string;
    };
  };
}

export interface VideoProcessingConfig {
  // Video processing settings
  processing: {
    maxFileSize: number; // in MB
    supportedFormats: string[];
    chunkDuration: number; // in seconds
    outputFormat: string;
    tempDirectory: string;
  };
}

export interface ServerConfig {
  // Server configuration
  server: {
    port: number;
    host: string;
    corsOrigins: string[];
    rateLimitWindowMs: number;
    rateLimitMax: number;
  };
}

export interface StorageConfig {
  // File storage configuration
  storage: {
    inputVideosPath: string;
    outputVideosPath: string;
    embeddingsPath: string;
    maxStorageSize: number; // in GB
  };
}

export interface LoggingConfig {
  // Logging configuration
  logging: {
    level: 'error' | 'warn' | 'info' | 'debug';
    format: 'json' | 'simple';
    enableConsole: boolean;
    enableFile: boolean;
    logFile?: string;
  };
}

// Main application configuration interface
export interface AppConfig 
  extends DatabaseConfig, 
          AIServiceConfig, 
          VideoProcessingConfig, 
          ServerConfig, 
          StorageConfig, 
          LoggingConfig {
  // Environment
  env: 'development' | 'test' | 'production';
  
  // Feature flags
  features: {
    enableVectorDb: boolean;
    enableVideoProcessing: boolean;
    enableAIGeneration: boolean;
    enableMetrics: boolean;
  };
}

// Environment variable schema for validation
export interface EnvSchema {
  NODE_ENV: string;
  PORT: string;
  HOST?: string;
  
  // PostgreSQL Database
  POSTGRES_HOST?: string;
  POSTGRES_PORT?: string;
  POSTGRES_DATABASE?: string;
  POSTGRES_USERNAME?: string;
  POSTGRES_PASSWORD?: string;
  POSTGRES_SSL?: string;
  POSTGRES_MAX_CONNECTIONS?: string;
  
  // Vector configuration
  VECTOR_DIMENSIONS?: string;
  VECTOR_SIMILARITY_THRESHOLD?: string;
  VECTOR_MAX_RESULTS?: string;
  VECTOR_CACHE_EXPIRATION_MS?: string;
  VECTOR_INDEX_TYPE?: string;
  
  // AI Services
  OPENAI_API_KEY: string;
  OPENAI_MODEL?: string;
  
  // Storage paths
  INPUT_VIDEOS_PATH?: string;
  OUTPUT_VIDEOS_PATH?: string;
  EMBEDDINGS_PATH?: string;
  
  // Optional service keys
  RUNWAYML_API_KEY?: string;
  PIKA_LABS_API_KEY?: string;
}