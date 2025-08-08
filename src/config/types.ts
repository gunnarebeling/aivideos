/**
 * Configuration types for the AI Video Generation application
 */

export interface DatabaseConfig {
  // Vector database configuration
  vectorDb: {
    provider: 'pinecone' | 'weaviate' | 'chroma';
    url: string;
    apiKey?: string;
    indexName: string;
    dimensions: number;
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
  
  // Database
  VECTOR_DB_PROVIDER: string;
  VECTOR_DB_URL: string;
  VECTOR_DB_API_KEY?: string;
  VECTOR_DB_INDEX_NAME: string;
  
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