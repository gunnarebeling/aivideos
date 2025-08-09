import dotenv from 'dotenv';
import path from 'path';
import { AppConfig, EnvSchema } from './types.js';
import { validateEnv } from './validation.js';

// Load environment variables
dotenv.config();

/**
 * Load and validate application configuration
 */
export function loadConfig(): AppConfig {
  // Validate required environment variables
  const env = validateEnv(process.env);
  
  // Determine environment
  const nodeEnv = env.NODE_ENV || 'development';
  const isDevelopment = nodeEnv === 'development';
  const isProduction = nodeEnv === 'production';
  
  // Base paths
  const rootDir = process.cwd();
  const dataDir = path.join(rootDir, 'data');
  
  const config: AppConfig = {
    // Environment
    env: nodeEnv as 'development' | 'test' | 'production',
    
    // Server configuration
    server: {
      port: parseInt(env.PORT) || 3000,
      host: env.HOST || '0.0.0.0',
      corsOrigins: isDevelopment 
        ? ['http://localhost:3000', 'http://localhost:5173'] 
        : [],
      rateLimitWindowMs: 15 * 60 * 1000, // 15 minutes
      rateLimitMax: isProduction ? 100 : 1000, // requests per window
    },
    
    // PostgreSQL database configuration with pgvector support
    postgres: {
      host: env.POSTGRES_HOST || 'localhost',
      port: parseInt(env.POSTGRES_PORT || '5432'),
      database: env.POSTGRES_DATABASE || 'aivideos',
      username: env.POSTGRES_USERNAME || 'aivideos_user',
      password: env.POSTGRES_PASSWORD || 'aivideos_password',
      ssl: env.POSTGRES_SSL === 'true',
      maxConnections: parseInt(env.POSTGRES_MAX_CONNECTIONS || '20'),
      idleTimeoutMs: 30000,
      connectionTimeoutMs: 5000,
    },
    
    // Vector embedding configuration
    vectorConfig: {
      dimensions: parseInt(env.VECTOR_DIMENSIONS || '1536'),
      similarityThreshold: parseFloat(env.VECTOR_SIMILARITY_THRESHOLD || '0.7'),
      maxResults: parseInt(env.VECTOR_MAX_RESULTS || '10'),
      cacheExpirationMs: parseInt(env.VECTOR_CACHE_EXPIRATION_MS || '3600000'), // 1 hour
      indexType: (env.VECTOR_INDEX_TYPE as 'ivfflat' | 'hnsw') || 'ivfflat',
      lists: 100, // for ivfflat index
      efConstruction: 64, // for hnsw index  
      efSearch: 40, // for hnsw index
    },
    
    // AI services configuration
    openai: {
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL || 'gpt-4-turbo-preview',
      maxTokens: 4000,
    },
    
    videoServices: {
      runwayml: env.RUNWAYML_API_KEY ? {
        apiKey: env.RUNWAYML_API_KEY,
        baseUrl: 'https://api.runwayml.com/v1',
      } : undefined,
      
      pikaLabs: env.PIKA_LABS_API_KEY ? {
        apiKey: env.PIKA_LABS_API_KEY,
        baseUrl: 'https://api.pikalabs.com/v1',
      } : undefined,
    },
    
    // Video processing configuration
    processing: {
      maxFileSize: 500, // 500MB
      supportedFormats: ['mp4', 'avi', 'mov', 'webm', 'mkv'],
      chunkDuration: 30, // 30 seconds
      outputFormat: 'mp4',
      tempDirectory: path.join(rootDir, 'tmp'),
    },
    
    // Storage configuration
    storage: {
      inputVideosPath: env.INPUT_VIDEOS_PATH || path.join(dataDir, 'input-videos'),
      outputVideosPath: env.OUTPUT_VIDEOS_PATH || path.join(dataDir, 'output-videos'),
      embeddingsPath: env.EMBEDDINGS_PATH || path.join(dataDir, 'embeddings'),
      maxStorageSize: 10, // 10GB
    },
    
    // Logging configuration
    logging: {
      level: isDevelopment ? 'debug' : isProduction ? 'info' : 'debug',
      format: isProduction ? 'json' : 'simple',
      enableConsole: true,
      enableFile: isProduction,
      logFile: isProduction ? path.join(rootDir, 'logs', 'app.log') : undefined,
    },
    
    // Feature flags
    features: {
      enableVectorDb: true, // PostgreSQL with pgvector is our vector database
      enableVideoProcessing: true,
      enableAIGeneration: !!env.OPENAI_API_KEY,
      enableMetrics: isProduction,
    },
  };
  
  return config;
}

// Export singleton config instance
export const config = loadConfig();

// Export individual config sections for convenience
export const {
  server: serverConfig,
  postgres: postgresConfig,
  vectorConfig,
  openai: openaiConfig,
  videoServices: videoServicesConfig,
  processing: processingConfig,
  storage: storageConfig,
  logging: loggingConfig,
  features: featuresConfig,
} = config;